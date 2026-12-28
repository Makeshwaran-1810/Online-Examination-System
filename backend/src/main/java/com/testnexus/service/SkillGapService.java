package com.testnexus.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.testnexus.dto.SkillGapDto.*;
import com.testnexus.entity.AttemptCodeSubmission;
import com.testnexus.entity.Exam;
import com.testnexus.entity.ExamResult;
import com.testnexus.entity.Question;
import com.testnexus.entity.Question.Difficulty;
import com.testnexus.entity.QuestionOption;
import com.testnexus.entity.QuestionTag;
import com.testnexus.entity.User;
import com.testnexus.entity.User.Role;
import com.testnexus.repository.AttemptCodeSubmissionRepository;
import com.testnexus.repository.ExamRepository;
import com.testnexus.repository.ExamResultRepository;
import com.testnexus.repository.QuestionOptionRepository;
import com.testnexus.repository.QuestionRepository;
import com.testnexus.repository.QuestionTagRepository;
import com.testnexus.repository.UserRepository;
import com.testnexus.util.ShuffleUtil;
import jakarta.persistence.EntityNotFoundException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.stream.Collectors;

/**
 * Computes topic-wise, tag-wise, type-wise, and difficulty-weighted skill gap
 * analytics strictly from completed ExamResult and persisted grading records.
 *
 * Missing/unscorable question details are skipped rather than imputed as zero.
 */
@Service
public class SkillGapService {
    private static final Logger log = LoggerFactory.getLogger(SkillGapService.class);

    public static final double STRONG_THRESHOLD = 75.0;
    public static final double DEVELOPING_THRESHOLD = 50.0;
    public static final String LEVEL_STRONG = "Strong";
    public static final String LEVEL_DEVELOPING = "Developing";
    public static final String LEVEL_NEEDS_IMPROVEMENT = "Needs Improvement";

    private static final double TREND_DELTA_THRESHOLD = 5.0;

    private final ExamResultRepository examResultRepository;
    private final ExamRepository examRepository;
    private final UserRepository userRepository;
    private final QuestionRepository questionRepository;
    private final QuestionOptionRepository questionOptionRepository;
    private final QuestionTagRepository questionTagRepository;
    private final AttemptCodeSubmissionRepository codeSubmissionRepository;
    private final ObjectMapper objectMapper;

    public SkillGapService(ExamResultRepository examResultRepository,
                           ExamRepository examRepository,
                           UserRepository userRepository,
                           QuestionRepository questionRepository,
                           QuestionOptionRepository questionOptionRepository,
                           QuestionTagRepository questionTagRepository,
                           AttemptCodeSubmissionRepository codeSubmissionRepository,
                           ObjectMapper objectMapper) {
        this.examResultRepository = examResultRepository;
        this.examRepository = examRepository;
        this.userRepository = userRepository;
        this.questionRepository = questionRepository;
        this.questionOptionRepository = questionOptionRepository;
        this.questionTagRepository = questionTagRepository;
        this.codeSubmissionRepository = codeSubmissionRepository;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public StudentSkillReport analyzeStudentSelf(User student) {
        if (student == null || student.getRole() != Role.ROLE_STUDENT) {
            throw new AccessDeniedException("Only students can access their personal skill endpoint");
        }
        List<ExamResult> completed = dedupeLatestByExamAndStudent(
                examResultRepository.findByStudentId(student.getId()).stream()
                        .filter(r -> !r.isNotAttempted())
                        .toList());

        int hiddenCount = (int) completed.stream().filter(r -> !r.isShowResult()).count();
        List<ExamResult> visible = completed.stream()
                .filter(ExamResult::isShowResult)
                .sorted(Comparator.comparing(ExamResult::getSubmittedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();

        List<AttemptCodeSubmission> codeSubs = visible.isEmpty()
                ? List.of()
                : codeSubmissionRepository.findByAttemptStudentId(student.getId());

        return buildStudentReport(student, visible, codeSubs, "ALL_RELEASED", hiddenCount);
    }

    @Transactional(readOnly = true)
    public StudentSkillReport analyzeStudentForStaff(Long studentId, User requester) {
        if (requester == null || (requester.getRole() != Role.ROLE_FACULTY && requester.getRole() != Role.ROLE_SUPERADMIN)) {
            throw new AccessDeniedException("Only authorized faculty or Head Admin can view another student's skill analysis");
        }
        User student = userRepository.findById(studentId)
                .orElseThrow(() -> new EntityNotFoundException("Student not found: " + studentId));

        boolean isSuperAdmin = requester.getRole() == Role.ROLE_SUPERADMIN;
        List<ExamResult> scoped = dedupeLatestByExamAndStudent(
                examResultRepository.findByStudentId(studentId).stream()
                        .filter(r -> !r.isNotAttempted())
                        .filter(r -> isSuperAdmin || isExamOwnedBy(r.getExam(), requester))
                        .toList()).stream()
                .sorted(Comparator.comparing(ExamResult::getSubmittedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();

        if (!isSuperAdmin && scoped.isEmpty()) {
            throw new AccessDeniedException("You are not authorized to view skill analysis for this student");
        }

        List<AttemptCodeSubmission> codeSubs = scoped.isEmpty()
                ? List.of()
                : codeSubmissionRepository.findByAttemptStudentId(studentId);

        String scope = isSuperAdmin ? "ALL_EXAMS" : "FACULTY_EXAMS";
        return buildStudentReport(student, scoped, codeSubs, scope, 0);
    }

    @Transactional(readOnly = true)
    public ExamSkillReport analyzeExamForStaff(Long examId, User requester) {
        Exam exam = findExamAndAssertAccess(examId, requester);

        List<ExamResult> results = dedupeLatestByExamAndStudent(
                examResultRepository.findByExamId(examId).stream()
                        .filter(r -> !r.isNotAttempted())
                        .toList());
        List<AttemptCodeSubmission> codeSubs = results.isEmpty()
                ? List.of()
                : codeSubmissionRepository.findByAttemptExamId(examId);

        SharedLookupCache cache = new SharedLookupCache(codeSubs);
        AggregationContext ctx = new AggregationContext(cache);
        for (ExamResult r : results) {
            processResult(r, ctx, false);
        }

        ExamSkillReport report = new ExamSkillReport();
        report.examId = exam.getId();
        report.examTitle = exam.getTitle();
        report.studentsAnalyzed = results.size();
        report.unscorableQuestionsSkipped = ctx.unscorableQuestionsSkipped;
        report.totalEarnedMarks = round2(ctx.totalEarned);
        report.totalMaxMarks = round2(ctx.totalMax);
        report.classAccuracyPct = ctx.totalMax > 0 ? round1(ctx.totalEarned * 100.0 / ctx.totalMax) : null;
        report.topics = buildTopicSkills(ctx, true);
        report.strongTopics = filterByLevel(report.topics, LEVEL_STRONG, true);
        report.developingTopics = filterByLevel(report.topics, LEVEL_DEVELOPING, false);
        report.needsImprovementTopics = filterByLevel(report.topics, LEVEL_NEEDS_IMPROVEMENT, false);
        report.dataNotes = ctx.notes();
        return report;
    }

    /**
     * Returns lightweight per-student skill summaries for a single authorized exam,
     * sorted weakest-first. Reuses the exact same calculation pipeline (no duplication).
     */
    @Transactional(readOnly = true)
    public List<StudentSkillSummary> analyzeExamStudentsForStaff(Long examId, User requester) {
        findExamAndAssertAccess(examId, requester);
        List<ExamResult> results = dedupeLatestByExamAndStudent(
                examResultRepository.findByExamId(examId).stream()
                        .filter(r -> !r.isNotAttempted() && r.getStudent() != null)
                        .toList());
        if (results.isEmpty()) return List.of();

        List<AttemptCodeSubmission> codeSubs = codeSubmissionRepository.findByAttemptExamId(examId);
        SharedLookupCache sharedCache = new SharedLookupCache(codeSubs);
        List<StudentSkillSummary> summaries = new ArrayList<>();

        for (ExamResult r : results) {
            AggregationContext ctx = new AggregationContext(sharedCache);
            processResult(r, ctx, false);
            List<TopicSkill> topics = buildTopicSkills(ctx, true);

            StudentSkillSummary s = new StudentSkillSummary();
            s.studentId = r.getStudent().getId();
            s.studentName = r.getStudent().getName();
            s.totalEarnedMarks = round2(ctx.totalEarned);
            s.totalMaxMarks = round2(ctx.totalMax);
            s.overallAccuracyPct = ctx.totalMax > 0 ? round1(ctx.totalEarned * 100.0 / ctx.totalMax) : null;
            s.level = s.overallAccuracyPct != null ? classifyLevel(s.overallAccuracyPct) : null;
            s.strongTopicsCount = (int) topics.stream().filter(t -> LEVEL_STRONG.equals(t.level)).count();
            s.developingTopicsCount = (int) topics.stream().filter(t -> LEVEL_DEVELOPING.equals(t.level)).count();
            s.needsImprovementTopicsCount = (int) topics.stream().filter(t -> LEVEL_NEEDS_IMPROVEMENT.equals(t.level)).count();
            if (!topics.isEmpty()) {
                // buildTopicSkills sorts ascending by accuracyPct
                s.weakestTopic = topics.get(0).topic;
                s.weakestAccuracyPct = topics.get(0).accuracyPct;
            }
            summaries.add(s);
        }

        summaries.sort(Comparator.comparing(s -> s.overallAccuracyPct, Comparator.nullsLast(Comparator.naturalOrder())));
        return summaries;
    }

    private Exam findExamAndAssertAccess(Long examId, User requester) {
        Exam exam = examRepository.findById(examId)
                .orElseThrow(() -> new EntityNotFoundException("Exam not found: " + examId));
        boolean isSuperAdmin = requester != null && requester.getRole() == Role.ROLE_SUPERADMIN;
        if (!isSuperAdmin && !isExamOwnedBy(exam, requester)) {
            throw new AccessDeniedException("Only the exam's creator faculty or the Head Admin can view exam skill analysis");
        }
        return exam;
    }

    static String classifyLevel(double accuracyPct) {
        if (accuracyPct >= STRONG_THRESHOLD) return LEVEL_STRONG;
        if (accuracyPct >= DEVELOPING_THRESHOLD) return LEVEL_DEVELOPING;
        return LEVEL_NEEDS_IMPROVEMENT;
    }

    static double difficultyWeight(Difficulty difficulty) {
        if (difficulty == null) return 1.0;
        return switch (difficulty) {
            case Easy -> 1.0;
            case Medium -> 1.25;
            case Hard -> 1.5;
        };
    }

    private StudentSkillReport buildStudentReport(User student,
                                                  List<ExamResult> results,
                                                  List<AttemptCodeSubmission> codeSubs,
                                                  String scope,
                                                  int hiddenResultsExcluded) {
        SharedLookupCache cache = new SharedLookupCache(codeSubs);
        AggregationContext ctx = new AggregationContext(cache);
        for (ExamResult r : results) {
            processResult(r, ctx, true);
        }

        StudentSkillReport report = new StudentSkillReport();
        report.studentId = student.getId();
        report.studentName = student.getName();
        report.scope = scope;
        report.examsAnalyzed = results.size();
        report.hiddenResultsExcluded = hiddenResultsExcluded;
        report.unscorableQuestionsSkipped = ctx.unscorableQuestionsSkipped;
        report.totalEarnedMarks = round2(ctx.totalEarned);
        report.totalMaxMarks = round2(ctx.totalMax);
        report.overallAccuracyPct = ctx.totalMax > 0 ? round1(ctx.totalEarned * 100.0 / ctx.totalMax) : null;
        report.overallDifficultyWeightedPct = ctx.totalWeightedMax > 0
                ? round1(ctx.totalWeightedEarned * 100.0 / ctx.totalWeightedMax)
                : null;
        report.topics = buildTopicSkills(ctx, false);
        report.tags = buildTagSkills(ctx);
        report.questionTypes = buildQuestionTypeSkills(ctx);
        report.strongTopics = filterByLevel(report.topics, LEVEL_STRONG, true);
        report.developingTopics = filterByLevel(report.topics, LEVEL_DEVELOPING, false);
        report.needsImprovementTopics = filterByLevel(report.topics, LEVEL_NEEDS_IMPROVEMENT, false);
        report.dataNotes = ctx.notes();
        if (hiddenResultsExcluded > 0) {
            report.dataNotes.add(hiddenResultsExcluded + " completed exam(s) were excluded because results are not released yet.");
        }
        return report;
    }

    private void processResult(ExamResult r, AggregationContext ctx, boolean recordHistory) {
        Exam exam = r.getExam();
        if (exam == null || r.getStudent() == null) return;
        Long studentId = r.getStudent().getId();
        Long examId = exam.getId();
        String examTitle = r.getExamTitle() != null ? r.getExamTitle() : exam.getTitle();

        JsonNode execDetails = extractExecutionDetails(r.getAnswerSnapshot());
        Map<Long, Integer> mcqAnswers = parseIntMap(r.getMcqAnswersSnapshot());

        // 1. MCQ
        List<Long> mcqIds = dedupeIds(ShuffleUtil.resolveShownIds(studentId, dedupeIds(parseIds(exam.getMcqQuestionIds())), exam.getRandomizeMcqCount()));
        for (Long qId : mcqIds) {
            Question q = ctx.getQuestion(qId);
            if (q == null || q.getMarks() <= 0) { ctx.unscorableQuestionsSkipped++; continue; }
            List<QuestionOption> options = ctx.getOptions(qId);
            if (options.isEmpty()) { ctx.unscorableQuestionsSkipped++; continue; }
            int correctIdx = findCorrectOptionIndex(options);
            if (correctIdx < 0) { ctx.unscorableQuestionsSkipped++; continue; }
            Integer given = mcqAnswers.get(qId);
            if (exam.isRandomizeOpts()) {
                correctIdx = ShuffleUtil.toDisplayIndex(studentId, qId, options.size(), correctIdx);
            }
            double earned = (given != null && given.equals(correctIdx)) ? q.getMarks() : 0.0;
            ctx.record(q, "MCQ", earned, q.getMarks(), examId, examTitle, r.getSubmittedAt(), recordHistory, false);
        }

        // 2. CODING (prefers persisted AttemptCodeSubmission, falls back to answerSnapshot.executionDetails)
        List<Long> codingIds = dedupeIds(ShuffleUtil.resolveShownIds(studentId, dedupeIds(parseIds(exam.getCodingQuestionIds())), exam.getRandomizeCodingCount()));
        for (Long qId : codingIds) {
            Question q = ctx.getQuestion(qId);
            if (q == null || q.getMarks() <= 0) { ctx.unscorableQuestionsSkipped++; continue; }
            Double earned = resolveCodingEarnedMarks(studentId, examId, q, execDetails, ctx);
            if (earned == null) {
                ctx.unscorableQuestionsSkipped++;
                continue;
            }
            ctx.record(q, "CODING", earned, q.getMarks(), examId, examTitle, r.getSubmittedAt(), recordHistory, true);
        }

        // 3. SQL (from H2 sandbox executionDetails)
        for (Long qId : dedupeIds(parseIds(exam.getSqlQuestionIds()))) {
            Question q = ctx.getQuestion(qId);
            if (q == null || q.getMarks() <= 0) { ctx.unscorableQuestionsSkipped++; continue; }
            Double earned = resolveSqlEarnedMarks(q, execDetails);
            if (earned == null) {
                ctx.unscorableQuestionsSkipped++;
                continue;
            }
            ctx.record(q, "SQL", earned, q.getMarks(), examId, examTitle, r.getSubmittedAt(), recordHistory, false);
        }

        // 4. WEBDEV (only when GradingService recorded explicit hasContent; flagged as heuristic)
        for (Long qId : dedupeIds(parseIds(exam.getWebDevQuestionIds()))) {
            Question q = ctx.getQuestion(qId);
            if (q == null || q.getMarks() <= 0) { ctx.unscorableQuestionsSkipped++; continue; }
            Double earned = resolveWebEarnedMarks(q, execDetails);
            if (earned == null) {
                ctx.unscorableQuestionsSkipped++;
                continue;
            }
            ctx.usedWebHeuristic = true;
            ctx.record(q, "WEBDEV", earned, q.getMarks(), examId, examTitle, r.getSubmittedAt(), recordHistory, false);
        }
    }

    private Double resolveCodingEarnedMarks(Long studentId, Long examId, Question q, JsonNode execDetails, AggregationContext ctx) {
        AttemptCodeSubmission sub = ctx.findCodeSubmission(studentId, examId, q.getId());
        if (sub != null && sub.getScoreObtained() != null) {
            return clamp(sub.getScoreObtained(), 0.0, q.getMarks());
        }
        JsonNode detail = execDetails != null ? execDetails.get(String.valueOf(q.getId())) : null;
        if (detail != null && detail.isObject()) {
            if (detail.hasNonNull("scoreObtained")) {
                return clamp(detail.get("scoreObtained").asDouble(), 0.0, q.getMarks());
            }
            if (detail.hasNonNull("passed") && detail.hasNonNull("total")) {
                int total = detail.get("total").asInt();
                int passed = detail.get("passed").asInt();
                if (total > 0) {
                    return (double) Math.round(passed * ((double) q.getMarks() / total));
                }
            }
        }
        return null;
    }

    private Double resolveSqlEarnedMarks(Question q, JsonNode execDetails) {
        JsonNode detail = execDetails != null ? execDetails.get(String.valueOf(q.getId())) : null;
        if (detail == null || !detail.isObject()) return null;
        if (!detail.hasNonNull("matchedRows") || !detail.hasNonNull("totalRows")) return null;
        int totalRows = detail.get("totalRows").asInt();
        int matchedRows = detail.get("matchedRows").asInt();
        if (totalRows <= 0) return null;
        return clamp((double) Math.round(matchedRows * ((double) q.getMarks() / totalRows)), 0.0, q.getMarks());
    }

    private Double resolveWebEarnedMarks(Question q, JsonNode execDetails) {
        JsonNode detail = execDetails != null ? execDetails.get(String.valueOf(q.getId())) : null;
        if (detail == null || !detail.isObject() || !detail.hasNonNull("hasContent")) return null;
        return detail.get("hasContent").asBoolean() ? (double) q.getMarks() : 0.0;
    }

    private List<TopicSkill> buildTopicSkills(AggregationContext ctx, boolean singleExamScope) {
        List<TopicSkill> list = new ArrayList<>();
        for (TopicAcc acc : ctx.topics.values()) {
            if (acc.maxMarks <= 0) continue;
            TopicSkill ts = new TopicSkill();
            ts.topic = acc.displayTopic;
            ts.questionsAttempted = acc.count;
            ts.questionsCorrectOrFull = acc.fullCount;
            ts.questionsPartial = acc.partialCount;
            ts.questionsSkippedOrZero = acc.zeroCount;
            ts.examsCovered = singleExamScope ? 1 : acc.examPoints.size();
            ts.earnedMarks = round2(acc.earnedMarks);
            ts.maxMarks = round2(acc.maxMarks);
            ts.accuracyPct = round1(acc.earnedMarks * 100.0 / acc.maxMarks);
            ts.difficultyWeightedPct = acc.weightedMax > 0 ? round1(acc.weightedEarned * 100.0 / acc.weightedMax) : ts.accuracyPct;
            ts.level = classifyLevel(ts.accuracyPct);
            ts.difficulties = acc.difficulties.values().stream()
                    .map(d -> {
                        DifficultySkill ds = new DifficultySkill();
                        ds.difficulty = d.label;
                        ds.questionsCount = d.count;
                        ds.earnedMarks = round2(d.earned);
                        ds.maxMarks = round2(d.max);
                        ds.accuracyPct = d.max > 0 ? round1(d.earned * 100.0 / d.max) : 0.0;
                        return ds;
                    }).toList();
            ts.history = acc.examPoints.values().stream()
                    .sorted(Comparator.comparing(p -> p.submittedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                    .peek(p -> {
                        p.earnedMarks = round2(p.earnedMarks);
                        p.maxMarks = round2(p.maxMarks);
                        p.accuracyPct = p.maxMarks > 0 ? round1(p.earnedMarks * 100.0 / p.maxMarks) : 0.0;
                    }).toList();
            ts.trend = computeTrend(ts.history);
            list.add(ts);
        }
        list.sort(Comparator.comparingDouble(t -> t.accuracyPct));
        return list;
    }

    private List<TagSkill> buildTagSkills(AggregationContext ctx) {
        return ctx.tags.values().stream()
                .filter(a -> a.max > 0)
                .map(a -> {
                    TagSkill t = new TagSkill();
                    t.tag = a.label;
                    t.questionsCount = a.count;
                    t.earnedMarks = round2(a.earned);
                    t.maxMarks = round2(a.max);
                    t.accuracyPct = round1(a.earned * 100.0 / a.max);
                    t.level = classifyLevel(t.accuracyPct);
                    return t;
                })
                .sorted(Comparator.comparingDouble(t -> t.accuracyPct))
                .toList();
    }

    private List<QuestionTypeSkill> buildQuestionTypeSkills(AggregationContext ctx) {
        return ctx.types.values().stream()
                .filter(a -> a.max > 0)
                .map(a -> {
                    QuestionTypeSkill q = new QuestionTypeSkill();
                    q.questionType = a.label;
                    q.questionsCount = a.count;
                    q.earnedMarks = round2(a.earned);
                    q.maxMarks = round2(a.max);
                    q.accuracyPct = round1(a.earned * 100.0 / a.max);
                    q.level = classifyLevel(q.accuracyPct);
                    return q;
                }).toList();
    }

    private String computeTrend(List<TopicAttemptPoint> history) {
        if (history == null || history.size() < 2) return "INSUFFICIENT_DATA";
        double latest = history.get(history.size() - 1).accuracyPct;
        double previous = history.get(history.size() - 2).accuracyPct;
        double delta = latest - previous;
        if (delta >= TREND_DELTA_THRESHOLD) return "IMPROVING";
        if (delta <= -TREND_DELTA_THRESHOLD) return "DECLINING";
        return "STABLE";
    }

    private List<TopicSkill> filterByLevel(List<TopicSkill> all, String level, boolean descending) {
        return all.stream()
                .filter(t -> level.equals(t.level))
                .sorted(descending
                        ? Comparator.comparingDouble((TopicSkill t) -> t.accuracyPct).reversed()
                        : Comparator.comparingDouble(t -> t.accuracyPct))
                .collect(Collectors.toList());
    }

    private boolean isExamOwnedBy(Exam exam, User user) {
        return exam != null && exam.getCreatedBy() != null && user != null
                && exam.getCreatedBy().getId().equals(user.getId());
    }

    private int findCorrectOptionIndex(List<QuestionOption> options) {
        for (int i = 0; i < options.size(); i++) {
            if (options.get(i).isCorrect()) return i;
        }
        return -1;
    }

    private JsonNode extractExecutionDetails(String answerSnapshot) {
        if (answerSnapshot == null || answerSnapshot.isBlank()) return null;
        try {
            JsonNode root = objectMapper.readTree(answerSnapshot);
            JsonNode details = root.get("executionDetails");
            return details != null && details.isObject() ? details : null;
        } catch (Exception e) {
            log.debug("Could not parse answerSnapshot for skill analysis: {}", e.getMessage());
            return null;
        }
    }

    private List<Long> parseIds(String json) {
        if (json == null || json.isBlank()) return List.of();
        try { return objectMapper.readValue(json, new TypeReference<List<Long>>() {}); }
        catch (Exception e) { return List.of(); }
    }

    private Map<Long, Integer> parseIntMap(String json) {
        if (json == null || json.isBlank()) return Map.of();
        try {
            Map<String, Integer> raw = objectMapper.readValue(json, new TypeReference<Map<String, Integer>>() {});
            Map<Long, Integer> out = new HashMap<>();
            raw.forEach((k, v) -> {
                if (k == null || v == null) return;
                try { out.put(Long.valueOf(k), v); } catch (NumberFormatException ignored) {}
            });
            return out;
        } catch (Exception e) { return Map.of(); }
    }

    private static List<Long> dedupeIds(List<Long> ids) {
        if (ids == null || ids.size() <= 1) return ids == null ? List.of() : ids;
        return new ArrayList<>(new LinkedHashSet<>(ids));
    }

    private List<ExamResult> dedupeLatestByExamAndStudent(List<ExamResult> results) {
        if (results == null || results.size() <= 1) return results == null ? List.of() : results;
        Map<String, ExamResult> latest = new LinkedHashMap<>();
        for (ExamResult r : results) {
            if (r.getExam() == null || r.getStudent() == null || r.getExam().getId() == null || r.getStudent().getId() == null) {
                continue;
            }
            String key = r.getExam().getId() + ":" + r.getStudent().getId();
            ExamResult prev = latest.get(key);
            if (prev == null || isNewerResult(r, prev)) {
                latest.put(key, r);
            }
        }
        return new ArrayList<>(latest.values());
    }

    private boolean isNewerResult(ExamResult candidate, ExamResult current) {
        if (candidate.getSubmittedAt() != null && current.getSubmittedAt() != null) {
            int cmp = candidate.getSubmittedAt().compareTo(current.getSubmittedAt());
            if (cmp != 0) return cmp > 0;
        } else if (candidate.getSubmittedAt() != null) {
            return true;
        } else if (current.getSubmittedAt() != null) {
            return false;
        }
        long cid = candidate.getId() != null ? candidate.getId() : 0L;
        long curId = current.getId() != null ? current.getId() : 0L;
        return cid >= curId;
    }

    private static double clamp(double value, double min, double max) {
        return Math.max(min, Math.min(max, value));
    }

    private static double round1(double v) { return Math.round(v * 10.0) / 10.0; }
    private static double round2(double v) { return Math.round(v * 100.0) / 100.0; }

    private static String normalizeTopic(String raw) {
        if (raw == null || raw.isBlank()) return "General";
        return raw.trim();
    }

    // ── Shared lookup cache (avoids N+1 DB queries across students in an exam) ─
    private class SharedLookupCache {
        final Map<Long, Question> questionCache = new HashMap<>();
        final Map<Long, List<QuestionOption>> optionCache = new HashMap<>();
        final Map<Long, List<QuestionTag>> tagCache = new HashMap<>();
        final Map<String, AttemptCodeSubmission> codeSubMap = new HashMap<>();

        SharedLookupCache(List<AttemptCodeSubmission> codeSubs) {
            if (codeSubs != null) {
                for (AttemptCodeSubmission s : codeSubs) {
                    if (s.getAttempt() != null && s.getAttempt().getStudent() != null
                            && s.getAttempt().getExam() != null && s.getQuestion() != null) {
                        String key = s.getAttempt().getStudent().getId() + ":" + s.getAttempt().getExam().getId() + ":" + s.getQuestion().getId();
                        codeSubMap.put(key, s);
                    }
                }
            }
        }

        AttemptCodeSubmission findCodeSubmission(Long studentId, Long examId, Long questionId) {
            return codeSubMap.get(studentId + ":" + examId + ":" + questionId);
        }

        Question getQuestion(Long qId) {
            return questionCache.computeIfAbsent(qId, id -> questionRepository.findById(id).orElse(null));
        }

        List<QuestionOption> getOptions(Long qId) {
            return optionCache.computeIfAbsent(qId, questionOptionRepository::findByQuestionIdOrderById);
        }

        List<QuestionTag> getTags(Long qId) {
            return tagCache.computeIfAbsent(qId, questionTagRepository::findByQuestionId);
        }
    }

    // ── Per-report accumulator reusing SharedLookupCache ──────────────────────
    private class AggregationContext {
        final SharedLookupCache cache;
        final Map<String, TopicAcc> topics = new LinkedHashMap<>();
        final Map<String, SimpleAcc> tags = new LinkedHashMap<>();
        final Map<String, SimpleAcc> types = new LinkedHashMap<>();

        double totalEarned, totalMax, totalWeightedEarned, totalWeightedMax;
        int unscorableQuestionsSkipped;
        boolean usedWebHeuristic;

        AggregationContext(SharedLookupCache cache) { this.cache = cache; }

        AttemptCodeSubmission findCodeSubmission(Long studentId, Long examId, Long questionId) {
            return cache.findCodeSubmission(studentId, examId, questionId);
        }

        Question getQuestion(Long qId) { return cache.getQuestion(qId); }
        List<QuestionOption> getOptions(Long qId) { return cache.getOptions(qId); }
        List<QuestionTag> getTags(Long qId) { return cache.getTags(qId); }

        void record(Question q, String qType, double earned, double max,
                    Long examId, String examTitle, java.time.LocalDateTime submittedAt,
                    boolean recordHistory, boolean includeTags) {
            double weight = difficultyWeight(q.getDifficulty());
            totalEarned += earned;
            totalMax += max;
            totalWeightedEarned += earned * weight;
            totalWeightedMax += max * weight;

            String topicDisplay = normalizeTopic(q.getTopic());
            String topicKey = topicDisplay.toLowerCase(Locale.ROOT);
            TopicAcc tAcc = topics.computeIfAbsent(topicKey, k -> new TopicAcc(topicDisplay));
            tAcc.add(q.getDifficulty(), earned, max, weight, examId, examTitle, submittedAt, recordHistory);

            types.computeIfAbsent(qType, SimpleAcc::new).add(earned, max);

            if (includeTags) {
                for (QuestionTag tag : getTags(q.getId())) {
                    if (tag.getTag() == null || tag.getTag().isBlank()) continue;
                    String label = tag.getTag().trim();
                    tags.computeIfAbsent(label.toLowerCase(Locale.ROOT), k -> new SimpleAcc(label)).add(earned, max);
                }
            }
        }

        List<String> notes() {
            List<String> list = new ArrayList<>();
            if (unscorableQuestionsSkipped > 0) {
                list.add(unscorableQuestionsSkipped + " question(s) lacked reliable scoring records and were excluded rather than counted as zero.");
            }
            if (usedWebHeuristic) {
                list.add("Web Development scores reflect the existing content-presence grading rule rather than automated rubric checks.");
            }
            return list;
        }
    }

    private static class TopicAcc {
        final String displayTopic;
        int count, fullCount, partialCount, zeroCount;
        double earnedMarks, maxMarks, weightedEarned, weightedMax;
        final Map<String, SimpleAcc> difficulties = new LinkedHashMap<>();
        final Map<Long, TopicAttemptPoint> examPoints = new LinkedHashMap<>();

        TopicAcc(String displayTopic) { this.displayTopic = displayTopic; }

        void add(Difficulty diff, double earned, double max, double weight,
                 Long examId, String examTitle, java.time.LocalDateTime submittedAt, boolean recordHistory) {
            count++;
            if (earned >= max && max > 0) fullCount++;
            else if (earned > 0) partialCount++;
            else zeroCount++;

            earnedMarks += earned;
            maxMarks += max;
            weightedEarned += earned * weight;
            weightedMax += max * weight;

            String diffLabel = diff != null ? diff.name() : "Unspecified";
            difficulties.computeIfAbsent(diffLabel, SimpleAcc::new).add(earned, max);

            if (recordHistory && examId != null) {
                TopicAttemptPoint pt = examPoints.computeIfAbsent(examId, id -> {
                    TopicAttemptPoint p = new TopicAttemptPoint();
                    p.examId = id;
                    p.examTitle = examTitle;
                    p.submittedAt = submittedAt;
                    return p;
                });
                pt.earnedMarks += earned;
                pt.maxMarks += max;
            }
        }
    }

    private static class SimpleAcc {
        final String label;
        int count;
        double earned, max;

        SimpleAcc(String label) { this.label = label; }

        void add(double earned, double max) {
            this.count++;
            this.earned += earned;
            this.max += max;
        }
    }
}
