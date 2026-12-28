package com.testnexus.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.testnexus.controller.SkillGapController;
import com.testnexus.dto.SkillGapDto;
import com.testnexus.entity.*;
import com.testnexus.entity.Question.Difficulty;
import com.testnexus.entity.Question.QuestionType;
import com.testnexus.entity.User.Role;
import com.testnexus.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;

import java.lang.reflect.Field;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SkillGapServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Mock private ExamResultRepository examResultRepository;
    @Mock private ExamRepository examRepository;
    @Mock private UserRepository userRepository;
    @Mock private QuestionRepository questionRepository;
    @Mock private QuestionOptionRepository questionOptionRepository;
    @Mock private QuestionTagRepository questionTagRepository;
    @Mock private AttemptCodeSubmissionRepository codeSubmissionRepository;

    private SkillGapService service;
    private User student;
    private User facultyA;
    private User facultyB;
    private User superAdmin;

    @BeforeEach
    void setUp() {
        service = new SkillGapService(
                examResultRepository, examRepository, userRepository,
                questionRepository, questionOptionRepository, questionTagRepository,
                codeSubmissionRepository, objectMapper);
        student = User.builder().id(10L).name("Alice").role(Role.ROLE_STUDENT).build();
        facultyA = User.builder().id(20L).name("Faculty A").role(Role.ROLE_FACULTY).build();
        facultyB = User.builder().id(21L).name("Faculty B").role(Role.ROLE_FACULTY).build();
        superAdmin = User.builder().id(30L).name("Head Admin").role(Role.ROLE_SUPERADMIN).build();
    }

    private void setId(Object target, Long id) throws Exception {
        Field f = target.getClass().getDeclaredField("id");
        f.setAccessible(true);
        f.set(target, id);
    }

    private Question makeQuestion(Long id, QuestionType type, String topic, Difficulty diff, int marks) {
        Question q = Question.builder().type(type).topic(topic).difficulty(diff).marks(marks).build();
        q.setId(id);
        return q;
    }

    private QuestionOption opt(boolean correct) {
        QuestionOption o = new QuestionOption();
        o.setCorrect(correct);
        return o;
    }

    private QuestionTag tag(Question q, String name) {
        QuestionTag t = new QuestionTag();
        t.setQuestion(q);
        t.setTag(name);
        return t;
    }

    @Test
    void analyzeStudentSelf_coversAllQuestionTypes_thresholds_tags_andSkipsMissingScores() throws Exception {
        Exam exam = Exam.builder().title("Full Assessment").mode("all").createdBy(facultyA)
                .mcqQuestionIds("[1]")
                .codingQuestionIds("[2, 5]") // 5 lacks reliable score -> must be skipped, not zeroed
                .sqlQuestionIds("[3]")
                .webDevQuestionIds("[4]")
                .randomizeOpts(false).showResult(true).build();
        setId(exam, 100L);

        Question qMcq = makeQuestion(1L, QuestionType.MCQ, "Arrays", Difficulty.Easy, 4);        // 4/4 = 100% Strong
        Question qCode = makeQuestion(2L, QuestionType.CODING, "arrays", Difficulty.Hard, 10);  // 6/10 -> combined Arrays: 10/14 = 71.4% Developing
        Question qSql = makeQuestion(3L, QuestionType.SQL, "SQL Joins", Difficulty.Medium, 10); // 4/10 = 40% Needs Improvement
        Question qWeb = makeQuestion(4L, QuestionType.WEBDEV, "HTML/CSS", Difficulty.Easy, 5);  // 5/5 = 100% Strong
        Question qMissing = makeQuestion(5L, QuestionType.CODING, "Graphs", Difficulty.Hard, 20); // missing -> excluded!

        ExamResult result = ExamResult.builder()
                .exam(exam).student(student).examTitle("Full Assessment").showResult(true).notAttempted(false)
                .mcqAnswersSnapshot("{\"1\": 1}")
                .answerSnapshot("""
                        {"executionDetails": {
                          "3": {"matchedRows": 2, "totalRows": 5},
                          "4": {"hasContent": true}
                        }}""")
                .build();

        ExamAttempt attempt = new ExamAttempt();
        attempt.setId(50L); attempt.setExam(exam); attempt.setStudent(student);
        AttemptCodeSubmission codeSub = new AttemptCodeSubmission();
        codeSub.setAttempt(attempt); codeSub.setQuestion(qCode); codeSub.setScoreObtained(6.0);

        when(examResultRepository.findByStudentId(10L)).thenReturn(List.of(result));
        when(codeSubmissionRepository.findByAttemptStudentId(10L)).thenReturn(List.of(codeSub));
        when(questionRepository.findById(1L)).thenReturn(Optional.of(qMcq));
        when(questionRepository.findById(2L)).thenReturn(Optional.of(qCode));
        when(questionRepository.findById(3L)).thenReturn(Optional.of(qSql));
        when(questionRepository.findById(4L)).thenReturn(Optional.of(qWeb));
        when(questionRepository.findById(5L)).thenReturn(Optional.of(qMissing));
        when(questionOptionRepository.findByQuestionIdOrderById(1L)).thenReturn(List.of(opt(false), opt(true)));
        when(questionTagRepository.findByQuestionId(2L)).thenReturn(List.of(tag(qCode, "HashMap")));

        SkillGapDto.StudentSkillReport report = service.analyzeStudentSelf(student);

        assertEquals(1, report.examsAnalyzed);
        assertEquals(1, report.unscorableQuestionsSkipped); // Graphs coding Q5 excluded
        assertEquals(19.0, report.totalEarnedMarks);
        assertEquals(29.0, report.totalMaxMarks);
        assertEquals(65.5, report.overallAccuracyPct);
        assertEquals(3, report.topics.size()); // Arrays (merged case-insensitively), SQL Joins, HTML/CSS
        assertTrue(report.topics.stream().noneMatch(t -> t.topic.equalsIgnoreCase("Graphs")));

        // Verify classifications
        assertEquals(1, report.strongTopics.size());
        assertEquals("HTML/CSS", report.strongTopics.get(0).topic);
        assertEquals(1, report.developingTopics.size());
        assertEquals("Arrays", report.developingTopics.get(0).topic);
        assertEquals(71.4, report.developingTopics.get(0).accuracyPct);
        assertEquals(1, report.needsImprovementTopics.size());
        assertEquals("SQL Joins", report.needsImprovementTopics.get(0).topic);
        assertEquals(40.0, report.needsImprovementTopics.get(0).accuracyPct);

        // Verify tags & all 4 question types captured
        assertEquals(1, report.tags.size());
        assertEquals("HashMap", report.tags.get(0).tag);
        assertEquals(4, report.questionTypes.size());
        assertTrue(report.dataNotes.stream().anyMatch(n -> n.contains("Web Development")));
        assertTrue(report.dataNotes.stream().anyMatch(n -> n.contains("excluded")));
    }

    @Test
    void analyzeStudentSelf_handlesEmptyHistoryAndExcludesHiddenAndNotAttempted() {
        Exam exam = Exam.builder().title("Hidden").createdBy(facultyA).build();
        ExamResult hidden = ExamResult.builder().exam(exam).student(student).showResult(false).notAttempted(false).build();
        ExamResult skipped = ExamResult.builder().exam(exam).student(student).showResult(true).notAttempted(true).build();
        when(examResultRepository.findByStudentId(10L)).thenReturn(List.of(hidden, skipped));

        SkillGapDto.StudentSkillReport report = service.analyzeStudentSelf(student);
        assertEquals(0, report.examsAnalyzed);
        assertEquals(1, report.hiddenResultsExcluded);
        assertNull(report.overallAccuracyPct);
        assertNull(report.overallDifficultyWeightedPct);
        assertTrue(report.topics.isEmpty());
    }

    @Test
    void analyzeStudentForStaff_scopesFacultyToOwnExams_andDeniesStudents() throws Exception {
        Exam examA = Exam.builder().title("Exam A").mode("mcq").createdBy(facultyA).mcqQuestionIds("[1]").build();
        setId(examA, 1L);
        Exam examB = Exam.builder().title("Exam B").mode("mcq").createdBy(facultyB).mcqQuestionIds("[2]").build();
        setId(examB, 2L);

        Question q1 = makeQuestion(1L, QuestionType.MCQ, "OOP", Difficulty.Easy, 10);
        Question q2 = makeQuestion(2L, QuestionType.MCQ, "DBMS", Difficulty.Medium, 10);
        ExamResult rA = ExamResult.builder().exam(examA).student(student).mcqAnswersSnapshot("{\"1\":0}").showResult(false).build();
        ExamResult rB = ExamResult.builder().exam(examB).student(student).mcqAnswersSnapshot("{\"2\":0}").showResult(true).build();

        when(userRepository.findById(10L)).thenReturn(Optional.of(student));
        when(examResultRepository.findByStudentId(10L)).thenReturn(List.of(rA, rB));
        when(questionRepository.findById(1L)).thenReturn(Optional.of(q1));
        when(questionRepository.findById(2L)).thenReturn(Optional.of(q2));
        when(questionOptionRepository.findByQuestionIdOrderById(1L)).thenReturn(List.of(opt(true)));
        when(questionOptionRepository.findByQuestionIdOrderById(2L)).thenReturn(List.of(opt(false), opt(true)));

        // Student cannot access staff method
        assertThrows(AccessDeniedException.class, () -> service.analyzeStudentForStaff(10L, student));

        // Faculty A sees only Exam A (OOP)
        SkillGapDto.StudentSkillReport facReport = service.analyzeStudentForStaff(10L, facultyA);
        assertEquals("FACULTY_EXAMS", facReport.scope);
        assertEquals(1, facReport.examsAnalyzed);
        assertEquals("OOP", facReport.topics.get(0).topic);
        assertEquals(100.0, facReport.overallAccuracyPct);

        // SuperAdmin sees both Exam A & Exam B (OOP + DBMS)
        SkillGapDto.StudentSkillReport adminReport = service.analyzeStudentForStaff(10L, superAdmin);
        assertEquals("ALL_EXAMS", adminReport.scope);
        assertEquals(2, adminReport.examsAnalyzed);
        assertEquals(50.0, adminReport.overallAccuracyPct);
    }

    @Test
    void analyzeExamForStaff_computesClassTopicAccuracy_andChecksOwnership() throws Exception {
        Exam exam = Exam.builder().title("Midterm").mode("coding").createdBy(facultyA).codingQuestionIds("[10]").build();
        setId(exam, 55L);
        Question q = makeQuestion(10L, QuestionType.CODING, "Recursion", Difficulty.Medium, 10);
        User s2 = User.builder().id(11L).name("Bob").role(Role.ROLE_STUDENT).build();

        ExamResult r1 = ExamResult.builder().exam(exam).student(student)
                .answerSnapshot("{\"executionDetails\":{\"10\":{\"passed\":2,\"total\":4}}}").build();
        ExamResult r2 = ExamResult.builder().exam(exam).student(s2)
                .answerSnapshot("{\"executionDetails\":{\"10\":{\"passed\":4,\"total\":4}}}").build();

        when(examRepository.findById(55L)).thenReturn(Optional.of(exam));
        when(examResultRepository.findByExamId(55L)).thenReturn(List.of(r1, r2));
        when(codeSubmissionRepository.findByAttemptExamId(55L)).thenReturn(List.of());
        when(questionRepository.findById(10L)).thenReturn(Optional.of(q));

        assertThrows(AccessDeniedException.class, () -> service.analyzeExamForStaff(55L, facultyB));
        assertThrows(AccessDeniedException.class, () -> service.analyzeExamForStaff(55L, student));

        SkillGapDto.ExamSkillReport report = service.analyzeExamForStaff(55L, facultyA);
        assertEquals(2, report.studentsAnalyzed);
        assertEquals(15.0, report.totalEarnedMarks);
        assertEquals(20.0, report.totalMaxMarks);
        assertEquals(75.0, report.classAccuracyPct);
        assertEquals(1, report.strongTopics.size());
        assertEquals(1, report.strongTopics.get(0).examsCovered);
    }

    @Test
    void topicTrend_detectsImprovementAcrossMultipleExams() throws Exception {
        Exam e1 = Exam.builder().title("Quiz 1").mode("mcq").createdBy(facultyA).mcqQuestionIds("[1]").build();
        setId(e1, 1L);
        Exam e2 = Exam.builder().title("Quiz 2").mode("mcq").createdBy(facultyA).mcqQuestionIds("[2]").build();
        setId(e2, 2L);
        Question q1 = makeQuestion(1L, QuestionType.MCQ, "Sorting", Difficulty.Easy, 10);
        Question q2 = makeQuestion(2L, QuestionType.MCQ, "Sorting", Difficulty.Medium, 10);

        ExamResult r1 = ExamResult.builder().exam(e1).student(student).showResult(true).mcqAnswersSnapshot("{\"1\":0}").build();
        ExamResult r2 = ExamResult.builder().exam(e2).student(student).showResult(true).mcqAnswersSnapshot("{\"2\":1}").build();
        Field subAt = ExamResult.class.getDeclaredField("submittedAt");
        subAt.setAccessible(true);
        subAt.set(r1, LocalDateTime.now().minusDays(7));
        subAt.set(r2, LocalDateTime.now());

        when(examResultRepository.findByStudentId(10L)).thenReturn(List.of(r2, r1));
        when(codeSubmissionRepository.findByAttemptStudentId(10L)).thenReturn(List.of());
        when(questionRepository.findById(1L)).thenReturn(Optional.of(q1));
        when(questionRepository.findById(2L)).thenReturn(Optional.of(q2));
        when(questionOptionRepository.findByQuestionIdOrderById(1L)).thenReturn(List.of(opt(false), opt(true)));
        when(questionOptionRepository.findByQuestionIdOrderById(2L)).thenReturn(List.of(opt(false), opt(true)));

        SkillGapDto.StudentSkillReport report = service.analyzeStudentSelf(student);
        SkillGapDto.TopicSkill sorting = report.topics.get(0);
        assertEquals(2, sorting.examsCovered);
        assertEquals(50.0, sorting.accuracyPct);
        assertEquals("Developing", sorting.level);
        assertEquals("IMPROVING", sorting.trend);
        assertEquals(2, sorting.history.size());
    }

    @Test
    void controllerPreAuthorize_enforcesRoles() throws Exception {
        assertEquals("hasAuthority('ROLE_STUDENT')",
                SkillGapController.class.getMethod("mySkills", User.class).getAnnotation(PreAuthorize.class).value());
        assertEquals("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')",
                SkillGapController.class.getMethod("studentSkills", Long.class, User.class).getAnnotation(PreAuthorize.class).value());
        assertEquals("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')",
                SkillGapController.class.getMethod("examSkills", Long.class, User.class).getAnnotation(PreAuthorize.class).value());
        assertEquals("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')",
                SkillGapController.class.getMethod("examStudentSkills", Long.class, User.class).getAnnotation(PreAuthorize.class).value());
    }

    @Test
    void analyzeExamStudentsForStaff_returnsSummariesSortedWeakestFirst_andDeniesUnauthorized() throws Exception {
        Exam exam = Exam.builder().title("Midterm").mode("coding").createdBy(facultyA).codingQuestionIds("[10]").build();
        setId(exam, 70L);
        Question q = makeQuestion(10L, QuestionType.CODING, "Trees", Difficulty.Medium, 10);
        User s2 = User.builder().id(11L).name("Bob").role(Role.ROLE_STUDENT).build();

        ExamResult rStrong = ExamResult.builder().exam(exam).student(s2)
                .answerSnapshot("{\"executionDetails\":{\"10\":{\"passed\":4,\"total\":4}}}").build();
        ExamResult rWeak = ExamResult.builder().exam(exam).student(student)
                .answerSnapshot("{\"executionDetails\":{\"10\":{\"passed\":1,\"total\":4}}}").build();

        when(examRepository.findById(70L)).thenReturn(Optional.of(exam));
        when(examResultRepository.findByExamId(70L)).thenReturn(List.of(rStrong, rWeak));
        when(codeSubmissionRepository.findByAttemptExamId(70L)).thenReturn(List.of());
        when(questionRepository.findById(10L)).thenReturn(Optional.of(q));

        assertThrows(AccessDeniedException.class, () -> service.analyzeExamStudentsForStaff(70L, facultyB));
        assertThrows(AccessDeniedException.class, () -> service.analyzeExamStudentsForStaff(70L, student));

        List<SkillGapDto.StudentSkillSummary> list = service.analyzeExamStudentsForStaff(70L, facultyA);
        assertEquals(2, list.size());
        // Sorted weakest-first
        assertEquals("Alice", list.get(0).studentName);
        assertEquals(30.0, list.get(0).overallAccuracyPct);
        assertEquals("Needs Improvement", list.get(0).level);
        assertEquals("Trees", list.get(0).weakestTopic);
        assertEquals("Bob", list.get(1).studentName);
        assertEquals(100.0, list.get(1).overallAccuracyPct);
        assertEquals("Strong", list.get(1).level);
    }

    @Test
    void analyzeStudentForStaff_deniesFacultyWhenStudentHasNoResultsInFacultyExams() {
        User unrelatedStudent = User.builder().id(99L).name("Unrelated").role(Role.ROLE_STUDENT).build();
        when(userRepository.findById(99L)).thenReturn(Optional.of(unrelatedStudent));
        when(examResultRepository.findByStudentId(99L)).thenReturn(List.of());

        assertThrows(AccessDeniedException.class, () -> service.analyzeStudentForStaff(99L, facultyA));
        // SuperAdmin can still query empty history safely
        SkillGapDto.StudentSkillReport adminReport = service.analyzeStudentForStaff(99L, superAdmin);
        assertEquals(0, adminReport.examsAnalyzed);
        assertEquals("ALL_EXAMS", adminReport.scope);
    }

    @Test
    void deduplicatesQuestionIdsAndDuplicateExamResults_keepingLatest() throws Exception {
        Exam exam = Exam.builder().title("Quiz").mode("mcq").createdBy(facultyA)
                .mcqQuestionIds("[1, 1]").showResult(true).build();
        setId(exam, 88L);
        Question q = makeQuestion(1L, QuestionType.MCQ, "Stacks", Difficulty.Easy, 10);

        ExamResult older = ExamResult.builder().exam(exam).student(student).showResult(true)
                .mcqAnswersSnapshot("{\"1\":0}").build();
        ExamResult newer = ExamResult.builder().exam(exam).student(student).showResult(true)
                .mcqAnswersSnapshot("{\"1\":1}").build();
        Field subAt = ExamResult.class.getDeclaredField("submittedAt");
        subAt.setAccessible(true);
        subAt.set(older, LocalDateTime.now().minusDays(2));
        subAt.set(newer, LocalDateTime.now());

        when(examResultRepository.findByStudentId(10L)).thenReturn(List.of(older, newer));
        when(codeSubmissionRepository.findByAttemptStudentId(10L)).thenReturn(List.of());
        when(questionRepository.findById(1L)).thenReturn(Optional.of(q));
        when(questionOptionRepository.findByQuestionIdOrderById(1L)).thenReturn(List.of(opt(false), opt(true)));

        SkillGapDto.StudentSkillReport report = service.analyzeStudentSelf(student);
        assertEquals(1, report.examsAnalyzed);
        assertEquals(10.0, report.totalEarnedMarks);
        assertEquals(10.0, report.totalMaxMarks);
        assertEquals(100.0, report.overallAccuracyPct);
    }

    @Test
    void mcqWithoutCorrectOption_isSkippedAsUnscorableRatherThanZero() throws Exception {
        Exam exam = Exam.builder().title("Broken MCQ").mode("mcq").createdBy(facultyA)
                .mcqQuestionIds("[5]").showResult(true).build();
        setId(exam, 91L);
        Question q = makeQuestion(5L, QuestionType.MCQ, "Queues", Difficulty.Easy, 10);
        ExamResult r = ExamResult.builder().exam(exam).student(student).showResult(true)
                .mcqAnswersSnapshot("{\"5\":0}").build();

        when(examResultRepository.findByStudentId(10L)).thenReturn(List.of(r));
        when(codeSubmissionRepository.findByAttemptStudentId(10L)).thenReturn(List.of());
        when(questionRepository.findById(5L)).thenReturn(Optional.of(q));
        when(questionOptionRepository.findByQuestionIdOrderById(5L)).thenReturn(List.of(opt(false), opt(false)));

        SkillGapDto.StudentSkillReport report = service.analyzeStudentSelf(student);
        assertEquals(1, report.unscorableQuestionsSkipped);
        assertNull(report.overallAccuracyPct);
        assertTrue(report.topics.isEmpty());
    }

    @Test
    void analyzeExamStudentsForStaff_reusesSharedQuestionCacheAcrossStudents() throws Exception {
        Exam exam = Exam.builder().title("Cache Test").mode("coding").createdBy(facultyA).codingQuestionIds("[10]").build();
        setId(exam, 92L);
        Question q = makeQuestion(10L, QuestionType.CODING, "Graphs", Difficulty.Hard, 10);
        User s2 = User.builder().id(11L).name("Bob").role(Role.ROLE_STUDENT).build();
        User s3 = User.builder().id(12L).name("Carol").role(Role.ROLE_STUDENT).build();

        ExamResult r1 = ExamResult.builder().exam(exam).student(student)
                .answerSnapshot("{\"executionDetails\":{\"10\":{\"passed\":1,\"total\":2}}}").build();
        ExamResult r2 = ExamResult.builder().exam(exam).student(s2)
                .answerSnapshot("{\"executionDetails\":{\"10\":{\"passed\":2,\"total\":2}}}").build();
        ExamResult r3 = ExamResult.builder().exam(exam).student(s3)
                .answerSnapshot("{\"executionDetails\":{\"10\":{\"passed\":0,\"total\":2}}}").build();

        when(examRepository.findById(92L)).thenReturn(Optional.of(exam));
        when(examResultRepository.findByExamId(92L)).thenReturn(List.of(r1, r2, r3));
        when(codeSubmissionRepository.findByAttemptExamId(92L)).thenReturn(List.of());
        when(questionRepository.findById(10L)).thenReturn(Optional.of(q));

        List<SkillGapDto.StudentSkillSummary> list = service.analyzeExamStudentsForStaff(92L, facultyA);
        assertEquals(3, list.size());
        // Must hit DB only ONCE for question 10 across all 3 students
        verify(questionRepository, times(1)).findById(10L);
    }

    @Test
    void classifyThresholds_matchSpecExactly() {
        assertEquals("Strong", SkillGapService.classifyLevel(75.0));
        assertEquals("Strong", SkillGapService.classifyLevel(100.0));
        assertEquals("Developing", SkillGapService.classifyLevel(74.9));
        assertEquals("Developing", SkillGapService.classifyLevel(50.0));
        assertEquals("Needs Improvement", SkillGapService.classifyLevel(49.9));
        assertEquals("Needs Improvement", SkillGapService.classifyLevel(0.0));
    }
}
