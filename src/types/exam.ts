export type OptionIndex = 0 | 1 | 2 | 3;

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface Question {
  id: string;
  questionText: string;
  options: [string, string, string, string];
  correctIndex: OptionIndex;
  category: string;
  subtopic?: string;
  difficulty: Difficulty;
  explanation?: string;
  /** Optional per-question positive marks override */
  marks?: number;
  /** Optional per-question negative deduction override (stored as positive magnitude, e.g., 0.25) */
  negativeMarks?: number;
  tags?: string[];
  timesServed: number;
  lastServedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface SectionRule {
  id: string;
  name: string;
  /** Exact category name in Question Bank, or '__ALL__' for all categories */
  category: string;
  questionCount: number;
  /** Optional section-level positive marks override */
  marksPerQuestion?: number;
  /** Optional section-level negative deduction override (positive number, e.g. 0.5) */
  negativeMarks?: number;
}

export interface ExamPattern {
  id: string;
  name: string;
  description?: string;
  durationMinutes: number;
  defaultMarksPerQuestion: number;
  /** Default negative marks deducted per wrong answer (stored as positive magnitude, e.g. 0.25) */
  defaultNegativeMarks: number;
  shuffleQuestionsWithinSection: boolean;
  shuffleOptions: boolean;
  /** Prefer unseen / least-served questions across attempts before repeating */
  avoidRecentRepeats: boolean;
  allowMarkForReview: boolean;
  sections: SectionRule[];
  createdAt: number;
  updatedAt: number;
}

export interface AttemptQuestion {
  questionId: string;
  sectionId: string;
  sectionName: string;
  category: string;
  difficulty: Difficulty;
  questionText: string;
  options: [string, string, string, string];
  correctIndex: OptionIndex;
  explanation?: string;
  marks: number;
  negativeMarks: number;
  selectedIndex: OptionIndex | null;
  markedForReview: boolean;
  visited: boolean;
  timeSpentSeconds: number;
}

export interface CategoryPerformance {
  sectionId: string;
  sectionName: string;
  category: string;
  totalQuestions: number;
  attempted: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  markedForReview: number;
  score: number;
  maxScore: number;
  accuracyPercent: number;
  timeSpentSeconds: number;
}

export interface AttemptSummary {
  totalQuestions: number;
  attempted: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  markedForReview: number;
  totalScore: number;
  maxScore: number;
  percentage: number;
  accuracyPercent: number;
  totalTimeSpentSeconds: number;
  categoryBreakdown: CategoryPerformance[];
}

export type AttemptStatus = 'in_progress' | 'paused' | 'submitted';

export interface MockAttempt {
  id: string;
  patternId: string;
  patternName: string;
  /** Optional label when generating multiple mock test sets (e.g., "Set #2") */
  testLabel?: string;
  status: AttemptStatus;
  startedAt: number;
  submittedAt?: number;
  totalDurationSeconds: number;
  remainingSeconds: number;
  currentQuestionIndex: number;
  allowMarkForReview: boolean;
  questions: AttemptQuestion[];
  summary?: AttemptSummary;
}

export interface CategoryStats {
  category: string;
  total: number;
  easy: number;
  medium: number;
  hard: number;
}

export interface ImportRowError {
  rowNumber: number;
  reason: string;
  rawPreview?: string;
}

export interface ImportPreviewResult {
  validQuestions: Omit<Question, 'id' | 'timesServed' | 'createdAt' | 'updatedAt'>[];
  errors: ImportRowError[];
  totalRows: number;
  duplicateCountInBatch: number;
}

export type QuestionPaletteStatus =
  | 'not_visited'
  | 'not_answered'
  | 'answered'
  | 'marked_review'
  | 'answered_marked_review';
