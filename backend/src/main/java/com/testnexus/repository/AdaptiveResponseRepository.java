package com.testnexus.repository;

import com.testnexus.entity.AdaptiveResponse;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import java.util.List;
import java.util.Optional;

public interface AdaptiveResponseRepository extends JpaRepository<AdaptiveResponse, Long> {
    List<AdaptiveResponse> findBySessionIdOrderBySequenceNumberAsc(Long sessionId);
    Optional<AdaptiveResponse> findBySessionIdAndQuestionId(Long sessionId, Long questionId);
    Optional<AdaptiveResponse> findBySessionIdAndSequenceNumber(Long sessionId, int sequenceNumber);
    boolean existsBySessionIdAndQuestionId(Long sessionId, Long questionId);
    long countBySessionId(Long sessionId);
    long countBySessionIdAndAnsweredAtIsNotNull(Long sessionId);

    @Query("SELECT COUNT(r) FROM AdaptiveResponse r WHERE r.answeredAt IS NOT NULL AND r.correct IS NOT NULL")
    long countLabeledResponses();

    @Query("SELECT COUNT(DISTINCT r.session.student.id) FROM AdaptiveResponse r WHERE r.answeredAt IS NOT NULL AND r.correct IS NOT NULL")
    long countDistinctLabeledStudents();

    @Query("SELECT COUNT(DISTINCT r.question.id) FROM AdaptiveResponse r WHERE r.answeredAt IS NOT NULL AND r.correct IS NOT NULL")
    long countDistinctLabeledQuestions();

    @Query("SELECT r FROM AdaptiveResponse r WHERE r.answeredAt IS NOT NULL AND r.correct IS NOT NULL ORDER BY r.answeredAt ASC, r.id ASC")
    List<AdaptiveResponse> findAllLabeledOrdered();
}
