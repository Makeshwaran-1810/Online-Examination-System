package com.testnexus.controller;

import com.testnexus.dto.PlagiarismDto;
import com.testnexus.entity.PlagiarismComparison.ReviewStatus;
import com.testnexus.entity.PlagiarismComparison.Severity;
import com.testnexus.entity.PlagiarismRun.RunStatus;
import com.testnexus.entity.User;
import com.testnexus.service.PlagiarismService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Faculty- and Head-Admin-only REST APIs for JPlag-based plagiarism detection.
 * Students are always denied. Exam ownership is enforced in {@link PlagiarismService}.
 */
@RestController
@RequestMapping("/api/plagiarism")
@PreAuthorize("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')")
public class PlagiarismController {

    private final PlagiarismService plagiarismService;

    public PlagiarismController(PlagiarismService plagiarismService) {
        this.plagiarismService = plagiarismService;
    }

    @PostMapping("/exam/{examId}/run")
    public ResponseEntity<PlagiarismDto.RunSummaryResponse> triggerRun(
            @PathVariable Long examId,
            @RequestParam(required = false) Long questionId,
            @Valid @RequestBody(required = false) PlagiarismDto.TriggerRequest request,
            @AuthenticationPrincipal User requester) {
        PlagiarismDto.RunSummaryResponse summary = plagiarismService.triggerRun(examId, questionId, request, requester);
        HttpStatus status = summary.getStatus() == RunStatus.FAILED
            ? HttpStatus.SERVICE_UNAVAILABLE
            : HttpStatus.ACCEPTED;
        return ResponseEntity.status(status).body(summary);
    }

    @GetMapping("/exam/{examId}/runs")
    public ResponseEntity<List<PlagiarismDto.RunSummaryResponse>> getRunsForExam(
            @PathVariable Long examId,
            @AuthenticationPrincipal User requester) {
        return ResponseEntity.ok(plagiarismService.getRunsForExam(examId, requester));
    }

    @GetMapping("/runs/{runId}")
    public ResponseEntity<PlagiarismDto.RunSummaryResponse> getRunById(
            @PathVariable Long runId,
            @AuthenticationPrincipal User requester) {
        return ResponseEntity.ok(plagiarismService.getRunById(runId, requester));
    }

    @GetMapping("/runs/{runId}/comparisons")
    public ResponseEntity<List<PlagiarismDto.ComparisonRowResponse>> getComparisons(
            @PathVariable Long runId,
            @RequestParam(required = false) Long questionId,
            @RequestParam(required = false) String language,
            @RequestParam(required = false) Double minSimilarity,
            @RequestParam(required = false) Severity severity,
            @RequestParam(required = false) ReviewStatus reviewStatus,
            @AuthenticationPrincipal User requester) {
        return ResponseEntity.ok(plagiarismService.getComparisonsForRun(
            runId, questionId, language, minSimilarity, severity, reviewStatus, requester
        ));
    }

    @GetMapping("/comparisons/{comparisonId}")
    public ResponseEntity<PlagiarismDto.ComparisonDetailResponse> getComparisonDetail(
            @PathVariable Long comparisonId,
            @AuthenticationPrincipal User requester) {
        return ResponseEntity.ok(plagiarismService.getComparisonDetail(comparisonId, requester));
    }

    @PatchMapping("/comparisons/{comparisonId}/review")
    public ResponseEntity<PlagiarismDto.ComparisonRowResponse> reviewComparison(
            @PathVariable Long comparisonId,
            @Valid @RequestBody PlagiarismDto.ReviewRequest request,
            @AuthenticationPrincipal User requester) {
        return ResponseEntity.ok(plagiarismService.reviewComparison(comparisonId, request, requester));
    }
}
