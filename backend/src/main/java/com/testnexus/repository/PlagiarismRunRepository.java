package com.testnexus.repository;

import com.testnexus.entity.Exam;
import com.testnexus.entity.PlagiarismRun;
import com.testnexus.entity.PlagiarismRun.RunStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface PlagiarismRunRepository extends JpaRepository<PlagiarismRun, Long> {
    List<PlagiarismRun> findByExamIdOrderByCreatedAtDesc(Long examId);
    List<PlagiarismRun> findByExamIdAndQuestionIdOrderByCreatedAtDesc(Long examId, Long questionId);
    List<PlagiarismRun> findByExamIdAndStatusOrderByCreatedAtDesc(Long examId, RunStatus status);
    Optional<PlagiarismRun> findFirstByExamIdOrderByCreatedAtDesc(Long examId);
    boolean existsByExamIdAndStatusIn(Long examId, Collection<RunStatus> statuses);
    List<PlagiarismRun> findByStatusIn(Collection<RunStatus> statuses);

    /**
     * Acquires a row-level pessimistic write lock on the target exam so that
     * concurrent trigger checks (exists active run -> insert PENDING) execute
     * atomically without a TOCTOU race condition.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT e FROM Exam e WHERE e.id = :examId")
    Optional<Exam> lockExamForRun(@Param("examId") Long examId);
}
