import { useCallback, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  bulkInsertQuestions,
  db,
  exportFullDatabase,
  importFullDatabase,
  type FullBackupPayload,
} from './db/database';
import { buildSampleDataset } from './data/sampleData';
import { generateMockAttempt, generateMultipleMockAttempts } from './engine/generator';
import { computeAttemptSummary } from './engine/scorer';
import { Layout, type NavTab } from './components/Layout';
import { BulkImportModal } from './components/BulkImportModal';
import { MediaImportModal } from './components/MediaImportModal';
import { QuestionFormModal } from './components/QuestionFormModal';
import { DashboardPage } from './pages/DashboardPage';
import { QuestionBankPage } from './pages/QuestionBankPage';
import { PatternsPage } from './pages/PatternsPage';
import { TestRunnerPage } from './pages/TestRunnerPage';
import { ResultPage } from './pages/ResultPage';
import { HistoryPage } from './pages/HistoryPage';
import type { CategoryStats, ExamPattern, MockAttempt, Question } from './types/exam';

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [runningAttemptId, setRunningAttemptId] = useState<string | null>(null);
  const [viewingResultId, setViewingResultId] = useState<string | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isMediaImportOpen, setIsMediaImportOpen] = useState(false);
  const [importTargetCategory, setImportTargetCategory] = useState<string | null>(null);
  const [isQuestionModalOpen, setIsQuestionModalOpen] = useState(false);

  const openImportModal = useCallback((targetCat?: string) => {
    setImportTargetCategory(targetCat?.trim() || null);
    setIsImportOpen(true);
  }, []);

  const openMediaImportModal = useCallback((targetCat?: string) => {
    setImportTargetCategory(targetCat?.trim() || null);
    setIsMediaImportOpen(true);
  }, []);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  }, []);

  const questions = useLiveQuery(() => db.questions.orderBy('createdAt').reverse().toArray(), [], []);
  const patterns = useLiveQuery(() => db.examPatterns.orderBy('updatedAt').reverse().toArray(), [], []);
  const attempts = useLiveQuery(() => db.attempts.orderBy('startedAt').reverse().toArray(), [], []);

  const categoryStats = useMemo<CategoryStats[]>(() => {
    const map = new Map<string, CategoryStats>();
    for (const q of questions) {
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
    }
    return Array.from(map.values()).sort(
      (a, b) => b.total - a.total || a.category.localeCompare(b.category),
    );
  }, [questions]);

  const existingCategories = useMemo(
    () => categoryStats.map((c) => c.category),
    [categoryStats],
  );

  const incrementServedCounts = useCallback(async (questionIds: string[]) => {
    const now = Date.now();
    await db.transaction('rw', db.questions, async () => {
      const uniqueIds = Array.from(new Set(questionIds));
      const items = await db.questions.bulkGet(uniqueIds);
      const updates: Question[] = [];
      for (const item of items) {
        if (item) {
          updates.push({
            ...item,
            timesServed: (item.timesServed ?? 0) + 1,
            lastServedAt: now,
          });
        }
      }
      if (updates.length > 0) {
        await db.questions.bulkPut(updates);
      }
    });
  }, []);

  const handleLoadSampleData = async () => {
    const { questions: sampleQs, patterns: samplePatterns } = buildSampleDataset();
    await bulkInsertQuestions(sampleQs);
    await db.examPatterns.bulkPut(samplePatterns);
    showToast(`Loaded ${sampleQs.length} sample MCQs and ${samplePatterns.length} exam patterns.`);
  };

  const handleLaunchSingleMock = async (pattern: ExamPattern) => {
    try {
      const { attempt, selectedQuestionIds } = generateMockAttempt(pattern, questions);
      await db.attempts.put(attempt);
      await incrementServedCounts(selectedQuestionIds);
      setViewingResultId(null);
      setRunningAttemptId(attempt.id);
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleGenerateBatchMocks = async (pattern: ExamPattern, count: number) => {
    try {
      const { attempts: batch, allSelectedIds } = generateMultipleMockAttempts(
        pattern,
        questions,
        count,
      );
      await db.attempts.bulkPut(batch);
      await incrementServedCounts(allSelectedIds);
      showToast(`Generated ${batch.length} randomized mock test sets!`);
      setActiveTab('history');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleSaveAttemptState = useCallback(async (updated: MockAttempt) => {
    await db.attempts.put(updated);
  }, []);

  const handleSubmitAttempt = useCallback(
    async (finalAttempt: MockAttempt) => {
      const summary = computeAttemptSummary(finalAttempt.questions);
      const completed: MockAttempt = {
        ...finalAttempt,
        status: 'submitted',
        submittedAt: Date.now(),
        summary,
      };
      await db.attempts.put(completed);
      setRunningAttemptId(null);
      setViewingResultId(completed.id);
      showToast(`Test submitted! Score: ${summary.totalScore} / ${summary.maxScore}`);
    },
    [showToast],
  );

  const handleExitPaused = useCallback(
    async (pausedAttempt: MockAttempt) => {
      await db.attempts.put(pausedAttempt);
      setRunningAttemptId(null);
      setActiveTab('history');
      showToast('Exam progress saved. You can resume anytime.');
    },
    [showToast],
  );

  const handleRetakeSamePattern = async (patternId: string) => {
    const pattern = patterns.find((p) => p.id === patternId);
    if (!pattern) {
      showToast('The original exam pattern no longer exists.', 'error');
      return;
    }
    await handleLaunchSingleMock(pattern);
  };

  const handleExportBackup = async () => {
    const payload = await exportFullDatabase();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mockcraft_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${payload.questions.length} questions and ${payload.examPatterns.length} patterns.`);
  };

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text();
      const payload = JSON.parse(text) as FullBackupPayload;
      const res = await importFullDatabase(payload, 'merge');
      showToast(
        `Restored ${res.questions} questions, ${res.examPatterns} patterns, and ${res.attempts} attempts.`,
      );
    } catch (err) {
      showToast(`Backup restore failed: ${(err as Error).message}`, 'error');
    }
  };

  const runningAttempt = useMemo(
    () => (runningAttemptId ? attempts.find((a) => a.id === runningAttemptId) ?? null : null),
    [attempts, runningAttemptId],
  );

  const viewingResult = useMemo(
    () => (viewingResultId ? attempts.find((a) => a.id === viewingResultId) ?? null : null),
    [attempts, viewingResultId],
  );

  // Fullscreen Exam Runner mode
  if (runningAttempt) {
    return (
      <TestRunnerPage
        key={runningAttempt.id}
        attempt={runningAttempt}
        onSaveAttemptState={handleSaveAttemptState}
        onSubmitAttempt={handleSubmitAttempt}
        onExitPaused={handleExitPaused}
      />
    );
  }

  const inProgressCount = attempts.filter((a) => a.status !== 'submitted').length;

  return (
    <Layout
      activeTab={activeTab}
      onSelectTab={(tab) => {
        setViewingResultId(null);
        setActiveTab(tab);
      }}
      questionCount={questions.length}
      patternCount={patterns.length}
      inProgressCount={inProgressCount}
      onExportBackup={() => void handleExportBackup()}
      onImportBackup={(f) => void handleImportBackup(f)}
    >
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold transition-all ${
            toast.type === 'error'
              ? 'bg-rose-600 text-white border-rose-700'
              : 'bg-slate-900 text-white border-slate-800'
          }`}
        >
          {toast.message}
        </div>
      )}

      {viewingResult ? (
        <ResultPage
          attempt={viewingResult}
          onBack={() => setViewingResultId(null)}
          onRetakeSamePattern={(pid) => void handleRetakeSamePattern(pid)}
        />
      ) : activeTab === 'dashboard' ? (
        <DashboardPage
          questions={questions}
          categoryStats={categoryStats}
          patterns={patterns}
          attempts={attempts}
          onNavigate={setActiveTab}
          onOpenImport={openImportModal}
          onOpenMediaImport={openMediaImportModal}
          onLoadSampleData={handleLoadSampleData}
          onStartPattern={(p) => void handleLaunchSingleMock(p)}
          onResumeAttempt={(id) => setRunningAttemptId(id)}
          onViewResult={(id) => setViewingResultId(id)}
        />
      ) : activeTab === 'bank' ? (
        <QuestionBankPage
          questions={questions}
          categoryStats={categoryStats}
          onOpenImport={openImportModal}
          onOpenMediaImport={openMediaImportModal}
          onAddQuestion={() => {
            setEditingQuestion(null);
            setIsQuestionModalOpen(true);
          }}
          onEditQuestion={(q) => {
            setEditingQuestion(q);
            setIsQuestionModalOpen(true);
          }}
          onDeleteQuestion={async (id) => {
            await db.questions.delete(id);
            showToast('Question deleted.');
          }}
          onDeleteCategory={async (category) => {
            const count = await db.questions.where('category').equals(category).delete();
            showToast(`Deleted ${count} questions from "${category}".`);
          }}
        />
      ) : activeTab === 'patterns' ? (
        <PatternsPage
          patterns={patterns}
          questions={questions}
          categoryStats={categoryStats}
          onSavePattern={async (pattern) => {
            await db.examPatterns.put(pattern);
            showToast(`Saved pattern "${pattern.name}".`);
          }}
          onDeletePattern={async (id) => {
            await db.examPatterns.delete(id);
            showToast('Exam pattern deleted.');
          }}
          onLaunchSingleMock={handleLaunchSingleMock}
          onGenerateBatchMocks={handleGenerateBatchMocks}
        />
      ) : (
        <HistoryPage
          attempts={attempts}
          onResumeAttempt={(id) => setRunningAttemptId(id)}
          onViewResult={(id) => setViewingResultId(id)}
          onDeleteAttempt={async (id) => {
            await db.attempts.delete(id);
            showToast('Test attempt deleted.');
          }}
        />
      )}

      <BulkImportModal
        isOpen={isImportOpen}
        initialTargetCategory={importTargetCategory}
        existingCategories={existingCategories}
        existingQuestions={questions}
        onClose={() => {
          setIsImportOpen(false);
          setImportTargetCategory(null);
        }}
        onImported={({ inserted, skippedDuplicates, categoryLabel }) => {
          const dupNote = skippedDuplicates > 0 ? ` (${skippedDuplicates} duplicate(s) skipped)` : '';
          showToast(`Added ${inserted.toLocaleString()} MCQs to "${categoryLabel}"${dupNote}!`);
        }}
      />

      <MediaImportModal
        isOpen={isMediaImportOpen}
        initialTargetCategory={importTargetCategory}
        existingCategories={existingCategories}
        existingQuestions={questions}
        onClose={() => {
          setIsMediaImportOpen(false);
          setImportTargetCategory(null);
        }}
        onImported={({ inserted, skippedDuplicates, categoryLabel }) => {
          const dupNote = skippedDuplicates > 0 ? ` (${skippedDuplicates} duplicate(s) skipped)` : '';
          showToast(`Imported ${inserted.toLocaleString()} MCQs from media to "${categoryLabel}"${dupNote}!`);
        }}
      />

      <QuestionFormModal
        isOpen={isQuestionModalOpen}
        initialQuestion={editingQuestion}
        existingCategories={existingCategories}
        onClose={() => setIsQuestionModalOpen(false)}
        onSave={async (q) => {
          await db.questions.put(q);
          showToast(editingQuestion ? 'Question updated.' : 'Question added.');
        }}
      />
    </Layout>
  );
}

export default App;
