package com.testnexus.entity;

import com.testnexus.entity.AdaptiveSession.ModelType;
import jakarta.persistence.*;
import java.time.LocalDateTime;

/**
 * Persists metadata and learned parameters for future validated supervised
 * ML models (e.g., L2-regularized Logistic Regression) once real response
 * volume crosses minimum readiness thresholds.
 */
@Entity
@Table(
    name = "adaptive_model_snapshots",
    uniqueConstraints = {
        @UniqueConstraint(name = "uq_ams_type_version", columnNames = {"model_type", "version"})
    },
    indexes = {
        @Index(name = "idx_ams_active", columnList = "model_type, is_active"),
        @Index(name = "idx_ams_trained_at", columnList = "trained_at")
    }
)
public class AdaptiveModelSnapshot {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(name = "model_type", nullable = false, length = 32)
    private ModelType modelType;

    @Column(name = "version", nullable = false)
    private int version;

    @Column(name = "feature_schema_version", nullable = false, length = 32)
    private String featureSchemaVersion;

    @Column(name = "weights_json", columnDefinition = "TEXT", nullable = false)
    private String weightsJson;

    @Column(name = "training_rows", nullable = false)
    private int trainingRows;

    @Column(name = "distinct_students", nullable = false)
    private int distinctStudents;

    @Column(name = "distinct_questions", nullable = false)
    private int distinctQuestions;

    @Column(name = "val_log_loss")
    private Double valLogLoss;

    @Column(name = "val_brier")
    private Double valBrier;

    @Column(name = "val_auc")
    private Double valAuc;

    @Column(name = "is_active", nullable = false)
    private boolean active = false;

    @Column(name = "trained_at", nullable = false)
    private LocalDateTime trainedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "trained_by")
    private User trainedBy;

    public AdaptiveModelSnapshot() {}

    @PrePersist
    protected void onCreate() {
        if (trainedAt == null) trainedAt = LocalDateTime.now();
    }

    public static Builder builder() { return new Builder(); }

    public static class Builder {
        private final AdaptiveModelSnapshot m = new AdaptiveModelSnapshot();
        public Builder modelType(ModelType t) { m.modelType = t; return this; }
        public Builder version(int v) { m.version = v; return this; }
        public Builder featureSchemaVersion(String s) { m.featureSchemaVersion = s; return this; }
        public Builder weightsJson(String s) { m.weightsJson = s; return this; }
        public Builder trainingRows(int n) { m.trainingRows = n; return this; }
        public Builder distinctStudents(int n) { m.distinctStudents = n; return this; }
        public Builder distinctQuestions(int n) { m.distinctQuestions = n; return this; }
        public Builder valLogLoss(Double d) { m.valLogLoss = d; return this; }
        public Builder valBrier(Double d) { m.valBrier = d; return this; }
        public Builder valAuc(Double d) { m.valAuc = d; return this; }
        public Builder active(boolean b) { m.active = b; return this; }
        public Builder trainedAt(LocalDateTime t) { m.trainedAt = t; return this; }
        public Builder trainedBy(User u) { m.trainedBy = u; return this; }
        public AdaptiveModelSnapshot build() { return m; }
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public ModelType getModelType() { return modelType; }
    public void setModelType(ModelType modelType) { this.modelType = modelType; }
    public int getVersion() { return version; }
    public void setVersion(int version) { this.version = version; }
    public String getFeatureSchemaVersion() { return featureSchemaVersion; }
    public void setFeatureSchemaVersion(String featureSchemaVersion) { this.featureSchemaVersion = featureSchemaVersion; }
    public String getWeightsJson() { return weightsJson; }
    public void setWeightsJson(String weightsJson) { this.weightsJson = weightsJson; }
    public int getTrainingRows() { return trainingRows; }
    public void setTrainingRows(int trainingRows) { this.trainingRows = trainingRows; }
    public int getDistinctStudents() { return distinctStudents; }
    public void setDistinctStudents(int distinctStudents) { this.distinctStudents = distinctStudents; }
    public int getDistinctQuestions() { return distinctQuestions; }
    public void setDistinctQuestions(int distinctQuestions) { this.distinctQuestions = distinctQuestions; }
    public Double getValLogLoss() { return valLogLoss; }
    public void setValLogLoss(Double valLogLoss) { this.valLogLoss = valLogLoss; }
    public Double getValBrier() { return valBrier; }
    public void setValBrier(Double valBrier) { this.valBrier = valBrier; }
    public Double getValAuc() { return valAuc; }
    public void setValAuc(Double valAuc) { this.valAuc = valAuc; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
    public LocalDateTime getTrainedAt() { return trainedAt; }
    public void setTrainedAt(LocalDateTime trainedAt) { this.trainedAt = trainedAt; }
    public User getTrainedBy() { return trainedBy; }
    public void setTrainedBy(User trainedBy) { this.trainedBy = trainedBy; }
}
