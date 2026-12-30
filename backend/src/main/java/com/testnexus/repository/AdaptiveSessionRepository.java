package com.testnexus.repository;

import com.testnexus.entity.AdaptiveSession;
import com.testnexus.entity.AdaptiveSession.SessionStatus;
import com.testnexus.entity.Exam;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;
import java.util.Optional;

public interface AdaptiveSessionRepository extends JpaRepository<AdaptiveSession, Long> {
    Optional<AdaptiveSession> findByAttemptId(Long attemptId);
    Optional<AdaptiveSession> findByExamIdAndStudentId(Long examId, Long studentId);
    List<AdaptiveSession> findByExamIdOrderByStartedAtDesc(Long examId);
    List<AdaptiveSession> findByExamIdAndStatus(Long examId, SessionStatus status);
    List<AdaptiveSession> findByStudentIdOrderByStartedAtDesc(Long studentId);
    boolean existsByExamIdAndStudentId(Long examId, Long studentId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM AdaptiveSession s WHERE s.id = :sessionId")
    Optional<AdaptiveSession> findByIdForUpdate(@Param("sessionId") Long sessionId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT e FROM Exam e WHERE e.id = :examId")
    Optional<Exam> lockExamForAdaptiveStart(@Param("examId") Long examId);
}
