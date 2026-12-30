/**
 * Performance Report Service — wraps the student and staff performance report
 * endpoints using the existing apiClient.ts (JWT, silent refresh, error normalization).
 * Authorization and ownership scoping are enforced server-side.
 */
import { ApiError, apiGet } from './apiClient';
import type { ExamReport, StudentReport, StudentSummaryRow } from '../types';

export const fetchMyPerformanceReport = async (): Promise<StudentReport> => {
  const report = await apiGet<StudentReport | null>('/performance-reports/my');
  if (!report) {
    throw new ApiError('The server returned an empty performance report response.', 500);
  }
  return report;
};

export const fetchStudentPerformanceReport = async (studentId: number): Promise<StudentReport> => {
  const report = await apiGet<StudentReport | null>(`/performance-reports/student/${studentId}`);
  if (!report) {
    throw new ApiError('The server returned an empty student performance report response.', 500);
  }
  return report;
};

export const fetchExamPerformanceReport = async (examId: number): Promise<ExamReport> => {
  const report = await apiGet<ExamReport | null>(`/performance-reports/exam/${examId}`);
  if (!report) {
    throw new ApiError('The server returned an empty exam performance report response.', 500);
  }
  return report;
};

export const fetchExamStudentPerformanceSummaries = async (
  examId: number,
): Promise<StudentSummaryRow[]> => {
  const rows = await apiGet<StudentSummaryRow[] | null>(`/performance-reports/exam/${examId}/students`);
  return Array.isArray(rows) ? rows : [];
};
