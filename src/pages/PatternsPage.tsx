import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Edit3,
  Layers,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { CategoryStats, ExamPattern, Question, SectionRule } from '../types/exam';
import { evaluatePatternReadiness } from '../engine/generator';

interface PatternsPageProps {
  patterns: ExamPattern[];
  questions: Question[];
  categoryStats: CategoryStats[];
  onSavePattern: (pattern: ExamPattern) => Promise<void>;
  onDeletePattern: (id: string) => Promise<void>;
  onLaunchSingleMock: (pattern: ExamPattern) => Promise<void>;
  onGenerateBatchMocks: (pattern: ExamPattern, count: number) => Promise<void>;
}

function createEmptyPattern(defaultCategory: string): ExamPattern {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    name: '',
    description: '',
    durationMinutes: 30,
    defaultMarksPerQuestion: 2,
    defaultNegativeMarks: 0.5,
    shuffleQuestionsWithinSection: true,
    shuffleOptions: true,
    avoidRecentRepeats: true,
    allowMarkForReview: true,
    sections: [
      {
        id: crypto.randomUUID(),
        name: defaultCategory === '__ALL__' ? 'Mixed Section' : defaultCategory,
        category: defaultCategory,
        questionCount: 10,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

export const PatternsPage: React.FC<PatternsPageProps> = ({
  patterns,
  questions,
  categoryStats,
  onSavePattern,
  onDeletePattern,
  onLaunchSingleMock,
  onGenerateBatchMocks,
}) => {
  const [editingPattern, setEditingPattern] = useState<ExamPattern | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [batchModalPattern, setBatchModalPattern] = useState<ExamPattern | null>(null);
  const [batchCount, setBatchCount] = useState(3);

  const availableCategoryNames = categoryStats.map((c) => c.category);
  const categoryCountMap = new Map(categoryStats.map((c) => [c.category, c.total]));

  const openNewPattern = () => {
    const firstCat = availableCategoryNames[0] ?? '__ALL__';
    setEditingPattern(createEmptyPattern(firstCat));
    setFormError(null);
  };

  const openClonePattern = (pattern: ExamPattern) => {
    const now = Date.now();
    setEditingPattern({
      ...pattern,
      id: crypto.randomUUID(),
      name: `${pattern.name} (Copy)`,
      sections: pattern.sections.map((s) => ({ ...s, id: crypto.randomUUID() })),
      createdAt: now,
      updatedAt: now,
    });
    setFormError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPattern) return;
    if (!editingPattern.name.trim()) {
      setFormError('Pattern name is required.');
      return;
    }
    if (editingPattern.durationMinutes < 1) {
      setFormError('Duration must be at least 1 minute.');
      return;
    }
    if (editingPattern.sections.length === 0) {
      setFormError('Add at least one category section.');
      return;
    }
    if (editingPattern.sections.some((s) => s.questionCount < 1 || !s.name.trim())) {
      setFormError('Each section must have a name and at least 1 question.');
      return;
    }

    await onSavePattern({
      ...editingPattern,
      name: editingPattern.name.trim(),
      description: editingPattern.description?.trim() || undefined,
      updatedAt: Date.now(),
    });
    setEditingPattern(null);
  };

  const updateSection = (secId: string, patch: Partial<SectionRule>) => {
    if (!editingPattern) return;
    setEditingPattern({
      ...editingPattern,
      sections: editingPattern.sections.map((s) => (s.id === secId ? { ...s, ...patch } : s)),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Exam Patterns & Rules</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Define timing, category weightage, negative marking, and randomization rules.
          </p>
        </div>

        <button
          onClick={openNewPattern}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700 shadow-sm"
        >
          <Plus className="w-4 h-4" />
          New Exam Pattern
        </button>
      </div>

      {patterns.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-800">No exam patterns yet</p>
          <p className="text-xs text-slate-500">
            Create an exam pattern to specify how many random questions to pull from each category.
          </p>
          <button
            onClick={openNewPattern}
            className="px-4 py-2 rounded-xl bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Create First Pattern
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {patterns.map((pattern) => {
            const readiness = evaluatePatternReadiness(pattern, questions);
            const maxMarks = pattern.sections.reduce(
              (sum, s) => sum + s.questionCount * (s.marksPerQuestion ?? pattern.defaultMarksPerQuestion),
              0,
            );

            return (
              <div
                key={pattern.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900">{pattern.name}</h3>
                        {readiness.isReady ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                            <CheckCircle2 className="w-3 h-3" /> Ready
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">
                            <AlertTriangle className="w-3 h-3" /> Shortfall
                          </span>
                        )}
                      </div>
                      {pattern.description && (
                        <p className="text-xs text-slate-500 mt-1">{pattern.description}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => openClonePattern(pattern)}
                        title="Duplicate pattern"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => {
                          setEditingPattern(structuredClone(pattern));
                          setFormError(null);
                        }}
                        title="Edit pattern"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => {
                          if (window.confirm(`Delete pattern "${pattern.name}"?`)) {
                            void onDeletePattern(pattern.id);
                          }
                        }}
                        title="Delete pattern"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Rule Pills */}
                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-semibold text-slate-700">
                      {readiness.totalRequested} Questions
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-semibold text-slate-700">
                      {pattern.durationMinutes} min
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-semibold text-slate-700">
                      {maxMarks} Max Marks
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-indigo-50 font-medium text-indigo-700">
                      Default: +{pattern.defaultMarksPerQuestion} / -{pattern.defaultNegativeMarks}
                    </span>
                    {pattern.avoidRecentRepeats && (
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-50 font-medium text-emerald-700">
                        Smart Non-Repeat
                      </span>
                    )}
                  </div>

                  {/* Section Weightage Table */}
                  <div className="rounded-xl border border-slate-200 overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="text-left px-3 py-2 font-semibold">Section / Category</th>
                          <th className="text-right px-3 py-2 font-semibold">Weightage</th>
                          <th className="text-right px-3 py-2 font-semibold">Marking</th>
                          <th className="text-right px-3 py-2 font-semibold">Bank</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {readiness.sections.map((sec, idx) => {
                          const rule = pattern.sections[idx];
                          const pct =
                            readiness.totalRequested > 0
                              ? Math.round((sec.requested / readiness.totalRequested) * 100)
                              : 0;
                          const pos = rule.marksPerQuestion ?? pattern.defaultMarksPerQuestion;
                          const neg = rule.negativeMarks ?? pattern.defaultNegativeMarks;
                          return (
                            <tr key={sec.sectionId}>
                              <td className="px-3 py-2 font-medium text-slate-800">
                                {sec.sectionName}
                                {sec.sectionName !== sec.category && (
                                  <span className="text-slate-400 ml-1">
                                    ({sec.category === '__ALL__' ? 'All' : sec.category})
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2 text-right font-semibold text-slate-700">
                                {sec.requested} Qs ({pct}%)
                              </td>
                              <td className="px-3 py-2 text-right text-slate-600">
                                +{pos} / -{neg}
                              </td>
                              <td
                                className={`px-3 py-2 text-right font-semibold ${
                                  sec.isReady ? 'text-emerald-700' : 'text-rose-600'
                                }`}
                              >
                                {sec.available} avail
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    disabled={!readiness.isReady}
                    onClick={() => void onLaunchSingleMock(pattern)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                  >
                    <Play className="w-4 h-4" />
                    Start Single Mock Test
                  </button>
                  <button
                    disabled={!readiness.isReady}
                    onClick={() => {
                      setBatchModalPattern(pattern);
                      setBatchCount(3);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Layers className="w-4 h-4" />
                    Generate Multiple Sets
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pattern Editor Modal */}
      {editingPattern && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Configure Exam Pattern</h2>
              <button
                onClick={() => setEditingPattern(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSave(e)} className="p-6 overflow-y-auto space-y-5">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Pattern Name *</label>
                  <input
                    type="text"
                    value={editingPattern.name}
                    onChange={(e) => setEditingPattern({ ...editingPattern, name: e.target.value })}
                    placeholder="e.g. Full-Length Competitive Mock"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Duration (minutes) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={editingPattern.durationMinutes}
                    onChange={(e) =>
                      setEditingPattern({
                        ...editingPattern,
                        durationMinutes: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description (optional)
                </label>
                <input
                  type="text"
                  value={editingPattern.description ?? ''}
                  onChange={(e) =>
                    setEditingPattern({ ...editingPattern, description: e.target.value })
                  }
                  placeholder="Brief note about exam rules or syllabus..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Default +Marks per Correct Answer
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min={0}
                    value={editingPattern.defaultMarksPerQuestion}
                    onChange={(e) =>
                      setEditingPattern({
                        ...editingPattern,
                        defaultMarksPerQuestion: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Default -Negative Marks per Wrong Answer
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min={0}
                    value={editingPattern.defaultNegativeMarks}
                    onChange={(e) =>
                      setEditingPattern({
                        ...editingPattern,
                        defaultNegativeMarks: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* Behavior Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingPattern.shuffleQuestionsWithinSection}
                    onChange={(e) =>
                      setEditingPattern({
                        ...editingPattern,
                        shuffleQuestionsWithinSection: e.target.checked,
                      })
                    }
                    className="rounded text-indigo-600"
                  />
                  <span className="font-medium text-slate-800">Shuffle questions inside each section</span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingPattern.shuffleOptions}
                    onChange={(e) =>
                      setEditingPattern({ ...editingPattern, shuffleOptions: e.target.checked })
                    }
                    className="rounded text-indigo-600"
                  />
                  <span className="font-medium text-slate-800">Shuffle A/B/C/D options per attempt</span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingPattern.avoidRecentRepeats}
                    onChange={(e) =>
                      setEditingPattern({ ...editingPattern, avoidRecentRepeats: e.target.checked })
                    }
                    className="rounded text-indigo-600"
                  />
                  <span className="font-medium text-slate-800">
                    Prioritize unseen questions across mock tests
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingPattern.allowMarkForReview}
                    onChange={(e) =>
                      setEditingPattern({ ...editingPattern, allowMarkForReview: e.target.checked })
                    }
                    className="rounded text-indigo-600"
                  />
                  <span className="font-medium text-slate-800">Enable Mark & Review palette</span>
                </label>
              </div>

              {/* Category Weightage Sections */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Category Weightage & Sections</h3>
                    <p className="text-xs text-slate-500">
                      Total:{' '}
                      {editingPattern.sections.reduce((sum, s) => sum + (s.questionCount || 0), 0)}{' '}
                      questions
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {availableCategoryNames.some(
                      (cat) => !editingPattern.sections.some((s) => s.category === cat),
                    ) && (
                      <button
                        type="button"
                        onClick={() => {
                          const missing = availableCategoryNames.filter(
                            (cat) => !editingPattern.sections.some((s) => s.category === cat),
                          );
                          const newSections = missing.map((cat) => ({
                            id: crypto.randomUUID(),
                            name: cat,
                            category: cat,
                            questionCount: Math.min(5, categoryCountMap.get(cat) ?? 5),
                          }));
                          setEditingPattern({
                            ...editingPattern,
                            sections: [...editingPattern.sections, ...newSections],
                          });
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-indigo-200 bg-white text-indigo-700 text-xs font-semibold hover:bg-indigo-50"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        Include All Bank Categories
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const nextCat =
                          availableCategoryNames.find(
                            (c) => !editingPattern.sections.some((s) => s.category === c),
                          ) ??
                          availableCategoryNames[0] ??
                          '__ALL__';
                        setEditingPattern({
                          ...editingPattern,
                          sections: [
                            ...editingPattern.sections,
                            {
                              id: crypto.randomUUID(),
                              name: nextCat === '__ALL__' ? 'Mixed Section' : nextCat,
                              category: nextCat,
                              questionCount: 5,
                            },
                          ],
                        });
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Section
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {editingPattern.sections.map((sec) => {
                    const bankAvail =
                      sec.category === '__ALL__'
                        ? questions.length
                        : categoryCountMap.get(sec.category) ?? 0;
                    const overLimit = sec.questionCount > bankAvail;

                    return (
                      <div
                        key={sec.id}
                        className="rounded-xl border border-slate-200 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-slate-50/60"
                      >
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Section Name
                          </label>
                          <input
                            type="text"
                            value={sec.name}
                            onChange={(e) => updateSection(sec.id, { name: e.target.value })}
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Source Category
                          </label>
                          <select
                            value={sec.category}
                            onChange={(e) => {
                              const cat = e.target.value;
                              updateSection(sec.id, {
                                category: cat,
                                name: cat === '__ALL__' ? 'Mixed All Categories' : cat,
                              });
                            }}
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <option value="__ALL__">All Categories ({questions.length})</option>
                            {availableCategoryNames.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat} ({categoryCountMap.get(cat) ?? 0})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Questions ({bankAvail} avail)
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={sec.questionCount}
                            onChange={(e) =>
                              updateSection(sec.id, {
                                questionCount: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className={`w-full rounded-lg border px-2.5 py-1.5 text-xs bg-white ${
                              overLimit ? 'border-rose-400 text-rose-700' : 'border-slate-200'
                            }`}
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            +Marks (opt)
                          </label>
                          <input
                            type="number"
                            step="0.25"
                            min={0}
                            placeholder={String(editingPattern.defaultMarksPerQuestion)}
                            value={sec.marksPerQuestion ?? ''}
                            onChange={(e) =>
                              updateSection(sec.id, {
                                marksPerQuestion: e.target.value ? Number(e.target.value) : undefined,
                              })
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>

                        <div className="sm:col-span-2 flex items-end gap-1.5">
                          <div className="flex-1">
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              -Neg (opt)
                            </label>
                            <input
                              type="number"
                              step="0.05"
                              min={0}
                              placeholder={String(editingPattern.defaultNegativeMarks)}
                              value={sec.negativeMarks ?? ''}
                              onChange={(e) =>
                                updateSection(sec.id, {
                                  negativeMarks: e.target.value ? Number(e.target.value) : undefined,
                                })
                              }
                              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          {editingPattern.sections.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingPattern({
                                  ...editingPattern,
                                  sections: editingPattern.sections.filter((s) => s.id !== sec.id),
                                })
                              }
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingPattern(null)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
                >
                  Save Exam Pattern
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Batch Generate Modal */}
      {batchModalPattern && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Generate Multiple Mock Tests</h2>
              <button
                onClick={() => setBatchModalPattern(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Generate multiple randomized mock test papers from{' '}
              <span className="font-semibold text-slate-900">{batchModalPattern.name}</span>. The
              generator minimizes overlapping questions across sets until your bank is exhausted.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Number of Mock Test Sets (2–10)
              </label>
              <input
                type="number"
                min={2}
                max={10}
                value={batchCount}
                onChange={(e) => setBatchCount(Math.min(10, Math.max(2, Number(e.target.value) || 2)))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setBatchModalPattern(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  const p = batchModalPattern;
                  setBatchModalPattern(null);
                  void onGenerateBatchMocks(p, batchCount);
                }}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
              >
                Generate {batchCount} Mock Tests
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
