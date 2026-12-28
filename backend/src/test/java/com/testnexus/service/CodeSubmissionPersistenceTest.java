package com.testnexus.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.testnexus.dto.CodeSubmissionDto;
import com.testnexus.dto.ExamDto;
import com.testnexus.entity.AttemptCodeSubmission;
import com.testnexus.entity.Exam;
import com.testnexus.entity.ExamAttempt;
import com.testnexus.entity.ExamAttempt.AttemptStatus;
import com.testnexus.entity.ExamResult;
import com.testnexus.entity.Question;
import com.testnexus.entity.Question.QuestionType;
import com.testnexus.entity.User;
import com.testnexus.entity.User.Role;
import com.testnexus.repository.*;
import com.testnexus.websocket.ExamTimerStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.lang.reflect.Field;
import java.time.LocalDateTime;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class CodeSubmissionPersistenceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Mock private AttemptCodeSubmissionRepository submissionRepository;
    @Mock private ExamRepository examRepository;
    @Mock private QuestionRepository questionRepository;
    @Mock private ExamResultRepository examResultRepository;
    @Mock private ExamAttemptRepository examAttemptRepository;
    @Mock private ActivityLogRepository activityLogRepository;
    @Mock private QuestionService questionService;
    @Mock private GradingService gradingService;
    @Mock private ExamTimerStore examTimerStore;
    @Mock private AuditLogService auditLogService;

    private CodeSubmissionService codeSubmissionService;
    private ExamService examService;

    @BeforeEach
    void setUp() {
        codeSubmissionService = new CodeSubmissionService(
                submissionRepository, examRepository, questionRepository, objectMapper);
        examService = new ExamService(
                examRepository, questionRepository, examResultRepository, examAttemptRepository,
                activityLogRepository, questionService, gradingService, codeSubmissionService,
                examTimerStore, objectMapper, auditLogService);
    }

    private void setId(Object target, Long id) throws Exception {
        Field f = target.getClass().getDeclaredField("id");
        f.setAccessible(true);
        f.set(target, id);
    }

    @Test
    void examSubmit_persistsAttemptAndCodingSubmission_andPreservesExamResult() throws Exception {
        User student = User.builder().id(10L).name("Alice").role(Role.ROLE_STUDENT).build();
        User faculty = User.builder().id(20L).name("Prof Bob").role(Role.ROLE_FACULTY).build();
        Exam exam = Exam.builder().title("DSA Coding").mode("coding").duration(60)
                .codingQuestionIds("[101]").createdBy(faculty).showResult(true).build();
        setId(exam, 5L);

        Question q = Question.builder().type(QuestionType.CODING).topic("Arrays").marks(10)
                .title("Two Sum").build();
        q.setId(101L);

        ExamAttempt attempt = new ExamAttempt();
        attempt.setId(77L);
        attempt.setExam(exam);
        attempt.setStudent(student);
        attempt.setStatus(AttemptStatus.IN_PROGRESS);
        attempt.setStartedAt(LocalDateTime.now().minusMinutes(15));

        GradingService.GradingResult grading = new GradingService.GradingResult();
        grading.codingScore = 5;
        grading.totalScore = 5;
        grading.maxScore = 10;
        grading.percentage = 50.0;
        grading.passed = false;
        grading.grade = "F";
        grading.executionDetails = new HashMap<>();
        grading.executionDetails.put("101", Map.of(
                "passed", 1,
                "total", 2,
                "scoreObtained", 5,
                "results", List.of(
                        Map.of("passed", true, "input", "pub", "expectedOutput", "1", "actualOutput", "1", "hidden", false),
                        Map.of("passed", false, "input", "secret", "expectedOutput", "9", "actualOutput", "0", "hidden", true)
                )
        ));

        ExamDto.CodeResult cr = new ExamDto.CodeResult();
        cr.setLang("Python");
        cr.setLanguageId(71);
        cr.setSourceCode("def solution(x): return x");
        ExamDto.SubmitRequest req = new ExamDto.SubmitRequest();
        req.setCodeResults(Map.of("101", cr));
        req.setSubmitReason("manual");
        req.setTimeUsedSeconds(900);
        req.setTabSwitchCount(1);
        req.setAnswerSnapshot("{\"codeState\":{\"101\":{\"python\":\"def solution(x): return x\"}}}");

        when(examRepository.findById(5L)).thenReturn(Optional.of(exam));
        when(examResultRepository.existsByExamIdAndStudentId(5L, 10L)).thenReturn(false);
        when(gradingService.grade(exam, req, 10L)).thenReturn(grading);
        when(examAttemptRepository.findByExamIdAndStudentId(5L, 10L)).thenReturn(Optional.of(attempt));
        when(examAttemptRepository.save(any(ExamAttempt.class))).thenAnswer(inv -> inv.getArgument(0));
        when(questionRepository.findById(101L)).thenReturn(Optional.of(q));
        when(submissionRepository.findFirstByAttemptIdAndQuestionIdOrderBySubmittedAtDescIdDesc(77L, 101L))
                .thenReturn(Optional.empty());
        when(submissionRepository.save(any(AttemptCodeSubmission.class))).thenAnswer(inv -> inv.getArgument(0));
        when(examResultRepository.save(any(ExamResult.class))).thenAnswer(inv -> inv.getArgument(0));

        ExamResult savedResult = examService.submit(5L, student, req);

        assertEquals(AttemptStatus.SUBMITTED, attempt.getStatus());
        assertNotNull(attempt.getSubmittedAt());
        assertEquals(900, attempt.getTimeUsedSeconds());
        assertEquals(5, savedResult.getCodingScore());
        assertTrue(savedResult.getAnswerSnapshot().contains("executionDetails"));

        ArgumentCaptor<AttemptCodeSubmission> captor = ArgumentCaptor.forClass(AttemptCodeSubmission.class);
        verify(submissionRepository, times(1)).save(captor.capture());
        AttemptCodeSubmission persisted = captor.getValue();
        assertEquals(77L, persisted.getAttempt().getId());
        assertEquals(101L, persisted.getQuestion().getId());
        assertEquals("python", persisted.getLanguage());
        assertEquals(71, persisted.getLanguageId());
        assertEquals("def solution(x): return x", persisted.getSourceCode());
        assertTrue(persisted.isSubmitted());
        assertNotNull(persisted.getSubmittedAt());
        assertEquals("PARTIAL", persisted.getStatus());
        assertEquals(5.0, persisted.getScoreObtained());
    }

    @Test
    void upsertFinalSubmissions_updatesExistingRecordInsteadOfDuplicating() {
        ExamAttempt attempt = new ExamAttempt();
        attempt.setId(55L);
        Question q = Question.builder().type(QuestionType.CODING).marks(10).title("Sort").build();
        q.setId(202L);

        AttemptCodeSubmission existing = new AttemptCodeSubmission();
        existing.setId(999L);
        existing.setAttempt(attempt);
        existing.setQuestion(q);
        existing.setLanguage("python");
        existing.setSourceCode("old_code");

        ExamDto.CodeResult cr = new ExamDto.CodeResult();
        cr.setLang("");
        cr.setLanguageId(62); // derives "java"
        cr.setSourceCode("class Solution {}");
        ExamDto.SubmitRequest req = new ExamDto.SubmitRequest();
        req.setCodeResults(Map.of("202", cr));

        when(questionRepository.findById(202L)).thenReturn(Optional.of(q));
        when(submissionRepository.findFirstByAttemptIdAndQuestionIdOrderBySubmittedAtDescIdDesc(55L, 202L))
                .thenReturn(Optional.of(existing));
        when(submissionRepository.save(any(AttemptCodeSubmission.class))).thenAnswer(inv -> inv.getArgument(0));

        LocalDateTime now = LocalDateTime.now();
        codeSubmissionService.upsertFinalSubmissions(attempt, List.of(202L), req,
                Map.of("202", Map.of("passed", 3, "total", 3, "scoreObtained", 10)), now);

        verify(submissionRepository, times(1)).save(existing);
        assertEquals(999L, existing.getId());
        assertEquals("java", existing.getLanguage());
        assertEquals(62, existing.getLanguageId());
        assertEquals("class Solution {}", existing.getSourceCode());
        assertEquals("ACCEPTED", existing.getStatus());
        assertEquals(10.0, existing.getScoreObtained());
        assertEquals(now, existing.getSubmittedAt());
    }

    @Test
    void retrievalEnforcesOwnershipForFaculty_allowsSuperAdmin_andSanitizesForStudent() throws Exception {
        User owner = User.builder().id(1L).name("Owner").role(Role.ROLE_FACULTY).build();
        User otherFaculty = User.builder().id(2L).name("Other").role(Role.ROLE_FACULTY).build();
        User superAdmin = User.builder().id(3L).name("Admin").role(Role.ROLE_SUPERADMIN).build();
        User student = User.builder().id(4L).name("Alice").role(Role.ROLE_STUDENT).build();

        Exam exam = Exam.builder().title("Exam").mode("coding").createdBy(owner).build();
        setId(exam, 50L);
        ExamAttempt attempt = new ExamAttempt();
        attempt.setId(60L);
        attempt.setExam(exam);
        attempt.setStudent(student);
        Question q = Question.builder().type(QuestionType.CODING).title("Q1").build();
        q.setId(70L);

        AttemptCodeSubmission sub = new AttemptCodeSubmission();
        sub.setId(80L);
        sub.setAttempt(attempt);
        sub.setQuestion(q);
        sub.setLanguage("python");
        sub.setLanguageId(71);
        sub.setSourceCode("print('hi')");
        sub.setSubmitted(true);
        sub.setSubmittedAt(LocalDateTime.now());
        sub.setStatus("PARTIAL");
        sub.setScoreObtained(5.0);
        sub.setTestResultsJson("""
                {"passed":1,"total":2,"results":[
                  {"passed":true,"input":"pub","hidden":false},
                  {"passed":false,"input":"secret_input","hidden":true}
                ]}""");

        when(examRepository.findById(50L)).thenReturn(Optional.of(exam));
        when(submissionRepository.findByAttemptExamIdOrderByQuestionIdAscSubmittedAtAsc(50L))
                .thenReturn(List.of(sub));
        when(submissionRepository.findByAttemptStudentIdAndAttemptExamId(4L, 50L))
                .thenReturn(List.of(sub));

        // Non-owner faculty denied
        assertThrows(AccessDeniedException.class,
                () -> codeSubmissionService.getSubmissionsForExam(50L, null, otherFaculty));

        // Owner faculty & SuperAdmin see full details
        List<CodeSubmissionDto.Response> ownerView = codeSubmissionService.getSubmissionsForExam(50L, null, owner);
        assertEquals(1, ownerView.size());
        assertEquals("print('hi')", ownerView.get(0).getSourceCode());
        assertTrue(ownerView.get(0).getTestResultsJson().contains("secret_input"));

        List<CodeSubmissionDto.Response> adminView = codeSubmissionService.getSubmissionsForExam(50L, null, superAdmin);
        assertEquals(1, adminView.size());

        // Student sees only their own submission with hidden test details stripped
        List<CodeSubmissionDto.Response> studentView = codeSubmissionService.getMySubmissionsForExam(50L, student);
        assertEquals(1, studentView.size());
        assertEquals("print('hi')", studentView.get(0).getSourceCode());
        assertFalse(studentView.get(0).getTestResultsJson().contains("secret_input"));
        JsonNode parsed = objectMapper.readTree(studentView.get(0).getTestResultsJson());
        assertEquals(1, parsed.path("results").size());
        assertEquals("pub", parsed.path("results").get(0).path("input").asText());
    }

    @Test
    void examSubmit_skipsCodePersistenceForMcqOnlyExam() throws Exception {
        User student = User.builder().id(10L).name("Alice").role(Role.ROLE_STUDENT).build();
        Exam exam = Exam.builder().title("MCQ Only").mode("mcq").duration(30)
                .mcqQuestionIds("[1]").codingQuestionIds("[]").showResult(true).build();
        setId(exam, 9L);

        GradingService.GradingResult grading = new GradingService.GradingResult();
        grading.mcqScore = 10; grading.totalScore = 10; grading.maxScore = 10;
        grading.percentage = 100.0; grading.passed = true; grading.grade = "A+";
        grading.executionDetails = Map.of();

        ExamDto.SubmitRequest req = new ExamDto.SubmitRequest();
        req.setMcqAnswers(Map.of("1", 0));
        req.setSubmitReason("manual");

        when(examRepository.findById(9L)).thenReturn(Optional.of(exam));
        when(examResultRepository.existsByExamIdAndStudentId(9L, 10L)).thenReturn(false);
        when(gradingService.grade(exam, req, 10L)).thenReturn(grading);
        when(examAttemptRepository.findByExamIdAndStudentId(9L, 10L)).thenReturn(Optional.empty());
        when(examAttemptRepository.save(any(ExamAttempt.class))).thenAnswer(inv -> inv.getArgument(0));
        when(examResultRepository.save(any(ExamResult.class))).thenAnswer(inv -> inv.getArgument(0));

        ExamResult result = examService.submit(9L, student, req);
        assertEquals(10, result.getMcqScore());
        verify(submissionRepository, never()).save(any());
    }
}
