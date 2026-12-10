import type { Span } from '../core/types';

/**
 * Priority when spans overlap. Deterministic, validated rules beat heuristics, which beat the ML model.
 * Within a level the higher score wins.
 */
export function priority(s: Span): number {
  if (s.detector === 'thai-id' || s.detector === 'card:luhn') return 100;
  // The organisation's own rules name its data better than any generic detector.
  if (s.detector.startsWith('custom:')) return 95;
  if (s.type === 'SECRET' && s.source === 'rule') return 90 + s.score;
  if (s.source === 'rule') return 70 + s.score * 10;
  if (s.source === 'thai') return 50 + s.score * 10;
  return 30 + s.score * 10; // ml
}

const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;

/**
 * Resolves overlapping spans from all layers into a non-overlapping, sorted list.
 * The winner of an overlap cluster keeps its type; spans of the SAME type in the cluster are unioned
 * so "สมชาย" (rule) + "สมชาย ใจดี" (ML) becomes one span covering the full name.
 */
export function mergeSpans(spans: Span[]): Span[] {
  const pending = spans
    .filter((s) => s.end > s.start)
    .sort((a, b) => priority(b) - priority(a) || b.end - b.start - (a.end - a.start));
  const accepted: Span[] = [];

  for (const s of pending) {
    const hit = accepted.find((a) => overlaps(a, s));
    if (!hit) {
      accepted.push({ ...s });
      continue;
    }
    if (hit.type === s.type) {
      // Same kind of data: grow the accepted span, but never into a neighbour.
      const start = Math.min(hit.start, s.start);
      const end = Math.max(hit.end, s.end);
      const grown = { ...hit, start, end };
      if (!accepted.some((a) => a !== hit && overlaps(a, grown))) {
        hit.start = start;
        hit.end = end;
        hit.score = Math.max(hit.score, s.score);
      }
      continue;
    }
    // Different type, lower priority: keep the largest part that doesn't collide, instead of
    // throwing the whole span away (an address that brushes against an ID is still an address).
    const rest = largestFreePiece(s, accepted);
    if (rest && rest.end - rest.start >= Math.max(4, (s.end - s.start) / 2)) accepted.push(rest);
  }
  return accepted.sort((a, b) => a.start - b.start);
}

function largestFreePiece(s: Span, accepted: Span[]): Span | null {
  const blockers = accepted.filter((a) => overlaps(a, s)).sort((a, b) => a.start - b.start);
  let best: Span | null = null;
  let cursor = s.start;
  for (const b of [...blockers, { start: s.end, end: s.end } as Span]) {
    const piece = { ...s, start: cursor, end: Math.min(b.start, s.end) };
    if (piece.end > piece.start && (!best || piece.end - piece.start > best.end - best.start)) best = piece;
    cursor = Math.max(cursor, b.end);
  }
  return best;
}
