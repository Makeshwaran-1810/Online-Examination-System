package com.testnexus.controller;

import com.testnexus.dto.SkillGapDto;
import com.testnexus.entity.User;
import com.testnexus.service.SkillGapService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/skills")
public class SkillGapController {
    private final SkillGapService skillGapService;

    public SkillGapController(SkillGapService skillGapService) {
        this.skillGapService = skillGapService;
    }

    /** Authenticated student retrieves only their own skill gap analysis. */
    @GetMapping("/my")
    @PreAuthorize("hasAuthority('ROLE_STUDENT')")
    public ResponseEntity<SkillGapDto.StudentSkillReport> mySkills(@AuthenticationPrincipal User student) {
        return ResponseEntity.ok(skillGapService.analyzeStudentSelf(student));
    }

    /** Faculty sees analysis scoped to exams they created; SuperAdmin sees all completed exams. */
    @GetMapping("/student/{studentId}")
    @PreAuthorize("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')")
    public ResponseEntity<SkillGapDto.StudentSkillReport> studentSkills(
            @PathVariable Long studentId,
            @AuthenticationPrincipal User requester) {
        return ResponseEntity.ok(skillGapService.analyzeStudentForStaff(studentId, requester));
    }

    /** Exam-wide topic skill gap breakdown for exam owner faculty or SuperAdmin. */
    @GetMapping("/exam/{examId}")
    @PreAuthorize("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')")
    public ResponseEntity<SkillGapDto.ExamSkillReport> examSkills(
            @PathVariable Long examId,
            @AuthenticationPrincipal User requester) {
        return ResponseEntity.ok(skillGapService.analyzeExamForStaff(examId, requester));
    }

    /** Per-student skill summaries for a single authorized exam (sorted weakest-first). */
    @GetMapping("/exam/{examId}/students")
    @PreAuthorize("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')")
    public ResponseEntity<List<SkillGapDto.StudentSkillSummary>> examStudentSkills(
            @PathVariable Long examId,
            @AuthenticationPrincipal User requester) {
        return ResponseEntity.ok(skillGapService.analyzeExamStudentsForStaff(examId, requester));
    }
}
