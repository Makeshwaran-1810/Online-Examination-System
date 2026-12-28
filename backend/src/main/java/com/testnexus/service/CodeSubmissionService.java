package com.testnexus.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.testnexus.dto.CodeSubmissionDto;
import com.testnexus.dto.ExamDto;
import com.testnexus.entity.AttemptCodeSubmission;
import com.testnexus.entity.Exam;
import com.testnexus.entity.ExamAttempt;
import com.testnexus.entity.Question;
import com.testnexus.entity.User;
import com.testnexus.entity.User.Role;
import com.testnexus.repository.AttemptCodeSubmissionRepository;
import com.testnexus.repository.ExamRepository;
import com.testnexus.repository.QuestionRepository;
import jakarta.persistence.EntityNotFoundException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * Persists and retrieves student coding submissions in attempt_code_submissions
 * so downstream features (plagiarism detection, skill-gap analysis) have
 * normalized, queryable source code records per attempt and question.
 */
@Service
public class CodeSubmissionService {
    private static final Logger log = LoggerFactory.getLogger(CodeSubmissionService.class);
    private static final int MAX_TEST_RESULTS_JSON_LENGTH = 60_000;

    private final AttemptCodeSubmissionRepository submissionRepository;
    private final ExamRepository examRepository;
    private final QuestionRepository questionRepository;
    private final ObjectMapper objectMapper;

    public CodeSubmissionService(AttemptCodeSubmissionRepository submissionRepository,
                                 ExamRepository examRepository,
                                 QuestionRepository questionRepository,
                                 ObjectMapper objectMapper) {
        this.submissionRepository = submissionRepository;
        this.examRepository = examRepository;
        this.questionRepository = questionRepository;
        this.objectMapper = objectMapper;
    }

    /**
     * Upserts the authoritative coding submission for each coding question in a
     * student's attempt so repeated calls never create duplicate rows.
     */
    @Transactional
    public void upsertFinalSubmissions(ExamAttempt attempt,
                                       List<Long> codingQuestionIds,
                                       ExamDto.SubmitRequest request,
                                       Map<String, Object> executionDetails,
                                       LocalDateTime submittedAt) {
        if (attempt == null || codingQuestionIds == null || codingQuestionIds.isEmpty()) return;
        if (request == null || request.getCodeResults() == null || request.getCodeResults().isEmpty()) return;

        for (Long qId : codingQuestionIds) {
            ExamDto.CodeResult cr = request.getCodeResults().get(String.valueOf(qId));
            if (cr == null || cr.getSourceCode() == null || cr.getSourceCode().isBlank()) continue;

            Question question = questionRepository.findById(qId).orElse(null);
            if (question == null) continue;

            AttemptCodeSubmission sub = submissionRepository
                    .findFirstByAttemptIdAndQuestionIdOrderBySubmittedAtDescIdDesc(attempt.getId(), qId)
                    .orElseGet(AttemptCodeSubmission::new);

            sub.setAttempt(attempt);
            sub.setQuestion(question);
            sub.setLanguage(resolveLanguage(cr.getLang(), cr.getLanguageId()));
            sub.setLanguageId(cr.getLanguageId() > 0 ? cr.getLanguageId() : null);
            sub.setSourceCode(cr.getSourceCode());
            sub.setSubmitted(true);
            sub.setSubmittedAt(submittedAt);

            Object detailObj = executionDetails != null ? executionDetails.get(String.valueOf(qId)) : null;
            if (detailObj instanceof Map<?, ?> detail) {
                Integer passed = toInt(detail.get("passed"));
                Integer total = toInt(detail.get("total"));
                Double scoreObtained = toDouble(detail.get("scoreObtained"));
                sub.setScoreObtained(scoreObtained);
                sub.setStatus(resolveStatus(passed, total));
                sub.setTestResultsJson(serializeTestResults(detail, passed, total));
            } else {
                sub.setStatus("SUBMITTED");
            }

            submissionRepository.save(sub);
        }
    }

    @Transactional(readOnly = true)
    public List<CodeSubmissionDto.Response> getSubmissionsForExam(Long examId, Long questionId, User requester) {
        Exam exam = examRepository.findById(examId)
                .orElseThrow(() -> new EntityNotFoundException("Exam not found: " + examId));
        assertOwnerOrSuperAdmin(exam, requester);
        List<AttemptCodeSubmission> rows = questionId != null
                ? submissionRepository.findByAttemptExamIdAndQuestionIdOrderBySubmittedAtAsc(examId, questionId)
                : submissionRepository.findByAttemptExamIdOrderByQuestionIdAscSubmittedAtAsc(examId);
        return rows.stream().map(s -> toDto(s, true)).toList();
    }

    @Transactional(readOnly = true)
    public List<CodeSubmissionDto.Response> getSubmissionsForStudentInExam(Long examId, Long studentId, User requester) {
        Exam exam = examRepository.findById(examId)
                .orElseThrow(() -> new EntityNotFoundException("Exam not found: " + examId));
        assertOwnerOrSuperAdmin(exam, requester);
        return submissionRepository.findByAttemptStudentIdAndAttemptExamId(studentId, examId).stream()
                .map(s -> toDto(s, true)).toList();
    }

    @Transactional(readOnly = true)
    public List<CodeSubmissionDto.Response> getMySubmissionsForExam(Long examId, User student) {
        return submissionRepository.findByAttemptStudentIdAndAttemptExamId(student.getId(), examId).stream()
                .map(s -> toDto(s, false)).toList();
    }

    String sanitizeTestResultsForStudent(String testResultsJson) {
        if (testResultsJson == null || testResultsJson.isBlank()) return testResultsJson;
        try {
            JsonNode root = objectMapper.readTree(testResultsJson);
            if (!(root instanceof ObjectNode obj)) return testResultsJson;
            JsonNode results = obj.get("results");
            if (results != null && results.isArray()) {
                ArrayNode publicResults = objectMapper.createArrayNode();
                for (JsonNode tr : results) {
                    if (!tr.path("hidden").asBoolean(false)) {
                        publicResults.add(tr);
                    }
                }
                obj.set("results", publicResults);
            }
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            log.warn("Failed to sanitize coding submission testResultsJson for student; withholding: {}", e.getMessage());
            return null;
        }
    }

    private CodeSubmissionDto.Response toDto(AttemptCodeSubmission s, boolean includeHiddenTestDetails) {
        ExamAttempt attempt = s.getAttempt();
        Question question = s.getQuestion();
        User student = attempt != null ? attempt.getStudent() : null;
        String testResults = includeHiddenTestDetails
                ? s.getTestResultsJson()
                : sanitizeTestResultsForStudent(s.getTestResultsJson());
        return CodeSubmissionDto.Response.builder()
                .id(s.getId())
                .attemptId(attempt != null ? attempt.getId() : null)
                .examId(attempt != null && attempt.getExam() != null ? attempt.getExam().getId() : null)
                .studentId(student != null ? student.getId() : null)
                .studentName(student != null ? student.getName() : null)
                .questionId(question != null ? question.getId() : null)
                .questionTitle(question != null ? question.getTitle() : null)
                .language(s.getLanguage())
                .languageId(s.getLanguageId())
                .sourceCode(s.getSourceCode())
                .submitted(s.isSubmitted())
                .submittedAt(s.getSubmittedAt())
                .status(s.getStatus())
                .scoreObtained(s.getScoreObtained())
                .testResultsJson(testResults)
                .build();
    }

    private void assertOwnerOrSuperAdmin(Exam exam, User actor) {
        boolean owner = exam.getCreatedBy() != null && exam.getCreatedBy().getId().equals(actor.getId());
        if (!owner && actor.getRole() != Role.ROLE_SUPERADMIN) {
            throw new AccessDeniedException("Only the exam's creator or the Head Admin can view code submissions for this exam");
        }
    }

    private String resolveLanguage(String lang, int languageId) {
        if (lang != null && !lang.isBlank()) return lang.trim().toLowerCase();
        return switch (languageId) {
            case 71 -> "python";
            case 62 -> "java";
            case 63 -> "javascript";
            case 54 -> "cpp";
            case 51 -> "csharp";
            case 60 -> "go";
            case 73 -> "rust";
            default -> "unknown";
        };
    }

    private String resolveStatus(Integer passed, Integer total) {
        if (total == null || total <= 0 || passed == null) return "SUBMITTED";
        if (passed >= total) return "ACCEPTED";
        if (passed > 0) return "PARTIAL";
        return "FAILED";
    }

    private String serializeTestResults(Map<?, ?> detail, Integer passed, Integer total) {
        try {
            String json = objectMapper.writeValueAsString(detail);
            if (json.length() <= MAX_TEST_RESULTS_JSON_LENGTH) return json;
            log.warn("testResultsJson exceeded {} chars; storing summary only", MAX_TEST_RESULTS_JSON_LENGTH);
            return objectMapper.writeValueAsString(Map.of(
                    "passed", passed != null ? passed : 0,
                    "total", total != null ? total : 0,
                    "truncated", true
            ));
        } catch (Exception e) {
            log.warn("Failed to serialize testResultsJson: {}", e.getMessage());
            return null;
        }
    }

    private Integer toInt(Object val) {
        return val instanceof Number n ? n.intValue() : null;
    }

    private Double toDouble(Object val) {
        return val instanceof Number n ? n.doubleValue() : null;
    }
}
