package com.testnexus.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.testnexus.dto.AdaptiveDto;
import com.testnexus.dto.ExamDto;
import com.testnexus.entity.AdaptiveModelSnapshot;
import com.testnexus.entity.AdaptiveResponse;
import com.testnexus.entity.AdaptiveSession;
import com.testnexus.entity.AdaptiveSession.ModelType;
import com.testnexus.entity.AdaptiveSession.SessionStatus;
import com.testnexus.entity.Exam;
import com.testnexus.entity.Exam.ExamStatus;
import com.testnexus.entity.ExamAttempt;
import com.testnexus.entity.ExamAttempt.AttemptStatus;
import com.testnexus.entity.Question;
import com.testnexus.entity.Question.Difficulty;
import com.testnexus.entity.Question.QuestionType;
import com.testnexus.entity.User;
import com.testnexus.entity.User.Role;
import com.testnexus.repository.AdaptiveModelSnapshotRepository;
import com.testnexus.repository.AdaptiveResponseRepository;
import com.testnexus.repository.AdaptiveSessionRepository;
import com.testnexus.repository.AuditLogRepository;
import com.testnexus.repository.ExamAttemptRepository;
import com.testnexus.repository.ExamRepository;
import com.testnexus.repository.QuestionRepository;
import com.testnexus.repository.UserRepository;
import com.testnexus.service.ExamService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Verifies Phase 4 Task 2 additive schema foundation, JPA entity persistence,
 * database-level unique constraints, repository queries, Exam DTO backward
 * compatibility, and student-DTO privacy separation on isolated H2 (MySQL mode).
 */
@SpringBootTest
@ActiveProfiles("test")
class AdaptivePersistenceTest {

    @Autowired private ExamRepository examRepository;
    @Autowired private ExamAttemptRepository attemptRepository;
    @Autowired private QuestionRepository questionRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private AuditLogRepository auditLogRepository;
    @Autowired private AdaptiveSessionRepository sessionRepository;
    @Autowired private AdaptiveResponseRepository responseRepository;
    @Autowired private AdaptiveModelSnapshotRepository snapshotRepository;
    @Autowired private ExamService examService;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private TransactionTemplate transactionTemplate;

    private User faculty;
    private User student1;
    private User student2;
    private Exam standardExam;
    private Exam adaptiveExam;
    private Question q1;
    private Question q2;
    private ExamAttempt attempt1;
    private ExamAttempt attempt2;

    @BeforeEach
    void setUp() {
        cleanUp();
        String pw = passwordEncoder.encode("TestPass@123");

        faculty = userRepository.save(User.builder()
                .name("Adaptive Faculty").email("adapt.faculty@example.com")
                .password(pw).role(Role.ROLE_FACULTY).dept("CSE").build());
        student1 = userRepository.save(User.builder()
                .name("Adaptive Student 1").email("adapt.student1@example.com")
                .password(pw).role(Role.ROLE_STUDENT).roll("AD001").branch("CSE").build());
        student2 = userRepository.save(User.builder()
                .name("Adaptive Student 2").email("adapt.student2@example.com")
                .password(pw).role(Role.ROLE_STUDENT).roll("AD002").branch("CSE").build());

        q1 = questionRepository.save(Question.builder()
                .type(QuestionType.MCQ).topic("Python").difficulty(Difficulty.Easy)
                .marks(2).questionText("Q1 text").createdBy(faculty).build());
        q2 = questionRepository.save(Question.builder()
                .type(QuestionType.MCQ).topic("SQL").difficulty(Difficulty.Medium)
                .marks(2).questionText("Q2 text").createdBy(faculty).build());

        standardExam = examRepository.save(Exam.builder()
                .title("Standard Exam").mode("mcq").duration(30)
                .status(ExamStatus.PUBLISHED)
                .mcqQuestionIds("[" + q1.getId() + "," + q2.getId() + "]")
                .createdBy(faculty).build());

        adaptiveExam = examRepository.save(Exam.builder()
                .title("Adaptive MCQ Exam").mode("mcq").duration(30)
                .status(ExamStatus.PUBLISHED)
                .adaptiveEnabled(true)
                .adaptiveTargetCount(2)
                .adaptiveConfigJson("{\"maxDifficultyStep\":1,\"targetSuccessProbMin\":0.55,\"targetSuccessProbMax\":0.70,\"enforceTopicBalance\":true}")
                .mcqQuestionIds("[" + q1.getId() + "," + q2.getId() + "]")
                .createdBy(faculty).build());

        attempt1 = createAttempt(adaptiveExam, student1);
        attempt2 = createAttempt(adaptiveExam, student2);
    }

    @AfterEach
    void tearDown() {
        cleanUp();
    }

    private void cleanUp() {
        // Delete only records created by this test so DataSeeder accounts remain intact in shared H2 DB.
        List<String> testEmails = List.of(
                "adapt.faculty@example.com", "adapt.student1@example.com", "adapt.student2@example.com");
        List<User> testUsers = testEmails.stream()
                .flatMap(e -> userRepository.findByEmail(e).stream())
                .toList();
        java.util.Set<Long> testUserIds = new java.util.HashSet<>();
        testUsers.forEach(u -> testUserIds.add(u.getId()));

        List<Exam> testExams = examRepository.findAll().stream()
                .filter(e -> e.getCreatedBy() != null && testUserIds.contains(e.getCreatedBy().getId()))
                .toList();
        java.util.Set<Long> testExamIds = new java.util.HashSet<>();
        testExams.forEach(e -> testExamIds.add(e.getId()));

        List<AdaptiveSession> testSessions = sessionRepository.findAll().stream()
                .filter(s -> s.getExam() != null && testExamIds.contains(s.getExam().getId()))
                .toList();
        java.util.Set<Long> testSessionIds = new java.util.HashSet<>();
        testSessions.forEach(s -> testSessionIds.add(s.getId()));

        responseRepository.findAll().stream()
                .filter(r -> r.getSession() != null && testSessionIds.contains(r.getSession().getId()))
                .forEach(responseRepository::delete);
        sessionRepository.deleteAll(testSessions);
        snapshotRepository.deleteAll();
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
        userRepository.deleteAll(testUsers);
    }

    private ExamAttempt createAttempt(Exam exam, User student) {
        ExamAttempt a = new ExamAttempt();
        a.setExam(exam);
        a.setStudent(student);
        a.setStatus(AttemptStatus.IN_PROGRESS);
        a.setStartedAt(LocalDateTime.now());
        a.setLastActivityAt(LocalDateTime.now());
        a.setAttemptNumber(1);
        return attemptRepository.saveAndFlush(a);
    }

    @Test
    void examDefaultsToAdaptiveDisabledAndPreservesDtoCompatibility() {
        assertFalse(standardExam.isAdaptiveEnabled());
        assertNull(standardExam.getAdaptiveTargetCount());
        assertNull(standardExam.getAdaptiveConfigJson());

        // Legacy request omitting adaptive fields
        ExamDto.Request legacyReq = new ExamDto.Request();
        legacyReq.setTitle("Legacy Created Exam");
        legacyReq.setMode("mcq");
        legacyReq.setDuration(45);
        legacyReq.setMcqQuestionIds(List.of(q1.getId()));
        ExamDto.Response created = examService.create(legacyReq, faculty);

        assertFalse(created.isAdaptiveEnabled());
        assertNull(created.getAdaptiveTargetCount());
        assertNull(created.getAdaptiveConfigJson());
        assertEquals("mcq", created.getMode());

        // Adaptive exam DTO: staff sees config JSON, student does NOT
        // Executed within a persistence context (mirrors web request open-in-view for lazy Exam.results).
        ExamDto.Response staffView = transactionTemplate.execute(s -> examService.getById(adaptiveExam.getId(), null));
        assertNotNull(staffView);
        assertTrue(staffView.isAdaptiveEnabled());
        assertEquals(2, staffView.getAdaptiveTargetCount());
        assertNotNull(staffView.getAdaptiveConfigJson());

        ExamDto.Response studentView = transactionTemplate.execute(s -> examService.getById(adaptiveExam.getId(), student1.getId()));
        assertNotNull(studentView);
        assertTrue(studentView.isAdaptiveEnabled());
        assertEquals(2, studentView.getAdaptiveTargetCount());
        assertNull(studentView.getAdaptiveConfigJson());
    }

    @Test
    void adaptiveSessionAndResponsesPersistAndQueryCorrectly() {
        LocalDateTime now = LocalDateTime.now().withNano(0);
        AdaptiveSession session1 = sessionRepository.saveAndFlush(AdaptiveSession.builder()
                .exam(adaptiveExam)
                .attempt(attempt1)
                .student(student1)
                .status(SessionStatus.IN_PROGRESS)
                .currentQuestion(q1)
                .currentQuestionServedAt(now)
                .currentTheta(0.25)
                .currentThetaSe(0.85)
                .topicThetaJson("{\"Python\":0.25}")
                .modelType(ModelType.IRT_ONLINE)
                .questionsServed(1)
                .targetCount(2)
                .startedAt(now)
                .build());

        assertNotNull(session1.getId());
        assertTrue(sessionRepository.existsByExamIdAndStudentId(adaptiveExam.getId(), student1.getId()));
        assertTrue(sessionRepository.findByAttemptId(attempt1.getId()).isPresent());
        assertTrue(sessionRepository.findByExamIdAndStudentId(adaptiveExam.getId(), student1.getId()).isPresent());
        assertEquals(1, sessionRepository.findByExamIdOrderByStartedAtDesc(adaptiveExam.getId()).size());
        assertEquals(1, sessionRepository.findByExamIdAndStatus(adaptiveExam.getId(), SessionStatus.IN_PROGRESS).size());
        assertEquals(1, sessionRepository.findByStudentIdOrderByStartedAtDesc(student1.getId()).size());

        AdaptiveResponse r1 = responseRepository.saveAndFlush(AdaptiveResponse.builder()
                .session(session1)
                .question(q1)
                .sequenceNumber(1)
                .selectedOptionIndex(2)
                .correct(true)
                .scoreRatio(1.0)
                .marksEarned(2.0)
                .maxMarks(2.0)
                .responseTimeSeconds(18)
                .thetaBefore(0.0)
                .thetaAfter(0.25)
                .predictedPCorrect(0.73)
                .itemDifficulty("Easy")
                .itemB(-1.0)
                .topic("Python")
                .selectionReason("Cold-start balanced topic selection")
                .servedAt(now)
                .answeredAt(now.plusSeconds(18))
                .build());

        // Second response served but not yet answered -> excluded from labeled counts
        responseRepository.saveAndFlush(AdaptiveResponse.builder()
                .session(session1)
                .question(q2)
                .sequenceNumber(2)
                .maxMarks(2.0)
                .thetaBefore(0.25)
                .itemDifficulty("Medium")
                .itemB(0.0)
                .topic("SQL")
                .selectionReason("Topic balance + max step +1")
                .servedAt(now.plusSeconds(19))
                .build());

        // Labeled response from student 2
        AdaptiveSession session2 = sessionRepository.saveAndFlush(AdaptiveSession.builder()
                .exam(adaptiveExam)
                .attempt(attempt2)
                .student(student2)
                .targetCount(2)
                .startedAt(now.plusSeconds(30))
                .build());

        responseRepository.saveAndFlush(AdaptiveResponse.builder()
                .session(session2)
                .question(q1)
                .sequenceNumber(1)
                .selectedOptionIndex(0)
                .correct(false)
                .scoreRatio(0.0)
                .marksEarned(0.0)
                .maxMarks(2.0)
                .responseTimeSeconds(25)
                .thetaBefore(0.0)
                .thetaAfter(-0.3)
                .predictedPCorrect(0.73)
                .itemDifficulty("Easy")
                .itemB(-1.0)
                .topic("Python")
                .servedAt(now.plusSeconds(30))
                .answeredAt(now.plusSeconds(55))
                .build());

        assertNotNull(r1.getId());
        assertEquals(2, responseRepository.findBySessionIdOrderBySequenceNumberAsc(session1.getId()).size());
        assertTrue(responseRepository.findBySessionIdAndQuestionId(session1.getId(), q1.getId()).isPresent());
        assertTrue(responseRepository.findBySessionIdAndSequenceNumber(session1.getId(), 2).isPresent());
        assertTrue(responseRepository.existsBySessionIdAndQuestionId(session1.getId(), q2.getId()));
        assertEquals(2L, responseRepository.countBySessionId(session1.getId()));
        assertEquals(1L, responseRepository.countBySessionIdAndAnsweredAtIsNotNull(session1.getId()));

        // Dataset readiness aggregate queries exclude unanswered row
        assertEquals(2L, responseRepository.countLabeledResponses());
        assertEquals(2L, responseRepository.countDistinctLabeledStudents());
        assertEquals(1L, responseRepository.countDistinctLabeledQuestions());
        assertEquals(2, responseRepository.findAllLabeledOrdered().size());
    }

    @Test
    void enforcesDatabaseUniqueConstraints() {
        AdaptiveSession session = sessionRepository.saveAndFlush(AdaptiveSession.builder()
                .exam(adaptiveExam).attempt(attempt1).student(student1)
                .targetCount(2).build());

        // 1. Unique attempt_id on adaptive_sessions
        assertThrows(DataIntegrityViolationException.class, () ->
                sessionRepository.saveAndFlush(AdaptiveSession.builder()
                        .exam(adaptiveExam).attempt(attempt1).student(student1)
                        .targetCount(2).build()));

        responseRepository.saveAndFlush(AdaptiveResponse.builder()
                .session(session).question(q1).sequenceNumber(1)
                .maxMarks(2.0).thetaBefore(0.0).build());

        // 2. Unique (session_id, question_id) on adaptive_responses
        assertThrows(DataIntegrityViolationException.class, () ->
                responseRepository.saveAndFlush(AdaptiveResponse.builder()
                        .session(session).question(q1).sequenceNumber(2)
                        .maxMarks(2.0).thetaBefore(0.0).build()));

        // 3. Unique (session_id, sequence_number) on adaptive_responses
        assertThrows(DataIntegrityViolationException.class, () ->
                responseRepository.saveAndFlush(AdaptiveResponse.builder()
                        .session(session).question(q2).sequenceNumber(1)
                        .maxMarks(2.0).thetaBefore(0.0).build()));

        // 4. Unique (model_type, version) on adaptive_model_snapshots
        snapshotRepository.saveAndFlush(AdaptiveModelSnapshot.builder()
                .modelType(ModelType.LOGISTIC_REGRESSION).version(1)
                .featureSchemaVersion("v1").weightsJson("{\"bias\":0.0}")
                .trainingRows(500).distinctStudents(25).distinctQuestions(30)
                .valLogLoss(0.55).valBrier(0.18).valAuc(0.76)
                .active(false).trainedBy(faculty).build());

        assertThrows(DataIntegrityViolationException.class, () ->
                snapshotRepository.saveAndFlush(AdaptiveModelSnapshot.builder()
                        .modelType(ModelType.LOGISTIC_REGRESSION).version(1)
                        .featureSchemaVersion("v1").weightsJson("{\"bias\":0.1}")
                        .trainingRows(500).distinctStudents(25).distinctQuestions(30)
                        .active(false).build()));
    }

    @Test
    void modelSnapshotRepositoryQueriesWork() {
        snapshotRepository.saveAndFlush(AdaptiveModelSnapshot.builder()
                .modelType(ModelType.LOGISTIC_REGRESSION).version(1)
                .featureSchemaVersion("v1").weightsJson("{\"w\":[0.1]}")
                .trainingRows(300).distinctStudents(20).distinctQuestions(25)
                .valLogLoss(0.61).valBrier(0.21).valAuc(0.71)
                .active(false).trainedBy(faculty).build());

        AdaptiveModelSnapshot v2 = snapshotRepository.saveAndFlush(AdaptiveModelSnapshot.builder()
                .modelType(ModelType.LOGISTIC_REGRESSION).version(2)
                .featureSchemaVersion("v1").weightsJson("{\"w\":[0.2]}")
                .trainingRows(600).distinctStudents(40).distinctQuestions(35)
                .valLogLoss(0.52).valBrier(0.17).valAuc(0.79)
                .active(true).trainedBy(faculty).build());

        assertEquals(v2.getId(), snapshotRepository
                .findFirstByModelTypeAndActiveTrueOrderByVersionDesc(ModelType.LOGISTIC_REGRESSION)
                .orElseThrow().getId());
        assertEquals(2, snapshotRepository
                .findFirstByModelTypeOrderByVersionDesc(ModelType.LOGISTIC_REGRESSION)
                .orElseThrow().getVersion());
        assertEquals(2, snapshotRepository.findByModelTypeOrderByVersionDesc(ModelType.LOGISTIC_REGRESSION).size());
        assertEquals(2, snapshotRepository.findAllByOrderByTrainedAtDescIdDesc().size());
    }

    @Test
    void studentDtosDoNotExposeInternalModelParameters() throws Exception {
        AdaptiveDto.StudentSessionView sessionView = AdaptiveDto.StudentSessionView.builder()
                .sessionId(10L).examId(2L).examTitle("Adaptive Quiz")
                .status(SessionStatus.IN_PROGRESS).questionsServed(1).targetCount(5)
                .startedAt(LocalDateTime.now()).remainingSeconds(1200L).build();
        String sessionJson = objectMapper.writeValueAsString(sessionView).toLowerCase();

        for (String forbidden : List.of("theta", "modeltype", "itemb", "itemdifficulty", "selectionreason", "predictedp", "weights")) {
            assertFalse(sessionJson.contains(forbidden), "StudentSessionView leaked field: " + forbidden);
        }

        AdaptiveDto.StudentResponseReceipt receipt = AdaptiveDto.StudentResponseReceipt.builder()
                .responseId(1L).sequenceNumber(1).questionId(5L).selectedOptionIndex(2)
                .answeredAt(LocalDateTime.now()).questionsServed(1).targetCount(5).sessionCompleted(false).build();
        String receiptJson = objectMapper.writeValueAsString(receipt).toLowerCase();

        for (String forbidden : List.of("correct", "theta", "modeltype", "itemb", "itemdifficulty", "selectionreason", "predictedp", "weights")) {
            assertFalse(receiptJson.contains(forbidden), "StudentResponseReceipt leaked field: " + forbidden);
        }

        AdaptiveDto.ModelSnapshotMetadata meta = AdaptiveDto.ModelSnapshotMetadata.builder()
                .id(1L).modelType(ModelType.LOGISTIC_REGRESSION).version(1)
                .featureSchemaVersion("v1").trainingRows(500).distinctStudents(30).distinctQuestions(25)
                .valLogLoss(0.55).valBrier(0.18).valAuc(0.75).active(true).build();
        String metaJson = objectMapper.writeValueAsString(meta).toLowerCase();
        assertFalse(metaJson.contains("weights"), "ModelSnapshotMetadata should not expose raw weights");
    }
}
