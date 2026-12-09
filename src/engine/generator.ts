import type {
  AttemptQuestion,
  ExamPattern,
  MockAttempt,
  OptionIndex,
  Question,
  SectionRule,
} from '../types/exam';

export interface SectionReadiness {
  sectionId: string;
  sectionName: string;
  category: string;
  requested: number;
  available: number;
  isReady: boolean;
  shortfall: number;
}

export interface PatternReadinessReport {
  isReady: boolean;
  totalRequested: number;
  totalAvailableAcrossSections: number;
  sections: SectionReadiness[];
}

/**
 * Fisher-Yates in-place shuffle returning a shallow copy.
 */
export function shuffleArray<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Shuffles the 4 options of a question and returns the new options tuple
 * alongside the remapped correctIndex.
 */
export function shuffleQuestionOptions(
  options: [string, string, string, string],
  correctIndex: OptionIndex,
  rng: () => number = Math.random,
): { options: [string, string, string, string]; correctIndex: OptionIndex } {
  const tagged = options.map((text, idx) => ({ text, isCorrect: idx === correctIndex }));
  const shuffled = shuffleArray(tagged, rng);
  const newCorrectIdx = shuffled.findIndex((item) => item.isCorrect) as OptionIndex;
  return {
    options: [shuffled[0].text, shuffled[1].text, shuffled[2].text, shuffled[3].text],
    correctIndex: newCorrectIdx,
  };
}

/**
 * Selects `count` random questions from `pool`.
 * When `avoidRecentRepeats` is true, groups questions by `timesServed` ascending,
 * shuffles randomly within each tier, and fills from the least-served tiers first.
 */
export function selectRandomQuestions(
  pool: readonly Question[],
  count: number,
  options: {
    avoidRecentRepeats: boolean;
    excludeIds?: Set<string>;
    rng?: () => number;
  },
): Question[] {
  const rng = options.rng ?? Math.random;
  const filtered = options.excludeIds ? pool.filter((q) => !options.excludeIds!.has(q.id)) : [...pool];

  if (filtered.length <= count) {
    return shuffleArray(filtered, rng);
  }

  if (!options.avoidRecentRepeats) {
    return shuffleArray(filtered, rng).slice(0, count);
  }

  // Group by timesServed ascending so unseen questions (0) come first, randomized within each tier
  const tierMap = new Map<number, Question[]>();
  for (const q of filtered) {
    const served = q.timesServed ?? 0;
    const bucket = tierMap.get(served);
    if (bucket) {
      bucket.push(q);
    } else {
      tierMap.set(served, [q]);
    }
  }

  const sortedTiers = Array.from(tierMap.keys()).sort((a, b) => a - b);
  const selected: Question[] = [];
  for (const tier of sortedTiers) {
    if (selected.length >= count) break;
    const shuffledTier = shuffleArray(tierMap.get(tier)!, rng);
    const needed = count - selected.length;
    selected.push(...shuffledTier.slice(0, needed));
  }

  return selected;
}

export function evaluatePatternReadiness(
  pattern: ExamPattern,
  allQuestions: readonly Question[],
): PatternReadinessReport {
  const countByCategory = new Map<string, number>();
  for (const q of allQuestions) {
    countByCategory.set(q.category, (countByCategory.get(q.category) ?? 0) + 1);
  }

  // Account for multiple sections targeting the same category in one exam
  const remainingByCategory = new Map(countByCategory);
  let remainingAll = allQuestions.length;

  const sections: SectionReadiness[] = pattern.sections.map((sec) => {
    const available =
      sec.category === '__ALL__' ? remainingAll : remainingByCategory.get(sec.category) ?? 0;
    const shortfall = Math.max(0, sec.questionCount - available);

    if (sec.category === '__ALL__') {
      remainingAll = Math.max(0, remainingAll - sec.questionCount);
    } else {
      const used = Math.min(available, sec.questionCount);
      remainingByCategory.set(sec.category, available - used);
      remainingAll = Math.max(0, remainingAll - used);
    }

    return {
      sectionId: sec.id,
      sectionName: sec.name,
      category: sec.category,
      requested: sec.questionCount,
      available,
      isReady: shortfall === 0 && sec.questionCount > 0,
      shortfall,
    };
  });

  const totalRequested = pattern.sections.reduce((sum, s) => sum + s.questionCount, 0);
  const totalAvailableAcrossSections = sections.reduce(
    (sum, s) => sum + Math.min(s.requested, s.available),
    0,
  );

  return {
    isReady: totalRequested > 0 && sections.every((s) => s.isReady),
    totalRequested,
    totalAvailableAcrossSections,
    sections,
  };
}

function buildAttemptQuestion(
  q: Question,
  section: SectionRule,
  pattern: ExamPattern,
  rng: () => number,
): AttemptQuestion {
  const { options, correctIndex } = pattern.shuffleOptions
    ? shuffleQuestionOptions(q.options, q.correctIndex, rng)
    : { options: [...q.options] as [string, string, string, string], correctIndex: q.correctIndex };

  const marks = q.marks ?? section.marksPerQuestion ?? pattern.defaultMarksPerQuestion;
  const negativeMarks = q.negativeMarks ?? section.negativeMarks ?? pattern.defaultNegativeMarks;

  return {
    questionId: q.id,
    sectionId: section.id,
    sectionName: section.name,
    category: q.category,
    difficulty: q.difficulty,
    questionText: q.questionText,
    options,
    correctIndex,
    explanation: q.explanation,
    marks,
    negativeMarks,
    selectedIndex: null,
    markedForReview: false,
    visited: false,
    timeSpentSeconds: 0,
  };
}

export interface GenerateMockOptions {
  testLabel?: string;
  rng?: () => number;
  /** Optional IDs to avoid (used when generating batches of multiple mock tests at once) */
  preferExcludeIds?: Set<string>;
}

/**
 * Generates a single randomized MockAttempt strictly adhering to the ExamPattern's
 * category weightage, timing, negative marking, and shuffle rules.
 */
export function generateMockAttempt(
  pattern: ExamPattern,
  questionBank: readonly Question[],
  options: GenerateMockOptions = {},
): { attempt: MockAttempt; selectedQuestionIds: string[] } {
  const rng = options.rng ?? Math.random;
  const usedInThisAttempt = new Set<string>();
  const attemptQuestions: AttemptQuestion[] = [];

  for (const section of pattern.sections) {
    if (section.questionCount <= 0) continue;

    const categoryPool =
      section.category === '__ALL__'
        ? questionBank.filter((q) => !usedInThisAttempt.has(q.id))
        : questionBank.filter((q) => q.category === section.category && !usedInThisAttempt.has(q.id));

    if (categoryPool.length < section.questionCount) {
      throw new Error(
        `Insufficient questions in category "${section.category === '__ALL__' ? 'All Categories' : section.category}" for section "${section.name}": need ${section.questionCount}, found ${categoryPool.length}.`,
      );
    }

    // First try excluding questions already used in sibling generated sets (if generating multiple mocks at once)
    let picked: Question[] = [];
    if (options.preferExcludeIds && options.preferExcludeIds.size > 0) {
      const freshPool = categoryPool.filter((q) => !options.preferExcludeIds!.has(q.id));
      if (freshPool.length >= section.questionCount) {
        picked = selectRandomQuestions(freshPool, section.questionCount, {
          avoidRecentRepeats: pattern.avoidRecentRepeats,
          rng,
        });
      } else {
        // Take all non-overlapping first, then fill remainder from the category pool
        const restNeeded = section.questionCount - freshPool.length;
        const freshIds = new Set(freshPool.map((q) => q.id));
        const fallbackPool = categoryPool.filter((q) => !freshIds.has(q.id));
        const remainder = selectRandomQuestions(fallbackPool, restNeeded, {
          avoidRecentRepeats: pattern.avoidRecentRepeats,
          rng,
        });
        picked = [...freshPool, ...remainder];
      }
    } else {
      picked = selectRandomQuestions(categoryPool, section.questionCount, {
        avoidRecentRepeats: pattern.avoidRecentRepeats,
        rng,
      });
    }

    if (pattern.shuffleQuestionsWithinSection) {
      picked = shuffleArray(picked, rng);
    }

    for (const q of picked) {
      usedInThisAttempt.add(q.id);
      attemptQuestions.push(buildAttemptQuestion(q, section, pattern, rng));
    }
  }

  if (attemptQuestions.length > 0) {
    attemptQuestions[0].visited = true;
  }

  const totalDurationSeconds = Math.max(60, Math.round(pattern.durationMinutes * 60));
  const now = Date.now();

  const attempt: MockAttempt = {
    id: crypto.randomUUID(),
    patternId: pattern.id,
    patternName: pattern.name,
    testLabel: options.testLabel,
    status: 'in_progress',
    startedAt: now,
    totalDurationSeconds,
    remainingSeconds: totalDurationSeconds,
    currentQuestionIndex: 0,
    allowMarkForReview: pattern.allowMarkForReview,
    questions: attemptQuestions,
  };

  return {
    attempt,
    selectedQuestionIds: Array.from(usedInThisAttempt),
  };
}

/**
 * Generates N distinct mock test sets from a single ExamPattern, minimizing question overlap
 * across sets until the question bank is exhausted.
 */
export function generateMultipleMockAttempts(
  pattern: ExamPattern,
  questionBank: readonly Question[],
  count: number,
  rng: () => number = Math.random,
): { attempts: MockAttempt[]; allSelectedIds: string[] } {
  const attempts: MockAttempt[] = [];
  const usedAcrossBatch = new Set<string>();

  for (let i = 0; i < count; i++) {
    const { attempt, selectedQuestionIds } = generateMockAttempt(pattern, questionBank, {
      testLabel: `Mock Set #${i + 1}`,
      rng,
      preferExcludeIds: usedAcrossBatch,
    });
    // Mark later sets as paused until the user opens them
    if (i > 0) {
      attempt.status = 'paused';
    }
    attempts.push(attempt);
    selectedQuestionIds.forEach((id) => usedAcrossBatch.add(id));
  }

  return { attempts, allSelectedIds: Array.from(usedAcrossBatch) };
}
