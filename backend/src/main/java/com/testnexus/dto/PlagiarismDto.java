package com.testnexus.dto;

import com.testnexus.entity.PlagiarismComparison.ReviewStatus;
import com.testnexus.entity.PlagiarismComparison.Severity;
import com.testnexus.entity.PlagiarismRun.RunStatus;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;

/**
 * Request and response DTOs for JPlag-based plagiarism detection runs and
 * pairwise similarity comparisons. Avoids exposing lazy JPA proxies or
 * unrelated User account fields.
 */
public class PlagiarismDto {

    public static class TriggerRequest {
        private Long questionId;

        @Min(value = 1, message = "Minimum token match must be at least 1")
        @Max(value = 100, message = "Minimum token match cannot exceed 100")
        private Integer minTokenMatch;

        @DecimalMin(value = "0.0", message = "High threshold must be at least 0")
        @DecimalMax(value = "100.0", message = "High threshold cannot exceed 100")
        private Double thresholdHigh;

        @DecimalMin(value = "0.0", message = "Moderate threshold must be at least 0")
        @DecimalMax(value = "100.0", message = "Moderate threshold cannot exceed 100")
        private Double thresholdModerate;

        public TriggerRequest() {}

        public Long getQuestionId() { return questionId; }
        public void setQuestionId(Long questionId) { this.questionId = questionId; }
        public Integer getMinTokenMatch() { return minTokenMatch; }
        public void setMinTokenMatch(Integer minTokenMatch) { this.minTokenMatch = minTokenMatch; }
        public Double getThresholdHigh() { return thresholdHigh; }
        public void setThresholdHigh(Double thresholdHigh) { this.thresholdHigh = thresholdHigh; }
        public Double getThresholdModerate() { return thresholdModerate; }
        public void setThresholdModerate(Double thresholdModerate) { this.thresholdModerate = thresholdModerate; }
    }

    public static class RunSummaryResponse {
        private Long id;
        private Long examId;
        private String examTitle;
        private Long questionId;
        private String questionTitle;
        private Long triggeredById;
        private String triggeredByName;
        private RunStatus status;
        private int minTokenMatch;
        private double thresholdHigh;
        private double thresholdModerate;
        private int totalSubmissionsAnalyzed;
        private int totalPairsCompared;
        private int flaggedPairsCount;
        private String skippedSummaryJson;
        private String errorMessage;
        private LocalDateTime startedAt;
        private LocalDateTime completedAt;
        private LocalDateTime createdAt;

        public RunSummaryResponse() {}

        public static Builder builder() { return new Builder(); }

        public static class Builder {
            private final RunSummaryResponse r = new RunSummaryResponse();
            public Builder id(Long id) { r.id = id; return this; }
            public Builder examId(Long id) { r.examId = id; return this; }
            public Builder examTitle(String s) { r.examTitle = s; return this; }
            public Builder questionId(Long id) { r.questionId = id; return this; }
            public Builder questionTitle(String s) { r.questionTitle = s; return this; }
            public Builder triggeredById(Long id) { r.triggeredById = id; return this; }
            public Builder triggeredByName(String s) { r.triggeredByName = s; return this; }
            public Builder status(RunStatus s) { r.status = s; return this; }
            public Builder minTokenMatch(int n) { r.minTokenMatch = n; return this; }
            public Builder thresholdHigh(double d) { r.thresholdHigh = d; return this; }
            public Builder thresholdModerate(double d) { r.thresholdModerate = d; return this; }
            public Builder totalSubmissionsAnalyzed(int n) { r.totalSubmissionsAnalyzed = n; return this; }
            public Builder totalPairsCompared(int n) { r.totalPairsCompared = n; return this; }
            public Builder flaggedPairsCount(int n) { r.flaggedPairsCount = n; return this; }
            public Builder skippedSummaryJson(String s) { r.skippedSummaryJson = s; return this; }
            public Builder errorMessage(String s) { r.errorMessage = s; return this; }
            public Builder startedAt(LocalDateTime t) { r.startedAt = t; return this; }
            public Builder completedAt(LocalDateTime t) { r.completedAt = t; return this; }
            public Builder createdAt(LocalDateTime t) { r.createdAt = t; return this; }
            public RunSummaryResponse build() { return r; }
        }

        public Long getId() { return id; }
        public Long getExamId() { return examId; }
        public String getExamTitle() { return examTitle; }
        public Long getQuestionId() { return questionId; }
        public String getQuestionTitle() { return questionTitle; }
        public Long getTriggeredById() { return triggeredById; }
        public String getTriggeredByName() { return triggeredByName; }
        public RunStatus getStatus() { return status; }
        public int getMinTokenMatch() { return minTokenMatch; }
        public double getThresholdHigh() { return thresholdHigh; }
        public double getThresholdModerate() { return thresholdModerate; }
        public int getTotalSubmissionsAnalyzed() { return totalSubmissionsAnalyzed; }
        public int getTotalPairsCompared() { return totalPairsCompared; }
        public int getFlaggedPairsCount() { return flaggedPairsCount; }
        public String getSkippedSummaryJson() { return skippedSummaryJson; }
        public String getErrorMessage() { return errorMessage; }
        public LocalDateTime getStartedAt() { return startedAt; }
        public LocalDateTime getCompletedAt() { return completedAt; }
        public LocalDateTime getCreatedAt() { return createdAt; }
    }

    /**
     * Lightweight comparison projection for list/table views (excludes raw
     * source code and full match range JSON).
     */
    public static class ComparisonRowResponse {
        private Long id;
        private Long runId;
        private Long questionId;
        private String questionTitle;
        private String language;
        private Long submissionAId;
        private Long submissionBId;
        private Long studentAId;
        private String studentAName;
        private Long studentBId;
        private String studentBName;
        private double avgSimilarity;
        private double maxSimilarity;
        private double minSimilarity;
        private Severity severity;
        private int matchedTokens;
        private ReviewStatus reviewStatus;
        private String reviewNote;
        private Long reviewedById;
        private String reviewedByName;
        private LocalDateTime reviewedAt;

        public ComparisonRowResponse() {}

        public static Builder builder() { return new Builder(); }

        public static class Builder {
            private final ComparisonRowResponse r = new ComparisonRowResponse();
            public Builder id(Long id) { r.id = id; return this; }
            public Builder runId(Long id) { r.runId = id; return this; }
            public Builder questionId(Long id) { r.questionId = id; return this; }
            public Builder questionTitle(String s) { r.questionTitle = s; return this; }
            public Builder language(String s) { r.language = s; return this; }
            public Builder submissionAId(Long id) { r.submissionAId = id; return this; }
            public Builder submissionBId(Long id) { r.submissionBId = id; return this; }
            public Builder studentAId(Long id) { r.studentAId = id; return this; }
            public Builder studentAName(String s) { r.studentAName = s; return this; }
            public Builder studentBId(Long id) { r.studentBId = id; return this; }
            public Builder studentBName(String s) { r.studentBName = s; return this; }
            public Builder avgSimilarity(double d) { r.avgSimilarity = d; return this; }
            public Builder maxSimilarity(double d) { r.maxSimilarity = d; return this; }
            public Builder minSimilarity(double d) { r.minSimilarity = d; return this; }
            public Builder severity(Severity s) { r.severity = s; return this; }
            public Builder matchedTokens(int n) { r.matchedTokens = n; return this; }
            public Builder reviewStatus(ReviewStatus s) { r.reviewStatus = s; return this; }
            public Builder reviewNote(String s) { r.reviewNote = s; return this; }
            public Builder reviewedById(Long id) { r.reviewedById = id; return this; }
            public Builder reviewedByName(String s) { r.reviewedByName = s; return this; }
            public Builder reviewedAt(LocalDateTime t) { r.reviewedAt = t; return this; }
            public ComparisonRowResponse build() { return r; }
        }

        public Long getId() { return id; }
        public Long getRunId() { return runId; }
        public Long getQuestionId() { return questionId; }
        public String getQuestionTitle() { return questionTitle; }
        public String getLanguage() { return language; }
        public Long getSubmissionAId() { return submissionAId; }
        public Long getSubmissionBId() { return submissionBId; }
        public Long getStudentAId() { return studentAId; }
        public String getStudentAName() { return studentAName; }
        public Long getStudentBId() { return studentBId; }
        public String getStudentBName() { return studentBName; }
        public double getAvgSimilarity() { return avgSimilarity; }
        public double getMaxSimilarity() { return maxSimilarity; }
        public double getMinSimilarity() { return minSimilarity; }
        public Severity getSeverity() { return severity; }
        public int getMatchedTokens() { return matchedTokens; }
        public ReviewStatus getReviewStatus() { return reviewStatus; }
        public String getReviewNote() { return reviewNote; }
        public Long getReviewedById() { return reviewedById; }
        public String getReviewedByName() { return reviewedByName; }
        public LocalDateTime getReviewedAt() { return reviewedAt; }
    }

    /**
     * Full side-by-side comparison payload hydrated from canonical
     * AttemptCodeSubmission records plus stored match line ranges.
     */
    public static class ComparisonDetailResponse {
        private Long id;
        private Long runId;
        private Long examId;
        private String examTitle;
        private Long questionId;
        private String questionTitle;
        private String language;
        private Long submissionAId;
        private Long submissionBId;
        private Long studentAId;
        private String studentAName;
        private Long studentBId;
        private String studentBName;
        private String sourceCodeA;
        private String sourceCodeB;
        private LocalDateTime submittedAtA;
        private LocalDateTime submittedAtB;
        private Double scoreObtainedA;
        private Double scoreObtainedB;
        private String statusA;
        private String statusB;
        private double avgSimilarity;
        private double maxSimilarity;
        private double minSimilarity;
        private Severity severity;
        private int matchedTokens;
        private String matchesJson;
        private ReviewStatus reviewStatus;
        private String reviewNote;
        private Long reviewedById;
        private String reviewedByName;
        private LocalDateTime reviewedAt;

        public ComparisonDetailResponse() {}

        public static Builder builder() { return new Builder(); }

        public static class Builder {
            private final ComparisonDetailResponse r = new ComparisonDetailResponse();
            public Builder id(Long id) { r.id = id; return this; }
            public Builder runId(Long id) { r.runId = id; return this; }
            public Builder examId(Long id) { r.examId = id; return this; }
            public Builder examTitle(String s) { r.examTitle = s; return this; }
            public Builder questionId(Long id) { r.questionId = id; return this; }
            public Builder questionTitle(String s) { r.questionTitle = s; return this; }
            public Builder language(String s) { r.language = s; return this; }
            public Builder submissionAId(Long id) { r.submissionAId = id; return this; }
            public Builder submissionBId(Long id) { r.submissionBId = id; return this; }
            public Builder studentAId(Long id) { r.studentAId = id; return this; }
            public Builder studentAName(String s) { r.studentAName = s; return this; }
            public Builder studentBId(Long id) { r.studentBId = id; return this; }
            public Builder studentBName(String s) { r.studentBName = s; return this; }
            public Builder sourceCodeA(String s) { r.sourceCodeA = s; return this; }
            public Builder sourceCodeB(String s) { r.sourceCodeB = s; return this; }
            public Builder submittedAtA(LocalDateTime t) { r.submittedAtA = t; return this; }
            public Builder submittedAtB(LocalDateTime t) { r.submittedAtB = t; return this; }
            public Builder scoreObtainedA(Double d) { r.scoreObtainedA = d; return this; }
            public Builder scoreObtainedB(Double d) { r.scoreObtainedB = d; return this; }
            public Builder statusA(String s) { r.statusA = s; return this; }
            public Builder statusB(String s) { r.statusB = s; return this; }
            public Builder avgSimilarity(double d) { r.avgSimilarity = d; return this; }
            public Builder maxSimilarity(double d) { r.maxSimilarity = d; return this; }
            public Builder minSimilarity(double d) { r.minSimilarity = d; return this; }
            public Builder severity(Severity s) { r.severity = s; return this; }
            public Builder matchedTokens(int n) { r.matchedTokens = n; return this; }
            public Builder matchesJson(String s) { r.matchesJson = s; return this; }
            public Builder reviewStatus(ReviewStatus s) { r.reviewStatus = s; return this; }
            public Builder reviewNote(String s) { r.reviewNote = s; return this; }
            public Builder reviewedById(Long id) { r.reviewedById = id; return this; }
            public Builder reviewedByName(String s) { r.reviewedByName = s; return this; }
            public Builder reviewedAt(LocalDateTime t) { r.reviewedAt = t; return this; }
            public ComparisonDetailResponse build() { return r; }
        }

        public Long getId() { return id; }
        public Long getRunId() { return runId; }
        public Long getExamId() { return examId; }
        public String getExamTitle() { return examTitle; }
        public Long getQuestionId() { return questionId; }
        public String getQuestionTitle() { return questionTitle; }
        public String getLanguage() { return language; }
        public Long getSubmissionAId() { return submissionAId; }
        public Long getSubmissionBId() { return submissionBId; }
        public Long getStudentAId() { return studentAId; }
        public String getStudentAName() { return studentAName; }
        public Long getStudentBId() { return studentBId; }
        public String getStudentBName() { return studentBName; }
        public String getSourceCodeA() { return sourceCodeA; }
        public String getSourceCodeB() { return sourceCodeB; }
        public LocalDateTime getSubmittedAtA() { return submittedAtA; }
        public LocalDateTime getSubmittedAtB() { return submittedAtB; }
        public Double getScoreObtainedA() { return scoreObtainedA; }
        public Double getScoreObtainedB() { return scoreObtainedB; }
        public String getStatusA() { return statusA; }
        public String getStatusB() { return statusB; }
        public double getAvgSimilarity() { return avgSimilarity; }
        public double getMaxSimilarity() { return maxSimilarity; }
        public double getMinSimilarity() { return minSimilarity; }
        public Severity getSeverity() { return severity; }
        public int getMatchedTokens() { return matchedTokens; }
        public String getMatchesJson() { return matchesJson; }
        public ReviewStatus getReviewStatus() { return reviewStatus; }
        public String getReviewNote() { return reviewNote; }
        public Long getReviewedById() { return reviewedById; }
        public String getReviewedByName() { return reviewedByName; }
        public LocalDateTime getReviewedAt() { return reviewedAt; }
    }

    public static class ReviewRequest {
        @NotNull(message = "Review status is required")
        private ReviewStatus reviewStatus;

        @Size(max = 2000, message = "Review note cannot exceed 2000 characters")
        private String reviewNote;

        public ReviewRequest() {}

        public ReviewStatus getReviewStatus() { return reviewStatus; }
        public void setReviewStatus(ReviewStatus reviewStatus) { this.reviewStatus = reviewStatus; }
        public String getReviewNote() { return reviewNote; }
        public void setReviewNote(String reviewNote) { this.reviewNote = reviewNote; }
    }
}
