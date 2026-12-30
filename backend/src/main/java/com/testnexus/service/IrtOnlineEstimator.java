package com.testnexus.service;

import org.springframework.stereotype.Service;

import java.util.Locale;
import java.util.Optional;

/**
 * Pure-Java online 1-Parameter Logistic (1PL / Rasch) IRT estimator using a
 * regularized Bayesian MAP (single damped Newton-Raphson) step.
 *
 * <p><b>Honesty note:</b> This is a mathematically grounded probabilistic
 * online estimator for cold-start and low-data operation — it is <i>not</i>
 * a trained supervised machine learning model.
 *
 * <h3>Mathematical Model</h3>
 * <ul>
 *   <li>Item response probability:
 *       {@code P(correct | theta, b) = 1 / (1 + exp(-(theta - b)))}</li>
 *   <li>Difficulty priors: {@code Easy = -1.0}, {@code Medium = 0.0},
 *       {@code Hard = +1.0} (unknown/null defaults to {@code 0.0}).</li>
 *   <li>Local Gaussian prior centered at {@code theta_t} with precision
 *       {@code tau_t = 1 / SE_t^2}.</li>
 *   <li>Online MAP Newton-Raphson step for binary outcome {@code y in {0, 1}}:
 *       {@code delta = clamp((y - p) / (tau_t + p * (1 - p)), -0.65, +0.65)}
 *       <br>{@code theta_{t+1} = clamp(theta_t + delta, -2.5, +2.5)}</li>
 *   <li>Laplace posterior standard error update:
 *       {@code SE_{t+1} = clamp(1 / sqrt(tau_t + p * (1 - p)), 0.25, 1.5)}</li>
 * </ul>
 *
 * <h3>Numerical &amp; Statistical Safeguards</h3>
 * <ul>
 *   <li>Logit argument {@code z = theta - b} is clamped to {@code [-30, +30]}
 *       to prevent {@code Math.exp} overflow/underflow.</li>
 *   <li>Step size capped at {@code 0.65} so a single lucky guess or slip
 *       cannot cause an extreme jump.</li>
 *   <li>Global ability bounded to {@code [-2.5, +2.5]}.</li>
 *   <li>Posterior SE floor {@code 0.25} keeps the estimator responsive to
 *       changing performance rather than freezing.</li>
 *   <li>Historical accuracy prior requires at least {@value #MIN_PRIOR_QUESTIONS}
 *       scored items and is shrunk toward neutral {@code 0.0}.</li>
 *   <li>Topic-level ability contributes only once at least
 *       {@value #MIN_TOPIC_EVIDENCE} items exist for that topic.</li>
 * </ul>
 */
@Service
public class IrtOnlineEstimator implements AbilityEstimator {

    public static final double DIFFICULTY_EASY_B = -1.0;
    public static final double DIFFICULTY_MEDIUM_B = 0.0;
    public static final double DIFFICULTY_HARD_B = 1.0;

    public static final double THETA_MIN = -2.5;
    public static final double THETA_MAX = 2.5;
    public static final double NEUTRAL_THETA = 0.0;

    public static final double INITIAL_SE = 1.0;
    public static final double MIN_SE = 0.25;
    public static final double MAX_SE = 1.5;
    public static final double MAX_STEP_PER_RESPONSE = 0.65;

    public static final int MIN_PRIOR_QUESTIONS = 3;
    public static final double PRIOR_SHRINKAGE_WEIGHT = 5.0;
    public static final int MIN_TOPIC_EVIDENCE = 2;

    private static final double MAX_LOGIT_ABS = 30.0;
    private static final double PROB_SMOOTH_MIN = 0.05;
    private static final double PROB_SMOOTH_MAX = 0.95;

    @Override
    public double difficultyToB(String difficultyLabel) {
        if (difficultyLabel == null || difficultyLabel.isBlank()) {
            return DIFFICULTY_MEDIUM_B;
        }
        return switch (difficultyLabel.trim().toLowerCase(Locale.ROOT)) {
            case "easy" -> DIFFICULTY_EASY_B;
            case "medium" -> DIFFICULTY_MEDIUM_B;
            case "hard" -> DIFFICULTY_HARD_B;
            default -> DIFFICULTY_MEDIUM_B;
        };
    }

    @Override
    public AbilityState initializeOverall(PriorEvidence prior) {
        if (prior == null || prior.historicalAccuracyPct() == null || prior.historicalQuestionsCount() < MIN_PRIOR_QUESTIONS) {
            return new AbilityState(NEUTRAL_THETA, INITIAL_SE, 0);
        }
        double pct = prior.historicalAccuracyPct();
        if (!Double.isFinite(pct) || pct < 0.0 || pct > 100.0) {
            throw new IllegalArgumentException("historicalAccuracyPct must be finite and within [0, 100]");
        }
        double p = clamp(pct / 100.0, PROB_SMOOTH_MIN, PROB_SMOOTH_MAX);
        double rawLogit = Math.log(p / (1.0 - p));
        double n = prior.historicalQuestionsCount();
        double shrinkage = n / (n + PRIOR_SHRINKAGE_WEIGHT);
        double priorTheta = clamp(rawLogit * shrinkage, THETA_MIN, THETA_MAX);
        double priorSe = clamp(INITIAL_SE / Math.sqrt(1.0 + 0.1 * n), 0.55, INITIAL_SE);
        return new AbilityState(priorTheta, priorSe, 0);
    }

    @Override
    public double predictProbability(double theta, double itemB) {
        requireFinite(theta, "theta");
        requireFinite(itemB, "itemB");
        double z = clamp(theta - itemB, -MAX_LOGIT_ABS, MAX_LOGIT_ABS);
        return 1.0 / (1.0 + Math.exp(-z));
    }

    @Override
    public AbilityState updateAbility(AbilityState current, double itemB, int outcome) {
        if (current == null) {
            throw new IllegalArgumentException("current AbilityState must not be null");
        }
        validateStateValues(current.theta(), current.standardError(), current.responsesCount());
        requireFinite(itemB, "itemB");
        if (outcome != 0 && outcome != 1) {
            throw new IllegalArgumentException("MCQ outcome must be 0 or 1, got: " + outcome);
        }

        double p = predictProbability(current.theta(), itemB);
        double fisherInfo = p * (1.0 - p);
        double se = clamp(current.standardError(), MIN_SE, MAX_SE);
        double priorPrecision = 1.0 / (se * se);
        double posteriorPrecision = priorPrecision + fisherInfo;

        double rawStep = (outcome - p) / posteriorPrecision;
        double boundedStep = clamp(rawStep, -MAX_STEP_PER_RESPONSE, MAX_STEP_PER_RESPONSE);
        double updatedTheta = clamp(current.theta() + boundedStep, THETA_MIN, THETA_MAX);
        double updatedSe = clamp(1.0 / Math.sqrt(posteriorPrecision), MIN_SE, MAX_SE);

        return new AbilityState(updatedTheta, updatedSe, current.responsesCount() + 1);
    }

    @Override
    public TopicEvidence updateTopicAbility(TopicEvidence current, String topic, double itemB, int outcome) {
        if (topic == null || topic.isBlank()) {
            throw new IllegalArgumentException("topic must not be blank");
        }
        AbilityState base = current == null
                ? new AbilityState(NEUTRAL_THETA, INITIAL_SE, 0)
                : new AbilityState(current.theta(), current.standardError(), current.responsesCount());
        AbilityState updated = updateAbility(base, itemB, outcome);
        return new TopicEvidence(topic.trim(), updated.theta(), updated.standardError(), updated.responsesCount());
    }

    @Override
    public boolean hasSufficientTopicEvidence(int responsesCount) {
        return responsesCount >= MIN_TOPIC_EVIDENCE;
    }

    @Override
    public double effectiveTheta(AbilityState overall, TopicEvidence topic) {
        if (overall == null) {
            throw new IllegalArgumentException("overall AbilityState must not be null");
        }
        validateStateValues(overall.theta(), overall.standardError(), overall.responsesCount());
        if (topic == null || !hasSufficientTopicEvidence(topic.responsesCount())) {
            return clamp(overall.theta(), THETA_MIN, THETA_MAX);
        }
        validateStateValues(topic.theta(), topic.standardError(), topic.responsesCount());

        double overallPrecision = 1.0 / (overall.standardError() * overall.standardError());
        double topicPrecision = 1.0 / (topic.standardError() * topic.standardError());
        double blended = (overall.theta() * overallPrecision + topic.theta() * topicPrecision)
                / (overallPrecision + topicPrecision);
        return clamp(blended, THETA_MIN, THETA_MAX);
    }

    @Override
    public Optional<String> estimatorName() {
        return Optional.of("IRT_ONLINE");
    }

    private void validateStateValues(double theta, double standardError, int responsesCount) {
        requireFinite(theta, "theta");
        requireFinite(standardError, "standardError");
        if (standardError <= 0.0) {
            throw new IllegalArgumentException("standardError must be positive, got: " + standardError);
        }
        if (responsesCount < 0) {
            throw new IllegalArgumentException("responsesCount must be non-negative, got: " + responsesCount);
        }
    }

    private static void requireFinite(double value, String name) {
        if (!Double.isFinite(value)) {
            throw new IllegalArgumentException(name + " must be finite, got: " + value);
        }
    }

    private static double clamp(double value, double min, double max) {
        return Math.max(min, Math.min(max, value));
    }
}
