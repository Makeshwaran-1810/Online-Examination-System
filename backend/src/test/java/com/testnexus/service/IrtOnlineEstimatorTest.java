package com.testnexus.service;

import com.testnexus.service.AbilityEstimator.AbilityState;
import com.testnexus.service.AbilityEstimator.PriorEvidence;
import com.testnexus.service.AbilityEstimator.TopicEvidence;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class IrtOnlineEstimatorTest {

    private IrtOnlineEstimator estimator;

    @BeforeEach
    void setUp() {
        estimator = new IrtOnlineEstimator();
    }

    @Test
    void initializesNeutralPriorWhenHistoryUnavailableOrTooSmall() {
        AbilityState nullPrior = estimator.initializeOverall(null);
        assertEquals(0.0, nullPrior.theta(), 1e-9);
        assertEquals(1.0, nullPrior.standardError(), 1e-9);
        assertEquals(0, nullPrior.responsesCount());

        AbilityState missingPct = estimator.initializeOverall(new PriorEvidence(null, 10));
        assertEquals(0.0, missingPct.theta(), 1e-9);

        AbilityState tooFew = estimator.initializeOverall(new PriorEvidence(95.0, 2));
        assertEquals(0.0, tooFew.theta(), 1e-9);
    }

    @Test
    void initializesBoundedShrunkPriorFromReliableHistory() {
        AbilityState high = estimator.initializeOverall(new PriorEvidence(100.0, 50));
        assertTrue(high.theta() > 0.0 && high.theta() <= IrtOnlineEstimator.THETA_MAX);
        assertTrue(high.standardError() < 1.0 && high.standardError() >= 0.55);

        AbilityState low = estimator.initializeOverall(new PriorEvidence(0.0, 50));
        assertTrue(low.theta() < 0.0 && low.theta() >= IrtOnlineEstimator.THETA_MIN);

        // Smaller history shrinks closer to neutral than larger history with same accuracy
        AbilityState smallHist = estimator.initializeOverall(new PriorEvidence(90.0, 4));
        AbilityState largeHist = estimator.initializeOverall(new PriorEvidence(90.0, 40));
        assertTrue(largeHist.theta() > smallHist.theta());
    }

    @Test
    void mapsDifficultyLabelsCorrectly() {
        assertEquals(-1.0, estimator.difficultyToB("Easy"), 1e-9);
        assertEquals(-1.0, estimator.difficultyToB(" easy "), 1e-9);
        assertEquals(0.0, estimator.difficultyToB("Medium"), 1e-9);
        assertEquals(1.0, estimator.difficultyToB("HARD"), 1e-9);
        assertEquals(0.0, estimator.difficultyToB(null), 1e-9);
        assertEquals(0.0, estimator.difficultyToB("unknown"), 1e-9);
    }

    @Test
    void computesAccurateAndNumericallyStableProbabilities() {
        assertEquals(0.5, estimator.predictProbability(0.0, 0.0), 1e-9);
        assertEquals(1.0 / (1.0 + Math.exp(-1.0)), estimator.predictProbability(1.0, 0.0), 1e-9);
        assertEquals(1.0 / (1.0 + Math.exp(1.0)), estimator.predictProbability(-1.0, 0.0), 1e-9);

        // Extreme logits stay finite and inside [0, 1]
        double pHigh = estimator.predictProbability(1000.0, -1000.0);
        double pLow = estimator.predictProbability(-1000.0, 1000.0);
        assertTrue(Double.isFinite(pHigh) && pHigh > 0.999999 && pHigh <= 1.0);
        assertTrue(Double.isFinite(pLow) && pLow >= 0.0 && pLow < 0.000001);
    }

    @Test
    void correctIncreasesAndIncorrectDecreasesAbilityWithStepBound() {
        AbilityState start = new AbilityState(0.0, 1.0, 0);

        AbilityState afterCorrect = estimator.updateAbility(start, 0.0, 1);
        assertTrue(afterCorrect.theta() > start.theta());
        assertTrue(afterCorrect.theta() - start.theta() <= IrtOnlineEstimator.MAX_STEP_PER_RESPONSE + 1e-9);
        assertEquals(1, afterCorrect.responsesCount());

        AbilityState afterWrong = estimator.updateAbility(start, 0.0, 0);
        assertTrue(afterWrong.theta() < start.theta());
        assertTrue(start.theta() - afterWrong.theta() <= IrtOnlineEstimator.MAX_STEP_PER_RESPONSE + 1e-9);
        assertEquals(1, afterWrong.responsesCount());

        // Very hard item answered correctly still respects MAX_STEP_PER_RESPONSE
        AbilityState surpriseCorrect = estimator.updateAbility(new AbilityState(-2.0, 1.5, 0), 2.0, 1);
        assertTrue(surpriseCorrect.theta() - (-2.0) <= IrtOnlineEstimator.MAX_STEP_PER_RESPONSE + 1e-9);
    }

    @Test
    void keepsAbilityAndUncertaintyWithinValidBounds() {
        AbilityState high = new AbilityState(0.0, 1.0, 0);
        for (int i = 0; i < 40; i++) {
            high = estimator.updateAbility(high, 1.0, 1);
            assertTrue(Double.isFinite(high.theta()));
            assertTrue(high.theta() >= IrtOnlineEstimator.THETA_MIN && high.theta() <= IrtOnlineEstimator.THETA_MAX);
            assertTrue(Double.isFinite(high.standardError()));
            assertTrue(high.standardError() >= IrtOnlineEstimator.MIN_SE
                    && high.standardError() <= IrtOnlineEstimator.MAX_SE);
        }
        assertTrue(high.standardError() < 1.0);

        AbilityState low = new AbilityState(0.0, 1.0, 0);
        for (int i = 0; i < 40; i++) {
            low = estimator.updateAbility(low, -1.0, 0);
            assertTrue(low.theta() >= IrtOnlineEstimator.THETA_MIN && low.theta() <= IrtOnlineEstimator.THETA_MAX);
            assertTrue(low.standardError() >= IrtOnlineEstimator.MIN_SE
                    && low.standardError() <= IrtOnlineEstimator.MAX_SE);
        }
    }

    @Test
    void topicAbilityOnlyContributesOnceThresholdMet() {
        AbilityState overall = new AbilityState(0.0, 0.8, 4);
        assertFalse(estimator.hasSufficientTopicEvidence(0));
        assertFalse(estimator.hasSufficientTopicEvidence(1));
        assertTrue(estimator.hasSufficientTopicEvidence(2));

        // 1 response -> insufficient, falls back to overall theta
        TopicEvidence one = estimator.updateTopicAbility(null, "Python", 0.0, 1);
        assertEquals(overall.theta(), estimator.effectiveTheta(overall, one), 1e-9);

        // 2 responses -> blended with overall
        TopicEvidence two = estimator.updateTopicAbility(one, "Python", 0.0, 1);
        double blended = estimator.effectiveTheta(overall, two);
        assertTrue(blended > overall.theta() && blended < two.theta());
    }

    @Test
    void rejectsInvalidInputs() {
        AbilityState valid = new AbilityState(0.0, 1.0, 0);
        assertThrows(IllegalArgumentException.class, () -> estimator.updateAbility(null, 0.0, 1));
        assertThrows(IllegalArgumentException.class, () -> estimator.updateAbility(valid, 0.0, 2));
        assertThrows(IllegalArgumentException.class, () -> estimator.updateAbility(valid, 0.0, -1));
        assertThrows(IllegalArgumentException.class, () -> estimator.updateAbility(valid, Double.NaN, 1));
        assertThrows(IllegalArgumentException.class, () -> estimator.predictProbability(Double.POSITIVE_INFINITY, 0.0));
        assertThrows(IllegalArgumentException.class, () -> estimator.updateAbility(new AbilityState(0.0, 0.0, 0), 0.0, 1));
        assertThrows(IllegalArgumentException.class, () -> estimator.initializeOverall(new PriorEvidence(120.0, 10)));
        assertThrows(IllegalArgumentException.class, () -> estimator.initializeOverall(new PriorEvidence(-5.0, 10)));
        assertThrows(IllegalArgumentException.class, () -> estimator.updateTopicAbility(null, "  ", 0.0, 1));
    }
}
