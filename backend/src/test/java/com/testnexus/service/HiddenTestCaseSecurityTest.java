package com.testnexus.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.testnexus.dto.ExamDto;
import com.testnexus.dto.QuestionDto;
import com.testnexus.dto.ResultDto;
import com.testnexus.entity.Exam;
import com.testnexus.entity.Exam.ExamStatus;
import com.testnexus.entity.ExamResult;
import com.testnexus.entity.Question;
import com.testnexus.entity.Question.Difficulty;
import com.testnexus.entity.Question.QuestionType;
import com.testnexus.entity.QuestionTestCase;
import com.testnexus.entity.User;
import com.testnexus.repository.*;
import com.testnexus.websocket.ExamTimerStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.reactive.function.client.WebClient;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class HiddenTestCaseSecurityTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Mock private QuestionRepository questionRepository;
    @Mock private QuestionOptionRepository questionOptionRepository;
    @Mock private QuestionTagRepository questionTagRepository;
    @Mock private QuestionExampleRepository questionExampleRepository;
    @Mock private QuestionConstraintRepository questionConstraintRepository;
    @Mock private QuestionTestCaseRepository questionTestCaseRepository;
    @Mock private CodingMetadataRepository codingMetadataRepository;
    @Mock private SqlMetadataRepository sqlMetadataRepository;
    @Mock private WebMetadataRepository webMetadataRepository;
    @Mock private ExamResultRepository examResultRepository;
    @Mock private ExamAttemptRepository examAttemptRepository;
    @Mock private ExamRepository examRepository;
    @Mock private ActivityLogRepository activityLogRepository;
    @Mock private GradingService gradingService;
    @Mock private CodeSubmissionService codeSubmissionService;
    @Mock private ExamTimerStore examTimerStore;
    @Mock private AuditLogService auditLogService;

    private QuestionService questionService;
    private ResultService resultService;
    private ExamService examService;

    @BeforeEach
    void setUp() {
        questionService = new QuestionService(
                questionRepository, questionOptionRepository, questionTagRepository,
                questionExampleRepository, questionConstraintRepository, questionTestCaseRepository,
                codingMetadataRepository, sqlMetadataRepository, webMetadataRepository, objectMapper);
        resultService = new ResultService(examResultRepository, objectMapper);
        examService = new ExamService(
                examRepository, questionRepository, examResultRepository, examAttemptRepository,
                activityLogRepository, questionService, gradingService, codeSubmissionService,
                examTimerStore, objectMapper, auditLogService);
    }

    private QuestionTestCase tc(String inp, String exp, boolean hidden, int sortOrder) {
        QuestionTestCase tc = new QuestionTestCase();
        tc.setInputText(inp);
        tc.setExpectedOutput(exp);
        tc.setHidden(hidden);
        tc.setSortOrder(sortOrder);
        tc.setWeight(1.0);
        return tc;
    }

    @Test
    void stripForStudent_removesHiddenCodingTestCasesAndKeepsPublicOnes() {
        Question coding = Question.builder()
                .type(QuestionType.CODING).topic("Arrays").difficulty(Difficulty.Medium).marks(10)
                .title("Two Sum").problemStatement("Find two numbers").build();
        coding.setId(42L);

        List<QuestionTestCase> dbCases = List.of(
                tc("secret_in_0", "secret_out_0", true, 0),
                tc("public_in_1", "public_out_1", false, 1),
                tc("secret_in_2", "secret_out_2", true, 2),
                tc("public_in_3", "public_out_3", false, 3)
        );
        when(questionTagRepository.findByQuestionId(42L)).thenReturn(List.of());
        when(questionExampleRepository.findByQuestionIdOrderBySortOrder(42L)).thenReturn(List.of());
        when(questionConstraintRepository.findByQuestionIdOrderBySortOrder(42L)).thenReturn(List.of());
        when(questionTestCaseRepository.findByQuestionIdOrderBySortOrder(42L)).thenReturn(dbCases);
        when(codingMetadataRepository.findByQuestionId(42L)).thenReturn(Optional.empty());

        // Faculty retains all test cases (public + hidden)
        QuestionDto.Response facultyView = questionService.toResponseWithDetails(coding);
        assertEquals(4, facultyView.getTestCases().size());

        // Student receives only public test cases
        QuestionDto.Response studentView = questionService.toStudentResponse(coding);
        assertEquals(2, studentView.getTestCases().size());
        for (JsonNode node : studentView.getTestCases()) {
            assertFalse(node.path("hidden").asBoolean(false));
            assertFalse(node.path("inp").asText().contains("secret"));
            assertFalse(node.path("exp").asText().contains("secret"));
        }
        assertEquals("public_in_1", studentView.getTestCases().get(0).path("inp").asText());
        assertEquals("public_in_3", studentView.getTestCases().get(1).path("inp").asText());
    }

    @Test
    void stripForStudent_clearsMcqCorrectIndexAndHandlesNullSafely() {
        assertNull(questionService.stripForStudent(null));
        QuestionDto.Response mcq = QuestionDto.Response.builder()
                .id(1L).type(QuestionType.MCQ).correctIndex(2).build();
        QuestionDto.Response stripped = questionService.stripForStudent(mcq);
        assertNull(stripped.getCorrectIndex());
    }

    @Test
    void judge0RunCode_excludesHiddenTestCases_whileGradingIncludesAll() {
        Question coding = Question.builder()
                .type(QuestionType.CODING).topic("Strings").difficulty(Difficulty.Easy).marks(10)
                .title("Reverse").problemStatement("Reverse a string").build();
        coding.setId(99L);
        coding.setTestCases(List.of(
                tc("hidden_first", "tsrif_neddih", true, 0),
                tc("abc", "cba", false, 1),
                tc("hidden_last", "tsal_neddih", true, 2)
        ));
        when(questionRepository.findById(99L)).thenReturn(Optional.of(coding));

        List<String> executedInputs = new ArrayList<>();
        Judge0Service service = new Judge0Service(WebClient.builder(), questionRepository) {
            @Override
            protected TestResult submitAndPoll(String sourceCode, int languageId, String input, String expectedOutput) {
                executedInputs.add(input);
                return new TestResult(true, input, expectedOutput, expectedOutput, null, 3, "Accepted", false);
            }
        };

        // Student runCode: executes and returns ONLY public test cases
        Judge0Service.JudgeResponse studentRun = service.runCode(99L, "print()", 71);
        assertEquals(List.of("abc"), executedInputs);
        assertEquals(1, studentRun.total());
        assertEquals(1, studentRun.passed());
        assertEquals(1, studentRun.results().size());
        assertFalse(studentRun.results().get(0).hidden());
        assertEquals("abc", studentRun.results().get(0).input());

        // Grading runCodeForGrading: executes ALL test cases in sortOrder
        executedInputs.clear();
        Judge0Service.JudgeResponse gradingRun = service.runCodeForGrading(99L, "print()", 71);
        assertEquals(List.of("hidden_first", "abc", "hidden_last"), executedInputs);
        assertEquals(3, gradingRun.total());
        assertEquals(3, gradingRun.passed());
        assertEquals(3, gradingRun.results().size());
        assertTrue(gradingRun.results().get(0).hidden());
        assertFalse(gradingRun.results().get(1).hidden());
        assertTrue(gradingRun.results().get(2).hidden());
    }

    @Test
    void judge0RunCode_returnsErrorWhenOnlyHiddenTestCasesExist() {
        Question coding = Question.builder()
                .type(QuestionType.CODING).topic("DP").difficulty(Difficulty.Hard).marks(20).build();
        coding.setId(77L);
        coding.setTestCases(List.of(tc("secret", "42", true, 0)));
        when(questionRepository.findById(77L)).thenReturn(Optional.of(coding));

        Judge0Service service = new Judge0Service(WebClient.builder(), questionRepository) {
            @Override
            protected TestResult submitAndPoll(String sourceCode, int languageId, String input, String expectedOutput) {
                fail("Hidden test case must not be executed by student runCode()");
                return null;
            }
        };

        Judge0Service.JudgeResponse resp = service.runCode(77L, "print(42)", 71);
        assertEquals(0, resp.total());
        assertEquals(0, resp.passed());
        assertTrue(resp.results().isEmpty());
        assertNotNull(resp.error());
    }

    @Test
    void resultService_sanitizesHiddenTestResultsForStudents_andPreservesForStaff() throws Exception {
        String snapshot = """
                {
                  "codeState": {"42": {"python": "print(1)"}},
                  "executionDetails": {
                    "42": {
                      "passed": 1,
                      "total": 2,
                      "results": [
                        {"passed": true, "input": "pub_in", "expectedOutput": "pub_out", "actualOutput": "pub_out", "error": null, "hidden": false},
                        {"passed": false, "input": "secret_in", "expectedOutput": "secret_exp", "actualOutput": "secret_act", "error": "Wrong Answer", "hidden": true}
                      ]
                    }
                  }
                }
                """;
        Exam exam = Exam.builder().title("Midterm").mode("coding").duration(60).build();
        User student = User.builder().id(10L).name("Alice").role(User.Role.ROLE_STUDENT).build();
        ExamResult result = ExamResult.builder().exam(exam).student(student).answerSnapshot(snapshot).build();
        when(examResultRepository.findByStudentId(10L)).thenReturn(List.of(result));
        when(examResultRepository.findByExamId(1L)).thenReturn(List.of(result));

        // Student view strips hidden test entry but keeps passed/total and public result
        List<ResultDto.Response> studentResults = resultService.getMyResults(10L);
        String sanitized = studentResults.get(0).getAnswerSnapshot();
        assertNotNull(sanitized);
        assertFalse(sanitized.contains("secret_in"));
        assertFalse(sanitized.contains("secret_exp"));
        assertFalse(sanitized.contains("secret_act"));
        JsonNode detail = objectMapper.readTree(sanitized).path("executionDetails").path("42");
        assertEquals(1, detail.path("passed").asInt());
        assertEquals(2, detail.path("total").asInt());
        assertEquals(1, detail.path("results").size());
        assertEquals("pub_in", detail.path("results").get(0).path("input").asText());

        // Staff view preserves full details including hidden test cases
        List<ResultDto.Response> staffResults = resultService.getResultsForExam(1L);
        assertTrue(staffResults.get(0).getAnswerSnapshot().contains("secret_in"));

        // Malformed JSON fails closed for students
        assertNull(resultService.sanitizeAnswerSnapshotForStudent("{not-valid-json"));
    }

    @Test
    void examService_getActiveForStudent_stripsHiddenTestCases() {
        Exam exam = Exam.builder()
                .title("Live Coding").mode("coding").duration(60)
                .status(ExamStatus.PUBLISHED)
                .startTime(LocalDateTime.now().minusMinutes(10))
                .endTime(LocalDateTime.now().plusMinutes(50))
                .codingQuestionIds("[42]")
                .randomizeQ(false).randomizeOpts(false)
                .build();
        Question coding = Question.builder()
                .type(QuestionType.CODING).topic("Graphs").difficulty(Difficulty.Medium).marks(15)
                .title("BFS").problemStatement("Run BFS").build();
        coding.setId(42L);

        when(examRepository.findAll()).thenReturn(List.of(exam));
        when(questionRepository.findById(42L)).thenReturn(Optional.of(coding));
        when(questionTagRepository.findByQuestionId(42L)).thenReturn(List.of());
        when(questionExampleRepository.findByQuestionIdOrderBySortOrder(42L)).thenReturn(List.of());
        when(questionConstraintRepository.findByQuestionIdOrderBySortOrder(42L)).thenReturn(List.of());
        when(questionTestCaseRepository.findByQuestionIdOrderBySortOrder(42L)).thenReturn(List.of(
                tc("pub", "pub_out", false, 0),
                tc("hid_secret", "hid_out", true, 1)
        ));
        when(codingMetadataRepository.findByQuestionId(42L)).thenReturn(Optional.empty());

        List<ExamDto.Response> active = examService.getActiveForStudent();
        assertEquals(1, active.size());
        JsonNode tests = active.get(0).getCodingP().get(0).getTestCases();
        assertEquals(1, tests.size());
        assertEquals("pub", tests.get(0).path("inp").asText());
        assertFalse(tests.toString().contains("hid_secret"));
    }
}
