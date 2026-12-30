package com.testnexus.controller;

import com.testnexus.dto.AdaptiveDto.*;
import com.testnexus.entity.User;
import com.testnexus.service.AdaptiveExamService;
import com.testnexus.service.AdaptiveExamService.StartResult;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * REST endpoints for the Hybrid Adaptive Assessment Engine.
 *
 * <p>All authorization is enforced both via {@link SecurityConfig} /
 * {@code @PreAuthorize} and service-level ownership checks.
 */
@RestController
@RequestMapping("/api/adaptive")
public class AdaptiveExamController {

    private final AdaptiveExamService adaptiveExamService;

    public AdaptiveExamController(AdaptiveExamService adaptiveExamService) {
        this.adaptiveExamService = adaptiveExamService;
    }

    /** Starts a new adaptive MCQ session or safely resumes an active one. */
    @PostMapping("/exam/{examId}/start")
    @PreAuthorize("hasAuthority('ROLE_STUDENT')")
    public ResponseEntity<StudentAdaptiveStateResponse> start(@PathVariable Long examId,
                                                                @AuthenticationPrincipal User student) {
        StartResult res = adaptiveExamService.startSession(examId, student);
        HttpStatus status = res.created() ? HttpStatus.CREATED : HttpStatus.OK;
        return ResponseEntity.status(status).body(res.state());
    }

    /** Returns the student's own adaptive session status and currently assigned question. */
    @GetMapping("/session/{sessionId}")
    @PreAuthorize("hasAuthority('ROLE_STUDENT')")
    public ResponseEntity<StudentAdaptiveStateResponse> getSession(@PathVariable Long sessionId,
                                                                     @AuthenticationPrincipal User student) {
        return ResponseEntity.ok(adaptiveExamService.getStudentSession(sessionId, student));
    }

    /** Convenience refresh-recovery alias returning the student's current question and progress. */
    @GetMapping("/session/{sessionId}/current")
    @PreAuthorize("hasAuthority('ROLE_STUDENT')")
    public ResponseEntity<StudentAdaptiveStateResponse> getCurrentQuestion(@PathVariable Long sessionId,
                                                                             @AuthenticationPrincipal User student) {
        return ResponseEntity.ok(adaptiveExamService.getStudentSession(sessionId, student));
    }

    /** Submits an answer for the currently assigned question; idempotent on exact retries. */
    @PostMapping("/session/{sessionId}/answer")
    @PreAuthorize("hasAuthority('ROLE_STUDENT')")
    public ResponseEntity<StudentAdaptiveStateResponse> submitAnswer(@PathVariable Long sessionId,
                                                                       @Valid @RequestBody AnswerRequest req,
                                                                       @AuthenticationPrincipal User student) {
        return ResponseEntity.ok(adaptiveExamService.submitAnswer(sessionId, req, student));
    }

    /** Finishes an active session early and finalizes its official ExamResult. */
    @PostMapping("/session/{sessionId}/finish")
    @PreAuthorize("hasAuthority('ROLE_STUDENT')")
    public ResponseEntity<StudentAdaptiveStateResponse> finish(@PathVariable Long sessionId,
                                                                 @AuthenticationPrincipal User student) {
        return ResponseEntity.ok(adaptiveExamService.finishSession(sessionId, student));
    }

    /** Staff-only listing of adaptive sessions for an authorized exam. */
    @GetMapping("/exam/{examId}/sessions")
    @PreAuthorize("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')")
    public ResponseEntity<List<StaffSessionSummary>> listExamSessions(@PathVariable Long examId,
                                                                       @AuthenticationPrincipal User actor) {
        return ResponseEntity.ok(adaptiveExamService.getSessionsForExam(examId, actor));
    }

    /** Staff-only detailed adaptive decision trace for an authorized session. */
    @GetMapping("/session/{sessionId}/trace")
    @PreAuthorize("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')")
    public ResponseEntity<StaffSessionDetailResponse> getSessionTrace(@PathVariable Long sessionId,
                                                                       @AuthenticationPrincipal User actor) {
        return ResponseEntity.ok(adaptiveExamService.getSessionTrace(sessionId, actor));
    }

    /** Staff-only readiness diagnostic for supervised Logistic Regression activation. */
    @GetMapping("/model/status")
    @PreAuthorize("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')")
    public ResponseEntity<ModelReadinessResponse> getModelStatus() {
        return ResponseEntity.ok(adaptiveExamService.getModelStatus());
    }

    /** Head-Admin-only training trigger; persists a snapshot only if validation beats IRT baseline. */
    @PostMapping("/model/train")
    @PreAuthorize("hasAuthority('ROLE_SUPERADMIN')")
    public ResponseEntity<ModelTrainingResponse> trainModel(@AuthenticationPrincipal User actor) {
        return ResponseEntity.ok(adaptiveExamService.trainModelIfReady(actor));
    }
}
