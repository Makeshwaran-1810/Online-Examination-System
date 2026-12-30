package com.testnexus.service;

import com.testnexus.dto.PerformanceReportDto.CodingPerformanceSummary;
import com.testnexus.dto.PerformanceReportDto.DifficultyPerformance;
import com.testnexus.dto.PerformanceReportDto.LanguagePerformance;
import com.testnexus.dto.PerformanceReportDto.PerformanceRecommendation;
import com.testnexus.dto.PerformanceReportDto.PerformanceSummary;
import com.testnexus.dto.SkillGapDto;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class RecommendationEngineTest {

    private final RecommendationEngine engine = new RecommendationEngine();

    @Test
    void returnsEmptyListWhenNoExamsAnalyzed() {
        PerformanceSummary emptySummary = summary(0, "INSUFFICIENT_DATA", null);
        List<PerformanceRecommendation> recs = engine.generateForStudent(emptySummary, null, null);
        assertTrue(recs.isEmpty());
        assertTrue(engine.generateForExam(0, null, null).isEmpty());
    }

    @Test
    void generatesPrioritizedRuleBasedTopicCodingLanguageDifficultyAndTrendRecommendations() {
        SkillGapDto.TopicSkill weakTopic = topic("Arrays", 30.0, 3, 10, 2, "DECLINING");
        SkillGapDto.TopicSkill devTopic = topic("Graphs", 60.0, 6, 10, 1, "STABLE");
        SkillGapDto.TopicSkill strongDeclining = topic("SQL", 80.0, 8, 10, 2, "DECLINING");

        SkillGapDto.StudentSkillReport skillReport = new SkillGapDto.StudentSkillReport();
        skillReport.topics = List.of(weakTopic, devTopic, strongDeclining);

        CodingPerformanceSummary coding = new CodingPerformanceSummary(
            5, 1, 2, 2, 0, 20.0, 5, 4, 10, 40.0,
            List.of(
                new LanguagePerformance("python", 3, 1, 1, 1, 0, 33.3, 40.0, 4.0),
                new LanguagePerformance("java", 1, 0, 0, 1, 0, 0.0, 0.0, 0.0) // < 2 graded -> skipped
            ),
            List.of(
                new DifficultyPerformance("Easy", 2, 1, 0, 1, 0, 50.0, 50.0),
                new DifficultyPerformance("Medium", 2, 0, 1, 1, 0, 0.0, 30.0),
                new DifficultyPerformance("Hard", 1, 0, 1, 0, 0, 0.0, 20.0)
            )
        );

        PerformanceSummary summary = summary(3, "DECLINING", -12.5);
        List<PerformanceRecommendation> recs = engine.generateForStudent(summary, skillReport, coding);

        assertFalse(recs.isEmpty());
        assertTrue(recs.stream().allMatch(r -> "RULE_BASED".equals(r.getSource())));
        assertTrue(recs.stream().allMatch(r -> r.getEvidence() != null && !r.getEvidence().isBlank()));

        // Verify sorted HIGH -> MEDIUM -> LOW
        assertEquals("HIGH", recs.get(0).getPriority());
        assertTrue(recs.stream().anyMatch(r -> "TOPIC".equals(r.getCategory()) && "Arrays".equals(r.getTarget()) && "HIGH".equals(r.getPriority())));
        assertTrue(recs.stream().anyMatch(r -> "TOPIC".equals(r.getCategory()) && "Graphs".equals(r.getTarget()) && "MEDIUM".equals(r.getPriority())));
        assertTrue(recs.stream().anyMatch(r -> "TOPIC".equals(r.getCategory()) && "SQL".equals(r.getTarget()) && "MEDIUM".equals(r.getPriority())));
        assertTrue(recs.stream().anyMatch(r -> "CODING".equals(r.getCategory()) && "Coding Acceptance".equals(r.getTarget()) && "HIGH".equals(r.getPriority())));
        assertTrue(recs.stream().anyMatch(r -> "CODING".equals(r.getCategory()) && "Test Case Accuracy".equals(r.getTarget()) && "HIGH".equals(r.getPriority())));
        assertTrue(recs.stream().anyMatch(r -> "LANGUAGE".equals(r.getCategory()) && "python".equals(r.getTarget()) && "MEDIUM".equals(r.getPriority())));
        assertFalse(recs.stream().anyMatch(r -> "LANGUAGE".equals(r.getCategory()) && "java".equals(r.getTarget())));
        assertTrue(recs.stream().anyMatch(r -> "DIFFICULTY".equals(r.getCategory()) && "Easy Coding".equals(r.getTarget()) && "HIGH".equals(r.getPriority())));
        assertTrue(recs.stream().anyMatch(r -> "DIFFICULTY".equals(r.getCategory()) && "Medium Coding".equals(r.getTarget()) && "MEDIUM".equals(r.getPriority())));
        assertTrue(recs.stream().anyMatch(r -> "DIFFICULTY".equals(r.getCategory()) && "Hard Coding".equals(r.getTarget()) && "LOW".equals(r.getPriority())));
        assertTrue(recs.stream().anyMatch(r -> "TREND".equals(r.getCategory()) && "HIGH".equals(r.getPriority())));
    }

    @Test
    void strongTopicsAndImprovingTrendEmitLowPriorityEncouragement() {
        SkillGapDto.StudentSkillReport skillReport = new SkillGapDto.StudentSkillReport();
        skillReport.topics = List.of(topic("Trees", 90.0, 9, 10, 2, "IMPROVING"));

        PerformanceSummary summary = summary(2, "IMPROVING", 10.0);
        List<PerformanceRecommendation> recs = engine.generateForStudent(summary, skillReport, null);

        assertEquals(2, recs.size());
        assertTrue(recs.stream().allMatch(r -> "LOW".equals(r.getPriority()) && "RULE_BASED".equals(r.getSource())));
    }

    @Test
    void classExamRecommendationsReferenceClassMetrics() {
        SkillGapDto.ExamSkillReport examSkill = new SkillGapDto.ExamSkillReport();
        examSkill.topics = List.of(topic("DP", 42.0, 8.4, 20.0, 1, "INSUFFICIENT_DATA"));

        CodingPerformanceSummary coding = new CodingPerformanceSummary(
            4, 2, 1, 1, 0, 50.0, 4, 6, 10, 60.0, List.of(), List.of()
        );

        List<PerformanceRecommendation> recs = engine.generateForExam(4, examSkill, coding);
        assertEquals(3, recs.size());
        assertTrue(recs.stream().allMatch(r -> "RULE_BASED".equals(r.getSource())));
        assertTrue(recs.stream().anyMatch(r -> "DP".equals(r.getTarget()) && r.getEvidence().contains("Class accuracy")));
    }

    private PerformanceSummary summary(int exams, String trend, Double delta) {
        return new PerformanceSummary(
            exams, exams, exams > 0 ? 100.0 : null,
            0, 0, null,
            0, 0, null,
            0, 0, null,
            0, 0, null,
            0, 0, null,
            null, null, null, null,
            trend, delta
        );
    }

    private SkillGapDto.TopicSkill topic(String name, double acc, double earned, double max, int exams, String trend) {
        SkillGapDto.TopicSkill t = new SkillGapDto.TopicSkill();
        t.topic = name;
        t.questionsAttempted = 2;
        t.earnedMarks = earned;
        t.maxMarks = max;
        t.accuracyPct = acc;
        t.examsCovered = exams;
        t.trend = trend;
        return t;
    }
}
