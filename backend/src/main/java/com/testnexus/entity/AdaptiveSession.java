package com.testnexus.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/**
 * Tracks a student's server-authoritative adaptive assessment session bound
 * 1:1 to an {@link ExamAttempt}. Stores latent ability estimates and pacing
 * state strictly on the server; internal model fields must never be exposed
 * directly through student-facing DTOs.
 */
@Entity
@Table(
    name = "adaptive_sessions",
    uniqueConstraints = {
        @UniqueConstraint(name = "uq_as_attempt", columnNames = {"attempt_id"})
    },
    indexes = {
        @Index(name = "idx_as_exam_status", columnList = "exam_id, status"),
        @Index(name = "idx_as_student_started", columnList = "student_id, started_at"),
        @Index(name = "idx_as_exam_student", columnList = "exam_id, student_id")
    }
)
public class AdaptiveSession {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "exam_id", nullable = false)
    private Exam exam;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "attempt_id", nullable = false)
    private ExamAttempt attempt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "student_id", nullable = false)
    private User student;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 24)
    private SessionStatus status = SessionStatus.IN_PROGRESS;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "current_question_id")
    private Question currentQuestion;

    @Column(name = "current_question_served_at")
    private LocalDateTime currentQuestionServedAt;

    @Column(name = "current_theta", nullable = false)
    private double currentTheta = 0.0;

    @Column(name = "current_theta_se", nullable = false)
    private double currentThetaSe = 1.0;

    @Column(name = "topic_theta_json", columnDefinition = "TEXT")
    private String topicThetaJson;

    @Enumerated(EnumType.STRING)
    @Column(name = "model_type", nullable = false, length = 32)
    private ModelType modelType = ModelType.IRT_ONLINE;

    @Column(name = "questions_served", nullable = false)
    private int questionsServed = 0;

    @Column(name = "target_count", nullable = false)
    private int targetCount;

    @Column(name = "started_at", nullable = false)
    private LocalDateTime startedAt;

    @Column(name = "completed_at")
    private LocalDateTime completedAt;

    @OneToMany(mappedBy = "session", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<AdaptiveResponse> responses = new ArrayList<>();

    public AdaptiveSession() {}

    @PrePersist
    protected void onCreate() {
        if (startedAt == null) startedAt = LocalDateTime.now();
        if (status == null) status = SessionStatus.IN_PROGRESS;
        if (modelType == null) modelType = ModelType.IRT_ONLINE;
    }

    public static Builder builder() { return new Builder(); }

    public static class Builder {
        private final AdaptiveSession s = new AdaptiveSession();
        public Builder exam(Exam e) { s.exam = e; return this; }
        public Builder attempt(ExamAttempt a) { s.attempt = a; return this; }
        public Builder student(User u) { s.student = u; return this; }
        public Builder status(SessionStatus st) { s.status = st; return this; }
        public Builder currentQuestion(Question q) { s.currentQuestion = q; return this; }
        public Builder currentQuestionServedAt(LocalDateTime t) { s.currentQuestionServedAt = t; return this; }
        public Builder currentTheta(double d) { s.currentTheta = d; return this; }
        public Builder currentThetaSe(double d) { s.currentThetaSe = d; return this; }
        public Builder topicThetaJson(String j) { s.topicThetaJson = j; return this; }
        public Builder modelType(ModelType m) { s.modelType = m; return this; }
        public Builder questionsServed(int n) { s.questionsServed = n; return this; }
        public Builder targetCount(int n) { s.targetCount = n; return this; }
        public Builder startedAt(LocalDateTime t) { s.startedAt = t; return this; }
        public Builder completedAt(LocalDateTime t) { s.completedAt = t; return this; }
        public AdaptiveSession build() { return s; }
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Exam getExam() { return exam; }
    public void setExam(Exam exam) { this.exam = exam; }
    public ExamAttempt getAttempt() { return attempt; }
    public void setAttempt(ExamAttempt attempt) { this.attempt = attempt; }
    public User getStudent() { return student; }
    public void setStudent(User student) { this.student = student; }
    public SessionStatus getStatus() { return status; }
    public void setStatus(SessionStatus status) { this.status = status; }
    public Question getCurrentQuestion() { return currentQuestion; }
    public void setCurrentQuestion(Question currentQuestion) { this.currentQuestion = currentQuestion; }
    public LocalDateTime getCurrentQuestionServedAt() { return currentQuestionServedAt; }
    public void setCurrentQuestionServedAt(LocalDateTime currentQuestionServedAt) { this.currentQuestionServedAt = currentQuestionServedAt; }
    public double getCurrentTheta() { return currentTheta; }
    public void setCurrentTheta(double currentTheta) { this.currentTheta = currentTheta; }
    public double getCurrentThetaSe() { return currentThetaSe; }
    public void setCurrentThetaSe(double currentThetaSe) { this.currentThetaSe = currentThetaSe; }
    public String getTopicThetaJson() { return topicThetaJson; }
    public void setTopicThetaJson(String topicThetaJson) { this.topicThetaJson = topicThetaJson; }
    public ModelType getModelType() { return modelType; }
    public void setModelType(ModelType modelType) { this.modelType = modelType; }
    public int getQuestionsServed() { return questionsServed; }
    public void setQuestionsServed(int questionsServed) { this.questionsServed = questionsServed; }
    public int getTargetCount() { return targetCount; }
    public void setTargetCount(int targetCount) { this.targetCount = targetCount; }
    public LocalDateTime getStartedAt() { return startedAt; }
    public void setStartedAt(LocalDateTime startedAt) { this.startedAt = startedAt; }
    public LocalDateTime getCompletedAt() { return completedAt; }
    public void setCompletedAt(LocalDateTime completedAt) { this.completedAt = completedAt; }
    public List<AdaptiveResponse> getResponses() { return responses; }
    public void setResponses(List<AdaptiveResponse> responses) { this.responses = responses; }

    public enum SessionStatus {
        IN_PROGRESS,
        COMPLETED,
        AUTO_SUBMITTED,
        TIME_EXPIRED,
        LOCKED
    }

    public enum ModelType {
        IRT_ONLINE,
        LOGISTIC_REGRESSION
    }
}
