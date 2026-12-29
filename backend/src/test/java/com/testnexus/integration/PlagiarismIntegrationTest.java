package com.testnexus.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.testnexus.entity.AttemptCodeSubmission;
import com.testnexus.entity.Exam;
import com.testnexus.entity.Exam.ExamStatus;
import com.testnexus.entity.ExamAttempt;
import com.testnexus.entity.ExamAttempt.AttemptStatus;
import com.testnexus.entity.ExamResult;
import com.testnexus.entity.PlagiarismComparison;
import com.testnexus.entity.PlagiarismComparison.ReviewStatus;
import com.testnexus.entity.PlagiarismComparison.Severity;
import com.testnexus.entity.PlagiarismRun;
import com.testnexus.entity.PlagiarismRun.RunStatus;
import com.testnexus.entity.Question;
import com.testnexus.entity.Question.Difficulty;
import com.testnexus.entity.Question.QuestionType;
import com.testnexus.entity.User;
import com.testnexus.entity.User.Role;
import com.testnexus.entity.UserSession;
import com.testnexus.repository.AttemptCodeSubmissionRepository;
import com.testnexus.repository.ExamAttemptRepository;
import com.testnexus.repository.ExamRepository;
import com.testnexus.repository.ExamResultRepository;
import com.testnexus.repository.PlagiarismComparisonRepository;
import com.testnexus.repository.PlagiarismRunRepository;
import com.testnexus.repository.QuestionRepository;
import com.testnexus.repository.UserRepository;
import com.testnexus.repository.UserSessionRepository;
import com.testnexus.security.JwtUtil;
import com.testnexus.service.JPlagEngineService;
import com.testnexus.service.PlagiarismJobRunner;
import com.testnexus.service.PlagiarismService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.PlatformTransactionManager;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BiConsumer;
import java.util.function.LongConsumer;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Full Spring Boot + MockMvc + Spring Security + H2 integration and regression
 * tests for the Phase 2 JPlag plagiarism detection module.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PlagiarismIntegrationTest {

    private static final String DUP_PYTHON = """
        def two_sum(nums, target):
            seen = {}
            for idx, num in enumerate(nums):
                need = target - num
                if need in seen:
                    return [seen[need], idx]
                seen[num] = idx
            return []
        """;

    private static final String DIFF_PYTHON = """
        def is_palindrome(text):
            cleaned = [ch.lower() for ch in text if ch.isalnum()]
            left = 0
            right = len(cleaned) - 1
            while left < right:
                if cleaned[left] != cleaned[right]:
                    return False
                left += 1
                right -= 1
            return True
        """;

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JwtUtil jwtUtil;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private PlatformTransactionManager transactionManager;

    @Autowired private UserRepository userRepository;
    @Autowired private UserSessionRepository userSessionRepository;
    @Autowired private ExamRepository examRepository;
    @Autowired private QuestionRepository questionRepository;
    @Autowired private ExamAttemptRepository attemptRepository;
    @Autowired private AttemptCodeSubmissionRepository submissionRepository;
    @Autowired private ExamResultRepository resultRepository;
    @Autowired private PlagiarismRunRepository runRepository;
    @Autowired private PlagiarismComparisonRepository comparisonRepository;
    @Autowired private JPlagEngineService jplagEngineService;

    private User ownerFaculty;
    private User otherFaculty;
    private User superAdmin;
    private User studentA;
    private User studentB;
    private User studentC;

    private String ownerToken;
    private String otherFacultyToken;
    private String superAdminToken;
    private String studentToken;

    private Question codingQ1;
    private Question codingQ2;
    private Question mcqQ;
    private Exam exam;
    private AttemptCodeSubmission subA;
    private AttemptCodeSubmission subB;
    private ExamResult resultA;

    @BeforeEach
    void setUp() {
        comparisonRepository.deleteAll();
        runRepository.deleteAll();
        resultRepository.deleteAll();
        submissionRepository.deleteAll();
        attemptRepository.deleteAll();
        examRepository.deleteAll();
        questionRepository.deleteAll();
        userSessionRepository.deleteAll();

        ownerFaculty = getOrCreateUser("plag.owner@assessiq.test", "Owner Faculty", Role.ROLE_FACULTY);
        otherFaculty = getOrCreateUser("plag.other@assessiq.test", "Other Faculty", Role.ROLE_FACULTY);
        superAdmin = getOrCreateUser("plag.admin@assessiq.test", "Head Admin Test", Role.ROLE_SUPERADMIN);
        studentA = getOrCreateUser("plag.stuA@assessiq.test", "Student A", Role.ROLE_STUDENT);
        studentB = getOrCreateUser("plag.stuB@assessiq.test", "Student B", Role.ROLE_STUDENT);
        studentC = getOrCreateUser("plag.stuC@assessiq.test", "Student C", Role.ROLE_STUDENT);

        ownerToken = issueToken(ownerFaculty);
        otherFacultyToken = issueToken(otherFaculty);
        superAdminToken = issueToken(superAdmin);
        studentToken = issueToken(studentA);

        codingQ1 = questionRepository.save(Question.builder()
            .type(QuestionType.CODING).topic("Arrays").difficulty(Difficulty.Medium)
            .title("Two Sum").problemStatement("Find pair").marks(10).createdBy(ownerFaculty).build());
        codingQ2 = questionRepository.save(Question.builder()
            .type(QuestionType.CODING).topic("Strings").difficulty(Difficulty.Easy)
            .title("Palindrome").problemStatement("Check palindrome").marks(10).createdBy(ownerFaculty).build());
        mcqQ = questionRepository.save(Question.builder()
            .type(QuestionType.MCQ).topic("Basics").difficulty(Difficulty.Easy)
            .questionText("1+1?").marks(2).createdBy(ownerFaculty).build());

        exam = examRepository.save(Exam.builder()
            .title("Phase 2 Integration Exam")
            .mode("coding")
            .duration(60)
            .status(ExamStatus.PUBLISHED)
            .startTime(LocalDateTime.now().minusMinutes(10))
            .endTime(LocalDateTime.now().plusMinutes(50))
            .codingQuestionIds("[" + codingQ1.getId() + "," + codingQ2.getId() + "]")
            .mcqQuestionIds("[" + mcqQ.getId() + "]")
            .showResult(true)
            .createdBy(ownerFaculty)
            .build());

        subA = saveAttemptAndSubmission(exam, studentA, codingQ1, "python", 71, DUP_PYTHON, 10.0, "ACCEPTED");
        subB = saveAttemptAndSubmission(exam, studentB, codingQ1, "python", 71, DUP_PYTHON, 10.0, "ACCEPTED");
        saveAttemptAndSubmission(exam, studentC, codingQ1, "python", 71, DIFF_PYTHON, 8.0, "PARTIAL");
        // Unsupported language bucket & single-submission bucket on codingQ2
        saveAttemptAndSubmission(exam, studentA, codingQ2, "rust", 73, "fn main() {}", 5.0, "PARTIAL");
        saveAttemptAndSubmission(exam, studentB, codingQ2, "rust", 73, "fn main() { let x = 1; }", 5.0, "PARTIAL");
        saveAttemptAndSubmission(exam, studentC, codingQ2, "java", 62, "class A {}", 5.0, "PARTIAL");

        resultA = resultRepository.save(ExamResult.builder()
            .exam(exam).student(studentA).examTitle(exam.getTitle()).mode("coding")
            .showResult(true).codingScore(10).totalScore(10).maxScore(20)
            .percentage(50.0).passed(false).grade("D").build());
    }

    // ---------- 1. End-to-End REST Lifecycle + Async Completion + Review ----------

    @Test
    void fullRestLifecycleCompletesAsyncFiltersHydratesAndReviewsWithoutMutatingExamResults() throws Exception {
        // Trigger run -> 202 Accepted
        MvcResult triggerRes = mockMvc.perform(post("/api/plagiarism/exam/{examId}/run", exam.getId())
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"minTokenMatch\":5,\"thresholdHigh\":70,\"thresholdModerate\":40}"))
            .andExpect(status().isAccepted())
            .andExpect(jsonPath("$.status").value("PENDING"))
            .andExpect(jsonPath("$.examId").value(exam.getId()))
            .andReturn();

        long runId = objectMapper.readTree(triggerRes.getResponse().getContentAsString()).get("id").asLong();

        // Wait reliably for real async `jplag-` thread to reach terminal state
        PlagiarismRun completed = awaitTerminalRun(runId, Duration.ofSeconds(15));
        assertEquals(RunStatus.COMPLETED, completed.getStatus(), "Error: " + completed.getErrorMessage());
        assertEquals(3, completed.getTotalSubmissionsAnalyzed());
        assertEquals(3, completed.getTotalPairsCompared());
        assertTrue(completed.getFlaggedPairsCount() >= 1);
        assertNotNull(completed.getSkippedSummaryJson());
        assertTrue(completed.getSkippedSummaryJson().contains("unsupported language"));
        assertTrue(completed.getSkippedSummaryJson().contains("fewer than 2"));

        // Run history
        mockMvc.perform(get("/api/plagiarism/exam/{examId}/runs", exam.getId())
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].id").value(runId))
            .andExpect(jsonPath("$[0].status").value("COMPLETED"));

        // Individual run status
        mockMvc.perform(get("/api/plagiarism/runs/{runId}", runId)
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalPairsCompared").value(3))
            .andExpect(jsonPath("$.skippedSummaryJson", containsString("unsupported language")));

        // Filtered comparison list — HIGH severity Python pair; NO source code leaked
        MvcResult listRes = mockMvc.perform(get("/api/plagiarism/runs/{runId}/comparisons", runId)
                .param("questionId", codingQ1.getId().toString())
                .param("language", "python3")
                .param("minSimilarity", "70")
                .param("severity", "HIGH")
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].avgSimilarity").value(closeTo(100.0, 0.1)))
            .andExpect(jsonPath("$[0].severity").value("HIGH"))
            .andExpect(jsonPath("$[0].sourceCodeA").doesNotExist())
            .andExpect(jsonPath("$[0].sourceCodeB").doesNotExist())
            .andExpect(jsonPath("$[0].matchesJson").doesNotExist())
            .andReturn();

        long comparisonId = objectMapper.readTree(listRes.getResponse().getContentAsString()).get(0).get("id").asLong();

        // Comparison detail — hydrates canonical sourceCodeA/B and matchesJson
        mockMvc.perform(get("/api/plagiarism/comparisons/{comparisonId}", comparisonId)
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sourceCodeA", containsString("def two_sum")))
            .andExpect(jsonPath("$.sourceCodeB", containsString("def two_sum")))
            .andExpect(jsonPath("$.matchesJson", containsString("startLineA")))
            .andExpect(jsonPath("$.statusA").value("ACCEPTED"));

        // Faculty review decision persists reviewer + timestamp without touching ExamResult
        mockMvc.perform(patch("/api/plagiarism/comparisons/{comparisonId}/review", comparisonId)
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reviewStatus\":\"CONFIRMED_PLAGIARISM\",\"reviewNote\":\"Identical structure\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.reviewStatus").value("CONFIRMED_PLAGIARISM"))
            .andExpect(jsonPath("$.reviewNote").value("Identical structure"))
            .andExpect(jsonPath("$.reviewedById").value(ownerFaculty.getId()))
            .andExpect(jsonPath("$.reviewedAt").isNotEmpty());

        PlagiarismComparison reloadedCmp = comparisonRepository.findById(comparisonId).orElseThrow();
        assertEquals(ReviewStatus.CONFIRMED_PLAGIARISM, reloadedCmp.getReviewStatus());
        assertEquals(ownerFaculty.getId(), reloadedCmp.getReviewedBy().getId());

        // ExamResult must remain completely unchanged (advisory only)
        ExamResult reloadedResult = resultRepository.findById(resultA.getId()).orElseThrow();
        assertEquals(10, reloadedResult.getTotalScore());
        assertEquals(50.0, reloadedResult.getPercentage(), 0.01);
        assertFalse(reloadedResult.isPassed());
    }

    // ---------- 2. Optional questionId, Validation & Not-Found Handling ----------

    @Test
    void optionalQuestionIdAndValidationAndMissingResourcesReturnExpectedStatuses() throws Exception {
        // Non-coding MCQ question rejected with 400
        mockMvc.perform(post("/api/plagiarism/exam/{examId}/run", exam.getId())
                .param("questionId", mcqQ.getId().toString())
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isBadRequest());

        // Invalid thresholds rejected with 400
        mockMvc.perform(post("/api/plagiarism/exam/{examId}/run", exam.getId())
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"minTokenMatch\":5,\"thresholdHigh\":30,\"thresholdModerate\":80}"))
            .andExpect(status().isBadRequest());

        // Invalid minTokenMatch rejected by @Valid with 400
        mockMvc.perform(post("/api/plagiarism/exam/{examId}/run", exam.getId())
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"minTokenMatch\":0}"))
            .andExpect(status().isBadRequest());

        // Missing resources -> 404
        mockMvc.perform(post("/api/plagiarism/exam/{examId}/run", 999999L)
                .header("Authorization", "Bearer " + superAdminToken))
            .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/plagiarism/runs/{runId}", 999999L)
                .header("Authorization", "Bearer " + superAdminToken))
            .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/plagiarism/comparisons/{id}", 999999L)
                .header("Authorization", "Bearer " + superAdminToken))
            .andExpect(status().isNotFound());

        // Scoped run with valid optional questionId succeeds and completes
        MvcResult scoped = mockMvc.perform(post("/api/plagiarism/exam/{examId}/run", exam.getId())
                .param("questionId", codingQ1.getId().toString())
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"minTokenMatch\":5}"))
            .andExpect(status().isAccepted())
            .andExpect(jsonPath("$.questionId").value(codingQ1.getId()))
            .andReturn();
        long runId = objectMapper.readTree(scoped.getResponse().getContentAsString()).get("id").asLong();
        PlagiarismRun completed = awaitTerminalRun(runId, Duration.ofSeconds(15));
        assertEquals(RunStatus.COMPLETED, completed.getStatus());

        // Invalid minSimilarity filter -> 400
        mockMvc.perform(get("/api/plagiarism/runs/{runId}/comparisons", runId)
                .param("minSimilarity", "150")
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isBadRequest());

        // Invalid review decision (UNREVIEWED) -> 400
        PlagiarismComparison anyCmp = comparisonRepository.findByRunIdOrderByAvgSimilarityDesc(runId).get(0);
        mockMvc.perform(patch("/api/plagiarism/comparisons/{id}/review", anyCmp.getId())
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reviewStatus\":\"UNREVIEWED\"}"))
            .andExpect(status().isBadRequest());
    }

    // ---------- 3. Security & Authorization ----------

    @Test
    void securityRejectsUnauthenticatedStudentsAndOtherFacultyAndAllowsSuperAdmin() throws Exception {
        PlagiarismRun run = runRepository.saveAndFlush(PlagiarismRun.builder()
            .exam(exam).triggeredBy(ownerFaculty).status(RunStatus.COMPLETED)
            .minTokenMatch(5).thresholdHigh(70.0).thresholdModerate(40.0).createdAt(LocalDateTime.now()).build());
        PlagiarismComparison cmp = comparisonRepository.saveAndFlush(PlagiarismComparison.builder()
            .run(run).question(codingQ1).language("python")
            .submissionA(subA).submissionB(subB).studentA(studentA).studentB(studentB)
            .avgSimilarity(100.0).maxSimilarity(100.0).minSimilarity(100.0)
            .severity(Severity.HIGH).matchedTokens(20).reviewStatus(ReviewStatus.UNREVIEWED).build());

        // Unauthenticated -> 401
        mockMvc.perform(post("/api/plagiarism/exam/{id}/run", exam.getId())).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/plagiarism/exam/{id}/runs", exam.getId())).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/plagiarism/runs/{id}", run.getId())).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/plagiarism/runs/{id}/comparisons", run.getId())).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/plagiarism/comparisons/{id}", cmp.getId())).andExpect(status().isUnauthorized());
        mockMvc.perform(patch("/api/plagiarism/comparisons/{id}/review", cmp.getId())
                .contentType(MediaType.APPLICATION_JSON).content("{\"reviewStatus\":\"FALSE_POSITIVE\"}"))
            .andExpect(status().isUnauthorized());

        // Student & non-owner faculty (including direct runId/comparisonId URLs) -> 403
        for (String token : List.of(studentToken, otherFacultyToken)) {
            mockMvc.perform(post("/api/plagiarism/exam/{id}/run", exam.getId())
                    .header("Authorization", "Bearer " + token)).andExpect(status().isForbidden());
            mockMvc.perform(get("/api/plagiarism/exam/{id}/runs", exam.getId())
                    .header("Authorization", "Bearer " + token)).andExpect(status().isForbidden());
            mockMvc.perform(get("/api/plagiarism/runs/{id}", run.getId())
                    .header("Authorization", "Bearer " + token)).andExpect(status().isForbidden());
            mockMvc.perform(get("/api/plagiarism/runs/{id}/comparisons", run.getId())
                    .header("Authorization", "Bearer " + token)).andExpect(status().isForbidden());
            mockMvc.perform(get("/api/plagiarism/comparisons/{id}", cmp.getId())
                    .header("Authorization", "Bearer " + token)).andExpect(status().isForbidden());
            mockMvc.perform(patch("/api/plagiarism/comparisons/{id}/review", cmp.getId())
                    .header("Authorization", "Bearer " + token)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"reviewStatus\":\"FALSE_POSITIVE\"}"))
                .andExpect(status().isForbidden());
        }

        // SUPERADMIN allowed across faculty boundaries
        mockMvc.perform(get("/api/plagiarism/exam/{id}/runs", exam.getId())
                .header("Authorization", "Bearer " + superAdminToken)).andExpect(status().isOk());
        mockMvc.perform(get("/api/plagiarism/runs/{id}", run.getId())
                .header("Authorization", "Bearer " + superAdminToken)).andExpect(status().isOk());
        mockMvc.perform(get("/api/plagiarism/runs/{id}/comparisons", run.getId())
                .header("Authorization", "Bearer " + superAdminToken)).andExpect(status().isOk());
        mockMvc.perform(get("/api/plagiarism/comparisons/{id}", cmp.getId())
                .header("Authorization", "Bearer " + superAdminToken)).andExpect(status().isOk());
        mockMvc.perform(patch("/api/plagiarism/comparisons/{id}/review", cmp.getId())
                .header("Authorization", "Bearer " + superAdminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reviewStatus\":\"NEEDS_DISCUSSION\",\"reviewNote\":\"Admin review\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.reviewStatus").value("NEEDS_DISCUSSION"));
    }

    // ---------- 4. Database Constraints & Cascading ----------

    @Test
    void databaseEnforcesUniquePairConstraintAndCascadesDeleteWithoutDeletingSubmissions() {
        PlagiarismRun run = runRepository.saveAndFlush(PlagiarismRun.builder()
            .exam(exam).triggeredBy(ownerFaculty).status(RunStatus.COMPLETED)
            .minTokenMatch(5).thresholdHigh(70.0).thresholdModerate(40.0).createdAt(LocalDateTime.now()).build());

        PlagiarismComparison first = comparisonRepository.saveAndFlush(PlagiarismComparison.builder()
            .run(run).question(codingQ1).language("python")
            .submissionA(subA).submissionB(subB).studentA(studentA).studentB(studentB)
            .avgSimilarity(95.0).maxSimilarity(96.0).minSimilarity(94.0)
            .severity(Severity.HIGH).matchedTokens(20).reviewStatus(ReviewStatus.UNREVIEWED).build());
        assertNotNull(first.getId());

        // Duplicate pair in same run must violate uq_pc_run_pair
        assertThrows(DataIntegrityViolationException.class, () ->
            comparisonRepository.saveAndFlush(PlagiarismComparison.builder()
                .run(run).question(codingQ1).language("python")
                .submissionA(subA).submissionB(subB).studentA(studentA).studentB(studentB)
                .avgSimilarity(95.0).maxSimilarity(96.0).minSimilarity(94.0)
                .severity(Severity.HIGH).matchedTokens(20).reviewStatus(ReviewStatus.UNREVIEWED).build())
        );

        // Deleting run cascades comparisons while preserving canonical AttemptCodeSubmission rows
        runRepository.deleteById(run.getId());
        runRepository.flush();
        assertTrue(comparisonRepository.findByRunIdOrderByAvgSimilarityDesc(run.getId()).isEmpty());
        assertTrue(submissionRepository.findById(subA.getId()).isPresent());
        assertTrue(submissionRepository.findById(subB.getId()).isPresent());
    }

    // ---------- 5. Concurrency & Executor Rejection ----------

    @Test
    void concurrentTriggersAllowOnlyOneActiveRunAtomically() throws Exception {
        PlagiarismJobRunner noopRunner = new PlagiarismJobRunner() {
            @Override
            public void executeAsync(Long runId, LongConsumer task, BiConsumer<Long, String> onFailure) {
                // Keep run in PENDING state to verify atomic concurrent-trigger guard.
            }
        };
        PlagiarismService testService = new PlagiarismService(
            examRepository, questionRepository, submissionRepository,
            runRepository, comparisonRepository, jplagEngineService,
            noopRunner, objectMapper, transactionManager
        );

        int threads = 6;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch go = new CountDownLatch(1);
        AtomicInteger succeeded = new AtomicInteger();
        AtomicInteger conflicts = new AtomicInteger();
        List<Future<?>> futures = new ArrayList<>();

        try {
            for (int i = 0; i < threads; i++) {
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    try {
                        go.await(5, TimeUnit.SECONDS);
                        testService.triggerRun(exam.getId(), null, null, ownerFaculty);
                        succeeded.incrementAndGet();
                    } catch (IllegalStateException ex) {
                        conflicts.incrementAndGet();
                    } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                    }
                }));
            }
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            go.countDown();
            for (Future<?> f : futures) f.get(10, TimeUnit.SECONDS);
        } finally {
            pool.shutdownNow();
        }

        assertEquals(1, succeeded.get(), "Exactly one simultaneous trigger should succeed");
        assertEquals(threads - 1, conflicts.get(), "All other simultaneous triggers must fail with conflict");
        assertEquals(1, runRepository.findByExamIdOrderByCreatedAtDesc(exam.getId()).size());
    }

    @Test
    void executorRejectionMarksRunFailedAndLeavesNoPendingRun() {
        PlagiarismJobRunner rejectingRunner = new PlagiarismJobRunner() {
            @Override
            public void executeAsync(Long runId, LongConsumer task, BiConsumer<Long, String> onFailure) {
                throw new RejectedExecutionException("executor saturated");
            }
        };
        PlagiarismService testService = new PlagiarismService(
            examRepository, questionRepository, submissionRepository,
            runRepository, comparisonRepository, jplagEngineService,
            rejectingRunner, objectMapper, transactionManager
        );

        var summary = testService.triggerRun(exam.getId(), null, null, ownerFaculty);
        assertEquals(RunStatus.FAILED, summary.getStatus());
        assertNotNull(summary.getErrorMessage());
        assertNotNull(summary.getCompletedAt());

        PlagiarismRun persisted = runRepository.findById(summary.getId()).orElseThrow();
        assertEquals(RunStatus.FAILED, persisted.getStatus());
        assertFalse(runRepository.existsByExamIdAndStatusIn(exam.getId(), List.of(RunStatus.PENDING, RunStatus.RUNNING)));
        assertTrue(comparisonRepository.findByRunIdOrderByAvgSimilarityDesc(persisted.getId()).isEmpty());

        // Verify controller returns 503 Service Unavailable (not 202 Accepted) when scheduling fails
        com.testnexus.controller.PlagiarismController controller =
            new com.testnexus.controller.PlagiarismController(testService);
        var resp = controller.triggerRun(exam.getId(), null, null, ownerFaculty);
        assertEquals(503, resp.getStatusCode().value());
        assertEquals(RunStatus.FAILED, resp.getBody().getStatus());
    }

    // ---------- 6. Regression Checks ----------

    @Test
    void existingAuthSkillGapExamsAndCodeSubmissionIsolationRemainIntact() throws Exception {
        // Real login with seeded demo account issues a valid JWT
        MvcResult loginRes = mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", "faculty@testnexus.com",
                    "password", "TestNexus@123"
                ))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.token").isNotEmpty())
            .andReturn();
        JsonNode loginJson = objectMapper.readTree(loginRes.getResponse().getContentAsString());
        assertNotNull(loginJson.get("token").asText());

        // Student Skill Gap endpoint intact
        mockMvc.perform(get("/api/skills/my")
                .header("Authorization", "Bearer " + studentToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.studentId").value(studentA.getId()));

        // Student active exams endpoint intact
        mockMvc.perform(get("/api/exams")
                .header("Authorization", "Bearer " + studentToken))
            .andExpect(status().isOk());

        // Student sees only own code submissions, never student B's
        MvcResult mySubs = mockMvc.perform(get("/api/code-submissions/my/exam/{examId}", exam.getId())
                .header("Authorization", "Bearer " + studentToken))
            .andExpect(status().isOk())
            .andReturn();
        JsonNode subsJson = objectMapper.readTree(mySubs.getResponse().getContentAsString());
        assertTrue(subsJson.size() >= 1);
        for (JsonNode row : subsJson) {
            assertEquals(studentA.getId().longValue(), row.get("studentId").asLong());
        }
    }

    // ---------- Helpers ----------

    private PlagiarismRun awaitTerminalRun(long runId, Duration timeout) throws InterruptedException {
        long deadline = System.nanoTime() + timeout.toNanos();
        while (System.nanoTime() < deadline) {
            PlagiarismRun run = runRepository.findById(runId).orElseThrow();
            if (run.getStatus() == RunStatus.COMPLETED || run.getStatus() == RunStatus.FAILED) {
                return run;
            }
            Thread.sleep(25);
        }
        fail("Plagiarism run " + runId + " did not reach terminal state within " + timeout);
        return null;
    }

    private User getOrCreateUser(String email, String name, Role role) {
        return userRepository.findByEmail(email).orElseGet(() -> {
            User u = User.builder()
                .name(name).email(email)
                .password(passwordEncoder.encode("Pass@1234"))
                .role(role).canEditProfile(false).build();
            u.setMustChangePassword(false);
            return userRepository.save(u);
        });
    }

    private String issueToken(User user) {
        String sessionId = jwtUtil.generateOpaqueId();
        userSessionRepository.findByUserId(user.getId()).ifPresent(userSessionRepository::delete);
        userSessionRepository.save(new UserSession(user.getId(), sessionId, "integration-test", "127.0.0.1"));
        return jwtUtil.generateToken(user, sessionId);
    }

    private AttemptCodeSubmission saveAttemptAndSubmission(Exam exam, User student, Question q,
                                                           String lang, int langId, String code,
                                                           double score, String status) {
        ExamAttempt attempt = attemptRepository.findByExamIdAndStudentId(exam.getId(), student.getId())
            .orElseGet(() -> {
                ExamAttempt a = new ExamAttempt();
                a.setExam(exam);
                a.setStudent(student);
                a.setStatus(AttemptStatus.SUBMITTED);
                a.setStartedAt(LocalDateTime.now().minusMinutes(30));
                a.setSubmittedAt(LocalDateTime.now().minusMinutes(5));
                a.setAttemptNumber(1);
                return attemptRepository.save(a);
            });
        AttemptCodeSubmission sub = new AttemptCodeSubmission();
        sub.setAttempt(attempt);
        sub.setQuestion(q);
        sub.setLanguage(lang);
        sub.setLanguageId(langId);
        sub.setSourceCode(code);
        sub.setSubmitted(true);
        sub.setSubmittedAt(LocalDateTime.now().minusMinutes(5));
        sub.setScoreObtained(score);
        sub.setStatus(status);
        return submissionRepository.save(sub);
    }
}
