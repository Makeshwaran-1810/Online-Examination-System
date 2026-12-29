package com.testnexus.repository;

import com.testnexus.entity.PlagiarismComparison;
import com.testnexus.entity.PlagiarismComparison.ReviewStatus;
import com.testnexus.entity.PlagiarismComparison.Severity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;

public interface PlagiarismComparisonRepository extends JpaRepository<PlagiarismComparison, Long> {
    List<PlagiarismComparison> findByRunIdOrderByAvgSimilarityDesc(Long runId);
    List<PlagiarismComparison> findByRunIdAndQuestionIdOrderByAvgSimilarityDesc(Long runId, Long questionId);
    List<PlagiarismComparison> findByRunIdAndSeverityOrderByAvgSimilarityDesc(Long runId, Severity severity);
    List<PlagiarismComparison> findByRunIdAndLanguageOrderByAvgSimilarityDesc(Long runId, String language);
    List<PlagiarismComparison> findByRunIdAndReviewStatusOrderByAvgSimilarityDesc(Long runId, ReviewStatus reviewStatus);
    long countByRunIdAndSeverity(Long runId, Severity severity);
    void deleteByRunId(Long runId);

    @Query("""
        SELECT c FROM PlagiarismComparison c
        WHERE c.run.id = :runId
          AND (:questionId IS NULL OR c.question.id = :questionId)
          AND (:language IS NULL OR LOWER(c.language) = LOWER(:language))
          AND (:minSimilarity IS NULL OR c.avgSimilarity >= :minSimilarity)
          AND (:severity IS NULL OR c.severity = :severity)
          AND (:reviewStatus IS NULL OR c.reviewStatus = :reviewStatus)
        ORDER BY c.avgSimilarity DESC, c.maxSimilarity DESC, c.id ASC
        """)
    List<PlagiarismComparison> findFiltered(
        @Param("runId") Long runId,
        @Param("questionId") Long questionId,
        @Param("language") String language,
        @Param("minSimilarity") Double minSimilarity,
        @Param("severity") Severity severity,
        @Param("reviewStatus") ReviewStatus reviewStatus
    );
}
