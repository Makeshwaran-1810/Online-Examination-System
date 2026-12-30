package com.testnexus.service;

import com.testnexus.entity.AdaptiveSession.ModelType;
import com.testnexus.repository.AdaptiveModelSnapshotRepository;
import com.testnexus.repository.AdaptiveResponseRepository;
import com.testnexus.service.LogisticRegressionModelService.ModelWeights;
import com.testnexus.service.LogisticRegressionModelService.ReadinessReport;
import com.testnexus.service.LogisticRegressionModelService.ReadinessStatus;
import com.testnexus.service.LogisticRegressionModelService.StudentSplit;
import com.testnexus.service.LogisticRegressionModelService.TrainingResult;
import com.testnexus.service.LogisticRegressionModelService.TrainingSample;
import com.testnexus.service.LogisticRegressionModelService.ValidationMetrics;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Random;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

/**
 * Isolated unit tests for LogisticRegressionModelService.
 * Uses strictly in-memory synthetic samples to test math, gating, splitting,
 * metrics, and IRT fallback — zero data is ever persisted.
 */
class LogisticRegressionModelServiceTest {

    private AdaptiveResponseRepository responseRepository;
    private AdaptiveModelSnapshotRepository snapshotRepository;
    private IrtOnlineEstimator irtEstimator;
    private LogisticRegressionModelService service;

    @BeforeEach
    void setUp() {
        responseRepository = Mockito.mock(AdaptiveResponseRepository.class);
        snapshotRepository = Mockito.mock(AdaptiveModelSnapshotRepository.class);
        irtEstimator = new IrtOnlineEstimator();
        service = new LogisticRegressionModelService(responseRepository, snapshotRepository, irtEstimator);
    }

    @Test
    void databaseReadinessReportsNotReadyWhenEmpty() {
        when(responseRepository.countLabeledResponses()).thenReturn(10L);
        when(responseRepository.countDistinctLabeledStudents()).thenReturn(1L);
        when(responseRepository.countDistinctLabeledQuestions()).thenReturn(10L);
        when(snapshotRepository.findFirstByModelTypeAndActiveTrueOrderByVersionDesc(ModelType.LOGISTIC_REGRESSION))
                .thenReturn(Optional.empty());

        ReadinessReport report = service.checkDatabaseReadiness();
        assertEquals(ReadinessStatus.NOT_READY, report.status());
        assertEquals(10L, report.totalResponses());
        assertEquals(1L, report.distinctStudents());
        assertEquals(10L, report.distinctQuestions());
        assertEquals(ModelType.IRT_ONLINE, report.activeModelType());
        assertEquals(3, report.reasons().size());
    }

    @Test
    void readinessRejectsInsufficientVolumeStudentsQuestionsAndLabelDiversity() {
        // Too few rows/students/questions
        List<TrainingSample> tiny = buildBalancedSamples(50, 5, 5);
        ReadinessReport tinyReport = service.evaluateReadiness(tiny, false);
        assertEquals(ReadinessStatus.NOT_READY, tinyReport.status());
        assertTrue(tinyReport.reasons().stream().anyMatch(r -> r.contains("200")));
        assertTrue(tinyReport.reasons().stream().anyMatch(r -> r.contains("20 distinct students")));
        assertTrue(tinyReport.reasons().stream().anyMatch(r -> r.contains("20 distinct questions")));

        // Enough counts but all positive labels -> rejected for diversity
        List<TrainingSample> allPos = new ArrayList<>();
        for (int i = 0; i < 240; i++) {
            allPos.add(new TrainingSample(i % 24, i % 24, 0.0, 0.0, "Medium", 15, 1));
        }
        ReadinessReport allPosReport = service.evaluateReadiness(allPos, false);
        assertEquals(ReadinessStatus.NOT_READY, allPosReport.status());
        assertTrue(allPosReport.reasons().stream().anyMatch(r -> r.toLowerCase().contains("diversity")));

        // trainAndEvaluate refuses NOT_READY data without activating anything
        TrainingResult res = service.trainAndEvaluate(allPos, 1.0);
        assertFalse(res.trained());
        assertFalse(res.activated());
        assertEquals(ReadinessStatus.NOT_READY, res.readinessStatus());
        assertNull(res.weights());
    }

    @Test
    void studentAwareSplitPreventsStudentOverlap() {
        List<TrainingSample> samples = buildBalancedSamples(300, 30, 25);
        StudentSplit split = service.splitByStudent(samples, 0.25);

        Set<Long> trainStudents = split.train().stream().map(TrainingSample::studentId).collect(Collectors.toSet());
        Set<Long> valStudents = split.val().stream().map(TrainingSample::studentId).collect(Collectors.toSet());

        assertFalse(trainStudents.isEmpty());
        assertFalse(valStudents.isEmpty());
        Set<Long> overlap = new HashSet<>(trainStudents);
        overlap.retainAll(valStudents);
        assertTrue(overlap.isEmpty(), "Student leaked across train and validation splits");
        assertEquals(samples.size(), split.train().size() + split.val().size());
    }

    @Test
    void computesAccurateMetricsAndHandlesSingleClassAuc() {
        int[] y = {0, 0, 1, 1};
        double[] p = {0.1, 0.4, 0.35, 0.8};

        double expectedBrier = (0.01 + 0.16 + 0.4225 + 0.04) / 4.0;
        assertEquals(expectedBrier, service.computeBrierScore(y, p), 1e-9);

        double logLoss = service.computeLogLoss(y, p);
        assertTrue(logLoss > 0.0 && Double.isFinite(logLoss));

        // 3 of 4 (pos, neg) pairs correctly ranked -> AUC = 0.75
        assertEquals(0.75, service.computeAuc(y, p), 1e-9);

        // Single-class AUC must return null (undefined), never fake 0.5
        assertNull(service.computeAuc(new int[]{1, 1, 1}, new double[]{0.2, 0.5, 0.9}));
        assertNull(service.computeAuc(new int[]{0, 0}, new double[]{0.1, 0.3}));

        // Ties receive average rank -> AUC = 0.5
        assertEquals(0.5, service.computeAuc(new int[]{0, 1}, new double[]{0.5, 0.5}), 1e-9);
    }

    @Test
    void handlesMissingPrevResponseTimeWithoutInventingMean() {
        double[] missing = service.extractFeatures(0.2, 0.0, "Medium", null);
        assertEquals(0.0, missing[5], 1e-9); // hasPrevResponseTime
        assertEquals(0.0, missing[6], 1e-9); // prevResponseTimeLog

        double[] present = service.extractFeatures(0.2, 0.0, "Hard", 20);
        assertEquals(1.0, present[4], 1e-9); // isHard
        assertEquals(1.0, present[5], 1e-9); // hasPrevResponseTime
        assertEquals(Math.log1p(20), present[6], 1e-9);
    }

    @Test
    void rejectsModelThatDoesNotBeatIrtBaseline() {
        ValidationMetrics worseLogLoss = new ValidationMetrics(0.65, 0.20, 0.75, 0.60, 0.20, 0.75, 200, 80, 20, 8);
        assertFalse(service.isQualifiedForActivation(worseLogLoss));

        ValidationMetrics worseBrier = new ValidationMetrics(0.58, 0.22, 0.75, 0.60, 0.20, 0.75, 200, 80, 20, 8);
        assertFalse(service.isQualifiedForActivation(worseBrier));

        ValidationMetrics worseAuc = new ValidationMetrics(0.58, 0.19, 0.70, 0.60, 0.20, 0.75, 200, 80, 20, 8);
        assertFalse(service.isQualifiedForActivation(worseAuc));

        ValidationMetrics nanMetric = new ValidationMetrics(Double.NaN, 0.19, 0.80, 0.60, 0.20, 0.75, 200, 80, 20, 8);
        assertFalse(service.isQualifiedForActivation(nanMetric));

        ValidationMetrics qualified = new ValidationMetrics(0.55, 0.18, 0.80, 0.60, 0.20, 0.75, 200, 80, 20, 8);
        assertTrue(service.isQualifiedForActivation(qualified));
    }

    @Test
    void activatesOnlyWhenSignalBeatsIrtBaselineAndFallsBackOtherwise() {
        // Synthetic dataset where strong prior signal (fast prev response time + difficulty bias)
        // gives LR genuine predictive gain over raw 1PL IRT.
        Random rng = new Random(42L);
        List<TrainingSample> samples = new ArrayList<>();
        for (int i = 0; i < 600; i++) {
            long studentId = (i % 30) + 1;
            long questionId = (i % 25) + 1;
            double theta = (rng.nextDouble() - 0.5) * 3.0;
            String diff = (i % 3 == 0) ? "Easy" : (i % 3 == 1 ? "Medium" : "Hard");
            double b = irtEstimator.difficultyToB(diff);
            int prevTime = 5 + rng.nextInt(90);
            double trueLogit = 0.8 + 1.2 * (theta - b) - 0.9 * (Math.log1p(prevTime) - 3.0);
            double prob = 1.0 / (1.0 + Math.exp(-trueLogit));
            int outcome = rng.nextDouble() < prob ? 1 : 0;
            samples.add(new TrainingSample(studentId, questionId, theta, b, diff, prevTime, outcome));
        }

        TrainingResult res = service.trainAndEvaluate(samples, LogisticRegressionModelService.DEFAULT_L2_LAMBDA);
        assertTrue(res.trained());
        assertNotNull(res.metrics());
        assertTrue(res.activated(), "Expected LR to outperform IRT baseline on strong synthetic signal: " + res.message());
        assertNotNull(res.weights());

        // Fallback when weights are null / mismatched schema / wrong length / NaN
        double irtFallback = irtEstimator.predictProbability(0.5, 0.0);
        assertEquals(irtFallback, service.predictProbability(null, 0.5, 0.0, "Medium", 20), 1e-9);

        ModelWeights badSchema = new ModelWeights("v0.1", LogisticRegressionModelService.FEATURE_NAMES, new double[7], 1.0);
        assertEquals(irtFallback, service.predictProbability(badSchema, 0.5, 0.0, "Medium", 20), 1e-9);

        ModelWeights nanWeights = new ModelWeights(
                LogisticRegressionModelService.FEATURE_SCHEMA_VERSION,
                LogisticRegressionModelService.FEATURE_NAMES,
                new double[]{Double.NaN, 0, 0, 0, 0, 0, 0},
                1.0
        );
        assertEquals(irtFallback, service.predictProbability(nanWeights, 0.5, 0.0, "Medium", 20), 1e-9);
    }

    private List<TrainingSample> buildBalancedSamples(int total, int distinctStudents, int distinctQuestions) {
        List<TrainingSample> list = new ArrayList<>(total);
        for (int i = 0; i < total; i++) {
            long studentId = (i % distinctStudents) + 1;
            long questionId = (i % distinctQuestions) + 1;
            double theta = ((i % 5) - 2) * 0.5;
            String diff = (i % 3 == 0) ? "Easy" : (i % 3 == 1 ? "Medium" : "Hard");
            double b = irtEstimator.difficultyToB(diff);
            int outcome = i % 2;
            Integer prevTime = (i % 4 == 0) ? null : (10 + (i % 40));
            list.add(new TrainingSample(studentId, questionId, theta, b, diff, prevTime, outcome));
        }
        return list;
    }
}
