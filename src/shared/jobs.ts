import { normalizeSkill, type JobSeniority, type MatchComponents } from './matching.ts';
import type { RiskLevel, ScamRuleFlag } from './scamRules.ts';

export type JobSource = 'pasted' | 'sample' | 'manual';
export type JobStatus = 'saved' | 'preparing' | 'closed';
export type ApplyMethod = 'email' | 'link' | 'form' | 'whatsapp' | 'unknown';
export type ParseConfidence = 'high' | 'medium' | 'low';

export interface ParsedJobData {
  title: string;
  company: string | null;
  location: string | null;
  employmentType: string | null;
  seniority: JobSeniority;
  requiredSkills: string[];
  niceToHaveSkills: string[];
  applyMethod: ApplyMethod;
  applyEmail: string | null;
  applyUrl: string | null;
  salaryText: string | null;
  summary: string | null;
  parseConfidence: ParseConfidence;
  warnings: string[];
}

export interface ScamModelRedFlag {
  flag: string;
  why: string;
}

export interface ScamCheckReport {
  riskLevel: RiskLevel;
  rulesRiskLevel: RiskLevel;
  modelRiskLevel: RiskLevel | null;
  ruleFlags: ScamRuleFlag[];
  redFlags: ScamModelRedFlag[];
  safeSigns: string[];
  advice: string[];
  disclaimer: string;
  aiUnavailable?: boolean;
}

export interface MatchExplanationData {
  score: number;
  components: MatchComponents;
  matchedSkills: string[];
  missingSkills: string[];
  niceToHaveMatched: string[];
  levelFit: number;
  reasons: string[];
  suggestions: string[];
  warnings: string[];
  fallbackUsed: boolean;
}

export const JOB_LIMITS = {
  RAW_TEXT_MAX: 8000,
  SOURCE_URL_MAX: 500,
  TITLE_MAX: 160,
  COMPANY_MAX: 120,
  LOCATION_MAX: 120,
  EMPLOYMENT_TYPE_MAX: 60,
  SKILLS_MAX: 30,
  SKILL_MAX: 60,
  APPLY_EMAIL_MAX: 160,
  APPLY_URL_MAX: 500,
  SALARY_TEXT_MAX: 120,
  SUMMARY_MAX: 1000,
  WARNINGS_MAX: 10,
  WARNING_MAX: 240,
  REASONS_MAX: 6,
  REASON_MAX: 280,
  SUGGESTIONS_MAX: 5,
  SUGGESTION_MAX: 280,
  SCAM_FLAG_LIST_MAX: 12,
  SCAM_FLAG_TEXT_MAX: 240,
  SCAM_ADVICE_MAX: 6,
  MAX_FIRESTORE_DOC_BYTES: 200 * 1024,
} as const;

export const SCAM_DISCLAIMER = 'Guidance only. Perch cannot verify companies or guarantee safety.';
export const MATCH_DISCLAIMER =
  'Match score estimates skill overlap with this post. It is not a prediction of being hired.';

const EMAIL_VALIDATION_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isSafeHttpUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > JOB_LIMITS.APPLY_URL_MAX) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isValidEmailFormat(rawEmail: unknown): rawEmail is string {
  if (typeof rawEmail !== 'string') return false;
  const trimmed = rawEmail.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= JOB_LIMITS.APPLY_EMAIL_MAX &&
    EMAIL_VALIDATION_REGEX.test(trimmed)
  );
}

export function sanitizeJobSeniority(val: unknown): JobSeniority {
  if (
    val === 'fresh_graduate' ||
    val === 'early_career' ||
    val === 'mid_level' ||
    val === 'senior' ||
    val === 'unknown'
  ) {
    return val;
  }
  return 'unknown';
}

export function sanitizeApplyMethod(val: unknown): ApplyMethod {
  if (
    val === 'email' ||
    val === 'link' ||
    val === 'form' ||
    val === 'whatsapp' ||
    val === 'unknown'
  ) {
    return val;
  }
  return 'unknown';
}

export function sanitizeParseConfidence(val: unknown): ParseConfidence {
  if (val === 'high' || val === 'medium' || val === 'low') {
    return val;
  }
  return 'medium';
}

export function sanitizeRiskLevel(val: unknown): RiskLevel {
  if (val === 'low' || val === 'medium' || val === 'high') {
    return val;
  }
  return 'medium';
}

function cleanOptionalString(val: unknown, maxLen: number): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim().replace(/\s+/g, ' ');
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

export function sanitizeBoundedStringArray(
  val: unknown,
  maxItems: number,
  maxLen: number,
  normalizeAsSkill = false,
): string[] {
  if (!Array.isArray(val)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of val) {
    if (out.length >= maxItems) break;
    if (typeof entry !== 'string') continue;
    let cleaned = entry.trim().replace(/\s+/g, ' ').slice(0, maxLen);
    if (!cleaned) continue;
    if (normalizeAsSkill) {
      const normalized = normalizeSkill(cleaned);
      if (!normalized) continue;
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      cleaned = normalized.slice(0, maxLen);
    } else {
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
    }
    out.push(cleaned);
  }
  return out;
}

export function sanitizeParsedJob(raw: unknown): ParsedJobData {
  const input =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const title = cleanOptionalString(input.title, JOB_LIMITS.TITLE_MAX) ?? 'Untitled role';
  const company = cleanOptionalString(input.company, JOB_LIMITS.COMPANY_MAX);
  const location = cleanOptionalString(input.location, JOB_LIMITS.LOCATION_MAX);
  const employmentType = cleanOptionalString(input.employmentType, JOB_LIMITS.EMPLOYMENT_TYPE_MAX);
  const rawEmail = cleanOptionalString(input.applyEmail, JOB_LIMITS.APPLY_EMAIL_MAX);
  const applyEmail = isValidEmailFormat(rawEmail) ? rawEmail : null;
  const rawUrl = cleanOptionalString(input.applyUrl, JOB_LIMITS.APPLY_URL_MAX);
  const applyUrl = isSafeHttpUrl(rawUrl) ? rawUrl : null;

  return {
    title,
    company,
    location,
    employmentType,
    seniority: sanitizeJobSeniority(input.seniority),
    requiredSkills: sanitizeBoundedStringArray(
      input.requiredSkills,
      JOB_LIMITS.SKILLS_MAX,
      JOB_LIMITS.SKILL_MAX,
      true,
    ),
    niceToHaveSkills: sanitizeBoundedStringArray(
      input.niceToHaveSkills,
      JOB_LIMITS.SKILLS_MAX,
      JOB_LIMITS.SKILL_MAX,
      true,
    ),
    applyMethod: sanitizeApplyMethod(input.applyMethod),
    applyEmail,
    applyUrl,
    salaryText: cleanOptionalString(input.salaryText, JOB_LIMITS.SALARY_TEXT_MAX),
    summary: cleanOptionalString(input.summary, JOB_LIMITS.SUMMARY_MAX),
    parseConfidence: sanitizeParseConfidence(input.parseConfidence),
    warnings: sanitizeBoundedStringArray(
      input.warnings,
      JOB_LIMITS.WARNINGS_MAX,
      JOB_LIMITS.WARNING_MAX,
      false,
    ),
  };
}

export function sanitizeScamReport(raw: unknown, fallbackRulesFlags: ScamRuleFlag[]): ScamCheckReport {
  const input =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const redFlagsRaw = Array.isArray(input.redFlags) ? input.redFlags : [];
  const redFlags: ScamModelRedFlag[] = [];
  for (const item of redFlagsRaw) {
    if (redFlags.length >= JOB_LIMITS.SCAM_FLAG_LIST_MAX) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const flag = cleanOptionalString(rec.flag, JOB_LIMITS.SCAM_FLAG_TEXT_MAX);
    const why = cleanOptionalString(rec.why, JOB_LIMITS.SCAM_FLAG_TEXT_MAX);
    if (flag && why) {
      redFlags.push({ flag, why });
    }
  }

  const ruleFlagsRaw = Array.isArray(input.ruleFlags) ? input.ruleFlags : fallbackRulesFlags;
  const ruleFlags: ScamRuleFlag[] = [];
  for (const item of ruleFlagsRaw) {
    if (ruleFlags.length >= JOB_LIMITS.SCAM_FLAG_LIST_MAX) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const id = cleanOptionalString(rec.id, 64);
    const label = cleanOptionalString(rec.label, JOB_LIMITS.SCAM_FLAG_TEXT_MAX);
    const why = cleanOptionalString(rec.why, JOB_LIMITS.SCAM_FLAG_TEXT_MAX);
    const severity =
      rec.severity === 'high' || rec.severity === 'medium' || rec.severity === 'low'
        ? rec.severity
        : 'medium';
    if (id && label && why) {
      ruleFlags.push({ id, label, why, severity });
    }
  }

  const rulesRiskLevel = sanitizeRiskLevel(input.rulesRiskLevel);
  const riskLevel = sanitizeRiskLevel(input.riskLevel);
  const modelRiskLevel =
    input.modelRiskLevel === 'low' ||
    input.modelRiskLevel === 'medium' ||
    input.modelRiskLevel === 'high'
      ? input.modelRiskLevel
      : null;

  return {
    riskLevel,
    rulesRiskLevel,
    modelRiskLevel,
    ruleFlags,
    redFlags,
    safeSigns: sanitizeBoundedStringArray(
      input.safeSigns,
      JOB_LIMITS.SCAM_FLAG_LIST_MAX,
      JOB_LIMITS.SCAM_FLAG_TEXT_MAX,
    ),
    advice: sanitizeBoundedStringArray(
      input.advice,
      JOB_LIMITS.SCAM_ADVICE_MAX,
      JOB_LIMITS.SCAM_FLAG_TEXT_MAX,
    ),
    disclaimer: SCAM_DISCLAIMER,
    aiUnavailable: Boolean(input.aiUnavailable),
  };
}
