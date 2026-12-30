package com.testnexus.service;

import com.testnexus.entity.AdaptiveModelSnapshot;
import com.testnexus.entity.AdaptiveSession.ModelType;
import com.testnexus.repository.AdaptiveModelSnapshotRepository;
import com.testnexus.repository.AdaptiveResponseRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * Pure-Java readiness gate, student-aware evaluator, and L2-regularized
 * Logistic Regression trainer for the Hybrid Adaptive Assessment Engine.
 *
 * <p><b>Data honesty policy:</b>
 * <ul>
 *   <li>Operates strictly on real labeled {@code AdaptiveResponse} records —
 *       never generates or injects synthetic production data.</li>
 *   <li>Returns {@link ReadinessStatus#NOT_READY} with exact counts and
 *       reasons whenever data volume or label diversity is insufficient.</li>
 *   <li>Validates candidates on a <b>student-aware</b> held-out split so no
 *       student appears in both training and validation sets.</li>
 *   <li>Activates a trained model <b>only</b> if it strictly improves Log Loss
 *       over the {@link IrtOnlineEstimator} baseline without degrading Brier
 *       Score or ROC AUC. Otherwise falls back cleanly to IRT.</li>
 * </ul>
 *
 * <p><b>Feature schema ({@value #FEATURE_SCHEMA_VERSION}):</b>
 * All features are available <i>prior</i> to the student answering the target
 * item (no target leakage):
 * <ol>
 *   <li>{@code bias} = 1.0 (unregularized)</li>
 *   <li>{@code thetaBefore} = student's latent ability before the item</li>
 *   <li>{@code itemB} = item difficulty prior ({@code Easy=-1, Medium=0, Hard=+1})</li>
 *   <li>{@code isEasy} = 1.0 if difficulty is Easy, else 0.0</li>
 *   <li>{@code isHard} = 1.0 if difficulty is Hard, else 0.0</li>
 *   <li>{@code hasPrevResponseTime} = 1.0 if the student's previous answered
 *       item had a valid non-negative response time, else 0.0</li>
 *   <li>{@code prevResponseTimeLog} = {@code log1p(prevResponseTimeSeconds)}
 *       clamped to {@code [0, 7]} when available, else {@code 0.0} (paired with
 *       the explicit missingness indicator — never imputed with a fake mean)</li>
 * </ol>
 */
@Service
public class LogisticRegressionModelService {

    public static final String FEATURE_SCHEMA_VERSION = "v1.0";
    public static final String[] FEATURE_NAMES = {
            "bias",
            "thetaBefore",
            "itemB",
            "isEasy",
            "isHard",
            "hasPrevResponseTime",
            "prevResponseTimeLog"
    };

    public static final int MIN_LABELED_RESPONSES = 200;
    public static final int MIN_DISTINCT_STUDENTS = 20;
    public static final int MIN_DISTINCT_QUESTIONS = 20;
    public static final int MIN_CLASS_COUNT = 10;
    public static final double MIN_MINORITY_SHARE = 0.05;

    public static final double DEFAULT_L2_LAMBDA = 1.0;
    private static final double DEFAULT_LEARNING_RATE = 0.15;
    private static final int DEFAULT_MAX_EPOCHS = 600;
    private static final double VALIDATION_STUDENT_FRACTION = 0.25;
    private static final double LOG_LOSS_EPS = 1e-12;
    private static final double MAX_LOG_RESPONSE_TIME = 7.0;

    private final AdaptiveResponseRepository responseRepository;
    private final AdaptiveModelSnapshotRepository snapshotRepository;
    private final IrtOnlineEstimator irtEstimator;

    public LogisticRegressionModelService(AdaptiveResponseRepository responseRepository,
                                          AdaptiveModelSnapshotRepository snapshotRepository,
                                          IrtOnlineEstimator irtEstimator) {
        this.responseRepository = responseRepository;
        this.snapshotRepository = snapshotRepository;
        this.irtEstimator = irtEstimator;
    }

    public enum ReadinessStatus {
        READY,
        NOT_READY
    }

    public record TrainingSample(
            long studentId,
            long questionId,
            double thetaBefore,
            Double itemB,
            String itemDifficulty,
            Integer prevResponseTimeSeconds,
            int outcome
    ) {}

    public record ReadinessReport(
            ReadinessStatus status,
            long totalResponses,
            long distinctStudents,
            long distinctQuestions,
            long positiveCount,
            long negativeCount,
            List<String> reasons,
            ModelType activeModelType
    ) {}

    public record ModelWeights(
            String featureSchemaVersion,
            String[] featureNames,
            double[] weights,
            double l2Lambda
    ) {}

    public record ValidationMetrics(
            double logLoss,
            double brierScore,
            Double auc,
            double baselineLogLoss,
            double baselineBrier,
            Double baselineAuc,
            int trainRows,
            int valRows,
            int trainStudents,
            int valStudents
    ) {}

    public record TrainingResult(
            boolean trained,
            boolean activated,
            ReadinessStatus readinessStatus,
            ReadinessReport readiness,
            ValidationMetrics metrics,
            ModelWeights weights,
            String message
    ) {}

    /**
     * Read-only diagnostic inspecting the actual database for supervised ML
     * readiness. Never creates or persists any records.
     */
    @Transactional(readOnly = true)
    public ReadinessReport checkDatabaseReadiness() {
        long total = responseRepository.countLabeledResponses();
        long students = responseRepository.countDistinctLabeledStudents();
        long questions = responseRepository.countDistinctLabeledQuestions();
        Optional<AdaptiveModelSnapshot> active = snapshotRepository
                .findFirstByModelTypeAndActiveTrueOrderByVersionDesc(ModelType.LOGISTIC_REGRESSION);

        List<String> reasons = new ArrayList<>();
        if (total < MIN_LABELED_RESPONSES) {
            reasons.add("Need at least " + MIN_LABELED_RESPONSES + " labeled responses (found " + total + ")");
        }
        if (students < MIN_DISTINCT_STUDENTS) {
            reasons.add("Need at least " + MIN_DISTINCT_STUDENTS + " distinct students (found " + students + ")");
        }
        if (questions < MIN_DISTINCT_QUESTIONS) {
            reasons.add("Need at least " + MIN_DISTINCT_QUESTIONS + " distinct questions (found " + questions + ")");
        }

        long positive = 0;
        long negative = 0;
        if (total >= MIN_LABELED_RESPONSES) {
            List<com.testnexus.entity.AdaptiveResponse> labeled = responseRepository.findAllLabeledOrdered();
            for (var r : labeled) {
                if (Boolean.TRUE.equals(r.getCorrect())) positive++;
                else if (Boolean.FALSE.equals(r.getCorrect())) negative++;
            }
            if (positive < MIN_CLASS_COUNT || negative < MIN_CLASS_COUNT) {
                reasons.add("Insufficient label diversity: need at least " + MIN_CLASS_COUNT
                        + " positive and " + MIN_CLASS_COUNT + " negative outcomes (found positive="
                        + positive + ", negative=" + negative + ")");
            } else {
                double minorityShare = Math.min(positive, negative) / (double) (positive + negative);
                if (minorityShare < MIN_MINORITY_SHARE) {
                    reasons.add(String.format(Locale.ROOT,
                            "Class imbalance too severe: minority share %.1f%% < %.1f%%",
                            minorityShare * 100.0, MIN_MINORITY_SHARE * 100.0));
                }
            }
        }

        ModelType activeType = active.isPresent() ? ModelType.LOGISTIC_REGRESSION : ModelType.IRT_ONLINE;
        ReadinessStatus status = reasons.isEmpty() ? ReadinessStatus.READY : ReadinessStatus.NOT_READY;
        return new ReadinessReport(status, total, students, questions, positive, negative, reasons, activeType);
    }

    /**
     * Evaluates readiness strictly on the supplied labeled samples without
     * mutating any database state.
     */
    public ReadinessReport evaluateReadiness(List<TrainingSample> samples, boolean hasActiveLrModel) {
        List<TrainingSample> valid = filterValidSamples(samples);
        Set<Long> students = new HashSet<>();
        Set<Long> questions = new HashSet<>();
        long positive = 0;
        long negative = 0;

        for (TrainingSample s : valid) {
            students.add(s.studentId());
            questions.add(s.questionId());
            if (s.outcome() == 1) positive++;
            else negative++;
        }

        List<String> reasons = new ArrayList<>();
        if (valid.size() < MIN_LABELED_RESPONSES) {
            reasons.add("Need at least " + MIN_LABELED_RESPONSES + " labeled responses (found " + valid.size() + ")");
        }
        if (students.size() < MIN_DISTINCT_STUDENTS) {
            reasons.add("Need at least " + MIN_DISTINCT_STUDENTS + " distinct students (found " + students.size() + ")");
        }
        if (questions.size() < MIN_DISTINCT_QUESTIONS) {
            reasons.add("Need at least " + MIN_DISTINCT_QUESTIONS + " distinct questions (found " + questions.size() + ")");
        }
        if (positive < MIN_CLASS_COUNT || negative < MIN_CLASS_COUNT) {
            reasons.add("Insufficient label diversity: need at least " + MIN_CLASS_COUNT
                    + " positive and " + MIN_CLASS_COUNT + " negative outcomes (found positive="
                    + positive + ", negative=" + negative + ")");
        } else {
            double minorityShare = Math.min(positive, negative) / (double) valid.size();
            if (minorityShare < MIN_MINORITY_SHARE) {
                reasons.add(String.format(Locale.ROOT,
                        "Class imbalance too severe: minority share %.1f%% < %.1f%%",
                        minorityShare * 100.0, MIN_MINORITY_SHARE * 100.0));
            }
        }

        ReadinessStatus status = reasons.isEmpty() ? ReadinessStatus.READY : ReadinessStatus.NOT_READY;
        ModelType activeType = hasActiveLrModel ? ModelType.LOGISTIC_REGRESSION : ModelType.IRT_ONLINE;
        return new ReadinessReport(status, valid.size(), students.size(), questions.size(),
                positive, negative, reasons, activeType);
    }

    /**
     * Trains an L2-regularized Logistic Regression model in memory, evaluates
     * it on a student-aware held-out validation split against the
     * {@link IrtOnlineEstimator} baseline, and determines whether it qualifies
     * for activation. Does not persist anything to the database.
     */
    public TrainingResult trainAndEvaluate(List<TrainingSample> samples, double l2Lambda) {
        if (!Double.isFinite(l2Lambda) || l2Lambda < 0.0) {
            throw new IllegalArgumentException("l2Lambda must be finite and >= 0");
        }
        List<TrainingSample> valid = filterValidSamples(samples);
        ReadinessReport readiness = evaluateReadiness(valid, false);
        if (readiness.status() != ReadinessStatus.READY) {
            return new TrainingResult(false, false, ReadinessStatus.NOT_READY, readiness, null, null,
                    "Dataset is NOT_READY for supervised training; continuing with IRT_ONLINE fallback.");
        }

        StudentSplit split = splitByStudent(valid, VALIDATION_STUDENT_FRACTION);
        if (split.train().isEmpty() || split.val().isEmpty()
                || !hasBothClasses(split.train()) || !hasBothClasses(split.val())) {
            return new TrainingResult(false, false, ReadinessStatus.NOT_READY, readiness, null, null,
                    "Student-aware split lacked class diversity in train or validation set; continuing with IRT_ONLINE fallback.");
        }

        double[] weights = fitLogisticRegression(split.train(), l2Lambda, DEFAULT_LEARNING_RATE, DEFAULT_MAX_EPOCHS);
        if (!allFinite(weights)) {
            return new TrainingResult(true, false, ReadinessStatus.READY, readiness, null, null,
                    "Training produced non-finite weights; model rejected and IRT_ONLINE remains active.");
        }

        double[] valPred = new double[split.val().size()];
        double[] basePred = new double[split.val().size()];
        int[] valY = new int[split.val().size()];
        for (int i = 0; i < split.val().size(); i++) {
            TrainingSample s = split.val().get(i);
            valPred[i] = sigmoid(dot(weights, extractFeatures(s)));
            basePred[i] = irtEstimator.predictProbability(s.thetaBefore(), resolveItemB(s));
            valY[i] = s.outcome();
        }

        ValidationMetrics metrics = new ValidationMetrics(
                computeLogLoss(valY, valPred),
                computeBrierScore(valY, valPred),
                computeAuc(valY, valPred),
                computeLogLoss(valY, basePred),
                computeBrierScore(valY, basePred),
                computeAuc(valY, basePred),
                split.train().size(),
                split.val().size(),
                split.trainStudentCount(),
                split.valStudentCount()
        );

        boolean beatsBaseline = isQualifiedForActivation(metrics);
        ModelWeights modelWeights = new ModelWeights(FEATURE_SCHEMA_VERSION, FEATURE_NAMES.clone(), weights, l2Lambda);
        String msg = beatsBaseline
                ? "Model passed student-aware validation and outperformed IRT baseline."
                : "Model did not outperform IRT baseline on validation; keeping IRT_ONLINE active.";

        return new TrainingResult(true, beatsBaseline, ReadinessStatus.READY, readiness, metrics,
                beatsBaseline ? modelWeights : null, msg);
    }

    /**
     * Predicts success probability using validated Logistic Regression weights
     * when available and schema-compatible; otherwise falls back seamlessly to
     * {@link IrtOnlineEstimator}.
     */
    public double predictProbability(ModelWeights activeWeights,
                                     double thetaBefore,
                                     Double itemB,
                                     String itemDifficulty,
                                     Integer prevResponseTimeSeconds) {
        double resolvedB = resolveItemB(itemB, itemDifficulty);
        if (isValidWeights(activeWeights)) {
            double[] x = extractFeatures(thetaBefore, resolvedB, itemDifficulty, prevResponseTimeSeconds);
            double p = sigmoid(dot(activeWeights.weights(), x));
            if (Double.isFinite(p)) {
                return p;
            }
        }
        return irtEstimator.predictProbability(thetaBefore, resolvedB);
    }

    boolean isQualifiedForActivation(ValidationMetrics m) {
        if (m == null) return false;
        if (!Double.isFinite(m.logLoss()) || !Double.isFinite(m.brierScore())
                || !Double.isFinite(m.baselineLogLoss()) || !Double.isFinite(m.baselineBrier())) {
            return false;
        }
        boolean betterLogLoss = m.logLoss() < m.baselineLogLoss();
        boolean nonWorseBrier = m.brierScore() <= m.baselineBrier();
        boolean nonWorseAuc = m.auc() == null || m.baselineAuc() == null || m.auc() >= m.baselineAuc();
        return betterLogLoss && nonWorseBrier && nonWorseAuc;
    }

    double[] extractFeatures(TrainingSample s) {
        return extractFeatures(s.thetaBefore(), resolveItemB(s), s.itemDifficulty(), s.prevResponseTimeSeconds());
    }

    double[] extractFeatures(double thetaBefore,
                             double resolvedItemB,
                             String itemDifficulty,
                             Integer prevResponseTimeSeconds) {
        String diff = itemDifficulty == null ? "" : itemDifficulty.trim().toLowerCase(Locale.ROOT);
        double isEasy = "easy".equals(diff) ? 1.0 : 0.0;
        double isHard = "hard".equals(diff) ? 1.0 : 0.0;

        boolean hasPrevTime = prevResponseTimeSeconds != null && prevResponseTimeSeconds >= 0;
        double hasPrevTimeFlag = hasPrevTime ? 1.0 : 0.0;
        double prevTimeLog = hasPrevTime
                ? Math.min(MAX_LOG_RESPONSE_TIME, Math.log1p(prevResponseTimeSeconds))
                : 0.0;

        return new double[]{
                1.0,
                clamp(thetaBefore, IrtOnlineEstimator.THETA_MIN, IrtOnlineEstimator.THETA_MAX),
                clamp(resolvedItemB, IrtOnlineEstimator.THETA_MIN, IrtOnlineEstimator.THETA_MAX),
                isEasy,
                isHard,
                hasPrevTimeFlag,
                prevTimeLog
        };
    }

    /**
     * Deterministic student-aware split: orders unique student IDs using a
     * fixed hash seed and reserves roughly {@code valFraction} of distinct
     * students strictly for validation.
     */
    record StudentSplit(List<TrainingSample> train, List<TrainingSample> val, int trainStudentCount, int valStudentCount) {}

    StudentSplit splitByStudent(List<TrainingSample> samples, double valFraction) {
        List<Long> studentIds = samples.stream()
                .map(TrainingSample::studentId)
                .distinct()
                .sorted(Comparator.comparingLong(id -> Long.hashCode(id * 2654435761L)))
                .toList();

        int valCount = Math.max(1, (int) Math.round(studentIds.size() * valFraction));
        valCount = Math.min(valCount, studentIds.size() - 1);
        Set<Long> valStudents = new HashSet<>(studentIds.subList(0, valCount));

        List<TrainingSample> train = new ArrayList<>();
        List<TrainingSample> val = new ArrayList<>();
        for (TrainingSample s : samples) {
            if (valStudents.contains(s.studentId())) val.add(s);
            else train.add(s);
        }
        return new StudentSplit(train, val, studentIds.size() - valCount, valCount);
    }

    private double[] fitLogisticRegression(List<TrainingSample> train,
                                           double l2Lambda,
                                           double learningRate,
                                           int maxEpochs) {
        int d = FEATURE_NAMES.length;
        int n = train.size();
        double[][] x = new double[n][];
        int[] y = new int[n];
        for (int i = 0; i < n; i++) {
            x[i] = extractFeatures(train.get(i));
            y[i] = train.get(i).outcome();
        }

        double[] w = new double[d];
        double[] grad = new double[d];
        for (int epoch = 0; epoch < maxEpochs; epoch++) {
            Arrays.fill(grad, 0.0);
            for (int i = 0; i < n; i++) {
                double err = sigmoid(dot(w, x[i])) - y[i];
                for (int j = 0; j < d; j++) {
                    grad[j] += err * x[i][j];
                }
            }
            double maxUpdate = 0.0;
            for (int j = 0; j < d; j++) {
                double reg = (j == 0) ? 0.0 : (l2Lambda * w[j]); // bias unregularized
                double step = learningRate * (grad[j] + reg) / n;
                w[j] -= step;
                maxUpdate = Math.max(maxUpdate, Math.abs(step));
            }
            if (maxUpdate < 1e-6) break;
        }
        return w;
    }

    public double computeLogLoss(int[] y, double[] preds) {
        if (y.length == 0 || y.length != preds.length) {
            throw new IllegalArgumentException("Labels and predictions must be non-empty and equal length");
        }
        double sum = 0.0;
        for (int i = 0; i < y.length; i++) {
            double p = clamp(preds[i], LOG_LOSS_EPS, 1.0 - LOG_LOSS_EPS);
            sum += -(y[i] * Math.log(p) + (1 - y[i]) * Math.log(1.0 - p));
        }
        return sum / y.length;
    }

    public double computeBrierScore(int[] y, double[] preds) {
        if (y.length == 0 || y.length != preds.length) {
            throw new IllegalArgumentException("Labels and predictions must be non-empty and equal length");
        }
        double sum = 0.0;
        for (int i = 0; i < y.length; i++) {
            double d = preds[i] - y[i];
            sum += d * d;
        }
        return sum / y.length;
    }

    /**
     * Exact Mann-Whitney U ROC AUC with average ranks for ties.
     * Returns {@code null} when only one class is present (AUC undefined).
     */
    public Double computeAuc(int[] y, double[] preds) {
        if (y.length == 0 || y.length != preds.length) {
            throw new IllegalArgumentException("Labels and predictions must be non-empty and equal length");
        }
        long pos = 0;
        long neg = 0;
        for (int label : y) {
            if (label == 1) pos++;
            else neg++;
        }
        if (pos == 0 || neg == 0) return null;

        Integer[] idx = new Integer[y.length];
        for (int i = 0; i < y.length; i++) idx[i] = i;
        Arrays.sort(idx, Comparator.comparingDouble(i -> preds[i]));

        double rankSumPos = 0.0;
        int i = 0;
        while (i < idx.length) {
            int j = i + 1;
            while (j < idx.length && Double.compare(preds[idx[j]], preds[idx[i]]) == 0) {
                j++;
            }
            // Average 1-based rank across tied group [i, j)
            double avgRank = (i + 1 + j) / 2.0;
            for (int k = i; k < j; k++) {
                if (y[idx[k]] == 1) rankSumPos += avgRank;
            }
            i = j;
        }
        return (rankSumPos - (pos * (pos + 1.0) / 2.0)) / (pos * (double) neg);
    }

    private List<TrainingSample> filterValidSamples(List<TrainingSample> samples) {
        if (samples == null || samples.isEmpty()) return List.of();
        return samples.stream()
                .filter(Objects::nonNull)
                .filter(s -> s.outcome() == 0 || s.outcome() == 1)
                .filter(s -> Double.isFinite(s.thetaBefore()))
                .filter(s -> s.itemB() == null || Double.isFinite(s.itemB()))
                .toList();
    }

    private boolean isValidWeights(ModelWeights mw) {
        return mw != null
                && FEATURE_SCHEMA_VERSION.equals(mw.featureSchemaVersion())
                && mw.weights() != null
                && mw.weights().length == FEATURE_NAMES.length
                && allFinite(mw.weights());
    }

    private boolean hasBothClasses(List<TrainingSample> list) {
        boolean hasPos = false;
        boolean hasNeg = false;
        for (TrainingSample s : list) {
            if (s.outcome() == 1) hasPos = true;
            else hasNeg = true;
            if (hasPos && hasNeg) return true;
        }
        return false;
    }

    private double resolveItemB(TrainingSample s) {
        return resolveItemB(s.itemB(), s.itemDifficulty());
    }

    private double resolveItemB(Double itemB, String itemDifficulty) {
        return itemB != null ? itemB : irtEstimator.difficultyToB(itemDifficulty);
    }

    private static double dot(double[] a, double[] b) {
        double s = 0.0;
        for (int i = 0; i < a.length; i++) s += a[i] * b[i];
        return s;
    }

    private static double sigmoid(double z) {
        double clamped = clamp(z, -30.0, 30.0);
        return 1.0 / (1.0 + Math.exp(-clamped));
    }

    private static boolean allFinite(double[] arr) {
        for (double v : arr) {
            if (!Double.isFinite(v)) return false;
        }
        return true;
    }

    private static double clamp(double value, double min, double max) {
        return Math.max(min, Math.min(max, value));
    }
}
