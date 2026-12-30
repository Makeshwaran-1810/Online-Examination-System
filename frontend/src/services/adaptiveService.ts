/**
 * Adaptive Assessment Service — typed calls to the Spring Boot Hybrid Adaptive
 * Assessment Engine (/api/adaptive/**).
 *
 * Reuses apiClient.ts for JWT attachment, silent token refresh, and structured
 * ApiError responses. Never stores internal model parameters or computes grades
 * client-side.
 */
import { apiGet, apiPost } from './apiClient';
import type {
  AdaptiveAnswerRequest,
  AdaptiveModelReadinessResponse,
  AdaptiveModelTrainingResponse,
  AdaptiveStaffSessionDetailResponse,
  AdaptiveStaffSessionSummary,
  AdaptiveStudentStateResponse,
} from '../types';

const ACTIVE_SESSION_STORAGE_KEY = 'assessiq_active_adaptive_session';

export interface StoredAdaptiveSessionRef {
  sessionId: number;
  examId: number;
}

export function saveActiveAdaptiveSessionRef(sessionId: number, examId: number): void {
  try {
    sessionStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, JSON.stringify({ sessionId, examId }));
  } catch {
    /* ignore storage restrictions */
  }
}

export function loadActiveAdaptiveSessionRef(): StoredAdaptiveSessionRef | null {
  try {
    const raw = sessionStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAdaptiveSessionRef>;
    if (typeof parsed.sessionId === 'number' && typeof parsed.examId === 'number') {
      return { sessionId: parsed.sessionId, examId: parsed.examId };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearActiveAdaptiveSessionRef(): void {
  try {
    sessionStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
  } catch {
    /* ignore storage restrictions */
  }
}

// ── Student endpoints (ROLE_STUDENT) ─────────────────────────────────────────

export const startAdaptiveExam = (examId: number): Promise<AdaptiveStudentStateResponse> =>
  apiPost<AdaptiveStudentStateResponse>(`/adaptive/exam/${examId}/start`);

export const fetchAdaptiveSession = (sessionId: number): Promise<AdaptiveStudentStateResponse> =>
  apiGet<AdaptiveStudentStateResponse>(`/adaptive/session/${sessionId}`);

export const fetchAdaptiveCurrentQuestion = (sessionId: number): Promise<AdaptiveStudentStateResponse> =>
  apiGet<AdaptiveStudentStateResponse>(`/adaptive/session/${sessionId}/current`);

export const submitAdaptiveAnswer = (
  sessionId: number,
  payload: AdaptiveAnswerRequest,
): Promise<AdaptiveStudentStateResponse> =>
  apiPost<AdaptiveStudentStateResponse>(`/adaptive/session/${sessionId}/answer`, payload);

export const finishAdaptiveSession = (sessionId: number): Promise<AdaptiveStudentStateResponse> =>
  apiPost<AdaptiveStudentStateResponse>(`/adaptive/session/${sessionId}/finish`);

// ── Staff endpoints (ROLE_FACULTY exam owner / ROLE_SUPERADMIN) ─────────────

export const fetchAdaptiveSessionsForExam = (examId: number): Promise<AdaptiveStaffSessionSummary[]> =>
  apiGet<AdaptiveStaffSessionSummary[]>(`/adaptive/exam/${examId}/sessions`);

export const fetchAdaptiveSessionTrace = (sessionId: number): Promise<AdaptiveStaffSessionDetailResponse> =>
  apiGet<AdaptiveStaffSessionDetailResponse>(`/adaptive/session/${sessionId}/trace`);

export const fetchAdaptiveModelStatus = (): Promise<AdaptiveModelReadinessResponse> =>
  apiGet<AdaptiveModelReadinessResponse>('/adaptive/model/status');

// ── Head Admin only (ROLE_SUPERADMIN) ────────────────────────────────────────

export const trainAdaptiveModel = (): Promise<AdaptiveModelTrainingResponse> =>
  apiPost<AdaptiveModelTrainingResponse>('/adaptive/model/train');
