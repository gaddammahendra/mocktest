import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createWorker, type Worker as TesseractWorker } from 'tesseract.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ExtractedMediaPage {
  id: string;
  label: string;
  fileName: string;
  pageNumber: number;
  text: string;
  previewUrl: string;
  extractionMethod: 'pdf-text' | 'ocr';
}

export interface MediaExtractionProgress {
  stage: string;
  currentPage: number;
  totalPages: number;
  ocrPercent?: number;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

/**
 * Extracts text and visual preview URLs from a list of uploaded files (.jpg, .jpeg, .png, .pdf).
 * Text-based PDFs extract text directly; image files and scanned PDF pages run local Tesseract OCR.
 */
export async function extractTextFromMediaFiles(
  files: File[],
  onProgress?: (progress: MediaExtractionProgress) => void,
): Promise<ExtractedMediaPage[]> {
  const pages: ExtractedMediaPage[] = [];
  let worker: TesseractWorker | null = null;

  const getOcrWorker = async (): Promise<TesseractWorker> => {
    if (!worker) {
      worker = await createWorker('eng', 1, {
        logger: (m) => {
          if (m.status === 'recognizing text' && typeof m.progress === 'number') {
            onProgress?.({
              stage: 'Running OCR text recognition...',
              currentPage: pages.length + 1,
              totalPages: Math.max(files.length, pages.length + 1),
              ocrPercent: Math.round(m.progress * 100),
            });
          }
        },
      });
    }
    return worker;
  };

  try {
    // Count approximate total steps for smoother progress display
    let totalUnits = files.length;

    for (let fIdx = 0; fIdx < files.length; fIdx++) {
      const file = files[fIdx];

      if (isPdfFile(file)) {
        const buffer = await file.arrayBuffer();
        const pdfDoc = await pdfjsLib.getDocument({ data: buffer }).promise;
        totalUnits += Math.max(0, pdfDoc.numPages - 1);

        for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
          onProgress?.({
            stage: `Reading ${file.name} (Page ${pageNum}/${pdfDoc.numPages})...`,
            currentPage: pages.length + 1,
            totalPages: totalUnits,
          });

          const page = await pdfDoc.getPage(pageNum);
          // Render preview image at 2.0 scale (great for OCR and sharp user preview)
          const viewport = page.getViewport({ scale: 2.0 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas 2D context unavailable.');

          await page.render({ canvasContext: ctx, viewport }).promise;
          const previewUrl = canvas.toDataURL('image/jpeg', 0.8);

          // Try native PDF text extraction first (reconstruct lines via Y coordinates)
          const textContent = await page.getTextContent();
          const lineBuckets: { y: number; items: { x: number; str: string }[] }[] = [];

          for (const rawItem of textContent.items) {
            if (!('str' in rawItem) || !rawItem.str.trim()) continue;
            const x = rawItem.transform[4];
            const y = rawItem.transform[5];
            let bucket = lineBuckets.find((b) => Math.abs(b.y - y) < 4);
            if (!bucket) {
              bucket = { y, items: [] };
              lineBuckets.push(bucket);
            }
            bucket.items.push({ x, str: rawItem.str });
          }

          lineBuckets.sort((a, b) => b.y - a.y);
          const nativeText = lineBuckets
            .map((b) =>
              b.items
                .sort((a, c) => a.x - c.x)
                .map((it) => it.str)
                .join(' '),
            )
            .join('\n')
            .trim();

          let finalText = nativeText;
          let extractionMethod: 'pdf-text' | 'ocr' = 'pdf-text';

          // If PDF page is scanned (little or no selectable text), fall back to OCR
          if (nativeText.replace(/\s+/g, '').length < 20) {
            onProgress?.({
              stage: `Running OCR on scanned PDF page ${pageNum}/${pdfDoc.numPages}...`,
              currentPage: pages.length + 1,
              totalPages: totalUnits,
              ocrPercent: 0,
            });
            const ocr = await getOcrWorker();
            const res = await ocr.recognize(previewUrl);
            finalText = res.data.text;
            extractionMethod = 'ocr';
          }

          pages.push({
            id: crypto.randomUUID(),
            label: `${file.name} • Page ${pageNum}`,
            fileName: file.name,
            pageNumber: pageNum,
            text: finalText,
            previewUrl,
            extractionMethod,
          });
        }
      } else {
        // Image file (.jpg, .jpeg, .png, .webp)
        const previewUrl = await fileToDataUrl(file);
        onProgress?.({
          stage: `Running OCR on ${file.name}...`,
          currentPage: pages.length + 1,
          totalPages: totalUnits,
          ocrPercent: 0,
        });
        const ocr = await getOcrWorker();
        const res = await ocr.recognize(previewUrl);

        pages.push({
          id: crypto.randomUUID(),
          label: file.name,
          fileName: file.name,
          pageNumber: 1,
          text: res.data.text,
          previewUrl,
          extractionMethod: 'ocr',
        });
      }
    }

    return pages;
  } finally {
    if (worker) {
      await worker.terminate();
    }
  }
}
