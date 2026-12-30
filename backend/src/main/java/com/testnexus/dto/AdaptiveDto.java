package com.testnexus.dto;

import com.testnexus.entity.AdaptiveSession.ModelType;
import com.testnexus.entity.AdaptiveSession.SessionStatus;
import com.testnexus.entity.Question.QuestionType;
import com.testnexus.service.LogisticRegressionModelService.ReadinessStatus;
import com.testnexus.service.LogisticRegressionModelService.ValidationMetrics;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDateTime;
import java.util.List;

/**
 * DTOs for the Hybrid Adaptive Assessment Engine.
 *
 * <p>Security separation: student-facing DTOs ({@link StudentSessionView},
 * {@link StudentResponseReceipt}) deliberately omit latent ability estimates
 * ({@code theta}, {@code thetaSe}, {@code topicThetaJson}), item parameters
 * ({@code itemB}, {@code itemDifficulty}), predicted probabilities, selection
 * reasons, model identifiers, and model weights.
 */
public class AdaptiveDto {

    /** Adaptive configuration embedded or serialized in Exam settings. */
    public static class AdaptiveConfig {
        private boolean adaptiveEnabled = false;

        @Min(value = 1, message = "Target question count must be at least 1")
        @Max(value = 200, message = "Target question count cannot exceed 200")
        private Integer targetCount;

        @Min(value = 1, message = "Maximum difficulty step must be at least 1")
        @Max(value = 2, message = "Maximum difficulty step cannot exceed 2")
        private Integer maxDifficultyStep = 1;

        @DecimalMin(value = "0.1", message = "Target minimum probability must be at least 0.1")
        @DecimalMax(value = "0.9", message = "Target minimum probability cannot exceed 0.9")
        private Double targetSuccessProbMin = 0.55;

        @DecimalMin(value = "0.1", message = "Target maximum probability must be at least 0.1")
        @DecimalMax(value = "0.9", message = "Target maximum probability cannot exceed 0.9")
        private Double targetSuccessProbMax = 0.70;

        private Boolean enforceTopicBalance = true;

        public AdaptiveConfig() {}

        public boolean isAdaptiveEnabled() { return adaptiveEnabled; }
        public void setAdaptiveEnabled(boolean adaptiveEnabled) { this.adaptiveEnabled = adaptiveEnabled; }
        public Integer getTargetCount() { return targetCount; }
        public void setTargetCount(Integer targetCount) { this.targetCount = targetCount; }
        public Integer getMaxDifficultyStep() { return maxDifficultyStep; }
        public void setMaxDifficultyStep(Integer maxDifficultyStep) { this.maxDifficultyStep = maxDifficultyStep; }
        public Double getTargetSuccessProbMin() { return targetSuccessProbMin; }
        public void setTargetSuccessProbMin(Double targetSuccessProbMin) { this.targetSuccessProbMin = targetSuccessProbMin; }
        public Double getTargetSuccessProbMax() { return targetSuccessProbMax; }
        public void setTargetSuccessProbMax(Double targetSuccessProbMax) { this.targetSuccessProbMax = targetSuccessProbMax; }
        public Boolean getEnforceTopicBalance() { return enforceTopicBalance; }
        public void setEnforceTopicBalance(Boolean enforceTopicBalance) { this.enforceTopicBalance = enforceTopicBalance; }
    }

    /**
     * Student-safe projection of an active/completed adaptive session.
     * Excludes theta, thetaSE, topic ability JSON, model type, and rule metadata.
     */
    public static class StudentSessionView {
        private Long sessionId;
        private Long examId;
        private String examTitle;
        private SessionStatus status;
        private int questionsServed;
        private int targetCount;
        private LocalDateTime startedAt;
        private LocalDateTime completedAt;
        private Long remainingSeconds;

        public StudentSessionView() {}

        public static Builder builder() { return new Builder(); }

        public static class Builder {
            private final StudentSessionView v = new StudentSessionView();
            public Builder sessionId(Long id) { v.sessionId = id; return this; }
            public Builder examId(Long id) { v.examId = id; return this; }
            public Builder examTitle(String s) { v.examTitle = s; return this; }
            public Builder status(SessionStatus s) { v.status = s; return this; }
            public Builder questionsServed(int n) { v.questionsServed = n; return this; }
            public Builder targetCount(int n) { v.targetCount = n; return this; }
            public Builder startedAt(LocalDateTime t) { v.startedAt = t; return this; }
            public Builder completedAt(LocalDateTime t) { v.completedAt = t; return this; }
            public Builder remainingSeconds(Long s) { v.remainingSeconds = s; return this; }
            public StudentSessionView build() { return v; }
        }

        public Long getSessionId() { return sessionId; }
        public Long getExamId() { return examId; }
        public String getExamTitle() { return examTitle; }
        public SessionStatus getStatus() { return status; }
        public int getQuestionsServed() { return questionsServed; }
        public int getTargetCount() { return targetCount; }
        public LocalDateTime getStartedAt() { return startedAt; }
        public LocalDateTime getCompletedAt() { return completedAt; }
        public Long getRemainingSeconds() { return remainingSeconds; }
    }

    /**
     * Student-safe acknowledgement returned after submitting an answer in an
     * adaptive session. Excludes correctness, theta, predicted probability,
     * item difficulty, item_b, and selection reason.
     */
    public static class StudentResponseReceipt {
        private Long responseId;
        private int sequenceNumber;
        private Long questionId;
        private Integer selectedOptionIndex;
        private LocalDateTime answeredAt;
        private int questionsServed;
        private int targetCount;
        private boolean sessionCompleted;

        public StudentResponseReceipt() {}

        public static Builder builder() { return new Builder(); }

        public static class Builder {
            private final StudentResponseReceipt r = new StudentResponseReceipt();
            public Builder responseId(Long id) { r.responseId = id; return this; }
            public Builder sequenceNumber(int n) { r.sequenceNumber = n; return this; }
            public Builder questionId(Long id) { r.questionId = id; return this; }
            public Builder selectedOptionIndex(Integer i) { r.selectedOptionIndex = i; return this; }
            public Builder answeredAt(LocalDateTime t) { r.answeredAt = t; return this; }
            public Builder questionsServed(int n) { r.questionsServed = n; return this; }
            public Builder targetCount(int n) { r.targetCount = n; return this; }
            public Builder sessionCompleted(boolean b) { r.sessionCompleted = b; return this; }
            public StudentResponseReceipt build() { return r; }
        }

        public Long getResponseId() { return responseId; }
        public int getSequenceNumber() { return sequenceNumber; }
        public Long getQuestionId() { return questionId; }
        public Integer getSelectedOptionIndex() { return selectedOptionIndex; }
        public LocalDateTime getAnsweredAt() { return answeredAt; }
        public int getQuestionsServed() { return questionsServed; }
        public int getTargetCount() { return targetCount; }
        public boolean isSessionCompleted() { return sessionCompleted; }
    }

    /** Staff-only session summary including ability trajectory metadata. */
    public static class StaffSessionSummary {
        private Long id;
        private Long examId;
        private String examTitle;
        private Long attemptId;
        private Long studentId;
        private String studentName;
        private SessionStatus status;
        private Long currentQuestionId;
        private double currentTheta;
        private double currentThetaSe;
        private String topicThetaJson;
        private ModelType modelType;
        private int questionsServed;
        private int targetCount;
        private LocalDateTime startedAt;
        private LocalDateTime completedAt;

        public StaffSessionSummary() {}

        public static Builder builder() { return new Builder(); }

        public static class Builder {
            private final StaffSessionSummary s = new StaffSessionSummary();
            public Builder id(Long id) { s.id = id; return this; }
            public Builder examId(Long id) { s.examId = id; return this; }
            public Builder examTitle(String t) { s.examTitle = t; return this; }
            public Builder attemptId(Long id) { s.attemptId = id; return this; }
            public Builder studentId(Long id) { s.studentId = id; return this; }
            public Builder studentName(String n) { s.studentName = n; return this; }
            public Builder status(SessionStatus st) { s.status = st; return this; }
            public Builder currentQuestionId(Long id) { s.currentQuestionId = id; return this; }
            public Builder currentTheta(double d) { s.currentTheta = d; return this; }
            public Builder currentThetaSe(double d) { s.currentThetaSe = d; return this; }
            public Builder topicThetaJson(String j) { s.topicThetaJson = j; return this; }
            public Builder modelType(ModelType m) { s.modelType = m; return this; }
            public Builder questionsServed(int n) { s.questionsServed = n; return this; }
            public Builder targetCount(int n) { s.targetCount = n; return this; }
            public Builder startedAt(LocalDateTime t) { s.startedAt = t; return this; }
            public Builder completedAt(LocalDateTime t) { s.completedAt = t; return this; }
            public StaffSessionSummary build() { return s; }
        }

        public Long getId() { return id; }
        public Long getExamId() { return examId; }
        public String getExamTitle() { return examTitle; }
        public Long getAttemptId() { return attemptId; }
        public Long getStudentId() { return studentId; }
        public String getStudentName() { return studentName; }
        public SessionStatus getStatus() { return status; }
        public Long getCurrentQuestionId() { return currentQuestionId; }
        public double getCurrentTheta() { return currentTheta; }
        public double getCurrentThetaSe() { return currentThetaSe; }
        public String getTopicThetaJson() { return topicThetaJson; }
        public ModelType getModelType() { return modelType; }
        public int getQuestionsServed() { return questionsServed; }
        public int getTargetCount() { return targetCount; }
        public LocalDateTime getStartedAt() { return startedAt; }
        public LocalDateTime getCompletedAt() { return completedAt; }
    }

    /** Staff-only per-question adaptive decision and outcome trace. */
    public static class StaffResponseDetail {
        private Long id;
        private Long sessionId;
        private Long questionId;
        private int sequenceNumber;
        private Integer selectedOptionIndex;
        private Boolean correct;
        private Double scoreRatio;
        private Double marksEarned;
        private double maxMarks;
        private Integer responseTimeSeconds;
        private double thetaBefore;
        private Double thetaAfter;
        private Double predictedPCorrect;
        private String itemDifficulty;
        private Double itemB;
        private String topic;
        private String selectionReason;
        private LocalDateTime servedAt;
        private LocalDateTime answeredAt;

        public StaffResponseDetail() {}

        public static Builder builder() { return new Builder(); }

        public static class Builder {
            private final StaffResponseDetail r = new StaffResponseDetail();
            public Builder id(Long id) { r.id = id; return this; }
            public Builder sessionId(Long id) { r.sessionId = id; return this; }
            public Builder questionId(Long id) { r.questionId = id; return this; }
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
            public StaffResponseDetail build() { return r; }
        }

        public Long getId() { return id; }
        public Long getSessionId() { return sessionId; }
        public Long getQuestionId() { return questionId; }
        public int getSequenceNumber() { return sequenceNumber; }
        public Integer getSelectedOptionIndex() { return selectedOptionIndex; }
        public Boolean getCorrect() { return correct; }
        public Double getScoreRatio() { return scoreRatio; }
        public Double getMarksEarned() { return marksEarned; }
        public double getMaxMarks() { return maxMarks; }
        public Integer getResponseTimeSeconds() { return responseTimeSeconds; }
        public double getThetaBefore() { return thetaBefore; }
        public Double getThetaAfter() { return thetaAfter; }
        public Double getPredictedPCorrect() { return predictedPCorrect; }
        public String getItemDifficulty() { return itemDifficulty; }
        public Double getItemB() { return itemB; }
        public String getTopic() { return topic; }
        public String getSelectionReason() { return selectionReason; }
        public LocalDateTime getServedAt() { return servedAt; }
        public LocalDateTime getAnsweredAt() { return answeredAt; }
    }

    /** Staff-only readiness diagnostic for supervised ML activation. */
    public static class ModelReadinessResponse {
        private long totalResponses;
        private long distinctStudents;
        private long distinctQuestions;
        private int minResponsesRequired;
        private int minStudentsRequired;
        private int minQuestionsRequired;
        private boolean readyForSupervisedTraining;
        private ModelType activeModelType;
        private ModelSnapshotMetadata activeSnapshot;

        public ModelReadinessResponse() {}

        public static Builder builder() { return new Builder(); }

        public static class Builder {
            private final ModelReadinessResponse m = new ModelReadinessResponse();
            public Builder totalResponses(long n) { m.totalResponses = n; return this; }
            public Builder distinctStudents(long n) { m.distinctStudents = n; return this; }
            public Builder distinctQuestions(long n) { m.distinctQuestions = n; return this; }
            public Builder minResponsesRequired(int n) { m.minResponsesRequired = n; return this; }
            public Builder minStudentsRequired(int n) { m.minStudentsRequired = n; return this; }
            public Builder minQuestionsRequired(int n) { m.minQuestionsRequired = n; return this; }
            public Builder readyForSupervisedTraining(boolean b) { m.readyForSupervisedTraining = b; return this; }
            public Builder activeModelType(ModelType t) { m.activeModelType = t; return this; }
            public Builder activeSnapshot(ModelSnapshotMetadata s) { m.activeSnapshot = s; return this; }
            public ModelReadinessResponse build() { return m; }
        }

        public long getTotalResponses() { return totalResponses; }
        public long getDistinctStudents() { return distinctStudents; }
        public long getDistinctQuestions() { return distinctQuestions; }
        public int getMinResponsesRequired() { return minResponsesRequired; }
        public int getMinStudentsRequired() { return minStudentsRequired; }
        public int getMinQuestionsRequired() { return minQuestionsRequired; }
        public boolean isReadyForSupervisedTraining() { return readyForSupervisedTraining; }
        public ModelType getActiveModelType() { return activeModelType; }
        public ModelSnapshotMetadata getActiveSnapshot() { return activeSnapshot; }
    }

    /** Staff-only metadata projection of a persisted model snapshot (omits raw weights). */
    public static class ModelSnapshotMetadata {
        private Long id;
        private ModelType modelType;
        private int version;
        private String featureSchemaVersion;
        private int trainingRows;
        private int distinctStudents;
        private int distinctQuestions;
        private Double valLogLoss;
        private Double valBrier;
        private Double valAuc;
        private boolean active;
        private LocalDateTime trainedAt;
        private Long trainedById;
        private String trainedByName;

        public ModelSnapshotMetadata() {}

        public static Builder builder() { return new Builder(); }

        public static class Builder {
            private final ModelSnapshotMetadata m = new ModelSnapshotMetadata();
            public Builder id(Long id) { m.id = id; return this; }
            public Builder modelType(ModelType t) { m.modelType = t; return this; }
            public Builder version(int v) { m.version = v; return this; }
            public Builder featureSchemaVersion(String s) { m.featureSchemaVersion = s; return this; }
            public Builder trainingRows(int n) { m.trainingRows = n; return this; }
            public Builder distinctStudents(int n) { m.distinctStudents = n; return this; }
            public Builder distinctQuestions(int n) { m.distinctQuestions = n; return this; }
            public Builder valLogLoss(Double d) { m.valLogLoss = d; return this; }
            public Builder valBrier(Double d) { m.valBrier = d; return this; }
            public Builder valAuc(Double d) { m.valAuc = d; return this; }
            public Builder active(boolean b) { m.active = b; return this; }
            public Builder trainedAt(LocalDateTime t) { m.trainedAt = t; return this; }
            public Builder trainedById(Long id) { m.trainedById = id; return this; }
            public Builder trainedByName(String s) { m.trainedByName = s; return this; }
            public ModelSnapshotMetadata build() { return m; }
        }

        public Long getId() { return id; }
        public ModelType getModelType() { return modelType; }
        public int getVersion() { return version; }
        public String getFeatureSchemaVersion() { return featureSchemaVersion; }
        public int getTrainingRows() { return trainingRows; }
        public int getDistinctStudents() { return distinctStudents; }
        public int getDistinctQuestions() { return distinctQuestions; }
        public Double getValLogLoss() { return valLogLoss; }
        public Double getValBrier() { return valBrier; }
        public Double getValAuc() { return valAuc; }
        public boolean isActive() { return active; }
        public LocalDateTime getTrainedAt() { return trainedAt; }
        public Long getTrainedById() { return trainedById; }
        public String getTrainedByName() { return trainedByName; }
    }

    /** Request body for answering the currently served adaptive MCQ question. */
    public static class AnswerRequest {
        @NotNull(message = "questionId is required")
        private Long questionId;

        @NotNull(message = "selectedOptionIndex is required")
        @Min(value = 0, message = "selectedOptionIndex must be >= 0")
        private Integer selectedOptionIndex;

        public AnswerRequest() {}

        public AnswerRequest(Long questionId, Integer selectedOptionIndex) {
            this.questionId = questionId;
            this.selectedOptionIndex = selectedOptionIndex;
        }

        public Long getQuestionId() { return questionId; }
        public void setQuestionId(Long questionId) { this.questionId = questionId; }
        public Integer getSelectedOptionIndex() { return selectedOptionIndex; }
        public void setSelectedOptionIndex(Integer selectedOptionIndex) { this.selectedOptionIndex = selectedOptionIndex; }
    }

    /**
     * Student-safe projection of the single currently assigned MCQ question.
     * Deliberately excludes correctIndex, difficulty, itemB, predicted probability,
     * and selection metadata.
     */
    public static class StudentQuestionView {
        private Long id;
        private QuestionType type;
        private String topic;
        private int marks;
        private String questionText;
        private List<String> options;

        public StudentQuestionView() {}

        public static Builder builder() { return new Builder(); }

        public static class Builder {
            private final StudentQuestionView q = new StudentQuestionView();
            public Builder id(Long id) { q.id = id; return this; }
            public Builder type(QuestionType t) { q.type = t; return this; }
            public Builder topic(String s) { q.topic = s; return this; }
            public Builder marks(int m) { q.marks = m; return this; }
            public Builder questionText(String s) { q.questionText = s; return this; }
            public Builder options(List<String> o) { q.options = o; return this; }
            public StudentQuestionView build() { return q; }
        }

        public Long getId() { return id; }
        public QuestionType getType() { return type; }
        public String getTopic() { return topic; }
        public int getMarks() { return marks; }
        public String getQuestionText() { return questionText; }
        public List<String> getOptions() { return options; }
    }

    /**
     * Student-safe response returned by start, current, status, answer, and
     * finish endpoints. Official score/grade fields are populated solely from
     * ExamResult once completed and released (never from latent theta).
     */
    public static class StudentAdaptiveStateResponse {
        private StudentSessionView session;
        private StudentQuestionView currentQuestion;
        private StudentResponseReceipt lastReceipt;
        private String completionReason;
        private Long resultId;
        private boolean showResult;
        private Integer officialTotalScore;
        private Integer officialMaxScore;
        private Double officialPercentage;
        private String officialGrade;
        private Boolean officialPassed;

        public StudentAdaptiveStateResponse() {}

        public static Builder builder() { return new Builder(); }

        public static class Builder {
            private final StudentAdaptiveStateResponse r = new StudentAdaptiveStateResponse();
            public Builder session(StudentSessionView s) { r.session = s; return this; }
            public Builder currentQuestion(StudentQuestionView q) { r.currentQuestion = q; return this; }
            public Builder lastReceipt(StudentResponseReceipt lr) { r.lastReceipt = lr; return this; }
            public Builder completionReason(String s) { r.completionReason = s; return this; }
            public Builder resultId(Long id) { r.resultId = id; return this; }
            public Builder showResult(boolean b) { r.showResult = b; return this; }
            public Builder officialTotalScore(Integer n) { r.officialTotalScore = n; return this; }
            public Builder officialMaxScore(Integer n) { r.officialMaxScore = n; return this; }
            public Builder officialPercentage(Double d) { r.officialPercentage = d; return this; }
            public Builder officialGrade(String s) { r.officialGrade = s; return this; }
            public Builder officialPassed(Boolean b) { r.officialPassed = b; return this; }
            public StudentAdaptiveStateResponse build() { return r; }
        }

        public StudentSessionView getSession() { return session; }
        public StudentQuestionView getCurrentQuestion() { return currentQuestion; }
        public StudentResponseReceipt getLastReceipt() { return lastReceipt; }
        public String getCompletionReason() { return completionReason; }
        public Long getResultId() { return resultId; }
        public boolean isShowResult() { return showResult; }
        public Integer getOfficialTotalScore() { return officialTotalScore; }
        public Integer getOfficialMaxScore() { return officialMaxScore; }
        public Double getOfficialPercentage() { return officialPercentage; }
        public String getOfficialGrade() { return officialGrade; }
        public Boolean getOfficialPassed() { return officialPassed; }
    }

    /** Staff-only full session trace containing ability trajectory and rule reasons. */
    public static class StaffSessionDetailResponse {
        private StaffSessionSummary session;
        private List<StaffResponseDetail> responses;

        public StaffSessionDetailResponse() {}

        public StaffSessionDetailResponse(StaffSessionSummary session, List<StaffResponseDetail> responses) {
            this.session = session;
            this.responses = responses;
        }

        public StaffSessionSummary getSession() { return session; }
        public List<StaffResponseDetail> getResponses() { return responses; }
    }

    /** Staff-only result returned when triggering supervised Logistic Regression training. */
    public static class ModelTrainingResponse {
        private boolean trained;
        private boolean activated;
        private ReadinessStatus readinessStatus;
        private ModelReadinessResponse readiness;
        private ValidationMetrics metrics;
        private ModelSnapshotMetadata snapshot;
        private String message;

        public ModelTrainingResponse() {}

        public static Builder builder() { return new Builder(); }

        public static class Builder {
            private final ModelTrainingResponse r = new ModelTrainingResponse();
            public Builder trained(boolean b) { r.trained = b; return this; }
            public Builder activated(boolean b) { r.activated = b; return this; }
            public Builder readinessStatus(ReadinessStatus s) { r.readinessStatus = s; return this; }
            public Builder readiness(ModelReadinessResponse m) { r.readiness = m; return this; }
            public Builder metrics(ValidationMetrics m) { r.metrics = m; return this; }
            public Builder snapshot(ModelSnapshotMetadata s) { r.snapshot = s; return this; }
            public Builder message(String s) { r.message = s; return this; }
            public ModelTrainingResponse build() { return r; }
        }

        public boolean isTrained() { return trained; }
        public boolean isActivated() { return activated; }
        public ReadinessStatus getReadinessStatus() { return readinessStatus; }
        public ModelReadinessResponse getReadiness() { return readiness; }
        public ValidationMetrics getMetrics() { return metrics; }
        public ModelSnapshotMetadata getSnapshot() { return snapshot; }
        public String getMessage() { return message; }
    }
}
