package com.testnexus.repository;

import com.testnexus.entity.AttemptCodeSubmission;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface AttemptCodeSubmissionRepository extends JpaRepository<AttemptCodeSubmission, Long> {
    List<AttemptCodeSubmission> findByAttemptId(Long attemptId);
    List<AttemptCodeSubmission> findByAttemptIdAndQuestionId(Long attemptId, Long questionId);
    Optional<AttemptCodeSubmission> findFirstByAttemptIdAndQuestionIdOrderBySubmittedAtDescIdDesc(Long attemptId, Long questionId);
    List<AttemptCodeSubmission> findByAttemptExamIdOrderByQuestionIdAscSubmittedAtAsc(Long examId);
    List<AttemptCodeSubmission> findByAttemptExamIdAndQuestionIdOrderBySubmittedAtAsc(Long examId, Long questionId);
    List<AttemptCodeSubmission> findByAttemptStudentIdAndAttemptExamId(Long studentId, Long examId);
    List<AttemptCodeSubmission> findByAttemptStudentId(Long studentId);
    List<AttemptCodeSubmission> findByAttemptExamId(Long examId);
}