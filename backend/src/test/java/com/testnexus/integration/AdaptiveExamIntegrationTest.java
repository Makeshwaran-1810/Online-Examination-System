package com.testnexus.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.testnexus.dto.AdaptiveDto.AnswerRequest;
import com.testnexus.dto.AdaptiveDto.StaffSessionDetailResponse;
import com.testnexus.entity.AdaptiveResponse;
import com.testnexus.entity.AdaptiveSession;
import com.testnexus.entity.AdaptiveSession.ModelType;
import com.testnexus.entity.AdaptiveSession.SessionStatus;
import com.testnexus.entity.Exam;
import com.testnexus.entity.Exam.ExamStatus;
import com.testnexus.entity.ExamResult;
import com.testnexus.entity.Question;
import com.testnexus.entity.Question.Difficulty;
import com.testnexus.entity.Question.QuestionType;
import com.testnexus.entity.QuestionOption;
import com.testnexus.entity.User;
import com.testnexus.entity.User.Role;
import com.testnexus.entity.UserSession;
import com.testnexus.repository.ActivityLogRepository;
import com.testnexus.repository.AdaptiveModelSnapshotRepository;
import com.testnexus.repository.AdaptiveResponseRepository;
import com.testnexus.repository.AdaptiveSessionRepository;
import com.testnexus.repository.AuditLogRepository;
import com.testnexus.repository.ExamAttemptRepository;
import com.testnexus.repository.ExamRepository;
import com.testnexus.repository.ExamResultRepository;
import com.testnexus.repository.QuestionOptionRepository;
import com.testnexus.repository.QuestionRepository;
import com.testnexus.repository.UserRepository;
import com.testnexus.repository.UserSessionRepository;
import com.testnexus.security.JwtUtil;
import com.testnexus.service.AdaptiveExamService;
import com.testnexus.service.GradingService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Full Spring Boot + MockMvc + Spring Security + H2 integration tests for
 * Phase 4 Task 4 adaptive exam lifecycle, security, privacy, concurrency,
 * official ExamResult persistence, and standard exam regression safety.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AdaptiveExamIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JwtUtil jwtUtil;
    @Autowired private PasswordEncoder passwordEncoder;

    @Autowired private UserRepository userRepository;
    @Autowired private UserSessionRepository userSessionRepository;
    @Autowired private QuestionRepository questionRepository;
    @Autowired private QuestionOptionRepository optionRepository;
    @Autowired private ExamRepository examRepository;
    @Autowired private ExamAttemptRepository attemptRepository;
    @Autowired private ExamResultRepository resultRepository;
    @Autowired private ActivityLogRepository activityLogRepository;
    @Autowired private AuditLogRepository auditLogRepository;
    @Autowired private AdaptiveSessionRepository sessionRepository;
    @Autowired private AdaptiveResponseRepository responseRepository;
    @Autowired private AdaptiveModelSnapshotRepository snapshotRepository;
    @Autowired private AdaptiveExamService adaptiveExamService;
    @Autowired private GradingService gradingService;

    private User facultyA;
    private User facultyB;
    private User superAdmin;
    private User studentA;
    private User studentB;

    private String facultyAToken;
    private String facultyBToken;
    private String superAdminToken;
    private String studentAToken;
    private String studentBToken;

    private Question qEasyPy;
    private Question qMedPy;
    private Question qMedSql;
    private Question qHardSql;
    private Question qCoding;
    private Question qMixedMarks;

    private Exam adaptiveExam;
    private Exam standardExam;

    @BeforeEach
    void setUp() {
        cleanUp();
        String pw = passwordEncoder.encode("TestPass@123");

        facultyA = saveUser("Faculty A", "ad.faca@example.com", pw, Role.ROLE_FACULTY);
        facultyB = saveUser("Faculty B", "ad.facb@example.com", pw, Role.ROLE_FACULTY);
        superAdmin = saveUser("Super Admin", "ad.admin@example.com", pw, Role.ROLE_SUPERADMIN);
        studentA = saveUser("Student A", "ad.stua@example.com", pw, Role.ROLE_STUDENT);
        studentB = saveUser("Student B", "ad.stub@example.com", pw, Role.ROLE_STUDENT);

        facultyAToken = issueToken(facultyA);
        facultyBToken = issueToken(facultyB);
        superAdminToken = issueToken(superAdmin);
        studentAToken = issueToken(studentA);
        studentBToken = issueToken(studentB);

        // 4 equal-marks (2 marks each) MCQs across 2 topics and 3 difficulties
        qEasyPy = saveMcq("Python", Difficulty.Easy, 2, "Easy Python Q", 1, facultyA);
        qMedPy = saveMcq("Python", Difficulty.Medium, 2, "Medium Python Q", 2, facultyA);
        qMedSql = saveMcq("SQL", Difficulty.Medium, 2, "Medium SQL Q", 0, facultyA);
        qHardSql = saveMcq("SQL", Difficulty.Hard, 2, "Hard SQL Q", 3, facultyA);
        qCoding = questionRepository.save(Question.builder()
                .type(QuestionType.CODING).topic("Python").difficulty(Difficulty.Medium)
                .marks(2).title("Coding Q").problemStatement("Not MCQ").createdBy(facultyA).build());
        qMixedMarks = saveMcq("HTML", Difficulty.Easy, 5, "Unequal Marks Q", 1, facultyA);

        LocalDateTime now = LocalDateTime.now();
        adaptiveExam = examRepository.save(Exam.builder()
                .title("Adaptive MCQ Exam").mode("mcq").duration(30)
                .startTime(now.minusMinutes(10)).endTime(now.plusMinutes(50))
                .status(ExamStatus.PUBLISHED)
                .showResult(true)
                .randomizeOpts(false)
                .adaptiveEnabled(true)
                .adaptiveTargetCount(3)
                .adaptiveConfigJson("{\"maxDifficultyStep\":1,\"targetSuccessProbMin\":0.55,\"targetSuccessProbMax\":0.70,\"enforceTopicBalance\":true}")
                .mcqQuestionIds("[" + qEasyPy.getId() + "," + qMedPy.getId() + "," + qMedSql.getId() + "," + qHardSql.getId() + "," + qCoding.getId() + "]")
                .createdBy(facultyA)
                .build());

        standardExam = examRepository.save(Exam.builder()
                .title("Standard MCQ Exam").mode("mcq").duration(30)
                .startTime(now.minusMinutes(10)).endTime(now.plusMinutes(50))
                .status(ExamStatus.PUBLISHED)
                .showResult(true)
                .adaptiveEnabled(false)
                .mcqQuestionIds("[" + qEasyPy.getId() + "," + qMedPy.getId() + "]")
                .createdBy(facultyA)
                .build());
    }

    @AfterEach
    void tearDown() {
        cleanUp();
    }

    private void cleanUp() {
        // Clean up only records created by this test (never delete DataSeeder accounts in shared H2 DB)
        List<String> testEmails = List.of(
                "ad.faca@example.com", "ad.facb@example.com",
                "ad.admin@example.com", "ad.stua@example.com", "ad.stub@example.com");
        List<User> testUsers = testEmails.stream()
                .flatMap(e -> userRepository.findByEmail(e).stream())
                .toList();
        Set<Long> testUserIds = new HashSet<>();
        testUsers.forEach(u -> testUserIds.add(u.getId()));

        List<Exam> testExams = examRepository.findAll().stream()
                .filter(e -> e.getCreatedBy() != null && testUserIds.contains(e.getCreatedBy().getId()))
                .toList();
        Set<Long> testExamIds = new HashSet<>();
        testExams.forEach(e -> testExamIds.add(e.getId()));

        List<AdaptiveSession> testSessions = sessionRepository.findAll().stream()
                .filter(s -> s.getExam() != null && testExamIds.contains(s.getExam().getId()))
                .toList();
        Set<Long> testSessionIds = new HashSet<>();
        testSessions.forEach(s -> testSessionIds.add(s.getId()));

        responseRepository.findAll().stream()
                .filter(r -> r.getSession() != null && testSessionIds.contains(r.getSession().getId()))
                .forEach(responseRepository::delete);
        sessionRepository.deleteAll(testSessions);
        snapshotRepository.deleteAll();
        resultRepository.findAll().stream()
                .filter(r -> r.getExam() != null && testExamIds.contains(r.getExam().getId()))
                .forEach(resultRepository::delete);
        activityLogRepository.findAll().stream()
                .filter(l -> l.getExam() != null && testExamIds.contains(l.getExam().getId()))
                .forEach(activityLogRepository::delete);
        attemptRepository.findAll().stream()
                .filter(a -> a.getExam() != null && testExamIds.contains(a.getExam().getId()))
                .forEach(attemptRepository::delete);
        auditLogRepository.findAll().stream()
                .filter(l -> l.getPerformedBy() != null && testUserIds.contains(l.getPerformedBy()))
                .forEach(auditLogRepository::delete);
        examRepository.deleteAll(testExams);
        questionRepository.findAll().stream()
                .filter(q -> q.getCreatedBy() != null && testUserIds.contains(q.getCreatedBy().getId()))
                .forEach(questionRepository::delete);
        testUserIds.forEach(uid -> userSessionRepository.findByUserId(uid).ifPresent(userSessionRepository::delete));
        userRepository.deleteAll(testUsers);
    }

    private User saveUser(String name, String email, String pw, Role role) {
        return userRepository.save(User.builder()
                .name(name).email(email).password(pw).role(role).build());
    }

    private String issueToken(User user) {
        String sessionId = jwtUtil.generateOpaqueId();
        userSessionRepository.findByUserId(user.getId()).ifPresent(userSessionRepository::delete);
        userSessionRepository.save(new UserSession(user.getId(), sessionId, "adaptive-int-test", "127.0.0.1"));
        return "Bearer " + jwtUtil.generateToken(user, sessionId);
    }

    private Question saveMcq(String topic, Difficulty diff, int marks, String text, int correctIdx, User author) {
        Question q = questionRepository.save(Question.builder()
                .type(QuestionType.MCQ).topic(topic).difficulty(diff)
                .marks(marks).questionText(text).createdBy(author).build());
        for (int i = 0; i < 4; i++) {
            QuestionOption opt = new QuestionOption();
            opt.setQuestion(q);
            opt.setOptionText("Option " + i + " for " + text);
            opt.setDisplayOrder(i);
            opt.setCorrect(i == correctIdx);
            optionRepository.save(opt);
        }
        return q;
    }

    private int correctIndexOf(Long qId) {
        List<QuestionOption> opts = optionRepository.findByQuestionIdOrderById(qId);
        for (int i = 0; i < opts.size(); i++) {
            if (opts.get(i).isCorrect()) return i;
        }
        throw new IllegalStateException("No correct option for qId=" + qId);
    }

    private void assertNoStudentLeakage(String json) {
        String lower = json.toLowerCase();
        for (String forbidden : List.of("correctindex", "itemb", "itemdifficulty", "selectionreason",
                "predictedp", "theta", "modeltype", "weightsjson", "\"difficulty\"")) {
            assertFalse(lower.contains(forbidden), "Student JSON leaked internal field '" + forbidden + "': " + json);
        }
    }

    @Test
    void fullAdaptiveLifecycleSelectionGradingAndOfficialResult() throws Exception {
        // 1. Start adaptive session (201 Created)
        MvcResult startRes = mockMvc.perform(post("/api/adaptive/exam/{id}/start", adaptiveExam.getId())
                        .header("Authorization", studentAToken))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.session.status").value("IN_PROGRESS"))
                .andExpect(jsonPath("$.session.questionsServed").value(1))
                .andExpect(jsonPath("$.session.targetCount").value(3))
                .andExpect(jsonPath("$.currentQuestion.type").value("MCQ"))
                .andReturn();

        String startJson = startRes.getResponse().getContentAsString();
        assertNoStudentLeakage(startJson);
        JsonNode root = objectMapper.readTree(startJson);
        long sessionId = root.at("/session/sessionId").asLong();
        Set<Long> served = new HashSet<>();
        long q1Id = root.at("/currentQuestion/id").asLong();
        assertNotEquals(qCoding.getId(), q1Id, "Coding question must never be selected in MCQ adaptive mode");
        served.add(q1Id);

        // 2. Repeated start while IN_PROGRESS resumes safely (200 OK, same question)
        mockMvc.perform(post("/api/adaptive/exam/{id}/start", adaptiveExam.getId())
                        .header("Authorization", studentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.session.sessionId").value(sessionId))
                .andExpect(jsonPath("$.currentQuestion.id").value(q1Id));

        // 3. Submitting wrong/future question ID is rejected
        long otherId = q1Id == qEasyPy.getId() ? qHardSql.getId() : qEasyPy.getId();
        mockMvc.perform(post("/api/adaptive/session/{id}/answer", sessionId)
                        .header("Authorization", studentAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new AnswerRequest(otherId, 0))))
                .andExpect(status().isConflict());

        // 4. Answer Q1 CORRECTLY -> theta rises, Q2 served (no repeat)
        int q1Correct = correctIndexOf(q1Id);
        MvcResult a1 = mockMvc.perform(post("/api/adaptive/session/{id}/answer", sessionId)
                        .header("Authorization", studentAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new AnswerRequest(q1Id, q1Correct))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.session.questionsServed").value(2))
                .andReturn();
        assertNoStudentLeakage(a1.getResponse().getContentAsString());
        JsonNode a1Node = objectMapper.readTree(a1.getResponse().getContentAsString());
        long q2Id = a1Node.at("/currentQuestion/id").asLong();
        assertFalse(served.contains(q2Id), "Question must not repeat");
        served.add(q2Id);

        // 5. Idempotent exact retry for Q1 returns current state without advancing
        mockMvc.perform(post("/api/adaptive/session/{id}/answer", sessionId)
                        .header("Authorization", studentAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new AnswerRequest(q1Id, q1Correct))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.session.questionsServed").value(2))
                .andExpect(jsonPath("$.currentQuestion.id").value(q2Id));

        // 6. Conflicting duplicate answer for Q1 rejected (409)
        int q1Wrong = (q1Correct + 1) % 4;
        mockMvc.perform(post("/api/adaptive/session/{id}/answer", sessionId)
                        .header("Authorization", studentAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new AnswerRequest(q1Id, q1Wrong))))
                .andExpect(status().isConflict());

        // 7. Answer Q2 INCORRECTLY -> theta falls, Q3 served
        int q2Wrong = (correctIndexOf(q2Id) + 1) % 4;
        MvcResult a2 = mockMvc.perform(post("/api/adaptive/session/{id}/answer", sessionId)
                        .header("Authorization", studentAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new AnswerRequest(q2Id, q2Wrong))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.session.questionsServed").value(3))
                .andReturn();
        long q3Id = objectMapper.readTree(a2.getResponse().getContentAsString()).at("/currentQuestion/id").asLong();
        assertFalse(served.contains(q3Id));

        // 8. Answer Q3 CORRECTLY -> targetCount (3) reached -> COMPLETED + official ExamResult
        MvcResult a3 = mockMvc.perform(post("/api/adaptive/session/{id}/answer", sessionId)
                        .header("Authorization", studentAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new AnswerRequest(q3Id, correctIndexOf(q3Id)))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.session.status").value("COMPLETED"))
                .andExpect(jsonPath("$.completionReason").value("TARGET_REACHED"))
                .andExpect(jsonPath("$.officialTotalScore").value(4))
                .andExpect(jsonPath("$.officialMaxScore").value(6))
                .andExpect(jsonPath("$.officialPassed").value(true))
                .andExpect(jsonPath("$.currentQuestion").doesNotExist())
                .andReturn();
        assertNoStudentLeakage(a3.getResponse().getContentAsString());

        // Official ExamResult persisted with authoritative marks and zero theta leakage
        ExamResult savedResult = resultRepository.findByExamIdAndStudentId(adaptiveExam.getId(), studentA.getId()).orElseThrow();
        assertEquals(4, savedResult.getMcqScore());
        assertEquals(6, savedResult.getMaxScore());
        assertEquals(66.7, savedResult.getPercentage(), 0.05);
        assertEquals("C", savedResult.getGrade());
        assertFalse(savedResult.getAnswerSnapshot().toLowerCase().contains("theta"));

        // Verify completed session retrieval preserves original TARGET_REACHED completionReason
        mockMvc.perform(get("/api/adaptive/session/{id}", sessionId)
                        .header("Authorization", studentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.session.status").value("COMPLETED"))
                .andExpect(jsonPath("$.completionReason").value("TARGET_REACHED"));

        // Verify staff trace records theta directionality: correct increased, incorrect decreased
        MvcResult traceRes = mockMvc.perform(get("/api/adaptive/session/{id}/trace", sessionId)
                        .header("Authorization", facultyAToken))
                .andExpect(status().isOk())
                .andReturn();
        StaffSessionDetailResponse trace = objectMapper.readValue(traceRes.getResponse().getContentAsString(), StaffSessionDetailResponse.class);
        assertEquals(3, trace.getResponses().size());
        assertTrue(trace.getResponses().get(0).getThetaAfter() > trace.getResponses().get(0).getThetaBefore());
        assertTrue(trace.getResponses().get(1).getThetaAfter() < trace.getResponses().get(1).getThetaBefore());
        assertEquals(ModelType.IRT_ONLINE, trace.getSession().getModelType());
    }

    @Test
    void enforcesStrictStepRuleAndCompletesGracefullyOnExhaustion() throws Exception {
        LocalDateTime now = LocalDateTime.now();
        Exam sparseExam = examRepository.save(Exam.builder()
                .title("Sparse Step Exam").mode("mcq").duration(30)
                .startTime(now.minusMinutes(5)).endTime(now.plusMinutes(30))
                .status(ExamStatus.PUBLISHED).showResult(true)
                .adaptiveEnabled(true).adaptiveTargetCount(2)
                .mcqQuestionIds("[" + qEasyPy.getId() + "," + qHardSql.getId() + "]")
                .createdBy(facultyA).build());

        MvcResult start = mockMvc.perform(post("/api/adaptive/exam/{id}/start", sparseExam.getId())
                        .header("Authorization", studentAToken))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode sNode = objectMapper.readTree(start.getResponse().getContentAsString());
        long sessionId = sNode.at("/session/sessionId").asLong();
        long firstQ = sNode.at("/currentQuestion/id").asLong();

        // Answering Easy leaves only Hard (distance=2 > maxStep=1) -> must complete gracefully, NOT jump.
        // Fair POOL_EXHAUSTED policy: maxScore = answeredCount (1) * equalMark (2) = 2 (100%, A+, passed=true).
        MvcResult exhaustRes = mockMvc.perform(post("/api/adaptive/session/{id}/answer", sessionId)
                        .header("Authorization", studentAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new AnswerRequest(firstQ, correctIndexOf(firstQ)))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.session.status").value("COMPLETED"))
                .andExpect(jsonPath("$.completionReason").value("POOL_EXHAUSTED"))
                .andExpect(jsonPath("$.officialTotalScore").value(2))
                .andExpect(jsonPath("$.officialMaxScore").value(2))
                .andExpect(jsonPath("$.officialPercentage").value(100.0))
                .andExpect(jsonPath("$.officialPassed").value(true))
                .andExpect(jsonPath("$.officialGrade").value("A+"))
                .andReturn();
        assertNoStudentLeakage(exhaustRes.getResponse().getContentAsString());

        ExamResult exhaustResult = resultRepository.findByExamIdAndStudentId(sparseExam.getId(), studentA.getId()).orElseThrow();
        JsonNode snap = objectMapper.readTree(exhaustResult.getAnswerSnapshot());
        assertTrue(snap.path("poolExhausted").asBoolean(false));
        assertEquals("POOL_EXHAUSTED", snap.path("completionReason").asText());
        assertFalse(exhaustResult.getAnswerSnapshot().toLowerCase().contains("theta"));

        // Re-fetching completed session preserves original POOL_EXHAUSTED reason
        mockMvc.perform(get("/api/adaptive/session/{id}", sessionId)
                        .header("Authorization", studentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.completionReason").value("POOL_EXHAUSTED"))
                .andExpect(jsonPath("$.officialMaxScore").value(2));
    }

    @Test
    void rejectsInvalidAdaptiveExamConfigurations() throws Exception {
        LocalDateTime now = LocalDateTime.now();

        // Mixed marks pool
        Exam mixed = examRepository.save(Exam.builder()
                .title("Mixed Marks Adaptive").mode("mcq").duration(30)
                .startTime(now.minusMinutes(5)).endTime(now.plusMinutes(30))
                .status(ExamStatus.PUBLISHED).adaptiveEnabled(true).adaptiveTargetCount(2)
                .mcqQuestionIds("[" + qEasyPy.getId() + "," + qMixedMarks.getId() + "]")
                .createdBy(facultyA).build());
        mockMvc.perform(post("/api/adaptive/exam/{id}/start", mixed.getId())
                        .header("Authorization", studentAToken))
                .andExpect(status().isConflict());

        // Target count exceeds pool size
        Exam tooMany = examRepository.save(Exam.builder()
                .title("Too Many Target Adaptive").mode("mcq").duration(30)
                .startTime(now.minusMinutes(5)).endTime(now.plusMinutes(30))
                .status(ExamStatus.PUBLISHED).adaptiveEnabled(true).adaptiveTargetCount(10)
                .mcqQuestionIds("[" + qEasyPy.getId() + "]")
                .createdBy(facultyA).build());
        mockMvc.perform(post("/api/adaptive/exam/{id}/start", tooMany.getId())
                        .header("Authorization", studentAToken))
                .andExpect(status().isConflict());

        // Standard exam rejected by adaptive endpoint
        mockMvc.perform(post("/api/adaptive/exam/{id}/start", standardExam.getId())
                        .header("Authorization", studentAToken))
                .andExpect(status().isConflict());
    }

    @Test
    void enforcesRoleOwnershipAndPreventsIdorAndPoolLeakage() throws Exception {
        // Unauthenticated -> 401
        mockMvc.perform(post("/api/adaptive/exam/{id}/start", adaptiveExam.getId())).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/adaptive/model/status")).andExpect(status().isUnauthorized());

        // Student gets NO question pool on standard /api/exams/{id} for adaptive exams
        mockMvc.perform(get("/api/exams/{id}", adaptiveExam.getId())
                        .header("Authorization", studentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.adaptiveEnabled").value(true))
                .andExpect(jsonPath("$.mcqQ").isEmpty())
                .andExpect(jsonPath("$.adaptiveConfigJson").doesNotExist());

        // Adaptive exam cannot bypass via legacy /api/exams/{id}/start
        mockMvc.perform(post("/api/exams/{id}/start", adaptiveExam.getId())
                        .header("Authorization", studentAToken))
                .andExpect(status().isConflict());

        // Student A starts
        MvcResult start = mockMvc.perform(post("/api/adaptive/exam/{id}/start", adaptiveExam.getId())
                        .header("Authorization", studentAToken))
                .andExpect(status().isCreated()).andReturn();
        JsonNode root = objectMapper.readTree(start.getResponse().getContentAsString());
        long sessionId = root.at("/session/sessionId").asLong();
        long qId = root.at("/currentQuestion/id").asLong();

        // Student B cross-session IDOR denied (403)
        mockMvc.perform(get("/api/adaptive/session/{id}", sessionId)
                        .header("Authorization", studentBToken)).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/adaptive/session/{id}/current", sessionId)
                        .header("Authorization", studentBToken)).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/adaptive/session/{id}/answer", sessionId)
                        .header("Authorization", studentBToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new AnswerRequest(qId, 0))))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/adaptive/session/{id}/finish", sessionId)
                        .header("Authorization", studentBToken)).andExpect(status().isForbidden());

        // Student denied staff endpoints (403)
        mockMvc.perform(get("/api/adaptive/exam/{id}/sessions", adaptiveExam.getId())
                        .header("Authorization", studentAToken)).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/adaptive/session/{id}/trace", sessionId)
                        .header("Authorization", studentAToken)).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/adaptive/model/status")
                        .header("Authorization", studentAToken)).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/adaptive/model/train")
                        .header("Authorization", studentAToken)).andExpect(status().isForbidden());

        // Faculty A owns exam -> allowed; Faculty B -> 403; Faculty denied /model/train -> 403
        mockMvc.perform(get("/api/adaptive/exam/{id}/sessions", adaptiveExam.getId())
                        .header("Authorization", facultyAToken)).andExpect(status().isOk());
        mockMvc.perform(get("/api/adaptive/session/{id}/trace", sessionId)
                        .header("Authorization", facultyAToken)).andExpect(status().isOk());
        mockMvc.perform(get("/api/adaptive/exam/{id}/sessions", adaptiveExam.getId())
                        .header("Authorization", facultyBToken)).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/adaptive/session/{id}/trace", sessionId)
                        .header("Authorization", facultyBToken)).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/adaptive/model/train")
                        .header("Authorization", facultyAToken)).andExpect(status().isForbidden());

        // SUPERADMIN allowed across ownership boundaries & reports NOT_READY honestly
        mockMvc.perform(get("/api/adaptive/exam/{id}/sessions", adaptiveExam.getId())
                        .header("Authorization", superAdminToken)).andExpect(status().isOk());
        mockMvc.perform(get("/api/adaptive/session/{id}/trace", sessionId)
                        .header("Authorization", superAdminToken)).andExpect(status().isOk());
        mockMvc.perform(get("/api/adaptive/model/status")
                        .header("Authorization", superAdminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.readyForSupervisedTraining").value(false))
                .andExpect(jsonPath("$.activeModelType").value("IRT_ONLINE"));
        mockMvc.perform(post("/api/adaptive/model/train")
                        .header("Authorization", superAdminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.trained").value(false))
                .andExpect(jsonPath("$.activated").value(false))
                .andExpect(jsonPath("$.readinessStatus").value("NOT_READY"));
        assertEquals(0L, snapshotRepository.count());
    }

    @Test
    void concurrentDuplicateAnswerSubmissionsAdvanceSessionExactlyOnce() throws Exception {
        var start = adaptiveExamService.startSession(adaptiveExam.getId(), studentA);
        long sessionId = start.state().getSession().getSessionId();
        long q1Id = start.state().getCurrentQuestion().getId();
        int ans = correctIndexOf(q1Id);

        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch go = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> f1 = pool.submit(() -> {
                ready.countDown();
                try { go.await(5, TimeUnit.SECONDS); } catch (InterruptedException ignored) {}
                return adaptiveExamService.submitAnswer(sessionId, new AnswerRequest(q1Id, ans), studentA);
            });
            Future<?> f2 = pool.submit(() -> {
                ready.countDown();
                try { go.await(5, TimeUnit.SECONDS); } catch (InterruptedException ignored) {}
                return adaptiveExamService.submitAnswer(sessionId, new AnswerRequest(q1Id, ans), studentA);
            });
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            go.countDown();
            f1.get(10, TimeUnit.SECONDS);
            f2.get(10, TimeUnit.SECONDS);
        } finally {
            pool.shutdownNow();
        }

        AdaptiveSession reloaded = sessionRepository.findById(sessionId).orElseThrow();
        assertEquals(2, reloaded.getQuestionsServed(), "Concurrent duplicate answers must advance exactly once");
        assertEquals(SessionStatus.IN_PROGRESS, reloaded.getStatus());
        List<AdaptiveResponse> rows = responseRepository.findBySessionIdOrderBySequenceNumberAsc(sessionId);
        assertEquals(2, rows.size());
        assertNotNull(rows.get(0).getAnsweredAt());
        assertNull(rows.get(1).getAnsweredAt());
    }

    @Test
    void manualFinishAndRepeatedFinishPreserveAntiGamingAndIdempotency() throws Exception {
        MvcResult start = mockMvc.perform(post("/api/adaptive/exam/{id}/start", adaptiveExam.getId())
                        .header("Authorization", studentAToken))
                .andExpect(status().isCreated()).andReturn();
        JsonNode sNode = objectMapper.readTree(start.getResponse().getContentAsString());
        long sessionId = sNode.at("/session/sessionId").asLong();
        long q1Id = sNode.at("/currentQuestion/id").asLong();

        // Answer 1 of 3 correctly (2 marks), then manually finish early
        mockMvc.perform(post("/api/adaptive/session/{id}/answer", sessionId)
                        .header("Authorization", studentAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new AnswerRequest(q1Id, correctIndexOf(q1Id)))))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/adaptive/session/{id}/finish", sessionId)
                        .header("Authorization", studentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.session.status").value("COMPLETED"))
                .andExpect(jsonPath("$.completionReason").value("MANUAL_FINISH"))
                .andExpect(jsonPath("$.officialTotalScore").value(2))
                .andExpect(jsonPath("$.officialMaxScore").value(6))
                .andExpect(jsonPath("$.officialPercentage").value(33.3))
                .andExpect(jsonPath("$.officialPassed").value(false))
                .andExpect(jsonPath("$.officialGrade").value("F"));

        // Repeated finish is idempotent and preserves MANUAL_FINISH
        mockMvc.perform(post("/api/adaptive/session/{id}/finish", sessionId)
                        .header("Authorization", studentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.completionReason").value("MANUAL_FINISH"))
                .andExpect(jsonPath("$.officialMaxScore").value(6));

        // Re-fetch preserves MANUAL_FINISH
        mockMvc.perform(get("/api/adaptive/session/{id}", sessionId)
                        .header("Authorization", studentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.completionReason").value("MANUAL_FINISH"));

        long resultCount = resultRepository.findByExamId(adaptiveExam.getId()).stream()
                .filter(r -> r.getStudent().getId().equals(studentA.getId()))
                .count();
        assertEquals(1L, resultCount);
    }

    @Test
    void timeExpiredUsesTargetDenominatorAndPreservesReason() throws Exception {
        var start = adaptiveExamService.startSession(adaptiveExam.getId(), studentA);
        long sessionId = start.state().getSession().getSessionId();
        long q1Id = start.state().getCurrentQuestion().getId();
        adaptiveExamService.submitAnswer(sessionId, new AnswerRequest(q1Id, correctIndexOf(q1Id)), studentA);

        // Backdate attempt start beyond 30-min duration
        var attempt = attemptRepository.findByExamIdAndStudentId(adaptiveExam.getId(), studentA.getId()).orElseThrow();
        attempt.setStartedAt(LocalDateTime.now().minusMinutes(60));
        attemptRepository.saveAndFlush(attempt);

        mockMvc.perform(get("/api/adaptive/session/{id}", sessionId)
                        .header("Authorization", studentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.session.status").value("TIME_EXPIRED"))
                .andExpect(jsonPath("$.completionReason").value("TIME_EXPIRED"))
                .andExpect(jsonPath("$.officialTotalScore").value(2))
                .andExpect(jsonPath("$.officialMaxScore").value(6))
                .andExpect(jsonPath("$.officialPercentage").value(33.3))
                .andExpect(jsonPath("$.officialPassed").value(false));

        // Re-fetch preserves TIME_EXPIRED and only 1 ExamResult exists
        mockMvc.perform(get("/api/adaptive/session/{id}", sessionId)
                        .header("Authorization", studentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.completionReason").value("TIME_EXPIRED"));
        assertEquals(1L, resultRepository.findByExamId(adaptiveExam.getId()).size());
    }

    @Test
    void concurrentAnswerAndFinishCreateSingleConsistentResult() throws Exception {
        var start = adaptiveExamService.startSession(adaptiveExam.getId(), studentA);
        long sessionId = start.state().getSession().getSessionId();
        long q1Id = start.state().getCurrentQuestion().getId();
        int ans = correctIndexOf(q1Id);

        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch go = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> fAnswer = pool.submit(() -> {
                ready.countDown();
                try { go.await(5, TimeUnit.SECONDS); } catch (InterruptedException ignored) {}
                try {
                    return adaptiveExamService.submitAnswer(sessionId, new AnswerRequest(q1Id, ans), studentA);
                } catch (IllegalStateException ex) {
                    return ex.getMessage();
                }
            });
            Future<?> fFinish = pool.submit(() -> {
                ready.countDown();
                try { go.await(5, TimeUnit.SECONDS); } catch (InterruptedException ignored) {}
                return adaptiveExamService.finishSession(sessionId, studentA);
            });
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            go.countDown();
            fAnswer.get(10, TimeUnit.SECONDS);
            fFinish.get(10, TimeUnit.SECONDS);
        } finally {
            pool.shutdownNow();
        }

        AdaptiveSession reloaded = sessionRepository.findById(sessionId).orElseThrow();
        assertNotEquals(SessionStatus.IN_PROGRESS, reloaded.getStatus());
        List<ExamResult> results = resultRepository.findByExamId(adaptiveExam.getId()).stream()
                .filter(r -> r.getStudent().getId().equals(studentA.getId())).toList();
        assertEquals(1, results.size(), "Concurrent answer and finish must create exactly one ExamResult");

        int expectedEarned = responseRepository.findBySessionIdOrderBySequenceNumberAsc(sessionId).stream()
                .filter(r -> r.getAnsweredAt() != null && r.getMarksEarned() != null)
                .mapToInt(r -> (int) Math.round(r.getMarksEarned()))
                .sum();
        assertEquals(expectedEarned, results.get(0).getTotalScore());
        assertEquals(6, results.get(0).getMaxScore());
    }

    @Test
    void concurrentExpiryReadAndFinishCreateSingleConsistentResult() throws Exception {
        var start = adaptiveExamService.startSession(adaptiveExam.getId(), studentA);
        long sessionId = start.state().getSession().getSessionId();

        var attempt = attemptRepository.findByExamIdAndStudentId(adaptiveExam.getId(), studentA.getId()).orElseThrow();
        attempt.setStartedAt(LocalDateTime.now().minusMinutes(60));
        attemptRepository.saveAndFlush(attempt);

        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch go = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> fGet = pool.submit(() -> {
                ready.countDown();
                try { go.await(5, TimeUnit.SECONDS); } catch (InterruptedException ignored) {}
                return adaptiveExamService.getStudentSession(sessionId, studentA);
            });
            Future<?> fFinish = pool.submit(() -> {
                ready.countDown();
                try { go.await(5, TimeUnit.SECONDS); } catch (InterruptedException ignored) {}
                return adaptiveExamService.finishSession(sessionId, studentA);
            });
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            go.countDown();
            fGet.get(10, TimeUnit.SECONDS);
            fFinish.get(10, TimeUnit.SECONDS);
        } finally {
            pool.shutdownNow();
        }

        AdaptiveSession reloaded = sessionRepository.findById(sessionId).orElseThrow();
        assertEquals(SessionStatus.TIME_EXPIRED, reloaded.getStatus());
        long resultCount = resultRepository.findByExamId(adaptiveExam.getId()).stream()
                .filter(r -> r.getStudent().getId().equals(studentA.getId())).count();
        assertEquals(1L, resultCount, "Concurrent expiry read and finish must create exactly one ExamResult");
    }

    @Test
    void standardNonAdaptiveExamFlowRemainsIntact() throws Exception {
        // Shared GradingService pass threshold intact
        assertEquals(60.0, GradingService.PASS_PERCENTAGE, 1e-9);
        assertTrue(gradingService.isPassed(60.0));
        assertFalse(gradingService.isPassed(59.9));
        assertEquals("A+", gradingService.calculateGrade(90.0));
        assertEquals("A", gradingService.calculateGrade(80.0));
        assertEquals("B", gradingService.calculateGrade(70.0));
        assertEquals("C", gradingService.calculateGrade(60.0));
        assertEquals("F", gradingService.calculateGrade(59.9));

        // Standard exam still returns questions & starts normally via legacy endpoint
        mockMvc.perform(get("/api/exams/{id}", standardExam.getId())
                        .header("Authorization", studentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.adaptiveEnabled").value(false))
                .andExpect(jsonPath("$.mcqQ.length()").value(2));

        mockMvc.perform(post("/api/exams/{id}/start", standardExam.getId())
                        .header("Authorization", studentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exam.mcqQ.length()").value(2));
    }
}
