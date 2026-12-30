package com.testnexus.service;

import com.testnexus.service.AdaptiveRuleEngine.CandidateQuestion;
import com.testnexus.service.AdaptiveRuleEngine.DifficultyTier;
import com.testnexus.service.AdaptiveRuleEngine.SelectionContext;
import com.testnexus.service.AdaptiveRuleEngine.SelectionPolicy;
import com.testnexus.service.AdaptiveRuleEngine.SelectionResult;
import com.testnexus.service.AdaptiveRuleEngine.SelectionStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

class AdaptiveRuleEngineTest {

    private AdaptiveRuleEngine engine;
    private IrtOnlineEstimator irt;

    @BeforeEach
    void setUp() {
        engine = new AdaptiveRuleEngine();
        irt = new IrtOnlineEstimator();
    }

    private SelectionResult select(List<CandidateQuestion> pool,
                                   Set<Long> served,
                                   Map<String, Integer> topicCounts,
                                   String prevDiff,
                                   double theta,
                                   SelectionPolicy policy) {
        return engine.selectNext(new SelectionContext(
                pool,
                served,
                topicCounts,
                prevDiff,
                theta,
                policy,
                (t, q) -> irt.predictProbability(t, q.itemB())
        ));
    }

    @Test
    void selectsOnlyConfiguredMcqQuestionsAndExcludesServed() {
        List<CandidateQuestion> pool = List.of(
                new CandidateQuestion(101L, "CODING", "Algorithms", "Medium", 2, 0.0),
                new CandidateQuestion(102L, "MCQ", "Python", "Medium", 2, 0.0),
                new CandidateQuestion(103L, "MCQ", "SQL", "Medium", 2, 0.0)
        );

        SelectionResult r1 = select(pool, Set.of(102L), Map.of(), null, 0.0, SelectionPolicy.defaultPolicy());
        assertEquals(SelectionStatus.SELECTED, r1.status());
        assertEquals(103L, r1.selectedQuestion().questionId());
        assertNotNull(r1.selectionReason());
        assertTrue(r1.selectionReason().contains("topic=SQL"));

        // Non-MCQ-only pool rejected
        SelectionResult noMcq = select(
                List.of(new CandidateQuestion(1L, "CODING", "Java", "Easy", 10, -1.0)),
                Set.of(), Map.of(), null, 0.0, SelectionPolicy.defaultPolicy());
        assertEquals(SelectionStatus.INVALID_POOL_NO_MCQ, noMcq.status());
        assertNull(noMcq.selectedQuestion());
    }

    @Test
    void enforcesDifficultyStepLimitAndBounds() {
        List<CandidateQuestion> pool = List.of(
                new CandidateQuestion(1L, "MCQ", "Python", "Easy", 2, -1.0),
                new CandidateQuestion(2L, "MCQ", "Python", "Hard", 2, 1.0)
        );

        // From Easy with maxStep=1, Hard is disallowed (and Easy already served) -> NO_CANDIDATES
        SelectionResult blocked = select(pool, Set.of(1L), Map.of("Python", 1), "Easy", 1.0, SelectionPolicy.defaultPolicy());
        assertEquals(SelectionStatus.NO_CANDIDATES, blocked.status());
        assertNull(blocked.selectedQuestion());

        // Min/max difficulty restriction: only MEDIUM allowed
        List<CandidateQuestion> fullPool = List.of(
                new CandidateQuestion(1L, "MCQ", "Python", "Easy", 2, -1.0),
                new CandidateQuestion(2L, "MCQ", "Python", "Medium", 2, 0.0),
                new CandidateQuestion(3L, "MCQ", "Python", "Hard", 2, 1.0)
        );
        SelectionPolicy mediumOnly = new SelectionPolicy(1, DifficultyTier.MEDIUM, DifficultyTier.MEDIUM, 0.55, 0.70, true, 2);
        SelectionResult r = select(fullPool, Set.of(), Map.of(), null, 1.5, mediumOnly);
        assertEquals(SelectionStatus.SELECTED, r.status());
        assertEquals(2L, r.selectedQuestion().questionId());
    }

    @Test
    void balancesTopicCoverageDeterministically() {
        List<CandidateQuestion> pool = List.of(
                new CandidateQuestion(10L, "MCQ", "HTML", "Medium", 2, 0.0),
                new CandidateQuestion(11L, "MCQ", "Python", "Medium", 2, 0.0),
                new CandidateQuestion(12L, "MCQ", "SQL", "Medium", 2, 0.0)
        );

        // HTML already served twice, Python once, SQL zero times -> SQL MUST be chosen
        SelectionResult r = select(pool, Set.of(), Map.of("HTML", 2, "Python", 1), null, 0.5, SelectionPolicy.defaultPolicy());
        assertEquals(SelectionStatus.SELECTED, r.status());
        assertEquals(12L, r.selectedQuestion().questionId());
        assertTrue(r.selectionReason().contains("served=0"));
    }

    @Test
    void prefersTargetProbabilityWindowOverExtremeItems() {
        // theta = 0.5 -> itemB=-1.0 gives P=0.82 (too easy), itemB=0.0 gives P=0.62 (inside [0.55, 0.70]), itemB=1.0 gives P=0.38 (too hard)
        List<CandidateQuestion> pool = List.of(
                new CandidateQuestion(1L, "MCQ", "Python", "Easy", 2, -1.0),
                new CandidateQuestion(2L, "MCQ", "Python", "Medium", 2, 0.0),
                new CandidateQuestion(3L, "MCQ", "Python", "Hard", 2, 1.0)
        );
        SelectionPolicy noTopicBalance = new SelectionPolicy(1, DifficultyTier.EASY, DifficultyTier.HARD, 0.55, 0.70, false, 2);
        SelectionResult r = select(pool, Set.of(), Map.of(), "Medium", 0.5, noTopicBalance);
        assertEquals(SelectionStatus.SELECTED, r.status());
        assertEquals(2L, r.selectedQuestion().questionId());
        assertTrue(r.predictedPCorrect() >= 0.55 && r.predictedPCorrect() <= 0.70);
        assertTrue(r.selectionReason().contains("in target"));
    }

    @Test
    void tieBreaksDeterministicallyByTopicThenQuestionId() {
        List<CandidateQuestion> pool = List.of(
                new CandidateQuestion(50L, "MCQ", "SQL", "Medium", 2, 0.0),
                new CandidateQuestion(20L, "MCQ", "CSS", "Medium", 2, 0.0),
                new CandidateQuestion(10L, "MCQ", "CSS", "Medium", 2, 0.0)
        );
        SelectionResult r1 = select(pool, Set.of(), Map.of(), null, 0.5, SelectionPolicy.defaultPolicy());
        SelectionResult r2 = select(pool, Set.of(), Map.of(), null, 0.5, SelectionPolicy.defaultPolicy());
        assertEquals(10L, r1.selectedQuestion().questionId());
        assertEquals(r1.selectedQuestion().questionId(), r2.selectedQuestion().questionId());
        assertEquals(r1.selectionReason(), r2.selectionReason());
    }

    @Test
    void enforcesEqualPositiveMarksAcrossPool() {
        List<CandidateQuestion> mixed = List.of(
                new CandidateQuestion(1L, "MCQ", "Python", "Easy", 2, -1.0),
                new CandidateQuestion(2L, "MCQ", "SQL", "Medium", 5, 0.0)
        );
        SelectionResult mixedRes = select(mixed, Set.of(), Map.of(), null, 0.0, SelectionPolicy.defaultPolicy());
        assertEquals(SelectionStatus.INVALID_POOL_MIXED_MARKS, mixedRes.status());
        assertNull(mixedRes.selectedQuestion());

        List<CandidateQuestion> zeroMarks = List.of(
                new CandidateQuestion(1L, "MCQ", "Python", "Easy", 0, -1.0)
        );
        SelectionResult zeroRes = select(zeroMarks, Set.of(), Map.of(), null, 0.0, SelectionPolicy.defaultPolicy());
        assertEquals(SelectionStatus.INVALID_POOL_MIXED_MARKS, zeroRes.status());
    }

    @Test
    void handlesEmptyOrExhaustedPoolsSafely() {
        SelectionResult empty = select(List.of(), Set.of(), Map.of(), null, 0.0, SelectionPolicy.defaultPolicy());
        assertEquals(SelectionStatus.NO_CANDIDATES, empty.status());
        assertNull(empty.selectedQuestion());

        List<CandidateQuestion> pool = List.of(new CandidateQuestion(1L, "MCQ", "Python", "Easy", 2, -1.0));
        SelectionResult exhausted = select(pool, Set.of(1L), Map.of("Python", 1), "Easy", 0.0, SelectionPolicy.defaultPolicy());
        assertEquals(SelectionStatus.NO_CANDIDATES, exhausted.status());
        assertNull(exhausted.selectedQuestion());
    }
}
