package com.testnexus.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

/**
 * Records a single question served and answered inside an {@link AdaptiveSession}.
 * Enforces non-repetition and sequence integrity at the database level and
 * captures server-measured timing plus ability update diagnostics for
 * auditing and future supervised ML dataset construction.
 */
@Entity
@Table(
    name = "adaptive_responses",
    uniqueConstraints = {
        @UniqueConstraint(name = "uq_ar_session_question", columnNames = {"session_id", "question_id"}),
        @UniqueConstraint(name = "uq_ar_session_sequence", columnNames = {"session_id", "sequence_number"})
    },
    indexes = {
        @Index(name = "idx_ar_session_seq", columnList = "session_id, sequence_number"),
        @Index(name = "idx_ar_question", columnList = "question_id"),
        @Index(name = "idx_ar_topic_diff", columnList = "topic, item_difficulty")
    }
)
public class AdaptiveResponse {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "session_id", nullable = false)
    private AdaptiveSession session;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "question_id", nullable = false)
    private Question question;

    @Column(name = "sequence_number", nullable = false)
    private int sequenceNumber;

    @Column(name = "selected_option_index")
    private Integer selectedOptionIndex;

    @Column(name = "is_correct")
    private Boolean correct;

    @Column(name = "score_ratio")
    private Double scoreRatio;

    @Column(name = "marks_earned")
    private Double marksEarned;

    @Column(name = "max_marks", nullable = false)
    private double maxMarks;

    @Column(name = "response_time_seconds")
    private Integer responseTimeSeconds;

    @Column(name = "theta_before", nullable = false)
    private double thetaBefore;

    @Column(name = "theta_after")
    private Double thetaAfter;

    @Column(name = "predicted_p_correct")
    private Double predictedPCorrect;

    @Column(name = "item_difficulty", length = 16)
    private String itemDifficulty;

    @Column(name = "item_b")
    private Double itemB;

    @Column(name = "topic", length = 120)
    private String topic;

    @Column(name = "selection_reason", length = 255)
    private String selectionReason;

    @Column(name = "served_at", nullable = false)
    private LocalDateTime servedAt;

    @Column(name = "answered_at")
    private LocalDateTime answeredAt;

    public AdaptiveResponse() {}

    @PrePersist
    protected void onCreate() {
        if (servedAt == null) servedAt = LocalDateTime.now();
    }

    public static Builder builder() { return new Builder(); }

    public static class Builder {
        private final AdaptiveResponse r = new AdaptiveResponse();
        public Builder session(AdaptiveSession s) { r.session = s; return this; }
        public Builder question(Question q) { r.question = q; return this; }
        public Builder sequenceNumber(int n) { r.sequenceNumber = n; return this; }
        public Builder selectedOptionIndex(Integer i) { r.selectedOptionIndex = i; return this; }
        public Builder correct(Boolean b) { r.correct = b; return this; }
        public Builder scoreRatio(Double d) { r.scoreRatio = d; return this; }
        public Builder marksEarned(Double d) { r.marksEarned = d; return this; }
        public Builder maxMarks(double d) { r.maxMarks = d; return this; }
        public Builder responseTimeSeconds(Integer i) { r.responseTimeSeconds = i; return this; }
        public Builder thetaBefore(double d) { r.thetaBefore = d; return this; }
        public Builder thetaAfter(Double d) { r.thetaAfter = d; return this; }
        public Builder predictedPCorrect(Double d) { r.predictedPCorrect = d; return this; }
        public Builder itemDifficulty(String s) { r.itemDifficulty = s; return this; }
        public Builder itemB(Double d) { r.itemB = d; return this; }
        public Builder topic(String s) { r.topic = s; return this; }
        public Builder selectionReason(String s) { r.selectionReason = s; return this; }
        public Builder servedAt(LocalDateTime t) { r.servedAt = t; return this; }
        public Builder answeredAt(LocalDateTime t) { r.answeredAt = t; return this; }
        public AdaptiveResponse build() { return r; }
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public AdaptiveSession getSession() { return session; }
    public void setSession(AdaptiveSession session) { this.session = session; }
    public Question getQuestion() { return question; }
    public void setQuestion(Question question) { this.question = question; }
    public int getSequenceNumber() { return sequenceNumber; }
    public void setSequenceNumber(int sequenceNumber) { this.sequenceNumber = sequenceNumber; }
    public Integer getSelectedOptionIndex() { return selectedOptionIndex; }
    public void setSelectedOptionIndex(Integer selectedOptionIndex) { this.selectedOptionIndex = selectedOptionIndex; }
    public Boolean getCorrect() { return correct; }
    public void setCorrect(Boolean correct) { this.correct = correct; }
    public Double getScoreRatio() { return scoreRatio; }
    public void setScoreRatio(Double scoreRatio) { this.scoreRatio = scoreRatio; }
    public Double getMarksEarned() { return marksEarned; }
    public void setMarksEarned(Double marksEarned) { this.marksEarned = marksEarned; }
    public double getMaxMarks() { return maxMarks; }
    public void setMaxMarks(double maxMarks) { this.maxMarks = maxMarks; }
    public Integer getResponseTimeSeconds() { return responseTimeSeconds; }
    public void setResponseTimeSeconds(Integer responseTimeSeconds) { this.responseTimeSeconds = responseTimeSeconds; }
    public double getThetaBefore() { return thetaBefore; }
    public void setThetaBefore(double thetaBefore) { this.thetaBefore = thetaBefore; }
    public Double getThetaAfter() { return thetaAfter; }
    public void setThetaAfter(Double thetaAfter) { this.thetaAfter = thetaAfter; }
    public Double getPredictedPCorrect() { return predictedPCorrect; }
    public void setPredictedPCorrect(Double predictedPCorrect) { this.predictedPCorrect = predictedPCorrect; }
    public String getItemDifficulty() { return itemDifficulty; }
    public void setItemDifficulty(String itemDifficulty) { this.itemDifficulty = itemDifficulty; }
    public Double getItemB() { return itemB; }
    public void setItemB(Double itemB) { this.itemB = itemB; }
    public String getTopic() { return topic; }
    public void setTopic(String topic) { this.topic = topic; }
    public String getSelectionReason() { return selectionReason; }
    public void setSelectionReason(String selectionReason) { this.selectionReason = selectionReason; }
    public LocalDateTime getServedAt() { return servedAt; }
    public void setServedAt(LocalDateTime servedAt) { this.servedAt = servedAt; }
    public LocalDateTime getAnsweredAt() { return answeredAt; }
    public void setAnsweredAt(LocalDateTime answeredAt) { this.answeredAt = answeredAt; }
}
