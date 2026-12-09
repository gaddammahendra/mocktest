import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  MockCraftDB,
  bulkInsertQuestions,
  exportFullDatabase,
  getCategoryStats,
  importFullDatabase,
} from '../../db/database';
import { buildSampleDataset } from '../../data/sampleData';

describe('IndexedDB Persistence & Sample Dataset', () => {
  it('bulk inserts sample questions, computes category stats, and round-trips backup', async () => {
    const testDb = new MockCraftDB(`MockCraftTest_${Date.now()}`);
    const { questions, patterns } = buildSampleDataset();

    expect(questions.length).toBe(60);
    expect(patterns.length).toBe(2);

    const inserted = await bulkInsertQuestions(questions, 25, undefined, testDb);
    expect(inserted).toBe(60);

    await testDb.examPatterns.bulkPut(patterns);

    const stats = await getCategoryStats(testDb);
    expect(stats).toHaveLength(4);
    expect(stats.every((s) => s.total === 15)).toBe(true);

    const backup = await exportFullDatabase(testDb);
    expect(backup.questions).toHaveLength(60);
    expect(backup.examPatterns).toHaveLength(2);

    const restoreDb = new MockCraftDB(`MockCraftRestore_${Date.now()}`);
    const restored = await importFullDatabase(backup, 'replace', restoreDb);
    expect(restored.questions).toBe(60);
    expect(restored.examPatterns).toBe(2);

    await testDb.delete();
    await restoreDb.delete();
  });
});
