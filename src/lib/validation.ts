import {
  CV_LIMITS,
  scrubSensitiveIdentifiers,
  type ExperienceLevel,
  type PreferredLanguage,
} from '../../shared/cv';

export const VALIDATION_LIMITS = {
  ID_MAX_LENGTH: 128,
  TARGET_ROLE_MAX: CV_LIMITS.TARGET_ROLE_MAX,
  CITY_MAX: CV_LIMITS.CITY_MAX,
  CV_TITLE_MAX: CV_LIMITS.CV_TITLE_MAX,
  CV_FILENAME_MAX: CV_LIMITS.CV_FILENAME_MAX,
  JOB_TITLE_MAX: 160,
  COMPANY_MAX: 120,
  LOCATION_MAX: 120,
  SUMMARY_MAX: CV_LIMITS.SUMMARY_MAX,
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
  const trimmed = scrubSensitiveIdentifiers(input.trim());
  if (trimmed.length === 0) {
    throw new Error('Input cannot be empty.');
  }
  if (trimmed.length > maxLength) {
    return trimmed.slice(0, maxLength);
  }
  return trimmed;
}

export function sanitizeOptionalText(input: unknown, maxLength: number): string {
  if (typeof input !== 'string') return '';
  return scrubSensitiveIdentifiers(input.trim()).slice(0, maxLength);
}

export function sanitizeTargetRoles(roles: unknown): string[] {
  if (!Array.isArray(roles)) {
    throw new Error('Please add at least one target role.');
  }
  const cleaned: string[] = [];
  for (const role of roles) {
    if (cleaned.length >= CV_LIMITS.TARGET_ROLES_MAX) break;
    if (typeof role !== 'string') continue;
    const item = scrubSensitiveIdentifiers(role.trim()).slice(0, CV_LIMITS.TARGET_ROLE_MAX);
    if (item.length > 0 && !cleaned.includes(item)) {
      cleaned.push(item);
    }
  }
  if (cleaned.length === 0) {
    throw new Error('Please add at least one target role.');
  }
  return cleaned;
}

export function sanitizeSalaryPkr(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num < CV_LIMITS.SALARY_MIN_PKR || num > CV_LIMITS.SALARY_MAX_PKR) {
    throw new Error('Expected salary must be between 0 and 10,000,000 PKR.');
  }
  return Math.round(num);
}

export function sanitizeExperienceLevel(val: unknown): ExperienceLevel {
  if (
    val === 'fresh_graduate' ||
    val === 'early_career' ||
    val === 'mid_level' ||
    val === 'senior'
  ) {
    return val;
  }
  throw new Error('Please select a valid experience level.');
}

export function sanitizePreferredLanguage(val: unknown): PreferredLanguage {
  if (val === 'en' || val === 'ur' || val === 'roman_ur') {
    return val;
  }
  return 'en';
}

export function assertUnderMaxBytes(payload: unknown, maxBytes = CV_LIMITS.MAX_FIRESTORE_DOC_BYTES): void {
  const bytes = new TextEncoder().encode(JSON.stringify(payload)).length;
  if (bytes > maxBytes) {
    throw new Error('Document size exceeds the allowed limit. Please shorten some text.');
  }
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
