import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  FileImage,
  FileText,
  FolderPlus,
  ImagePlus,
  KeyRound,
  Layers,
  Loader2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { bulkInsertQuestions } from '../db/database';
import { extractTextFromMediaFiles, type ExtractedMediaPage, type MediaExtractionProgress } from '../engine/mediaExtractor';
import {
  convertDraftsToQuestions,
  mergeQuestionsWithAnswerKey,
  parseAnswerKeyText,
  parseQuestionsFromOcrText,
  type ExtractedQuestionDraft,
} from '../engine/ocrMcqParser';
import type { Difficulty, OptionIndex, Question } from '../types/exam';
import type { ImportSummaryReport } from './BulkImportModal';

interface MediaImportModalProps {
  isOpen: boolean;
  initialTargetCategory?: string | null;
  existingCategories: string[];
  existingQuestions: Question[];
  onClose: () => void;
  onImported: (report: ImportSummaryReport) => void;
}

interface QueuedFile {
  id: string;
  file: File;
  previewUrl?: string;
}

export const MediaImportModal: React.FC<MediaImportModalProps> = ({
  isOpen,
  initialTargetCategory,
  existingCategories,
  existingQuestions,
  onClose,
  onImported,
}) => {
  const [step, setStep] = useState<'upload' | 'extracting' | 'review'>('upload');
  const [queuedFiles, setQueuedFiles] = useState<QueuedFile[]>([]);
  const [lastIsAnswerKey, setLastIsAnswerKey] = useState(true);
  const [targetCategory, setTargetCategory] = useState('');
  const [defaultMarks, setDefaultMarks] = useState('');
  const [defaultNegativeMarks, setDefaultNegativeMarks] = useState('');
  const [skipDuplicates, setSkipDuplicates] = useState(true);

  const [progress, setProgress] = useState<MediaExtractionProgress | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);

  const [extractedPages, setExtractedPages] = useState<ExtractedMediaPage[]>([]);
  const [answerKeyPage, setAnswerKeyPage] = useState<ExtractedMediaPage | null>(null);
  const [answerKeyText, setAnswerKeyText] = useState('');
  const [showAnswerKeyImage, setShowAnswerKeyImage] = useState(true);
  const [drafts, setDrafts] = useState<ExtractedQuestionDraft[]>([]);
  const [expandedSourceId, setExpandedSourceId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (initialTargetCategory && initialTargetCategory.trim()) {
      setTargetCategory(initialTargetCategory.trim());
    } else if (!targetCategory && existingCategories.length > 0) {
      setTargetCategory(existingCategories[0]);
    }
  }, [isOpen, initialTargetCategory, existingCategories, targetCategory]);

  // Clean up object URLs on unmount/reset
  const addFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList).filter((f) => {
      const lower = f.name.toLowerCase();
      return (
        f.type.startsWith('image/') ||
        f.type === 'application/pdf' ||
        lower.endsWith('.jpg') ||
        lower.endsWith('.jpeg') ||
        lower.endsWith('.png') ||
        lower.endsWith('.webp') ||
        lower.endsWith('.pdf')
      );
    });

    const mapped: QueuedFile[] = incoming.map((file) => ({
      id: crypto.randomUUID(),
      file,
      previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined,
    }));

    setQueuedFiles((prev) => [...prev, ...mapped]);
    setExtractError(null);
  };

  const moveFile = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= queuedFiles.length) return;
    const copy = [...queuedFiles];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    setQueuedFiles(copy);
  };

  const removeFile = (id: string) => {
    setQueuedFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  const resetAll = () => {
    queuedFiles.forEach((f) => {
      if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
    });
    setQueuedFiles([]);
    setExtractedPages([]);
    setAnswerKeyPage(null);
    setAnswerKeyText('');
    setDrafts([]);
    setExtractError(null);
    setProgress(null);
    setStep('upload');
  };

  const handleStartExtraction = async () => {
    if (queuedFiles.length === 0) return;
    setStep('extracting');
    setExtractError(null);

    try {
      const pages = await extractTextFromMediaFiles(
        queuedFiles.map((q) => q.file),
        (p) => setProgress(p),
      );

      if (pages.length === 0) {
        setExtractError('No readable pages were found in the uploaded files.');
        setStep('upload');
        return;
      }

      let questionPages = pages;
      let keyPage: ExtractedMediaPage | null = null;

      if (lastIsAnswerKey && pages.length >= 2) {
        keyPage = pages[pages.length - 1];
        questionPages = pages.slice(0, -1);
      } else if (lastIsAnswerKey && pages.length === 1) {
        // Only 1 page uploaded: treat it as a question page (user can pick answer manually)
        questionPages = pages;
      }

      setExtractedPages(questionPages);
      setAnswerKeyPage(keyPage);
      setAnswerKeyText(keyPage?.text ?? '');

      // Parse questions sequentially across pages
      let nextAutoNum = 1;
      let allDrafts: ExtractedQuestionDraft[] = [];
      for (const page of questionPages) {
        const parsed = parseQuestionsFromOcrText(page.text, {
          startingNumber: nextAutoNum,
          sourceLabel: page.label,
          sourcePreviewUrl: page.previewUrl,
        });
        if (parsed.length > 0) {
          const maxNum = Math.max(...parsed.map((d) => d.questionNumber));
          nextAutoNum = maxNum + 1;
          allDrafts = allDrafts.concat(parsed);
        }
      }

      if (keyPage) {
        const keyMap = parseAnswerKeyText(keyPage.text);
        allDrafts = mergeQuestionsWithAnswerKey(allDrafts, keyMap);
      }

      setDrafts(allDrafts);
      setStep('review');
    } catch (err) {
      setExtractError(`Extraction failed: ${(err as Error).message}`);
      setStep('upload');
    }
  };

  const handleApplyAnswerKeyText = () => {
    const keyMap = parseAnswerKeyText(answerKeyText);
    setDrafts((prev) => mergeQuestionsWithAnswerKey(prev, keyMap));
  };

  const parsedKeyCount = useMemo(() => parseAnswerKeyText(answerKeyText).size, [answerKeyText]);

  const existingSignaturesInCategory = useMemo(() => {
    const catLower = targetCategory.trim().toLowerCase();
    const set = new Set<string>();
    for (const q of existingQuestions) {
      if (q.category.trim().toLowerCase() === catLower) {
        set.add(q.questionText.trim().toLowerCase());
      }
    }
    return set;
  }, [existingQuestions, targetCategory]);

  const { readyDrafts, duplicateDraftIds, incompleteCount } = useMemo(() => {
    const dupIds = new Set<string>();
    const ready: ExtractedQuestionDraft[] = [];
    let incomplete = 0;

    for (const d of drafts) {
      const validFields =
        d.questionText.trim().length > 0 &&
        d.options.every((o) => o.trim().length > 0) &&
        d.correctIndex !== null;

      if (!validFields) {
        incomplete += 1;
        continue;
      }

      if (skipDuplicates && existingSignaturesInCategory.has(d.questionText.trim().toLowerCase())) {
        dupIds.add(d.id);
        continue;
      }

      ready.push(d);
    }

    return { readyDrafts: ready, duplicateDraftIds: dupIds, incompleteCount: incomplete };
  }, [drafts, skipDuplicates, existingSignaturesInCategory]);

  if (!isOpen) return null;

  const handleImportDrafts = async (keepAdding: boolean) => {
    if (!targetCategory.trim() || readyDrafts.length === 0) return;
    setImporting(true);
    try {
      const parsedMarks = defaultMarks.trim() ? Number(defaultMarks) : undefined;
      const parsedNeg = defaultNegativeMarks.trim() ? Number(defaultNegativeMarks) : undefined;
      const hydrated = convertDraftsToQuestions(
        readyDrafts,
        targetCategory.trim(),
        parsedMarks !== undefined && Number.isFinite(parsedMarks) ? parsedMarks : undefined,
        parsedNeg !== undefined && Number.isFinite(parsedNeg) ? parsedNeg : undefined,
      );
      const inserted = await bulkInsertQuestions(hydrated);
      onImported({
        inserted,
        skippedDuplicates: duplicateDraftIds.size,
        categoryLabel: targetCategory.trim(),
      });
      resetAll();
      if (!keepAdding) {
        onClose();
      }
    } finally {
      setImporting(false);
    }
  };

  const letters = ['A', 'B', 'C', 'D'] as const;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-5xl w-full max-h-[93vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <ImagePlus className="w-5 h-5 text-indigo-600" />
              Import MCQs from Images (JPG / PNG) or PDF
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload question pages and place the numbered Answer Key as the last image or last PDF page.
            </p>
          </div>
          <button
            onClick={() => {
              resetAll();
              onClose();
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step 1: Upload */}
        {step === 'upload' && (
          <>
            <div className="p-6 overflow-y-auto space-y-5">
              {extractError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                  {extractError}
                </div>
              )}

              {/* Target Category */}
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                    <FolderPlus className="w-4 h-4 text-indigo-600" />
                    Target Category (questions will be added here)
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={skipDuplicates}
                      onChange={(e) => setSkipDuplicates(e.target.checked)}
                      className="rounded text-indigo-600"
                    />
                    Skip duplicates already in category
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Category Name *
                    </label>
                    <input
                      type="text"
                      list="media-target-cats"
                      value={targetCategory}
                      onChange={(e) => setTargetCategory(e.target.value)}
                      placeholder="e.g. Communication"
                      className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <datalist id="media-target-cats">
                      {existingCategories.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      +Marks override (optional)
                    </label>
                    <input
                      type="number"
                      step="0.25"
                      min="0"
                      value={defaultMarks}
                      onChange={(e) => setDefaultMarks(e.target.value)}
                      placeholder="Use exam pattern default"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      -Negative Marks (optional)
                    </label>
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      value={defaultNegativeMarks}
                      onChange={(e) => setDefaultNegativeMarks(e.target.value)}
                      placeholder="Use exam pattern default"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    />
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

              {/* Dropzone */}
              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.files.length > 0) addFiles(e.dataTransfer.files);
                }}
                className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-indigo-400 rounded-2xl p-6 bg-slate-50/70 cursor-pointer transition-colors"
              >
                <FileImage className="w-8 h-8 text-indigo-500 mb-2" />
                <span className="text-sm font-semibold text-slate-800">
                  Drop JPEG, PNG, or PDF files here (multiple allowed), or click to select
                </span>
                <span className="text-xs text-slate-500 mt-1 text-center max-w-xl">
                  Upload question images/pages first, and put the answer key (e.g. 1. B, 2. A, 3. D...) as
                  the <strong>last image</strong> or <strong>last PDF page</strong>. Runs locally in your browser!
                </span>
                <input
                  type="file"
                  multiple
                  accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      addFiles(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />
              </label>

              {/* Queued Files Order */}
              {queuedFiles.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      Uploaded Files Order ({queuedFiles.length})
                    </span>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-indigo-800 bg-indigo-50 px-3 py-1.5 rounded-lg border border-indigo-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={lastIsAnswerKey}
                        onChange={(e) => setLastIsAnswerKey(e.target.checked)}
                        className="rounded text-indigo-600"
                      />
                      Last image / last PDF page is the Answer Key
                    </label>
                  </div>

                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden bg-white">
                    {queuedFiles.map((item, idx) => {
                      const isLast = idx === queuedFiles.length - 1;
                      const isAnswerFile =
                        lastIsAnswerKey && isLast && (queuedFiles.length > 1 || item.file.name.toLowerCase().endsWith('.pdf'));

                      return (
                        <div key={item.id} className="p-3 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            {item.previewUrl ? (
                              <img
                                src={item.previewUrl}
                                alt={item.file.name}
                                className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                                <FileText className="w-5 h-5" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 truncate flex items-center gap-2">
                                <span>
                                  {idx + 1}. {item.file.name}
                                </span>
                                {isAnswerFile && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                                    {item.file.name.toLowerCase().endsWith('.pdf')
                                      ? 'Last PDF Page = Answer Key'
                                      : 'Answer Key Image'}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {(item.file.size / 1024).toFixed(1)} KB
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveFile(idx, -1)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 disabled:opacity-30"
                              title="Move up"
                            >
                              <ArrowUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === queuedFiles.length - 1}
                              onClick={() => moveFile(idx, 1)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 disabled:opacity-30"
                              title="Move down"
                            >
                              <ArrowDown className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeFile(item.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                              title="Remove file"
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
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                Tip: Clear, cropped images with numbered questions (1., 2., ...) and (A)–(D) options give the best OCR accuracy.
              </span>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    resetAll();
                    onClose();
                  }}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-200/70"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={queuedFiles.length === 0 || !targetCategory.trim()}
                  onClick={() => void handleStartExtraction()}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Sparkles className="w-4 h-4" />
                  Extract Questions & Answers
                </button>
              </div>
            </div>
          </>
        )}

        {/* Step 2: Extracting */}
        {step === 'extracting' && (
          <div className="p-12 flex flex-col items-center justify-center text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Loader2 className="w-7 h-7 animate-spin" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">
                {progress?.stage ?? 'Initializing OCR & PDF reader...'}
              </h3>
              <p className="text-xs text-slate-500">
                Page {progress?.currentPage ?? 1} of {progress?.totalPages ?? queuedFiles.length}
                {progress?.ocrPercent !== undefined ? ` • OCR ${progress.ocrPercent}%` : ''}
              </p>
            </div>
            <div className="w-full max-w-md h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-indigo-600 transition-all"
                style={{
                  width: `${
                    progress
                      ? Math.min(100, Math.round((progress.currentPage / Math.max(1, progress.totalPages)) * 100))
                      : 15
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Step 3: Review & Match */}
        {step === 'review' && (
          <>
            <div className="p-6 overflow-y-auto space-y-5">
              {/* Summary & Target Category Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                  <span className="inline-flex items-center gap-1.5 text-emerald-700">
                    <CheckCircle2 className="w-4 h-4" />
                    {readyDrafts.length} ready for &ldquo;{targetCategory.trim()}&rdquo;
                  </span>
                  {incompleteCount > 0 && (
                    <span className="inline-flex items-center gap-1.5 text-amber-700">
                      <AlertTriangle className="w-4 h-4" />
                      {incompleteCount} need answer or option fix
                    </span>
                  )}
                  {duplicateDraftIds.size > 0 && (
                    <span className="text-slate-600">
                      • {duplicateDraftIds.size} duplicate(s) already in category
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const newNum =
                        drafts.length > 0 ? Math.max(...drafts.map((d) => d.questionNumber)) + 1 : 1;
                      setDrafts((prev) => [
                        ...prev,
                        {
                          id: crypto.randomUUID(),
                          questionNumber: newNum,
                          questionText: '',
                          options: ['', '', '', ''],
                          correctIndex: null,
                          difficulty: 'medium',
                          sourceLabel: 'Manual entry',
                        },
                      ]);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    + Add Blank Question
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep('upload')}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Back to Files
                  </button>
                </div>
              </div>

              {/* Answer Key Image + Quick Matcher Panel */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                    <KeyRound className="w-4 h-4 text-amber-600" />
                    Answer Key Matcher ({parsedKeyCount} numbered answers detected)
                  </div>
                  {answerKeyPage && (
                    <button
                      type="button"
                      onClick={() => setShowAnswerKeyImage((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 hover:underline"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {showAnswerKeyImage ? 'Hide Answer Key Image' : 'Show Answer Key Image'}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                  {answerKeyPage && showAnswerKeyImage && (
                    <div className="rounded-xl border border-amber-200 bg-white p-2 max-h-56 overflow-auto">
                      <img
                        src={answerKeyPage.previewUrl}
                        alt="Answer Key Page"
                        className="w-full h-auto rounded-lg"
                      />
                    </div>
                  )}

                  <div className={!answerKeyPage || !showAnswerKeyImage ? 'lg:col-span-2 space-y-2' : 'space-y-2'}>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Detected / Editable Answer Key (format: 1. B, 2. A, 3. D — click Apply to sync answers)
                    </label>
                    <textarea
                      rows={4}
                      value={answerKeyText}
                      onChange={(e) => setAnswerKeyText(e.target.value)}
                      placeholder="1. B  2. A  3. D  4. C"
                      className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500">
                        You can verify against the answer key image and fix any OCR character right here.
                      </span>
                      <button
                        type="button"
                        onClick={handleApplyAnswerKeyText}
                        className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0"
                      >
                        Apply Answer Key
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Extracted Questions Editor List */}
              {drafts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center space-y-2">
                  <p className="text-sm font-semibold text-slate-700">
                    No numbered MCQs were auto-detected from the OCR text.
                  </p>
                  <p className="text-xs text-slate-500">
                    Check the raw page text below or click &ldquo;+ Add Blank Question&rdquo; to enter them
                    while viewing the uploaded image.
                  </p>
                  {extractedPages.map((pg) => (
                    <div key={pg.id} className="text-left mt-4 rounded-xl border border-slate-200 p-3 bg-slate-50">
                      <div className="text-xs font-bold text-slate-700 mb-1">{pg.label}</div>
                      <pre className="text-[11px] text-slate-600 whitespace-pre-wrap font-mono">
                        {pg.text || '(No text detected)'}
                      </pre>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  {drafts.map((draft) => {
                    const isDup = duplicateDraftIds.has(draft.id);
                    const needsFix =
                      !draft.questionText.trim() ||
                      draft.options.some((o) => !o.trim()) ||
                      draft.correctIndex === null;
                    const showSource = expandedSourceId === draft.id;

                    return (
                      <div
                        key={draft.id}
                        className={`rounded-2xl border p-4 space-y-3 ${
                          isDup
                            ? 'border-slate-200 bg-slate-50 opacity-75'
                            : needsFix
                              ? 'border-amber-300 bg-amber-50/30'
                              : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-bold text-slate-700">Q#</span>
                            <input
                              type="number"
                              min={1}
                              value={draft.questionNumber}
                              onChange={(e) => {
                                const val = Math.max(1, Number(e.target.value) || 1);
                                setDrafts((prev) =>
                                  prev.map((d) => (d.id === draft.id ? { ...d, questionNumber: val } : d)),
                                );
                              }}
                              className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold"
                            />
                            <span className="text-[11px] text-slate-400">{draft.sourceLabel}</span>
                            {isDup && (
                              <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold">
                                Duplicate in bank (skipped)
                              </span>
                            )}
                            {needsFix && !isDup && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                                {draft.correctIndex === null ? 'Select Answer' : 'Complete Options'}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            {draft.sourcePreviewUrl && (
                              <button
                                type="button"
                                onClick={() => setExpandedSourceId(showSource ? null : draft.id)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                {showSource ? 'Hide Image' : 'View Image'}
                              </button>
                            )}
                            <select
                              value={draft.difficulty}
                              onChange={(e) => {
                                const diff = e.target.value as Difficulty;
                                setDrafts((prev) =>
                                  prev.map((d) => (d.id === draft.id ? { ...d, difficulty: diff } : d)),
                                );
                              }}
                              className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
                            >
                              <option value="easy">Easy</option>
                              <option value="medium">Medium</option>
                              <option value="hard">Hard</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => setDrafts((prev) => prev.filter((d) => d.id !== draft.id))}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                              title="Remove question"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {showSource && draft.sourcePreviewUrl && (
                          <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 max-h-64 overflow-auto">
                            <img
                              src={draft.sourcePreviewUrl}
                              alt={draft.sourceLabel}
                              className="w-full h-auto rounded-lg"
                            />
                          </div>
                        )}

                        <textarea
                          rows={2}
                          value={draft.questionText}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDrafts((prev) =>
                              prev.map((d) => (d.id === draft.id ? { ...d, questionText: val } : d)),
                            );
                          }}
                          placeholder="Question text..."
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {draft.options.map((opt, oIdx) => {
                            const selected = draft.correctIndex === oIdx;
                            return (
                              <div
                                key={oIdx}
                                className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 ${
                                  selected
                                    ? 'border-emerald-400 bg-emerald-50/70'
                                    : 'border-slate-200 bg-slate-50/50'
                                }`}
                              >
                                <input
                                  type="radio"
                                  name={`ans-${draft.id}`}
                                  checked={selected}
                                  onChange={() =>
                                    setDrafts((prev) =>
                                      prev.map((d) =>
                                        d.id === draft.id ? { ...d, correctIndex: oIdx as OptionIndex } : d,
                                      ),
                                    )
                                  }
                                  className="text-emerald-600 cursor-pointer"
                                />
                                <span className="text-xs font-bold text-slate-700 w-4">
                                  {letters[oIdx]}
                                </span>
                                <input
                                  type="text"
                                  value={opt}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setDrafts((prev) =>
                                      prev.map((d) => {
                                        if (d.id !== draft.id) return d;
                                        const nextOpts = [...d.options] as [
                                          string,
                                          string,
                                          string,
                                          string,
                                        ];
                                        nextOpts[oIdx] = val;
                                        return { ...d, options: nextOpts };
                                      }),
                                    );
                                  }}
                                  placeholder={`Option ${letters[oIdx]}`}
                                  className="flex-1 bg-transparent text-xs focus:outline-none"
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-500">
                Only questions with all 4 options and a selected answer will be imported.
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    resetAll();
                    onClose();
                  }}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-200/70"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={importing || readyDrafts.length === 0 || !targetCategory.trim()}
                  onClick={() => void handleImportDrafts(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Layers className="w-3.5 h-3.5" />
                  Import & Upload More Images
                </button>
                <button
                  type="button"
                  disabled={importing || readyDrafts.length === 0 || !targetCategory.trim()}
                  onClick={() => void handleImportDrafts(false)}
                  className="px-5 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {importing
                    ? 'Saving...'
                    : `Import ${readyDrafts.length} Questions to "${targetCategory.trim() || '...'}"`}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
