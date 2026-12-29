package com.testnexus.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/**
 * Tracks a faculty- or Head-Admin-initiated JPlag plagiarism analysis run
 * for an exam (and optionally a single coding question within that exam).
 */
@Entity
@Table(
    name = "plagiarism_runs",
    indexes = {
        @Index(name = "idx_pr_exam_created", columnList = "exam_id, created_at"),
        @Index(name = "idx_pr_question", columnList = "question_id"),
        @Index(name = "idx_pr_triggered_by", columnList = "triggered_by"),
        @Index(name = "idx_pr_status", columnList = "status")
    }
)
public class PlagiarismRun {

    public static final int DEFAULT_MIN_TOKEN_MATCH = 9;
    public static final double DEFAULT_THRESHOLD_HIGH = 70.0;
    public static final double DEFAULT_THRESHOLD_MODERATE = 40.0;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "exam_id", nullable = false)
    private Exam exam;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "question_id")
    private Question question;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "triggered_by", nullable = false)
    private User triggeredBy;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private RunStatus status = RunStatus.PENDING;

    @Column(name = "min_token_match", nullable = false)
    private int minTokenMatch = DEFAULT_MIN_TOKEN_MATCH;

    @Column(name = "threshold_high", nullable = false)
    private double thresholdHigh = DEFAULT_THRESHOLD_HIGH;

    @Column(name = "threshold_moderate", nullable = false)
    private double thresholdModerate = DEFAULT_THRESHOLD_MODERATE;

    @Column(name = "total_submissions_analyzed", nullable = false)
    private int totalSubmissionsAnalyzed;

    @Column(name = "total_pairs_compared", nullable = false)
    private int totalPairsCompared;

    @Column(name = "flagged_pairs_count", nullable = false)
    private int flaggedPairsCount;

    @Column(name = "skipped_summary_json", columnDefinition = "TEXT")
    private String skippedSummaryJson;

    @Column(name = "error_message", columnDefinition = "TEXT")
    private String errorMessage;

    @Column(name = "started_at")
    private LocalDateTime startedAt;

    @Column(name = "completed_at")
    private LocalDateTime completedAt;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @OneToMany(mappedBy = "run", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<PlagiarismComparison> comparisons = new ArrayList<>();

    public PlagiarismRun() {}

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) createdAt = LocalDateTime.now();
        if (status == null) status = RunStatus.PENDING;
    }

    public static Builder builder() { return new Builder(); }

    public static class Builder {
        private final PlagiarismRun r = new PlagiarismRun();
        public Builder exam(Exam exam) { r.exam = exam; return this; }
        public Builder question(Question question) { r.question = question; return this; }
        public Builder triggeredBy(User user) { r.triggeredBy = user; return this; }
        public Builder status(RunStatus status) { r.status = status; return this; }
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
        public PlagiarismRun build() { return r; }
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Exam getExam() { return exam; }
    public void setExam(Exam exam) { this.exam = exam; }
    public Question getQuestion() { return question; }
    public void setQuestion(Question question) { this.question = question; }
    public User getTriggeredBy() { return triggeredBy; }
    public void setTriggeredBy(User triggeredBy) { this.triggeredBy = triggeredBy; }
    public RunStatus getStatus() { return status; }
    public void setStatus(RunStatus status) { this.status = status; }
    public int getMinTokenMatch() { return minTokenMatch; }
    public void setMinTokenMatch(int minTokenMatch) { this.minTokenMatch = minTokenMatch; }
    public double getThresholdHigh() { return thresholdHigh; }
    public void setThresholdHigh(double thresholdHigh) { this.thresholdHigh = thresholdHigh; }
    public double getThresholdModerate() { return thresholdModerate; }
    public void setThresholdModerate(double thresholdModerate) { this.thresholdModerate = thresholdModerate; }
    public int getTotalSubmissionsAnalyzed() { return totalSubmissionsAnalyzed; }
    public void setTotalSubmissionsAnalyzed(int totalSubmissionsAnalyzed) { this.totalSubmissionsAnalyzed = totalSubmissionsAnalyzed; }
    public int getTotalPairsCompared() { return totalPairsCompared; }
    public void setTotalPairsCompared(int totalPairsCompared) { this.totalPairsCompared = totalPairsCompared; }
    public int getFlaggedPairsCount() { return flaggedPairsCount; }
    public void setFlaggedPairsCount(int flaggedPairsCount) { this.flaggedPairsCount = flaggedPairsCount; }
    public String getSkippedSummaryJson() { return skippedSummaryJson; }
    public void setSkippedSummaryJson(String skippedSummaryJson) { this.skippedSummaryJson = skippedSummaryJson; }
    public String getErrorMessage() { return errorMessage; }
    public void setErrorMessage(String errorMessage) { this.errorMessage = errorMessage; }
    public LocalDateTime getStartedAt() { return startedAt; }
    public void setStartedAt(LocalDateTime startedAt) { this.startedAt = startedAt; }
    public LocalDateTime getCompletedAt() { return completedAt; }
    public void setCompletedAt(LocalDateTime completedAt) { this.completedAt = completedAt; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public List<PlagiarismComparison> getComparisons() { return comparisons; }
    public void setComparisons(List<PlagiarismComparison> comparisons) { this.comparisons = comparisons; }

    public enum RunStatus {
        PENDING,
        RUNNING,
        COMPLETED,
        FAILED
    }
}
