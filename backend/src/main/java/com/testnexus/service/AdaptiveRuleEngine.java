package com.testnexus.service;

import org.springframework.stereotype.Component;

import java.util.*;

/**
 * Deterministic rule-based safety layer for selecting the next question in an
 * adaptive MCQ exam.
 *
 * <p>Guarantees enforced on every call:
 * <ul>
 *   <li>Pure in-memory logic — never accesses or mutates database state.</li>
 *   <li>Restricts selection exclusively to MCQ questions in the exam's pool.</li>
 *   <li>Enforces equal positive marks across the adaptive MCQ pool.</li>
 *   <li>Excludes all previously served question IDs (no repetition).</li>
 *   <li>Enforces configured {@code [minDifficulty, maxDifficulty]} bounds and
 *       maximum single-step tier movement ({@code maxDifficultyStep}, default 1).</li>
 *   <li>Balances topic coverage via deterministic least-served-topic deficit.</li>
 *   <li>Prefers candidates whose predicted success probability lies in
 *       {@code [targetProbMin, targetProbMax]} (default {@code [0.55, 0.70]}),
 *       closest to the midpoint.</li>
 *   <li>Deterministic tie-breaking: probability distance → topic count →
 *       normalized topic name → question ID ascending.</li>
 *   <li>Produces an explainable {@code selectionReason} strictly for staff
 *       audit/diagnostics (never expose to student DTOs).</li>
 * </ul>
 */
@Component
public class AdaptiveRuleEngine {

    public static final double DEFAULT_TARGET_PROB_MIN = 0.55;
    public static final double DEFAULT_TARGET_PROB_MAX = 0.70;
    public static final int DEFAULT_MAX_DIFFICULTY_STEP = 1;

    @FunctionalInterface
    public interface ProbabilityFunction {
        double predict(double theta, CandidateQuestion item);
    }

    public enum DifficultyTier {
        EASY(0, "Easy"),
        MEDIUM(1, "Medium"),
        HARD(2, "Hard");

        private final int rank;
        private final String label;

        DifficultyTier(int rank, String label) {
            this.rank = rank;
            this.label = label;
        }

        public int rank() { return rank; }
        public String label() { return label; }

        public int distanceTo(DifficultyTier other) {
            return Math.abs(this.rank - other.rank);
        }

        public static DifficultyTier parse(String raw) {
            if (raw == null || raw.isBlank()) return MEDIUM;
            return switch (raw.trim().toLowerCase(Locale.ROOT)) {
                case "easy" -> EASY;
                case "medium" -> MEDIUM;
                case "hard" -> HARD;
                default -> MEDIUM;
            };
        }
    }

    public record CandidateQuestion(
            long questionId,
            String questionType,
            String topic,
            String difficulty,
            int marks,
            double itemB
    ) {}

    public record SelectionPolicy(
            int maxDifficultyStep,
            DifficultyTier minDifficulty,
            DifficultyTier maxDifficulty,
            double targetProbMin,
            double targetProbMax,
            boolean enforceTopicBalance,
            int expectedMarks
    ) {
        public SelectionPolicy {
            if (maxDifficultyStep < 1 || maxDifficultyStep > 2) {
                throw new IllegalArgumentException("maxDifficultyStep must be 1 or 2");
            }
            if (minDifficulty == null || maxDifficulty == null || minDifficulty.rank() > maxDifficulty.rank()) {
                throw new IllegalArgumentException("Invalid difficulty bounds");
            }
            if (!Double.isFinite(targetProbMin) || !Double.isFinite(targetProbMax)
                    || targetProbMin <= 0.0 || targetProbMax >= 1.0 || targetProbMin > targetProbMax) {
                throw new IllegalArgumentException("Invalid target probability range");
            }
            if (expectedMarks < 0) {
                throw new IllegalArgumentException("expectedMarks must be >= 0");
            }
        }

        public static SelectionPolicy defaultPolicy() {
            return new SelectionPolicy(
                    DEFAULT_MAX_DIFFICULTY_STEP,
                    DifficultyTier.EASY,
                    DifficultyTier.HARD,
                    DEFAULT_TARGET_PROB_MIN,
                    DEFAULT_TARGET_PROB_MAX,
                    true,
                    0
            );
        }
    }

    public record SelectionContext(
            List<CandidateQuestion> pool,
            Set<Long> servedQuestionIds,
            Map<String, Integer> topicServedCounts,
            String previousDifficulty,
            double effectiveTheta,
            SelectionPolicy policy,
            ProbabilityFunction probabilityFunction
    ) {}

    public enum SelectionStatus {
        SELECTED,
        NO_CANDIDATES,
        INVALID_POOL_NO_MCQ,
        INVALID_POOL_MIXED_MARKS
    }

    public record SelectionResult(
            SelectionStatus status,
            CandidateQuestion selectedQuestion,
            Double predictedPCorrect,
            String selectionReason
    ) {}

    private record ScoredCandidate(
            CandidateQuestion question,
            DifficultyTier tier,
            String normalizedTopic,
            int topicServedCount,
            double predictedP,
            boolean inTargetRange,
            double distanceToMid
    ) {}

    public SelectionResult selectNext(SelectionContext context) {
        if (context == null) {
            throw new IllegalArgumentException("SelectionContext must not be null");
        }
        SelectionPolicy policy = context.policy() != null ? context.policy() : SelectionPolicy.defaultPolicy();
        if (context.probabilityFunction() == null) {
            throw new IllegalArgumentException("probabilityFunction must not be null");
        }
        if (!Double.isFinite(context.effectiveTheta())) {
            throw new IllegalArgumentException("effectiveTheta must be finite");
        }

        List<CandidateQuestion> rawPool = context.pool() == null ? List.of() : context.pool();
        if (rawPool.isEmpty()) {
            return new SelectionResult(SelectionStatus.NO_CANDIDATES, null, null, "Exam question pool is empty");
        }

        // 1. MCQ-only filter (Phase 4 initial scope)
        List<CandidateQuestion> mcqPool = rawPool.stream()
                .filter(Objects::nonNull)
                .filter(q -> q.questionType() != null && "MCQ".equalsIgnoreCase(q.questionType().trim()))
                .toList();
        if (mcqPool.isEmpty()) {
            return new SelectionResult(SelectionStatus.INVALID_POOL_NO_MCQ, null, null,
                    "Adaptive pool contains no eligible MCQ questions");
        }

        // 2. Enforce equal positive marks across adaptive MCQ pool
        int requiredMarks = policy.expectedMarks() > 0 ? policy.expectedMarks() : mcqPool.get(0).marks();
        if (requiredMarks <= 0) {
            return new SelectionResult(SelectionStatus.INVALID_POOL_MIXED_MARKS, null, null,
                    "Adaptive MCQ questions must have positive marks");
        }
        for (CandidateQuestion q : mcqPool) {
            if (q.marks() != requiredMarks) {
                return new SelectionResult(SelectionStatus.INVALID_POOL_MIXED_MARKS, null, null,
                        "Adaptive MCQ pool has unequal marks (expected " + requiredMarks + ", found " + q.marks()
                                + " on questionId=" + q.questionId() + ")");
            }
        }

        Set<Long> served = context.servedQuestionIds() == null ? Set.of() : context.servedQuestionIds();
        Map<String, Integer> topicCounts = normalizeTopicCountMap(context.topicServedCounts());
        DifficultyTier prevTier = (context.previousDifficulty() != null && !context.previousDifficulty().isBlank())
                ? DifficultyTier.parse(context.previousDifficulty())
                : null;

        // 3. Exclude served questions, enforce [minDifficulty, maxDifficulty] & difficulty step limit
        List<CandidateQuestion> eligible = new ArrayList<>();
        for (CandidateQuestion q : mcqPool) {
            if (served.contains(q.questionId())) continue;
            DifficultyTier tier = DifficultyTier.parse(q.difficulty());
            if (tier.rank() < policy.minDifficulty().rank() || tier.rank() > policy.maxDifficulty().rank()) {
                continue;
            }
            if (prevTier != null && tier.distanceTo(prevTier) > policy.maxDifficultyStep()) {
                continue;
            }
            eligible.add(q);
        }

        if (eligible.isEmpty()) {
            String reason = prevTier != null
                    ? "No unserved MCQ within [" + policy.minDifficulty().label() + ", " + policy.maxDifficulty().label()
                    + "] and step <= " + policy.maxDifficultyStep() + " from " + prevTier.label()
                    : "No unserved MCQ within [" + policy.minDifficulty().label() + ", " + policy.maxDifficulty().label() + "]";
            return new SelectionResult(SelectionStatus.NO_CANDIDATES, null, null, reason);
        }

        // 4. Deterministic topic deficit / round-robin balance
        List<CandidateQuestion> topicFiltered = eligible;
        int minTopicCount = 0;
        if (policy.enforceTopicBalance()) {
            minTopicCount = eligible.stream()
                    .mapToInt(q -> topicCounts.getOrDefault(normalizeTopic(q.topic()), 0))
                    .min()
                    .orElse(0);
            int targetCount = minTopicCount;
            topicFiltered = eligible.stream()
                    .filter(q -> topicCounts.getOrDefault(normalizeTopic(q.topic()), 0) == targetCount)
                    .toList();
        }

        // 5. Score remaining candidates by predicted probability relative to target window
        double targetMid = (policy.targetProbMin() + policy.targetProbMax()) / 2.0;
        List<ScoredCandidate> scored = new ArrayList<>(topicFiltered.size());
        for (CandidateQuestion q : topicFiltered) {
            double p = context.probabilityFunction().predict(context.effectiveTheta(), q);
            if (!Double.isFinite(p) || p < 0.0 || p > 1.0) {
                throw new IllegalArgumentException("Predicted probability must be finite and within [0, 1], got: " + p);
            }
            String normTopic = normalizeTopic(q.topic());
            boolean inRange = p >= policy.targetProbMin() && p <= policy.targetProbMax();
            double dist = Math.abs(p - targetMid);
            scored.add(new ScoredCandidate(
                    q,
                    DifficultyTier.parse(q.difficulty()),
                    normTopic,
                    topicCounts.getOrDefault(normTopic, 0),
                    p,
                    inRange,
                    dist
            ));
        }

        // 6. Prefer in-target candidates, then deterministic tie-break
        Comparator<ScoredCandidate> comparator = Comparator
                .comparing((ScoredCandidate c) -> !c.inTargetRange())
                .thenComparingDouble(ScoredCandidate::distanceToMid)
                .thenComparingInt(ScoredCandidate::topicServedCount)
                .thenComparing(ScoredCandidate::normalizedTopic)
                .thenComparingLong(c -> c.question().questionId());

        scored.sort(comparator);
        ScoredCandidate best = scored.get(0);

        String reason = buildReason(best, prevTier, policy, targetMid, topicCounts.size());
        return new SelectionResult(SelectionStatus.SELECTED, best.question(), round4(best.predictedP()), reason);
    }

    private String buildReason(ScoredCandidate best,
                               DifficultyTier prevTier,
                               SelectionPolicy policy,
                               double targetMid,
                               int trackedTopics) {
        StringBuilder sb = new StringBuilder();
        sb.append("topic=").append(best.question().topic() == null || best.question().topic().isBlank()
                ? "General" : best.question().topic().trim());
        if (policy.enforceTopicBalance()) {
            sb.append(" (served=").append(best.topicServedCount());
            if (trackedTopics > 0) sb.append(", balanced");
            sb.append(")");
        }
        sb.append("; diff=").append(best.tier().label());
        if (prevTier != null) {
            sb.append(" (from ").append(prevTier.label()).append(", step<=").append(policy.maxDifficultyStep()).append(")");
        }
        sb.append("; P=").append(String.format(Locale.ROOT, "%.2f", best.predictedP()));
        if (best.inTargetRange()) {
            sb.append(" in target [")
              .append(String.format(Locale.ROOT, "%.2f", policy.targetProbMin()))
              .append(", ")
              .append(String.format(Locale.ROOT, "%.2f", policy.targetProbMax()))
              .append("]");
        } else {
            sb.append(" closest to target mid ")
              .append(String.format(Locale.ROOT, "%.2f", targetMid));
        }
        return sb.toString();
    }

    private static String normalizeTopic(String raw) {
        if (raw == null || raw.isBlank()) return "general";
        return raw.trim().toLowerCase(Locale.ROOT);
    }

    private static Map<String, Integer> normalizeTopicCountMap(Map<String, Integer> raw) {
        if (raw == null || raw.isEmpty()) return Map.of();
        Map<String, Integer> out = new HashMap<>();
        raw.forEach((k, v) -> {
            if (k != null && v != null && v > 0) {
                out.merge(normalizeTopic(k), v, Integer::sum);
            }
        });
        return out;
    }

    private static double round4(double v) {
        return Math.round(v * 10000.0) / 10000.0;
    }
}
