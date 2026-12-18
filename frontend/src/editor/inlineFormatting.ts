import type { ResumeInlineMark } from './types';

export const normalizeBoldMarks = (
  marks: ResumeInlineMark[] | undefined,
  textLength = Number.MAX_SAFE_INTEGER,
): ResumeInlineMark[] => {
  const intervals = (Array.isArray(marks) ? marks : [])
    .filter((mark) => mark?.bold === true && Number.isInteger(mark.start) && Number.isInteger(mark.end))
    .map((mark) => ({
      start: Math.max(0, Math.min(mark.start, textLength)),
      end: Math.max(0, Math.min(mark.end, textLength)),
      bold: true as const,
    }))
    .filter((mark) => mark.end > mark.start)
    .sort((left, right) => left.start - right.start || left.end - right.end);

  return intervals.reduce<ResumeInlineMark[]>((merged, mark) => {
    const previous = merged[merged.length - 1];
    if (previous && mark.start <= previous.end) {
      previous.end = Math.max(previous.end, mark.end);
    } else {
      merged.push({ ...mark });
    }
    return merged;
  }, []);
};

export const isRangeBold = (marks: ResumeInlineMark[] | undefined, start: number, end: number) => (
  end > start && normalizeBoldMarks(marks).some((mark) => mark.start <= start && mark.end >= end)
);

export const toggleBoldRange = (
  marks: ResumeInlineMark[] | undefined,
  start: number,
  end: number,
): ResumeInlineMark[] => {
  const normalized = normalizeBoldMarks(marks);
  if (!isRangeBold(normalized, start, end)) {
    return normalizeBoldMarks([...normalized, { start, end, bold: true }]);
  }

  return normalized.flatMap((mark) => {
    if (mark.end <= start || mark.start >= end) return [mark];
    const remaining: ResumeInlineMark[] = [];
    if (mark.start < start) remaining.push({ start: mark.start, end: start, bold: true });
    if (mark.end > end) remaining.push({ start: end, end: mark.end, bold: true });
    return remaining;
  });
};

export const jsonPointerKey = (value: string) => value.replace(/~/g, '~0').replace(/\//g, '~1');
