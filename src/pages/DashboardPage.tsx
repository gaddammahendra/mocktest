import React from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Database,
  FileUp,
  ImagePlus,
  Layers,
  Play,
  Sliders,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type { CategoryStats, ExamPattern, MockAttempt, Question } from '../types/exam';
import { evaluatePatternReadiness } from '../engine/generator';
import { formatDuration } from '../engine/scorer';
import type { NavTab } from '../components/Layout';

interface DashboardPageProps {
  questions: Question[];
  categoryStats: CategoryStats[];
  patterns: ExamPattern[];
  attempts: MockAttempt[];
  onNavigate: (tab: NavTab) => void;
  onOpenImport: (targetCategory?: string) => void;
  onOpenMediaImport: (targetCategory?: string) => void;
  onLoadSampleData: () => Promise<void>;
  onStartPattern: (pattern: ExamPattern) => void;
  onResumeAttempt: (attemptId: string) => void;
  onViewResult: (attemptId: string) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  questions,
  categoryStats,
  patterns,
  attempts,
  onNavigate,
  onOpenImport,
  onOpenMediaImport,
  onLoadSampleData,
  onStartPattern,
  onResumeAttempt,
  onViewResult,
}) => {
  const submitted = attempts.filter((a) => a.status === 'submitted' && a.summary);
  const activeAttempts = attempts.filter((a) => a.status !== 'submitted');

  const avgPercent =
    submitted.length > 0
      ? Math.round(
          (submitted.reduce((sum, a) => sum + (a.summary?.percentage ?? 0), 0) / submitted.length) * 10,
        ) / 10
      : null;

  return (
    <div className="space-y-6">
      {/* Hero / Onboarding Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-slate-900 text-white p-6 sm:p-8 shadow-lg">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 text-xs font-medium backdrop-blur-sm">
              <Sparkles className="w-3.5 h-3.5" />
              Flexible & Scalable Browser-First Mock Exam Engine
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Build Question Banks. Enforce Exam Rules. Master Every Mock Test.
            </h1>
            <p className="text-sm text-indigo-100 leading-relaxed">
              Import thousands of 4-option MCQs via CSV or JSON into IndexedDB, define custom category
              weightage & negative marking rules, and generate unlimited randomized mock tests with full
              Mark & Review support.
            </p>
          </div>

          <div className="flex flex-wrap gap-3 shrink-0">
            <button
              onClick={() => onOpenMediaImport()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-indigo-700 font-semibold text-sm hover:bg-indigo-50 shadow-sm transition-colors"
            >
              <ImagePlus className="w-4 h-4" />
              Import Images / PDF
            </button>
            <button
              onClick={() => onOpenImport()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-500/40 hover:bg-indigo-500/60 border border-white/25 text-white font-semibold text-sm transition-colors"
            >
              <FileUp className="w-4 h-4" />
              CSV / JSON Import
            </button>
            {questions.length === 0 && (
              <button
                onClick={() => void onLoadSampleData()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-500/40 hover:bg-indigo-500/60 border border-white/25 text-white font-semibold text-sm transition-colors"
              >
                <Database className="w-4 h-4" />
                Load 60 Sample MCQs
              </button>
            )}
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Question Bank</span>
            <BookOpen className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{questions.length.toLocaleString()}</div>
          <div className="mt-1 text-xs text-slate-500">
            Across {categoryStats.length} {categoryStats.length === 1 ? 'category' : 'categories'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Exam Patterns</span>
            <Sliders className="w-4 h-4 text-violet-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{patterns.length}</div>
          <div className="mt-1 text-xs text-slate-500">Configurable blueprints & rules</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Completed Mocks</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{submitted.length}</div>
          <div className="mt-1 text-xs text-slate-500">
            {activeAttempts.length > 0 ? `${activeAttempts.length} active/queued sets` : 'Ready to launch'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Average Score</span>
            <Trophy className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {avgPercent !== null ? `${avgPercent}%` : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {submitted.length > 0 ? `Based on ${submitted.length} test(s)` : 'Take a mock test first'}
          </div>
        </div>
      </div>

      {/* Active / Queued Mock Tests */}
      {activeAttempts.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-amber-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-600" />
              Active & Queued Mock Tests ({activeAttempts.length})
            </h2>
            <button
              onClick={() => onNavigate('history')}
              className="text-xs font-semibold text-amber-800 hover:underline"
            >
              View all
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activeAttempts.slice(0, 4).map((att) => {
              const answeredCount = att.questions.filter((q) => q.selectedIndex !== null).length;
              return (
                <div
                  key={att.id}
                  className="bg-white rounded-xl border border-amber-200 p-4 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {att.patternName}
                      {att.testLabel && (
                        <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-medium">
                          {att.testLabel}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {answeredCount}/{att.questions.length} answered • Remaining:{' '}
                      <span className="font-mono font-semibold text-slate-700">
                        {formatDuration(att.remainingSeconds)}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => onResumeAttempt(att.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 shrink-0"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {answeredCount > 0 ? 'Resume' : 'Start'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Two-Column: Quick Launch Patterns + Category Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Quick-Start Mock Tests</h2>
              <p className="text-xs text-slate-500">
                Launch a fresh randomized paper from any configured exam pattern
              </p>
            </div>
            <button
              onClick={() => onNavigate('patterns')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Manage Patterns <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {patterns.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center space-y-3">
              <p className="text-sm text-slate-600">No exam patterns configured yet.</p>
              <div className="flex justify-center gap-2">
                <button
                  onClick={() => onNavigate('patterns')}
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                >
                  Create Exam Pattern
                </button>
                {questions.length === 0 && (
                  <button
                    onClick={() => void onLoadSampleData()}
                    className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200"
                  >
                    Load Sample Dataset
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {patterns.map((pattern) => {
                const readiness = evaluatePatternReadiness(pattern, questions);
                const totalMarks = pattern.sections.reduce(
                  (sum, s) => sum + s.questionCount * (s.marksPerQuestion ?? pattern.defaultMarksPerQuestion),
                  0,
                );
                return (
                  <div
                    key={pattern.id}
                    className="rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3 hover:border-indigo-200 transition-colors"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-slate-900">{pattern.name}</h3>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                            readiness.isReady
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {readiness.isReady ? 'Ready' : 'Needs Qs'}
                        </span>
                      </div>
                      {pattern.description && (
                        <p className="text-xs text-slate-500 mt-1 line-clamp-2">{pattern.description}</p>
                      )}
                      <div className="flex flex-wrap gap-2 mt-3 text-[11px] text-slate-600">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 font-medium">
                          {readiness.totalRequested} Qs
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 font-medium">
                          {pattern.durationMinutes} min
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 font-medium">
                          {totalMarks} Max Marks
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 font-medium">
                          -{pattern.defaultNegativeMarks} neg
                        </span>
                      </div>
                    </div>

                    <button
                      disabled={!readiness.isReady}
                      onClick={() => onStartPattern(pattern)}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {readiness.isReady ? 'Start New Random Mock' : 'Insufficient Questions in Bank'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Category Distribution */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Categories in Bank</h2>
            <button
              onClick={() => onNavigate('bank')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Browse Bank
            </button>
          </div>

          {categoryStats.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No questions yet. Import CSV/JSON or load the sample bank.
            </p>
          ) : (
            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              {categoryStats.map((cat) => {
                const pct = questions.length > 0 ? Math.round((cat.total / questions.length) * 100) : 0;
                return (
                  <div key={cat.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-medium text-slate-800 truncate">{cat.category}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-semibold text-slate-600">{cat.total} Qs</span>
                        <button
                          onClick={() => onOpenImport(cat.category)}
                          title={`Upload more MCQs into ${cat.category}`}
                          className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 hover:underline"
                        >
                          + Add
                        </button>
                      </div>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Recent Results */}
      {submitted.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Recent Test Results</h2>
            <button
              onClick={() => onNavigate('history')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Full History
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {submitted.slice(0, 5).map((att) => (
              <div key={att.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {att.patternName}
                    {att.testLabel && (
                      <span className="ml-2 text-xs text-slate-500 font-normal">({att.testLabel})</span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    {new Date(att.submittedAt ?? att.startedAt).toLocaleString()} •{' '}
                    {att.summary!.correct}/{att.summary!.totalQuestions} correct • Accuracy{' '}
                    {att.summary!.accuracyPercent}%
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-sm font-bold text-indigo-700">
                      {att.summary!.totalScore} / {att.summary!.maxScore}
                    </div>
                    <div className="text-[11px] text-slate-500">{att.summary!.percentage}%</div>
                  </div>
                  <button
                    onClick={() => onViewResult(att.id)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Review
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
