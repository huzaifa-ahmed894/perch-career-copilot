export type MatchExperienceLevel = 'fresh_graduate' | 'early_career' | 'mid_level' | 'senior';
export type JobSeniority = MatchExperienceLevel | 'unknown';

export const SENIORITY_LADDER: Record<MatchExperienceLevel, number> = {
  fresh_graduate: 0,
  early_career: 1,
  mid_level: 2,
  senior: 3,
};

/**
 * Extensible alias map from normalized raw skill strings to canonical skill names.
 */
export const SKILL_ALIAS_MAP: Record<string, string> = {
  reactjs: 'react',
  'react js': 'react',
  node: 'node',
  nodejs: 'node',
  'node js': 'node',
  nextjs: 'next',
  'next js': 'next',
  vuejs: 'vue',
  'vue js': 'vue',
  expressjs: 'express',
  'express js': 'express',
  js: 'javascript',
  ecmascript: 'javascript',
  ts: 'typescript',
  py: 'python',
  python3: 'python',
  postgres: 'postgresql',
  psql: 'postgresql',
  mongo: 'mongodb',
  tailwind: 'tailwind css',
  tailwindcss: 'tailwind css',
  'ms excel': 'excel',
  'microsoft excel': 'excel',
  'ms word': 'word',
  'microsoft word': 'word',
  'ms office': 'microsoft office',
  'power bi': 'power bi',
  powerbi: 'power bi',
  ga4: 'google analytics',
  'google analytics 4': 'google analytics',
  'fb ads': 'meta ads',
  'facebook ads': 'meta ads',
  'search engine optimization': 'seo',
  qb: 'quickbooks',
  'quick books': 'quickbooks',
  'tally erp': 'tally',
  'adobe photoshop': 'photoshop',
  ps: 'photoshop',
  'adobe illustrator': 'illustrator',
  csharp: 'c#',
  cpp: 'c++',
  'amazon web services': 'aws',
  'google cloud platform': 'gcp',
  'react native': 'react native',
  'rest api': 'rest apis',
  restful: 'rest apis',
  'ui ux': 'ui/ux',
  'ui ux design': 'ui/ux',
};

/**
 * Normalizes a skill label:
 * 1. Lowercase and trim
 * 2. Check direct alias match (preserving C++/C# before punctuation stripping)
 * 3. Strip trailing `.js` suffixes (e.g., react.js -> react)
 * 4. Strip non-alphanumeric punctuation (except `#` and `+`) & collapse spaces
 * 5. Apply alias map again on cleaned string
 */
export function normalizeSkill(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return '';

  const direct = SKILL_ALIAS_MAP[trimmed];
  if (direct) return direct;

  let cleaned = trimmed.replace(/\.js\b/g, '');
  cleaned = cleaned
    .replace(/[^a-z0-9#+/\s]/g, ' ')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  const mapped = SKILL_ALIAS_MAP[cleaned];
  if (mapped) return mapped;

  // Also check space-normalized slashes (e.g., "ui/ux" vs "ui ux")
  const slashToSpace = cleaned.replace(/\//g, ' ').replace(/\s+/g, ' ').trim();
  if (SKILL_ALIAS_MAP[slashToSpace]) {
    return SKILL_ALIAS_MAP[slashToSpace];
  }

  return cleaned;
}

export interface MatchProfileInput {
  skills: string[];
  experienceLevel?: string | null;
  targetRoles?: string[];
}

export interface MatchJobInput {
  title?: string | null;
  company?: string | null;
  requiredSkills: string[];
  niceToHaveSkills?: string[];
  seniority?: string | null;
}

export interface MatchComponents {
  requiredCoverage: number;
  niceCoverage: number;
  levelFit: number;
  requiredWeight: number;
  niceWeight: number;
  levelWeight: number;
}

export interface MatchResult {
  score: number;
  components: MatchComponents;
  matchedSkills: string[];
  missingSkills: string[];
  niceToHaveMatched: string[];
  levelFit: number;
  warnings: string[];
}

function isExperienceLevel(val: unknown): val is MatchExperienceLevel {
  return (
    val === 'fresh_graduate' ||
    val === 'early_career' ||
    val === 'mid_level' ||
    val === 'senior'
  );
}

export function computeLevelFit(
  userLevelRaw: string | null | undefined,
  jobSeniorityRaw: string | null | undefined,
): { levelFit: number; warning?: string } {
  if (!isExperienceLevel(jobSeniorityRaw)) {
    return {
      levelFit: 0.5,
      warning: 'Job seniority is unclear, so level fit uses a neutral 50% baseline.',
    };
  }
  if (!isExperienceLevel(userLevelRaw)) {
    return {
      levelFit: 0.5,
      warning: 'Profile experience level is missing, so level fit uses a neutral 50% baseline.',
    };
  }

  const userRank = SENIORITY_LADDER[userLevelRaw];
  const jobRank = SENIORITY_LADDER[jobSeniorityRaw];
  const diff = userRank - jobRank;

  if (diff === 0) return { levelFit: 1.0 };
  if (diff === 1) return { levelFit: 0.7 };
  if (diff === -1) return { levelFit: 0.5 };
  if (Math.abs(diff) === 2) return { levelFit: 0.3 };
  return { levelFit: 0.1 };
}

function dedupeSkills(skills: readonly string[] | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!Array.isArray(skills)) return map;
  for (const item of skills) {
    if (typeof item !== 'string') continue;
    // "React development" and "React" are the same skill.
    const core = item.replace(/\s+(development|programming|skills?|knowledge|experience|framework)\s*$/i, '');
    const norm = normalizeSkill(core || item);
    if (!norm) continue;
    if (!map.has(norm)) {
      map.set(norm, item.trim());
    }
  }
  return map;
}

export function computeMatch(profile: MatchProfileInput, job: MatchJobInput): MatchResult {
  const warnings: string[] = [];

  const userSkillsMap = dedupeSkills(profile.skills);
  const requiredMap = dedupeSkills(job.requiredSkills);
  const niceMap = dedupeSkills(job.niceToHaveSkills);

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];
  const niceToHaveMatched: string[] = [];

  let requiredCoverage = 0.5;
  if (requiredMap.size === 0) {
    requiredCoverage = 0.5;
    warnings.push('No required skills were listed; required-skill coverage uses a 50% baseline.');
  } else {
    for (const [norm, label] of requiredMap.entries()) {
      if (userSkillsMap.has(norm)) {
        matchedSkills.push(label);
      } else {
        missingSkills.push(label);
      }
    }
    requiredCoverage = matchedSkills.length / requiredMap.size;
  }

  const hasNiceSkills = niceMap.size > 0;
  let niceCoverage = 0;
  if (hasNiceSkills) {
    for (const [norm, label] of niceMap.entries()) {
      if (userSkillsMap.has(norm)) {
        niceToHaveMatched.push(label);
      }
    }
    niceCoverage = niceToHaveMatched.length / niceMap.size;
  }

  const levelEval = computeLevelFit(profile.experienceLevel, job.seniority);
  if (levelEval.warning) {
    warnings.push(levelEval.warning);
  }
  const levelFit = levelEval.levelFit;

  // Base weights: 0.60 required, 0.20 nice-to-have, 0.20 levelFit.
  // If no nice-to-have skills are listed, redistribute its 0.20 weight proportionally (0.75 / 0.25).
  const requiredWeight = hasNiceSkills ? 0.6 : 0.75;
  const niceWeight = hasNiceSkills ? 0.2 : 0;
  const levelWeight = hasNiceSkills ? 0.2 : 0.25;

  const rawScore =
    100 * (requiredWeight * requiredCoverage + niceWeight * niceCoverage + levelWeight * levelFit);
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));

  return {
    score,
    components: {
      requiredCoverage: Number(requiredCoverage.toFixed(4)),
      niceCoverage: Number(niceCoverage.toFixed(4)),
      levelFit,
      requiredWeight,
      niceWeight,
      levelWeight,
    },
    matchedSkills,
    missingSkills,
    niceToHaveMatched,
    levelFit,
    warnings,
  };
}
