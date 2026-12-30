package com.testnexus.service;

import java.util.Optional;

/**
 * Abstraction for latent student ability estimation and item success
 * probability prediction in the Hybrid Adaptive Assessment Engine.
 *
 * <p>Deliberately decoupled from JPA entities so estimators remain pure,
 * deterministic, and independently unit-testable.
 */
public interface AbilityEstimator {

    /**
     * Snapshot of a student's estimated latent ability state.
     *
     * @param theta          estimated ability on the logit scale, bounded to [-2.5, +2.5]
     * @param standardError  posterior uncertainty estimate (SE &gt; 0)
     * @param responsesCount number of answered responses incorporated so far
     */
    record AbilityState(double theta, double standardError, int responsesCount) {}

    /**
     * Topic-scoped ability estimate tracked alongside the overall estimate.
     */
    record TopicEvidence(String topic, double theta, double standardError, int responsesCount) {}

    /**
     * Optional historical performance evidence supplied from existing
     * read-only analytics (for example, {@code SkillGapService}).
     *
     * @param historicalAccuracyPct  percentage in [0, 100], or {@code null} if unavailable
     * @param historicalQuestionsCount count of scored historical questions
     */
    record PriorEvidence(Double historicalAccuracyPct, int historicalQuestionsCount) {}

    /**
     * Maps a faculty-assigned difficulty label (Easy / Medium / Hard) to its
     * initial 1PL difficulty parameter {@code b}.
     */
    double difficultyToB(String difficultyLabel);

    /**
     * Initializes a student's overall ability state using either a neutral
     * prior ({@code theta = 0.0}) or optional reliable historical evidence.
     */
    AbilityState initializeOverall(PriorEvidence prior);

    /**
     * Predicts the probability of a correct answer for an item with
     * difficulty parameter {@code itemB} at ability {@code theta}.
     */
    double predictProbability(double theta, double itemB);

    /**
     * Updates the student's overall ability state after observing a binary
     * MCQ outcome ({@code 0} = incorrect, {@code 1} = correct).
     */
    AbilityState updateAbility(AbilityState current, double itemB, int outcome);

    /**
     * Updates a topic-level ability estimate after observing a binary MCQ
     * outcome. Callers should consult {@link #hasSufficientTopicEvidence(int)}
     * before relying on topic theta independently of overall theta.
     */
    TopicEvidence updateTopicAbility(TopicEvidence current, String topic, double itemB, int outcome);

    /**
     * Returns {@code true} when a topic has accumulated enough answered items
     * to contribute meaningfully to effective ability estimation.
     */
    boolean hasSufficientTopicEvidence(int responsesCount);

    /**
     * Returns the effective ability theta for a target topic: falls back to
     * overall theta when topic evidence is insufficient, or blends overall and
     * topic estimates via inverse-variance weighting once sufficient.
     */
    double effectiveTheta(AbilityState overall, TopicEvidence topic);

    /**
     * Optional helper returning a human-readable model identifier.
     */
    default Optional<String> estimatorName() {
        return Optional.of(getClass().getSimpleName());
    }
}
