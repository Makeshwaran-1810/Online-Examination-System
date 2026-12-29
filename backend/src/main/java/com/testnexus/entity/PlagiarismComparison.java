package com.testnexus.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

/**
 * Stores a pairwise similarity result produced during a {@link PlagiarismRun}.
 * Links directly to canonical {@link AttemptCodeSubmission} rows rather than
 * duplicating student source code.
 */
@Entity
@Table(
    name = "plagiarism_comparisons",
    uniqueConstraints = {
        @UniqueConstraint(name = "uq_pc_run_pair", columnNames = {"run_id", "submission_a_id", "submission_b_id"})
    },
    indexes = {
        @Index(name = "idx_pc_run_avg_sim", columnList = "run_id, avg_similarity"),
        @Index(name = "idx_pc_run_q_severity", columnList = "run_id, question_id, severity"),
        @Index(name = "idx_pc_submission_a", columnList = "submission_a_id"),
        @Index(name = "idx_pc_submission_b", columnList = "submission_b_id"),
        @Index(name = "idx_pc_student_a", columnList = "student_a_id"),
        @Index(name = "idx_pc_student_b", columnList = "student_b_id"),
        @Index(name = "idx_pc_review_status", columnList = "review_status")
    }
)
public class PlagiarismComparison {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "run_id", nullable = false)
    private PlagiarismRun run;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "question_id", nullable = false)
    private Question question;

    @Column(nullable = false, length = 32)
    private String language;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "submission_a_id", nullable = false)
    private AttemptCodeSubmission submissionA;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "submission_b_id", nullable = false)
    private AttemptCodeSubmission submissionB;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "student_a_id", nullable = false)
    private User studentA;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "student_b_id", nullable = false)
    private User studentB;

    @Column(name = "avg_similarity", nullable = false)
    private double avgSimilarity;

    @Column(name = "max_similarity", nullable = false)
    private double maxSimilarity;

    @Column(name = "min_similarity", nullable = false)
    private double minSimilarity;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Severity severity;

    @Column(name = "matched_tokens", nullable = false)
    private int matchedTokens;

    @Column(name = "matches_json", columnDefinition = "LONGTEXT")
    private String matchesJson;

    @Enumerated(EnumType.STRING)
    @Column(name = "review_status", nullable = false, length = 30)
    private ReviewStatus reviewStatus = ReviewStatus.UNREVIEWED;

    @Column(name = "review_note", columnDefinition = "TEXT")
    private String reviewNote;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reviewed_by")
    private User reviewedBy;

    @Column(name = "reviewed_at")
    private LocalDateTime reviewedAt;

    public PlagiarismComparison() {}

    @PrePersist
    protected void onCreate() {
        if (reviewStatus == null) reviewStatus = ReviewStatus.UNREVIEWED;
    }

    public static Builder builder() { return new Builder(); }

    public static class Builder {
        private final PlagiarismComparison c = new PlagiarismComparison();
        public Builder run(PlagiarismRun run) { c.run = run; return this; }
        public Builder question(Question question) { c.question = question; return this; }
        public Builder language(String language) { c.language = language; return this; }
        public Builder submissionA(AttemptCodeSubmission s) { c.submissionA = s; return this; }
        public Builder submissionB(AttemptCodeSubmission s) { c.submissionB = s; return this; }
        public Builder studentA(User u) { c.studentA = u; return this; }
        public Builder studentB(User u) { c.studentB = u; return this; }
        public Builder avgSimilarity(double d) { c.avgSimilarity = d; return this; }
        public Builder maxSimilarity(double d) { c.maxSimilarity = d; return this; }
        public Builder minSimilarity(double d) { c.minSimilarity = d; return this; }
        public Builder severity(Severity s) { c.severity = s; return this; }
        public Builder matchedTokens(int n) { c.matchedTokens = n; return this; }
        public Builder matchesJson(String s) { c.matchesJson = s; return this; }
        public Builder reviewStatus(ReviewStatus s) { c.reviewStatus = s; return this; }
        public Builder reviewNote(String s) { c.reviewNote = s; return this; }
        public Builder reviewedBy(User u) { c.reviewedBy = u; return this; }
        public Builder reviewedAt(LocalDateTime t) { c.reviewedAt = t; return this; }
        public PlagiarismComparison build() { return c; }
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public PlagiarismRun getRun() { return run; }
    public void setRun(PlagiarismRun run) { this.run = run; }
    public Question getQuestion() { return question; }
    public void setQuestion(Question question) { this.question = question; }
    public String getLanguage() { return language; }
    public void setLanguage(String language) { this.language = language; }
    public AttemptCodeSubmission getSubmissionA() { return submissionA; }
    public void setSubmissionA(AttemptCodeSubmission submissionA) { this.submissionA = submissionA; }
    public AttemptCodeSubmission getSubmissionB() { return submissionB; }
    public void setSubmissionB(AttemptCodeSubmission submissionB) { this.submissionB = submissionB; }
    public User getStudentA() { return studentA; }
    public void setStudentA(User studentA) { this.studentA = studentA; }
    public User getStudentB() { return studentB; }
    public void setStudentB(User studentB) { this.studentB = studentB; }
    public double getAvgSimilarity() { return avgSimilarity; }
    public void setAvgSimilarity(double avgSimilarity) { this.avgSimilarity = avgSimilarity; }
    public double getMaxSimilarity() { return maxSimilarity; }
    public void setMaxSimilarity(double maxSimilarity) { this.maxSimilarity = maxSimilarity; }
    public double getMinSimilarity() { return minSimilarity; }
    public void setMinSimilarity(double minSimilarity) { this.minSimilarity = minSimilarity; }
    public Severity getSeverity() { return severity; }
    public void setSeverity(Severity severity) { this.severity = severity; }
    public int getMatchedTokens() { return matchedTokens; }
    public void setMatchedTokens(int matchedTokens) { this.matchedTokens = matchedTokens; }
    public String getMatchesJson() { return matchesJson; }
    public void setMatchesJson(String matchesJson) { this.matchesJson = matchesJson; }
    public ReviewStatus getReviewStatus() { return reviewStatus; }
    public void setReviewStatus(ReviewStatus reviewStatus) { this.reviewStatus = reviewStatus; }
    public String getReviewNote() { return reviewNote; }
    public void setReviewNote(String reviewNote) { this.reviewNote = reviewNote; }
    public User getReviewedBy() { return reviewedBy; }
    public void setReviewedBy(User reviewedBy) { this.reviewedBy = reviewedBy; }
    public LocalDateTime getReviewedAt() { return reviewedAt; }
    public void setReviewedAt(LocalDateTime reviewedAt) { this.reviewedAt = reviewedAt; }

    public enum Severity {
        LOW,
        MODERATE,
        HIGH
    }

    public enum ReviewStatus {
        UNREVIEWED,
        CONFIRMED_PLAGIARISM,
        FALSE_POSITIVE,
        NEEDS_DISCUSSION
    }
}
