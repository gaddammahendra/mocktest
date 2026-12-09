import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  FileUp,
  ImagePlus,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { CategoryStats, Difficulty, Question } from '../types/exam';
import { questionsToCsv } from '../engine/importer';

interface QuestionBankPageProps {
  questions: Question[];
  categoryStats: CategoryStats[];
  onOpenImport: (targetCategory?: string) => void;
  onOpenMediaImport: (targetCategory?: string) => void;
  onAddQuestion: () => void;
  onEditQuestion: (q: Question) => void;
  onDeleteQuestion: (id: string) => Promise<void>;
  onDeleteCategory: (category: string) => Promise<void>;
}

const PAGE_SIZE = 25;

export const QuestionBankPage: React.FC<QuestionBankPageProps> = ({
  questions,
  categoryStats,
  onOpenImport,
  onOpenMediaImport,
  onAddQuestion,
  onEditQuestion,
  onDeleteQuestion,
  onDeleteCategory,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedDifficulty, setSelectedDifficulty] = useState<Difficulty | 'ALL'>('ALL');
  const [page, setPage] = useState(1);

  const filteredQuestions = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    return questions.filter((item) => {
      if (selectedCategory !== 'ALL' && item.category !== selectedCategory) return false;
      if (selectedDifficulty !== 'ALL' && item.difficulty !== selectedDifficulty) return false;
      if (!qLower) return true;
      return (
        item.questionText.toLowerCase().includes(qLower) ||
        item.category.toLowerCase().includes(qLower) ||
        item.options.some((o) => o.toLowerCase().includes(qLower))
      );
    });
  }, [questions, searchQuery, selectedCategory, selectedDifficulty]);

  const totalPages = Math.max(1, Math.ceil(filteredQuestions.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredQuestions.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleExportFilteredCsv = () => {
    const csv = questionsToCsv(filteredQuestions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mockcraft_questions_${selectedCategory === 'ALL' ? 'all' : selectedCategory}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Question Bank</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {questions.length.toLocaleString()} total MCQs stored locally in IndexedDB
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {filteredQuestions.length > 0 && (
            <button
              onClick={handleExportFilteredCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-4 h-4" />
              Export CSV ({filteredQuestions.length})
            </button>
          )}
          <button
            onClick={() => onOpenMediaImport(selectedCategory !== 'ALL' ? selectedCategory : undefined)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-violet-200 bg-violet-50 text-xs font-semibold text-violet-700 hover:bg-violet-100"
          >
            <ImagePlus className="w-4 h-4" />
            {selectedCategory !== 'ALL'
              ? `Images / PDF → "${selectedCategory}"`
              : 'Import Images / PDF'}
          </button>
          <button
            onClick={() => onOpenImport(selectedCategory !== 'ALL' ? selectedCategory : undefined)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            <FileUp className="w-4 h-4" />
            {selectedCategory !== 'ALL'
              ? `CSV / JSON → "${selectedCategory}"`
              : 'Import CSV / JSON'}
          </button>
          <button
            onClick={onAddQuestion}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Add Question
          </button>
        </div>
      </div>

      {/* Category Pills */}
      {categoryStats.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              setSelectedCategory('ALL');
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
              selectedCategory === 'ALL'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            All ({questions.length})
          </button>
          {categoryStats.map((stat) => {
            const active = selectedCategory === stat.category;
            return (
              <button
                key={stat.category}
                onClick={() => {
                  setSelectedCategory(stat.category);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {stat.category} ({stat.total})
              </button>
            );
          })}
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search question text, options, or category..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex items-center gap-2.5">
          <select
            value={selectedDifficulty}
            onChange={(e) => {
              setSelectedDifficulty(e.target.value as Difficulty | 'ALL');
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="ALL">All Difficulties</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>

          {selectedCategory !== 'ALL' && (
            <button
              onClick={() => {
                if (
                  window.confirm(
                    `Delete all questions in category "${selectedCategory}"? This cannot be undone.`,
                  )
                ) {
                  void onDeleteCategory(selectedCategory).then(() => setSelectedCategory('ALL'));
                }
              }}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Category
            </button>
          )}
        </div>
      </div>

      {/* Question List */}
      {pageItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-700">No matching questions found.</p>
          <p className="text-xs text-slate-500">
            Try adjusting your filters or bulk-import a CSV/JSON file of MCQs.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {pageItems.map((q, idx) => {
            const globalNumber = (safePage - 1) * PAGE_SIZE + idx + 1;
            const letters = ['A', 'B', 'C', 'D'] as const;
            return (
              <div
                key={q.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 hover:border-slate-300 transition-colors"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-mono font-bold text-slate-400">#{globalNumber}</span>
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                        {q.category}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold capitalize ${
                          q.difficulty === 'easy'
                            ? 'bg-emerald-50 text-emerald-700'
                            : q.difficulty === 'hard'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {q.difficulty}
                      </span>
                      {(q.marks !== undefined || q.negativeMarks !== undefined) && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                          {q.marks !== undefined ? `+${q.marks}` : 'default'} /{' '}
                          {q.negativeMarks !== undefined ? `-${q.negativeMarks}` : 'default'}
                        </span>
                      )}
                      {q.timesServed > 0 && (
                        <span className="text-slate-400">Served {q.timesServed}×</span>
                      )}
                    </div>

                    <p className="text-sm font-medium text-slate-900 leading-relaxed">{q.questionText}</p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      {q.options.map((opt, oIdx) => {
                        const isCorrect = oIdx === q.correctIndex;
                        return (
                          <div
                            key={oIdx}
                            className={`px-3 py-1.5 rounded-xl border text-xs flex items-center gap-2 ${
                              isCorrect
                                ? 'bg-emerald-50/70 border-emerald-300 text-emerald-900 font-semibold'
                                : 'bg-slate-50 border-slate-200 text-slate-700'
                            }`}
                          >
                            <span
                              className={`w-5 h-5 rounded-md flex items-center justify-center text-[11px] font-bold shrink-0 ${
                                isCorrect ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {letters[oIdx]}
                            </span>
                            <span className="truncate">{opt}</span>
                          </div>
                        );
                      })}
                    </div>

                    {q.explanation && (
                      <p className="text-xs text-slate-500 pt-1">
                        <span className="font-semibold text-slate-600">Explanation:</span> {q.explanation}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => onEditQuestion(q)}
                      title="Edit question"
                      className="p-2 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => {
                        if (window.confirm('Delete this question?')) {
                          void onDeleteQuestion(q.id);
                        }
                      }}
                      title="Delete question"
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between bg-white rounded-2xl border border-slate-200 px-4 py-3 text-xs">
          <span className="text-slate-600">
            Showing {(safePage - 1) * PAGE_SIZE + 1}–
            {Math.min(safePage * PAGE_SIZE, filteredQuestions.length)} of {filteredQuestions.length}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 font-semibold text-slate-700">
              Page {safePage} / {totalPages}
            </span>
            <button
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
