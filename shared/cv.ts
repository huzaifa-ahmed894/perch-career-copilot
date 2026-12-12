export type ParseQuality = 'good' | 'partial' | 'poor';
export type ExperienceLevel = 'fresh_graduate' | 'early_career' | 'mid_level' | 'senior';
export type PreferredLanguage = 'en' | 'ur' | 'roman_ur';
export type CvSource = 'upload' | 'manual';
export type CvStatus = 'draft' | 'active' | 'archived';

export interface CvEducationItem {
  degree: string;
  institution: string;
  year: string;
}

export interface CvExperienceItem {
  title: string;
  company: string;
  duration: string;
  highlights: string[];
}

export interface CvProjectItem {
  name: string;
  description: string;
  tech: string[];
}

export interface ParsedCvData {
  fullName: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  summary: string | null;
  education: CvEducationItem[];
  experience: CvExperienceItem[];
  projects: CvProjectItem[];
  skills: string[];
  languages: string[];
  certifications: string[];
  parseQuality: ParseQuality;
  warnings: string[];
}

export const CV_LIMITS = {
  MAX_PDF_BYTES: 5 * 1024 * 1024,
  MAX_FIRESTORE_DOC_BYTES: 200 * 1024,
  FULL_NAME_MAX: 120,
  EMAIL_MAX: 160,
  PHONE_MAX: 40,
  CITY_MAX: 80,
  SUMMARY_MAX: 1000,
  EDUCATION_MAX: 10,
  DEGREE_MAX: 140,
  INSTITUTION_MAX: 140,
  YEAR_MAX: 40,
  EXPERIENCE_MAX: 15,
  JOB_TITLE_MAX: 140,
  COMPANY_MAX: 120,
  DURATION_MAX: 60,
  HIGHLIGHTS_PER_ROLE_MAX: 8,
  HIGHLIGHT_MAX: 300,
  PROJECTS_MAX: 15,
  PROJECT_NAME_MAX: 120,
  PROJECT_DESC_MAX: 600,
  TECH_PER_PROJECT_MAX: 15,
  TECH_ITEM_MAX: 50,
  SKILLS_MAX: 40,
  SKILL_MAX: 60,
  LANGUAGES_MAX: 15,
  LANGUAGE_MAX: 60,
  CERTIFICATIONS_MAX: 20,
  CERTIFICATION_MAX: 140,
  WARNINGS_MAX: 10,
  WARNING_MAX: 240,
  TARGET_ROLES_MAX: 3,
  TARGET_ROLE_MAX: 120,
  SALARY_MIN_PKR: 0,
  SALARY_MAX_PKR: 10_000_000,
  CV_TITLE_MAX: 140,
  CV_FILENAME_MAX: 180,
} as const;

// Defense-in-depth scrubbing for Pakistani CNIC (xxxxx-xxxxxxx-x or 13-digit IDs)
const CNIC_DASHED_REGEX = /\b\d{5}[-\s]?\d{7}[-\s]?\d\b/g;

export function scrubSensitiveIdentifiers(text: string): string {
  return text.replace(CNIC_DASHED_REGEX, '').replace(/\s{2,}/g, ' ').trim();
}

function sanitizeNullableString(value: unknown, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = scrubSensitiveIdentifiers(value.trim());
  if (!cleaned) return null;
  return cleaned.slice(0, maxLen);
}

function sanitizeRequiredString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  const cleaned = scrubSensitiveIdentifiers(value.trim());
  return cleaned.slice(0, maxLen);
}

function sanitizeStringList(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (out.length >= maxItems) break;
    if (typeof item !== 'string') continue;
    const cleaned = scrubSensitiveIdentifiers(item.trim()).slice(0, maxLen);
    if (cleaned.length > 0) {
      out.push(cleaned);
    }
  }
  return out;
}

export function sanitizeParseQuality(value: unknown): ParseQuality {
  if (value === 'good' || value === 'partial' || value === 'poor') {
    return value;
  }
  return 'partial';
}

export function sanitizeParsedCv(raw: unknown): ParsedCvData {
  const input =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const educationRaw = Array.isArray(input.education) ? input.education : [];
  const education: CvEducationItem[] = [];
  for (const item of educationRaw) {
    if (education.length >= CV_LIMITS.EDUCATION_MAX) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const degree = sanitizeRequiredString(rec.degree, CV_LIMITS.DEGREE_MAX);
    const institution = sanitizeRequiredString(rec.institution, CV_LIMITS.INSTITUTION_MAX);
    const year = sanitizeRequiredString(rec.year, CV_LIMITS.YEAR_MAX);
    if (degree || institution || year) {
      education.push({ degree, institution, year });
    }
  }

  const experienceRaw = Array.isArray(input.experience) ? input.experience : [];
  const experience: CvExperienceItem[] = [];
  for (const item of experienceRaw) {
    if (experience.length >= CV_LIMITS.EXPERIENCE_MAX) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const title = sanitizeRequiredString(rec.title, CV_LIMITS.JOB_TITLE_MAX);
    const company = sanitizeRequiredString(rec.company, CV_LIMITS.COMPANY_MAX);
    const duration = sanitizeRequiredString(rec.duration, CV_LIMITS.DURATION_MAX);
    const highlights = sanitizeStringList(
      rec.highlights,
      CV_LIMITS.HIGHLIGHTS_PER_ROLE_MAX,
      CV_LIMITS.HIGHLIGHT_MAX,
    );
    if (title || company || duration || highlights.length > 0) {
      experience.push({ title, company, duration, highlights });
    }
  }

  const projectsRaw = Array.isArray(input.projects) ? input.projects : [];
  const projects: CvProjectItem[] = [];
  for (const item of projectsRaw) {
    if (projects.length >= CV_LIMITS.PROJECTS_MAX) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const name = sanitizeRequiredString(rec.name, CV_LIMITS.PROJECT_NAME_MAX);
    const description = sanitizeRequiredString(rec.description, CV_LIMITS.PROJECT_DESC_MAX);
    const tech = sanitizeStringList(
      rec.tech,
      CV_LIMITS.TECH_PER_PROJECT_MAX,
      CV_LIMITS.TECH_ITEM_MAX,
    );
    if (name || description || tech.length > 0) {
      projects.push({ name, description, tech });
    }
  }

  return {
    fullName: sanitizeNullableString(input.fullName, CV_LIMITS.FULL_NAME_MAX),
    email: sanitizeNullableString(input.email, CV_LIMITS.EMAIL_MAX),
    phone: sanitizeNullableString(input.phone, CV_LIMITS.PHONE_MAX),
    city: sanitizeNullableString(input.city, CV_LIMITS.CITY_MAX),
    summary: sanitizeNullableString(input.summary, CV_LIMITS.SUMMARY_MAX),
    education,
    experience,
    projects,
    skills: sanitizeStringList(input.skills, CV_LIMITS.SKILLS_MAX, CV_LIMITS.SKILL_MAX),
    languages: sanitizeStringList(input.languages, CV_LIMITS.LANGUAGES_MAX, CV_LIMITS.LANGUAGE_MAX),
    certifications: sanitizeStringList(
      input.certifications,
      CV_LIMITS.CERTIFICATIONS_MAX,
      CV_LIMITS.CERTIFICATION_MAX,
    ),
    parseQuality: sanitizeParseQuality(input.parseQuality),
    warnings: sanitizeStringList(input.warnings, CV_LIMITS.WARNINGS_MAX, CV_LIMITS.WARNING_MAX),
  };
}

export function createEmptyParsedCv(quality: ParseQuality = 'partial'): ParsedCvData {
  return {
    fullName: null,
    email: null,
    phone: null,
    city: null,
    summary: null,
    education: [],
    experience: [],
    projects: [],
    skills: [],
    languages: [],
    certifications: [],
    parseQuality: quality,
    warnings: [],
  };
}
