package com.testnexus.service;

import com.testnexus.dto.PerformanceReportDto.CodingPerformanceSummary;
import com.testnexus.dto.PerformanceReportDto.DifficultyPerformance;
import com.testnexus.dto.PerformanceReportDto.LanguagePerformance;
import com.testnexus.dto.PerformanceReportDto.PerformanceRecommendation;
import com.testnexus.dto.PerformanceReportDto.PerformanceSummary;
import com.testnexus.dto.SkillGapDto;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

/**
 * Deterministic, rule-based recommendation engine grounded strictly in real
 * examination and coding-evaluation metrics.
 *
 * <p>Every emitted recommendation sets {@code source = "RULE_BASED"} and
 * cites the exact quantitative evidence that triggered it. No ML or AI
 * predictions are performed or implied. When evidence is insufficient, no
 * recommendation is invented.
 */
@Service
public class RecommendationEngine {

    public static final String SOURCE_RULE_BASED = "RULE_BASED";

    public static final String PRIORITY_HIGH = "HIGH";
    public static final String PRIORITY_MEDIUM = "MEDIUM";
    public static final String PRIORITY_LOW = "LOW";

    public static final double HIGH_RISK_ACCURACY = 50.0;
    public static final double DEVELOPING_ACCURACY = 75.0;
    public static final double LANGUAGE_WATCH_THRESHOLD = 60.0;
    public static final int LANGUAGE_MIN_GRADED_SUBMISSIONS = 2;
    public static final double EASY_CODING_HIGH_THRESHOLD = 60.0;
    public static final double MEDIUM_CODING_THRESHOLD = 50.0;
    public static final double HARD_CODING_THRESHOLD = 40.0;

    private static final Map<String, Integer> PRIORITY_ORDER = Map.of(
        PRIORITY_HIGH, 0,
        PRIORITY_MEDIUM, 1,
        PRIORITY_LOW, 2
    );

    public List<PerformanceRecommendation> generateForStudent(PerformanceSummary summary,
                                                              SkillGapDto.StudentSkillReport skillReport,
                                                              CodingPerformanceSummary coding) {
        if (summary == null || summary.getExamsAnalyzed() == 0) {
            return List.of();
        }

        List<PerformanceRecommendation> recs = new ArrayList<>();

        // 1. Topic-level rules (reusing SkillGapService calculations)
        if (skillReport != null && skillReport.topics != null && !skillReport.topics.isEmpty()) {
            boolean hasGap = false;
            for (SkillGapDto.TopicSkill topic : skillReport.topics) {
                if (topic.questionsAttempted <= 0 || topic.maxMarks <= 0) continue;
                String evidence = formatDouble(topic.accuracyPct) + "% accuracy ("
                    + formatDouble(topic.earnedMarks) + "/" + formatDouble(topic.maxMarks) + " marks across "
                    + topic.examsCovered + " exam" + (topic.examsCovered == 1 ? "" : "s") + ")";
                if (topic.accuracyPct < HIGH_RISK_ACCURACY) {
                    hasGap = true;
                    recs.add(rule(
                        PRIORITY_HIGH,
                        "TOPIC",
                        topic.topic,
                        "Strengthen fundamentals in " + topic.topic,
                        evidence,
                        "Review core concepts for " + topic.topic + " and practice Easy-to-Medium problems before attempting timed assessments."
                    ));
                } else if (topic.accuracyPct < DEVELOPING_ACCURACY) {
                    hasGap = true;
                    recs.add(rule(
                        PRIORITY_MEDIUM,
                        "TOPIC",
                        topic.topic,
                        "Build consistency in " + topic.topic,
                        evidence,
                        "Target Medium-difficulty questions in " + topic.topic + " and revisit missed items to push accuracy above 75%."
                    ));
                } else if ("DECLINING".equals(topic.trend)) {
                    hasGap = true;
                    recs.add(rule(
                        PRIORITY_MEDIUM,
                        "TOPIC",
                        topic.topic,
                        "Reverse declining trend in " + topic.topic,
                        evidence + ", trend: DECLINING",
                        "Do a focused revision session on recent " + topic.topic + " errors to maintain strong mastery."
                    ));
                }
            }
            if (!hasGap) {
                SkillGapDto.TopicSkill top = skillReport.topics.stream()
                    .filter(t -> t.maxMarks > 0)
                    .max(Comparator.comparingDouble(t -> t.accuracyPct))
                    .orElse(null);
                if (top != null) {
                    recs.add(rule(
                        PRIORITY_LOW,
                        "TOPIC",
                        top.topic,
                        "Advance to harder challenges",
                        "All evaluated topics are at or above 75% (strongest: " + top.topic + " at " + formatDouble(top.accuracyPct) + "%).",
                        "Attempt Hard or multi-concept problems to deepen problem-solving fluency."
                    ));
                }
            }
        }

        // 2. Coding acceptance & test-case pass-rate rules
        addCodingRecommendations(recs, coding, false);

        // 3. Language-specific rules (require >= 2 graded submissions to reduce noise)
        if (coding != null && coding.getByLanguage() != null) {
            for (LanguagePerformance lp : coding.getByLanguage()) {
                int graded = lp.getAcceptedCount() + lp.getPartialCount() + lp.getFailedCount();
                if (graded < LANGUAGE_MIN_GRADED_SUBMISSIONS || lp.getAcceptanceRatePct() == null) continue;
                if (lp.getAcceptanceRatePct() < LANGUAGE_WATCH_THRESHOLD) {
                    recs.add(rule(
                        PRIORITY_MEDIUM,
                        "LANGUAGE",
                        lp.getLanguage(),
                        "Improve " + lp.getLanguage().toUpperCase() + " coding reliability",
                        formatDouble(lp.getAcceptanceRatePct()) + "% full acceptance (" + lp.getAcceptedCount() + "/" + graded + " graded submissions)",
                        "Practice input/output handling, standard library usage, and syntax accuracy in " + lp.getLanguage().toUpperCase() + "."
                    ));
                }
            }
        }

        // 4. Difficulty-based coding rules
        if (coding != null && coding.getByDifficulty() != null) {
            for (DifficultyPerformance dp : coding.getByDifficulty()) {
                int graded = dp.getAcceptedCount() + dp.getPartialCount() + dp.getFailedCount();
                if (graded == 0 || dp.getAcceptanceRatePct() == null) continue;
                double rate = dp.getAcceptanceRatePct();
                String ev = formatDouble(rate) + "% acceptance on " + dp.getDifficulty() + " coding (" + dp.getAcceptedCount() + "/" + graded + ")";
                if ("Easy".equalsIgnoreCase(dp.getDifficulty()) && rate < EASY_CODING_HIGH_THRESHOLD) {
                    recs.add(rule(
                        PRIORITY_HIGH,
                        "DIFFICULTY",
                        "Easy Coding",
                        "Stabilize Easy coding accuracy",
                        ev,
                        "Focus on foundational Easy problems until you consistently pass all sample and hidden test cases."
                    ));
                } else if ("Medium".equalsIgnoreCase(dp.getDifficulty()) && rate < MEDIUM_CODING_THRESHOLD) {
                    recs.add(rule(
                        PRIORITY_MEDIUM,
                        "DIFFICULTY",
                        "Medium Coding",
                        "Bridge Medium coding problem solving",
                        ev,
                        "Break Medium problems into smaller steps, trace dry runs by hand, and review common patterns (loops, maps, sorting)."
                    ));
                } else if ("Hard".equalsIgnoreCase(dp.getDifficulty()) && rate < HARD_CODING_THRESHOLD) {
                    recs.add(rule(
                        PRIORITY_LOW,
                        "DIFFICULTY",
                        "Hard Coding",
                        "Gradually build Hard problem readiness",
                        ev,
                        "Practice optimal time/space complexity approaches after solidifying Medium-level patterns."
                    ));
                }
            }
        }

        // 5. Overall performance trend rule (only when >= 2 eligible exams exist)
        if ("DECLINING".equals(summary.getTrendDirection()) && summary.getTrendDeltaPct() != null) {
            recs.add(rule(
                PRIORITY_HIGH,
                "TREND",
                "Overall Progress",
                "Address declining exam performance trend",
                "Recent exam average shifted by " + formatSigned(summary.getTrendDeltaPct()) + " percentage points across " + summary.getExamsAnalyzed() + " exams.",
                "Review recent exam mistakes, prioritize high-weight weak topics, and practice under timed conditions."
            ));
        } else if ("IMPROVING".equals(summary.getTrendDirection()) && summary.getTrendDeltaPct() != null) {
            recs.add(rule(
                PRIORITY_LOW,
                "TREND",
                "Overall Progress",
                "Maintain upward momentum",
                "Recent exam average improved by " + formatSigned(summary.getTrendDeltaPct()) + " percentage points across " + summary.getExamsAnalyzed() + " exams.",
                "Keep your current study cadence and gradually increase problem difficulty."
            ));
        }

        return sortRecommendations(recs);
    }

    public List<PerformanceRecommendation> generateForExam(int studentsAnalyzed,
                                                           SkillGapDto.ExamSkillReport skillReport,
                                                           CodingPerformanceSummary coding) {
        if (studentsAnalyzed == 0) {
            return List.of();
        }
        List<PerformanceRecommendation> recs = new ArrayList<>();

        if (skillReport != null && skillReport.topics != null) {
            for (SkillGapDto.TopicSkill topic : skillReport.topics) {
                if (topic.questionsAttempted <= 0 || topic.maxMarks <= 0) continue;
                String evidence = "Class accuracy " + formatDouble(topic.accuracyPct) + "% ("
                    + formatDouble(topic.earnedMarks) + "/" + formatDouble(topic.maxMarks) + " marks across "
                    + studentsAnalyzed + " student" + (studentsAnalyzed == 1 ? "" : "s") + ")";
                if (topic.accuracyPct < HIGH_RISK_ACCURACY) {
                    recs.add(rule(
                        PRIORITY_HIGH,
                        "TOPIC",
                        topic.topic,
                        "Re-teach core concepts in " + topic.topic,
                        evidence,
                        "Schedule a focused walkthrough and guided lab exercise covering " + topic.topic + " fundamentals."
                    ));
                } else if (topic.accuracyPct < DEVELOPING_ACCURACY) {
                    recs.add(rule(
                        PRIORITY_MEDIUM,
                        "TOPIC",
                        topic.topic,
                        "Reinforce " + topic.topic + " with practice",
                        evidence,
                        "Assign targeted Medium practice problems on " + topic.topic + " and review common misconceptions in class."
                    ));
                }
            }
        }

        addCodingRecommendations(recs, coding, true);
        return sortRecommendations(recs);
    }

    private void addCodingRecommendations(List<PerformanceRecommendation> recs,
                                          CodingPerformanceSummary coding,
                                          boolean isClassScope) {
        if (coding == null) return;
        int graded = coding.getAcceptedCount() + coding.getPartialCount() + coding.getFailedCount();
        String subject = isClassScope ? "Class coding submissions" : "Your coding submissions";

        if (graded > 0 && coding.getAcceptanceRatePct() != null) {
            double rate = coding.getAcceptanceRatePct();
            String evidence = subject + ": " + formatDouble(rate) + "% accepted (" + coding.getAcceptedCount()
                + "/" + graded + " graded, " + coding.getPartialCount() + " partial, " + coding.getFailedCount() + " failed)";
            if (rate < HIGH_RISK_ACCURACY) {
                recs.add(rule(
                    PRIORITY_HIGH,
                    "CODING",
                    "Coding Acceptance",
                    isClassScope ? "Low class coding acceptance rate" : "Improve coding problem completion rate",
                    evidence,
                    isClassScope
                        ? "Review problem decomposition, sample test walkthroughs, and debugging strategies during the next coding session."
                        : "Test edge cases manually before submitting and break each problem into input parsing, core logic, and output formatting."
                ));
            } else if (rate < DEVELOPING_ACCURACY) {
                recs.add(rule(
                    PRIORITY_MEDIUM,
                    "CODING",
                    "Coding Acceptance",
                    isClassScope ? "Moderate class coding acceptance rate" : "Convert partial solutions into accepted solutions",
                    evidence,
                    isClassScope
                        ? "Highlight boundary-condition checks and common partial-credit mistakes in class."
                        : "Review partial-credit submissions and practice validating boundary cases (empty input, duplicates, limits)."
                ));
            }
        }

        if (coding.getTotalTestsCount() > 0 && coding.getTestCasePassRatePct() != null) {
            double passRate = coding.getTestCasePassRatePct();
            String evidence = coding.getTotalTestsPassed() + "/" + coding.getTotalTestsCount()
                + " aggregate test cases passed (" + formatDouble(passRate) + "%)";
            if (passRate < HIGH_RISK_ACCURACY) {
                recs.add(rule(
                    PRIORITY_HIGH,
                    "CODING",
                    "Test Case Accuracy",
                    isClassScope ? "Strengthen test-driven debugging habits" : "Focus on passing more test cases",
                    evidence,
                    isClassScope
                        ? "Encourage students to dry-run logic against multiple custom inputs before final submission."
                        : "Practice writing custom test cases covering edge values and verifying expected output formatting."
                ));
            } else if (passRate < DEVELOPING_ACCURACY) {
                recs.add(rule(
                    PRIORITY_MEDIUM,
                    "CODING",
                    "Test Case Accuracy",
                    isClassScope ? "Address edge-case test failures" : "Tighten edge-case handling",
                    evidence,
                    "Double-check boundary conditions and data-type limits to raise test-case pass rate above 75%."
                ));
            }
        }
    }

    private PerformanceRecommendation rule(String priority,
                                           String category,
                                           String target,
                                           String title,
                                           String evidence,
                                           String action) {
        return new PerformanceRecommendation(priority, category, target, title, evidence, action, SOURCE_RULE_BASED);
    }

    private List<PerformanceRecommendation> sortRecommendations(List<PerformanceRecommendation> recs) {
        recs.sort(Comparator
            .comparingInt((PerformanceRecommendation r) -> PRIORITY_ORDER.getOrDefault(r.getPriority(), 99))
            .thenComparing(PerformanceRecommendation::getCategory)
            .thenComparing(PerformanceRecommendation::getTarget));
        return List.copyOf(recs);
    }

    private String formatDouble(double value) {
        if (value == Math.rint(value)) return String.valueOf((long) value);
        return String.format("%.1f", value);
    }

    private String formatSigned(double value) {
        String formatted = formatDouble(value);
        return value > 0 ? "+" + formatted : formatted;
    }
}
