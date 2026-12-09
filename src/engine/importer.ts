import Papa from 'papaparse';
import type { Difficulty, ImportPreviewResult, ImportRowError, OptionIndex, Question } from '../types/exam';

type RawRow = Record<string, unknown>;

const FIELD_ALIASES: Record<string, string[]> = {
  questionText: ['question', 'questiontext', 'question_text', 'prompt', 'q', 'stem', 'title'],
  optionA: ['optiona', 'option_a', 'opta', 'opt_a', 'a', 'option1', 'option_1', 'choicea', 'choice_a'],
  optionB: ['optionb', 'option_b', 'optb', 'opt_b', 'b', 'option2', 'option_2', 'choiceb', 'choice_b'],
  optionC: ['optionc', 'option_c', 'optc', 'opt_c', 'c', 'option3', 'option_3', 'choicec', 'choice_c'],
  optionD: ['optiond', 'option_d', 'optd', 'opt_d', 'd', 'option4', 'option_4', 'choiced', 'choice_d'],
  answer: ['answer', 'correct', 'correctanswer', 'correct_answer', 'correctoption', 'correct_option', 'correctindex', 'correct_index', 'key', 'ans'],
  category: ['category', 'subject', 'section', 'topic', 'cat'],
  subtopic: ['subtopic', 'sub_topic', 'chapter', 'unit'],
  difficulty: ['difficulty', 'level', 'diff'],
  explanation: ['explanation', 'solution', 'rationale', 'exp', 'note', 'notes'],
  marks: ['marks', 'positive_marks', 'positivemarks', 'score', 'points'],
  negativeMarks: ['negativemarks', 'negative_marks', 'negmarks', 'neg_marks', 'penalty', 'deduction'],
  tags: ['tags', 'tag', 'keywords'],
};

function normalizeKey(key: string): string {
  return key.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function getFieldWithKey(
  row: RawRow,
  canonicalKey: keyof typeof FIELD_ALIASES,
): { key: string; value: unknown } | undefined {
  const aliases = FIELD_ALIASES[canonicalKey];
  const entries = Object.entries(row);
  for (const [rawKey, val] of entries) {
    const norm = normalizeKey(rawKey);
    const normNoUnderscore = norm.replace(/_/g, '');
    if (aliases.includes(norm) || aliases.includes(normNoUnderscore)) {
      return { key: normNoUnderscore, value: val };
    }
  }
  return undefined;
}

function getField(row: RawRow, canonicalKey: keyof typeof FIELD_ALIASES): unknown {
  return getFieldWithKey(row, canonicalKey)?.value;
}

function asTrimmedString(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function parseOptionalNumber(val: unknown): number | undefined {
  const str = asTrimmedString(val);
  if (!str) return undefined;
  const num = Number(str);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return num;
}

function parseDifficulty(val: unknown): Difficulty {
  const str = asTrimmedString(val).toLowerCase();
  if (str === 'easy' || str === 'e' || str === '1') return 'easy';
  if (str === 'hard' || str === 'h' || str === 'difficult' || str === '3') return 'hard';
  return 'medium';
}

export function parseAnswerIndex(
  rawAnswer: unknown,
  options: [string, string, string, string],
  preferZeroBased = false,
): OptionIndex | null {
  if (typeof rawAnswer === 'number') {
    if (!Number.isInteger(rawAnswer)) return null;
    if (preferZeroBased && rawAnswer >= 0 && rawAnswer <= 3) return rawAnswer as OptionIndex;
    if (rawAnswer >= 1 && rawAnswer <= 4) return (rawAnswer - 1) as OptionIndex;
    if (rawAnswer === 0) return 0;
    return null;
  }

  const str = asTrimmedString(rawAnswer);
  if (!str) return null;

  const upper = str.toUpperCase().replace(/^OPTION\s+/i, '').trim();
  if (upper === 'A') return 0;
  if (upper === 'B') return 1;
  if (upper === 'C') return 2;
  if (upper === 'D') return 3;

  if (preferZeroBased && (upper === '0' || upper === '1' || upper === '2' || upper === '3')) {
    return Number(upper) as OptionIndex;
  }

  if (upper === '1') return 0;
  if (upper === '2') return 1;
  if (upper === '3') return 2;
  if (upper === '4') return 3;
  if (upper === '0') return 0;

  // Exact text match against one of the 4 options (case-insensitive)
  const lower = str.toLowerCase();
  const matchedIdx = options.findIndex((opt) => opt.trim().toLowerCase() === lower);
  if (matchedIdx >= 0 && matchedIdx <= 3) {
    return matchedIdx as OptionIndex;
  }

  return null;
}

function parseRawRows(rows: RawRow[]): ImportPreviewResult {
  const validQuestions: ImportPreviewResult['validQuestions'] = [];
  const errors: ImportRowError[] = [];
  const seenSignatures = new Set<string>();
  let duplicateCountInBatch = 0;

  rows.forEach((row, idx) => {
    const rowNumber = idx + 1;
    const questionText = asTrimmedString(getField(row, 'questionText'));

    // Handle array-based options in JSON: { options: ["...", "...", "...", "..."] }
    let optA = asTrimmedString(getField(row, 'optionA'));
    let optB = asTrimmedString(getField(row, 'optionB'));
    let optC = asTrimmedString(getField(row, 'optionC'));
    let optD = asTrimmedString(getField(row, 'optionD'));

    if ((!optA || !optB || !optC || !optD) && Array.isArray(row.options) && row.options.length >= 4) {
      optA = asTrimmedString(row.options[0]);
      optB = asTrimmedString(row.options[1]);
      optC = asTrimmedString(row.options[2]);
      optD = asTrimmedString(row.options[3]);
    }

    if (!questionText) {
      errors.push({ rowNumber, reason: 'Missing question text.' });
      return;
    }

    if (!optA || !optB || !optC || !optD) {
      errors.push({
        rowNumber,
        reason: 'All 4 options (A, B, C, D) are required.',
        rawPreview: questionText.slice(0, 60),
      });
      return;
    }

    const options: [string, string, string, string] = [optA, optB, optC, optD];
    const ansField = getFieldWithKey(row, 'answer');
    const rawAns = ansField?.value;
    const preferZeroBased = ansField?.key === 'correctindex';
    const correctIndex = parseAnswerIndex(rawAns, options, preferZeroBased);

    if (correctIndex === null) {
      errors.push({
        rowNumber,
        reason: `Invalid answer key "${asTrimmedString(rawAns)}". Expected A/B/C/D, 1-4, 0-3, or exact option text.`,
        rawPreview: questionText.slice(0, 60),
      });
      return;
    }

    const category = asTrimmedString(getField(row, 'category')) || 'General';
    const subtopic = asTrimmedString(getField(row, 'subtopic')) || undefined;
    const difficulty = parseDifficulty(getField(row, 'difficulty'));
    const explanation = asTrimmedString(getField(row, 'explanation')) || undefined;
    const marks = parseOptionalNumber(getField(row, 'marks'));
    const negativeMarks = parseOptionalNumber(getField(row, 'negativeMarks'));

    const rawTags = getField(row, 'tags');
    const tags = Array.isArray(rawTags)
      ? rawTags.map((t) => asTrimmedString(t)).filter(Boolean)
      : asTrimmedString(rawTags)
          .split(/[;|,]/)
          .map((t) => t.trim())
          .filter(Boolean);

    const signature = `${category.toLowerCase()}::${questionText.toLowerCase()}`;
    if (seenSignatures.has(signature)) {
      duplicateCountInBatch += 1;
      return;
    }
    seenSignatures.add(signature);

    validQuestions.push({
      questionText,
      options,
      correctIndex,
      category,
      subtopic,
      difficulty,
      explanation,
      marks,
      negativeMarks,
      tags: tags.length > 0 ? tags : undefined,
    });
  });

  return {
    validQuestions,
    errors,
    totalRows: rows.length,
    duplicateCountInBatch,
  };
}

export function parseCsvQuestions(csvContent: string): ImportPreviewResult {
  const parsed = Papa.parse<RawRow>(csvContent.trim(), {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim(),
  });

  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    return {
      validQuestions: [],
      errors: parsed.errors.map((e) => ({
        rowNumber: (e.row ?? 0) + 1,
        reason: e.message,
      })),
      totalRows: 0,
      duplicateCountInBatch: 0,
    };
  }

  return parseRawRows(parsed.data);
}

export function parseJsonQuestions(jsonContent: string): ImportPreviewResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonContent);
  } catch (err) {
    return {
      validQuestions: [],
      errors: [{ rowNumber: 1, reason: `Invalid JSON: ${(err as Error).message}` }],
      totalRows: 0,
      duplicateCountInBatch: 0,
    };
  }

  let rows: RawRow[];
  if (Array.isArray(parsed)) {
    rows = parsed as RawRow[];
  } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { questions?: unknown }).questions)) {
    rows = (parsed as { questions: RawRow[] }).questions;
  } else {
    return {
      validQuestions: [],
      errors: [{ rowNumber: 1, reason: 'JSON must be an array of question objects or { "questions": [...] }.' }],
      totalRows: 0,
      duplicateCountInBatch: 0,
    };
  }

  return parseRawRows(rows);
}

export function hydrateImportedQuestions(
  valid: ImportPreviewResult['validQuestions'],
  now = Date.now(),
): Question[] {
  return valid.map((item) => ({
    ...item,
    id: crypto.randomUUID(),
    timesServed: 0,
    createdAt: now,
    updatedAt: now,
  }));
}

export type ImportCategoryMode = 'from_file' | 'force_category' | 'filter_category';

export interface PrepareImportOptions {
  mode: ImportCategoryMode;
  targetCategory?: string;
  skipExistingDuplicates: boolean;
}

export interface PreparedImportBatch {
  readyToInsert: ImportPreviewResult['validQuestions'];
  skippedExistingDuplicates: number;
  skippedBatchDuplicatesAfterRetarget: number;
  filteredOutByCategory: number;
  effectiveCategoryLabel: string;
}

export function prepareImportBatch(
  parsedValid: ImportPreviewResult['validQuestions'],
  existingBank: readonly Question[],
  options: PrepareImportOptions,
): PreparedImportBatch {
  const target = options.targetCategory?.trim() ?? '';
  let filteredOutByCategory = 0;

  // 1. Apply category mode
  let mapped: ImportPreviewResult['validQuestions'];
  if (options.mode === 'force_category' && target) {
    mapped = parsedValid.map((q) => ({ ...q, category: target }));
  } else if (options.mode === 'filter_category' && target) {
    const targetLower = target.toLowerCase();
    mapped = [];
    for (const q of parsedValid) {
      if (q.category.trim().toLowerCase() === targetLower) {
        mapped.push({ ...q, category: target });
      } else {
        filteredOutByCategory += 1;
      }
    }
  } else {
    mapped = parsedValid;
  }

  // 2. Re-deduplicate within the batch in case force_category merged rows into one category
  const seenInBatch = new Set<string>();
  const dedupedBatch: ImportPreviewResult['validQuestions'] = [];
  let skippedBatchDuplicatesAfterRetarget = 0;

  for (const q of mapped) {
    const sig = `${q.category.trim().toLowerCase()}::${q.questionText.trim().toLowerCase()}`;
    if (seenInBatch.has(sig)) {
      skippedBatchDuplicatesAfterRetarget += 1;
      continue;
    }
    seenInBatch.add(sig);
    dedupedBatch.push(q);
  }

  // 3. Optionally skip questions already stored in IndexedDB for that category
  let skippedExistingDuplicates = 0;
  let readyToInsert = dedupedBatch;

  if (options.skipExistingDuplicates && existingBank.length > 0) {
    const existingSigs = new Set<string>();
    for (const q of existingBank) {
      existingSigs.add(`${q.category.trim().toLowerCase()}::${q.questionText.trim().toLowerCase()}`);
    }
    readyToInsert = [];
    for (const q of dedupedBatch) {
      const sig = `${q.category.trim().toLowerCase()}::${q.questionText.trim().toLowerCase()}`;
      if (existingSigs.has(sig)) {
        skippedExistingDuplicates += 1;
      } else {
        readyToInsert.push(q);
      }
    }
  }

  const effectiveCategoryLabel =
    options.mode !== 'from_file' && target ? target : 'File Categories';

  return {
    readyToInsert,
    skippedExistingDuplicates,
    skippedBatchDuplicatesAfterRetarget,
    filteredOutByCategory,
    effectiveCategoryLabel,
  };
}

export function questionsToCsv(questions: Question[]): string {
  const letters = ['A', 'B', 'C', 'D'] as const;
  const rows = questions.map((q) => ({
    question: q.questionText,
    optionA: q.options[0],
    optionB: q.options[1],
    optionC: q.options[2],
    optionD: q.options[3],
    answer: letters[q.correctIndex],
    category: q.category,
    subtopic: q.subtopic ?? '',
    difficulty: q.difficulty,
    explanation: q.explanation ?? '',
    marks: q.marks ?? '',
    negativeMarks: q.negativeMarks ?? '',
    tags: q.tags?.join(';') ?? '',
  }));
  return Papa.unparse(rows);
}

export const SAMPLE_CSV_TEMPLATE = `question,optionA,optionB,optionC,optionD,answer,category,difficulty,explanation,marks,negativeMarks
"What is the time complexity of binary search on a sorted array of size n?","O(n)","O(log n)","O(n log n)","O(1)","B","Computer Science","easy","Binary search halves the search interval in each step.",2,0.5
"If 3x + 7 = 22, what is the value of 2x - 1?","7","9","10","11","B","Quantitative Aptitude","easy","3x = 15 so x = 5; 2(5) - 1 = 9.",2,0.5`;

export const SAMPLE_JSON_TEMPLATE = JSON.stringify(
  [
    {
      question: 'Which HTTP status code indicates that a resource was successfully created?',
      options: ['200 OK', '201 Created', '204 No Content', '400 Bad Request'],
      answer: 'B',
      category: 'Computer Science',
      difficulty: 'easy',
      explanation: '201 Created indicates the request succeeded and led to the creation of a resource.',
      marks: 2,
      negativeMarks: 0.5,
    },
  ],
  null,
  2,
);
