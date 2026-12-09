import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eraser,
  Flag,
  PauseCircle,
  Send,
} from 'lucide-react';
import type { MockAttempt, OptionIndex, QuestionPaletteStatus } from '../types/exam';
import { formatDuration, getQuestionPaletteStatus } from '../engine/scorer';

interface TestRunnerPageProps {
  attempt: MockAttempt;
  onSaveAttemptState: (updated: MockAttempt) => Promise<void>;
  onSubmitAttempt: (finalAttempt: MockAttempt) => Promise<void>;
  onExitPaused: (pausedAttempt: MockAttempt) => Promise<void>;
}

const PALETTE_STYLES: Record<QuestionPaletteStatus, string> = {
  not_visited: 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200',
  not_answered: 'bg-rose-500 text-white border-rose-600 hover:bg-rose-600',
  answered: 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700',
  marked_review: 'bg-violet-600 text-white border-violet-700 hover:bg-violet-700',
  answered_marked_review:
    'bg-violet-600 text-white border-emerald-400 ring-2 ring-emerald-400 hover:bg-violet-700',
};

export const TestRunnerPage: React.FC<TestRunnerPageProps> = ({
  attempt,
  onSaveAttemptState,
  onSubmitAttempt,
  onExitPaused,
}) => {
  const [localAttempt, setLocalAttempt] = useState<MockAttempt>(() => ({
    ...attempt,
    status: 'in_progress',
  }));
  const [paletteFilter, setPaletteFilter] = useState<'all' | QuestionPaletteStatus>('all');
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const attemptRef = useRef(localAttempt);
  attemptRef.current = localAttempt;
  const autoSubmittedRef = useRef(false);

  const currentIdx = Math.min(localAttempt.currentQuestionIndex, localAttempt.questions.length - 1);
  const currentQ = localAttempt.questions[currentIdx];

  // Sections derived from questions order
  const sections = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; firstIndex: number; count: number; answered: number }
    >();
    localAttempt.questions.forEach((q, idx) => {
      const existing = map.get(q.sectionId);
      if (existing) {
        existing.count += 1;
        if (q.selectedIndex !== null) existing.answered += 1;
      } else {
        map.set(q.sectionId, {
          id: q.sectionId,
          name: q.sectionName,
          firstIndex: idx,
          count: 1,
          answered: q.selectedIndex !== null ? 1 : 0,
        });
      }
    });
    return Array.from(map.values());
  }, [localAttempt.questions]);

  const statusCounts = useMemo(() => {
    const counts: Record<QuestionPaletteStatus, number> = {
      not_visited: 0,
      not_answered: 0,
      answered: 0,
      marked_review: 0,
      answered_marked_review: 0,
    };
    for (const q of localAttempt.questions) {
      counts[getQuestionPaletteStatus(q)] += 1;
    }
    return counts;
  }, [localAttempt.questions]);

  const handleFinalSubmit = useCallback(async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onSubmitAttempt(attemptRef.current);
    } finally {
      setSubmitting(false);
    }
  }, [onSubmitAttempt, submitting]);

  // 1-second timer tick + per-question time spent + periodic IndexedDB auto-save
  useEffect(() => {
    let ticks = 0;
    const interval = window.setInterval(() => {
      setLocalAttempt((prev) => {
        if (prev.remainingSeconds <= 1) {
          const updatedQs = prev.questions.map((q, idx) =>
            idx === prev.currentQuestionIndex
              ? { ...q, timeSpentSeconds: q.timeSpentSeconds + 1 }
              : q,
          );
          return { ...prev, remainingSeconds: 0, questions: updatedQs };
        }
        const updatedQs = prev.questions.map((q, idx) =>
          idx === prev.currentQuestionIndex
            ? { ...q, timeSpentSeconds: q.timeSpentSeconds + 1 }
            : q,
        );
        return {
          ...prev,
          remainingSeconds: prev.remainingSeconds - 1,
          questions: updatedQs,
        };
      });

      ticks += 1;
      if (ticks % 5 === 0) {
        void onSaveAttemptState(attemptRef.current);
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [onSaveAttemptState]);

  // Auto-submit when remainingSeconds reaches 0
  useEffect(() => {
    if (localAttempt.remainingSeconds <= 0 && !autoSubmittedRef.current) {
      autoSubmittedRef.current = true;
      void handleFinalSubmit();
    }
  }, [localAttempt.remainingSeconds, handleFinalSubmit]);

  const goToQuestion = useCallback(
    (targetIdx: number) => {
      if (targetIdx < 0 || targetIdx >= attemptRef.current.questions.length) return;
      setLocalAttempt((prev) => {
        const questions = prev.questions.map((q, idx) =>
          idx === targetIdx ? { ...q, visited: true } : q,
        );
        const next = { ...prev, currentQuestionIndex: targetIdx, questions };
        void onSaveAttemptState(next);
        return next;
      });
    },
    [onSaveAttemptState],
  );

  const selectOption = useCallback(
    (optIdx: OptionIndex) => {
      setLocalAttempt((prev) => {
        const idx = prev.currentQuestionIndex;
        const questions = prev.questions.map((q, i) =>
          i === idx ? { ...q, selectedIndex: optIdx, visited: true } : q,
        );
        const next = { ...prev, questions };
        void onSaveAttemptState(next);
        return next;
      });
    },
    [onSaveAttemptState],
  );

  const clearResponse = useCallback(() => {
    setLocalAttempt((prev) => {
      const idx = prev.currentQuestionIndex;
      const questions = prev.questions.map((q, i) =>
        i === idx ? { ...q, selectedIndex: null } : q,
      );
      const next = { ...prev, questions };
      void onSaveAttemptState(next);
      return next;
    });
  }, [onSaveAttemptState]);

  const toggleMarkForReview = useCallback(
    (advanceNext: boolean) => {
      setLocalAttempt((prev) => {
        const idx = prev.currentQuestionIndex;
        const nextIdx =
          advanceNext && idx + 1 < prev.questions.length ? idx + 1 : prev.currentQuestionIndex;
        const questions = prev.questions.map((q, i) => {
          if (i === idx) {
            return { ...q, markedForReview: advanceNext ? true : !q.markedForReview, visited: true };
          }
          if (advanceNext && i === nextIdx) {
            return { ...q, visited: true };
          }
          return q;
        });
        const next = { ...prev, currentQuestionIndex: nextIdx, questions };
        void onSaveAttemptState(next);
        return next;
      });
    },
    [onSaveAttemptState],
  );

  // Keyboard shortcuts for rapid exam navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showSubmitModal) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      const key = e.key.toLowerCase();
      if (key === '1' || key === 'a') selectOption(0);
      else if (key === '2' || key === 'b') selectOption(1);
      else if (key === '3' || key === 'c') selectOption(2);
      else if (key === '4' || key === 'd') selectOption(3);
      else if (e.key === 'ArrowRight') goToQuestion(currentIdx + 1);
      else if (e.key === 'ArrowLeft') goToQuestion(currentIdx - 1);
      else if (key === 'm' && localAttempt.allowMarkForReview) toggleMarkForReview(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showSubmitModal,
    currentIdx,
    localAttempt.allowMarkForReview,
    selectOption,
    goToQuestion,
    toggleMarkForReview,
  ]);

  const timerUrgent = localAttempt.remainingSeconds <= 60;
  const timerWarn = !timerUrgent && localAttempt.remainingSeconds <= 300;
  const letters = ['A', 'B', 'C', 'D'] as const;

  return (
    <div className="min-h-screen flex flex-col bg-slate-100">
      {/* Top Exam Header */}
      <header className="sticky top-0 z-30 bg-slate-900 text-white border-b border-slate-800 px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-sm sm:text-base font-bold truncate">
            {localAttempt.patternName}
            {localAttempt.testLabel && (
              <span className="ml-2 text-xs font-medium px-2 py-0.5 rounded-full bg-indigo-500/30 text-indigo-200">
                {localAttempt.testLabel}
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-400">
            Question {currentIdx + 1} of {localAttempt.questions.length}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl font-mono text-sm font-bold border ${
              timerUrgent
                ? 'bg-rose-600/20 border-rose-500 text-rose-300 animate-pulse'
                : timerWarn
                  ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                  : 'bg-slate-800 border-slate-700 text-emerald-300'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>{formatDuration(localAttempt.remainingSeconds)}</span>
          </div>

          <button
            onClick={() => void onExitPaused({ ...attemptRef.current, status: 'paused' })}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700"
          >
            <PauseCircle className="w-4 h-4" />
            Pause & Exit
          </button>

          <button
            onClick={() => setShowSubmitModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white shadow-sm"
          >
            <Send className="w-3.5 h-3.5" />
            Submit Test
          </button>
        </div>
      </header>

      {/* Section Bar */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-2 flex items-center gap-2 overflow-x-auto">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1 shrink-0">
          Sections:
        </span>
        {sections.map((sec) => {
          const active = currentQ.sectionId === sec.id;
          return (
            <button
              key={sec.id}
              onClick={() => goToQuestion(sec.firstIndex)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors border ${
                active
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {sec.name}{' '}
              <span className={active ? 'text-indigo-100' : 'text-slate-400'}>
                ({sec.answered}/{sec.count})
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Split Body */}
      <div className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Question Area */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900">Question {currentIdx + 1}</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                {currentQ.category}
              </span>
              {currentQ.markedForReview && (
                <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 font-semibold">
                  <Flag className="w-3 h-3" /> Marked
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold">
                +{currentQ.marks} marks
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold">
                -{currentQ.negativeMarks} neg
              </span>
            </div>
          </div>

          <div className="p-6 space-y-6 flex-1">
            <p className="text-base sm:text-lg font-medium text-slate-900 leading-relaxed whitespace-pre-wrap">
              {currentQ.questionText}
            </p>

            <div className="space-y-3">
              {currentQ.options.map((optText, oIdx) => {
                const selected = currentQ.selectedIndex === oIdx;
                return (
                  <button
                    key={oIdx}
                    type="button"
                    onClick={() => selectOption(oIdx as OptionIndex)}
                    className={`w-full text-left p-4 rounded-xl border-2 transition-all flex items-start gap-3.5 ${
                      selected
                        ? 'border-indigo-600 bg-indigo-50/70 shadow-sm'
                        : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 ${
                        selected
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-700 border border-slate-200'
                      }`}
                    >
                      {letters[oIdx]}
                    </span>
                    <span className="text-sm sm:text-base text-slate-800 leading-snug">{optText}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom Controls */}
          <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={currentIdx === 0}
                onClick={() => goToQuestion(currentIdx - 1)}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
                Previous
              </button>

              <button
                type="button"
                disabled={currentQ.selectedIndex === null}
                onClick={clearResponse}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                <Eraser className="w-3.5 h-3.5" />
                Clear
              </button>

              {localAttempt.allowMarkForReview && (
                <button
                  type="button"
                  onClick={() => toggleMarkForReview(false)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                    currentQ.markedForReview
                      ? 'bg-violet-600 text-white border-violet-600'
                      : 'bg-white text-violet-700 border-violet-200 hover:bg-violet-50'
                  }`}
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  {currentQ.markedForReview ? 'Unmark Review' : 'Mark for Review'}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {localAttempt.allowMarkForReview && (
                <button
                  type="button"
                  onClick={() => toggleMarkForReview(true)}
                  className="px-3.5 py-2 rounded-xl bg-violet-100 text-violet-800 hover:bg-violet-200 text-xs font-semibold"
                >
                  Mark & Next
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (currentIdx + 1 < localAttempt.questions.length) {
                    goToQuestion(currentIdx + 1);
                  } else {
                    setShowSubmitModal(true);
                  }
                }}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm"
              >
                {currentIdx + 1 < localAttempt.questions.length ? (
                  <>
                    Save & Next <ChevronRight className="w-4 h-4" />
                  </>
                ) : (
                  'Review & Submit'
                )}
              </button>
            </div>
          </div>

          <div className="px-6 py-2 bg-white border-t border-slate-100 text-[11px] text-slate-400 hidden sm:flex items-center justify-between">
            <span>Shortcuts: A–D or 1–4 select option • ← / → navigate • M mark for review</span>
            <button
              onClick={() => void onExitPaused({ ...attemptRef.current, status: 'paused' })}
              className="sm:hidden text-indigo-600 font-semibold"
            >
              Pause & Exit
            </button>
          </div>
        </div>

        {/* Right: Question Palette */}
        <aside className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Question Palette</h2>
            <select
              value={paletteFilter}
              onChange={(e) => setPaletteFilter(e.target.value as 'all' | QuestionPaletteStatus)}
              className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-700"
            >
              <option value="all">All ({localAttempt.questions.length})</option>
              <option value="answered">Answered ({statusCounts.answered})</option>
              <option value="not_answered">Not Answered ({statusCounts.not_answered})</option>
              <option value="marked_review">Marked Review ({statusCounts.marked_review})</option>
              <option value="answered_marked_review">
                Answered & Marked ({statusCounts.answered_marked_review})
              </option>
              <option value="not_visited">Not Visited ({statusCounts.not_visited})</option>
            </select>
          </div>

          {/* Status Legend */}
          <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 bg-slate-50 rounded-xl p-3 border border-slate-100">
            <div className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded bg-emerald-600 inline-block shrink-0" />
              <span>Answered ({statusCounts.answered})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded bg-rose-500 inline-block shrink-0" />
              <span>Not Answered ({statusCounts.not_answered})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded bg-violet-600 inline-block shrink-0" />
              <span>Marked ({statusCounts.marked_review})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded bg-violet-600 ring-2 ring-emerald-400 inline-block shrink-0" />
              <span>Ans + Marked ({statusCounts.answered_marked_review})</span>
            </div>
            <div className="flex items-center gap-1.5 col-span-2">
              <span className="w-3.5 h-3.5 rounded bg-slate-200 border border-slate-300 inline-block shrink-0" />
              <span>Not Visited ({statusCounts.not_visited})</span>
            </div>
          </div>

          {/* Number Grid */}
          <div className="grid grid-cols-5 sm:grid-cols-6 lg:grid-cols-5 gap-2 max-h-[420px] overflow-y-auto p-0.5">
            {localAttempt.questions.map((q, idx) => {
              const status = getQuestionPaletteStatus(q);
              if (paletteFilter !== 'all' && status !== paletteFilter) return null;
              const isCurrent = idx === currentIdx;
              return (
                <button
                  key={q.questionId + '-' + idx}
                  type="button"
                  onClick={() => goToQuestion(idx)}
                  className={`h-9 rounded-lg border text-xs font-bold transition-all ${
                    PALETTE_STYLES[status]
                  } ${isCurrent ? 'ring-2 ring-offset-2 ring-slate-900 scale-105' : ''}`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Note: Answered & Marked items are evaluated on submit.</span>
          </div>
        </aside>
      </div>

      {/* Submit Confirmation Modal */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Submit Mock Test?</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Time remaining: <span className="font-mono font-semibold">{formatDuration(localAttempt.remainingSeconds)}</span>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="text-emerald-700 font-medium">Answered (Evaluated)</div>
                <div className="text-lg font-bold text-emerald-900">
                  {statusCounts.answered + statusCounts.answered_marked_review}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-slate-600 font-medium">Unattempted</div>
                <div className="text-lg font-bold text-slate-900">
                  {statusCounts.not_answered + statusCounts.not_visited + statusCounts.marked_review}
                </div>
              </div>
            </div>

            {statusCounts.marked_review > 0 && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  You have {statusCounts.marked_review} question(s) marked for review without a selected
                  answer. They will receive 0 marks.
                </span>
              </div>
            )}

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowSubmitModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Return to Exam
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleFinalSubmit()}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                {submitting ? 'Submitting...' : 'Confirm & Submit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
