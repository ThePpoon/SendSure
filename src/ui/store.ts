import type { Span } from '../core/types';
import type { PdfItem } from '../files/pdf';
import type { ManualBox } from '../files/redactPlan';

/** Tiny observable store shared by the content-script controller and the React overlay. */
export interface ReviewRequest {
  text: string;
  spans: Span[];
  /** Placeholder each span would get (same order as spans). */
  aliases: string[];
  /** AI mode: what each replacement looks like in the prompt, a [TAG] or a realistic made-up value (same order). */
  shown?: string[];
  mlNote?: string;
  trigger: 'send' | 'paste';
  /** ai: placeholders for an AI · social: partial masks for people (aliases then hold the masked text). */
  mode?: 'ai' | 'social';
  /** The AI layer timed out or failed: nothing may have been found, so the user decides. */
  mlIncomplete?: boolean;
}

export type ReviewDecision =
  | { action: 'redact'; selected: boolean[]; send: boolean }
  | { action: 'original' }
  | { action: 'cancel' };

/**
 * Attachments held back from the site while the user decides. The text and findings are shown only in
 * SendSure's closed shadow root, never written into the page.
 */
export interface FileFinding {
  name: string;
  kind: 'text' | 'pdf' | 'office' | 'image' | 'unread';
  pages?: number;
  /** Offset where each PDF page starts in `text`. */
  pageStarts?: number[];
  /** The file's text ('' when unread). */
  text: string;
  spans: Span[];
  /** Placeholder each span would get (same order as spans). */
  aliases: string[];
  /** Why it could not be read (kind 'unread'). */
  note?: string;
  /** Word / Excel: where each finding is ("Sheet1!B3", "paragraph 4", same order as spans), and what could not be checked. */
  office?: { format: 'docx' | 'xlsx'; places: string[]; warnings: Array<'images' | 'charts' | 'embedded' | 'macros' | 'links' | 'comments'> };
  /** Pictures read by OCR: the boxes over each finding (0..1 of the picture, one list per span), and the picture itself. */
  ocr?: { boxes: Array<Array<{ x: number; y: number; w: number; h: number }>>; page: number[]; size: Array<[number, number]>; bitmap(page: number): Promise<ImageBitmap | null> };
  /** PDF page previews: the document open in the offscreen page, page sizes and text layout. */
  pdf?: { docId: string; sizes: Array<[number, number]>; items: PdfItem[] };
}

export interface FileReviewRequest {
  files: FileFinding[];
  /** A prompt box exists to paste the redacted text into. */
  canPaste: boolean;
}

/**
 * file: attach redacted copies (same file type, selected items replaced) · attach: the files as they are ·
 * drop: withhold files with findings · text: drop them and paste their text with the selected items
 * replaced. `selected[file][span]`.
 */
export type FileDecision =
  | { action: 'attach' }
  | { action: 'drop' }
  | { action: 'file'; selected: boolean[][]; manual: ManualBox[][] }
  | { action: 'text'; selected: boolean[][] };

export interface Toast {
  id: number;
  message: string;
  detail?: string;
  tone: 'info' | 'success' | 'warn';
  /** Optional button in the toast, e.g. "เลิกทำ" (undo). */
  action?: { label: string; run: () => void };
}

export interface UiState {
  review: (ReviewRequest & { resolve: (d: ReviewDecision) => void }) | null;
  fileReview: (FileReviewRequest & { resolve: (d: FileDecision) => void }) | null;
  toasts: Toast[];
  /** Live count of findings in the composer while typing. */
  pending: number;
  /** A send was caught and is being checked (rules + AI). */
  scanning: boolean;
  modelLabel: string;
  /** The placeholder under the pointer and its real value, shown in ThaiGuard's own (closed) layer. */
  peek: { alias: string; value: string; x: number; y: number } | null;
  /** The pointer is over the tooltip itself: keep it open. */
  peekHold: boolean;
  /** Protection is off on this page: shown all the time, so nobody believes they are protected when they are not. */
  paused: { why: 'off' | 'timed' | 'site'; site: string; until?: number } | null;
}

let state: UiState = { review: null, fileReview: null, toasts: [], pending: 0, scanning: false, modelLabel: '', peek: null, peekHold: false, paused: null };
const listeners = new Set<() => void>();
let toastId = 0;

export const ui = {
  get: () => state,
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  set(patch: Partial<UiState>) {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  },
  review(req: ReviewRequest): Promise<ReviewDecision> {
    return new Promise((resolve) => {
      ui.set({
        review: {
          ...req,
          resolve: (d) => {
            ui.set({ review: null });
            resolve(d);
          },
        },
      });
    });
  },
  fileReview(req: FileReviewRequest): Promise<FileDecision> {
    return new Promise((resolve) => {
      ui.set({
        fileReview: {
          ...req,
          resolve: (d) => {
            ui.set({ fileReview: null });
            resolve(d);
          },
        },
      });
    });
  },
  toast(t: Omit<Toast, 'id'>, ms = 5000) {
    const id = ++toastId;
    ui.set({ toasts: [...state.toasts, { ...t, id }] });
    setTimeout(() => ui.dismiss(id), ms);
  },
  dismiss(id: number) {
    ui.set({ toasts: state.toasts.filter((x) => x.id !== id) });
  },
};
