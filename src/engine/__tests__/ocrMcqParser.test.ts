import { describe, expect, it } from 'vitest';
import {
  convertDraftsToQuestions,
  mergeQuestionsWithAnswerKey,
  parseAnswerKeyText,
  parseQuestionsFromOcrText,
} from '../ocrMcqParser';

describe('OCR & PDF MCQ + Answer Key Parser', () => {
  it('parses numbered MCQs with (A)-(D) options across lines and 2-column rows', () => {
    const ocrText = `
      1. In Shannon and Weaver's model, what interferes with a transmitted signal?
      (A) Encoding   (B) Noise
      (C) Feedback   (D) Channel

      2) Communication between peers at the same level is called:
      A. Upward communication
      B. Downward communication
      C. Horizontal communication
      D. Diagonal communication
    `;

    const drafts = parseQuestionsFromOcrText(ocrText, { sourceLabel: 'page1.jpg' });
    expect(drafts).toHaveLength(2);

    expect(drafts[0].questionNumber).toBe(1);
    expect(drafts[0].questionText).toContain('Shannon and Weaver');
    expect(drafts[0].options).toEqual(['Encoding', 'Noise', 'Feedback', 'Channel']);

    expect(drafts[1].questionNumber).toBe(2);
    expect(drafts[1].options).toEqual([
      'Upward communication',
      'Downward communication',
      'Horizontal communication',
      'Diagonal communication',
    ]);
  });

  it('parses a single unnumbered question image using startingNumber', () => {
    const singleImageText = `
      What does HTTP stand for?
      (A) HyperText Transfer Protocol
      (B) High Transmission Text Program
      (C) Hyperlink Terminal Process
      (D) Host Transport Protocol
    `;

    const drafts = parseQuestionsFromOcrText(singleImageText, {
      startingNumber: 5,
      sourceLabel: 'q5.png',
    });
    expect(drafts).toHaveLength(1);
    expect(drafts[0].questionNumber).toBe(5);
    expect(drafts[0].options[0]).toBe('HyperText Transfer Protocol');
  });

  it('parses answer keys in list and tabular formats and merges with questions', () => {
    const ocrQuestions = `
      1. Question one?
      (A) Opt 1 (B) Opt 2 (C) Opt 3 (D) Opt 4
      2. Question two?
      (A) One (B) Two (C) Three (D) Four
      3. Question three?
      (A) Alpha (B) Beta (C) Gamma (D) Delta
    `;
    const drafts = parseQuestionsFromOcrText(ocrQuestions, { sourceLabel: 'questions.pdf' });

    const answerKeyOcr = `
      ANSWER KEY
      1. B   2) (C)
      3  4
      D  A
    `;
    const keyMap = parseAnswerKeyText(answerKeyOcr);
    expect(keyMap.get(1)).toBe(1);
    expect(keyMap.get(2)).toBe(2);
    expect(keyMap.get(3)).toBe(3);
    expect(keyMap.get(4)).toBe(0);

    const merged = mergeQuestionsWithAnswerKey(drafts, keyMap);
    expect(merged[0].correctIndex).toBe(1);
    expect(merged[1].correctIndex).toBe(2);
    expect(merged[2].correctIndex).toBe(3);

    const finalized = convertDraftsToQuestions(merged, 'Communication', 2, 0.5);
    expect(finalized).toHaveLength(3);
    expect(finalized[0].category).toBe('Communication');
    expect(finalized[0].marks).toBe(2);
    expect(finalized[0].negativeMarks).toBe(0.5);
  });
});
