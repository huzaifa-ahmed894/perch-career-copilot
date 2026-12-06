export const VALIDATION_LIMITS = {
  ID_MAX_LENGTH: 128,
  TARGET_ROLE_MAX: 120,
  CITY_MAX: 80,
  CV_TITLE_MAX: 140,
  JOB_TITLE_MAX: 160,
  COMPANY_MAX: 120,
  LOCATION_MAX: 120,
  SUMMARY_MAX: 1000,
  NOTES_MAX: 2000,
  TOPIC_MAX: 100,
} as const;

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export function isValidDocumentId(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= VALIDATION_LIMITS.ID_MAX_LENGTH &&
    ID_PATTERN.test(id)
  );
}

export function sanitizeBoundedText(input: unknown, maxLength: number): string {
  if (typeof input !== 'string') {
    throw new Error('Invalid text input.');
  }
  const trimmed = input.trim();
  if (trimmed.length === 0) {
    throw new Error('Input cannot be empty.');
  }
  if (trimmed.length > maxLength) {
    return trimmed.slice(0, maxLength);
  }
  return trimmed;
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
