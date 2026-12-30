package com.testnexus.integration;

import com.testnexus.entity.AttemptCodeSubmission;
import com.testnexus.entity.Exam;
import com.testnexus.entity.Exam.ExamStatus;
import com.testnexus.entity.ExamAttempt;
import com.testnexus.entity.ExamAttempt.AttemptStatus;
import com.testnexus.entity.ExamResult;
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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.time.LocalDateTime;
import java.util.List;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Full Spring Boot + MockMvc + Spring Security + H2 integration tests for
 * {@code /api/performance-reports/**}.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PerformanceReportControllerIntegrationTest {

    private static final String SECRET_SOURCE_CODE = "def secret_solution_xyz(): return 42";
    private static final String SECRET_COMPILE_ERR = "SECRET_COMPILER_TRACE";
    private static final String SECRET_RUNTIME_ERR = "SECRET_RUNTIME_TRACE";
    private static final String SECRET_HIDDEN_IN = "SECRET_HIDDEN_INPUT_99";
    private static final String SECRET_HIDDEN_EXP = "SECRET_HIDDEN_EXPECTED_99";
    private static final String SECRET_HIDDEN_ACT = "SECRET_HIDDEN_ACTUAL_99";

    @Autowired private MockMvc mockMvc;
    @Autowired private JwtUtil jwtUtil;
    @Autowired private PasswordEncoder passwordEncoder;

    @Autowired private UserRepository userRepository;
    @Autowired private UserSessionRepository userSessionRepository;
    @Autowired private ExamRepository examRepository;
    @Autowired private QuestionRepository questionRepository;
    @Autowired private ExamAttemptRepository attemptRepository;
    @Autowired private AttemptCodeSubmissionRepository submissionRepository;
    @Autowired private ExamResultRepository resultRepository;
    @Autowired private PlagiarismRunRepository plagiarismRunRepository;
    @Autowired private PlagiarismComparisonRepository plagiarismComparisonRepository;

    private User facultyA;
    private User facultyB;
    private User superAdmin;
    private User studentA;
    private User studentB;

    private String facultyAToken;
    private String facultyBToken;
    private String superAdminToken;
    private String studentAToken;

    private Exam examFacAReleased;
    private Exam examFacAHidden;
    private Exam examFacB;
    private Question codingQ;

    @BeforeEach
    void setUp() {
        plagiarismComparisonRepository.deleteAll();
        plagiarismRunRepository.deleteAll();
        resultRepository.deleteAll();
        submissionRepository.deleteAll();
        attemptRepository.deleteAll();
        examRepository.deleteAll();
        questionRepository.deleteAll();
        userSessionRepository.deleteAll();

        facultyA = getOrCreateUser("pr.facA@assessiq.test", "Faculty A", Role.ROLE_FACULTY);
        facultyB = getOrCreateUser("pr.facB@assessiq.test", "Faculty B", Role.ROLE_FACULTY);
        superAdmin = getOrCreateUser("pr.admin@assessiq.test", "Super Admin", Role.ROLE_SUPERADMIN);
        studentA = getOrCreateUser("pr.stuA@assessiq.test", "Student A", Role.ROLE_STUDENT);
        studentB = getOrCreateUser("pr.stuB@assessiq.test", "Student B", Role.ROLE_STUDENT);

        facultyAToken = issueToken(facultyA);
        facultyBToken = issueToken(facultyB);
        superAdminToken = issueToken(superAdmin);
        studentAToken = issueToken(studentA);

        codingQ = questionRepository.save(Question.builder()
            .type(QuestionType.CODING).topic("Arrays").difficulty(Difficulty.Easy)
            .title("Sum Pair").problemStatement("Find sum").marks(10).createdBy(facultyA).build());

        examFacAReleased = examRepository.save(Exam.builder()
            .title("FacA Released Exam").mode("coding").duration(60).status(ExamStatus.PUBLISHED)
            .codingQuestionIds("[" + codingQ.getId() + "]").showResult(true).createdBy(facultyA).build());

        examFacAHidden = examRepository.save(Exam.builder()
            .title("FacA Hidden Exam").mode("coding").duration(60).status(ExamStatus.PUBLISHED)
            .codingQuestionIds("[" + codingQ.getId() + "]").showResult(false).createdBy(facultyA).build());

        examFacB = examRepository.save(Exam.builder()
            .title("FacB Exam").mode("coding").duration(60).status(ExamStatus.PUBLISHED)
            .codingQuestionIds("[" + codingQ.getId() + "]").showResult(true).createdBy(facultyB).build());

        String testJson = "{\"passed\":1,\"total\":2,\"results\":[{\"hidden\":true,"
            + "\"input\":\"" + SECRET_HIDDEN_IN + "\","
            + "\"expectedOutput\":\"" + SECRET_HIDDEN_EXP + "\","
            + "\"actualOutput\":\"" + SECRET_HIDDEN_ACT + "\"}]}";

        saveResultAndSubmission(examFacAReleased, studentA, 5, 10, 50.0, false, true, "D",
            "python", "PARTIAL", 5.0, testJson, LocalDateTime.of(2026, 12, 1, 10, 0));
        // Unreleased exam result for studentA (must be excluded from /my)
        saveResultAndSubmission(examFacAHidden, studentA, 10, 10, 100.0, true, false, "A",
            "java", "ACCEPTED", 10.0, "{\"passed\":2,\"total\":2}", LocalDateTime.of(2026, 12, 2, 10, 0));
        // studentB only participated in Faculty B's exam (must be denied to Faculty A)
        saveResultAndSubmission(examFacB, studentB, 8, 10, 80.0, true, true, "A",
            "python", "ACCEPTED", 8.0, "{\"passed\":2,\"total\":2}", LocalDateTime.of(2026, 12, 3, 10, 0));
    }

    @Test
    void unauthenticatedRequestsReturn401OnAllEndpoints() throws Exception {
        mockMvc.perform(get("/api/performance-reports/my")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/performance-reports/student/{id}", studentA.getId())).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/performance-reports/exam/{id}", examFacAReleased.getId())).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/performance-reports/exam/{id}/students", examFacAReleased.getId())).andExpect(status().isUnauthorized());
    }

    @Test
    void studentCanAccessOnlyOwnReleasedReportAndIsDeniedStaffEndpoints() throws Exception {
        MvcResult res = mockMvc.perform(get("/api/performance-reports/my")
                .header("Authorization", "Bearer " + studentAToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.studentId").value(studentA.getId()))
            .andExpect(jsonPath("$.scope").value("ALL_RELEASED"))
            .andExpect(jsonPath("$.summary.examsAnalyzed").value(1))
            .andExpect(jsonPath("$.dataQuality.hiddenResultsExcluded").value(1))
            .andExpect(jsonPath("$.codingPerformance.totalSubmissions").value(1))
            .andExpect(jsonPath("$.codingPerformance.testCasePassRatePct").value(50.0))
            .andExpect(jsonPath("$.recommendations[*].source", everyItem(equalTo("RULE_BASED"))))
            .andReturn();

        assertNoSensitiveData(res.getResponse().getContentAsString());

        // Student denied on all staff endpoints (including own studentId via staff route)
        mockMvc.perform(get("/api/performance-reports/student/{id}", studentA.getId())
                .header("Authorization", "Bearer " + studentAToken)).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/performance-reports/student/{id}", studentB.getId())
                .header("Authorization", "Bearer " + studentAToken)).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/performance-reports/exam/{id}", examFacAReleased.getId())
                .header("Authorization", "Bearer " + studentAToken)).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/performance-reports/exam/{id}/students", examFacAReleased.getId())
                .header("Authorization", "Bearer " + studentAToken)).andExpect(status().isForbidden());
    }

    @Test
    void facultyScopedStrictlyToOwnedExamsAndDeniedOtherFacultyAndMy() throws Exception {
        // Faculty denied on /my
        mockMvc.perform(get("/api/performance-reports/my")
                .header("Authorization", "Bearer " + facultyAToken)).andExpect(status().isForbidden());

        // Faculty A accesses own exam report & student summaries
        MvcResult examRes = mockMvc.perform(get("/api/performance-reports/exam/{id}", examFacAReleased.getId())
                .header("Authorization", "Bearer " + facultyAToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.examId").value(examFacAReleased.getId()))
            .andExpect(jsonPath("$.studentsAnalyzed").value(1))
            .andExpect(jsonPath("$.codingPerformance.totalSubmissions").value(1))
            .andReturn();
        assertNoSensitiveData(examRes.getResponse().getContentAsString());

        MvcResult summariesRes = mockMvc.perform(get("/api/performance-reports/exam/{id}/students", examFacAReleased.getId())
                .header("Authorization", "Bearer " + facultyAToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].studentId").value(studentA.getId()))
            .andReturn();
        assertNoSensitiveData(summariesRes.getResponse().getContentAsString());

        // Faculty A accesses studentA report scoped to Faculty A exams (includes FacA released + hidden, NOT FacB)
        MvcResult stuRes = mockMvc.perform(get("/api/performance-reports/student/{id}", studentA.getId())
                .header("Authorization", "Bearer " + facultyAToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.scope").value("FACULTY_EXAMS"))
            .andExpect(jsonPath("$.summary.examsAnalyzed").value(2))
            .andReturn();
        assertNoSensitiveData(stuRes.getResponse().getContentAsString());

        // Faculty A denied on Faculty B's exam, summaries, and studentB (only in Faculty B's exam)
        mockMvc.perform(get("/api/performance-reports/exam/{id}", examFacB.getId())
                .header("Authorization", "Bearer " + facultyAToken)).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/performance-reports/exam/{id}/students", examFacB.getId())
                .header("Authorization", "Bearer " + facultyAToken)).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/performance-reports/student/{id}", studentB.getId())
                .header("Authorization", "Bearer " + facultyAToken)).andExpect(status().isForbidden());

        // Faculty B denied on Faculty A's exam and summaries
        mockMvc.perform(get("/api/performance-reports/exam/{id}", examFacAReleased.getId())
                .header("Authorization", "Bearer " + facultyBToken)).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/performance-reports/exam/{id}/students", examFacAReleased.getId())
                .header("Authorization", "Bearer " + facultyBToken)).andExpect(status().isForbidden());
    }

    @Test
    void superAdminCanAccessAllStaffEndpointsAcrossOwnershipAndGets404OnMissingResources() throws Exception {
        // SUPERADMIN denied on student-only /my
        mockMvc.perform(get("/api/performance-reports/my")
                .header("Authorization", "Bearer " + superAdminToken)).andExpect(status().isForbidden());

        mockMvc.perform(get("/api/performance-reports/student/{id}", studentA.getId())
                .header("Authorization", "Bearer " + superAdminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.scope").value("ALL_EXAMS"))
            .andExpect(jsonPath("$.summary.examsAnalyzed").value(2));

        mockMvc.perform(get("/api/performance-reports/student/{id}", studentB.getId())
                .header("Authorization", "Bearer " + superAdminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.scope").value("ALL_EXAMS"))
            .andExpect(jsonPath("$.summary.examsAnalyzed").value(1));

        mockMvc.perform(get("/api/performance-reports/exam/{id}", examFacB.getId())
                .header("Authorization", "Bearer " + superAdminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.examId").value(examFacB.getId()));

        mockMvc.perform(get("/api/performance-reports/exam/{id}/students", examFacB.getId())
                .header("Authorization", "Bearer " + superAdminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)));

        // Missing resources return 404
        mockMvc.perform(get("/api/performance-reports/student/{id}", 999999L)
                .header("Authorization", "Bearer " + superAdminToken)).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/performance-reports/exam/{id}", 999999L)
                .header("Authorization", "Bearer " + superAdminToken)).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/performance-reports/exam/{id}/students", 999999L)
                .header("Authorization", "Bearer " + superAdminToken)).andExpect(status().isNotFound());
    }

    // ---------- Helpers ----------

    private void assertNoSensitiveData(String json) {
        String lower = json.toLowerCase();
        assertFalse(json.contains(SECRET_SOURCE_CODE), "Raw source code must never be exposed");
        assertFalse(json.contains(SECRET_COMPILE_ERR), "Compiler output must never be exposed");
        assertFalse(json.contains(SECRET_RUNTIME_ERR), "Runtime output must never be exposed");
        assertFalse(json.contains(SECRET_HIDDEN_IN), "Hidden test input must never be exposed");
        assertFalse(json.contains(SECRET_HIDDEN_EXP), "Hidden test expected output must never be exposed");
        assertFalse(json.contains(SECRET_HIDDEN_ACT), "Hidden test actual output must never be exposed");
        assertFalse(lower.contains("plagiarism"), "Plagiarism data must never appear in performance reports");
        assertFalse(lower.contains("jplag"), "JPlag data must never appear in performance reports");
        assertFalse(lower.contains("password"), "Password fields must never appear");
        assertFalse(lower.contains("jwt"), "JWT fields must never appear");
        assertFalse(lower.contains("refreshtoken"), "Token fields must never appear");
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
        userSessionRepository.save(new UserSession(user.getId(), sessionId, "perf-int-test", "127.0.0.1"));
        return jwtUtil.generateToken(user, sessionId);
    }

    private void saveResultAndSubmission(Exam exam, User student, int score, int max, double pct,
                                         boolean passed, boolean showResult, String grade,
                                         String lang, String status, double subScore,
                                         String testJson, LocalDateTime submittedAt) {
        ExamAttempt attempt = new ExamAttempt();
        attempt.setExam(exam);
        attempt.setStudent(student);
        attempt.setStatus(AttemptStatus.SUBMITTED);
        attempt.setStartedAt(submittedAt.minusMinutes(20));
        attempt.setSubmittedAt(submittedAt);
        attempt.setAttemptNumber(1);
        attempt = attemptRepository.save(attempt);

        AttemptCodeSubmission sub = new AttemptCodeSubmission();
        sub.setAttempt(attempt);
        sub.setQuestion(codingQ);
        sub.setLanguage(lang);
        sub.setLanguageId("python".equals(lang) ? 71 : 62);
        sub.setSourceCode(SECRET_SOURCE_CODE);
        sub.setCompileOutput(SECRET_COMPILE_ERR);
        sub.setRuntimeOutput(SECRET_RUNTIME_ERR);
        sub.setStatus(status);
        sub.setScoreObtained(subScore);
        sub.setTestResultsJson(testJson);
        sub.setSubmitted(true);
        sub.setSubmittedAt(submittedAt);
        submissionRepository.save(sub);

        resultRepository.save(ExamResult.builder()
            .exam(exam).student(student).examTitle(exam.getTitle()).mode(exam.getMode())
            .codingScore(score).totalScore(score).maxScore(max).percentage(pct)
            .passed(passed).showResult(showResult).grade(grade)
            .build());
    }
}
