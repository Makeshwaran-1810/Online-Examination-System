package com.testnexus.service;

import com.testnexus.controller.ExamAttemptController;
import com.testnexus.entity.Exam;
import com.testnexus.entity.ExamAttempt;
import com.testnexus.entity.ExamAttempt.AttemptStatus;
import com.testnexus.entity.User;
import com.testnexus.entity.User.Role;
import com.testnexus.repository.ExamAttemptRepository;
import com.testnexus.repository.ExamRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;

import java.lang.reflect.Method;
import java.time.LocalDateTime;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ExamAttemptSecurityTest {

    @Mock private ExamAttemptRepository examAttemptRepository;
    @Mock private ExamRepository examRepository;

    private ExamAttemptService service;

    private User student;
    private User ownerFaculty;
    private User otherFaculty;
    private User superAdmin;
    private Exam exam;

    @BeforeEach
    void setUp() {
        service = new ExamAttemptService(examAttemptRepository, examRepository);
        student = User.builder().id(10L).name("Alice").role(Role.ROLE_STUDENT).build();
        ownerFaculty = User.builder().id(20L).name("Owner Faculty").role(Role.ROLE_FACULTY).build();
        otherFaculty = User.builder().id(21L).name("Other Faculty").role(Role.ROLE_FACULTY).build();
        superAdmin = User.builder().id(30L).name("Head Admin").role(Role.ROLE_SUPERADMIN).build();
        exam = Exam.builder().title("Midterm").mode("coding").duration(60).createdBy(ownerFaculty).build();
    }

    private ExamAttempt attemptWithStatus(Long id, AttemptStatus status, boolean locked) {
        ExamAttempt a = new ExamAttempt();
        a.setId(id);
        a.setExam(exam);
        a.setStudent(student);
        a.setStatus(status);
        a.setLocked(locked);
        a.setLockReason(locked ? "Suspicious activity" : null);
        a.setLockExpiresAt(locked ? LocalDateTime.now().plusMinutes(30) : null);
        a.setStartedAt(LocalDateTime.now().minusMinutes(10));
        return a;
    }

    @Test
    void unlockAttempt_deniesStudentSelfUnlock() {
        ExamAttempt locked = attemptWithStatus(1L, AttemptStatus.LOCKED, true);
        when(examAttemptRepository.findById(1L)).thenReturn(Optional.of(locked));

        assertThrows(AccessDeniedException.class, () -> service.unlockAttempt(1L, student));
        assertTrue(locked.isLocked());
        assertEquals(AttemptStatus.LOCKED, locked.getStatus());
        verify(examAttemptRepository, never()).save(any());
    }

    @Test
    void unlockAttempt_deniesNonOwnerFaculty() {
        ExamAttempt locked = attemptWithStatus(2L, AttemptStatus.LOCKED, true);
        when(examAttemptRepository.findById(2L)).thenReturn(Optional.of(locked));

        assertThrows(AccessDeniedException.class, () -> service.unlockAttempt(2L, otherFaculty));
        assertTrue(locked.isLocked());
        verify(examAttemptRepository, never()).save(any());
    }

    @Test
    void unlockAttempt_allowsOwnerFacultyAndSuperAdmin() {
        ExamAttempt lockedForFaculty = attemptWithStatus(3L, AttemptStatus.LOCKED, true);
        when(examAttemptRepository.findById(3L)).thenReturn(Optional.of(lockedForFaculty));
        when(examAttemptRepository.save(any(ExamAttempt.class))).thenAnswer(inv -> inv.getArgument(0));

        ExamAttempt unlockedByOwner = service.unlockAttempt(3L, ownerFaculty);
        assertFalse(unlockedByOwner.isLocked());
        assertNull(unlockedByOwner.getLockReason());
        assertNull(unlockedByOwner.getLockExpiresAt());
        assertEquals(AttemptStatus.IN_PROGRESS, unlockedByOwner.getStatus());

        ExamAttempt lockedForAdmin = attemptWithStatus(4L, AttemptStatus.LOCKED, true);
        when(examAttemptRepository.findById(4L)).thenReturn(Optional.of(lockedForAdmin));

        ExamAttempt unlockedByAdmin = service.unlockAttempt(4L, superAdmin);
        assertFalse(unlockedByAdmin.isLocked());
        assertEquals(AttemptStatus.IN_PROGRESS, unlockedByAdmin.getStatus());
    }

    @Test
    void unlockAttempt_rejectsNonLockedOrCompletedAttempt() {
        ExamAttempt submitted = attemptWithStatus(5L, AttemptStatus.SUBMITTED, false);
        when(examAttemptRepository.findById(5L)).thenReturn(Optional.of(submitted));

        assertThrows(IllegalStateException.class, () -> service.unlockAttempt(5L, superAdmin));
        verify(examAttemptRepository, never()).save(any());
    }

    @Test
    void recoverAttempt_blocksLockedAndCompletedAttempts() {
        ExamAttempt locked = attemptWithStatus(6L, AttemptStatus.LOCKED, true);
        when(examAttemptRepository.findById(6L)).thenReturn(Optional.of(locked));
        assertThrows(IllegalStateException.class, () -> service.recoverAttempt(6L, student));

        ExamAttempt submitted = attemptWithStatus(7L, AttemptStatus.SUBMITTED, false);
        when(examAttemptRepository.findById(7L)).thenReturn(Optional.of(submitted));
        assertThrows(IllegalStateException.class, () -> service.recoverAttempt(7L, student));
        verify(examAttemptRepository, never()).save(any());
    }

    @Test
    void legitimateStudentFlows_continueWorking() {
        when(examAttemptRepository.save(any(ExamAttempt.class))).thenAnswer(inv -> inv.getArgument(0));

        // start
        when(examRepository.findById(100L)).thenReturn(Optional.of(exam));
        when(examAttemptRepository.findByExamIdAndStudentId(any(), eq(10L))).thenReturn(Optional.empty());
        ExamAttempt started = service.startAttempt(100L, student);
        assertEquals(AttemptStatus.IN_PROGRESS, started.getStatus());

        // auto-save
        ExamAttempt active = attemptWithStatus(8L, AttemptStatus.IN_PROGRESS, false);
        when(examAttemptRepository.findById(8L)).thenReturn(Optional.of(active));
        assertEquals(AttemptStatus.AUTO_SAVED, service.autoSave(8L, student).getStatus());

        // recover active/auto-saved
        assertEquals(AttemptStatus.RECOVERED, service.recoverAttempt(8L, student).getStatus());

        // lock
        ExamAttempt locked = service.lockAttempt(8L, student, "Tab switch limit");
        assertTrue(locked.isLocked());
        assertEquals(AttemptStatus.LOCKED, locked.getStatus());

        // submit active attempt
        ExamAttempt ready = attemptWithStatus(9L, AttemptStatus.IN_PROGRESS, false);
        when(examAttemptRepository.findById(9L)).thenReturn(Optional.of(ready));
        assertEquals(AttemptStatus.SUBMITTED, service.submit(9L, student).getStatus());
    }

    @Test
    void controllerPreAuthorize_restrictsUnlockToStaffAndKeepsStudentEndpoints() throws Exception {
        // Class-level @PreAuthorize must be absent so staff can reach /unlock
        assertNull(ExamAttemptController.class.getAnnotation(PreAuthorize.class));

        Method unlock = ExamAttemptController.class.getMethod("unlock", Long.class, User.class);
        PreAuthorize unlockAuth = unlock.getAnnotation(PreAuthorize.class);
        assertNotNull(unlockAuth);
        assertEquals("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')", unlockAuth.value());

        assertEquals("hasAuthority('ROLE_STUDENT')",
                ExamAttemptController.class.getMethod("start", Long.class, User.class).getAnnotation(PreAuthorize.class).value());
        assertEquals("hasAuthority('ROLE_STUDENT')",
                ExamAttemptController.class.getMethod("autoSave", Long.class, User.class).getAnnotation(PreAuthorize.class).value());
        assertEquals("hasAuthority('ROLE_STUDENT')",
                ExamAttemptController.class.getMethod("submit", Long.class, User.class).getAnnotation(PreAuthorize.class).value());
        assertEquals("hasAuthority('ROLE_STUDENT')",
                ExamAttemptController.class.getMethod("recover", Long.class, User.class).getAnnotation(PreAuthorize.class).value());
        assertEquals("hasAuthority('ROLE_STUDENT')",
                ExamAttemptController.class.getMethod("lock", Long.class, Map.class, User.class).getAnnotation(PreAuthorize.class).value());
        assertEquals("hasAuthority('ROLE_STUDENT')",
                ExamAttemptController.class.getMethod("getActiveAttempt", Long.class, User.class).getAnnotation(PreAuthorize.class).value());
    }
}
