import type { Difficulty, OptionIndex, Question } from '../types/exam';

export interface ExtractedQuestionDraft {
  id: string;
  questionNumber: number;
  questionText: string;
  options: [string, string, string, string];
  correctIndex: OptionIndex | null;
  explanation?: string;
  difficulty: Difficulty;
  sourceLabel: string;
  sourcePreviewUrl?: string;
}

function cleanWhitespace(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function letterToIndex(ch: string): OptionIndex | null {
  const upper = ch.trim().toUpperCase();
  if (upper === 'A' || upper === '1') return 0;
  if (upper === 'B' || upper === '2') return 1;
  if (upper === 'C' || upper === '3') return 2;
  if (upper === 'D' || upper === '4') return 3;
  return null;
}

/**
 * Extracts a map of questionNumber -> OptionIndex from OCR / text of an answer key image/page.
 * Supports formats like:
 * - "1. B  2. A  3. D"
 * - "1) (B), 2) (C)"
 * - "Q1 - A, Q2 - D"
 * - Tabular grids where a row of numbers is followed by a row of A-D letters.
 */
export function parseAnswerKeyText(rawText: string): Map<number, OptionIndex> {
  const result = new Map<number, OptionIndex>();
  const text = rawText.replace(/\r\n/g, '\n');

  // Pass 1: Paired question-number + option-letter patterns (must be on the same line)
  const pairRegex =
    /(?:^|[\s,;|\n])(?:Q(?:uestion)?\.?[ \t]*)?[\(\[]?(\d{1,4})[\)\]]?(?:[ \t]*[.):\-=>]+[ \t]*|[ \t]+)[\(\[]?([A-Da-d])[\)\]]?(?=$|[\s,;|\n.])/g;

  let match: RegExpExecArray | null;
  while ((match = pairRegex.exec(text)) !== null) {
    const qNum = Number(match[1]);
    const idx = letterToIndex(match[2]);
    if (Number.isInteger(qNum) && qNum > 0 && idx !== null) {
      result.set(qNum, idx);
    }
  }

  // Pass 2: Also support numeric answers wrapped in parens/brackets e.g. "1. (2)" or "1 - [3]"
  const numOptRegex =
    /(?:^|[\s,;|\n])(?:Q(?:uestion)?\.?[ \t]*)?(\d{1,4})[ \t]*[.):\-=>]+[ \t]*[\(\[]([1-4])[\)\]]/g;
  while ((match = numOptRegex.exec(text)) !== null) {
    const qNum = Number(match[1]);
    const idx = letterToIndex(match[2]);
    if (Number.isInteger(qNum) && qNum > 0 && idx !== null && !result.has(qNum)) {
      result.set(qNum, idx);
    }
  }

  // Pass 3: Tabular row pairing (e.g. "1 2 3 4 5" followed on next line by "B A D C A")
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  for (let i = 0; i < lines.length - 1; i++) {
    const nums = lines[i].split(/[\s,|]+/).filter(Boolean);
    const lets = lines[i + 1].split(/[\s,|]+/).filter(Boolean);
    const allNums = nums.length >= 2 && nums.every((t) => /^\d{1,4}$/.test(t));
    const allLetters =
      lets.length === nums.length && lets.every((t) => /^[\(\[]?[A-Da-d][\)\]]?$/.test(t));

    if (allNums && allLetters) {
      for (let k = 0; k < nums.length; k++) {
        const qNum = Number(nums[k]);
        const cleanLet = lets[k].replace(/[\(\)\[\]]/g, '');
        const idx = letterToIndex(cleanLet);
        if (Number.isInteger(qNum) && qNum > 0 && idx !== null && !result.has(qNum)) {
          result.set(qNum, idx);
        }
      }
      i += 1; // Skip paired letter row
    }
  }

  return result;
}

interface OptionMatchSet {
  questionBody: string;
  options: [string, string, string, string];
  inlineAnswer: OptionIndex | null;
  explanation?: string;
}

function extractInlineAnswerAndExplanation(tail: string): {
  cleanedTail: string;
  inlineAnswer: OptionIndex | null;
  explanation?: string;
} {
  let cleanedTail = tail;
  let inlineAnswer: OptionIndex | null = null;
  let explanation: string | undefined;

  const expMatch = cleanedTail.match(/(?:^|\n)\s*(?:Explanation|Solution|Exp)\s*[:\-]\s*([\s\S]+)$/i);
  if (expMatch) {
    explanation = cleanWhitespace(expMatch[1]);
    cleanedTail = cleanedTail.slice(0, expMatch.index).trim();
  }

  const ansMatch = cleanedTail.match(
    /(?:^|\n)\s*(?:Ans(?:wer)?|Correct(?:\s+Option)?)\s*[:\-]\s*[\(\[]?([A-Da-d1-4])[\)\]]?\b.*$/i,
  );
  if (ansMatch) {
    inlineAnswer = letterToIndex(ansMatch[1]);
    cleanedTail = cleanedTail.slice(0, ansMatch.index).trim();
  }

  return { cleanedTail, inlineAnswer, explanation };
}

function extractOptionsFromBlock(blockText: string): OptionMatchSet {
  const { cleanedTail, inlineAnswer, explanation } = extractInlineAnswerAndExplanation(blockText);
  const text = cleanedTail;

  // Ordered marker strategies from most specific to flexible
  const markerPatterns: RegExp[] = [
    // (A) ... (B) ... (C) ... (D) ... or [A] ... [B] ...
    /(?:^|[\s\n])[\(\[]([A-Da-d])[\)\]]\s+/g,
    // A) ... B) ... C) ... D) ...
    /(?:^|\n|\s{2,})([A-Da-d])\)\s+/g,
    // A. ... B. ... C. ... D. ...
    /(?:^|\n|\s{2,})([A-Da-d])\.\s+/g,
    // (1) ... (2) ... (3) ... (4) ...
    /(?:^|[\s\n])[\(\[]([1-4])[\)\]]\s+/g,
  ];

  for (const regex of markerPatterns) {
    const hits: { letter: OptionIndex; markerStart: number; contentStart: number }[] = [];
    let m: RegExpExecArray | null;
    regex.lastIndex = 0;

    while ((m = regex.exec(text)) !== null) {
      const idx = letterToIndex(m[1]);
      if (idx === null) continue;
      // Only accept A -> B -> C -> D in strictly increasing sequence
      if (idx === hits.length) {
        hits.push({
          letter: idx,
          markerStart: m.index,
          contentStart: m.index + m[0].length,
        });
        if (hits.length === 4) break;
      }
    }

    if (hits.length === 4) {
      const questionBody = cleanWhitespace(text.slice(0, hits[0].markerStart)).replace(/\n+/g, ' ');
      const optA = cleanWhitespace(text.slice(hits[0].contentStart, hits[1].markerStart)).replace(/\n+/g, ' ');
      const optB = cleanWhitespace(text.slice(hits[1].contentStart, hits[2].markerStart)).replace(/\n+/g, ' ');
      const optC = cleanWhitespace(text.slice(hits[2].contentStart, hits[3].markerStart)).replace(/\n+/g, ' ');
      const optD = cleanWhitespace(text.slice(hits[3].contentStart)).replace(/\n+/g, ' ');

      if (questionBody && optA && optB && optC && optD) {
        return {
          questionBody,
          options: [optA, optB, optC, optD],
          inlineAnswer,
          explanation,
        };
      }
    }
  }

  // Fallback if OCR didn't cleanly preserve all 4 markers: keep raw text editable
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  return {
    questionBody: lines[0] ?? cleanWhitespace(text),
    options: [lines[1] ?? '', lines[2] ?? '', lines[3] ?? '', lines[4] ?? ''],
    inlineAnswer,
    explanation,
  };
}

/**
 * Parses one or more MCQs from raw OCR/PDF page text.
 * Handles both multi-question pages ("1. ... 2. ...") and single-question images without numbers.
 */
export function parseQuestionsFromOcrText(
  rawText: string,
  options: {
    startingNumber?: number;
    sourceLabel: string;
    sourcePreviewUrl?: string;
  },
): ExtractedQuestionDraft[] {
  const text = cleanWhitespace(rawText);
  if (!text) return [];

  const lines = text.split('\n');
  const blocks: { questionNumber: number; text: string }[] = [];

  // Match lines starting a numbered question: "1. ...", "1) ...", "Q1. ...", "Q. 12: ...", "Question 5."
  const questionStartRegex = /^(?:Q(?:uestion)?\.?\s*)?(\d{1,4})\s*[.):\-]\s+(.+)$/i;

  let currentNum: number | null = null;
  let currentLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    const match = trimmed.match(questionStartRegex);
    if (match) {
      const candidateNum = Number(match[1]);
      // Guard against numbered options "(1)" or years like "2024."
      const looksLikeOption1to4 = /^\(\d\)/.test(trimmed);
      if (!looksLikeOption1to4 && candidateNum > 0 && candidateNum < 2000) {
        if (currentLines.length > 0 && currentNum !== null) {
          blocks.push({ questionNumber: currentNum, text: currentLines.join('\n') });
        }
        currentNum = candidateNum;
        currentLines = [match[2]];
        continue;
      }
    }

    if (currentNum !== null) {
      currentLines.push(line);
    } else {
      // Text before first numbered header (or single unnumbered question image)
      currentLines.push(line);
    }
  }

  if (currentLines.length > 0) {
    blocks.push({
      questionNumber: currentNum ?? options.startingNumber ?? 1,
      text: currentLines.join('\n'),
    });
  }

  return blocks
    .map((blk) => {
      const extracted = extractOptionsFromBlock(blk.text);
      return {
        id: crypto.randomUUID(),
        questionNumber: blk.questionNumber,
        questionText: extracted.questionBody,
        options: extracted.options,
        correctIndex: extracted.inlineAnswer,
        explanation: extracted.explanation,
        difficulty: 'medium' as Difficulty,
        sourceLabel: options.sourceLabel,
        sourcePreviewUrl: options.sourcePreviewUrl,
      };
    })
    .filter((d) => d.questionText.trim().length > 0);
}

export function mergeQuestionsWithAnswerKey(
  drafts: ExtractedQuestionDraft[],
  answerKeyMap: Map<number, OptionIndex>,
): ExtractedQuestionDraft[] {
  return drafts.map((draft) => {
    const fromKey = answerKeyMap.get(draft.questionNumber);
    return {
      ...draft,
      correctIndex: fromKey !== undefined ? fromKey : draft.correctIndex,
    };
  });
}

export function convertDraftsToQuestions(
  drafts: ExtractedQuestionDraft[],
  category: string,
  marks?: number,
  negativeMarks?: number,
): Question[] {
  const now = Date.now();
  const cleanCat = category.trim() || 'General';

  return drafts
    .filter(
      (d) =>
        d.questionText.trim() &&
        d.options.every((opt) => opt.trim().length > 0) &&
        d.correctIndex !== null,
    )
    .map((d) => ({
      id: crypto.randomUUID(),
      questionText: d.questionText.trim(),
      options: d.options.map((o) => o.trim()) as [string, string, string, string],
      correctIndex: d.correctIndex!,
      category: cleanCat,
      difficulty: d.difficulty,
      explanation: d.explanation?.trim() || undefined,
      marks,
      negativeMarks,
      timesServed: 0,
      createdAt: now,
      updatedAt: now,
    }));
}
