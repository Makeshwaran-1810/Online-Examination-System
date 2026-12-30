package com.testnexus.controller;

import com.testnexus.dto.PerformanceReportDto;
import com.testnexus.entity.User;
import com.testnexus.service.PerformanceReportService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * REST APIs for Student, Faculty, and Head Admin Performance Reports.
 * Delegates all calculations and ownership checks to {@link PerformanceReportService}.
 */
@RestController
@RequestMapping("/api/performance-reports")
public class PerformanceReportController {

    private final PerformanceReportService performanceReportService;

    public PerformanceReportController(PerformanceReportService performanceReportService) {
        this.performanceReportService = performanceReportService;
    }

    /** Authenticated student retrieves only their own released performance report. */
    @GetMapping("/my")
    @PreAuthorize("hasAuthority('ROLE_STUDENT')")
    public ResponseEntity<PerformanceReportDto.StudentReport> myReport(@AuthenticationPrincipal User student) {
        return ResponseEntity.ok(performanceReportService.getStudentReportSelf(student));
    }

    /** Faculty sees report scoped to owned exams; SuperAdmin sees all completed exams. */
    @GetMapping("/student/{studentId}")
    @PreAuthorize("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')")
    public ResponseEntity<PerformanceReportDto.StudentReport> studentReport(
            @PathVariable Long studentId,
            @AuthenticationPrincipal User requester) {
        return ResponseEntity.ok(performanceReportService.getStudentReportForStaff(studentId, requester));
    }

    /** Class/exam-level performance report for exam owner faculty or SuperAdmin. */
    @GetMapping("/exam/{examId}")
    @PreAuthorize("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')")
    public ResponseEntity<PerformanceReportDto.ExamReport> examReport(
            @PathVariable Long examId,
            @AuthenticationPrincipal User requester) {
        return ResponseEntity.ok(performanceReportService.getExamReportForStaff(examId, requester));
    }

    /** Lightweight per-student performance summaries for a single authorized exam. */
    @GetMapping("/exam/{examId}/students")
    @PreAuthorize("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')")
    public ResponseEntity<List<PerformanceReportDto.StudentSummaryRow>> examStudentSummaries(
            @PathVariable Long examId,
            @AuthenticationPrincipal User requester) {
        return ResponseEntity.ok(performanceReportService.getExamStudentSummariesForStaff(examId, requester));
    }
}
