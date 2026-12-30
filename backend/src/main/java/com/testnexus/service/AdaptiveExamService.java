package com.testnexus.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.testnexus.dto.AdaptiveDto.*;
import com.testnexus.dto.SkillGapDto;
import com.testnexus.entity.ActivityLog;
import com.testnexus.entity.ActivityLog.EventType;
import com.testnexus.entity.AdaptiveModelSnapshot;
import com.testnexus.entity.AdaptiveResponse;
import com.testnexus.entity.AdaptiveSession;
import com.testnexus.entity.AdaptiveSession.ModelType;
import com.testnexus.entity.AdaptiveSession.SessionStatus;
import com.testnexus.entity.Exam;
import com.testnexus.entity.Exam.ExamStatus;
import com.testnexus.entity.ExamAttempt;
import com.testnexus.entity.ExamAttempt.AttemptStatus;
import com.testnexus.entity.ExamResult;
import com.testnexus.entity.Question;
import com.testnexus.entity.Question.QuestionType;
import com.testnexus.entity.QuestionOption;
import com.testnexus.entity.User;
import com.testnexus.entity.User.Role;
import com.testnexus.repository.ActivityLogRepository;
import com.testnexus.repository.AdaptiveModelSnapshotRepository;
import com.testnexus.repository.AdaptiveResponseRepository;
import com.testnexus.repository.AdaptiveSessionRepository;
import com.testnexus.repository.ExamAttemptRepository;
import com.testnexus.repository.ExamRepository;
import com.testnexus.repository.ExamResultRepository;
import com.testnexus.repository.QuestionOptionRepository;
import com.testnexus.repository.QuestionRepository;
import com.testnexus.service.AbilityEstimator.AbilityState;
import com.testnexus.service.AbilityEstimator.PriorEvidence;
import com.testnexus.service.AbilityEstimator.TopicEvidence;
import com.testnexus.service.AdaptiveRuleEngine.CandidateQuestion;
import com.testnexus.service.AdaptiveRuleEngine.DifficultyTier;
import com.testnexus.service.AdaptiveRuleEngine.SelectionContext;
import com.testnexus.service.AdaptiveRuleEngine.SelectionPolicy;
import com.testnexus.service.AdaptiveRuleEngine.SelectionResult;
import com.testnexus.service.AdaptiveRuleEngine.SelectionStatus;
import com.testnexus.service.GradingService.McqQuestionGrade;
import com.testnexus.service.LogisticRegressionModelService.ModelWeights;
import com.testnexus.service.LogisticRegressionModelService.ReadinessReport;
import com.testnexus.service.LogisticRegressionModelService.TrainingResult;
import com.testnexus.service.LogisticRegressionModelService.TrainingSample;
import com.testnexus.util.ShuffleUtil;
import com.testnexus.websocket.ExamTimerStore;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityNotFoundException;
import jakarta.persistence.PersistenceContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * Orchestrates server-authoritative adaptive MCQ exam sessions using the
 * approved Hybrid ML + Rule-Based architecture:
 * <ul>
 *   <li>Ability estimation: {@link IrtOnlineEstimator} (default/fallback) or
 *       a validated {@link LogisticRegressionModelService} model snapshot.</li>
 *   <li>Question selection: deterministic {@link AdaptiveRuleEngine}.</li>
 *   <li>Official grading &amp; result persistence: reuses
 *       {@link GradingService#gradeSingleMcq} and standard {@link ExamResult}
 *       records. Latent {@code theta} is never used as an official mark/grade.</li>
 * </ul>
 */
@Service
public class AdaptiveExamService {
    private static final Logger log = LoggerFactory.getLogger(AdaptiveExamService.class);

    private final AdaptiveSessionRepository sessionRepository;
    private final AdaptiveResponseRepository responseRepository;
    private final AdaptiveModelSnapshotRepository snapshotRepository;
    private final ExamRepository examRepository;
    private final ExamAttemptRepository attemptRepository;
    private final ExamResultRepository resultRepository;
    private final QuestionRepository questionRepository;
    private final QuestionOptionRepository questionOptionRepository;
    private final ActivityLogRepository activityLogRepository;
    private final GradingService gradingService;
    private final IrtOnlineEstimator irtEstimator;
    private final AdaptiveRuleEngine ruleEngine;
    private final LogisticRegressionModelService lrModelService;
    private final SkillGapService skillGapService;
    private final ExamTimerStore examTimerStore;
    private final ObjectMapper objectMapper;

    @PersistenceContext
    private EntityManager entityManager;

    public record StartResult(boolean created, StudentAdaptiveStateResponse state) {}

    private record ActiveModel(ModelType type, ModelWeights weights) {}

    private record ValidatedExamPool(List<CandidateQuestion> pool,
                                     Map<Long, Question> questionMap,
                                     SelectionPolicy policy,
                                     int targetCount,
                                     int equalMarks) {}

    public AdaptiveExamService(AdaptiveSessionRepository sessionRepository,
                               AdaptiveResponseRepository responseRepository,
                               AdaptiveModelSnapshotRepository snapshotRepository,
                               ExamRepository examRepository,
                               ExamAttemptRepository attemptRepository,
                               ExamResultRepository resultRepository,
                               QuestionRepository questionRepository,
                               QuestionOptionRepository questionOptionRepository,
                               ActivityLogRepository activityLogRepository,
                               GradingService gradingService,
                               IrtOnlineEstimator irtEstimator,
                               AdaptiveRuleEngine ruleEngine,
                               LogisticRegressionModelService lrModelService,
                               SkillGapService skillGapService,
                               ExamTimerStore examTimerStore,
                               ObjectMapper objectMapper) {
        this.sessionRepository = sessionRepository;
        this.responseRepository = responseRepository;
        this.snapshotRepository = snapshotRepository;
        this.examRepository = examRepository;
        this.attemptRepository = attemptRepository;
        this.resultRepository = resultRepository;
        this.questionRepository = questionRepository;
        this.questionOptionRepository = questionOptionRepository;
        this.activityLogRepository = activityLogRepository;
        this.gradingService = gradingService;
        this.irtEstimator = irtEstimator;
        this.ruleEngine = ruleEngine;
        this.lrModelService = lrModelService;
        this.skillGapService = skillGapService;
        this.examTimerStore = examTimerStore;
        this.objectMapper = objectMapper;
    }

    // ── Student Lifecycle ────────────────────────────────────────────────────

    @Transactional
    public StartResult startSession(Long examId, User student) {
        assertStudent(student);
        Exam exam = sessionRepository.lockExamForAdaptiveStart(examId)
                .orElseThrow(() -> new EntityNotFoundException("Exam not found: " + examId));

        if (!exam.isAdaptiveEnabled()) {
            throw new IllegalStateException("This exam is not configured for adaptive mode");
        }
        LocalDateTime now = LocalDateTime.now();
        if (exam.getStatus() != ExamStatus.PUBLISHED) {
            throw new IllegalStateException("This exam is not currently active");
        }
        if (exam.getStartTime() == null || exam.getEndTime() == null
                || now.isBefore(exam.getStartTime()) || now.isAfter(exam.getEndTime())) {
            throw new IllegalStateException("This exam is not currently active");
        }

        // Check existing session first for safe concurrent/idempotent start
        Optional<AdaptiveSession> existingOpt = sessionRepository.findByExamIdAndStudentId(examId, student.getId());
        if (existingOpt.isPresent()) {
            AdaptiveSession existing = existingOpt.get();
            if (existing.getAttempt() != null && existing.getAttempt().isLocked()) {
                existing.setStatus(SessionStatus.LOCKED);
                sessionRepository.save(existing);
                throw new IllegalStateException("Your exam attempt is locked. Contact your instructor.");
            }
            if (existing.getStatus() == SessionStatus.IN_PROGRESS) {
                long remaining = computeRemainingSeconds(exam, existing.getAttempt(), now);
                if (remaining <= 0) {
                    AdaptiveSession locked = finalizeIfExpiredLocked(existing.getId(), now);
                    long updatedRemaining = locked.getStatus() == SessionStatus.IN_PROGRESS
                            ? computeRemainingSeconds(exam, locked.getAttempt(), now)
                            : 0L;
                    return new StartResult(false, buildStudentState(locked, null, null, updatedRemaining));
                }
                return new StartResult(false, buildStudentState(existing, null, null, remaining));
            }
            if (existing.getStatus() == SessionStatus.LOCKED) {
                throw new IllegalStateException("Your exam attempt is locked. Contact your instructor.");
            }
            throw new IllegalStateException("You have already completed this adaptive exam");
        }

        if (resultRepository.existsByExamIdAndStudentId(examId, student.getId())) {
            throw new IllegalStateException("You have already submitted this exam");
        }

        ValidatedExamPool validated = validateAndBuildPool(exam);
        ActiveModel activeModel = resolveActiveModel();

        // Initialize ability from optional reliable SkillGapService evidence (else neutral 0.0)
        PriorEvidence prior = loadPriorEvidence(student);
        AbilityState initial = irtEstimator.initializeOverall(prior);

        // Select first question deterministically
        SelectionResult first = ruleEngine.selectNext(new SelectionContext(
                validated.pool(),
                Set.of(),
                Map.of(),
                null,
                initial.theta(),
                validated.policy(),
                (theta, item) -> predictWithModel(activeModel, theta, item, null)
        ));
        if (first.status() != SelectionStatus.SELECTED || first.selectedQuestion() == null) {
            throw new IllegalStateException("Cannot start adaptive exam: " + first.selectionReason());
        }

        // Create/reuse ExamAttempt
        ExamAttempt attempt = attemptRepository.findByExamIdAndStudentId(examId, student.getId())
                .orElseGet(() -> {
                    ExamAttempt a = new ExamAttempt();
                    a.setExam(exam);
                    a.setStudent(student);
                    a.setStatus(AttemptStatus.IN_PROGRESS);
                    a.setStartedAt(now);
                    a.setLastActivityAt(now);
                    a.setAttemptNumber(1);
                    return attemptRepository.save(a);
                });

        Question firstQ = validated.questionMap().get(first.selectedQuestion().questionId());
        AdaptiveSession session = sessionRepository.save(AdaptiveSession.builder()
                .exam(exam)
                .attempt(attempt)
                .student(student)
                .status(SessionStatus.IN_PROGRESS)
                .currentQuestion(firstQ)
                .currentQuestionServedAt(now)
                .currentTheta(initial.theta())
                .currentThetaSe(initial.standardError())
                .topicThetaJson("{}")
                .modelType(activeModel.type())
                .questionsServed(1)
                .targetCount(validated.targetCount())
                .startedAt(now)
                .build());

        responseRepository.save(AdaptiveResponse.builder()
                .session(session)
                .question(firstQ)
                .sequenceNumber(1)
                .maxMarks(firstQ.getMarks())
                .thetaBefore(initial.theta())
                .predictedPCorrect(first.predictedPCorrect())
                .itemDifficulty(first.selectedQuestion().difficulty())
                .itemB(first.selectedQuestion().itemB())
                .topic(firstQ.getTopic())
                .selectionReason(first.selectionReason())
                .servedAt(now)
                .build());

        int effectiveMinutes = computeEffectiveDurationMinutes(exam, now);
        if (!examTimerStore.hasSession(examId, student.getId())) {
            examTimerStore.startSession(examId, student.getId(), effectiveMinutes);
        }
        long remaining = computeRemainingSeconds(exam, attempt, now);
        return new StartResult(true, buildStudentState(session, null, null, remaining));
    }

    @Transactional
    public StudentAdaptiveStateResponse getStudentSession(Long sessionId, User student) {
        assertStudent(student);
        AdaptiveSession session = sessionRepository.findById(sessionId)
                .orElseThrow(() -> new EntityNotFoundException("Adaptive session not found: " + sessionId));
        assertSessionOwner(session, student);

        LocalDateTime now = LocalDateTime.now();
        syncLockStatusIfNeeded(session);
        long remaining = 0L;
        if (session.getStatus() == SessionStatus.IN_PROGRESS) {
            remaining = computeRemainingSeconds(session.getExam(), session.getAttempt(), now);
            if (remaining <= 0) {
                session = finalizeIfExpiredLocked(session.getId(), now);
                remaining = session.getStatus() == SessionStatus.IN_PROGRESS
                        ? computeRemainingSeconds(session.getExam(), session.getAttempt(), now)
                        : 0L;
            }
        }
        return buildStudentState(session, null, null, remaining);
    }

    @Transactional
    public StudentAdaptiveStateResponse submitAnswer(Long sessionId, AnswerRequest req, User student) {
        assertStudent(student);
        if (req == null || req.getQuestionId() == null || req.getSelectedOptionIndex() == null) {
            throw new IllegalArgumentException("questionId and selectedOptionIndex are required");
        }

        // Pessimistic write lock serializes concurrent answer submissions on this session
        AdaptiveSession session = sessionRepository.findByIdForUpdate(sessionId)
                .orElseThrow(() -> new EntityNotFoundException("Adaptive session not found: " + sessionId));
        assertSessionOwner(session, student);

        LocalDateTime now = LocalDateTime.now();
        syncLockStatusIfNeeded(session);

        // Idempotent retry handling: if this exact question & option was already saved, return current state safely
        Optional<AdaptiveResponse> alreadyOpt = responseRepository.findBySessionIdAndQuestionId(sessionId, req.getQuestionId());
        if (alreadyOpt.isPresent() && alreadyOpt.get().getAnsweredAt() != null) {
            AdaptiveResponse already = alreadyOpt.get();
            if (Objects.equals(already.getSelectedOptionIndex(), req.getSelectedOptionIndex())) {
                long remaining = session.getStatus() == SessionStatus.IN_PROGRESS
                        ? computeRemainingSeconds(session.getExam(), session.getAttempt(), now)
                        : 0L;
                String reason = session.getStatus() == SessionStatus.IN_PROGRESS ? null : session.getStatus().name();
                return buildStudentState(session, toReceipt(already, session), reason, remaining);
            }
            throw new IllegalStateException("This question has already been answered");
        }

        if (session.getStatus() != SessionStatus.IN_PROGRESS) {
            throw new IllegalStateException("Adaptive session is not active (status=" + session.getStatus() + ")");
        }

        Exam exam = session.getExam();
        long remaining = computeRemainingSeconds(exam, session.getAttempt(), now);
        if (remaining <= 0) {
            int eqMarks = resolveEqualMarksForFinalization(session);
            finalizeSession(session, SessionStatus.TIME_EXPIRED, "TIME_EXPIRED", "timeout", eqMarks, now);
            return buildStudentState(session, null, "TIME_EXPIRED", 0L);
        }

        Question currentQ = session.getCurrentQuestion();
        if (currentQ == null || !currentQ.getId().equals(req.getQuestionId())) {
            throw new IllegalStateException("Submitted question does not match the currently assigned question");
        }

        AdaptiveResponse currentResp = alreadyOpt
                .orElseThrow(() -> new IllegalStateException("No active response record found for current question"));

        // Authoritative server-side MCQ grading (reuses GradingService & ShuffleUtil rules)
        McqQuestionGrade grade = gradingService.gradeSingleMcq(exam, currentQ, student.getId(), req.getSelectedOptionIndex());
        int outcome = grade.correct() ? 1 : 0;

        LocalDateTime servedAt = currentResp.getServedAt() != null ? currentResp.getServedAt() : now;
        int responseTimeSec = (int) Math.max(0L, Duration.between(servedAt, now).getSeconds());

        // Update overall and topic-level IRT ability state
        double itemB = currentResp.getItemB() != null
                ? currentResp.getItemB()
                : irtEstimator.difficultyToB(currentResp.getItemDifficulty());
        AbilityState prevState = new AbilityState(
                session.getCurrentTheta(),
                session.getCurrentThetaSe(),
                (int) responseRepository.countBySessionIdAndAnsweredAtIsNotNull(sessionId)
        );
        AbilityState updatedOverall = irtEstimator.updateAbility(prevState, itemB, outcome);

        Map<String, TopicEvidence> topicMap = parseTopicEvidence(session.getTopicThetaJson());
        String normTopicKey = normalizeTopicKey(currentQ.getTopic());
        TopicEvidence updatedTopic = irtEstimator.updateTopicAbility(
                topicMap.get(normTopicKey),
                currentQ.getTopic() == null || currentQ.getTopic().isBlank() ? "General" : currentQ.getTopic().trim(),
                itemB,
                outcome
        );
        topicMap.put(normTopicKey, updatedTopic);

        // Persist answered response
        currentResp.setSelectedOptionIndex(req.getSelectedOptionIndex());
        currentResp.setCorrect(grade.correct());
        currentResp.setScoreRatio(grade.correct() ? 1.0 : 0.0);
        currentResp.setMarksEarned((double) grade.marksEarned());
        currentResp.setMaxMarks(grade.maxMarks());
        currentResp.setResponseTimeSeconds(responseTimeSec);
        currentResp.setThetaBefore(prevState.theta());
        currentResp.setThetaAfter(updatedOverall.theta());
        currentResp.setAnsweredAt(now);
        responseRepository.save(currentResp);

        session.setCurrentTheta(updatedOverall.theta());
        session.setCurrentThetaSe(updatedOverall.standardError());
        session.setTopicThetaJson(serializeTopicEvidence(topicMap));
        session.getAttempt().setLastActivityAt(now);

        long answeredCount = responseRepository.countBySessionIdAndAnsweredAtIsNotNull(sessionId);
        ValidatedExamPool validated = validateAndBuildPool(exam);

        // Check target completion
        if (answeredCount >= session.getTargetCount()) {
            finalizeSession(session, SessionStatus.COMPLETED, "TARGET_REACHED", "manual", validated.equalMarks(), now);
            return buildStudentState(session, toReceipt(currentResp, session), "TARGET_REACHED", 0L);
        }

        // Gather served IDs and topic coverage counts strictly from persisted responses
        List<AdaptiveResponse> allResponses = responseRepository.findBySessionIdOrderBySequenceNumberAsc(sessionId);
        Set<Long> servedIds = new HashSet<>();
        Map<String, Integer> topicCounts = new HashMap<>();
        for (AdaptiveResponse ar : allResponses) {
            servedIds.add(ar.getQuestion().getId());
            topicCounts.merge(normalizeTopicKey(ar.getTopic()), 1, Integer::sum);
        }

        ActiveModel activeModel = resolveActiveModel();
        SelectionResult next = ruleEngine.selectNext(new SelectionContext(
                validated.pool(),
                servedIds,
                topicCounts,
                currentResp.getItemDifficulty(),
                updatedOverall.theta(),
                validated.policy(),
                (theta, item) -> {
                    TopicEvidence te = topicMap.get(normalizeTopicKey(item.topic()));
                    double effTheta = irtEstimator.effectiveTheta(updatedOverall, te);
                    return predictWithModel(activeModel, effTheta, item, responseTimeSec);
                }
        ));

        if (next.status() != SelectionStatus.SELECTED || next.selectedQuestion() == null) {
            // Strict policy: never relax ±1 step rule or repeat questions — complete gracefully
            finalizeSession(session, SessionStatus.COMPLETED, "POOL_EXHAUSTED", "manual", validated.equalMarks(), now);
            return buildStudentState(session, toReceipt(currentResp, session), "POOL_EXHAUSTED", 0L);
        }

        Question nextQ = validated.questionMap().get(next.selectedQuestion().questionId());
        int nextSeq = allResponses.size() + 1;
        session.setCurrentQuestion(nextQ);
        session.setCurrentQuestionServedAt(now);
        session.setQuestionsServed(nextSeq);
        session.setModelType(activeModel.type());
        sessionRepository.save(session);

        responseRepository.save(AdaptiveResponse.builder()
                .session(session)
                .question(nextQ)
                .sequenceNumber(nextSeq)
                .maxMarks(nextQ.getMarks())
                .thetaBefore(updatedOverall.theta())
                .predictedPCorrect(next.predictedPCorrect())
                .itemDifficulty(next.selectedQuestion().difficulty())
                .itemB(next.selectedQuestion().itemB())
                .topic(nextQ.getTopic())
                .selectionReason(next.selectionReason())
                .servedAt(now)
                .build());

        long updatedRemaining = computeRemainingSeconds(exam, session.getAttempt(), now);
        return buildStudentState(session, toReceipt(currentResp, session), null, updatedRemaining);
    }

    @Transactional
    public StudentAdaptiveStateResponse finishSession(Long sessionId, User student) {
        assertStudent(student);
        AdaptiveSession session = sessionRepository.findByIdForUpdate(sessionId)
                .orElseThrow(() -> new EntityNotFoundException("Adaptive session not found: " + sessionId));
        assertSessionOwner(session, student);

        LocalDateTime now = LocalDateTime.now();
        syncLockStatusIfNeeded(session);

        if (session.getStatus() == SessionStatus.LOCKED) {
            throw new IllegalStateException("Locked adaptive sessions cannot be finished by students");
        }
        if (session.getStatus() == SessionStatus.IN_PROGRESS) {
            long remaining = computeRemainingSeconds(session.getExam(), session.getAttempt(), now);
            int eqMarks = resolveEqualMarksForFinalization(session);
            SessionStatus status = remaining <= 0 ? SessionStatus.TIME_EXPIRED : SessionStatus.COMPLETED;
            String reason = remaining <= 0 ? "TIME_EXPIRED" : "MANUAL_FINISH";
            String submitReason = remaining <= 0 ? "timeout" : "manual";
            finalizeSession(session, status, reason, submitReason, eqMarks, now);
            return buildStudentState(session, null, reason, 0L);
        }
        return buildStudentState(session, null, session.getStatus().name(), 0L);
    }

    // ── Staff Views & Model Lifecycle ────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<StaffSessionSummary> getSessionsForExam(Long examId, User actor) {
        Exam exam = examRepository.findById(examId)
                .orElseThrow(() -> new EntityNotFoundException("Exam not found: " + examId));
        assertOwnerOrSuperAdmin(exam, actor);
        return sessionRepository.findByExamIdOrderByStartedAtDesc(examId).stream()
                .map(this::toStaffSessionSummary)
                .toList();
    }

    @Transactional(readOnly = true)
    public StaffSessionDetailResponse getSessionTrace(Long sessionId, User actor) {
        AdaptiveSession session = sessionRepository.findById(sessionId)
                .orElseThrow(() -> new EntityNotFoundException("Adaptive session not found: " + sessionId));
        assertOwnerOrSuperAdmin(session.getExam(), actor);
        List<StaffResponseDetail> details = responseRepository.findBySessionIdOrderBySequenceNumberAsc(sessionId).stream()
                .map(this::toStaffResponseDetail)
                .toList();
        return new StaffSessionDetailResponse(toStaffSessionSummary(session), details);
    }

    @Transactional(readOnly = true)
    public ModelReadinessResponse getModelStatus() {
        ReadinessReport report = lrModelService.checkDatabaseReadiness();
        Optional<AdaptiveModelSnapshot> activeOpt = snapshotRepository
                .findFirstByModelTypeAndActiveTrueOrderByVersionDesc(ModelType.LOGISTIC_REGRESSION);
        ModelSnapshotMetadata meta = activeOpt.map(this::toSnapshotMetadata).orElse(null);
        return ModelReadinessResponse.builder()
                .totalResponses(report.totalResponses())
                .distinctStudents(report.distinctStudents())
                .distinctQuestions(report.distinctQuestions())
                .minResponsesRequired(LogisticRegressionModelService.MIN_LABELED_RESPONSES)
                .minStudentsRequired(LogisticRegressionModelService.MIN_DISTINCT_STUDENTS)
                .minQuestionsRequired(LogisticRegressionModelService.MIN_DISTINCT_QUESTIONS)
                .readyForSupervisedTraining(report.status() == LogisticRegressionModelService.ReadinessStatus.READY)
                .activeModelType(meta != null ? ModelType.LOGISTIC_REGRESSION : ModelType.IRT_ONLINE)
                .activeSnapshot(meta)
                .build();
    }

    @Transactional
    public ModelTrainingResponse trainModelIfReady(User actor) {
        if (actor == null || actor.getRole() != Role.ROLE_SUPERADMIN) {
            throw new AccessDeniedException("Only the Head Admin can trigger supervised model training");
        }
        List<AdaptiveResponse> labeled = responseRepository.findAllLabeledOrdered();
        List<TrainingSample> samples = buildTrainingSamples(labeled);
        TrainingResult result = lrModelService.trainAndEvaluate(samples, LogisticRegressionModelService.DEFAULT_L2_LAMBDA);

        ModelSnapshotMetadata savedMeta = null;
        if (result.activated() && result.weights() != null && result.metrics() != null) {
            // Deactivate any previous active LR snapshots before activating new validated version
            List<AdaptiveModelSnapshot> existing = snapshotRepository.findByModelTypeOrderByVersionDesc(ModelType.LOGISTIC_REGRESSION);
            int nextVersion = existing.isEmpty() ? 1 : existing.get(0).getVersion() + 1;
            for (AdaptiveModelSnapshot old : existing) {
                if (old.isActive()) {
                    old.setActive(false);
                    snapshotRepository.save(old);
                }
            }
            String weightsJson = writeJson(result.weights().weights());
            AdaptiveModelSnapshot saved = snapshotRepository.save(AdaptiveModelSnapshot.builder()
                    .modelType(ModelType.LOGISTIC_REGRESSION)
                    .version(nextVersion)
                    .featureSchemaVersion(result.weights().featureSchemaVersion())
                    .weightsJson(weightsJson)
                    .trainingRows(result.metrics().trainRows() + result.metrics().valRows())
                    .distinctStudents((int) result.readiness().distinctStudents())
                    .distinctQuestions((int) result.readiness().distinctQuestions())
                    .valLogLoss(result.metrics().logLoss())
                    .valBrier(result.metrics().brierScore())
                    .valAuc(result.metrics().auc())
                    .active(true)
                    .trainedBy(actor)
                    .build());
            savedMeta = toSnapshotMetadata(saved);
        }

        return ModelTrainingResponse.builder()
                .trained(result.trained())
                .activated(result.activated())
                .readinessStatus(result.readinessStatus())
                .readiness(getModelStatus())
                .metrics(result.metrics())
                .snapshot(savedMeta)
                .message(result.message())
                .build();
    }

    // ── Finalization & Result Integration ────────────────────────────────────

    private void finalizeSession(AdaptiveSession session,
                                 SessionStatus finalStatus,
                                 String completionReason,
                                 String submitReason,
                                 int equalMarkPerQuestion,
                                 LocalDateTime now) {
        session.setStatus(finalStatus);
        session.setCurrentQuestion(null);
        session.setCurrentQuestionServedAt(null);
        session.setCompletedAt(now);
        sessionRepository.save(session);

        Exam exam = session.getExam();
        User student = session.getStudent();
        ExamAttempt attempt = session.getAttempt();
        int timeUsedSeconds = (int) Math.max(0L, Duration.between(attempt.getStartedAt(), now).getSeconds());

        attempt.setStatus(switch (finalStatus) {
            case TIME_EXPIRED -> AttemptStatus.TIME_EXPIRED;
            case AUTO_SUBMITTED -> AttemptStatus.AUTO_SUBMITTED;
            default -> AttemptStatus.SUBMITTED;
        });
        attempt.setSubmittedAt(now);
        attempt.setLastActivityAt(now);
        attempt.setTimeUsedSeconds(timeUsedSeconds);
        attemptRepository.save(attempt);

        examTimerStore.endSession(exam.getId(), student.getId());

        // Idempotent ExamResult creation — never duplicate on retries/races
        if (resultRepository.findByExamIdAndStudentId(exam.getId(), student.getId()).isPresent()) {
            return;
        }

        List<AdaptiveResponse> answered = responseRepository.findBySessionIdOrderBySequenceNumberAsc(session.getId()).stream()
                .filter(r -> r.getAnsweredAt() != null)
                .toList();

        int mcqScore = 0;
        Map<String, Integer> mcqAnswers = new LinkedHashMap<>();
        Map<String, Integer> questionTimes = new LinkedHashMap<>();
        for (AdaptiveResponse ar : answered) {
            if (ar.getMarksEarned() != null) {
                mcqScore += (int) Math.round(ar.getMarksEarned());
            }
            if (ar.getSelectedOptionIndex() != null) {
                mcqAnswers.put(String.valueOf(ar.getQuestion().getId()), ar.getSelectedOptionIndex());
            }
            if (ar.getResponseTimeSeconds() != null) {
                questionTimes.put(String.valueOf(ar.getQuestion().getId()), ar.getResponseTimeSeconds());
            }
        }

        boolean isPoolExhausted = "POOL_EXHAUSTED".equals(completionReason);
        int maxScore = isPoolExhausted
                ? answered.size() * equalMarkPerQuestion
                : session.getTargetCount() * equalMarkPerQuestion;
        double percentage = maxScore > 0 ? Math.round(mcqScore * 1000.0 / maxScore) / 10.0 : 0.0;
        boolean passed = gradingService.isPassed(percentage);
        String grade = gradingService.calculateGrade(percentage);

        // Safe non-leaking snapshot (no theta, itemB, itemDifficulty, predictedP, or selectionReason)
        Map<String, Object> safeSnapshot = new LinkedHashMap<>();
        safeSnapshot.put("adaptive", true);
        safeSnapshot.put("sessionId", session.getId());
        safeSnapshot.put("answeredCount", answered.size());
        safeSnapshot.put("targetCount", session.getTargetCount());
        safeSnapshot.put("completionReason", completionReason);
        if (isPoolExhausted) {
            safeSnapshot.put("poolExhausted", true);
        }

        ExamResult result = ExamResult.builder()
                .exam(exam)
                .student(student)
                .examTitle(exam.getTitle())
                .mode(exam.getMode() != null ? exam.getMode() : "mcq")
                .showResult(exam.isShowResult())
                .isFinalExam(exam.isFinalExam())
                .mcqScore(mcqScore)
                .codingScore(0)
                .sqlScore(0)
                .webScore(0)
                .totalScore(mcqScore)
                .maxScore(maxScore)
                .percentage(percentage)
                .passed(passed)
                .grade(grade)
                .submitReason(submitReason)
                .tabSwitchCount(attempt.getTabSwitchCount())
                .faceViolations("{}")
                .timeUsedSeconds(timeUsedSeconds)
                .mcqAnswersSnapshot(writeJson(mcqAnswers))
                .questionTimesSnapshot(writeJson(questionTimes))
                .answerSnapshot(writeJson(safeSnapshot))
                .build();
        resultRepository.save(result);

        activityLogRepository.save(ActivityLog.builder()
                .exam(exam)
                .student(student)
                .eventType(EventType.EXAM_SUBMITTED)
                .detail("adaptive=true reason=" + submitReason + " completion=" + completionReason)
                .build());
    }

    // ── Helpers ──────────────────────────────────────────────────────────────

    private ValidatedExamPool validateAndBuildPool(Exam exam) {
        if (exam.getDuration() <= 0) {
            throw new IllegalStateException("Adaptive exam duration must be positive");
        }
        AdaptiveConfig config = parseAdaptiveConfig(exam.getAdaptiveConfigJson());

        List<Long> mcqIds = dedupeIds(parseIds(exam.getMcqQuestionIds()));
        if (mcqIds.isEmpty()) {
            throw new IllegalStateException("Adaptive exam has no configured MCQ questions");
        }

        List<CandidateQuestion> pool = new ArrayList<>();
        Map<Long, Question> questionMap = new LinkedHashMap<>();
        Integer equalMarks = null;
        for (Long qId : mcqIds) {
            Question q = questionRepository.findById(qId)
                    .orElseThrow(() -> new IllegalStateException("Configured MCQ question not found: " + qId));
            if (q.getType() != QuestionType.MCQ) {
                continue;
            }
            List<QuestionOption> options = questionOptionRepository.findByQuestionIdOrderById(qId);
            boolean hasCorrect = options.stream().anyMatch(QuestionOption::isCorrect);
            if (options.isEmpty() || !hasCorrect) {
                throw new IllegalStateException("MCQ question " + qId + " lacks valid options or correct answer");
            }
            if (q.getMarks() <= 0) {
                throw new IllegalStateException("Adaptive MCQ questions must have positive marks");
            }
            if (equalMarks == null) {
                equalMarks = q.getMarks();
            } else if (q.getMarks() != equalMarks) {
                throw new IllegalStateException("All MCQ questions in an adaptive exam must have equal marks");
            }
            String diffLabel = q.getDifficulty() != null ? q.getDifficulty().name() : "Medium";
            double b = irtEstimator.difficultyToB(diffLabel);
            pool.add(new CandidateQuestion(q.getId(), "MCQ", q.getTopic(), diffLabel, q.getMarks(), b));
            questionMap.put(q.getId(), q);
        }

        if (pool.isEmpty()) {
            throw new IllegalStateException("Adaptive exam pool contains no eligible MCQ questions");
        }

        int targetCount = exam.getAdaptiveTargetCount() != null
                ? exam.getAdaptiveTargetCount()
                : (config.getTargetCount() != null ? config.getTargetCount() : pool.size());
        if (targetCount < 1 || targetCount > pool.size()) {
            throw new IllegalStateException("Adaptive targetCount (" + targetCount + ") must be between 1 and pool size (" + pool.size() + ")");
        }

        SelectionPolicy policy = new SelectionPolicy(
                config.getMaxDifficultyStep() != null ? config.getMaxDifficultyStep() : AdaptiveRuleEngine.DEFAULT_MAX_DIFFICULTY_STEP,
                DifficultyTier.EASY,
                DifficultyTier.HARD,
                config.getTargetSuccessProbMin() != null ? config.getTargetSuccessProbMin() : AdaptiveRuleEngine.DEFAULT_TARGET_PROB_MIN,
                config.getTargetSuccessProbMax() != null ? config.getTargetSuccessProbMax() : AdaptiveRuleEngine.DEFAULT_TARGET_PROB_MAX,
                config.getEnforceTopicBalance() == null || config.getEnforceTopicBalance(),
                equalMarks
        );

        return new ValidatedExamPool(pool, questionMap, policy, targetCount, equalMarks);
    }

    private int resolveEqualMarksForFinalization(AdaptiveSession session) {
        List<AdaptiveResponse> existing = responseRepository.findBySessionIdOrderBySequenceNumberAsc(session.getId());
        if (!existing.isEmpty() && existing.get(0).getMaxMarks() > 0) {
            return (int) Math.round(existing.get(0).getMaxMarks());
        }
        return validateAndBuildPool(session.getExam()).equalMarks();
    }

    private ActiveModel resolveActiveModel() {
        Optional<AdaptiveModelSnapshot> snapOpt = snapshotRepository
                .findFirstByModelTypeAndActiveTrueOrderByVersionDesc(ModelType.LOGISTIC_REGRESSION);
        if (snapOpt.isEmpty()) {
            return new ActiveModel(ModelType.IRT_ONLINE, null);
        }
        AdaptiveModelSnapshot snap = snapOpt.get();
        if (!LogisticRegressionModelService.FEATURE_SCHEMA_VERSION.equals(snap.getFeatureSchemaVersion())
                || snap.getValLogLoss() == null
                || snap.getValBrier() == null
                || snap.getTrainingRows() < LogisticRegressionModelService.MIN_LABELED_RESPONSES) {
            return new ActiveModel(ModelType.IRT_ONLINE, null);
        }
        try {
            double[] weights = objectMapper.readValue(snap.getWeightsJson(), double[].class);
            if (weights == null || weights.length != LogisticRegressionModelService.FEATURE_NAMES.length) {
                return new ActiveModel(ModelType.IRT_ONLINE, null);
            }
            for (double w : weights) {
                if (!Double.isFinite(w)) return new ActiveModel(ModelType.IRT_ONLINE, null);
            }
            ModelWeights mw = new ModelWeights(
                    snap.getFeatureSchemaVersion(),
                    LogisticRegressionModelService.FEATURE_NAMES.clone(),
                    weights,
                    LogisticRegressionModelService.DEFAULT_L2_LAMBDA
            );
            return new ActiveModel(ModelType.LOGISTIC_REGRESSION, mw);
        } catch (Exception e) {
            log.warn("Failed to deserialize active LR snapshot id={}; falling back to IRT_ONLINE: {}", snap.getId(), e.getMessage());
            return new ActiveModel(ModelType.IRT_ONLINE, null);
        }
    }

    private double predictWithModel(ActiveModel model, double theta, CandidateQuestion item, Integer prevResponseTimeSec) {
        if (model.type() == ModelType.LOGISTIC_REGRESSION && model.weights() != null) {
            return lrModelService.predictProbability(model.weights(), theta, item.itemB(), item.difficulty(), prevResponseTimeSec);
        }
        return irtEstimator.predictProbability(theta, item.itemB());
    }

    private PriorEvidence loadPriorEvidence(User student) {
        try {
            SkillGapDto.StudentSkillReport skillReport = skillGapService.analyzeStudentSelf(student);
            if (skillReport == null || skillReport.questionTypes == null) {
                return new PriorEvidence(null, 0);
            }
            return skillReport.questionTypes.stream()
                    .filter(qt -> "MCQ".equalsIgnoreCase(qt.questionType))
                    .findFirst()
                    .map(qt -> new PriorEvidence(qt.accuracyPct, qt.questionsCount))
                    .orElse(new PriorEvidence(null, 0));
        } catch (Exception e) {
            log.debug("No historical SkillGap prior available for student={}: {}", student.getId(), e.getMessage());
            return new PriorEvidence(null, 0);
        }
    }

    private List<TrainingSample> buildTrainingSamples(List<AdaptiveResponse> labeled) {
        Map<Long, Integer> lastTimeBySession = new HashMap<>();
        List<TrainingSample> samples = new ArrayList<>(labeled.size());
        for (AdaptiveResponse r : labeled) {
            if (r.getSession() == null || r.getSession().getStudent() == null || r.getQuestion() == null || r.getCorrect() == null) {
                continue;
            }
            long sessionId = r.getSession().getId();
            Integer prevTime = lastTimeBySession.get(sessionId);
            samples.add(new TrainingSample(
                    r.getSession().getStudent().getId(),
                    r.getQuestion().getId(),
                    r.getThetaBefore(),
                    r.getItemB(),
                    r.getItemDifficulty(),
                    prevTime,
                    Boolean.TRUE.equals(r.getCorrect()) ? 1 : 0
            ));
            if (r.getResponseTimeSeconds() != null && r.getResponseTimeSeconds() >= 0) {
                lastTimeBySession.put(sessionId, r.getResponseTimeSeconds());
            }
        }
        return samples;
    }

    private AdaptiveConfig parseAdaptiveConfig(String json) {
        if (json == null || json.isBlank()) {
            return new AdaptiveConfig();
        }
        try {
            AdaptiveConfig cfg = objectMapper.readValue(json, AdaptiveConfig.class);
            if (cfg.getMaxDifficultyStep() != null && (cfg.getMaxDifficultyStep() < 1 || cfg.getMaxDifficultyStep() > 2)) {
                throw new IllegalArgumentException("maxDifficultyStep must be 1 or 2");
            }
            double minP = cfg.getTargetSuccessProbMin() != null ? cfg.getTargetSuccessProbMin() : AdaptiveRuleEngine.DEFAULT_TARGET_PROB_MIN;
            double maxP = cfg.getTargetSuccessProbMax() != null ? cfg.getTargetSuccessProbMax() : AdaptiveRuleEngine.DEFAULT_TARGET_PROB_MAX;
            if (!Double.isFinite(minP) || !Double.isFinite(maxP) || minP <= 0.0 || maxP >= 1.0 || minP > maxP) {
                throw new IllegalArgumentException("Invalid target success probability range in adaptive config");
            }
            return cfg;
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("Malformed adaptiveConfigJson: " + e.getMessage());
        }
    }

    private int computeEffectiveDurationMinutes(Exam exam, LocalDateTime now) {
        int minutes = exam.getDuration();
        if (exam.isLateJoinCapEnabled() && exam.getEndTime() != null) {
            long minutesLeft = ChronoUnit.MINUTES.between(now, exam.getEndTime());
            if (minutesLeft < minutes) {
                minutes = (int) Math.max(0, minutesLeft);
            }
        }
        return minutes;
    }

    private long computeRemainingSeconds(Exam exam, ExamAttempt attempt, LocalDateTime now) {
        if (attempt == null || attempt.getStartedAt() == null) {
            return 0L;
        }
        long allowedSeconds = exam.getDuration() * 60L;
        if (exam.isLateJoinCapEnabled() && exam.getEndTime() != null) {
            long windowCap = Math.max(0L, Duration.between(attempt.getStartedAt(), exam.getEndTime()).getSeconds());
            allowedSeconds = Math.min(allowedSeconds, windowCap);
        }
        long elapsed = Math.max(0L, Duration.between(attempt.getStartedAt(), now).getSeconds());
        return Math.max(0L, allowedSeconds - elapsed);
    }

    /**
     * Re-acquires a pessimistic write lock on the AdaptiveSession row and refreshes
     * state from the database before finalizing an expired session, ensuring all
     * finalization paths (start, get, answer, finish) serialize on the same row.
     */
    private AdaptiveSession finalizeIfExpiredLocked(Long sessionId, LocalDateTime now) {
        AdaptiveSession locked = sessionRepository.findByIdForUpdate(sessionId)
                .orElseThrow(() -> new EntityNotFoundException("Adaptive session not found: " + sessionId));
        if (entityManager != null) {
            entityManager.refresh(locked);
        }
        if (locked.getStatus() == SessionStatus.IN_PROGRESS) {
            long lockedRemaining = computeRemainingSeconds(locked.getExam(), locked.getAttempt(), now);
            if (lockedRemaining <= 0) {
                int eqMarks = resolveEqualMarksForFinalization(locked);
                finalizeSession(locked, SessionStatus.TIME_EXPIRED, "TIME_EXPIRED", "timeout", eqMarks, now);
            }
        }
        return locked;
    }

    private String extractCompletionReason(ExamResult result) {
        String snapshot = result.getAnswerSnapshot();
        if (snapshot == null || snapshot.isBlank()) return null;
        try {
            var root = objectMapper.readTree(snapshot);
            String reason = root.path("completionReason").asText(null);
            return (reason != null && !reason.isBlank()) ? reason : null;
        } catch (Exception e) {
            return null;
        }
    }

    private void syncLockStatusIfNeeded(AdaptiveSession session) {
        ExamAttempt attempt = session.getAttempt();
        if (attempt != null && (attempt.isLocked() || attempt.getStatus() == AttemptStatus.LOCKED)
                && session.getStatus() != SessionStatus.LOCKED) {
            session.setStatus(SessionStatus.LOCKED);
            sessionRepository.save(session);
        }
    }

    private StudentAdaptiveStateResponse buildStudentState(AdaptiveSession session,
                                                           StudentResponseReceipt lastReceipt,
                                                           String completionReason,
                                                           long remainingSeconds) {
        StudentSessionView sessionView = StudentSessionView.builder()
                .sessionId(session.getId())
                .examId(session.getExam().getId())
                .examTitle(session.getExam().getTitle())
                .status(session.getStatus())
                .questionsServed(session.getQuestionsServed())
                .targetCount(session.getTargetCount())
                .startedAt(session.getStartedAt())
                .completedAt(session.getCompletedAt())
                .remainingSeconds(session.getStatus() == SessionStatus.IN_PROGRESS ? remainingSeconds : 0L)
                .build();

        StudentQuestionView currentQView = null;
        if (session.getStatus() == SessionStatus.IN_PROGRESS && session.getCurrentQuestion() != null) {
            currentQView = toStudentQuestionView(session.getExam(), session.getStudent().getId(), session.getCurrentQuestion());
        }

        boolean showResult = session.getExam().isShowResult();
        Long resultId = null;
        Integer totalScore = null;
        Integer maxScore = null;
        Double percentage = null;
        String grade = null;
        Boolean passed = null;
        String resolvedCompletionReason = completionReason;
        if (session.getStatus() != SessionStatus.IN_PROGRESS && session.getStatus() != SessionStatus.LOCKED) {
            Optional<ExamResult> resultOpt = resultRepository.findByExamIdAndStudentId(
                    session.getExam().getId(), session.getStudent().getId());
            if (resultOpt.isPresent()) {
                ExamResult r = resultOpt.get();
                resultId = r.getId();
                showResult = r.isShowResult();
                String persistedReason = extractCompletionReason(r);
                if (persistedReason != null) {
                    resolvedCompletionReason = persistedReason;
                }
                if (showResult) {
                    totalScore = r.getTotalScore();
                    maxScore = r.getMaxScore();
                    percentage = r.getPercentage();
                    grade = r.getGrade();
                    passed = r.isPassed();
                }
            }
            if (resolvedCompletionReason == null) {
                resolvedCompletionReason = session.getStatus().name();
            }
        }

        return StudentAdaptiveStateResponse.builder()
                .session(sessionView)
                .currentQuestion(currentQView)
                .lastReceipt(lastReceipt)
                .completionReason(resolvedCompletionReason)
                .resultId(resultId)
                .showResult(showResult)
                .officialTotalScore(totalScore)
                .officialMaxScore(maxScore)
                .officialPercentage(percentage)
                .officialGrade(grade)
                .officialPassed(passed)
                .build();
    }

    private StudentQuestionView toStudentQuestionView(Exam exam, Long studentId, Question q) {
        List<QuestionOption> opts = questionOptionRepository.findByQuestionIdOrderById(q.getId());
        List<String> displayedOptions;
        if (exam.isRandomizeOpts() && opts.size() > 1) {
            List<Integer> perm = ShuffleUtil.optionPermutation(studentId, q.getId(), opts.size());
            displayedOptions = perm.stream().map(i -> opts.get(i).getOptionText()).toList();
        } else {
            displayedOptions = opts.stream().map(QuestionOption::getOptionText).toList();
        }
        return StudentQuestionView.builder()
                .id(q.getId())
                .type(q.getType())
                .topic(q.getTopic())
                .marks(q.getMarks())
                .questionText(q.getQuestionText())
                .options(displayedOptions)
                .build();
    }

    private StudentResponseReceipt toReceipt(AdaptiveResponse r, AdaptiveSession s) {
        return StudentResponseReceipt.builder()
                .responseId(r.getId())
                .sequenceNumber(r.getSequenceNumber())
                .questionId(r.getQuestion().getId())
                .selectedOptionIndex(r.getSelectedOptionIndex())
                .answeredAt(r.getAnsweredAt())
                .questionsServed(s.getQuestionsServed())
                .targetCount(s.getTargetCount())
                .sessionCompleted(s.getStatus() != SessionStatus.IN_PROGRESS)
                .build();
    }

    private StaffSessionSummary toStaffSessionSummary(AdaptiveSession s) {
        return StaffSessionSummary.builder()
                .id(s.getId())
                .examId(s.getExam().getId())
                .examTitle(s.getExam().getTitle())
                .attemptId(s.getAttempt() != null ? s.getAttempt().getId() : null)
                .studentId(s.getStudent().getId())
                .studentName(s.getStudent().getName())
                .status(s.getStatus())
                .currentQuestionId(s.getCurrentQuestion() != null ? s.getCurrentQuestion().getId() : null)
                .currentTheta(s.getCurrentTheta())
                .currentThetaSe(s.getCurrentThetaSe())
                .topicThetaJson(s.getTopicThetaJson())
                .modelType(s.getModelType())
                .questionsServed(s.getQuestionsServed())
                .targetCount(s.getTargetCount())
                .startedAt(s.getStartedAt())
                .completedAt(s.getCompletedAt())
                .build();
    }

    private StaffResponseDetail toStaffResponseDetail(AdaptiveResponse r) {
        return StaffResponseDetail.builder()
                .id(r.getId())
                .sessionId(r.getSession().getId())
                .questionId(r.getQuestion().getId())
                .sequenceNumber(r.getSequenceNumber())
                .selectedOptionIndex(r.getSelectedOptionIndex())
                .correct(r.getCorrect())
                .scoreRatio(r.getScoreRatio())
                .marksEarned(r.getMarksEarned())
                .maxMarks(r.getMaxMarks())
                .responseTimeSeconds(r.getResponseTimeSeconds())
                .thetaBefore(r.getThetaBefore())
                .thetaAfter(r.getThetaAfter())
                .predictedPCorrect(r.getPredictedPCorrect())
                .itemDifficulty(r.getItemDifficulty())
                .itemB(r.getItemB())
                .topic(r.getTopic())
                .selectionReason(r.getSelectionReason())
                .servedAt(r.getServedAt())
                .answeredAt(r.getAnsweredAt())
                .build();
    }

    private ModelSnapshotMetadata toSnapshotMetadata(AdaptiveModelSnapshot m) {
        return ModelSnapshotMetadata.builder()
                .id(m.getId())
                .modelType(m.getModelType())
                .version(m.getVersion())
                .featureSchemaVersion(m.getFeatureSchemaVersion())
                .trainingRows(m.getTrainingRows())
                .distinctStudents(m.getDistinctStudents())
                .distinctQuestions(m.getDistinctQuestions())
                .valLogLoss(m.getValLogLoss())
                .valBrier(m.getValBrier())
                .valAuc(m.getValAuc())
                .active(m.isActive())
                .trainedAt(m.getTrainedAt())
                .trainedById(m.getTrainedBy() != null ? m.getTrainedBy().getId() : null)
                .trainedByName(m.getTrainedBy() != null ? m.getTrainedBy().getName() : null)
                .build();
    }

    private Map<String, TopicEvidence> parseTopicEvidence(String json) {
        if (json == null || json.isBlank()) return new LinkedHashMap<>();
        try {
            Map<String, TopicEvidence> parsed = objectMapper.readValue(json, new TypeReference<Map<String, TopicEvidence>>() {});
            return new LinkedHashMap<>(parsed);
        } catch (Exception e) {
            return new LinkedHashMap<>();
        }
    }

    private String serializeTopicEvidence(Map<String, TopicEvidence> map) {
        return writeJson(map);
    }

    private List<Long> parseIds(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<List<Long>>() {});
        } catch (Exception e) {
            return List.of();
        }
    }

    private static List<Long> dedupeIds(List<Long> ids) {
        return new ArrayList<>(new LinkedHashSet<>(ids));
    }

    private static String normalizeTopicKey(String raw) {
        if (raw == null || raw.isBlank()) return "general";
        return raw.trim().toLowerCase(Locale.ROOT);
    }

    private String writeJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            throw new IllegalStateException("Failed to serialize JSON payload: " + e.getMessage(), e);
        }
    }

    private void assertStudent(User user) {
        if (user == null || user.getRole() != Role.ROLE_STUDENT) {
            throw new AccessDeniedException("Only students can participate in adaptive exam sessions");
        }
    }

    private void assertSessionOwner(AdaptiveSession session, User student) {
        if (session.getStudent() == null || !session.getStudent().getId().equals(student.getId())) {
            throw new AccessDeniedException("You do not have access to this adaptive session");
        }
    }

    private void assertOwnerOrSuperAdmin(Exam exam, User actor) {
        boolean isSuperAdmin = actor != null && actor.getRole() == Role.ROLE_SUPERADMIN;
        boolean isOwner = actor != null && actor.getRole() == Role.ROLE_FACULTY
                && exam.getCreatedBy() != null && exam.getCreatedBy().getId().equals(actor.getId());
        if (!isSuperAdmin && !isOwner) {
            throw new AccessDeniedException("Only the exam's creator faculty or the Head Admin can view adaptive sessions for this exam");
        }
    }
}
