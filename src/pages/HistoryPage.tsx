import React from 'react';
import { BarChart3, Clock, Play, Trash2 } from 'lucide-react';
import type { MockAttempt } from '../types/exam';
import { formatDuration } from '../engine/scorer';

interface HistoryPageProps {
  attempts: MockAttempt[];
  onResumeAttempt: (id: string) => void;
  onViewResult: (id: string) => void;
  onDeleteAttempt: (id: string) => Promise<void>;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({
  attempts,
  onResumeAttempt,
  onViewResult,
  onDeleteAttempt,
}) => {
  const active = attempts.filter((a) => a.status !== 'submitted');
  const submitted = attempts.filter((a) => a.status === 'submitted');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Mock Tests & History</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Resume paused or pre-generated mock sets, or inspect past performance reports.
        </p>
      </div>

      {attempts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-800">No mock tests taken or queued yet.</p>
          <p className="text-xs text-slate-500">
            Head to Dashboard or Exam Patterns to generate your first randomized mock test.
          </p>
        </div>
      ) : (
        <>
          {active.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-slate-800">Active & Queued Mock Sets ({active.length})</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {active.map((att) => {
                  const answered = att.questions.filter((q) => q.selectedIndex !== null).length;
                  return (
                    <div
                      key={att.id}
                      className="bg-white rounded-2xl border border-amber-200 p-4 flex items-center justify-between gap-3 shadow-sm"
                    >
                      <div className="space-y-1">
                        <div className="text-sm font-bold text-slate-900">
                          {att.patternName}
                          {att.testLabel && (
                            <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                              {att.testLabel}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 flex items-center gap-3">
                          <span>
                            {answered} / {att.questions.length} answered
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono text-slate-700 font-semibold">
                            <Clock className="w-3.5 h-3.5" />
                            {formatDuration(att.remainingSeconds)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => onResumeAttempt(att.id)}
                          className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                        >
                          <Play className="w-3.5 h-3.5" />
                          {answered > 0 ? 'Resume' : 'Start'}
                        </button>
                        <button
                          onClick={() => {
                            if (window.confirm('Discard this mock test?')) {
                              void onDeleteAttempt(att.id);
                            }
                          }}
                          className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {submitted.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-slate-800">Completed Results ({submitted.length})</h2>
              <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                {submitted.map((att) => (
                  <div
                    key={att.id}
                    className="p-4 sm:px-5 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70"
                  >
                    <div className="space-y-1">
                      <div className="text-sm font-bold text-slate-900">
                        {att.patternName}
                        {att.testLabel && (
                          <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                            {att.testLabel}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        {new Date(att.submittedAt ?? att.startedAt).toLocaleString()} •{' '}
                        {att.summary?.correct ?? 0} correct • {att.summary?.incorrect ?? 0} wrong •{' '}
                        {att.summary?.unattempted ?? 0} skipped
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      {att.summary && (
                        <div className="text-right">
                          <div className="text-sm font-bold text-indigo-700">
                            {att.summary.totalScore} / {att.summary.maxScore} ({att.summary.percentage}%)
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Accuracy: {att.summary.accuracyPercent}%
                          </div>
                        </div>
                      )}

                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => onViewResult(att.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <BarChart3 className="w-3.5 h-3.5" />
                          Analysis
                        </button>
                        <button
                          onClick={() => {
                            if (window.confirm('Delete this test attempt from history?')) {
                              void onDeleteAttempt(att.id);
                            }
                          }}
                          className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
