package com.testnexus.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.testnexus.dto.PerformanceReportDto.*;
import com.testnexus.dto.SkillGapDto;
import com.testnexus.entity.AttemptCodeSubmission;
import com.testnexus.entity.Exam;
import com.testnexus.entity.ExamAttempt;
import com.testnexus.entity.ExamResult;
import com.testnexus.entity.Question;
import com.testnexus.entity.Question.Difficulty;
import com.testnexus.entity.Question.QuestionType;
import com.testnexus.entity.User;
import com.testnexus.entity.User.Role;
import com.testnexus.repository.AttemptCodeSubmissionRepository;
import com.testnexus.repository.ExamRepository;
import com.testnexus.repository.ExamResultRepository;
import com.testnexus.repository.QuestionRepository;
import com.testnexus.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PerformanceReportServiceTest {

    @Mock private ExamResultRepository examResultRepository;
    @Mock private ExamRepository examRepository;
    @Mock private UserRepository userRepository;
    @Mock private QuestionRepository questionRepository;
    @Mock private AttemptCodeSubmissionRepository codeSubmissionRepository;
    @Mock private SkillGapService skillGapService;

    private ObjectMapper objectMapper;
    private PerformanceReportService service;

    private User student;
    private User ownerFaculty;
    private User otherFaculty;
    private User superAdmin;
    private Exam exam1;
    private Exam exam2;
    private Exam hiddenExam;
    private Question mcqQ;
    private Question codingQ1;
    private Question codingQ2;

    @BeforeEach
    void setUp() {
        objectMapper = new ObjectMapper();
        objectMapper.findAndRegisterModules();
        service = new PerformanceReportService(
            examResultRepository, examRepository, userRepository,
            questionRepository, codeSubmissionRepository,
            skillGapService, new RecommendationEngine(), objectMapper
        );

        ownerFaculty = User.builder().id(10L).name("Owner Faculty").role(Role.ROLE_FACULTY).build();
        otherFaculty = User.builder().id(11L).name("Other Faculty").role(Role.ROLE_FACULTY).build();
        superAdmin = User.builder().id(12L).name("Head Admin").role(Role.ROLE_SUPERADMIN).build();
        student = User.builder().id(100L).name("Alice Student").role(Role.ROLE_STUDENT).build();

        mcqQ = Question.builder().type(QuestionType.MCQ).topic("Basics").difficulty(Difficulty.Easy).marks(10).build();
        mcqQ.setId(1L);
        codingQ1 = Question.builder().type(QuestionType.CODING).topic("Arrays").difficulty(Difficulty.Easy).marks(10).build();
        codingQ1.setId(2L);
        codingQ2 = Question.builder().type(QuestionType.CODING).topic("Graphs").difficulty(Difficulty.Medium).marks(20).build();
        codingQ2.setId(3L);

        exam1 = Exam.builder().title("Exam 1").mode("both").duration(60)
            .mcqQuestionIds("[1]").codingQuestionIds("[2]").createdBy(ownerFaculty).build();
        ReflectionTestUtils.setField(exam1, "id", 1L);

        exam2 = Exam.builder().title("Exam 2").mode("coding").duration(60)
            .codingQuestionIds("[3]").createdBy(ownerFaculty).build();
        ReflectionTestUtils.setField(exam2, "id", 2L);

        hiddenExam = Exam.builder().title("Hidden Exam").mode("coding").duration(60)
            .codingQuestionIds("[2]").createdBy(otherFaculty).build();
        ReflectionTestUtils.setField(hiddenExam, "id", 3L);
    }

    @Test
    void emptyHistoryReturnsNullRatesAndNoRecommendations() {
        when(examResultRepository.findByStudentId(100L)).thenReturn(List.of());
        when(skillGapService.analyzeStudentSelf(student)).thenReturn(new SkillGapDto.StudentSkillReport());

        StudentReport report = service.getStudentReportSelf(student);
        assertEquals(0, report.getSummary().getExamsAnalyzed());
        assertNull(report.getSummary().getOverallPct());
        assertNull(report.getSummary().getMcqPct());
        assertNull(report.getSummary().getCodingPct());
        assertNull(report.getSummary().getTrendDeltaPct());
        assertEquals("INSUFFICIENT_DATA", report.getSummary().getTrendDirection());
        assertNull(report.getCodingPerformance().getAcceptanceRatePct());
        assertNull(report.getCodingPerformance().getTestCasePassRatePct());
        assertFalse(report.getDataQuality().isTrendAvailable());
        assertTrue(report.getRecommendations().isEmpty());
    }

    @Test
    void singleEligibleExamHasInsufficientTrendDataAndExcludesHiddenAndNotAttempted() {
        ExamResult visible = result(1L, exam1, student, 8, 6, 0, 0, 14, 20, 70.0, true, true, "B", LocalDateTime.of(2026, 12, 1, 10, 0));
        ExamResult hidden = result(2L, hiddenExam, student, 0, 10, 0, 0, 10, 10, 100.0, true, false, "A", LocalDateTime.of(2026, 12, 2, 10, 0));
        ExamResult notAttempted = result(3L, exam2, student, 0, 0, 0, 0, 0, 20, 0.0, false, true, "F", LocalDateTime.of(2026, 12, 3, 10, 0));
        notAttempted.setNotAttempted(true);

        AttemptCodeSubmission visibleSub = submission(1L, 10L, exam1, student, codingQ1, "python", "ACCEPTED", 10.0,
            "{\"passed\":2,\"total\":2,\"results\":[{\"hidden\":true,\"input\":\"SECRET_IN\",\"expectedOutput\":\"SECRET_EXP\",\"actualOutput\":\"SECRET_ACT\"}]}",
            LocalDateTime.of(2026, 12, 1, 10, 0));
        visibleSub.setSourceCode("TOP_SECRET_SOURCE_CODE");
        visibleSub.setCompileOutput("INTERNAL_COMPILER_MSG");
        AttemptCodeSubmission hiddenSub = submission(2L, 11L, hiddenExam, student, codingQ1, "java", "FAILED", 0.0,
            "{\"passed\":0,\"total\":2}", LocalDateTime.of(2026, 12, 2, 10, 0));

        when(examResultRepository.findByStudentId(100L)).thenReturn(List.of(visible, hidden, notAttempted));
        when(codeSubmissionRepository.findByAttemptStudentId(100L)).thenReturn(List.of(visibleSub, hiddenSub));
        when(questionRepository.findById(1L)).thenReturn(Optional.of(mcqQ));
        when(questionRepository.findById(2L)).thenReturn(Optional.of(codingQ1));
        when(skillGapService.analyzeStudentSelf(student)).thenReturn(new SkillGapDto.StudentSkillReport());

        StudentReport report = service.getStudentReportSelf(student);
        assertEquals(1, report.getSummary().getExamsAnalyzed());
        assertEquals(1, report.getDataQuality().getHiddenResultsExcluded());
        assertEquals("INSUFFICIENT_DATA", report.getSummary().getTrendDirection());
        assertFalse(report.getDataQuality().isTrendAvailable());
        assertEquals(80.0, report.getSummary().getMcqPct());
        assertEquals(60.0, report.getSummary().getCodingPct());
        assertNull(report.getSummary().getSqlPct());
        assertNull(report.getSummary().getWebPct());
        // Hidden exam submission excluded completely
        assertEquals(1, report.getCodingPerformance().getTotalSubmissions());
        assertEquals(100.0, report.getCodingPerformance().getAcceptanceRatePct());
        assertEquals(100.0, report.getCodingPerformance().getTestCasePassRatePct());

        // Strict privacy assertion on serialized JSON
        assertDoesNotThrow(() -> {
            String json = objectMapper.writeValueAsString(report);
            assertFalse(json.contains("TOP_SECRET_SOURCE_CODE"));
            assertFalse(json.contains("SECRET_IN"));
            assertFalse(json.contains("SECRET_EXP"));
            assertFalse(json.contains("SECRET_ACT"));
            assertFalse(json.contains("INTERNAL_COMPILER_MSG"));
            assertFalse(json.toLowerCase().contains("plagiarism"));
            assertFalse(json.toLowerCase().contains("jplag"));
        });
    }

    @Test
    void deduplicatesLatestResultAggregatesSectionsTrendLanguagesAndDifficulties() {
        LocalDateTime t1 = LocalDateTime.of(2026, 12, 1, 10, 0);
        LocalDateTime t2 = LocalDateTime.of(2026, 12, 1, 11, 0);
        LocalDateTime t3 = LocalDateTime.of(2026, 12, 5, 10, 0);

        ExamResult e1Old = result(1L, exam1, student, 2, 2, 0, 0, 4, 20, 20.0, false, true, "F", t1);
        ExamResult e1New = result(2L, exam1, student, 6, 4, 0, 0, 10, 20, 50.0, false, true, "D", t2);
        ExamResult e2 = result(3L, exam2, student, 0, 16, 0, 0, 16, 20, 80.0, true, true, "A", t3);

        AttemptCodeSubmission s1 = submission(1L, 10L, exam1, student, codingQ1, "python", "PARTIAL", 4.0,
            "{\"passed\":1,\"total\":2}", t2);
        AttemptCodeSubmission s2 = submission(2L, 11L, exam2, student, codingQ2, "python", "ACCEPTED", 16.0,
            "{\"passed\":4,\"total\":4}", t3);
        AttemptCodeSubmission sMissing = submission(3L, 11L, exam2, student, codingQ1, "java", "SUBMITTED", null,
            "not-valid-json", t3);

        SkillGapDto.StudentSkillReport mockSkill = new SkillGapDto.StudentSkillReport();
        SkillGapDto.TopicSkill weak = new SkillGapDto.TopicSkill();
        weak.topic = "Arrays";
        weak.questionsAttempted = 1;
        weak.earnedMarks = 4;
        weak.maxMarks = 10;
        weak.accuracyPct = 40.0;
        weak.examsCovered = 1;
        mockSkill.topics = List.of(weak);

        when(examResultRepository.findByStudentId(100L)).thenReturn(List.of(e1Old, e1New, e2));
        when(codeSubmissionRepository.findByAttemptStudentId(100L)).thenReturn(List.of(s1, s2, sMissing));
        when(questionRepository.findById(1L)).thenReturn(Optional.of(mcqQ));
        when(questionRepository.findById(2L)).thenReturn(Optional.of(codingQ1));
        when(questionRepository.findById(3L)).thenReturn(Optional.of(codingQ2));
        when(skillGapService.analyzeStudentSelf(student)).thenReturn(mockSkill);

        StudentReport report = service.getStudentReportSelf(student);
        assertEquals(2, report.getSummary().getExamsAnalyzed());
        assertEquals(1, report.getDataQuality().getDuplicateResultsIgnored());
        assertEquals(26, report.getSummary().getOverallEarnedMarks());
        assertEquals(40, report.getSummary().getOverallMaxMarks());
        assertEquals(65.0, report.getSummary().getOverallPct());
        assertEquals("IMPROVING", report.getSummary().getTrendDirection());
        assertEquals(30.0, report.getSummary().getTrendDeltaPct());
        assertTrue(report.getDataQuality().isTrendAvailable());
        assertEquals("Exam 2", report.getSummary().getBestExamTitle());
        assertEquals("Exam 1", report.getSummary().getLowestExamTitle());

        CodingPerformanceSummary coding = report.getCodingPerformance();
        assertEquals(3, coding.getTotalSubmissions());
        assertEquals(1, coding.getAcceptedCount());
        assertEquals(1, coding.getPartialCount());
        assertEquals(0, coding.getFailedCount());
        assertEquals(1, coding.getSubmittedOnlyCount());
        // Acceptance excludes SUBMITTED-only -> 1/2 = 50.0%
        assertEquals(50.0, coding.getAcceptanceRatePct());
        // Malformed testResultsJson ignored, not counted as 0 -> 5/6 = 83.3%
        assertEquals(2, coding.getSubmissionsWithTestCounts());
        assertEquals(83.3, coding.getTestCasePassRatePct());
        assertEquals(2, coding.getByLanguage().size());
        assertEquals(2, coding.getByDifficulty().size());

        // Recommendations cite rule-based source
        assertFalse(report.getRecommendations().isEmpty());
        assertTrue(report.getRecommendations().stream().allMatch(r -> "RULE_BASED".equals(r.getSource())));
    }

    @Test
    void enforcesRoleAndFacultyOwnershipAuthorization() {
        when(userRepository.findById(100L)).thenReturn(Optional.of(student));
        when(examRepository.findById(1L)).thenReturn(Optional.of(exam1));

        // Non-student cannot call self endpoint
        assertThrows(AccessDeniedException.class, () -> service.getStudentReportSelf(ownerFaculty));

        // Student cannot call staff endpoints
        assertThrows(AccessDeniedException.class, () -> service.getStudentReportForStaff(100L, student));
        assertThrows(AccessDeniedException.class, () -> service.getExamReportForStaff(1L, student));

        // Non-owner faculty denied on exam1
        assertThrows(AccessDeniedException.class, () -> service.getExamReportForStaff(1L, otherFaculty));

        // Non-owner faculty with zero results in their exams denied on student100
        ExamResult ownedByOther = result(1L, exam1, student, 8, 8, 0, 0, 16, 20, 80.0, true, true, "A", LocalDateTime.now());
        when(examResultRepository.findByStudentId(100L)).thenReturn(List.of(ownedByOther));
        assertThrows(AccessDeniedException.class, () -> service.getStudentReportForStaff(100L, otherFaculty));

        // SuperAdmin succeeds across ownership boundaries
        when(skillGapService.analyzeStudentForStaff(100L, superAdmin)).thenReturn(new SkillGapDto.StudentSkillReport());
        when(questionRepository.findById(1L)).thenReturn(Optional.of(mcqQ));
        when(questionRepository.findById(2L)).thenReturn(Optional.of(codingQ1));
        StudentReport adminView = service.getStudentReportForStaff(100L, superAdmin);
        assertEquals("ALL_EXAMS", adminView.getScope());
        assertEquals(1, adminView.getSummary().getExamsAnalyzed());
    }

    @Test
    void examReportAndStudentSummariesReuseSkillGapService() {
        ExamResult r1 = result(1L, exam1, student, 8, 8, 0, 0, 16, 20, 80.0, true, true, "A", LocalDateTime.now());
        SkillGapDto.ExamSkillReport examSkill = new SkillGapDto.ExamSkillReport();
        examSkill.examId = 1L;
        examSkill.examTitle = "Exam 1";
        examSkill.topics = List.of();

        SkillGapDto.StudentSkillSummary ss = new SkillGapDto.StudentSkillSummary();
        ss.studentId = 100L;
        ss.studentName = "Alice Student";
        ss.weakestTopic = "Arrays";
        ss.weakestAccuracyPct = 60.0;
        ss.level = "Developing";

        AttemptCodeSubmission sub = submission(1L, 10L, exam1, student, codingQ1, "python", "ACCEPTED", 8.0, "{\"passed\":2,\"total\":2}", LocalDateTime.now());

        when(examRepository.findById(1L)).thenReturn(Optional.of(exam1));
        when(examResultRepository.findByExamId(1L)).thenReturn(List.of(r1));
        when(codeSubmissionRepository.findByAttemptExamId(1L)).thenReturn(List.of(sub));
        when(skillGapService.analyzeExamForStaff(1L, ownerFaculty)).thenReturn(examSkill);
        when(skillGapService.analyzeExamStudentsForStaff(1L, ownerFaculty)).thenReturn(List.of(ss));
        when(questionRepository.findById(1L)).thenReturn(Optional.of(mcqQ));
        when(questionRepository.findById(2L)).thenReturn(Optional.of(codingQ1));

        ExamReport examReport = service.getExamReportForStaff(1L, ownerFaculty);
        assertEquals(1, examReport.getStudentsAnalyzed());
        assertEquals(100.0, examReport.getPassRatePct());
        assertEquals(80.0, examReport.getMcqSectionPct());
        assertEquals(80.0, examReport.getCodingSectionPct());
        assertEquals(100.0, examReport.getCodingPerformance().getAcceptanceRatePct());

        List<StudentSummaryRow> rows = service.getExamStudentSummariesForStaff(1L, ownerFaculty);
        assertEquals(1, rows.size());
        assertEquals("Arrays", rows.get(0).getWeakestTopic());
        assertEquals(100.0, rows.get(0).getCodingAcceptanceRatePct());
    }

    // ---------- Helpers ----------

    private ExamResult result(Long id, Exam exam, User stu, int mcq, int code, int sql, int web,
                              int total, int max, double pct, boolean passed, boolean showResult,
                              String grade, LocalDateTime submittedAt) {
        ExamResult r = ExamResult.builder()
            .exam(exam).student(stu).examTitle(exam.getTitle()).mode(exam.getMode())
            .mcqScore(mcq).codingScore(code).sqlScore(sql).webScore(web)
            .totalScore(total).maxScore(max).percentage(pct)
            .passed(passed).showResult(showResult).grade(grade)
            .build();
        ReflectionTestUtils.setField(r, "id", id);
        ReflectionTestUtils.setField(r, "submittedAt", submittedAt);
        return r;
    }

    private AttemptCodeSubmission submission(Long id, Long attemptId, Exam exam, User stu, Question q,
                                             String lang, String status, Double score,
                                             String testResultsJson, LocalDateTime submittedAt) {
        ExamAttempt attempt = new ExamAttempt();
        attempt.setId(attemptId);
        attempt.setExam(exam);
        attempt.setStudent(stu);

        AttemptCodeSubmission sub = new AttemptCodeSubmission();
        sub.setId(id);
        sub.setAttempt(attempt);
        sub.setQuestion(q);
        sub.setLanguage(lang);
        sub.setStatus(status);
        sub.setScoreObtained(score);
        sub.setTestResultsJson(testResultsJson);
        sub.setSubmitted(true);
        sub.setSubmittedAt(submittedAt);
        return sub;
    }
}
