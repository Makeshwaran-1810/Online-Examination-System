package com.testnexus.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.testnexus.config.AsyncConfig;
import com.testnexus.controller.PlagiarismController;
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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.RejectedExecutionException;
import java.util.function.BiConsumer;
import java.util.function.LongConsumer;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PlagiarismServiceTest {

    @Mock private ExamRepository examRepository;
    @Mock private QuestionRepository questionRepository;
    @Mock private AttemptCodeSubmissionRepository submissionRepository;
    @Mock private PlagiarismRunRepository runRepository;
    @Mock private PlagiarismComparisonRepository comparisonRepository;
    @Mock private PlagiarismJobRunner jobRunner;

    @TempDir Path tempDir;

    private JPlagEngineService jplagEngineService;
    private ObjectMapper objectMapper;
    private PlagiarismService service;

    private User ownerFaculty;
    private User otherFaculty;
    private User superAdmin;
    private User studentA;
    private User studentB;
    private Exam exam;
    private Question q1;

    @BeforeEach
    void setUp() {
        objectMapper = new ObjectMapper();
        objectMapper.findAndRegisterModules();
        jplagEngineService = new JPlagEngineService(tempDir);

        PlatformTransactionManager noopTxManager = new PlatformTransactionManager() {
            @Override public TransactionStatus getTransaction(TransactionDefinition def) {
                return new SimpleTransactionStatus();
            }
            @Override public void commit(TransactionStatus status) {}
            @Override public void rollback(TransactionStatus status) {}
        };

        service = new PlagiarismService(
            examRepository, questionRepository, submissionRepository,
            runRepository, comparisonRepository, jplagEngineService,
            jobRunner, objectMapper, noopTxManager
        );

        ownerFaculty = User.builder().id(1L).name("Faculty Owner").role(Role.ROLE_FACULTY).build();
        otherFaculty = User.builder().id(2L).name("Other Faculty").role(Role.ROLE_FACULTY).build();
        superAdmin = User.builder().id(3L).name("Head Admin").role(Role.ROLE_SUPERADMIN).build();
        studentA = User.builder().id(101L).name("Student One").role(Role.ROLE_STUDENT).build();
        studentB = User.builder().id(102L).name("Student Two").role(Role.ROLE_STUDENT).build();

        exam = Exam.builder()
            .title("Midterm Coding Exam")
            .mode("coding")
            .duration(60)
            .codingQuestionIds("[10, 11]")
            .createdBy(ownerFaculty)
            .build();
        ReflectionTestUtils.setField(exam, "id", 50L);

        q1 = Question.builder().title("Two Sum").type(Question.QuestionType.CODING).topic("Arrays").marks(10).build();
        q1.setId(10L);
    }

    // ---------- Async Config & Controller Security ----------

    @Test
    void asyncConfigUsesBoundedJplagExecutor() {
        AsyncConfig cfg = new AsyncConfig();
        ThreadPoolTaskExecutor exec = (ThreadPoolTaskExecutor) cfg.plagiarismTaskExecutor();
        try {
            assertEquals(1, exec.getCorePoolSize());
            assertEquals(2, exec.getMaxPoolSize());
            assertEquals(10, exec.getQueueCapacity());
            assertEquals("jplag-", exec.getThreadNamePrefix());
        } finally {
            exec.shutdown();
        }
    }

    @Test
    void controllerRestrictsEndpointsToFacultyAndSuperAdmin() {
        PreAuthorize ann = PlagiarismController.class.getAnnotation(PreAuthorize.class);
        assertNotNull(ann);
        assertEquals("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')", ann.value());
    }

    // ---------- Authorization ----------

    @Test
    void triggerAndReadDenyOtherFacultyAndStudentsAcrossAllEndpoints() {
        PlagiarismRun run = buildRun(77L, exam, RunStatus.COMPLETED);
        AttemptCodeSubmission subA = buildSubmission(1L, exam, q1, studentA, "python", "print(1)", LocalDateTime.now());
        AttemptCodeSubmission subB = buildSubmission(2L, exam, q1, studentB, "python", "print(2)", LocalDateTime.now());
        PlagiarismComparison cmp = PlagiarismComparison.builder()
            .run(run).question(q1).language("python")
            .submissionA(subA).submissionB(subB)
            .studentA(studentA).studentB(studentB)
            .avgSimilarity(85.0).maxSimilarity(90.0).minSimilarity(80.0)
            .severity(Severity.HIGH).matchedTokens(20).build();
        cmp.setId(99L);

        when(runRepository.lockExamForRun(50L)).thenReturn(Optional.of(exam));
        when(runRepository.findById(77L)).thenReturn(Optional.of(run));
        when(comparisonRepository.findById(99L)).thenReturn(Optional.of(cmp));
        when(examRepository.findById(50L)).thenReturn(Optional.of(exam));

        PlagiarismDto.ReviewRequest reviewReq = new PlagiarismDto.ReviewRequest();
        reviewReq.setReviewStatus(ReviewStatus.FALSE_POSITIVE);

        for (User unauthorized : List.of(otherFaculty, studentA)) {
            assertThrows(AccessDeniedException.class, () -> service.triggerRun(50L, null, null, unauthorized));
            assertThrows(AccessDeniedException.class, () -> service.getRunsForExam(50L, unauthorized));
            assertThrows(AccessDeniedException.class, () -> service.getRunById(77L, unauthorized));
            assertThrows(AccessDeniedException.class,
                () -> service.getComparisonsForRun(77L, null, null, null, null, null, unauthorized));
            assertThrows(AccessDeniedException.class, () -> service.getComparisonDetail(99L, unauthorized));
            assertThrows(AccessDeniedException.class, () -> service.reviewComparison(99L, reviewReq, unauthorized));
        }

        verify(runRepository, never()).saveAndFlush(any());
        verify(jobRunner, never()).executeAsync(anyLong(), any(), any());
    }

    @Test
    void superAdminAndOwnerFacultyCanTriggerRun() {
        when(runRepository.lockExamForRun(50L)).thenReturn(Optional.of(exam));
        when(runRepository.existsByExamIdAndStatusIn(eq(50L), anyList())).thenReturn(false);
        when(runRepository.saveAndFlush(any(PlagiarismRun.class))).thenAnswer(inv -> {
            PlagiarismRun r = inv.getArgument(0);
            r.setId(12L);
            return r;
        });

        PlagiarismDto.RunSummaryResponse ownerResp = service.triggerRun(50L, null, null, ownerFaculty);
        assertEquals(RunStatus.PENDING, ownerResp.getStatus());
        assertEquals(12L, ownerResp.getId());

        PlagiarismDto.RunSummaryResponse adminResp = service.triggerRun(50L, null, null, superAdmin);
        assertEquals(RunStatus.PENDING, adminResp.getStatus());
        verify(jobRunner, times(2)).executeAsync(eq(12L), any(LongConsumer.class), any(BiConsumer.class));
    }

    // ---------- Concurrent Run Guard & Executor Rejection ----------

    @Test
    void triggerRunRejectsConcurrentPendingOrRunningJob() {
        when(runRepository.lockExamForRun(50L)).thenReturn(Optional.of(exam));
        when(runRepository.existsByExamIdAndStatusIn(eq(50L), anyList())).thenReturn(true);

        assertThrows(IllegalStateException.class, () -> service.triggerRun(50L, null, null, ownerFaculty));
        verify(runRepository, never()).saveAndFlush(any());
        verify(jobRunner, never()).executeAsync(anyLong(), any(), any());
    }

    @Test
    void triggerRunMarksRunFailedWhenExecutorRejects() {
        when(runRepository.lockExamForRun(50L)).thenReturn(Optional.of(exam));
        when(runRepository.existsByExamIdAndStatusIn(eq(50L), anyList())).thenReturn(false);
        PlagiarismRun[] stored = new PlagiarismRun[1];
        when(runRepository.saveAndFlush(any(PlagiarismRun.class))).thenAnswer(inv -> {
            PlagiarismRun r = inv.getArgument(0);
            if (r.getId() == null) r.setId(44L);
            stored[0] = r;
            return r;
        });
        when(runRepository.findById(44L)).thenAnswer(inv -> Optional.ofNullable(stored[0]));
        doThrow(new RejectedExecutionException("queue full"))
            .when(jobRunner).executeAsync(eq(44L), any(), any());

        PlagiarismDto.RunSummaryResponse resp = service.triggerRun(50L, null, null, ownerFaculty);
        assertEquals(RunStatus.FAILED, resp.getStatus());
        assertNotNull(resp.getErrorMessage());
        assertTrue(resp.getErrorMessage().contains("executor busy"));
        assertNotNull(resp.getCompletedAt());
    }

    // ---------- End-to-End Execution ----------

    @Test
    void executeRunDeduplicatesSkipsUnsupportedInsufficientStarterAndPersistsComparisons() {
        String starter = "def solve(nums):\n    return 0\n";
        CodingMetadata meta = new CodingMetadata();
        meta.setLanguage("python");
        meta.setStarterCode(starter);
        q1.setCodingMetadata(meta);

        Question q2 = Question.builder().title("Graph Task").type(Question.QuestionType.CODING).topic("Graphs").marks(10).build();
        q2.setId(11L);

        String dupCode = """
            def two_sum(nums, target):
                seen = {}
                for i, num in enumerate(nums):
                    complement = target - num
                    if complement in seen:
                        return [seen[complement], i]
                    seen[num] = i
                return []
            """;

        LocalDateTime t1 = LocalDateTime.of(2026, 12, 1, 10, 0);
        LocalDateTime t2 = LocalDateTime.of(2026, 12, 1, 10, 5);
        User studentC = User.builder().id(103L).name("Student C").role(Role.ROLE_STUDENT).build();
        User studentD = User.builder().id(104L).name("Student D").role(Role.ROLE_STUDENT).build();

        // Student A has an older different submission AND a newer identical submission -> latest must win.
        AttemptCodeSubmission subAOld = buildSubmission(1L, exam, q1, studentA, "python", "def old():\n    return 1\n", t1);
        AttemptCodeSubmission subANew = buildSubmission(2L, exam, q1, studentA, "python", dupCode, t2);
        AttemptCodeSubmission subB = buildSubmission(3L, exam, q1, studentB, "python", dupCode, t2);
        // Student C submitted starter code only -> skipped.
        AttemptCodeSubmission subCStarter = buildSubmission(4L, exam, q1, studentC, "python", starter, t2);
        // Student D submitted blank -> skipped.
        AttemptCodeSubmission subDBlank = buildSubmission(5L, exam, q1, studentD, "python", "   ", t2);
        // Unsupported language bucket on q2 -> skipped.
        AttemptCodeSubmission subRust1 = buildSubmission(6L, exam, q2, studentA, "rust", "fn main() {}", t2);
        AttemptCodeSubmission subRust2 = buildSubmission(7L, exam, q2, studentB, "rust", "fn main() { let x = 1; }", t2);
        // Only 1 Java submission on q2 -> skipped (<2).
        AttemptCodeSubmission subJavaOnly = buildSubmission(8L, exam, q2, studentC, "java", "class A {}", t2);

        PlagiarismRun run = buildRun(88L, exam, RunStatus.PENDING);
        run.setMinTokenMatch(5);

        when(runRepository.findById(88L)).thenReturn(Optional.of(run));
        when(runRepository.saveAndFlush(any(PlagiarismRun.class))).thenAnswer(inv -> inv.getArgument(0));
        when(submissionRepository.findByAttemptExamIdOrderByQuestionIdAscSubmittedAtAsc(50L))
            .thenReturn(List.of(subAOld, subANew, subB, subCStarter, subDBlank, subRust1, subRust2, subJavaOnly));
        when(submissionRepository.getReferenceById(2L)).thenReturn(subANew);
        when(submissionRepository.getReferenceById(3L)).thenReturn(subB);
        when(questionRepository.getReferenceById(10L)).thenReturn(q1);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<PlagiarismComparison>> savedCaptor = ArgumentCaptor.forClass(List.class);

        service.executeRun(88L);

        assertEquals(RunStatus.COMPLETED, run.getStatus());
        assertEquals(2, run.getTotalSubmissionsAnalyzed());
        assertEquals(1, run.getTotalPairsCompared());
        assertEquals(1, run.getFlaggedPairsCount());
        assertNotNull(run.getStartedAt());
        assertNotNull(run.getCompletedAt());
        assertNotNull(run.getSkippedSummaryJson());
        assertTrue(run.getSkippedSummaryJson().contains("blank"));
        assertTrue(run.getSkippedSummaryJson().contains("starter-code-only"));
        assertTrue(run.getSkippedSummaryJson().contains("unsupported language"));
        assertTrue(run.getSkippedSummaryJson().contains("fewer than 2"));

        verify(comparisonRepository).saveAll(savedCaptor.capture());
        List<PlagiarismComparison> persisted = savedCaptor.getValue();
        assertEquals(1, persisted.size());
        PlagiarismComparison cmp = persisted.get(0);
        assertEquals(2L, cmp.getSubmissionA().getId());
        assertEquals(3L, cmp.getSubmissionB().getId());
        assertEquals(Severity.HIGH, cmp.getSeverity());
        assertEquals(100.0, cmp.getAvgSimilarity(), 0.01);
        assertEquals(ReviewStatus.UNREVIEWED, cmp.getReviewStatus());
    }

    @Test
    void executeRunMarksFailedWhenAllBucketsFail() {
        JPlagEngineService failingEngine = mock(JPlagEngineService.class);
        when(failingEngine.normalizeLanguage("java")).thenReturn("java");
        when(failingEngine.analyzeBucket(eq("java"), anyList(), any(), anyInt()))
            .thenReturn(new BucketResult(BucketStatus.FAILED, "java", false, 2, 0, List.of(), "Parser exploded"));

        PlatformTransactionManager noopTxManager = new PlatformTransactionManager() {
            @Override public TransactionStatus getTransaction(TransactionDefinition def) {
                return new SimpleTransactionStatus();
            }
            @Override public void commit(TransactionStatus status) {}
            @Override public void rollback(TransactionStatus status) {}
        };
        PlagiarismService svc = new PlagiarismService(
            examRepository, questionRepository, submissionRepository,
            runRepository, comparisonRepository, failingEngine,
            jobRunner, objectMapper, noopTxManager
        );

        PlagiarismRun run = buildRun(91L, exam, RunStatus.PENDING);
        when(runRepository.findById(91L)).thenReturn(Optional.of(run));
        when(runRepository.saveAndFlush(any(PlagiarismRun.class))).thenAnswer(inv -> inv.getArgument(0));
        when(submissionRepository.findByAttemptExamIdOrderByQuestionIdAscSubmittedAtAsc(50L))
            .thenReturn(List.of(
                buildSubmission(1L, exam, q1, studentA, "java", "class A {}", LocalDateTime.now()),
                buildSubmission(2L, exam, q1, studentB, "java", "class B {}", LocalDateTime.now())
            ));

        svc.executeRun(91L);

        assertEquals(RunStatus.FAILED, run.getStatus());
        assertNotNull(run.getErrorMessage());
        assertTrue(run.getErrorMessage().contains("Parser exploded"));
        verify(comparisonRepository, never()).saveAll(any());
    }

    // ---------- Filtering, Detail Hydration & Review ----------

    @Test
    void comparisonListExcludesSourceCodeAndPassesNormalizedFilters() throws Exception {
        PlagiarismRun run = buildRun(77L, exam, RunStatus.COMPLETED);
        AttemptCodeSubmission subA = buildSubmission(1L, exam, q1, studentA, "python", "SECRET_CODE_A", LocalDateTime.now());
        AttemptCodeSubmission subB = buildSubmission(2L, exam, q1, studentB, "python", "SECRET_CODE_B", LocalDateTime.now());
        PlagiarismComparison cmp = PlagiarismComparison.builder()
            .run(run).question(q1).language("python")
            .submissionA(subA).submissionB(subB)
            .studentA(studentA).studentB(studentB)
            .avgSimilarity(78.5).maxSimilarity(82.0).minSimilarity(75.0)
            .severity(Severity.HIGH).matchedTokens(30)
            .matchesJson("[{\"startLineA\":1,\"endLineA\":5,\"startLineB\":1,\"endLineB\":5,\"tokenLength\":30}]")
            .reviewStatus(ReviewStatus.UNREVIEWED)
            .build();
        cmp.setId(55L);

        when(runRepository.findById(77L)).thenReturn(Optional.of(run));
        when(comparisonRepository.findFiltered(77L, 10L, "python", 70.0, Severity.HIGH, null))
            .thenReturn(List.of(cmp));

        List<PlagiarismDto.ComparisonRowResponse> rows = service.getComparisonsForRun(
            77L, 10L, "python3", 70.0, Severity.HIGH, null, ownerFaculty
        );
        assertEquals(1, rows.size());
        String json = objectMapper.writeValueAsString(rows.get(0));
        assertFalse(json.contains("sourceCode"));
        assertFalse(json.contains("SECRET_CODE_A"));
        assertFalse(json.contains("matchesJson"));
    }

    @Test
    void comparisonDetailHydratesCanonicalSourceCodeAndMatches() {
        PlagiarismRun run = buildRun(77L, exam, RunStatus.COMPLETED);
        LocalDateTime submittedAt = LocalDateTime.of(2026, 12, 1, 12, 0);
        AttemptCodeSubmission subA = buildSubmission(1L, exam, q1, studentA, "python", "def a(): pass", submittedAt);
        subA.setScoreObtained(8.0);
        subA.setStatus("PARTIAL");
        AttemptCodeSubmission subB = buildSubmission(2L, exam, q1, studentB, "python", "def b(): pass", submittedAt);
        subB.setScoreObtained(10.0);
        subB.setStatus("ACCEPTED");

        PlagiarismComparison cmp = PlagiarismComparison.builder()
            .run(run).question(q1).language("python")
            .submissionA(subA).submissionB(subB)
            .studentA(studentA).studentB(studentB)
            .avgSimilarity(92.0).maxSimilarity(95.0).minSimilarity(89.0)
            .severity(Severity.HIGH).matchedTokens(25)
            .matchesJson("[{\"startLineA\":1,\"endLineA\":1}]")
            .reviewStatus(ReviewStatus.UNREVIEWED)
            .build();
        cmp.setId(55L);

        when(comparisonRepository.findById(55L)).thenReturn(Optional.of(cmp));

        PlagiarismDto.ComparisonDetailResponse detail = service.getComparisonDetail(55L, superAdmin);
        assertEquals("def a(): pass", detail.getSourceCodeA());
        assertEquals("def b(): pass", detail.getSourceCodeB());
        assertEquals(8.0, detail.getScoreObtainedA());
        assertEquals(10.0, detail.getScoreObtainedB());
        assertEquals("ACCEPTED", detail.getStatusB());
        assertEquals("[{\"startLineA\":1,\"endLineA\":1}]", detail.getMatchesJson());
    }

    @Test
    void reviewComparisonSavesDecisionAndRejectsUnreviewedReset() {
        PlagiarismRun run = buildRun(77L, exam, RunStatus.COMPLETED);
        AttemptCodeSubmission subA = buildSubmission(1L, exam, q1, studentA, "python", "x", LocalDateTime.now());
        AttemptCodeSubmission subB = buildSubmission(2L, exam, q1, studentB, "python", "y", LocalDateTime.now());
        PlagiarismComparison cmp = PlagiarismComparison.builder()
            .run(run).question(q1).language("python")
            .submissionA(subA).submissionB(subB)
            .studentA(studentA).studentB(studentB)
            .avgSimilarity(88.0).maxSimilarity(90.0).minSimilarity(86.0)
            .severity(Severity.HIGH).matchedTokens(20)
            .build();
        cmp.setId(66L);

        when(comparisonRepository.findById(66L)).thenReturn(Optional.of(cmp));
        when(comparisonRepository.saveAndFlush(any(PlagiarismComparison.class))).thenAnswer(inv -> inv.getArgument(0));

        PlagiarismDto.ReviewRequest invalid = new PlagiarismDto.ReviewRequest();
        invalid.setReviewStatus(ReviewStatus.UNREVIEWED);
        assertThrows(IllegalArgumentException.class, () -> service.reviewComparison(66L, invalid, ownerFaculty));

        PlagiarismDto.ReviewRequest valid = new PlagiarismDto.ReviewRequest();
        valid.setReviewStatus(ReviewStatus.CONFIRMED_PLAGIARISM);
        valid.setReviewNote("  Matched custom helper structure  ");

        PlagiarismDto.ComparisonRowResponse resp = service.reviewComparison(66L, valid, ownerFaculty);
        assertEquals(ReviewStatus.CONFIRMED_PLAGIARISM, resp.getReviewStatus());
        assertEquals("Matched custom helper structure", resp.getReviewNote());
        assertEquals(ownerFaculty.getId(), resp.getReviewedById());
        assertNotNull(resp.getReviewedAt());
    }

    // ---------- Helpers ----------

    private PlagiarismRun buildRun(Long id, Exam exam, RunStatus status) {
        PlagiarismRun r = PlagiarismRun.builder()
            .exam(exam)
            .triggeredBy(ownerFaculty)
            .status(status)
            .minTokenMatch(9)
            .thresholdHigh(70.0)
            .thresholdModerate(40.0)
            .createdAt(LocalDateTime.now())
            .build();
        r.setId(id);
        return r;
    }

    private AttemptCodeSubmission buildSubmission(Long id, Exam exam, Question q, User student,
                                                    String lang, String code, LocalDateTime submittedAt) {
        ExamAttempt attempt = new ExamAttempt();
        attempt.setId(id + 1000L);
        attempt.setExam(exam);
        attempt.setStudent(student);

        AttemptCodeSubmission sub = new AttemptCodeSubmission();
        sub.setId(id);
        sub.setAttempt(attempt);
        sub.setQuestion(q);
        sub.setLanguage(lang);
        sub.setSourceCode(code);
        sub.setSubmitted(true);
        sub.setSubmittedAt(submittedAt);
        return sub;
    }
}
