package com.testnexus.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.testnexus.dto.ResultDto;
import com.testnexus.entity.ExamResult;
import com.testnexus.entity.User;
import com.testnexus.repository.ExamResultRepository;
import jakarta.persistence.EntityNotFoundException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

@Service
public class ResultService {
    private static final Logger log = LoggerFactory.getLogger(ResultService.class);
    private final ExamResultRepository examResultRepository;
    private final ObjectMapper objectMapper;

    public ResultService(ExamResultRepository examResultRepository, ObjectMapper objectMapper) {
        this.examResultRepository = examResultRepository;
        this.objectMapper = objectMapper;
    }

    /** Staff can view any result; a student can only view their own. */
    public void assertCanView(Long resultId, User requester) {
        ExamResult r = examResultRepository.findById(resultId)
                .orElseThrow(() -> new EntityNotFoundException("Result not found: " + resultId));
        boolean isStaff = requester.getRole() == User.Role.ROLE_FACULTY || requester.getRole() == User.Role.ROLE_SUPERADMIN;
        if (!isStaff && !r.getStudent().getId().equals(requester.getId()))
            throw new AccessDeniedException("You do not have access to this result");
    }

    public List<ResultDto.Response> getMyResults(Long studentId) {
        return examResultRepository.findByStudentId(studentId).stream().map(r -> toResponse(r, true, false)).toList();
    }

    public List<ResultDto.Response> getResultsForExam(Long examId) {
        return examResultRepository.findByExamId(examId).stream().map(r -> toResponse(r, true, true)).toList();
    }

    public ResultDto.Response getById(Long resultId, boolean includeSnapshot) {
        return getById(resultId, includeSnapshot, true);
    }

    public ResultDto.Response getById(Long resultId, boolean includeSnapshot, boolean includeHiddenTestDetails) {
        ExamResult r = examResultRepository.findById(resultId)
                .orElseThrow(() -> new EntityNotFoundException("Result not found: " + resultId));
        return toResponse(r, includeSnapshot, includeHiddenTestDetails);
    }

    public ResultDto.AnalyticsSummary getAnalytics(Long examId) {
        List<ExamResult> results = examResultRepository.findByExamId(examId);
        if (results.isEmpty()) return ResultDto.AnalyticsSummary.builder().examId(examId).build();
        long passCount = results.stream().filter(ExamResult::isPassed).count();
        double avgPct  = results.stream().mapToDouble(ExamResult::getPercentage).average().orElse(0);
        int highest    = results.stream().mapToInt(ExamResult::getTotalScore).max().orElse(0);
        int lowest     = results.stream().mapToInt(ExamResult::getTotalScore).min().orElse(0);
        return ResultDto.AnalyticsSummary.builder()
                .examId(examId).examTitle(results.get(0).getExam().getTitle())
                .totalSubmissions(results.size()).passCount((int) passCount)
                .failCount(results.size() - (int) passCount)
                .averagePercentage(Math.round(avgPct * 10.0) / 10.0)
                .passRate(Math.round(passCount * 1000.0 / results.size()) / 10.0)
                .highestScore(highest).lowestScore(lowest).build();
    }

    /**
     * Removes hidden coding test case results (inputs, expected/actual outputs, errors)
     * from answerSnapshot.executionDetails before sending a result snapshot to a student.
     * Keeps aggregate passed/total counts and all non-hidden test results intact.
     * Fails closed (returns null) if the snapshot cannot be parsed safely.
     */
    String sanitizeAnswerSnapshotForStudent(String answerSnapshot) {
        if (answerSnapshot == null || answerSnapshot.isBlank()) return answerSnapshot;
        try {
            JsonNode root = objectMapper.readTree(answerSnapshot);
            if (!(root instanceof ObjectNode rootObj)) return answerSnapshot;
            JsonNode executionDetails = rootObj.get("executionDetails");
            if (executionDetails instanceof ObjectNode execObj) {
                Iterator<Map.Entry<String, JsonNode>> fields = execObj.fields();
                while (fields.hasNext()) {
                    JsonNode detail = fields.next().getValue();
                    if (detail instanceof ObjectNode detailObj) {
                        JsonNode results = detailObj.get("results");
                        if (results != null && results.isArray()) {
                            ArrayNode publicResults = objectMapper.createArrayNode();
                            for (JsonNode tr : results) {
                                if (!tr.path("hidden").asBoolean(false)) {
                                    publicResults.add(tr);
                                }
                            }
                            detailObj.set("results", publicResults);
                        }
                    }
                }
            }
            return objectMapper.writeValueAsString(rootObj);
        } catch (Exception e) {
            log.warn("Failed to sanitize answerSnapshot for student; withholding snapshot: {}", e.getMessage());
            return null;
        }
    }

    private ResultDto.Response toResponse(ExamResult r, boolean includeSnapshot, boolean includeHiddenTestDetails) {
        String snapshot = null;
        if (includeSnapshot) {
            snapshot = includeHiddenTestDetails
                    ? r.getAnswerSnapshot()
                    : sanitizeAnswerSnapshotForStudent(r.getAnswerSnapshot());
        }
        return ResultDto.Response.builder()
                .id(r.getId()).examId(r.getExam().getId()).examTitle(r.getExamTitle() != null ? r.getExamTitle() : r.getExam().getTitle())
                .mode(r.getMode() != null ? r.getMode() : r.getExam().getMode()).studentId(r.getStudent().getId())
                .studentName(r.getStudent().getName()).mcqScore(r.getMcqScore())
                .codingScore(r.getCodingScore()).sqlScore(r.getSqlScore()).webScore(r.getWebScore())
                .totalScore(r.getTotalScore()).maxScore(r.getMaxScore()).percentage(r.getPercentage())
                .passed(r.isPassed()).grade(r.getGrade()).submitReason(r.getSubmitReason())
                .tabSwitchCount(r.getTabSwitchCount()).faceViolations(r.getFaceViolations())
                .timeUsedSeconds(r.getTimeUsedSeconds()).showResult(r.isShowResult()).isFinalExam(r.isFinalExam())
                .submittedAt(r.getSubmittedAt()).answerSnapshot(snapshot)
                .mcqAnswersSnapshot(includeSnapshot ? r.getMcqAnswersSnapshot() : null)
                .reviewsSnapshot(includeSnapshot ? r.getReviewsSnapshot() : null)
                .certificateIssued(r.isCertificateIssued()).certId(r.getCertId()).certIssuedDate(r.getCertIssuedDate())
                .build();
    }
}
