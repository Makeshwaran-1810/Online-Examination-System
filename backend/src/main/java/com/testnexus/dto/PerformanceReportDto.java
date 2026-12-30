package com.testnexus.dto;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Response DTOs for the Student & Faculty Performance Report module.
 *
 * <p>Calculated examination {@code metrics} are kept strictly separated from
 * {@code recommendations} (which carry an explicit {@code source} such as
 * {@code RULE_BASED}). Unavailable metrics are returned as {@code null} rather
 * than fabricated zeros. Raw source code, hidden test-case details, and JPlag
 * plagiarism data are never included in these DTOs.
 */
public class PerformanceReportDto {

    public static class StudentReport {
        private final Long studentId;
        private final String studentName;
        private final String scope; // "ALL_RELEASED" | "FACULTY_EXAMS" | "ALL_EXAMS"
        private final LocalDateTime generatedAt;
        private final PerformanceSummary summary;
        private final List<ExamHistoryItem> examHistory;
        private final SkillGapDto.StudentSkillReport skillBreakdown;
        private final CodingPerformanceSummary codingPerformance;
        private final List<PerformanceRecommendation> recommendations;
        private final DataQuality dataQuality;

        public StudentReport(Long studentId,
                             String studentName,
                             String scope,
                             LocalDateTime generatedAt,
                             PerformanceSummary summary,
                             List<ExamHistoryItem> examHistory,
                             SkillGapDto.StudentSkillReport skillBreakdown,
                             CodingPerformanceSummary codingPerformance,
                             List<PerformanceRecommendation> recommendations,
                             DataQuality dataQuality) {
            this.studentId = studentId;
            this.studentName = studentName;
            this.scope = scope;
            this.generatedAt = generatedAt;
            this.summary = summary;
            this.examHistory = examHistory;
            this.skillBreakdown = skillBreakdown;
            this.codingPerformance = codingPerformance;
            this.recommendations = recommendations;
            this.dataQuality = dataQuality;
        }

        public Long getStudentId() { return studentId; }
        public String getStudentName() { return studentName; }
        public String getScope() { return scope; }
        public LocalDateTime getGeneratedAt() { return generatedAt; }
        public PerformanceSummary getSummary() { return summary; }
        public List<ExamHistoryItem> getExamHistory() { return examHistory; }
        public SkillGapDto.StudentSkillReport getSkillBreakdown() { return skillBreakdown; }
        public CodingPerformanceSummary getCodingPerformance() { return codingPerformance; }
        public List<PerformanceRecommendation> getRecommendations() { return recommendations; }
        public DataQuality getDataQuality() { return dataQuality; }
    }

    public static class ExamReport {
        private final Long examId;
        private final String examTitle;
        private final LocalDateTime generatedAt;
        private final int studentsAnalyzed;
        private final int studentsPassed;
        private final Double passRatePct;
        private final Double classAveragePct;
        private final Double highestPct;
        private final Double lowestPct;
        private final Double mcqSectionPct;
        private final Double codingSectionPct;
        private final Double sqlSectionPct;
        private final Double webSectionPct;
        private final SkillGapDto.ExamSkillReport skillBreakdown;
        private final CodingPerformanceSummary codingPerformance;
        private final List<PerformanceRecommendation> recommendations;
        private final DataQuality dataQuality;

        public ExamReport(Long examId,
                          String examTitle,
                          LocalDateTime generatedAt,
                          int studentsAnalyzed,
                          int studentsPassed,
                          Double passRatePct,
                          Double classAveragePct,
                          Double highestPct,
                          Double lowestPct,
                          Double mcqSectionPct,
                          Double codingSectionPct,
                          Double sqlSectionPct,
                          Double webSectionPct,
                          SkillGapDto.ExamSkillReport skillBreakdown,
                          CodingPerformanceSummary codingPerformance,
                          List<PerformanceRecommendation> recommendations,
                          DataQuality dataQuality) {
            this.examId = examId;
            this.examTitle = examTitle;
            this.generatedAt = generatedAt;
            this.studentsAnalyzed = studentsAnalyzed;
            this.studentsPassed = studentsPassed;
            this.passRatePct = passRatePct;
            this.classAveragePct = classAveragePct;
            this.highestPct = highestPct;
            this.lowestPct = lowestPct;
            this.mcqSectionPct = mcqSectionPct;
            this.codingSectionPct = codingSectionPct;
            this.sqlSectionPct = sqlSectionPct;
            this.webSectionPct = webSectionPct;
            this.skillBreakdown = skillBreakdown;
            this.codingPerformance = codingPerformance;
            this.recommendations = recommendations;
            this.dataQuality = dataQuality;
        }

        public Long getExamId() { return examId; }
        public String getExamTitle() { return examTitle; }
        public LocalDateTime getGeneratedAt() { return generatedAt; }
        public int getStudentsAnalyzed() { return studentsAnalyzed; }
        public int getStudentsPassed() { return studentsPassed; }
        public Double getPassRatePct() { return passRatePct; }
        public Double getClassAveragePct() { return classAveragePct; }
        public Double getHighestPct() { return highestPct; }
        public Double getLowestPct() { return lowestPct; }
        public Double getMcqSectionPct() { return mcqSectionPct; }
        public Double getCodingSectionPct() { return codingSectionPct; }
        public Double getSqlSectionPct() { return sqlSectionPct; }
        public Double getWebSectionPct() { return webSectionPct; }
        public SkillGapDto.ExamSkillReport getSkillBreakdown() { return skillBreakdown; }
        public CodingPerformanceSummary getCodingPerformance() { return codingPerformance; }
        public List<PerformanceRecommendation> getRecommendations() { return recommendations; }
        public DataQuality getDataQuality() { return dataQuality; }
    }

    public static class StudentSummaryRow {
        private final Long studentId;
        private final String studentName;
        private final int totalScore;
        private final int maxScore;
        private final Double overallPct;
        private final String grade;
        private final boolean passed;
        private final int codingSubmissions;
        private final int codingAccepted;
        private final Double codingAcceptanceRatePct;
        private final String weakestTopic;
        private final Double weakestAccuracyPct;
        private final String skillLevel;

        public StudentSummaryRow(Long studentId,
                                 String studentName,
                                 int totalScore,
                                 int maxScore,
                                 Double overallPct,
                                 String grade,
                                 boolean passed,
                                 int codingSubmissions,
                                 int codingAccepted,
                                 Double codingAcceptanceRatePct,
                                 String weakestTopic,
                                 Double weakestAccuracyPct,
                                 String skillLevel) {
            this.studentId = studentId;
            this.studentName = studentName;
            this.totalScore = totalScore;
            this.maxScore = maxScore;
            this.overallPct = overallPct;
            this.grade = grade;
            this.passed = passed;
            this.codingSubmissions = codingSubmissions;
            this.codingAccepted = codingAccepted;
            this.codingAcceptanceRatePct = codingAcceptanceRatePct;
            this.weakestTopic = weakestTopic;
            this.weakestAccuracyPct = weakestAccuracyPct;
            this.skillLevel = skillLevel;
        }

        public Long getStudentId() { return studentId; }
        public String getStudentName() { return studentName; }
        public int getTotalScore() { return totalScore; }
        public int getMaxScore() { return maxScore; }
        public Double getOverallPct() { return overallPct; }
        public String getGrade() { return grade; }
        public boolean isPassed() { return passed; }
        public int getCodingSubmissions() { return codingSubmissions; }
        public int getCodingAccepted() { return codingAccepted; }
        public Double getCodingAcceptanceRatePct() { return codingAcceptanceRatePct; }
        public String getWeakestTopic() { return weakestTopic; }
        public Double getWeakestAccuracyPct() { return weakestAccuracyPct; }
        public String getSkillLevel() { return skillLevel; }
    }

    public static class PerformanceSummary {
        private final int examsAnalyzed;
        private final int examsPassed;
        private final Double passRatePct;
        private final int overallEarnedMarks;
        private final int overallMaxMarks;
        private final Double overallPct;
        private final int mcqEarnedMarks;
        private final int mcqMaxMarks;
        private final Double mcqPct;
        private final int codingEarnedMarks;
        private final int codingMaxMarks;
        private final Double codingPct;
        private final int sqlEarnedMarks;
        private final int sqlMaxMarks;
        private final Double sqlPct;
        private final int webEarnedMarks;
        private final int webMaxMarks;
        private final Double webPct;
        private final String bestExamTitle;
        private final Double bestExamPct;
        private final String lowestExamTitle;
        private final Double lowestExamPct;
        private final String trendDirection; // "IMPROVING" | "STABLE" | "DECLINING" | "INSUFFICIENT_DATA"
        private final Double trendDeltaPct;

        public PerformanceSummary(int examsAnalyzed,
                                  int examsPassed,
                                  Double passRatePct,
                                  int overallEarnedMarks,
                                  int overallMaxMarks,
                                  Double overallPct,
                                  int mcqEarnedMarks,
                                  int mcqMaxMarks,
                                  Double mcqPct,
                                  int codingEarnedMarks,
                                  int codingMaxMarks,
                                  Double codingPct,
                                  int sqlEarnedMarks,
                                  int sqlMaxMarks,
                                  Double sqlPct,
                                  int webEarnedMarks,
                                  int webMaxMarks,
                                  Double webPct,
                                  String bestExamTitle,
                                  Double bestExamPct,
                                  String lowestExamTitle,
                                  Double lowestExamPct,
                                  String trendDirection,
                                  Double trendDeltaPct) {
            this.examsAnalyzed = examsAnalyzed;
            this.examsPassed = examsPassed;
            this.passRatePct = passRatePct;
            this.overallEarnedMarks = overallEarnedMarks;
            this.overallMaxMarks = overallMaxMarks;
            this.overallPct = overallPct;
            this.mcqEarnedMarks = mcqEarnedMarks;
            this.mcqMaxMarks = mcqMaxMarks;
            this.mcqPct = mcqPct;
            this.codingEarnedMarks = codingEarnedMarks;
            this.codingMaxMarks = codingMaxMarks;
            this.codingPct = codingPct;
            this.sqlEarnedMarks = sqlEarnedMarks;
            this.sqlMaxMarks = sqlMaxMarks;
            this.sqlPct = sqlPct;
            this.webEarnedMarks = webEarnedMarks;
            this.webMaxMarks = webMaxMarks;
            this.webPct = webPct;
            this.bestExamTitle = bestExamTitle;
            this.bestExamPct = bestExamPct;
            this.lowestExamTitle = lowestExamTitle;
            this.lowestExamPct = lowestExamPct;
            this.trendDirection = trendDirection;
            this.trendDeltaPct = trendDeltaPct;
        }

        public int getExamsAnalyzed() { return examsAnalyzed; }
        public int getExamsPassed() { return examsPassed; }
        public Double getPassRatePct() { return passRatePct; }
        public int getOverallEarnedMarks() { return overallEarnedMarks; }
        public int getOverallMaxMarks() { return overallMaxMarks; }
        public Double getOverallPct() { return overallPct; }
        public int getMcqEarnedMarks() { return mcqEarnedMarks; }
        public int getMcqMaxMarks() { return mcqMaxMarks; }
        public Double getMcqPct() { return mcqPct; }
        public int getCodingEarnedMarks() { return codingEarnedMarks; }
        public int getCodingMaxMarks() { return codingMaxMarks; }
        public Double getCodingPct() { return codingPct; }
        public int getSqlEarnedMarks() { return sqlEarnedMarks; }
        public int getSqlMaxMarks() { return sqlMaxMarks; }
        public Double getSqlPct() { return sqlPct; }
        public int getWebEarnedMarks() { return webEarnedMarks; }
        public int getWebMaxMarks() { return webMaxMarks; }
        public Double getWebPct() { return webPct; }
        public String getBestExamTitle() { return bestExamTitle; }
        public Double getBestExamPct() { return bestExamPct; }
        public String getLowestExamTitle() { return lowestExamTitle; }
        public Double getLowestExamPct() { return lowestExamPct; }
        public String getTrendDirection() { return trendDirection; }
        public Double getTrendDeltaPct() { return trendDeltaPct; }
    }

    public static class ExamHistoryItem {
        private final Long resultId;
        private final Long examId;
        private final String examTitle;
        private final String mode;
        private final LocalDateTime submittedAt;
        private final int totalScore;
        private final int maxScore;
        private final double percentage;
        private final String grade;
        private final boolean passed;
        private final int mcqScore;
        private final int codingScore;
        private final int sqlScore;
        private final int webScore;
        private final int timeUsedSeconds;
        private final String submitReason;

        public ExamHistoryItem(Long resultId,
                               Long examId,
                               String examTitle,
                               String mode,
                               LocalDateTime submittedAt,
                               int totalScore,
                               int maxScore,
                               double percentage,
                               String grade,
                               boolean passed,
                               int mcqScore,
                               int codingScore,
                               int sqlScore,
                               int webScore,
                               int timeUsedSeconds,
                               String submitReason) {
            this.resultId = resultId;
            this.examId = examId;
            this.examTitle = examTitle;
            this.mode = mode;
            this.submittedAt = submittedAt;
            this.totalScore = totalScore;
            this.maxScore = maxScore;
            this.percentage = percentage;
            this.grade = grade;
            this.passed = passed;
            this.mcqScore = mcqScore;
            this.codingScore = codingScore;
            this.sqlScore = sqlScore;
            this.webScore = webScore;
            this.timeUsedSeconds = timeUsedSeconds;
            this.submitReason = submitReason;
        }

        public Long getResultId() { return resultId; }
        public Long getExamId() { return examId; }
        public String getExamTitle() { return examTitle; }
        public String getMode() { return mode; }
        public LocalDateTime getSubmittedAt() { return submittedAt; }
        public int getTotalScore() { return totalScore; }
        public int getMaxScore() { return maxScore; }
        public double getPercentage() { return percentage; }
        public String getGrade() { return grade; }
        public boolean isPassed() { return passed; }
        public int getMcqScore() { return mcqScore; }
        public int getCodingScore() { return codingScore; }
        public int getSqlScore() { return sqlScore; }
        public int getWebScore() { return webScore; }
        public int getTimeUsedSeconds() { return timeUsedSeconds; }
        public String getSubmitReason() { return submitReason; }
    }

    public static class CodingPerformanceSummary {
        private final int totalSubmissions;
        private final int acceptedCount;
        private final int partialCount;
        private final int failedCount;
        private final int submittedOnlyCount;
        private final Double acceptanceRatePct;
        private final int submissionsWithTestCounts;
        private final int totalTestsPassed;
        private final int totalTestsCount;
        private final Double testCasePassRatePct;
        private final List<LanguagePerformance> byLanguage;
        private final List<DifficultyPerformance> byDifficulty;

        public CodingPerformanceSummary(int totalSubmissions,
                                        int acceptedCount,
                                        int partialCount,
                                        int failedCount,
                                        int submittedOnlyCount,
                                        Double acceptanceRatePct,
                                        int submissionsWithTestCounts,
                                        int totalTestsPassed,
                                        int totalTestsCount,
                                        Double testCasePassRatePct,
                                        List<LanguagePerformance> byLanguage,
                                        List<DifficultyPerformance> byDifficulty) {
            this.totalSubmissions = totalSubmissions;
            this.acceptedCount = acceptedCount;
            this.partialCount = partialCount;
            this.failedCount = failedCount;
            this.submittedOnlyCount = submittedOnlyCount;
            this.acceptanceRatePct = acceptanceRatePct;
            this.submissionsWithTestCounts = submissionsWithTestCounts;
            this.totalTestsPassed = totalTestsPassed;
            this.totalTestsCount = totalTestsCount;
            this.testCasePassRatePct = testCasePassRatePct;
            this.byLanguage = byLanguage;
            this.byDifficulty = byDifficulty;
        }

        public int getTotalSubmissions() { return totalSubmissions; }
        public int getAcceptedCount() { return acceptedCount; }
        public int getPartialCount() { return partialCount; }
        public int getFailedCount() { return failedCount; }
        public int getSubmittedOnlyCount() { return submittedOnlyCount; }
        public Double getAcceptanceRatePct() { return acceptanceRatePct; }
        public int getSubmissionsWithTestCounts() { return submissionsWithTestCounts; }
        public int getTotalTestsPassed() { return totalTestsPassed; }
        public int getTotalTestsCount() { return totalTestsCount; }
        public Double getTestCasePassRatePct() { return testCasePassRatePct; }
        public List<LanguagePerformance> getByLanguage() { return byLanguage; }
        public List<DifficultyPerformance> getByDifficulty() { return byDifficulty; }
    }

    public static class LanguagePerformance {
        private final String language;
        private final int submissions;
        private final int acceptedCount;
        private final int partialCount;
        private final int failedCount;
        private final int submittedOnlyCount;
        private final Double acceptanceRatePct;
        private final Double testCasePassRatePct;
        private final Double avgScoreObtained;

        public LanguagePerformance(String language,
                                   int submissions,
                                   int acceptedCount,
                                   int partialCount,
                                   int failedCount,
                                   int submittedOnlyCount,
                                   Double acceptanceRatePct,
                                   Double testCasePassRatePct,
                                   Double avgScoreObtained) {
            this.language = language;
            this.submissions = submissions;
            this.acceptedCount = acceptedCount;
            this.partialCount = partialCount;
            this.failedCount = failedCount;
            this.submittedOnlyCount = submittedOnlyCount;
            this.acceptanceRatePct = acceptanceRatePct;
            this.testCasePassRatePct = testCasePassRatePct;
            this.avgScoreObtained = avgScoreObtained;
        }

        public String getLanguage() { return language; }
        public int getSubmissions() { return submissions; }
        public int getAcceptedCount() { return acceptedCount; }
        public int getPartialCount() { return partialCount; }
        public int getFailedCount() { return failedCount; }
        public int getSubmittedOnlyCount() { return submittedOnlyCount; }
        public Double getAcceptanceRatePct() { return acceptanceRatePct; }
        public Double getTestCasePassRatePct() { return testCasePassRatePct; }
        public Double getAvgScoreObtained() { return avgScoreObtained; }
    }

    public static class DifficultyPerformance {
        private final String difficulty; // "Easy" | "Medium" | "Hard" | "Unspecified"
        private final int submissions;
        private final int acceptedCount;
        private final int partialCount;
        private final int failedCount;
        private final int submittedOnlyCount;
        private final Double acceptanceRatePct;
        private final Double testCasePassRatePct;

        public DifficultyPerformance(String difficulty,
                                     int submissions,
                                     int acceptedCount,
                                     int partialCount,
                                     int failedCount,
                                     int submittedOnlyCount,
                                     Double acceptanceRatePct,
                                     Double testCasePassRatePct) {
            this.difficulty = difficulty;
            this.submissions = submissions;
            this.acceptedCount = acceptedCount;
            this.partialCount = partialCount;
            this.failedCount = failedCount;
            this.submittedOnlyCount = submittedOnlyCount;
            this.acceptanceRatePct = acceptanceRatePct;
            this.testCasePassRatePct = testCasePassRatePct;
        }

        public String getDifficulty() { return difficulty; }
        public int getSubmissions() { return submissions; }
        public int getAcceptedCount() { return acceptedCount; }
        public int getPartialCount() { return partialCount; }
        public int getFailedCount() { return failedCount; }
        public int getSubmittedOnlyCount() { return submittedOnlyCount; }
        public Double getAcceptanceRatePct() { return acceptanceRatePct; }
        public Double getTestCasePassRatePct() { return testCasePassRatePct; }
    }

    public static class PerformanceRecommendation {
        private final String priority; // "HIGH" | "MEDIUM" | "LOW"
        private final String category; // "TOPIC" | "CODING" | "LANGUAGE" | "DIFFICULTY" | "TREND" | "GENERAL"
        private final String target;
        private final String title;
        private final String evidence;
        private final String action;
        private final String source;   // "RULE_BASED"

        public PerformanceRecommendation(String priority,
                                         String category,
                                         String target,
                                         String title,
                                         String evidence,
                                         String action,
                                         String source) {
            this.priority = priority;
            this.category = category;
            this.target = target;
            this.title = title;
            this.evidence = evidence;
            this.action = action;
            this.source = source;
        }

        public String getPriority() { return priority; }
        public String getCategory() { return category; }
        public String getTarget() { return target; }
        public String getTitle() { return title; }
        public String getEvidence() { return evidence; }
        public String getAction() { return action; }
        public String getSource() { return source; }
    }

    public static class DataQuality {
        private final int examsAnalyzed;
        private final int hiddenResultsExcluded;
        private final int unscorableQuestionsSkipped;
        private final int duplicateResultsIgnored;
        private final boolean trendAvailable;
        private final boolean codingDataAvailable;
        private final boolean testCaseDataAvailable;
        private final List<String> notes;

        public DataQuality(int examsAnalyzed,
                           int hiddenResultsExcluded,
                           int unscorableQuestionsSkipped,
                           int duplicateResultsIgnored,
                           boolean trendAvailable,
                           boolean codingDataAvailable,
                           boolean testCaseDataAvailable,
                           List<String> notes) {
            this.examsAnalyzed = examsAnalyzed;
            this.hiddenResultsExcluded = hiddenResultsExcluded;
            this.unscorableQuestionsSkipped = unscorableQuestionsSkipped;
            this.duplicateResultsIgnored = duplicateResultsIgnored;
            this.trendAvailable = trendAvailable;
            this.codingDataAvailable = codingDataAvailable;
            this.testCaseDataAvailable = testCaseDataAvailable;
            this.notes = notes;
        }

        public int getExamsAnalyzed() { return examsAnalyzed; }
        public int getHiddenResultsExcluded() { return hiddenResultsExcluded; }
        public int getUnscorableQuestionsSkipped() { return unscorableQuestionsSkipped; }
        public int getDuplicateResultsIgnored() { return duplicateResultsIgnored; }
        public boolean isTrendAvailable() { return trendAvailable; }
        public boolean isCodingDataAvailable() { return codingDataAvailable; }
        public boolean isTestCaseDataAvailable() { return testCaseDataAvailable; }
        public List<String> getNotes() { return notes; }
    }
}
