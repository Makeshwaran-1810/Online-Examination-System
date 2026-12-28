package com.testnexus.dto;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Response DTOs for Student and Exam Skill Gap Analysis.
 * Every metric is computed strictly from persisted examination data
 * (no fabricated or imputed scores for missing grading details).
 */
public class SkillGapDto {

    public static class StudentSkillReport {
        public Long studentId;
        public String studentName;
        public String scope; // "ALL_RELEASED" | "FACULTY_EXAMS" | "ALL_EXAMS"
        public int examsAnalyzed;
        public int hiddenResultsExcluded;
        public int unscorableQuestionsSkipped;
        public double totalEarnedMarks;
        public double totalMaxMarks;
        public Double overallAccuracyPct;           // null when totalMaxMarks == 0
        public Double overallDifficultyWeightedPct; // null when no scored data
        public List<TopicSkill> topics;
        public List<TagSkill> tags;
        public List<QuestionTypeSkill> questionTypes;
        public List<TopicSkill> strongTopics;
        public List<TopicSkill> developingTopics;
        public List<TopicSkill> needsImprovementTopics;
        public List<String> dataNotes;
    }

    public static class ExamSkillReport {
        public Long examId;
        public String examTitle;
        public int studentsAnalyzed;
        public int unscorableQuestionsSkipped;
        public double totalEarnedMarks;
        public double totalMaxMarks;
        public Double classAccuracyPct;
        public List<TopicSkill> topics;
        public List<TopicSkill> strongTopics;
        public List<TopicSkill> developingTopics;
        public List<TopicSkill> needsImprovementTopics;
        public List<String> dataNotes;
    }

    public static class TopicSkill {
        public String topic;
        public int questionsAttempted;
        public int questionsCorrectOrFull;
        public int questionsPartial;
        public int questionsSkippedOrZero;
        public int examsCovered;
        public double earnedMarks;
        public double maxMarks;
        public double accuracyPct;
        public double difficultyWeightedPct;
        public String level; // "Strong" | "Developing" | "Needs Improvement"
        public String trend; // "IMPROVING" | "STABLE" | "DECLINING" | "INSUFFICIENT_DATA"
        public List<DifficultySkill> difficulties;
        public List<TopicAttemptPoint> history;
    }

    public static class TagSkill {
        public String tag;
        public int questionsCount;
        public double earnedMarks;
        public double maxMarks;
        public double accuracyPct;
        public String level;
    }

    public static class QuestionTypeSkill {
        public String questionType; // "MCQ" | "CODING" | "SQL" | "WEBDEV"
        public int questionsCount;
        public double earnedMarks;
        public double maxMarks;
        public double accuracyPct;
        public String level;
    }

    public static class DifficultySkill {
        public String difficulty; // "Easy" | "Medium" | "Hard" | "Unspecified"
        public int questionsCount;
        public double earnedMarks;
        public double maxMarks;
        public double accuracyPct;
    }

    public static class TopicAttemptPoint {
        public Long examId;
        public String examTitle;
        public LocalDateTime submittedAt;
        public double earnedMarks;
        public double maxMarks;
        public double accuracyPct;
    }

    public static class StudentSkillSummary {
        public Long studentId;
        public String studentName;
        public double totalEarnedMarks;
        public double totalMaxMarks;
        public Double overallAccuracyPct;
        public String level; // "Strong" | "Developing" | "Needs Improvement" | null
        public int strongTopicsCount;
        public int developingTopicsCount;
        public int needsImprovementTopicsCount;
        public String weakestTopic;
        public Double weakestAccuracyPct;
    }
}
