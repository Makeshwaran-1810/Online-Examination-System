/**
 * Skill Gap Analysis Service — fetches real topic-wise performance computed
 * from persisted completed exam results. Authorization is enforced server-side.
 */
import { apiGet } from './apiClient';
import type { StudentSkillReport, ExamSkillReport, StudentSkillSummary } from '../types';

export const fetchMySkillGap = async (): Promise<StudentSkillReport> =>
  apiGet<StudentSkillReport>('/skills/my');

export const fetchExamSkillGap = async (examId: number): Promise<ExamSkillReport> =>
  apiGet<ExamSkillReport>(`/skills/exam/${examId}`);

export const fetchExamStudentSkillSummaries = async (examId: number): Promise<StudentSkillSummary[]> =>
  apiGet<StudentSkillSummary[]>(`/skills/exam/${examId}/students`);

export const fetchStudentSkillGap = async (studentId: number): Promise<StudentSkillReport> =>
  apiGet<StudentSkillReport>(`/skills/student/${studentId}`);
