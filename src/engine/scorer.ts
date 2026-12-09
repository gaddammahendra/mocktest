import type {
  AttemptQuestion,
  AttemptSummary,
  CategoryPerformance,
  QuestionPaletteStatus,
} from '../types/exam';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function getQuestionPaletteStatus(q: AttemptQuestion): QuestionPaletteStatus {
  const hasAnswer = q.selectedIndex !== null;
  if (hasAnswer && q.markedForReview) return 'answered_marked_review';
  if (hasAnswer) return 'answered';
  if (q.markedForReview) return 'marked_review';
  if (q.visited) return 'not_answered';
  return 'not_visited';
}

export function scoreAttemptQuestion(q: AttemptQuestion): {
  outcome: 'correct' | 'incorrect' | 'unattempted';
  delta: number;
} {
  if (q.selectedIndex === null) {
    return { outcome: 'unattempted', delta: 0 };
  }
  if (q.selectedIndex === q.correctIndex) {
    return { outcome: 'correct', delta: q.marks };
  }
  return { outcome: 'incorrect', delta: -Math.abs(q.negativeMarks) };
}

export function computeAttemptSummary(questions: readonly AttemptQuestion[]): AttemptSummary {
  let attempted = 0;
  let correct = 0;
  let incorrect = 0;
  let unattempted = 0;
  let markedForReview = 0;
  let totalScore = 0;
  let maxScore = 0;
  let totalTimeSpentSeconds = 0;

  const sectionOrder: string[] = [];
  const sectionMap = new Map<string, CategoryPerformance>();

  for (const q of questions) {
    if (!sectionMap.has(q.sectionId)) {
      sectionOrder.push(q.sectionId);
      sectionMap.set(q.sectionId, {
        sectionId: q.sectionId,
        sectionName: q.sectionName,
        category: q.category,
        totalQuestions: 0,
        attempted: 0,
        correct: 0,
        incorrect: 0,
        unattempted: 0,
        markedForReview: 0,
        score: 0,
        maxScore: 0,
        accuracyPercent: 0,
        timeSpentSeconds: 0,
      });
    }

    const sec = sectionMap.get(q.sectionId)!;
    const { outcome, delta } = scoreAttemptQuestion(q);

    sec.totalQuestions += 1;
    sec.maxScore = round2(sec.maxScore + q.marks);
    sec.score = round2(sec.score + delta);
    sec.timeSpentSeconds += q.timeSpentSeconds;

    maxScore = round2(maxScore + q.marks);
    totalScore = round2(totalScore + delta);
    totalTimeSpentSeconds += q.timeSpentSeconds;

    if (q.markedForReview) {
      markedForReview += 1;
      sec.markedForReview += 1;
    }

    if (outcome === 'correct') {
      attempted += 1;
      correct += 1;
      sec.attempted += 1;
      sec.correct += 1;
    } else if (outcome === 'incorrect') {
      attempted += 1;
      incorrect += 1;
      sec.attempted += 1;
      sec.incorrect += 1;
    } else {
      unattempted += 1;
      sec.unattempted += 1;
    }
  }

  const categoryBreakdown = sectionOrder.map((id) => {
    const sec = sectionMap.get(id)!;
    sec.accuracyPercent = sec.attempted > 0 ? round2((sec.correct / sec.attempted) * 100) : 0;
    return sec;
  });

  const percentage = maxScore > 0 ? round2((totalScore / maxScore) * 100) : 0;
  const accuracyPercent = attempted > 0 ? round2((correct / attempted) * 100) : 0;

  return {
    totalQuestions: questions.length,
    attempted,
    correct,
    incorrect,
    unattempted,
    markedForReview,
    totalScore,
    maxScore,
    percentage,
    accuracyPercent,
    totalTimeSpentSeconds,
    categoryBreakdown,
  };
}

export function formatDuration(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}
