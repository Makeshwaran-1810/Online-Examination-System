/**
 * Core domain types — the frontend's compact internal shape (q/ans/subj etc).
 * See services/mappers.ts for translation to/from the backend's DTO field names.
 * Raw backend DTO shapes live in ./dto.ts.
 */

export type Role = 'superadmin' | 'faculty' | 'student';

export type AccountStatus = 'ACTIVE' | 'INACTIVE';

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  status: AccountStatus;
  mustChangePassword: boolean;
  canEditProfile: boolean;
  dept?: string;
  subject?: string;
  rollNo?: string;
  branch?: string;
  year?: string;
  roll?: string;
  institute?: string;
  phone?: string;
}

// ── Questions ────────────────────────────────────────────────────────────────

export type QuestionType = 'mcq' | 'coding' | 'sql' | 'webdev';
export type Difficulty = 'Easy' | 'Medium' | 'Hard';

interface QuestionBase {
  id: number;
  type: QuestionType;
  subj: string;
  diff: Difficulty;
  marks: number;
}

export interface MCQQuestion extends QuestionBase {
  type: 'mcq';
  q: string;
  opts: string[];
  /** Correct option index. Stripped/absent on every student-facing response before submission. */
  ans?: number;
}

export interface TestCase {
  inp: string;
  exp: string;
  hidden?: boolean;
}

export interface CodeExample {
  inp: string;
  out: string;
}

export interface CodingQuestion extends QuestionBase {
  type: 'coding';
  title: string;
  desc: string;
  tags: string[];
  examples: CodeExample[];
  constraints: string[];
  tests: TestCase[];
  starterCode?: Record<string, string> | null;
}

export interface SchemaColumn {
  col: string;
  type: string;
}

export interface SqlQuestion extends QuestionBase {
  type: 'sql';
  title: string;
  desc: string;
  /** Column metadata shown to students as a reference — not used for execution. */
  schema: Record<string, SchemaColumn[]>;
  /** Faculty-authored CREATE TABLE + INSERT statements that build the real H2 sandbox. */
  seedDataSql: string;
  /** The model query's correct result — an array of row objects. */
  expectedOutput: Array<Record<string, unknown>>;
}

export interface WebDevQuestion extends QuestionBase {
  type: 'webdev';
  title: string;
  desc: string;
  starterHtml: string;
  criteria: string[];
}

export type Question = MCQQuestion | CodingQuestion | SqlQuestion | WebDevQuestion;

// ── Exams ────────────────────────────────────────────────────────────────────

export type ExamMode = 'mcq' | 'coding' | 'sql' | 'webdev' | 'both' | 'all';
export type ExamStatus = 'draft' | 'pending_approval' | 'active' | 'rejected' | 'closed';

/** Draft shape held in AppState.examForm while creating/editing an exam in ExamConfig. */
export interface ExamFormState {
  title: string; mode: ExamMode; duration: number; date: string; startTime: string; endTime: string;
  instructions: string; showResult: boolean; isFinalExam: boolean; webcamEnabled: boolean; maxTabSwitches: number;
  randomizeQ: boolean; randomizeOpts: boolean;
  adaptiveEnabled?: boolean; adaptiveTargetCount?: number | null; adaptiveConfigJson?: string | null;
  negativeMarking?: boolean; negativeMarkPercent?: number; passingMarks?: number;
  scheduledAt?: string;
  mcqIds: number[]; codingIds: number[]; sqlIds: number[]; webIds: number[];
}

export interface Exam {
  id: number;
  title: string;
  description?: string;
  mode: ExamMode;
  duration: number; // minutes
  date?: string;
  startTime?: string | null;
  endTime?: string | null;
  status: ExamStatus;
  showResult: boolean;
  showCertificate?: boolean;
  isFinalExam: boolean;
  webcamEnabled: boolean;
  maxTabSwitches: number;
  lateJoinCapEnabled?: boolean;
  randomizeQ: boolean;
  randomizeOpts: boolean;
  randomizeMcqCount?: number;
  randomizeCodingCount?: number;
  adaptiveEnabled?: boolean;
  adaptiveTargetCount?: number | null;
  adaptiveConfigJson?: string | null;
  negativeMarking?: boolean;
  negativeMarkPercent?: number;
  passingMarks?: number;
  scheduledAt?: string | null;
  publishedAt?: string | null;
  completedAt?: string | null;
  archivedAt?: string | null;
  cloneSourceExamId?: string | null;
  submittedForApprovalAt?: string | null,
  rejectReason?: string | null;
  /** Not a stored backend field — kept optional for ExamApprovals.jsx compatibility. */
  instructions?: string;
  mcqQ: MCQQuestion[];
  codingP: CodingQuestion[];
  sqlP: SqlQuestion[];
  webP: WebDevQuestion[];
  totalStudents?: number;
  createdById?: number;
  createdBy?: string;
  reviewedById?: number;
  reviewedBy?: string;
  approvedAt?: string;
  /** Per-exam results are fetched separately via GET /api/results/exam/{id}. */
  allResults: never[];
}

// ── Exam attempt / submission ───────────────────────────────────────────────

export interface FaceViolations {
  noFace: number;
  multi: number;
}

export interface CodeResultSummary {
  passed: number;
  total: number;
  lang: string;
  sourceCode: string;
  languageId: number;
}

export interface WebDevResult {
  html: string;
  css: string;
  js: string;
  submitted: boolean;
}

/** Payload sent to POST /exams/{id}/submit — see DOCUMENTATION.md §5. */
export interface SubmitPayload {
  mcqAnswers: Record<string, number>;
  codeResults: Record<string, CodeResultSummary>;
  /** Actual query text per SQL question — the server re-executes and grades this itself. */
  sqlQueries: Record<string, string>;
  webResults: Record<string, WebDevResult>;
  submitReason: 'manual' | 'time' | 'tabLimit';
  tabSwitchCount: number;
  faceViolations: FaceViolations;
  timeUsedSeconds: number;
  reviewedQuestionIds: string[];
  answerSnapshot: string;
}

// ── Results ──────────────────────────────────────────────────────────────────

export type Grade = 'A' | 'B' | 'C' | 'D' | 'F';

export interface ExamResultSummary {
  id: number;
  examId: number;
  examTitle: string;
  mode: ExamMode;
  date: string;
  time: string;
  mcqScore: number;
  codeScore: number;
  sqlScore: number;
  webScore: number;
  total: number;
  maxTotal: number;
  pct: number;
  grade: Grade;
  pass: boolean;
  submitReason: string;
  tabCount: number;
  faceViolations: FaceViolations;
  showResult: boolean;
  isFinalExam: boolean;
  timeUsed: number;
  certificateIssued: boolean;
  certId?: string | null;
  certIssuedDate?: string | null;
  studentId: number;
  studentName: string;
  submittedAt?: string | null;
  /** Only populated when the backend includes a snapshot (see mappers.ts). */
  mcqAnswers: Record<string, number>;
  reviews: string[];
  /** Full per-question breakdown comes from GET /results/{id}/analysis instead. */
  mcqQ: never[];
  codingP: never[];
  sqlP: never[];
  webP: never[];
}

export interface QuestionAnalytics {
  questionId: number;
  correct: number;
  wrong: number;
  skipped: number;
  percentage: number;
}

export interface ExamAnalytics {
  examId: number;
  examTitle?: string;
  totalSubmissions: number;
  passCount: number;
  failCount: number;
  averagePercentage: number;
  passRate: number;
  highestScore: number;
  lowestScore: number;
}

export interface RecentSubmission {
  resultId: number; studentName: string; examTitle: string;
  percentage: number; passed: boolean; grade: string;
}

export interface DashboardStats {
  totalExams: number; totalStudents: number; totalSubmissions: number;
  overallPassRate: number; recentSubmissions: RecentSubmission[];
}

export interface StudentResultRow {
  studentId: number; studentName: string; totalScore: number; maxScore: number;
  percentage: number; grade: string; passed: boolean; tabSwitches: number;
  submitReason: string; submittedAt: string;
}

/** The richer, per-exam analytics shape (analyticsService.fetchExamAnalyticsFull) —
 * distinct from the lighter ExamAnalytics above (resultService.fetchExamAnalytics). */
export interface FullExamAnalytics {
  examId: number; examTitle: string; totalSubmissions: number;
  passCount: number; failCount: number; passRate: number;
  averagePercentage: number; highestScore: number; lowestScore: number;
  gradeDistribution: Record<string, number>;
  scoreHistogram: Record<string, number>;
  averageTabSwitches: number; suspiciousSubmissions: number;
  totalTabSwitchEvents: number; totalFaceViolations: number;
  studentResults: StudentResultRow[];
  questionAnalytics: QuestionAnalytics[];
}

// ── Full "My Analysis" breakdown (GET /results/{id}/analysis) ──────────────
// Mirrors the backend's ResultAnalysisDto.Response.

export interface ResultAnalysisSummary {
  examTitle: string; mode: string; submittedAt: string;
  totalQuestions: number; maxMarks: number; passMarks: number;
  submitReason: string; isFinalExam: boolean; passed: boolean;
}

export interface ResultAnalysisOverall {
  correct: number; wrong: number; skipped: number;
  accuracyPct: number; timeUsedSeconds: number;
  grade: string; percentage: number;
  rank?: number; totalStudents?: number; percentile?: number;
  branchRank?: number; branchTotal?: number;
}

export interface SubjectBreakdown {
  subject: string; total: number; correct: number; wrong: number; skipped: number;
  accuracyPct: number; marks: number; totalMarks: number; estimatedTimeSeconds: number;
}

export interface DifficultyBreakdown {
  difficulty: string; total: number; correct: number; wrong: number; skipped: number; accuracyPct: number;
}

export interface QuestionTime {
  questionId: number; index: number; seconds: number; status: 'correct' | 'wrong' | 'skipped';
}

export interface TimeManagement {
  allowedSeconds: number; usedSeconds: number; savedSeconds: number; avgPerQuestionSeconds: number;
  perQuestion: QuestionTime[];
}

export interface Insights {
  strengths: string[]; weaknesses: string[]; timeInsights: string[]; recommendations: string[];
}

export interface Comparison {
  you: number; classAverage?: number; topPerformer?: number; vsClassAverage?: number; vsTopPerformer?: number;
}

export interface QuestionReview {
  questionId: number; index: number; questionText: string;
  options: string[]; correctIndex?: number; selectedIndex?: number;
  status: 'correct' | 'wrong' | 'skipped';
  subject: string; difficulty: string; marks: number;
  timeSeconds?: number;
}

export interface ExamStatistics {
  appeared: number; passedCount: number; failedCount: number; passRate: number;
  classAveragePct: number; highestPct: number; lowestPct: number;
}

export interface ResultAnalysis {
  summary: ResultAnalysisSummary;
  overall: ResultAnalysisOverall;
  subjects: SubjectBreakdown[];
  difficulty: DifficultyBreakdown[];
  time: TimeManagement;
  insights: Insights;
  comparison: Comparison;
  questionReview: QuestionReview[];
  examStatistics: ExamStatistics;
}

// ── Skill Gap Analysis (GET /api/skills/my) ─────────────────────────────────

export type SkillLevel = 'Strong' | 'Developing' | 'Needs Improvement';
export type SkillTrend = 'IMPROVING' | 'STABLE' | 'DECLINING' | 'INSUFFICIENT_DATA';

export interface DifficultySkill {
  difficulty: string;
  questionsCount: number;
  earnedMarks: number;
  maxMarks: number;
  accuracyPct: number;
}

export interface TopicAttemptPoint {
  examId: number;
  examTitle: string;
  submittedAt: string | null;
  earnedMarks: number;
  maxMarks: number;
  accuracyPct: number;
}

export interface TopicSkill {
  topic: string;
  questionsAttempted: number;
  questionsCorrectOrFull: number;
  questionsPartial: number;
  questionsSkippedOrZero: number;
  examsCovered: number;
  earnedMarks: number;
  maxMarks: number;
  accuracyPct: number;
  difficultyWeightedPct: number;
  level: SkillLevel;
  trend: SkillTrend;
  difficulties: DifficultySkill[];
  history: TopicAttemptPoint[];
}

export interface TagSkill {
  tag: string;
  questionsCount: number;
  earnedMarks: number;
  maxMarks: number;
  accuracyPct: number;
  level: SkillLevel;
}

export interface QuestionTypeSkill {
  questionType: string;
  questionsCount: number;
  earnedMarks: number;
  maxMarks: number;
  accuracyPct: number;
  level: SkillLevel;
}

export interface StudentSkillReport {
  studentId: number;
  studentName: string;
  scope: string;
  examsAnalyzed: number;
  hiddenResultsExcluded: number;
  unscorableQuestionsSkipped: number;
  totalEarnedMarks: number;
  totalMaxMarks: number;
  overallAccuracyPct: number | null;
  overallDifficultyWeightedPct: number | null;
  topics: TopicSkill[];
  tags: TagSkill[];
  questionTypes: QuestionTypeSkill[];
  strongTopics: TopicSkill[];
  developingTopics: TopicSkill[];
  needsImprovementTopics: TopicSkill[];
  dataNotes: string[];
}

export interface ExamSkillReport {
  examId: number;
  examTitle: string;
  studentsAnalyzed: number;
  unscorableQuestionsSkipped: number;
  totalEarnedMarks: number;
  totalMaxMarks: number;
  classAccuracyPct: number | null;
  topics: TopicSkill[];
  strongTopics: TopicSkill[];
  developingTopics: TopicSkill[];
  needsImprovementTopics: TopicSkill[];
  dataNotes: string[];
}

export interface StudentSkillSummary {
  studentId: number;
  studentName: string;
  totalEarnedMarks: number;
  totalMaxMarks: number;
  overallAccuracyPct: number | null;
  level: SkillLevel | null;
  strongTopicsCount: number;
  developingTopicsCount: number;
  needsImprovementTopicsCount: number;
  weakestTopic: string | null;
  weakestAccuracyPct: number | null;
}

// ── Plagiarism detection (Phase 2 — JPlag) ──────────────────────────────────

export type PlagiarismRunStatus = 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';
export type PlagiarismSeverity = 'LOW' | 'MODERATE' | 'HIGH';
export type PlagiarismReviewStatus =
  | 'UNREVIEWED'
  | 'CONFIRMED_PLAGIARISM'
  | 'FALSE_POSITIVE'
  | 'NEEDS_DISCUSSION';

export type PlagiarismReviewDecision = Exclude<PlagiarismReviewStatus, 'UNREVIEWED'>;

export interface PlagiarismTriggerRequest {
  questionId?: number | null;
  minTokenMatch?: number;
  thresholdHigh?: number;
  thresholdModerate?: number;
}

export interface PlagiarismRunSummary {
  id: number;
  examId: number;
  examTitle: string | null;
  questionId: number | null;
  questionTitle: string | null;
  triggeredById: number | null;
  triggeredByName: string | null;
  status: PlagiarismRunStatus;
  minTokenMatch: number;
  thresholdHigh: number;
  thresholdModerate: number;
  totalSubmissionsAnalyzed: number;
  totalPairsCompared: number;
  flaggedPairsCount: number;
  skippedSummaryJson: string | null;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string | null;
}

export interface PlagiarismComparisonRow {
  id: number;
  runId: number;
  questionId: number;
  questionTitle: string | null;
  language: string;
  submissionAId: number;
  submissionBId: number;
  studentAId: number;
  studentAName: string | null;
  studentBId: number;
  studentBName: string | null;
  avgSimilarity: number;
  maxSimilarity: number;
  minSimilarity: number;
  severity: PlagiarismSeverity;
  matchedTokens: number;
  reviewStatus: PlagiarismReviewStatus;
  reviewNote: string | null;
  reviewedById: number | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
}

export interface PlagiarismComparisonDetail extends PlagiarismComparisonRow {
  examId: number;
  examTitle: string | null;
  sourceCodeA: string | null;
  sourceCodeB: string | null;
  submittedAtA: string | null;
  submittedAtB: string | null;
  scoreObtainedA: number | null;
  scoreObtainedB: number | null;
  statusA: string | null;
  statusB: string | null;
  matchesJson: string | null;
}

export interface PlagiarismMatchRange {
  startLineA: number;
  endLineA: number;
  startLineB: number;
  endLineB: number;
  tokenLength: number;
}

export interface PlagiarismComparisonFilters {
  questionId?: number | null;
  language?: string;
  minSimilarity?: number | null;
  severity?: PlagiarismSeverity | '';
  reviewStatus?: PlagiarismReviewStatus | '';
}

export interface PlagiarismReviewRequest {
  reviewStatus: PlagiarismReviewDecision;
  reviewNote?: string | null;
}

// ── Performance Report (Phase 3 — deterministic rule-based analytics) ───────

export type PerformanceTrendDirection = 'IMPROVING' | 'STABLE' | 'DECLINING' | 'INSUFFICIENT_DATA';
export type RecommendationPriority = 'HIGH' | 'MEDIUM' | 'LOW';
export type RecommendationCategory = 'TOPIC' | 'CODING' | 'LANGUAGE' | 'DIFFICULTY' | 'TREND' | 'GENERAL';

export interface PerformanceSummary {
  examsAnalyzed: number;
  examsPassed: number;
  passRatePct: number | null;
  overallEarnedMarks: number;
  overallMaxMarks: number;
  overallPct: number | null;
  mcqEarnedMarks: number;
  mcqMaxMarks: number;
  mcqPct: number | null;
  codingEarnedMarks: number;
  codingMaxMarks: number;
  codingPct: number | null;
  sqlEarnedMarks: number;
  sqlMaxMarks: number;
  sqlPct: number | null;
  webEarnedMarks: number;
  webMaxMarks: number;
  webPct: number | null;
  bestExamTitle: string | null;
  bestExamPct: number | null;
  lowestExamTitle: string | null;
  lowestExamPct: number | null;
  trendDirection: PerformanceTrendDirection;
  trendDeltaPct: number | null;
}

export interface ExamHistoryItem {
  resultId: number;
  examId: number | null;
  examTitle: string | null;
  mode: string | null;
  submittedAt: string | null;
  totalScore: number;
  maxScore: number;
  percentage: number;
  grade: string | null;
  passed: boolean;
  mcqScore: number;
  codingScore: number;
  sqlScore: number;
  webScore: number;
  timeUsedSeconds: number;
  submitReason: string | null;
}

export interface LanguagePerformance {
  language: string;
  submissions: number;
  acceptedCount: number;
  partialCount: number;
  failedCount: number;
  submittedOnlyCount: number;
  acceptanceRatePct: number | null;
  testCasePassRatePct: number | null;
  avgScoreObtained: number | null;
}

export interface DifficultyPerformance {
  difficulty: string;
  submissions: number;
  acceptedCount: number;
  partialCount: number;
  failedCount: number;
  submittedOnlyCount: number;
  acceptanceRatePct: number | null;
  testCasePassRatePct: number | null;
}

export interface CodingPerformanceSummary {
  totalSubmissions: number;
  acceptedCount: number;
  partialCount: number;
  failedCount: number;
  submittedOnlyCount: number;
  acceptanceRatePct: number | null;
  submissionsWithTestCounts: number;
  totalTestsPassed: number;
  totalTestsCount: number;
  testCasePassRatePct: number | null;
  byLanguage: LanguagePerformance[];
  byDifficulty: DifficultyPerformance[];
}

export interface PerformanceRecommendation {
  priority: RecommendationPriority;
  category: RecommendationCategory;
  target: string;
  title: string;
  evidence: string;
  action: string;
  source: string;
}

export interface DataQuality {
  examsAnalyzed: number;
  hiddenResultsExcluded: number;
  unscorableQuestionsSkipped: number;
  duplicateResultsIgnored: number;
  trendAvailable: boolean;
  codingDataAvailable: boolean;
  testCaseDataAvailable: boolean;
  notes: string[];
}

export interface StudentReport {
  studentId: number;
  studentName: string | null;
  scope: string;
  generatedAt: string | null;
  summary: PerformanceSummary;
  examHistory: ExamHistoryItem[];
  skillBreakdown: StudentSkillReport | null;
  codingPerformance: CodingPerformanceSummary;
  recommendations: PerformanceRecommendation[];
  dataQuality: DataQuality;
}

export interface ExamReport {
  examId: number;
  examTitle: string | null;
  generatedAt: string | null;
  studentsAnalyzed: number;
  studentsPassed: number;
  passRatePct: number | null;
  classAveragePct: number | null;
  highestPct: number | null;
  lowestPct: number | null;
  mcqSectionPct: number | null;
  codingSectionPct: number | null;
  sqlSectionPct: number | null;
  webSectionPct: number | null;
  skillBreakdown: ExamSkillReport | null;
  codingPerformance: CodingPerformanceSummary;
  recommendations: PerformanceRecommendation[];
  dataQuality: DataQuality;
}

export interface StudentSummaryRow {
  studentId: number;
  studentName: string | null;
  totalScore: number;
  maxScore: number;
  overallPct: number | null;
  grade: string | null;
  passed: boolean;
  codingSubmissions: number;
  codingAccepted: number;
  codingAcceptanceRatePct: number | null;
  weakestTopic: string | null;
  weakestAccuracyPct: number | null;
  skillLevel: SkillLevel | null;
}

// ── Phase 4: Hybrid Adaptive Assessment Engine DTOs ─────────────────────────

export type AdaptiveSessionStatus = 'IN_PROGRESS' | 'COMPLETED' | 'AUTO_SUBMITTED' | 'TIME_EXPIRED' | 'LOCKED';
export type AdaptiveModelType = 'IRT_ONLINE' | 'LOGISTIC_REGRESSION';
export type AdaptiveReadinessStatus = 'READY' | 'NOT_READY';

export interface AdaptiveConfigPayload {
  adaptiveEnabled: boolean;
  targetCount?: number | null;
  maxDifficultyStep?: number;
  targetSuccessProbMin?: number;
  targetSuccessProbMax?: number;
  enforceTopicBalance?: boolean;
}

export interface AdaptiveAnswerRequest {
  questionId: number;
  selectedOptionIndex: number;
}

/** Student-safe session progress view (no theta, SE, modelType, or rule metadata). */
export interface AdaptiveStudentSessionView {
  sessionId: number;
  examId: number;
  examTitle: string;
  status: AdaptiveSessionStatus;
  questionsServed: number;
  targetCount: number;
  startedAt: string | null;
  completedAt: string | null;
  remainingSeconds: number | null;
}

/** Student-safe current MCQ view (no correctIndex, difficulty, itemB, or probability). */
export interface AdaptiveStudentQuestionView {
  id: number;
  type: 'MCQ';
  topic: string | null;
  marks: number;
  questionText: string;
  options: string[];
}

export interface AdaptiveStudentResponseReceipt {
  responseId: number;
  sequenceNumber: number;
  questionId: number;
  selectedOptionIndex: number | null;
  answeredAt: string | null;
  questionsServed: number;
  targetCount: number;
  sessionCompleted: boolean;
}

export interface AdaptiveStudentStateResponse {
  session: AdaptiveStudentSessionView;
  currentQuestion: AdaptiveStudentQuestionView | null;
  lastReceipt: AdaptiveStudentResponseReceipt | null;
  completionReason: string | null;
  resultId: number | null;
  showResult: boolean;
  officialTotalScore: number | null;
  officialMaxScore: number | null;
  officialPercentage: number | null;
  officialGrade: string | null;
  officialPassed: boolean | null;
}

/** Staff-only session summary including ability estimate metadata. */
export interface AdaptiveStaffSessionSummary {
  id: number;
  examId: number;
  examTitle: string;
  attemptId: number | null;
  studentId: number;
  studentName: string;
  status: AdaptiveSessionStatus;
  currentQuestionId: number | null;
  currentTheta: number;
  currentThetaSe: number;
  topicThetaJson: string | null;
  modelType: AdaptiveModelType;
  questionsServed: number;
  targetCount: number;
  startedAt: string | null;
  completedAt: string | null;
}

/** Staff-only per-question adaptive decision trace. */
export interface AdaptiveStaffResponseDetail {
  id: number;
  sessionId: number;
  questionId: number;
  sequenceNumber: number;
  selectedOptionIndex: number | null;
  correct: boolean | null;
  scoreRatio: number | null;
  marksEarned: number | null;
  maxMarks: number;
  responseTimeSeconds: number | null;
  thetaBefore: number;
  thetaAfter: number | null;
  predictedPCorrect: number | null;
  itemDifficulty: string | null;
  itemB: number | null;
  topic: string | null;
  selectionReason: string | null;
  servedAt: string | null;
  answeredAt: string | null;
}

export interface AdaptiveStaffSessionDetailResponse {
  session: AdaptiveStaffSessionSummary;
  responses: AdaptiveStaffResponseDetail[];
}

export interface AdaptiveModelSnapshotMetadata {
  id: number;
  modelType: AdaptiveModelType;
  version: number;
  featureSchemaVersion: string;
  trainingRows: number;
  distinctStudents: number;
  distinctQuestions: number;
  valLogLoss: number | null;
  valBrier: number | null;
  valAuc: number | null;
  active: boolean;
  trainedAt: string | null;
  trainedById: number | null;
  trainedByName: string | null;
}

export interface AdaptiveModelReadinessResponse {
  totalResponses: number;
  distinctStudents: number;
  distinctQuestions: number;
  minResponsesRequired: number;
  minStudentsRequired: number;
  minQuestionsRequired: number;
  readyForSupervisedTraining: boolean;
  activeModelType: AdaptiveModelType;
  activeSnapshot: AdaptiveModelSnapshotMetadata | null;
}

export interface AdaptiveValidationMetrics {
  logLoss: number;
  brierScore: number;
  auc: number | null;
  baselineLogLoss: number;
  baselineBrier: number;
  baselineAuc: number | null;
  trainRows: number;
  valRows: number;
  trainStudents: number;
  valStudents: number;
}

export interface AdaptiveModelTrainingResponse {
  trained: boolean;
  activated: boolean;
  readinessStatus: AdaptiveReadinessStatus;
  readiness: AdaptiveModelReadinessResponse;
  metrics: AdaptiveValidationMetrics | null;
  snapshot: AdaptiveModelSnapshotMetadata | null;
  message: string;
}

// ── Generic API result shape ────────────────────────────────────────────────

/** Every service function that can fail returns this shape rather than throwing. */
// eslint-disable-next-line @typescript-eslint/ban-types
export type ApiResult<T extends object = {}> =
  | ({ success: true } & T)
  | { success: false; error: string };
