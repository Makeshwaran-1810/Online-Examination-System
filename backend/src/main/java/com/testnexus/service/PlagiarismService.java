package com.testnexus.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.testnexus.dto.PlagiarismDto;
import com.testnexus.entity.AttemptCodeSubmission;
import com.testnexus.entity.CodingMetadata;
import com.testnexus.entity.Exam;
import com.testnexus.entity.ExamAttempt;
import com.testnexus.entity.PlagiarismComparison;
import com.testnexus.entity.PlagiarismComparison.ReviewStatus;
import com.testnexus.entity.PlagiarismComparison.Severity;
import com.testnexus.entity.PlagiarismRun;
import com.testnexus.entity.PlagiarismRun.RunStatus;
import com.testnexus.entity.Question;
import com.testnexus.entity.User;
import com.testnexus.entity.User.Role;
import com.testnexus.repository.AttemptCodeSubmissionRepository;
import com.testnexus.repository.ExamRepository;
import com.testnexus.repository.PlagiarismComparisonRepository;
import com.testnexus.repository.PlagiarismRunRepository;
import com.testnexus.repository.QuestionRepository;
import com.testnexus.service.JPlagEngineService.BucketResult;
import com.testnexus.service.JPlagEngineService.BucketStatus;
import com.testnexus.service.JPlagEngineService.PairComparison;
import com.testnexus.service.JPlagEngineService.StarterCodeInput;
import com.testnexus.service.JPlagEngineService.SubmissionInput;
import jakarta.persistence.EntityNotFoundException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.RejectedExecutionException;

/**
 * Orchestrates JPlag plagiarism runs, enforces exam ownership authorization,
 * persists advisory similarity comparisons, and hydrates side-by-side detail
 * views from canonical {@link AttemptCodeSubmission} records.
 *
 * <p>Never mutates student submissions, Judge0 outputs, or {@code ExamResult}
 * scores/grades.
 */
@Service
public class PlagiarismService {
    private static final Logger log = LoggerFactory.getLogger(PlagiarismService.class);
    private static final int MAX_ERROR_MESSAGE_LENGTH = 2000;
    private static final List<RunStatus> ACTIVE_STATUSES = List.of(RunStatus.PENDING, RunStatus.RUNNING);
    private static final Set<ReviewStatus> ALLOWED_REVIEW_DECISIONS = EnumSet.of(
        ReviewStatus.CONFIRMED_PLAGIARISM,
        ReviewStatus.FALSE_POSITIVE,
        ReviewStatus.NEEDS_DISCUSSION
    );

    private final ExamRepository examRepository;
    private final QuestionRepository questionRepository;
    private final AttemptCodeSubmissionRepository submissionRepository;
    private final PlagiarismRunRepository runRepository;
    private final PlagiarismComparisonRepository comparisonRepository;
    private final JPlagEngineService jplagEngineService;
    private final PlagiarismJobRunner jobRunner;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate writeTx;
    private final TransactionTemplate readOnlyTx;

    public PlagiarismService(ExamRepository examRepository,
                             QuestionRepository questionRepository,
                             AttemptCodeSubmissionRepository submissionRepository,
                             PlagiarismRunRepository runRepository,
                             PlagiarismComparisonRepository comparisonRepository,
                             JPlagEngineService jplagEngineService,
                             PlagiarismJobRunner jobRunner,
                             ObjectMapper objectMapper,
                             PlatformTransactionManager transactionManager) {
        this.examRepository = examRepository;
        this.questionRepository = questionRepository;
        this.submissionRepository = submissionRepository;
        this.runRepository = runRepository;
        this.comparisonRepository = comparisonRepository;
        this.jplagEngineService = jplagEngineService;
        this.jobRunner = jobRunner;
        this.objectMapper = objectMapper;
        this.writeTx = new TransactionTemplate(transactionManager);
        this.readOnlyTx = new TransactionTemplate(transactionManager);
        this.readOnlyTx.setReadOnly(true);
    }

    // ---------- Trigger & Async Execution ----------

    /**
     * Persists a PENDING run synchronously and schedules background execution on
     * the bounded {@code jplag-} executor via {@link PlagiarismJobRunner}.
     * Deliberately non-transactional so the PENDING row is committed before the
     * async worker reads it.
     */
    public PlagiarismDto.RunSummaryResponse triggerRun(Long examId,
                                                       Long queryQuestionId,
                                                       PlagiarismDto.TriggerRequest request,
                                                       User requester) {
        // Atomically lock the exam row, validate authorization/parameters, guard against
        // concurrent PENDING/RUNNING runs, and commit the new PENDING row before scheduling async work.
        PlagiarismDto.RunSummaryResponse savedSummary = writeTx.execute(status -> {
            Exam exam = runRepository.lockExamForRun(examId)
                .orElseThrow(() -> new EntityNotFoundException("Exam not found: " + examId));
            assertOwnerOrSuperAdmin(exam, requester);

            Long targetQuestionId = queryQuestionId != null
                ? queryQuestionId
                : (request != null ? request.getQuestionId() : null);
            Question targetQuestion = null;
            if (targetQuestionId != null) {
                targetQuestion = questionRepository.findById(targetQuestionId)
                    .orElseThrow(() -> new EntityNotFoundException("Question not found: " + targetQuestionId));
                List<Long> codingIds = parseIds(exam.getCodingQuestionIds());
                if (!codingIds.contains(targetQuestionId)) {
                    throw new IllegalArgumentException("Question " + targetQuestionId + " is not a coding question in exam " + examId);
                }
            }

            int minTokenMatch = (request != null && request.getMinTokenMatch() != null)
                ? request.getMinTokenMatch()
                : PlagiarismRun.DEFAULT_MIN_TOKEN_MATCH;
            double thresholdHigh = (request != null && request.getThresholdHigh() != null)
                ? request.getThresholdHigh()
                : PlagiarismRun.DEFAULT_THRESHOLD_HIGH;
            double thresholdModerate = (request != null && request.getThresholdModerate() != null)
                ? request.getThresholdModerate()
                : PlagiarismRun.DEFAULT_THRESHOLD_MODERATE;

            if (minTokenMatch < 1 || minTokenMatch > 100) {
                throw new IllegalArgumentException("Minimum token match must be between 1 and 100");
            }
            if (thresholdModerate < 0.0 || thresholdHigh > 100.0 || thresholdHigh < thresholdModerate) {
                throw new IllegalArgumentException("Thresholds must satisfy 0 <= thresholdModerate <= thresholdHigh <= 100");
            }

            if (runRepository.existsByExamIdAndStatusIn(examId, ACTIVE_STATUSES)) {
                throw new IllegalStateException("A plagiarism analysis run is already pending or running for this exam");
            }

            PlagiarismRun run = PlagiarismRun.builder()
                .exam(exam)
                .question(targetQuestion)
                .triggeredBy(requester)
                .status(RunStatus.PENDING)
                .minTokenMatch(minTokenMatch)
                .thresholdHigh(thresholdHigh)
                .thresholdModerate(thresholdModerate)
                .createdAt(LocalDateTime.now())
                .build();
            return toRunSummary(runRepository.saveAndFlush(run));
        });

        try {
            jobRunner.executeAsync(savedSummary.getId(), this::executeRun, this::markRunFailed);
        } catch (RejectedExecutionException | IllegalStateException e) {
            String message = "Unable to schedule plagiarism analysis (executor busy): " + safeMessage(e.getMessage(), e.getClass().getSimpleName());
            log.warn("Plagiarism run {} rejected by executor: {}", savedSummary.getId(), message);
            PlagiarismDto.RunSummaryResponse failedSummary = markRunFailedSummary(savedSummary.getId(), message);
            return failedSummary != null ? failedSummary : savedSummary;
        } catch (RuntimeException e) {
            String message = "Unable to schedule plagiarism analysis: " + safeMessage(e.getMessage(), e.getClass().getSimpleName());
            log.error("Plagiarism run {} failed to schedule: {}", savedSummary.getId(), message);
            PlagiarismDto.RunSummaryResponse failedSummary = markRunFailedSummary(savedSummary.getId(), message);
            return failedSummary != null ? failedSummary : savedSummary;
        }

        return savedSummary;
    }

    /**
     * Executes a previously persisted plagiarism run. Runs on the dedicated
     * {@code jplag-} async thread; reads submissions without holding an open DB
     * transaction during JPlag execution.
     */
    public void executeRun(Long runId) {
        RunContext ctx = writeTx.execute(status -> markRunRunningAndPrepareContext(runId));
        if (ctx == null) return;

        List<String> skippedReasons = new ArrayList<>();
        List<PersistedPair> collectedPairs = new ArrayList<>();
        Set<String> seenPairs = new HashSet<>();
        int totalSubmissionsAnalyzed = 0;
        int completedBuckets = 0;
        int failedBuckets = 0;
        String lastBucketError = null;

        try {
            LoadedBuckets loaded = readOnlyTx.execute(status -> loadSubmissionBucketsReadOnly(ctx));
            if (loaded == null) {
                loaded = new LoadedBuckets(List.of(), List.of());
            }
            skippedReasons.addAll(loaded.skippedReasons());

            for (BucketPlan bucket : loaded.buckets()) {
                BucketResult result = jplagEngineService.analyzeBucket(
                    bucket.language(),
                    bucket.inputs(),
                    bucket.starterCode(),
                    ctx.minTokenMatch()
                );

                switch (result.status()) {
                    case SKIPPED_UNSUPPORTED_LANGUAGE -> skippedReasons.add(
                        "Q" + bucket.questionId() + " (" + bucket.language() + "): unsupported language"
                    );
                    case SKIPPED_INSUFFICIENT_SUBMISSIONS -> skippedReasons.add(
                        "Q" + bucket.questionId() + " (" + bucket.language() + "): fewer than 2 valid submissions"
                    );
                    case FAILED -> {
                        failedBuckets++;
                        lastBucketError = safeMessage(result.message(), "JPlag failed");
                        skippedReasons.add(
                            "Q" + bucket.questionId() + " (" + bucket.language() + "): analysis failed - " + lastBucketError
                        );
                    }
                    case COMPLETED -> {
                        completedBuckets++;
                        totalSubmissionsAnalyzed += result.submissionsAnalyzed();
                        if (result.message() != null && !result.message().isBlank()) {
                            skippedReasons.add("Q" + bucket.questionId() + " (" + bucket.language() + "): " + result.message());
                        }
                        if (result.invalidSubmissionsCount() > 0) {
                            skippedReasons.add(
                                "Q" + bucket.questionId() + " (" + bucket.language() + "): "
                                    + result.invalidSubmissionsCount() + " invalid submission(s) could not be parsed"
                            );
                        }
                        for (PairComparison pair : result.comparisons()) {
                            if (pair.submissionAId().equals(pair.submissionBId())) continue;
                            if (pair.studentAId().equals(pair.studentBId())) continue;
                            String pairKey = pair.submissionAId() + ":" + pair.submissionBId();
                            if (!seenPairs.add(pairKey)) continue;
                            collectedPairs.add(new PersistedPair(bucket.questionId(), bucket.language(), pair));
                        }
                    }
                }
            }

            if (completedBuckets == 0 && failedBuckets > 0) {
                final int analyzedCount = totalSubmissionsAnalyzed;
                final String err = "All plagiarism analysis buckets failed: " + lastBucketError;
                writeTx.executeWithoutResult(status -> finalizeRunFailed(runId, analyzedCount, skippedReasons, err));
                return;
            }

            final int analyzedCount = totalSubmissionsAnalyzed;
            writeTx.executeWithoutResult(status -> persistCompletedRun(ctx, analyzedCount, collectedPairs, skippedReasons));
        } catch (Exception e) {
            log.error("Plagiarism run {} encountered error: {}", runId, e.getMessage());
            final int analyzedCount = totalSubmissionsAnalyzed;
            final String err = safeMessage(e.getMessage(), e.getClass().getSimpleName());
            writeTx.executeWithoutResult(status -> finalizeRunFailed(runId, analyzedCount, skippedReasons, err));
        }
    }

    public PlagiarismRun markRunFailed(Long runId, String errorMessage) {
        return writeTx.execute(status -> {
            PlagiarismRun run = runRepository.findById(runId).orElse(null);
            if (run == null) return null;
            run.setStatus(RunStatus.FAILED);
            run.setErrorMessage(truncate(safeMessage(errorMessage, "Plagiarism analysis failed"), MAX_ERROR_MESSAGE_LENGTH));
            run.setCompletedAt(LocalDateTime.now());
            return runRepository.saveAndFlush(run);
        });
    }

    private PlagiarismDto.RunSummaryResponse markRunFailedSummary(Long runId, String errorMessage) {
        return writeTx.execute(status -> {
            PlagiarismRun run = runRepository.findById(runId).orElse(null);
            if (run == null) return null;
            run.setStatus(RunStatus.FAILED);
            run.setErrorMessage(truncate(safeMessage(errorMessage, "Plagiarism analysis failed"), MAX_ERROR_MESSAGE_LENGTH));
            run.setCompletedAt(LocalDateTime.now());
            return toRunSummary(runRepository.saveAndFlush(run));
        });
    }

    // ---------- Read & Review APIs ----------

    @Transactional(readOnly = true)
    public List<PlagiarismDto.RunSummaryResponse> getRunsForExam(Long examId, User requester) {
        Exam exam = findExamOrThrow(examId);
        assertOwnerOrSuperAdmin(exam, requester);
        return runRepository.findByExamIdOrderByCreatedAtDesc(examId).stream()
            .map(this::toRunSummary)
            .toList();
    }

    @Transactional(readOnly = true)
    public PlagiarismDto.RunSummaryResponse getRunById(Long runId, User requester) {
        PlagiarismRun run = findRunOrThrow(runId);
        assertOwnerOrSuperAdmin(run.getExam(), requester);
        return toRunSummary(run);
    }

    @Transactional(readOnly = true)
    public List<PlagiarismDto.ComparisonRowResponse> getComparisonsForRun(Long runId,
                                                                          Long questionId,
                                                                          String language,
                                                                          Double minSimilarity,
                                                                          Severity severity,
                                                                          ReviewStatus reviewStatus,
                                                                          User requester) {
        PlagiarismRun run = findRunOrThrow(runId);
        assertOwnerOrSuperAdmin(run.getExam(), requester);
        if (minSimilarity != null && (minSimilarity < 0.0 || minSimilarity > 100.0)) {
            throw new IllegalArgumentException("minSimilarity must be between 0 and 100");
        }
        String normalizedLang = (language == null || language.isBlank())
            ? null
            : jplagEngineService.normalizeLanguage(language);
        return comparisonRepository.findFiltered(runId, questionId, normalizedLang, minSimilarity, severity, reviewStatus)
            .stream()
            .map(this::toComparisonRow)
            .toList();
    }

    @Transactional(readOnly = true)
    public PlagiarismDto.ComparisonDetailResponse getComparisonDetail(Long comparisonId, User requester) {
        PlagiarismComparison cmp = findComparisonOrThrow(comparisonId);
        assertOwnerOrSuperAdmin(cmp.getRun().getExam(), requester);
        return toComparisonDetail(cmp);
    }

    @Transactional
    public PlagiarismDto.ComparisonRowResponse reviewComparison(Long comparisonId,
                                                                PlagiarismDto.ReviewRequest request,
                                                                User requester) {
        PlagiarismComparison cmp = findComparisonOrThrow(comparisonId);
        assertOwnerOrSuperAdmin(cmp.getRun().getExam(), requester);

        ReviewStatus decision = request != null ? request.getReviewStatus() : null;
        if (decision == null || !ALLOWED_REVIEW_DECISIONS.contains(decision)) {
            throw new IllegalArgumentException(
                "Review status must be one of CONFIRMED_PLAGIARISM, FALSE_POSITIVE, or NEEDS_DISCUSSION"
            );
        }

        String note = request.getReviewNote() != null ? request.getReviewNote().trim() : null;
        cmp.setReviewStatus(decision);
        cmp.setReviewNote((note != null && !note.isEmpty()) ? note : null);
        cmp.setReviewedBy(requester);
        cmp.setReviewedAt(LocalDateTime.now());
        return toComparisonRow(comparisonRepository.saveAndFlush(cmp));
    }

    // ---------- Internal Transaction Helpers ----------

    protected RunContext markRunRunningAndPrepareContext(Long runId) {
        PlagiarismRun run = runRepository.findById(runId).orElse(null);
        if (run == null) return null;
        run.setStatus(RunStatus.RUNNING);
        run.setStartedAt(LocalDateTime.now());
        runRepository.saveAndFlush(run);

        Long examId = run.getExam().getId();
        Long targetQuestionId = run.getQuestion() != null ? run.getQuestion().getId() : null;
        List<Long> allowedCodingIds = parseIds(run.getExam().getCodingQuestionIds());
        return new RunContext(
            runId,
            examId,
            targetQuestionId,
            allowedCodingIds,
            run.getMinTokenMatch(),
            run.getThresholdHigh(),
            run.getThresholdModerate()
        );
    }

    protected LoadedBuckets loadSubmissionBucketsReadOnly(RunContext ctx) {
        List<AttemptCodeSubmission> rawRows = ctx.targetQuestionId() != null
            ? submissionRepository.findByAttemptExamIdAndQuestionIdOrderBySubmittedAtAsc(ctx.examId(), ctx.targetQuestionId())
            : submissionRepository.findByAttemptExamIdOrderByQuestionIdAscSubmittedAtAsc(ctx.examId());

        Set<Long> allowedSet = new HashSet<>(ctx.allowedCodingIds());
        // Deduplicate by (questionId, studentId), keeping latest submittedAt then highest submission id.
        Map<String, AttemptCodeSubmission> latestByQuestionStudent = new LinkedHashMap<>();
        List<String> skippedReasons = new ArrayList<>();
        int blankSkipped = 0;

        for (AttemptCodeSubmission row : rawRows) {
            if (row == null || row.getQuestion() == null || row.getAttempt() == null || row.getAttempt().getStudent() == null) {
                continue;
            }
            Long qId = row.getQuestion().getId();
            if (ctx.targetQuestionId() == null && !allowedSet.isEmpty() && !allowedSet.contains(qId)) {
                continue;
            }
            if (row.getSourceCode() == null || row.getSourceCode().isBlank()) {
                blankSkipped++;
                continue;
            }
            Long studentId = row.getAttempt().getStudent().getId();
            String key = qId + ":" + studentId;
            AttemptCodeSubmission existing = latestByQuestionStudent.get(key);
            if (existing == null || isNewer(row, existing)) {
                latestByQuestionStudent.put(key, row);
            }
        }
        if (blankSkipped > 0) {
            skippedReasons.add(blankSkipped + " blank submission(s) skipped");
        }

        // Load starter code metadata once per referenced question.
        Map<Long, StarterCodeInput> starterByQuestion = new HashMap<>();
        for (AttemptCodeSubmission row : latestByQuestionStudent.values()) {
            Long qId = row.getQuestion().getId();
            if (!starterByQuestion.containsKey(qId)) {
                CodingMetadata meta = row.getQuestion().getCodingMetadata();
                if (meta != null && meta.getStarterCode() != null && !meta.getStarterCode().isBlank()) {
                    starterByQuestion.put(qId, new StarterCodeInput(meta.getLanguage(), meta.getStarterCode()));
                } else {
                    starterByQuestion.put(qId, null);
                }
            }
        }

        // Group deduplicated submissions by (questionId, normalizedLanguage).
        Map<BucketKey, List<SubmissionInput>> grouped = new LinkedHashMap<>();
        Map<BucketKey, Integer> starterOnlySkippedByBucket = new HashMap<>();
        for (AttemptCodeSubmission row : latestByQuestionStudent.values()) {
            Long qId = row.getQuestion().getId();
            Long studentId = row.getAttempt().getStudent().getId();
            String normLang = jplagEngineService.normalizeLanguage(row.getLanguage());
            BucketKey key = new BucketKey(qId, normLang);

            StarterCodeInput starter = starterByQuestion.get(qId);
            if (starter != null
                    && normLang.equals(jplagEngineService.normalizeLanguage(starter.language()))
                    && row.getSourceCode().trim().equals(starter.sourceCode().trim())) {
                starterOnlySkippedByBucket.merge(key, 1, Integer::sum);
                continue;
            }

            grouped.computeIfAbsent(key, k -> new ArrayList<>())
                .add(new SubmissionInput(row.getId(), studentId, row.getSourceCode()));
        }

        for (Map.Entry<BucketKey, Integer> entry : starterOnlySkippedByBucket.entrySet()) {
            skippedReasons.add(
                "Q" + entry.getKey().questionId() + " (" + entry.getKey().language() + "): "
                    + entry.getValue() + " starter-code-only submission(s) skipped"
            );
        }

        List<BucketPlan> plans = new ArrayList<>();
        for (Map.Entry<BucketKey, List<SubmissionInput>> entry : grouped.entrySet()) {
            BucketKey key = entry.getKey();
            plans.add(new BucketPlan(key.questionId(), key.language(), entry.getValue(), starterByQuestion.get(key.questionId())));
        }
        return new LoadedBuckets(plans, skippedReasons);
    }

    protected void persistCompletedRun(RunContext ctx,
                                       int totalSubmissionsAnalyzed,
                                       List<PersistedPair> pairs,
                                       List<String> skippedReasons) {
        PlagiarismRun run = runRepository.findById(ctx.runId()).orElse(null);
        if (run == null) return;

        List<PlagiarismComparison> entities = new ArrayList<>();
        int flaggedCount = 0;

        for (PersistedPair item : pairs) {
            PairComparison p = item.pair();
            AttemptCodeSubmission subA = submissionRepository.getReferenceById(p.submissionAId());
            AttemptCodeSubmission subB = submissionRepository.getReferenceById(p.submissionBId());
            Question question = questionRepository.getReferenceById(item.questionId());
            User studentA = subA.getAttempt().getStudent();
            User studentB = subB.getAttempt().getStudent();

            Severity severity = resolveSeverity(p.avgSimilarity(), ctx.thresholdHigh(), ctx.thresholdModerate());
            if (severity == Severity.HIGH || severity == Severity.MODERATE) {
                flaggedCount++;
            }

            entities.add(PlagiarismComparison.builder()
                .run(run)
                .question(question)
                .language(item.language())
                .submissionA(subA)
                .submissionB(subB)
                .studentA(studentA)
                .studentB(studentB)
                .avgSimilarity(p.avgSimilarity())
                .maxSimilarity(p.maxSimilarity())
                .minSimilarity(p.minSimilarity())
                .severity(severity)
                .matchedTokens(p.matchedTokens())
                .matchesJson(toJsonSafe(p.matches()))
                .reviewStatus(ReviewStatus.UNREVIEWED)
                .build());
        }

        if (!entities.isEmpty()) {
            comparisonRepository.saveAll(entities);
        }

        run.setStatus(RunStatus.COMPLETED);
        run.setTotalSubmissionsAnalyzed(totalSubmissionsAnalyzed);
        run.setTotalPairsCompared(entities.size());
        run.setFlaggedPairsCount(flaggedCount);
        run.setSkippedSummaryJson(toJsonSafe(skippedReasons));
        run.setErrorMessage(null);
        run.setCompletedAt(LocalDateTime.now());
        runRepository.saveAndFlush(run);
    }

    protected void finalizeRunFailed(Long runId,
                                     int totalSubmissionsAnalyzed,
                                     List<String> skippedReasons,
                                     String errorMessage) {
        PlagiarismRun run = runRepository.findById(runId).orElse(null);
        if (run == null) return;
        run.setStatus(RunStatus.FAILED);
        run.setTotalSubmissionsAnalyzed(totalSubmissionsAnalyzed);
        run.setSkippedSummaryJson(toJsonSafe(skippedReasons));
        run.setErrorMessage(truncate(safeMessage(errorMessage, "Plagiarism analysis failed"), MAX_ERROR_MESSAGE_LENGTH));
        run.setCompletedAt(LocalDateTime.now());
        runRepository.saveAndFlush(run);
    }

    // ---------- Helpers ----------

    private boolean isNewer(AttemptCodeSubmission candidate, AttemptCodeSubmission current) {
        LocalDateTime cTime = candidate.getSubmittedAt();
        LocalDateTime eTime = current.getSubmittedAt();
        if (cTime != null && eTime != null) {
            int cmp = cTime.compareTo(eTime);
            if (cmp != 0) return cmp > 0;
        } else if (cTime != null) {
            return true;
        } else if (eTime != null) {
            return false;
        }
        long cId = candidate.getId() != null ? candidate.getId() : 0L;
        long eId = current.getId() != null ? current.getId() : 0L;
        return cId > eId;
    }

    private Severity resolveSeverity(double avgSimilarity, double thresholdHigh, double thresholdModerate) {
        if (avgSimilarity >= thresholdHigh) return Severity.HIGH;
        if (avgSimilarity >= thresholdModerate) return Severity.MODERATE;
        return Severity.LOW;
    }

    private void assertOwnerOrSuperAdmin(Exam exam, User actor) {
        if (actor == null) {
            throw new AccessDeniedException("Authentication is required to access plagiarism reports");
        }
        if (actor.getRole() == Role.ROLE_SUPERADMIN) return;
        boolean isOwnerFaculty = actor.getRole() == Role.ROLE_FACULTY
            && exam.getCreatedBy() != null
            && exam.getCreatedBy().getId().equals(actor.getId());
        if (!isOwnerFaculty) {
            throw new AccessDeniedException("Only the exam's creator or the Head Admin can access plagiarism analysis for this exam");
        }
    }

    private Exam findExamOrThrow(Long examId) {
        return examRepository.findById(examId)
            .orElseThrow(() -> new EntityNotFoundException("Exam not found: " + examId));
    }

    private PlagiarismRun findRunOrThrow(Long runId) {
        return runRepository.findById(runId)
            .orElseThrow(() -> new EntityNotFoundException("Plagiarism run not found: " + runId));
    }

    private PlagiarismComparison findComparisonOrThrow(Long comparisonId) {
        return comparisonRepository.findById(comparisonId)
            .orElseThrow(() -> new EntityNotFoundException("Plagiarism comparison not found: " + comparisonId));
    }

    private PlagiarismDto.RunSummaryResponse toRunSummary(PlagiarismRun r) {
        Exam exam = r.getExam();
        Question q = r.getQuestion();
        User trigger = r.getTriggeredBy();
        return PlagiarismDto.RunSummaryResponse.builder()
            .id(r.getId())
            .examId(exam != null ? exam.getId() : null)
            .examTitle(exam != null ? exam.getTitle() : null)
            .questionId(q != null ? q.getId() : null)
            .questionTitle(q != null ? q.getTitle() : null)
            .triggeredById(trigger != null ? trigger.getId() : null)
            .triggeredByName(trigger != null ? trigger.getName() : null)
            .status(r.getStatus())
            .minTokenMatch(r.getMinTokenMatch())
            .thresholdHigh(r.getThresholdHigh())
            .thresholdModerate(r.getThresholdModerate())
            .totalSubmissionsAnalyzed(r.getTotalSubmissionsAnalyzed())
            .totalPairsCompared(r.getTotalPairsCompared())
            .flaggedPairsCount(r.getFlaggedPairsCount())
            .skippedSummaryJson(r.getSkippedSummaryJson())
            .errorMessage(r.getErrorMessage())
            .startedAt(r.getStartedAt())
            .completedAt(r.getCompletedAt())
            .createdAt(r.getCreatedAt())
            .build();
    }

    private PlagiarismDto.ComparisonRowResponse toComparisonRow(PlagiarismComparison c) {
        Question q = c.getQuestion();
        User sA = c.getStudentA();
        User sB = c.getStudentB();
        User reviewer = c.getReviewedBy();
        return PlagiarismDto.ComparisonRowResponse.builder()
            .id(c.getId())
            .runId(c.getRun() != null ? c.getRun().getId() : null)
            .questionId(q != null ? q.getId() : null)
            .questionTitle(q != null ? q.getTitle() : null)
            .language(c.getLanguage())
            .submissionAId(c.getSubmissionA() != null ? c.getSubmissionA().getId() : null)
            .submissionBId(c.getSubmissionB() != null ? c.getSubmissionB().getId() : null)
            .studentAId(sA != null ? sA.getId() : null)
            .studentAName(sA != null ? sA.getName() : null)
            .studentBId(sB != null ? sB.getId() : null)
            .studentBName(sB != null ? sB.getName() : null)
            .avgSimilarity(c.getAvgSimilarity())
            .maxSimilarity(c.getMaxSimilarity())
            .minSimilarity(c.getMinSimilarity())
            .severity(c.getSeverity())
            .matchedTokens(c.getMatchedTokens())
            .reviewStatus(c.getReviewStatus())
            .reviewNote(c.getReviewNote())
            .reviewedById(reviewer != null ? reviewer.getId() : null)
            .reviewedByName(reviewer != null ? reviewer.getName() : null)
            .reviewedAt(c.getReviewedAt())
            .build();
    }

    private PlagiarismDto.ComparisonDetailResponse toComparisonDetail(PlagiarismComparison c) {
        PlagiarismRun run = c.getRun();
        Exam exam = run != null ? run.getExam() : null;
        Question q = c.getQuestion();
        AttemptCodeSubmission subA = c.getSubmissionA();
        AttemptCodeSubmission subB = c.getSubmissionB();
        User sA = c.getStudentA();
        User sB = c.getStudentB();
        User reviewer = c.getReviewedBy();

        return PlagiarismDto.ComparisonDetailResponse.builder()
            .id(c.getId())
            .runId(run != null ? run.getId() : null)
            .examId(exam != null ? exam.getId() : null)
            .examTitle(exam != null ? exam.getTitle() : null)
            .questionId(q != null ? q.getId() : null)
            .questionTitle(q != null ? q.getTitle() : null)
            .language(c.getLanguage())
            .submissionAId(subA != null ? subA.getId() : null)
            .submissionBId(subB != null ? subB.getId() : null)
            .studentAId(sA != null ? sA.getId() : null)
            .studentAName(sA != null ? sA.getName() : null)
            .studentBId(sB != null ? sB.getId() : null)
            .studentBName(sB != null ? sB.getName() : null)
            .sourceCodeA(subA != null ? subA.getSourceCode() : null)
            .sourceCodeB(subB != null ? subB.getSourceCode() : null)
            .submittedAtA(subA != null ? subA.getSubmittedAt() : null)
            .submittedAtB(subB != null ? subB.getSubmittedAt() : null)
            .scoreObtainedA(subA != null ? subA.getScoreObtained() : null)
            .scoreObtainedB(subB != null ? subB.getScoreObtained() : null)
            .statusA(subA != null ? subA.getStatus() : null)
            .statusB(subB != null ? subB.getStatus() : null)
            .avgSimilarity(c.getAvgSimilarity())
            .maxSimilarity(c.getMaxSimilarity())
            .minSimilarity(c.getMinSimilarity())
            .severity(c.getSeverity())
            .matchedTokens(c.getMatchedTokens())
            .matchesJson(c.getMatchesJson())
            .reviewStatus(c.getReviewStatus())
            .reviewNote(c.getReviewNote())
            .reviewedById(reviewer != null ? reviewer.getId() : null)
            .reviewedByName(reviewer != null ? reviewer.getName() : null)
            .reviewedAt(c.getReviewedAt())
            .build();
    }

    private List<Long> parseIds(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<List<Long>>() {});
        } catch (Exception e) {
            return List.of();
        }
    }

    private String toJsonSafe(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception e) {
            return "[]";
        }
    }

    private String safeMessage(String msg, String fallback) {
        return (msg == null || msg.isBlank()) ? fallback : msg;
    }

    private String truncate(String msg, int maxLen) {
        return msg.length() <= maxLen ? msg : msg.substring(0, maxLen);
    }

    record RunContext(Long runId, Long examId, Long targetQuestionId, List<Long> allowedCodingIds,
                      int minTokenMatch, double thresholdHigh, double thresholdModerate) {}

    private record BucketKey(Long questionId, String language) {}

    record BucketPlan(Long questionId, String language, List<SubmissionInput> inputs, StarterCodeInput starterCode) {}

    record LoadedBuckets(List<BucketPlan> buckets, List<String> skippedReasons) {}

    record PersistedPair(Long questionId, String language, PairComparison pair) {}
}
