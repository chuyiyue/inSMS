export function singaporeDateParts(now?: Date): { yy: string; mm: string; dd: string };
export function computeNextVersion(
  dateParts: { yy: string; mm: string; dd: string },
  tagNames: string[],
): string;
