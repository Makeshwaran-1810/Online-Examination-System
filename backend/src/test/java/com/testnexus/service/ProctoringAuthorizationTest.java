package com.testnexus.service;

import com.testnexus.controller.ProctoringController;
import com.testnexus.entity.Exam;
import com.testnexus.entity.User;
import com.testnexus.entity.User.Role;
import com.testnexus.entity.WebcamSnapshot;
import com.testnexus.repository.ExamRepository;
import com.testnexus.repository.UserRepository;
import com.testnexus.repository.WebcamSnapshotRepository;
import com.testnexus.websocket.ExamWebSocketHandler;
import jakarta.persistence.EntityNotFoundException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Path;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ProctoringAuthorizationTest {

    @Mock private WebcamSnapshotRepository snapshotRepository;
    @Mock private ExamRepository examRepository;
    @Mock private UserRepository userRepository;
    @Mock private ExamWebSocketHandler wsHandler;

    @TempDir Path tempDir;

    private ProctoringService proctoringService;
    private User student;
    private User ownerFaculty;
    private User otherFaculty;
    private User superAdmin;
    private Exam exam;

    @BeforeEach
    void setUp() {
        proctoringService = new ProctoringService(snapshotRepository, examRepository, userRepository, wsHandler);
        ReflectionTestUtils.setField(proctoringService, "uploadDir", tempDir.toString());

        student = User.builder().id(10L).name("Student A").role(Role.ROLE_STUDENT).build();
        ownerFaculty = User.builder().id(20L).name("Owner Faculty").role(Role.ROLE_FACULTY).build();
        otherFaculty = User.builder().id(21L).name("Other Faculty").role(Role.ROLE_FACULTY).build();
        superAdmin = User.builder().id(30L).name("Head Admin").role(Role.ROLE_SUPERADMIN).build();
        exam = Exam.builder().title("Proctored Exam").mode("mcq").duration(60).createdBy(ownerFaculty).build();
    }

    @Test
    void studentSnapshotUpload_succeedsAndSavesRecord() {
        when(examRepository.findById(5L)).thenReturn(Optional.of(exam));
        when(userRepository.findById(10L)).thenReturn(Optional.of(student));
        when(snapshotRepository.save(any(WebcamSnapshot.class))).thenAnswer(inv -> inv.getArgument(0));

        String fakeJpeg = "data:image/jpeg;base64," + Base64.getEncoder().encodeToString(new byte[]{1, 2, 3, 4});
        String status = proctoringService.processSnapshot(5L, 10L, fakeJpeg);

        assertEquals("ok", status);
        verify(snapshotRepository, times(1)).save(any(WebcamSnapshot.class));
    }

    @Test
    void getSnapshots_deniesStudentAndNonOwnerFacultyAndNullRequester() {
        when(examRepository.findById(5L)).thenReturn(Optional.of(exam));

        assertThrows(AccessDeniedException.class, () -> proctoringService.getSnapshots(5L, 99L, student));
        assertThrows(AccessDeniedException.class, () -> proctoringService.getSnapshots(5L, 10L, student));
        assertThrows(AccessDeniedException.class, () -> proctoringService.getSnapshots(5L, 10L, otherFaculty));
        assertThrows(AccessDeniedException.class, () -> proctoringService.getSnapshots(5L, 10L, null));
        verify(snapshotRepository, never()).findByStudentIdAndExamId(any(), any());
    }

    @Test
    void getSnapshots_allowsOwnerFacultyAndSuperAdmin() {
        WebcamSnapshot snap = WebcamSnapshot.builder().exam(exam).student(student).filePath("a.jpg").faceStatus("ok").build();
        when(examRepository.findById(5L)).thenReturn(Optional.of(exam));
        when(snapshotRepository.findByStudentIdAndExamId(10L, 5L)).thenReturn(List.of(snap));

        List<WebcamSnapshot> ownerResult = proctoringService.getSnapshots(5L, 10L, ownerFaculty);
        assertEquals(1, ownerResult.size());

        List<WebcamSnapshot> adminResult = proctoringService.getSnapshots(5L, 10L, superAdmin);
        assertEquals(1, adminResult.size());
    }

    @Test
    void getSnapshots_throwsWhenExamNotFound() {
        when(examRepository.findById(404L)).thenReturn(Optional.empty());
        assertThrows(EntityNotFoundException.class, () -> proctoringService.getSnapshots(404L, 10L, superAdmin));
    }

    @Test
    void controllerPreAuthorize_matchesEndpointRoles() throws Exception {
        assertEquals("hasAnyAuthority('ROLE_FACULTY','ROLE_SUPERADMIN')",
                ProctoringController.class.getMethod("getSnapshots", Long.class, Long.class, User.class)
                        .getAnnotation(PreAuthorize.class).value());
        assertEquals("hasAuthority('ROLE_STUDENT')",
                ProctoringController.class.getMethod("startSession", Long.class, User.class)
                        .getAnnotation(PreAuthorize.class).value());
        assertEquals("hasAuthority('ROLE_STUDENT')",
                ProctoringController.class.getMethod("uploadSnapshot", Long.class, Map.class, User.class)
                        .getAnnotation(PreAuthorize.class).value());
        assertEquals("hasAuthority('ROLE_STUDENT')",
                ProctoringController.class.getMethod("endSession", Long.class, User.class)
                        .getAnnotation(PreAuthorize.class).value());
        assertEquals("hasAuthority('ROLE_STUDENT')",
                ProctoringController.class.getMethod("getTimer", Long.class, User.class)
                        .getAnnotation(PreAuthorize.class).value());
    }
}
