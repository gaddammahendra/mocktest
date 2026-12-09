import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Flag,
  MinusCircle,
  RotateCcw,
  Target,
  Trophy,
  XCircle,
} from 'lucide-react';
import type { MockAttempt } from '../types/exam';
import { computeAttemptSummary, formatDuration, scoreAttemptQuestion } from '../engine/scorer';

interface ResultPageProps {
  attempt: MockAttempt;
  onBack: () => void;
  onRetakeSamePattern: (patternId: string) => void;
}

type ReviewFilter = 'all' | 'correct' | 'incorrect' | 'unattempted' | 'marked';

export const ResultPage: React.FC<ResultPageProps> = ({ attempt, onBack, onRetakeSamePattern }) => {
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  const summary = useMemo(
    () => attempt.summary ?? computeAttemptSummary(attempt.questions),
    [attempt],
  );

  const filteredQuestions = useMemo(() => {
    return attempt.questions
      .map((q, index) => ({ q, index, scored: scoreAttemptQuestion(q) }))
      .filter(({ q, scored }) => {
        if (categoryFilter !== 'ALL' && q.category !== categoryFilter) return false;
        if (filter === 'correct') return scored.outcome === 'correct';
        if (filter === 'incorrect') return scored.outcome === 'incorrect';
        if (filter === 'unattempted') return scored.outcome === 'unattempted';
        if (filter === 'marked') return q.markedForReview;
        return true;
      });
  }, [attempt.questions, filter, categoryFilter]);

  const categories = useMemo(
    () => Array.from(new Set(attempt.questions.map((q) => q.category))),
    [attempt.questions],
  );

  const letters = ['A', 'B', 'C', 'D'] as const;
  const elapsedSeconds = Math.max(0, attempt.totalDurationSeconds - attempt.remainingSeconds);

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">
              {attempt.patternName}
              {attempt.testLabel && (
                <span className="ml-2 text-xs font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                  {attempt.testLabel}
                </span>
              )}
            </h1>
            <p className="text-xs text-slate-500">
              Submitted {new Date(attempt.submittedAt ?? attempt.startedAt).toLocaleString()}
            </p>
          </div>
        </div>

        <button
          onClick={() => onRetakeSamePattern(attempt.patternId)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm"
        >
          <RotateCcw className="w-4 h-4" />
          Generate New Mock (Same Pattern)
        </button>
      </div>

      {/* Headline Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Net Score</span>
            <Trophy className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-indigo-700">
            {summary.totalScore}{' '}
            <span className="text-sm font-medium text-slate-400">/ {summary.maxScore}</span>
          </div>
          <div className="text-xs text-slate-500 mt-0.5">{summary.percentage}% overall</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Accuracy</span>
            <Target className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900">{summary.accuracyPercent}%</div>
          <div className="text-xs text-slate-500 mt-0.5">
            {summary.attempted} / {summary.totalQuestions} attempted
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Correct</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-700">{summary.correct}</div>
          <div className="text-xs text-slate-500 mt-0.5">Positive marks earned</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Incorrect</span>
            <XCircle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-rose-600">{summary.incorrect}</div>
          <div className="text-xs text-slate-500 mt-0.5">{summary.unattempted} unattempted</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Time Taken</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono text-slate-900">
            {formatDuration(elapsedSeconds)}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            of {formatDuration(attempt.totalDurationSeconds)}
          </div>
        </div>
      </div>

      {/* Category / Section Breakdown */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="text-sm font-bold text-slate-900">Category & Section Performance</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="text-left px-5 py-3 font-semibold">Section / Category</th>
                <th className="text-right px-4 py-3 font-semibold">Qs</th>
                <th className="text-right px-4 py-3 font-semibold text-emerald-700">Correct</th>
                <th className="text-right px-4 py-3 font-semibold text-rose-600">Wrong</th>
                <th className="text-right px-4 py-3 font-semibold">Skipped</th>
                <th className="text-right px-4 py-3 font-semibold">Net Score</th>
                <th className="text-right px-4 py-3 font-semibold">Accuracy</th>
                <th className="text-right px-5 py-3 font-semibold">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summary.categoryBreakdown.map((sec) => (
                <tr key={sec.sectionId} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3 font-semibold text-slate-900">{sec.sectionName}</td>
                  <td className="px-4 py-3 text-right text-slate-700">{sec.totalQuestions}</td>
                  <td className="px-4 py-3 text-right font-semibold text-emerald-700">{sec.correct}</td>
                  <td className="px-4 py-3 text-right font-semibold text-rose-600">{sec.incorrect}</td>
                  <td className="px-4 py-3 text-right text-slate-500">{sec.unattempted}</td>
                  <td className="px-4 py-3 text-right font-bold text-indigo-700">
                    {sec.score} / {sec.maxScore}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-700">
                    {sec.accuracyPercent}%
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-slate-600">
                    {formatDuration(sec.timeSpentSeconds)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Solution Review */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">Detailed Answer & Solution Review</h2>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="ALL">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            {(
              [
                { id: 'all', label: `All (${attempt.questions.length})` },
                { id: 'correct', label: `Correct (${summary.correct})` },
                { id: 'incorrect', label: `Incorrect (${summary.incorrect})` },
                { id: 'unattempted', label: `Unattempted (${summary.unattempted})` },
                { id: 'marked', label: `Marked (${summary.markedForReview})` },
              ] as { id: ReviewFilter; label: string }[]
            ).map((btn) => (
              <button
                key={btn.id}
                onClick={() => setFilter(btn.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  filter === btn.id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {filteredQuestions.map(({ q, index, scored }) => (
            <div
              key={q.questionId + '-' + index}
              className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-slate-900">Q{index + 1}</span>
                  <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                    {q.category}
                  </span>
                  {q.markedForReview && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-50 text-violet-700 font-semibold">
                      <Flag className="w-3 h-3" /> Marked
                    </span>
                  )}
                  <span className="text-slate-400 font-mono">{formatDuration(q.timeSpentSeconds)}</span>
                </div>

                <div className="flex items-center gap-2 text-xs font-bold">
                  {scored.outcome === 'correct' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" /> +{scored.delta}
                    </span>
                  )}
                  {scored.outcome === 'incorrect' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700">
                      <XCircle className="w-3.5 h-3.5" /> {scored.delta}
                    </span>
                  )}
                  {scored.outcome === 'unattempted' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600">
                      <MinusCircle className="w-3.5 h-3.5" /> 0 (Skipped)
                    </span>
                  )}
                </div>
              </div>

              <p className="text-sm font-medium text-slate-900 leading-relaxed">{q.questionText}</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {q.options.map((opt, oIdx) => {
                  const isCorrect = oIdx === q.correctIndex;
                  const isUserChoice = oIdx === q.selectedIndex;

                  let cardClass = 'bg-slate-50 border-slate-200 text-slate-700';
                  if (isCorrect) {
                    cardClass = 'bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold';
                  } else if (isUserChoice && !isCorrect) {
                    cardClass = 'bg-rose-50 border-rose-400 text-rose-900 font-semibold';
                  }

                  return (
                    <div
                      key={oIdx}
                      className={`px-3.5 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${cardClass}`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-bold shrink-0">{letters[oIdx]}.</span>
                        <span className="truncate">{opt}</span>
                      </div>
                      {isCorrect && (
                        <span className="text-[10px] uppercase tracking-wider font-bold text-emerald-700 shrink-0">
                          Correct
                        </span>
                      )}
                      {isUserChoice && !isCorrect && (
                        <span className="text-[10px] uppercase tracking-wider font-bold text-rose-700 shrink-0">
                          Your Choice
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {q.explanation && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
                  <span className="font-bold text-slate-900">Explanation: </span>
                  {q.explanation}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
