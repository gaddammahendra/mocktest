import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Difficulty, OptionIndex, Question } from '../types/exam';

interface QuestionFormModalProps {
  isOpen: boolean;
  initialQuestion?: Question | null;
  existingCategories: string[];
  onClose: () => void;
  onSave: (question: Question) => Promise<void>;
}

export const QuestionFormModal: React.FC<QuestionFormModalProps> = ({
  isOpen,
  initialQuestion,
  existingCategories,
  onClose,
  onSave,
}) => {
  const [questionText, setQuestionText] = useState('');
  const [options, setOptions] = useState<[string, string, string, string]>(['', '', '', '']);
  const [correctIndex, setCorrectIndex] = useState<OptionIndex>(0);
  const [category, setCategory] = useState('General');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [explanation, setExplanation] = useState('');
  const [marks, setMarks] = useState('');
  const [negativeMarks, setNegativeMarks] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialQuestion) {
      setQuestionText(initialQuestion.questionText);
      setOptions([...initialQuestion.options] as [string, string, string, string]);
      setCorrectIndex(initialQuestion.correctIndex);
      setCategory(initialQuestion.category);
      setDifficulty(initialQuestion.difficulty);
      setExplanation(initialQuestion.explanation ?? '');
      setMarks(initialQuestion.marks !== undefined ? String(initialQuestion.marks) : '');
      setNegativeMarks(
        initialQuestion.negativeMarks !== undefined ? String(initialQuestion.negativeMarks) : '',
      );
    } else {
      setQuestionText('');
      setOptions(['', '', '', '']);
      setCorrectIndex(0);
      setCategory(existingCategories[0] ?? 'General');
      setDifficulty('medium');
      setExplanation('');
      setMarks('');
      setNegativeMarks('');
    }
    setError(null);
  }, [initialQuestion, isOpen, existingCategories]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionText.trim()) {
      setError('Question text is required.');
      return;
    }
    if (options.some((o) => !o.trim())) {
      setError('All 4 options (A, B, C, D) must be filled.');
      return;
    }

    const parsedMarks = marks.trim() ? Number(marks) : undefined;
    const parsedNeg = negativeMarks.trim() ? Number(negativeMarks) : undefined;
    if (parsedMarks !== undefined && (!Number.isFinite(parsedMarks) || parsedMarks < 0)) {
      setError('Marks override must be a non-negative number.');
      return;
    }
    if (parsedNeg !== undefined && (!Number.isFinite(parsedNeg) || parsedNeg < 0)) {
      setError('Negative marks override must be a non-negative number.');
      return;
    }

    setSaving(true);
    const now = Date.now();
    try {
      await onSave({
        id: initialQuestion?.id ?? crypto.randomUUID(),
        questionText: questionText.trim(),
        options: options.map((o) => o.trim()) as [string, string, string, string],
        correctIndex,
        category: category.trim() || 'General',
        difficulty,
        explanation: explanation.trim() || undefined,
        marks: parsedMarks,
        negativeMarks: parsedNeg,
        timesServed: initialQuestion?.timesServed ?? 0,
        lastServedAt: initialQuestion?.lastServedAt,
        createdAt: initialQuestion?.createdAt ?? now,
        updatedAt: now,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">
            {initialQuestion ? 'Edit MCQ Question' : 'Add New MCQ Question'}
          </h2>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Question Text *</label>
            <textarea
              rows={3}
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder="Enter the MCQ prompt..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="space-y-2.5">
            <label className="block text-xs font-semibold text-slate-700">
              Options (select the correct answer) *
            </label>
            {(['A', 'B', 'C', 'D'] as const).map((letter, idx) => (
              <div key={letter} className="flex items-center gap-2.5">
                <input
                  type="radio"
                  name="correctOption"
                  checked={correctIndex === idx}
                  onChange={() => setCorrectIndex(idx as OptionIndex)}
                  className="w-4 h-4 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                />
                <span className="w-7 h-7 rounded-lg bg-slate-100 text-xs font-bold text-slate-700 flex items-center justify-center shrink-0">
                  {letter}
                </span>
                <input
                  type="text"
                  value={options[idx]}
                  onChange={(e) => {
                    const next = [...options] as [string, string, string, string];
                    next[idx] = e.target.value;
                    setOptions(next);
                  }}
                  placeholder={`Option ${letter}`}
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category *</label>
              <input
                type="text"
                list="existing-categories-list"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Quantitative Aptitude"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <datalist id="existing-categories-list">
                {existingCategories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Difficulty</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Custom +Marks (optional override)
              </label>
              <input
                type="number"
                step="0.25"
                min="0"
                value={marks}
                onChange={(e) => setMarks(e.target.value)}
                placeholder="Use section/exam default"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Custom -Negative Marks (optional override)
              </label>
              <input
                type="number"
                step="0.05"
                min="0"
                value={negativeMarks}
                onChange={(e) => setNegativeMarks(e.target.value)}
                placeholder="Use section/exam default"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Explanation / Solution (optional)
            </label>
            <textarea
              rows={2}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Shown during post-test review..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : initialQuestion ? 'Save Changes' : 'Add Question'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
