import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  FolderPlus,
  Layers,
  X,
} from 'lucide-react';
import {
  hydrateImportedQuestions,
  parseCsvQuestions,
  parseJsonQuestions,
  prepareImportBatch,
  SAMPLE_CSV_TEMPLATE,
  SAMPLE_JSON_TEMPLATE,
  type ImportCategoryMode,
} from '../engine/importer';
import { bulkInsertQuestions } from '../db/database';
import type { ImportPreviewResult, Question } from '../types/exam';

export interface ImportSummaryReport {
  inserted: number;
  skippedDuplicates: number;
  categoryLabel: string;
}

interface BulkImportModalProps {
  isOpen: boolean;
  initialTargetCategory?: string | null;
  existingCategories: string[];
  existingQuestions: Question[];
  onClose: () => void;
  onImported: (report: ImportSummaryReport) => void;
}

function downloadTextFile(filename: string, content: string, mime = 'text/plain') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const BulkImportModal: React.FC<BulkImportModalProps> = ({
  isOpen,
  initialTargetCategory,
  existingCategories,
  existingQuestions,
  onClose,
  onImported,
}) => {
  const [format, setFormat] = useState<'csv' | 'json'>('csv');
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);

  const [categoryMode, setCategoryMode] = useState<ImportCategoryMode>('from_file');
  const [targetCategory, setTargetCategory] = useState('');
  const [skipExistingDuplicates, setSkipExistingDuplicates] = useState(true);

  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (initialTargetCategory && initialTargetCategory.trim()) {
      setCategoryMode('force_category');
      setTargetCategory(initialTargetCategory.trim());
    } else {
      setCategoryMode('from_file');
      setTargetCategory(existingCategories[0] ?? '');
    }
  }, [isOpen, initialTargetCategory, existingCategories]);

  const prepared = useMemo(() => {
    if (!preview) return null;
    return prepareImportBatch(preview.validQuestions, existingQuestions, {
      mode: categoryMode,
      targetCategory,
      skipExistingDuplicates,
    });
  }, [preview, existingQuestions, categoryMode, targetCategory, skipExistingDuplicates]);

  if (!isOpen) return null;

  const analyzeContent = (text: string, detectedFormat: 'csv' | 'json') => {
    if (!text.trim()) {
      setPreview(null);
      return;
    }
    const res = detectedFormat === 'json' ? parseJsonQuestions(text) : parseCsvQuestions(text);
    setPreview(res);
  };

  const handleFile = async (file: File) => {
    const ext = file.name.toLowerCase().endsWith('.json') ? 'json' : 'csv';
    setFormat(ext);
    setFileName(file.name);
    const text = await file.text();
    setRawText(text);
    analyzeContent(text, ext);
  };

  const handleConfirmImport = async (keepOpenForAnotherBatch: boolean) => {
    if (!prepared || prepared.readyToInsert.length === 0) return;
    if (categoryMode !== 'from_file' && !targetCategory.trim()) return;

    setImporting(true);
    setProgress({ done: 0, total: prepared.readyToInsert.length });
    try {
      const hydrated = hydrateImportedQuestions(prepared.readyToInsert);
      const inserted = await bulkInsertQuestions(hydrated, 1000, (done, total) => {
        setProgress({ done, total });
      });
      onImported({
        inserted,
        skippedDuplicates:
          prepared.skippedExistingDuplicates + prepared.skippedBatchDuplicatesAfterRetarget,
        categoryLabel: prepared.effectiveCategoryLabel,
      });
      setRawText('');
      setFileName(null);
      setPreview(null);
      if (!keepOpenForAnotherBatch) {
        onClose();
      }
    } finally {
      setImporting(false);
      setProgress(null);
    }
  };

  const needsCategoryName = categoryMode !== 'from_file' && !targetCategory.trim();
  const readyCount = prepared?.readyToInsert.length ?? 0;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {categoryMode !== 'from_file' && targetCategory.trim()
                ? `Import MCQs into "${targetCategory.trim()}"`
                : 'Bulk Import MCQ Questions'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload batches repeatedly to any specific category or import multi-category files.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {/* Category Destination Rules */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-indigo-950">
                <FolderPlus className="w-4 h-4 text-indigo-600" />
                Category Destination
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={skipExistingDuplicates}
                  onChange={(e) => setSkipExistingDuplicates(e.target.checked)}
                  className="rounded text-indigo-600"
                />
                Skip duplicates already in bank
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setCategoryMode('force_category')}
                className={`text-left p-2.5 rounded-xl border text-xs transition-all ${
                  categoryMode === 'force_category'
                    ? 'bg-white border-indigo-500 ring-2 ring-indigo-200 text-indigo-950'
                    : 'bg-white/70 border-slate-200 text-slate-700 hover:bg-white'
                }`}
              >
                <div className="font-bold">Upload to Specific Category</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  All rows go into one chosen category
                </div>
              </button>

              <button
                type="button"
                onClick={() => setCategoryMode('filter_category')}
                className={`text-left p-2.5 rounded-xl border text-xs transition-all ${
                  categoryMode === 'filter_category'
                    ? 'bg-white border-indigo-500 ring-2 ring-indigo-200 text-indigo-950'
                    : 'bg-white/70 border-slate-200 text-slate-700 hover:bg-white'
                }`}
              >
                <div className="font-bold">Filter File by Category</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Import only matching rows from file
                </div>
              </button>

              <button
                type="button"
                onClick={() => setCategoryMode('from_file')}
                className={`text-left p-2.5 rounded-xl border text-xs transition-all ${
                  categoryMode === 'from_file'
                    ? 'bg-white border-indigo-500 ring-2 ring-indigo-200 text-indigo-950'
                    : 'bg-white/70 border-slate-200 text-slate-700 hover:bg-white'
                }`}
              >
                <div className="font-bold">Use File&apos;s Category Column</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Import all categories found in file
                </div>
              </button>
            </div>

            {categoryMode !== 'from_file' && (
              <div className="space-y-2 pt-1">
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="flex-1">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Target Category Name (select existing or type new, e.g. Communication)
                    </label>
                    <input
                      type="text"
                      list="import-target-categories"
                      value={targetCategory}
                      onChange={(e) => setTargetCategory(e.target.value)}
                      placeholder="e.g. Communication"
                      className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <datalist id="import-target-categories">
                      {existingCategories.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>
                </div>

                {existingCategories.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-500 mr-1">Quick pick:</span>
                    {existingCategories.slice(0, 10).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setTargetCategory(cat)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                          targetCategory.trim().toLowerCase() === cat.toLowerCase()
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Format + Template downloads */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setFormat('csv');
                  analyzeContent(rawText, 'csv');
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                  format === 'csv' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                CSV Format
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormat('json');
                  analyzeContent(rawText, 'json');
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                  format === 'json' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                JSON Format
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => downloadTextFile('mockcraft_sample.csv', SAMPLE_CSV_TEMPLATE, 'text/csv')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100"
              >
                <Download className="w-3.5 h-3.5" />
                Sample CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile('mockcraft_sample.json', SAMPLE_JSON_TEMPLATE, 'application/json')
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100"
              >
                <Download className="w-3.5 h-3.5" />
                Sample JSON
              </button>
            </div>
          </div>

          {/* File dropzone */}
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files?.[0];
              if (file) void handleFile(file);
            }}
            className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-indigo-400 rounded-xl p-5 bg-slate-50/70 cursor-pointer transition-colors"
          >
            <FileUp className="w-7 h-7 text-indigo-500 mb-1.5" />
            <span className="text-sm font-semibold text-slate-800">
              {fileName ? `Loaded: ${fileName}` : 'Drop a .csv or .json file here, or click to browse'}
            </span>
            <span className="text-xs text-slate-500 mt-1 text-center">
              Required: question, 4 options (optionA..D or options[]), answer (A/B/C/D, 1-4, or option text).
              {categoryMode === 'force_category' && targetCategory.trim()
                ? ` Category column is optional — all rows will go to "${targetCategory.trim()}".`
                : ''}
            </span>
            <input
              type="file"
              accept=".csv,.json,text/csv,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFile(f);
              }}
            />
          </label>

          {/* Or paste raw text */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700">Or paste CSV / JSON directly</label>
              {rawText && (
                <button
                  type="button"
                  onClick={() => {
                    setRawText('');
                    setFileName(null);
                    setPreview(null);
                  }}
                  className="text-xs text-slate-500 hover:text-slate-700"
                >
                  Clear
                </button>
              )}
            </div>
            <textarea
              rows={4}
              value={rawText}
              onChange={(e) => {
                const val = e.target.value;
                setRawText(val);
                analyzeContent(val, format);
              }}
              placeholder={
                format === 'csv'
                  ? 'question,optionA,optionB,optionC,optionD,answer,difficulty,explanation\n"What is noise in communication?","Feedback","Interference","Encoding","Channel","B","easy","Noise distorts the message."'
                  : '[{"question":"What is noise?","options":["Feedback","Interference","Encoding","Channel"],"answer":"B"}]'
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Live Validation Summary */}
          {preview && prepared && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                  <CheckCircle2 className="w-4 h-4" />
                  {prepared.readyToInsert.length} new MCQs ready
                  {categoryMode !== 'from_file' && targetCategory.trim()
                    ? ` for "${targetCategory.trim()}"`
                    : ''}
                </span>
                {prepared.filteredOutByCategory > 0 && (
                  <span className="inline-flex items-center gap-1 text-slate-600">
                    • {prepared.filteredOutByCategory} other-category rows filtered out
                  </span>
                )}
                {prepared.skippedExistingDuplicates +
                  prepared.skippedBatchDuplicatesAfterRetarget +
                  preview.duplicateCountInBatch >
                  0 && (
                  <span className="inline-flex items-center gap-1.5 text-amber-700">
                    <FileSpreadsheet className="w-4 h-4" />
                    {prepared.skippedExistingDuplicates +
                      prepared.skippedBatchDuplicatesAfterRetarget +
                      preview.duplicateCountInBatch}{' '}
                    duplicates skipped
                  </span>
                )}
                {preview.errors.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-rose-700">
                    <AlertCircle className="w-4 h-4" />
                    {preview.errors.length} invalid rows
                  </span>
                )}
              </div>

              {preview.errors.length > 0 && (
                <div className="max-h-28 overflow-y-auto rounded-lg bg-white border border-rose-200 p-2.5 space-y-1 text-xs text-rose-700">
                  {preview.errors.slice(0, 30).map((err, idx) => (
                    <div key={idx}>
                      <span className="font-semibold">Row {err.rowNumber}:</span> {err.reason}
                      {err.rawPreview && <span className="text-slate-500 ml-1">({err.rawPreview}...)</span>}
                    </div>
                  ))}
                </div>
              )}

              {prepared.readyToInsert.length > 0 && (
                <div className="text-xs text-slate-600">
                  <span className="font-semibold">Preview first question:</span>{' '}
                  {prepared.readyToInsert[0].questionText} (
                  <span className="font-medium text-indigo-700">
                    {prepared.readyToInsert[0].category}
                  </span>
                  )
                </div>
              )}
            </div>
          )}

          {progress && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-medium text-indigo-700">
                <span>Importing to IndexedDB...</span>
                <span>
                  {progress.done} / {progress.total}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-indigo-100 overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all"
                  style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] text-slate-500">
            {needsCategoryName ? 'Enter a target category name above to continue.' : ''}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={importing}
              className="px-4 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-200/70"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={importing || needsCategoryName || readyCount === 0}
              onClick={() => void handleConfirmImport(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Layers className="w-3.5 h-3.5" />
              Import & Add Another Batch
            </button>
            <button
              type="button"
              disabled={importing || needsCategoryName || readyCount === 0}
              onClick={() => void handleConfirmImport(false)}
              className="px-5 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {importing ? 'Importing...' : `Import ${readyCount} Questions`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
