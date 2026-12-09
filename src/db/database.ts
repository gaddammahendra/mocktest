import Dexie, { type Table } from 'dexie';
import type { CategoryStats, ExamPattern, MockAttempt, Question } from '../types/exam';

export class MockCraftDB extends Dexie {
  questions!: Table<Question, string>;
  examPatterns!: Table<ExamPattern, string>;
  attempts!: Table<MockAttempt, string>;

  constructor(dbName = 'MockCraftDB') {
    super(dbName);
    this.version(1).stores({
      questions: 'id, category, difficulty, timesServed, createdAt, [category+difficulty]',
      examPatterns: 'id, name, createdAt, updatedAt',
      attempts: 'id, patternId, status, startedAt, submittedAt',
    });
  }
}

export const db = new MockCraftDB();

/**
 * Inserts questions in chunks so bulk imports of 10,000+ MCQs
 * do not freeze the browser UI or overwhelm a single transaction.
 */
export async function bulkInsertQuestions(
  items: Question[],
  chunkSize = 1000,
  onProgress?: (inserted: number, total: number) => void,
  database: MockCraftDB = db,
): Promise<number> {
  let inserted = 0;
  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    await database.questions.bulkPut(chunk);
    inserted += chunk.length;
    onProgress?.(inserted, items.length);
    // Yield to the main thread between chunks for smooth UI updates
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return inserted;
}

/**
 * Aggregates question counts by category and difficulty using cursor iteration
 * to keep memory usage low even with tens of thousands of questions.
 */
export async function getCategoryStats(database: MockCraftDB = db): Promise<CategoryStats[]> {
  const map = new Map<string, CategoryStats>();
  await database.questions.each((q) => {
    const existing = map.get(q.category) ?? {
      category: q.category,
      total: 0,
      easy: 0,
      medium: 0,
      hard: 0,
    };
    existing.total += 1;
    existing[q.difficulty] += 1;
    map.set(q.category, existing);
  });

  return Array.from(map.values()).sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));
}

export interface FullBackupPayload {
  version: 1;
  exportedAt: number;
  questions: Question[];
  examPatterns: ExamPattern[];
  attempts: MockAttempt[];
}

export async function exportFullDatabase(database: MockCraftDB = db): Promise<FullBackupPayload> {
  const [questions, examPatterns, attempts] = await Promise.all([
    database.questions.toArray(),
    database.examPatterns.toArray(),
    database.attempts.toArray(),
  ]);
  return {
    version: 1,
    exportedAt: Date.now(),
    questions,
    examPatterns,
    attempts,
  };
}

export async function importFullDatabase(
  payload: FullBackupPayload,
  mode: 'merge' | 'replace' = 'merge',
  database: MockCraftDB = db,
): Promise<{ questions: number; examPatterns: number; attempts: number }> {
  if (payload.version !== 1 || !Array.isArray(payload.questions)) {
    throw new Error('Invalid MockCraft backup file.');
  }

  if (mode === 'replace') {
    await database.transaction('rw', database.questions, database.examPatterns, database.attempts, async () => {
      await database.questions.clear();
      await database.examPatterns.clear();
      await database.attempts.clear();
    });
  }

  await bulkInsertQuestions(payload.questions, 1000, undefined, database);
  if (Array.isArray(payload.examPatterns) && payload.examPatterns.length > 0) {
    await database.examPatterns.bulkPut(payload.examPatterns);
  }
  if (Array.isArray(payload.attempts) && payload.attempts.length > 0) {
    await database.attempts.bulkPut(payload.attempts);
  }

  return {
    questions: payload.questions.length,
    examPatterns: payload.examPatterns?.length ?? 0,
    attempts: payload.attempts?.length ?? 0,
  };
}
