package com.testnexus.controller;

import com.testnexus.dto.CodeSubmissionDto;
import com.testnexus.entity.User;
import com.testnexus.service.CodeSubmissionService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/code-submissions")
public class CodeSubmissionController {
    private final CodeSubmissionService codeSubmissionService;

    public CodeSubmissionController(CodeSubmissionService codeSubmissionService) {
        this.codeSubmissionService = codeSubmissionService;
    }

    @GetMapping("/exam/{examId}")
    @PreAuthorize("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')")
    public ResponseEntity<List<CodeSubmissionDto.Response>> getByExam(
            @PathVariable Long examId,
            @RequestParam(required = false) Long questionId,
            @AuthenticationPrincipal User requester) {
        return ResponseEntity.ok(codeSubmissionService.getSubmissionsForExam(examId, questionId, requester));
    }

    @GetMapping("/exam/{examId}/student/{studentId}")
    @PreAuthorize("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')")
    public ResponseEntity<List<CodeSubmissionDto.Response>> getByExamAndStudent(
            @PathVariable Long examId,
            @PathVariable Long studentId,
            @AuthenticationPrincipal User requester) {
        return ResponseEntity.ok(codeSubmissionService.getSubmissionsForStudentInExam(examId, studentId, requester));
    }

    @GetMapping("/my/exam/{examId}")
    @PreAuthorize("hasAuthority('ROLE_STUDENT')")
    public ResponseEntity<List<CodeSubmissionDto.Response>> getMySubmissions(
            @PathVariable Long examId,
            @AuthenticationPrincipal User student) {
        return ResponseEntity.ok(codeSubmissionService.getMySubmissionsForExam(examId, student));
    }
}
