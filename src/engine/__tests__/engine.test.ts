import { describe, expect, it } from 'vitest';
import {
  parseCsvQuestions,
  parseJsonQuestions,
  hydrateImportedQuestions,
  prepareImportBatch,
} from '../importer';
import {
  evaluatePatternReadiness,
  generateMockAttempt,
  generateMultipleMockAttempts,
  shuffleQuestionOptions,
} from '../generator';
import { computeAttemptSummary, getQuestionPaletteStatus } from '../scorer';
import type { ExamPattern, Question } from '../../types/exam';

function makeQuestion(id: string, category: string, timesServed = 0): Question {
  return {
    id,
    questionText: `Question ${id} in ${category}?`,
    options: ['Opt A', 'Opt B', 'Opt C', 'Opt D'],
    correctIndex: 1,
    category,
    difficulty: 'medium',
    timesServed,
    createdAt: 1000,
    updatedAt: 1000,
  };
}

describe('MCQ Importer', () => {
  it('parses CSV with flexible column aliases and mixed answer formats', () => {
    const csv = `question_text,opt_a,opt_b,opt_c,opt_d,correct_option,subject,level,marks,neg_marks
"Capital of France?","Berlin","Paris","Rome","Madrid","B","Geography","easy",2,0.5
"2 + 3 = ?","4","5","6","7","5","Math","easy",1,0.25
"Invalid row missing opt D","1","2","3","","A","Math","easy",1,0`;

    const res = parseCsvQuestions(csv);
    expect(res.validQuestions).toHaveLength(2);
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0].rowNumber).toBe(3);

    expect(res.validQuestions[0].correctIndex).toBe(1);
    expect(res.validQuestions[0].category).toBe('Geography');
    expect(res.validQuestions[0].marks).toBe(2);
    expect(res.validQuestions[0].negativeMarks).toBe(0.5);

    // Matched by exact option text "5"
    expect(res.validQuestions[1].correctIndex).toBe(1);
  });

  it('parses JSON array with options[] and skips batch duplicates', () => {
    const json = JSON.stringify([
      {
        question: 'What is 10 * 2?',
        options: ['10', '20', '30', '40'],
        answer: 2, // 1-indexed -> B -> index 1
        category: 'Math',
      },
      {
        question: 'What is 10 * 2?',
        options: ['10', '20', '30', '40'],
        answer: 'B',
        category: 'Math',
      },
    ]);

    const res = parseJsonQuestions(json);
    expect(res.validQuestions).toHaveLength(1);
    expect(res.duplicateCountInBatch).toBe(1);
    expect(res.validQuestions[0].correctIndex).toBe(1);

    const hydrated = hydrateImportedQuestions(res.validQuestions);
    expect(hydrated[0].id).toBeTruthy();
    expect(hydrated[0].timesServed).toBe(0);
  });

  it('targets a specific category repeatedly and skips existing duplicates', () => {
    const csv = `question,optionA,optionB,optionC,optionD,answer,category
"What is feedback?","Response","Noise","Channel","Barrier","A","Other"
"What is encoding?","Decoding","Converting thought into symbols","Listening","Silence","B","Other"`;

    const parsed = parseCsvQuestions(csv);
    const existingBank: Question[] = [
      {
        id: 'existing-1',
        questionText: 'What is feedback?',
        options: ['Response', 'Noise', 'Channel', 'Barrier'],
        correctIndex: 0,
        category: 'Communication',
        difficulty: 'medium',
        timesServed: 0,
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    // Force all rows into "Communication" and skip existing duplicate
    const forced = prepareImportBatch(parsed.validQuestions, existingBank, {
      mode: 'force_category',
      targetCategory: 'Communication',
      skipExistingDuplicates: true,
    });
    expect(forced.readyToInsert).toHaveLength(1);
    expect(forced.readyToInsert[0].category).toBe('Communication');
    expect(forced.readyToInsert[0].questionText).toBe('What is encoding?');
    expect(forced.skippedExistingDuplicates).toBe(1);

    // Filter mode on a multi-category file keeps only matching rows
    const filtered = prepareImportBatch(parsed.validQuestions, existingBank, {
      mode: 'filter_category',
      targetCategory: 'Communication',
      skipExistingDuplicates: true,
    });
    expect(filtered.readyToInsert).toHaveLength(0);
    expect(filtered.filteredOutByCategory).toBe(2);
  });
});

describe('Random Mock Test Generator', () => {
  const bank: Question[] = [
    ...Array.from({ length: 10 }, (_, i) => makeQuestion(`m-${i}`, 'Math', i < 5 ? 0 : 3)),
    ...Array.from({ length: 10 }, (_, i) => makeQuestion(`s-${i}`, 'Science', 0)),
  ];

  const pattern: ExamPattern = {
    id: 'pat-1',
    name: 'Test Pattern',
    durationMinutes: 30,
    defaultMarksPerQuestion: 2,
    defaultNegativeMarks: 0.5,
    shuffleQuestionsWithinSection: true,
    shuffleOptions: true,
    avoidRecentRepeats: true,
    allowMarkForReview: true,
    sections: [
      { id: 'sec-m', name: 'Math', category: 'Math', questionCount: 5, marksPerQuestion: 4, negativeMarks: 1 },
      { id: 'sec-s', name: 'Science', category: 'Science', questionCount: 5 },
    ],
    createdAt: 1000,
    updatedAt: 1000,
  };

  it('validates readiness accurately', () => {
    const readiness = evaluatePatternReadiness(pattern, bank);
    expect(readiness.isReady).toBe(true);
    expect(readiness.totalRequested).toBe(10);

    const oversized: ExamPattern = {
      ...pattern,
      sections: [{ id: 'sec-m', name: 'Math', category: 'Math', questionCount: 15 }],
    };
    const bad = evaluatePatternReadiness(oversized, bank);
    expect(bad.isReady).toBe(false);
    expect(bad.sections[0].shortfall).toBe(5);
  });

  it('respects category weightage, custom section marks, and unseen priority', () => {
    const { attempt, selectedQuestionIds } = generateMockAttempt(pattern, bank);
    expect(attempt.questions).toHaveLength(10);
    expect(selectedQuestionIds).toHaveLength(10);

    const mathQs = attempt.questions.filter((q) => q.category === 'Math');
    const sciQs = attempt.questions.filter((q) => q.category === 'Science');
    expect(mathQs).toHaveLength(5);
    expect(sciQs).toHaveLength(5);

    // Should have picked the 5 unseen Math questions (m-0..m-4) before timesServed=3
    expect(mathQs.every((q) => Number(q.questionId.split('-')[1]) < 5)).toBe(true);

    // Custom section marks vs pattern default marks
    expect(mathQs[0].marks).toBe(4);
    expect(mathQs[0].negativeMarks).toBe(1);
    expect(sciQs[0].marks).toBe(2);
    expect(sciQs[0].negativeMarks).toBe(0.5);
  });

  it('preserves correct answer text when shuffling options', () => {
    const { options, correctIndex } = shuffleQuestionOptions(['Wrong1', 'Right', 'Wrong2', 'Wrong3'], 1);
    expect(options[correctIndex]).toBe('Right');
  });

  it('generates multiple non-overlapping mock sets when bank size allows', () => {
    const { attempts } = generateMultipleMockAttempts(pattern, bank, 2);
    expect(attempts).toHaveLength(2);
    const set1Ids = new Set(attempts[0].questions.map((q) => q.questionId));
    const set2Ids = new Set(attempts[1].questions.map((q) => q.questionId));
    const overlap = [...set1Ids].filter((id) => set2Ids.has(id));
    expect(overlap).toHaveLength(0);
  });
});

describe('Scorer & Mark-for-Review Status', () => {
  it('computes net score with negative marking and answered+marked evaluation', () => {
    const bank: Question[] = [
      makeQuestion('q1', 'Math'),
      makeQuestion('q2', 'Math'),
      makeQuestion('q3', 'Science'),
      makeQuestion('q4', 'Science'),
    ];
    const pattern: ExamPattern = {
      id: 'p',
      name: 'Scoring Test',
      durationMinutes: 10,
      defaultMarksPerQuestion: 2,
      defaultNegativeMarks: 0.5,
      shuffleQuestionsWithinSection: false,
      shuffleOptions: false,
      avoidRecentRepeats: false,
      allowMarkForReview: true,
      sections: [
        { id: 's1', name: 'Math', category: 'Math', questionCount: 2 },
        { id: 's2', name: 'Science', category: 'Science', questionCount: 2 },
      ],
      createdAt: 1,
      updatedAt: 1,
    };

    const { attempt } = generateMockAttempt(pattern, bank);
    // q1: correct + marked for review -> should be evaluated (+2)
    attempt.questions[0].selectedIndex = attempt.questions[0].correctIndex;
    attempt.questions[0].markedForReview = true;
    // q2: wrong -> -0.5
    attempt.questions[1].selectedIndex = ((attempt.questions[1].correctIndex + 1) % 4) as 0 | 1 | 2 | 3;
    // q3: marked for review WITHOUT answer -> 0
    attempt.questions[2].markedForReview = true;
    // q4: not visited -> 0

    expect(getQuestionPaletteStatus(attempt.questions[0])).toBe('answered_marked_review');
    expect(getQuestionPaletteStatus(attempt.questions[2])).toBe('marked_review');
    expect(getQuestionPaletteStatus(attempt.questions[3])).toBe('not_visited');

    const summary = computeAttemptSummary(attempt.questions);
    expect(summary.totalScore).toBe(1.5);
    expect(summary.maxScore).toBe(8);
    expect(summary.correct).toBe(1);
    expect(summary.incorrect).toBe(1);
    expect(summary.unattempted).toBe(2);
    expect(summary.accuracyPercent).toBe(50);
    expect(summary.categoryBreakdown).toHaveLength(2);
  });
});
