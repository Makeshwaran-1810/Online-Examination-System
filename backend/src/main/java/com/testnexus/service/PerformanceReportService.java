package com.testnexus.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.testnexus.dto.PerformanceReportDto.*;
import com.testnexus.dto.SkillGapDto;
import com.testnexus.entity.AttemptCodeSubmission;
import com.testnexus.entity.Exam;
import com.testnexus.entity.ExamResult;
import com.testnexus.entity.Question;
import com.testnexus.entity.Question.Difficulty;
import com.testnexus.entity.User;
import com.testnexus.entity.User.Role;
import com.testnexus.repository.AttemptCodeSubmissionRepository;
import com.testnexus.repository.ExamRepository;
import com.testnexus.repository.ExamResultRepository;
import com.testnexus.repository.QuestionRepository;
import com.testnexus.repository.UserRepository;
import com.testnexus.util.ShuffleUtil;
import jakarta.persistence.EntityNotFoundException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;

/**
 * Read-only service that builds Student and Faculty/Admin Performance Reports
 * strictly from persisted examination records, reusing {@link SkillGapService}
 * for all topic/tag/type/difficulty calculations and {@link RecommendationEngine}
 * for deterministic, evidence-backed rule-based suggestions.
 *
 * <p>Privacy guarantees:
 * <ul>
 *   <li>Only aggregate {@code passed}/{@code total} test counts are extracted from
 *       {@code testResultsJson}; individual test inputs, expected outputs, and
 *       actual outputs are never read or returned.</li>
 *   <li>Raw student source code, compiler/runtime outputs, and JPlag plagiarism
 *       data are never included in performance reports.</li>
 * </ul>
 */
@Service
public class PerformanceReportService {
    private static final Logger log = LoggerFactory.getLogger(PerformanceReportService.class);
    private static final double TREND_DELTA_THRESHOLD = 5.0;
    private static final List<String> DIFFICULTY_ORDER = List.of("Easy", "Medium", "Hard", "Unspecified");

    private final ExamResultRepository examResultRepository;
    private final ExamRepository examRepository;
    private final UserRepository userRepository;
    private final QuestionRepository questionRepository;
    private final AttemptCodeSubmissionRepository codeSubmissionRepository;
    private final SkillGapService skillGapService;
    private final RecommendationEngine recommendationEngine;
    private final ObjectMapper objectMapper;

    public PerformanceReportService(ExamResultRepository examResultRepository,
                                    ExamRepository examRepository,
                                    UserRepository userRepository,
                                    QuestionRepository questionRepository,
                                    AttemptCodeSubmissionRepository codeSubmissionRepository,
                                    SkillGapService skillGapService,
                                    RecommendationEngine recommendationEngine,
                                    ObjectMapper objectMapper) {
        this.examResultRepository = examResultRepository;
        this.examRepository = examRepository;
        this.userRepository = userRepository;
        this.questionRepository = questionRepository;
        this.codeSubmissionRepository = codeSubmissionRepository;
        this.skillGapService = skillGapService;
        this.recommendationEngine = recommendationEngine;
        this.objectMapper = objectMapper;
    }

    /** Authenticated student retrieves their own report across released completed exams only. */
    @Transactional(readOnly = true)
    public StudentReport getStudentReportSelf(User student) {
        if (student == null || student.getRole() != Role.ROLE_STUDENT) {
            throw new AccessDeniedException("Only students can access their personal performance report");
        }
        List<ExamResult> completed = examResultRepository.findByStudentId(student.getId()).stream()
            .filter(r -> r != null && !r.isNotAttempted())
            .toList();
        DedupeResult deduped = dedupeLatestByExamAndStudent(completed);

        int hiddenCount = (int) deduped.results().stream().filter(r -> !r.isShowResult()).count();
        List<ExamResult> visible = deduped.results().stream()
            .filter(ExamResult::isShowResult)
            .sorted(chronologicalComparator())
            .toList();

        SkillGapDto.StudentSkillReport skillReport = skillGapService.analyzeStudentSelf(student);
        List<AttemptCodeSubmission> scopedSubs = filterSubmissionsForResults(
            visible.isEmpty() ? List.of() : codeSubmissionRepository.findByAttemptStudentId(student.getId()),
            visible
        );

        return buildStudentReport(
            student,
            visible,
            scopedSubs,
            skillReport,
            "ALL_RELEASED",
            hiddenCount,
            deduped.duplicatesIgnored()
        );
    }

    /**
     * Faculty receives a report scoped strictly to exams they created; Head Admin
     * receives all completed exams for the student.
     */
    @Transactional(readOnly = true)
    public StudentReport getStudentReportForStaff(Long studentId, User requester) {
        if (requester == null || (requester.getRole() != Role.ROLE_FACULTY && requester.getRole() != Role.ROLE_SUPERADMIN)) {
            throw new AccessDeniedException("Only authorized faculty or Head Admin can access student performance reports");
        }
        User student = userRepository.findById(studentId)
            .orElseThrow(() -> new EntityNotFoundException("Student not found: " + studentId));

        boolean isSuperAdmin = requester.getRole() == Role.ROLE_SUPERADMIN;
        List<ExamResult> filtered = examResultRepository.findByStudentId(studentId).stream()
            .filter(r -> r != null && !r.isNotAttempted())
            .filter(r -> isSuperAdmin || isExamOwnedBy(r.getExam(), requester))
            .toList();
        DedupeResult deduped = dedupeLatestByExamAndStudent(filtered);
        List<ExamResult> scoped = deduped.results().stream()
            .sorted(chronologicalComparator())
            .toList();

        if (!isSuperAdmin && scoped.isEmpty()) {
            throw new AccessDeniedException("You are not authorized to view performance reports for this student");
        }

        SkillGapDto.StudentSkillReport skillReport = skillGapService.analyzeStudentForStaff(studentId, requester);
        List<AttemptCodeSubmission> scopedSubs = filterSubmissionsForResults(
            scoped.isEmpty() ? List.of() : codeSubmissionRepository.findByAttemptStudentId(studentId),
            scoped
        );

        String scope = isSuperAdmin ? "ALL_EXAMS" : "FACULTY_EXAMS";
        return buildStudentReport(
            student,
            scoped,
            scopedSubs,
            skillReport,
            scope,
            0,
            deduped.duplicatesIgnored()
        );
    }

    /** Class/exam-level performance report for exam owner faculty or SuperAdmin. */
    @Transactional(readOnly = true)
    public ExamReport getExamReportForStaff(Long examId, User requester) {
        Exam exam = findExamAndAssertAccess(examId, requester);
        List<ExamResult> raw = examResultRepository.findByExamId(examId).stream()
            .filter(r -> r != null && !r.isNotAttempted())
            .toList();
        DedupeResult deduped = dedupeLatestByExamAndStudent(raw);
        List<ExamResult> results = deduped.results();

        SkillGapDto.ExamSkillReport skillReport = skillGapService.analyzeExamForStaff(examId, requester);
        List<AttemptCodeSubmission> scopedSubs = filterSubmissionsForResults(
            results.isEmpty() ? List.of() : codeSubmissionRepository.findByAttemptExamId(examId),
            results
        );
        CodingPerformanceSummary coding = buildCodingPerformance(scopedSubs);
        List<PerformanceRecommendation> recs = recommendationEngine.generateForExam(results.size(), skillReport, coding);

        Map<Long, Question> questionCache = new HashMap<>();
        int mcqEarned = 0, mcqMax = 0, codingEarned = 0, codingMax = 0, sqlEarned = 0, sqlMax = 0, webEarned = 0, webMax = 0;
        int passed = 0;
        double sumPct = 0.0;
        Double highestPct = null;
        Double lowestPct = null;

        for (ExamResult r : results) {
            if (r.isPassed()) passed++;
            double pct = r.getPercentage();
            sumPct += pct;
            highestPct = (highestPct == null) ? pct : Math.max(highestPct, pct);
            lowestPct = (lowestPct == null) ? pct : Math.min(lowestPct, pct);

            SectionMax max = computeSectionMaxMarks(r, questionCache);
            mcqEarned += r.getMcqScore();
            mcqMax += max.mcqMax();
            codingEarned += r.getCodingScore();
            codingMax += max.codingMax();
            sqlEarned += r.getSqlScore();
            sqlMax += max.sqlMax();
            webEarned += r.getWebScore();
            webMax += max.webMax();
        }

        int count = results.size();
        Double passRate = count > 0 ? round1(passed * 100.0 / count) : null;
        Double classAvg = count > 0 ? round1(sumPct / count) : null;

        List<String> notes = buildDataQualityNotes(count, 0, deduped.duplicatesIgnored(), false, coding);
        DataQuality quality = new DataQuality(
            count > 0 ? 1 : 0,
            0,
            skillReport != null ? skillReport.unscorableQuestionsSkipped : 0,
            deduped.duplicatesIgnored(),
            false,
            coding.getTotalSubmissions() > 0,
            coding.getTotalTestsCount() > 0,
            notes
        );

        return new ExamReport(
            exam.getId(),
            exam.getTitle(),
            LocalDateTime.now(),
            count,
            passed,
            passRate,
            classAvg,
            highestPct != null ? round1(highestPct) : null,
            lowestPct != null ? round1(lowestPct) : null,
            ratioPctOrNull(mcqEarned, mcqMax),
            ratioPctOrNull(codingEarned, codingMax),
            ratioPctOrNull(sqlEarned, sqlMax),
            ratioPctOrNull(webEarned, webMax),
            skillReport,
            coding,
            recs,
            quality
        );
    }

    /** Lightweight per-student summaries for a single authorized exam (sorted weakest-first). */
    @Transactional(readOnly = true)
    public List<StudentSummaryRow> getExamStudentSummariesForStaff(Long examId, User requester) {
        findExamAndAssertAccess(examId, requester);
        List<ExamResult> raw = examResultRepository.findByExamId(examId).stream()
            .filter(r -> r != null && !r.isNotAttempted() && r.getStudent() != null)
            .toList();
        List<ExamResult> results = dedupeLatestByExamAndStudent(raw).results();
        if (results.isEmpty()) return List.of();

        Map<Long, ExamResult> resultByStudent = new HashMap<>();
        for (ExamResult r : results) {
            resultByStudent.put(r.getStudent().getId(), r);
        }

        List<SkillGapDto.StudentSkillSummary> skillSummaries = skillGapService.analyzeExamStudentsForStaff(examId, requester);
        Map<Long, SkillGapDto.StudentSkillSummary> skillByStudent = new HashMap<>();
        for (SkillGapDto.StudentSkillSummary ss : skillSummaries) {
            skillByStudent.put(ss.studentId, ss);
        }

        List<AttemptCodeSubmission> scopedSubs = filterSubmissionsForResults(
            codeSubmissionRepository.findByAttemptExamId(examId),
            results
        );
        Map<Long, List<AttemptCodeSubmission>> subsByStudent = new HashMap<>();
        for (AttemptCodeSubmission sub : scopedSubs) {
            if (sub.getAttempt() == null || sub.getAttempt().getStudent() == null) continue;
            subsByStudent.computeIfAbsent(sub.getAttempt().getStudent().getId(), k -> new ArrayList<>()).add(sub);
        }

        List<StudentSummaryRow> rows = new ArrayList<>();
        for (Map.Entry<Long, ExamResult> entry : resultByStudent.entrySet()) {
            Long studentId = entry.getKey();
            ExamResult r = entry.getValue();
            SkillGapDto.StudentSkillSummary ss = skillByStudent.get(studentId);
            CodingPerformanceSummary cs = buildCodingPerformance(subsByStudent.getOrDefault(studentId, List.of()));
            rows.add(new StudentSummaryRow(
                studentId,
                r.getStudent().getName(),
                r.getTotalScore(),
                r.getMaxScore(),
                r.getMaxScore() > 0 ? round1(r.getPercentage()) : null,
                r.getGrade(),
                r.isPassed(),
                cs.getTotalSubmissions(),
                cs.getAcceptedCount(),
                cs.getAcceptanceRatePct(),
                ss != null ? ss.weakestTopic : null,
                ss != null ? ss.weakestAccuracyPct : null,
                ss != null ? ss.level : null
            ));
        }

        rows.sort(Comparator.comparing(
            StudentSummaryRow::getOverallPct,
            Comparator.nullsLast(Comparator.naturalOrder())
        ));
        return List.copyOf(rows);
    }

    // ---------- Core builders ----------

    private StudentReport buildStudentReport(User student,
                                             List<ExamResult> results,
                                             List<AttemptCodeSubmission> codingSubs,
                                             SkillGapDto.StudentSkillReport skillReport,
                                             String scope,
                                             int hiddenExcluded,
                                             int duplicatesIgnored) {
        Map<Long, Question> questionCache = new HashMap<>();
        List<ExamHistoryItem> history = new ArrayList<>();
        int passed = 0;
        int overallEarned = 0, overallMax = 0;
        int mcqEarned = 0, mcqMax = 0, codingEarned = 0, codingMax = 0, sqlEarned = 0, sqlMax = 0, webEarned = 0, webMax = 0;

        ExamResult best = null;
        ExamResult lowest = null;

        for (ExamResult r : results) {
            if (r.isPassed()) passed++;
            overallEarned += r.getTotalScore();
            overallMax += r.getMaxScore();

            SectionMax max = computeSectionMaxMarks(r, questionCache);
            mcqEarned += r.getMcqScore();
            mcqMax += max.mcqMax();
            codingEarned += r.getCodingScore();
            codingMax += max.codingMax();
            sqlEarned += r.getSqlScore();
            sqlMax += max.sqlMax();
            webEarned += r.getWebScore();
            webMax += max.webMax();

            if (r.getMaxScore() > 0) {
                if (best == null || r.getPercentage() > best.getPercentage()) best = r;
                if (lowest == null || r.getPercentage() < lowest.getPercentage()) lowest = r;
            }

            history.add(new ExamHistoryItem(
                r.getId(),
                r.getExam() != null ? r.getExam().getId() : null,
                r.getExamTitle() != null ? r.getExamTitle() : (r.getExam() != null ? r.getExam().getTitle() : null),
                r.getMode(),
                r.getSubmittedAt(),
                r.getTotalScore(),
                r.getMaxScore(),
                round1(r.getPercentage()),
                r.getGrade(),
                r.isPassed(),
                r.getMcqScore(),
                r.getCodingScore(),
                r.getSqlScore(),
                r.getWebScore(),
                r.getTimeUsedSeconds(),
                r.getSubmitReason()
            ));
        }

        TrendResult trend = computeOverallTrend(results);
        PerformanceSummary summary = new PerformanceSummary(
            results.size(),
            passed,
            results.isEmpty() ? null : round1(passed * 100.0 / results.size()),
            overallEarned,
            overallMax,
            ratioPctOrNull(overallEarned, overallMax),
            mcqEarned,
            mcqMax,
            ratioPctOrNull(mcqEarned, mcqMax),
            codingEarned,
            codingMax,
            ratioPctOrNull(codingEarned, codingMax),
            sqlEarned,
            sqlMax,
            ratioPctOrNull(sqlEarned, sqlMax),
            webEarned,
            webMax,
            ratioPctOrNull(webEarned, webMax),
            best != null ? resolveExamTitle(best) : null,
            best != null ? round1(best.getPercentage()) : null,
            lowest != null ? resolveExamTitle(lowest) : null,
            lowest != null ? round1(lowest.getPercentage()) : null,
            trend.direction(),
            trend.deltaPct()
        );

        CodingPerformanceSummary coding = buildCodingPerformance(codingSubs);
        List<PerformanceRecommendation> recommendations = recommendationEngine.generateForStudent(summary, skillReport, coding);
        List<String> notes = buildDataQualityNotes(results.size(), hiddenExcluded, duplicatesIgnored, trend.available(), coding);

        DataQuality quality = new DataQuality(
            results.size(),
            hiddenExcluded,
            skillReport != null ? skillReport.unscorableQuestionsSkipped : 0,
            duplicatesIgnored,
            trend.available(),
            coding.getTotalSubmissions() > 0,
            coding.getTotalTestsCount() > 0,
            notes
        );

        return new StudentReport(
            student.getId(),
            student.getName(),
            scope,
            LocalDateTime.now(),
            summary,
            List.copyOf(history),
            skillReport,
            coding,
            recommendations,
            quality
        );
    }

    CodingPerformanceSummary buildCodingPerformance(List<AttemptCodeSubmission> submissions) {
        if (submissions == null || submissions.isEmpty()) {
            return new CodingPerformanceSummary(0, 0, 0, 0, 0, null, 0, 0, 0, null, List.of(), List.of());
        }

        // Deduplicate by (attemptId, questionId) keeping latest submittedAt then highest id.
        Map<String, AttemptCodeSubmission> latest = new LinkedHashMap<>();
        for (AttemptCodeSubmission sub : submissions) {
            if (sub == null || sub.getAttempt() == null || sub.getQuestion() == null) continue;
            String key = sub.getAttempt().getId() + ":" + sub.getQuestion().getId();
            AttemptCodeSubmission existing = latest.get(key);
            if (existing == null || isNewerSubmission(sub, existing)) {
                latest.put(key, sub);
            }
        }

        int total = 0, accepted = 0, partial = 0, failed = 0, submittedOnly = 0;
        int subsWithTests = 0, totalPassedTests = 0, totalTests = 0;

        Map<String, CodingBucket> byLang = new TreeMap<>();
        Map<String, CodingBucket> byDiff = new HashMap<>();

        for (AttemptCodeSubmission sub : latest.values()) {
            total++;
            String status = normalizeStatus(sub.getStatus());
            switch (status) {
                case "ACCEPTED" -> accepted++;
                case "PARTIAL" -> partial++;
                case "FAILED" -> failed++;
                default -> submittedOnly++;
            }

            TestCounts tc = extractAggregateTestCounts(sub.getTestResultsJson());
            if (tc != null) {
                subsWithTests++;
                totalPassedTests += tc.passed();
                totalTests += tc.total();
            }

            String lang = (sub.getLanguage() == null || sub.getLanguage().isBlank())
                ? "unknown"
                : sub.getLanguage().trim().toLowerCase(Locale.ROOT);
            byLang.computeIfAbsent(lang, k -> new CodingBucket())
                .record(status, tc, sub.getScoreObtained());

            Difficulty diff = sub.getQuestion().getDifficulty();
            String diffKey = diff != null ? diff.name() : "Unspecified";
            byDiff.computeIfAbsent(diffKey, k -> new CodingBucket())
                .record(status, tc, sub.getScoreObtained());
        }

        List<LanguagePerformance> langRows = byLang.entrySet().stream()
            .map(e -> {
                CodingBucket b = e.getValue();
                return new LanguagePerformance(
                    e.getKey(),
                    b.total,
                    b.accepted,
                    b.partial,
                    b.failed,
                    b.submittedOnly,
                    b.acceptanceRateOrNull(),
                    b.testPassRateOrNull(),
                    b.avgScoreOrNull()
                );
            })
            .sorted(Comparator.comparingInt(LanguagePerformance::getSubmissions).reversed()
                .thenComparing(LanguagePerformance::getLanguage))
            .toList();

        List<DifficultyPerformance> diffRows = new ArrayList<>();
        for (String key : DIFFICULTY_ORDER) {
            CodingBucket b = byDiff.get(key);
            if (b == null) continue;
            diffRows.add(new DifficultyPerformance(
                key,
                b.total,
                b.accepted,
                b.partial,
                b.failed,
                b.submittedOnly,
                b.acceptanceRateOrNull(),
                b.testPassRateOrNull()
            ));
        }

        int graded = accepted + partial + failed;
        return new CodingPerformanceSummary(
            total,
            accepted,
            partial,
            failed,
            submittedOnly,
            graded > 0 ? round1(accepted * 100.0 / graded) : null,
            subsWithTests,
            totalPassedTests,
            totalTests,
            totalTests > 0 ? round1(totalPassedTests * 100.0 / totalTests) : null,
            List.copyOf(langRows),
            List.copyOf(diffRows)
        );
    }

    /**
     * Extracts ONLY aggregate {@code passed} and {@code total} numeric counts
     * from {@code testResultsJson}. Never inspects or exposes individual test
     * entries, inputs, expected outputs, or actual outputs.
     */
    TestCounts extractAggregateTestCounts(String testResultsJson) {
        if (testResultsJson == null || testResultsJson.isBlank()) return null;
        try {
            JsonNode root = objectMapper.readTree(testResultsJson);
            if (!root.isObject()) return null;
            JsonNode passedNode = root.get("passed");
            JsonNode totalNode = root.get("total");
            if (passedNode == null || totalNode == null || !passedNode.isNumber() || !totalNode.isNumber()) {
                return null;
            }
            int passed = passedNode.asInt();
            int total = totalNode.asInt();
            if (total <= 0 || passed < 0 || passed > total) return null;
            return new TestCounts(passed, total);
        } catch (Exception e) {
            log.debug("Ignoring unparseable testResultsJson metadata");
            return null;
        }
    }

    // ---------- Helpers ----------

    private TrendResult computeOverallTrend(List<ExamResult> chronological) {
        List<ExamResult> scored = chronological.stream()
            .filter(r -> r.getMaxScore() > 0)
            .toList();
        if (scored.size() < 2) {
            return new TrendResult(false, "INSUFFICIENT_DATA", null);
        }
        int mid = scored.size() / 2;
        double firstAvg = scored.subList(0, mid).stream().mapToDouble(ExamResult::getPercentage).average().orElse(0.0);
        double secondAvg = scored.subList(mid, scored.size()).stream().mapToDouble(ExamResult::getPercentage).average().orElse(0.0);
        double delta = round1(secondAvg - firstAvg);
        String direction;
        if (delta >= TREND_DELTA_THRESHOLD) direction = "IMPROVING";
        else if (delta <= -TREND_DELTA_THRESHOLD) direction = "DECLINING";
        else direction = "STABLE";
        return new TrendResult(true, direction, delta);
    }

    private SectionMax computeSectionMaxMarks(ExamResult result, Map<Long, Question> cache) {
        Exam exam = result.getExam();
        if (exam == null || result.getStudent() == null) return new SectionMax(0, 0, 0, 0);
        Long studentId = result.getStudent().getId();

        List<Long> mcqIds = ShuffleUtil.resolveShownIds(studentId, parseIds(exam.getMcqQuestionIds()), exam.getRandomizeMcqCount());
        List<Long> codingIds = ShuffleUtil.resolveShownIds(studentId, parseIds(exam.getCodingQuestionIds()), exam.getRandomizeCodingCount());
        List<Long> sqlIds = parseIds(exam.getSqlQuestionIds());
        List<Long> webIds = parseIds(exam.getWebDevQuestionIds());

        return new SectionMax(
            sumMarks(mcqIds, cache),
            sumMarks(codingIds, cache),
            sumMarks(sqlIds, cache),
            sumMarks(webIds, cache)
        );
    }

    private int sumMarks(List<Long> ids, Map<Long, Question> cache) {
        if (ids == null || ids.isEmpty()) return 0;
        int sum = 0;
        for (Long id : new LinkedHashSet<>(ids)) {
            Question q = cache.computeIfAbsent(id, k -> questionRepository.findById(k).orElse(null));
            if (q != null && q.getMarks() > 0) sum += q.getMarks();
        }
        return sum;
    }

    private List<AttemptCodeSubmission> filterSubmissionsForResults(List<AttemptCodeSubmission> subs,
                                                                    List<ExamResult> allowedResults) {
        if (subs == null || subs.isEmpty() || allowedResults.isEmpty()) return List.of();
        Set<String> allowedKeys = new HashSet<>();
        for (ExamResult r : allowedResults) {
            if (r.getExam() != null && r.getStudent() != null) {
                allowedKeys.add(r.getExam().getId() + ":" + r.getStudent().getId());
            }
        }
        List<AttemptCodeSubmission> filtered = new ArrayList<>();
        for (AttemptCodeSubmission sub : subs) {
            if (sub == null || sub.getAttempt() == null || sub.getAttempt().getExam() == null
                    || sub.getAttempt().getStudent() == null) {
                continue;
            }
            String key = sub.getAttempt().getExam().getId() + ":" + sub.getAttempt().getStudent().getId();
            if (allowedKeys.contains(key)) filtered.add(sub);
        }
        return filtered;
    }

    /**
     * Deduplicates results per (examId, studentId), keeping the latest
     * {@code submittedAt} (tie-breaking by highest {@code id}).
     */
    private DedupeResult dedupeLatestByExamAndStudent(List<ExamResult> results) {
        Map<String, ExamResult> latest = new LinkedHashMap<>();
        int ignored = 0;
        for (ExamResult r : results) {
            Long eId = r.getExam() != null ? r.getExam().getId() : null;
            Long sId = r.getStudent() != null ? r.getStudent().getId() : null;
            if (eId == null || sId == null) continue;
            String key = eId + ":" + sId;
            ExamResult existing = latest.get(key);
            if (existing == null) {
                latest.put(key, r);
            } else {
                ignored++;
                if (isNewerResult(r, existing)) {
                    latest.put(key, r);
                }
            }
        }
        return new DedupeResult(new ArrayList<>(latest.values()), ignored);
    }

    private boolean isNewerResult(ExamResult candidate, ExamResult current) {
        int timeCmp = compareNullableTime(candidate.getSubmittedAt(), current.getSubmittedAt());
        if (timeCmp != 0) return timeCmp > 0;
        long cId = candidate.getId() != null ? candidate.getId() : 0L;
        long eId = current.getId() != null ? current.getId() : 0L;
        return cId > eId;
    }

    private boolean isNewerSubmission(AttemptCodeSubmission candidate, AttemptCodeSubmission current) {
        int timeCmp = compareNullableTime(candidate.getSubmittedAt(), current.getSubmittedAt());
        if (timeCmp != 0) return timeCmp > 0;
        long cId = candidate.getId() != null ? candidate.getId() : 0L;
        long eId = current.getId() != null ? current.getId() : 0L;
        return cId > eId;
    }

    private int compareNullableTime(LocalDateTime a, LocalDateTime b) {
        if (a != null && b != null) return a.compareTo(b);
        if (a != null) return 1;
        if (b != null) return -1;
        return 0;
    }

    private Comparator<ExamResult> chronologicalComparator() {
        return Comparator
            .comparing(ExamResult::getSubmittedAt, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(r -> r.getId() != null ? r.getId() : 0L);
    }

    private List<String> buildDataQualityNotes(int count,
                                               int hiddenExcluded,
                                               int duplicatesIgnored,
                                               boolean trendAvailable,
                                               CodingPerformanceSummary coding) {
        List<String> notes = new ArrayList<>();
        if (count == 0) {
            notes.add("No eligible completed exam results are available yet.");
            return List.copyOf(notes);
        }
        if (hiddenExcluded > 0) {
            notes.add(hiddenExcluded + " completed exam result(s) are not yet released by faculty and were excluded.");
        }
        if (duplicatesIgnored > 0) {
            notes.add(duplicatesIgnored + " older duplicate result record(s) were ignored in favor of the latest attempt.");
        }
        if (!trendAvailable) {
            notes.add("At least 2 eligible completed exams are required to compute an overall performance trend.");
        }
        if (coding.getTotalSubmissions() == 0) {
            notes.add("No persisted coding submission records were found for this report scope.");
        } else if (coding.getTotalTestsCount() == 0) {
            notes.add("Aggregate coding test-case counts are unavailable for the evaluated submissions.");
        }
        notes.add("Recommendations are deterministic and rule-based from recorded metrics only.");
        return List.copyOf(notes);
    }

    private Exam findExamAndAssertAccess(Long examId, User requester) {
        if (requester == null || (requester.getRole() != Role.ROLE_FACULTY && requester.getRole() != Role.ROLE_SUPERADMIN)) {
            throw new AccessDeniedException("Only authorized faculty or Head Admin can access exam performance reports");
        }
        Exam exam = examRepository.findById(examId)
            .orElseThrow(() -> new EntityNotFoundException("Exam not found: " + examId));
        if (requester.getRole() != Role.ROLE_SUPERADMIN && !isExamOwnedBy(exam, requester)) {
            throw new AccessDeniedException("Only the exam's creator or the Head Admin can access this exam's performance report");
        }
        return exam;
    }

    private boolean isExamOwnedBy(Exam exam, User actor) {
        return exam != null && exam.getCreatedBy() != null && actor != null
            && exam.getCreatedBy().getId().equals(actor.getId());
    }

    private String normalizeStatus(String status) {
        if (status == null || status.isBlank()) return "SUBMITTED";
        String upper = status.trim().toUpperCase(Locale.ROOT);
        return switch (upper) {
            case "ACCEPTED", "PARTIAL", "FAILED" -> upper;
            default -> "SUBMITTED";
        };
    }

    private String resolveExamTitle(ExamResult r) {
        if (r.getExamTitle() != null && !r.getExamTitle().isBlank()) return r.getExamTitle();
        return r.getExam() != null ? r.getExam().getTitle() : null;
    }

    private List<Long> parseIds(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<List<Long>>() {});
        } catch (Exception e) {
            return List.of();
        }
    }

    private Double ratioPctOrNull(int earned, int max) {
        return max > 0 ? round1(earned * 100.0 / max) : null;
    }

    private double round1(double val) {
        return Math.round(val * 10.0) / 10.0;
    }

    private static class CodingBucket {
        int total, accepted, partial, failed, submittedOnly;
        int passedTests, totalTests;
        double scoreSum;
        int scoreCount;

        void record(String status, TestCounts tc, Double scoreObtained) {
            total++;
            switch (status) {
                case "ACCEPTED" -> accepted++;
                case "PARTIAL" -> partial++;
                case "FAILED" -> failed++;
                default -> submittedOnly++;
            }
            if (tc != null) {
                passedTests += tc.passed();
                totalTests += tc.total();
            }
            if (scoreObtained != null) {
                scoreSum += scoreObtained;
                scoreCount++;
            }
        }

        Double acceptanceRateOrNull() {
            int graded = accepted + partial + failed;
            return graded > 0 ? Math.round(accepted * 1000.0 / graded) / 10.0 : null;
        }

        Double testPassRateOrNull() {
            return totalTests > 0 ? Math.round(passedTests * 1000.0 / totalTests) / 10.0 : null;
        }

        Double avgScoreOrNull() {
            return scoreCount > 0 ? Math.round((scoreSum / scoreCount) * 100.0) / 100.0 : null;
        }
    }

    record TestCounts(int passed, int total) {}

    private record SectionMax(int mcqMax, int codingMax, int sqlMax, int webMax) {}

    private record TrendResult(boolean available, String direction, Double deltaPct) {}

    private record DedupeResult(List<ExamResult> results, int duplicatesIgnored) {}
}
