package com.testnexus.controller;

import com.testnexus.entity.ExamAttempt;
import com.testnexus.entity.User;
import com.testnexus.service.ExamAttemptService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@RestController
@RequestMapping("/api/attempts")
public class ExamAttemptController {
    private final ExamAttemptService examAttemptService;

    public ExamAttemptController(ExamAttemptService examAttemptService) {
        this.examAttemptService = examAttemptService;
    }

    @PostMapping("/{examId}/start")
    @PreAuthorize("hasAuthority('ROLE_STUDENT')")
    public ResponseEntity<ExamAttempt> start(@PathVariable Long examId, @AuthenticationPrincipal User student) {
        return ResponseEntity.status(201).body(examAttemptService.startAttempt(examId, student));
    }

    @PostMapping("/{attemptId}/auto-save")
    @PreAuthorize("hasAuthority('ROLE_STUDENT')")
    public ResponseEntity<ExamAttempt> autoSave(@PathVariable Long attemptId, @AuthenticationPrincipal User student) {
        return ResponseEntity.ok(examAttemptService.autoSave(attemptId, student));
    }

    @PostMapping("/{attemptId}/submit")
    @PreAuthorize("hasAuthority('ROLE_STUDENT')")
    public ResponseEntity<ExamAttempt> submit(@PathVariable Long attemptId, @AuthenticationPrincipal User student) {
        return ResponseEntity.ok(examAttemptService.submit(attemptId, student));
    }

    @PostMapping("/{attemptId}/recover")
    @PreAuthorize("hasAuthority('ROLE_STUDENT')")
    public ResponseEntity<ExamAttempt> recover(@PathVariable Long attemptId, @AuthenticationPrincipal User student) {
        return ResponseEntity.ok(examAttemptService.recoverAttempt(attemptId, student));
    }

    @PostMapping("/{attemptId}/lock")
    @PreAuthorize("hasAuthority('ROLE_STUDENT')")
    public ResponseEntity<ExamAttempt> lock(@PathVariable Long attemptId, @RequestBody Map<String, String> body, @AuthenticationPrincipal User student) {
        String reason = body.getOrDefault("reason", "Suspicious activity detected");
        return ResponseEntity.ok(examAttemptService.lockAttempt(attemptId, student, reason));
    }

    @PostMapping("/{attemptId}/unlock")
    @PreAuthorize("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')")
    public ResponseEntity<ExamAttempt> unlock(@PathVariable Long attemptId, @AuthenticationPrincipal User actor) {
        return ResponseEntity.ok(examAttemptService.unlockAttempt(attemptId, actor));
    }

    @GetMapping("/exam/{examId}")
    @PreAuthorize("hasAuthority('ROLE_STUDENT')")
    public ResponseEntity<ExamAttempt> getActiveAttempt(@PathVariable Long examId, @AuthenticationPrincipal User student) {
        return examAttemptService.findActiveAttempt(examId, student.getId())
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }
}