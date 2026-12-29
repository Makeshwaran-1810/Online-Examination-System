/**
 * Plagiarism Detection Service — wraps the faculty/Head-Admin JPlag endpoints.
 * Backend authorization enforces exam ownership; students are always rejected.
 */
import { apiGet, apiPatch, apiPost } from './apiClient';
import type {
  PlagiarismComparisonDetail,
  PlagiarismComparisonFilters,
  PlagiarismComparisonRow,
  PlagiarismMatchRange,
  PlagiarismReviewRequest,
  PlagiarismRunSummary,
  PlagiarismTriggerRequest,
} from '../types';

export const PLAGIARISM_DISCLAIMER =
  'Plagiarism similarity results are advisory indicators, not proof of academic misconduct. All flagged submissions require human review. This analysis does not automatically modify examination marks or student grades.';

export const triggerPlagiarismRun = async (
  examId: number,
  options?: { questionId?: number | null; body?: PlagiarismTriggerRequest },
): Promise<PlagiarismRunSummary> => {
  const qs = options?.questionId ? `?questionId=${encodeURIComponent(String(options.questionId))}` : '';
  return apiPost<PlagiarismRunSummary>(`/plagiarism/exam/${examId}/run${qs}`, options?.body ?? {});
};

export const fetchPlagiarismRunsForExam = async (examId: number): Promise<PlagiarismRunSummary[]> =>
  apiGet<PlagiarismRunSummary[]>(`/plagiarism/exam/${examId}/runs`);

export const fetchPlagiarismRunById = async (runId: number): Promise<PlagiarismRunSummary> =>
  apiGet<PlagiarismRunSummary>(`/plagiarism/runs/${runId}`);

export const fetchPlagiarismComparisons = async (
  runId: number,
  filters: PlagiarismComparisonFilters = {},
): Promise<PlagiarismComparisonRow[]> => {
  const params = new URLSearchParams();
  if (filters.questionId != null) params.set('questionId', String(filters.questionId));
  if (filters.language && filters.language.trim()) params.set('language', filters.language.trim());
  if (filters.minSimilarity != null && Number.isFinite(filters.minSimilarity)) {
    params.set('minSimilarity', String(filters.minSimilarity));
  }
  if (filters.severity) params.set('severity', filters.severity);
  if (filters.reviewStatus) params.set('reviewStatus', filters.reviewStatus);
  const qs = params.toString();
  return apiGet<PlagiarismComparisonRow[]>(`/plagiarism/runs/${runId}/comparisons${qs ? `?${qs}` : ''}`);
};

export const fetchPlagiarismComparisonDetail = async (
  comparisonId: number,
): Promise<PlagiarismComparisonDetail> =>
  apiGet<PlagiarismComparisonDetail>(`/plagiarism/comparisons/${comparisonId}`);

export const submitPlagiarismReview = async (
  comparisonId: number,
  payload: PlagiarismReviewRequest,
): Promise<PlagiarismComparisonRow> =>
  apiPatch<PlagiarismComparisonRow>(`/plagiarism/comparisons/${comparisonId}/review`, payload);

/**
 * Parses JPlagEngineService.MatchRange[] JSON defensively. Only ranges with
 * valid positive integer line numbers (end >= start) are accepted for highlighting.
 */
export function parseMatchRanges(raw: string | null | undefined): PlagiarismMatchRange[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: PlagiarismMatchRange[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const startLineA = Number(obj.startLineA);
      const endLineA = Number(obj.endLineA);
      const startLineB = Number(obj.startLineB);
      const endLineB = Number(obj.endLineB);
      const tokenLength = Number(obj.tokenLength ?? 0);
      if (
        Number.isInteger(startLineA) && Number.isInteger(endLineA) &&
        Number.isInteger(startLineB) && Number.isInteger(endLineB) &&
        startLineA >= 1 && endLineA >= startLineA &&
        startLineB >= 1 && endLineB >= startLineB
      ) {
        valid.push({
          startLineA,
          endLineA,
          startLineB,
          endLineB,
          tokenLength: Number.isFinite(tokenLength) && tokenLength >= 0 ? tokenLength : 0,
        });
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export function parseSkippedSummary(raw: string | null | undefined): string[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
  } catch {
    return [];
  }
}
