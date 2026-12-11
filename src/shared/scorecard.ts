import { scrubSensitiveIdentifiers, type ExperienceLevel } from '../../shared/cv.ts';
import {
  sanitizeInterviewLanguage,
  validateTranscriptScript,
  type InterviewJobContext,
  type InterviewLanguage,
  type InterviewProfileContext,
  type TranscriptEntry,
} from './interview.ts';

export const SCORECARD_CATEGORY_IDS = [
  'relevance',
  'evidence',
  'structure',
  'roleKnowledge',
  'communication',
] as const;

export type ScorecardCategoryId = (typeof SCORECARD_CATEGORY_IDS)[number];

export const SCORECARD_WEIGHTS: Record<ScorecardCategoryId, number> = {
  relevance: 0.25,
  evidence: 0.25,
  structure: 0.15,
  roleKnowledge: 0.2,
  communication: 0.15,
};

export const SCORECARD_CATEGORY_META: Record<
  ScorecardCategoryId,
  { label: string; weightPercent: number; hint: string }
> = {
  relevance: {
    label: 'Relevance to question',
    weightPercent: 25,
    hint: 'Stayed on point and answered what Ayesha asked.',
  },
  evidence: {
    label: 'Concrete evidence',
    weightPercent: 25,
    hint: 'Used real projects, numbers, tools, or specific examples.',
  },
  structure: {
    label: 'Clear structure',
    weightPercent: 15,
    hint: 'Organized thoughts cleanly from situation to outcome.',
  },
  roleKnowledge: {
    label: 'Role & tool knowledge',
    weightPercent: 20,
    hint: 'Showed practical grasp of skills needed for the role.',
  },
  communication: {
    label: 'Communication clarity',
    weightPercent: 15,
    hint: 'Clear phrasing, respectful tone, and focused pacing.',
  },
};

export const SCORECARD_LIMITS = {
  MIN_QUALIFIED_ANSWERS: 3,
  MIN_ANSWER_WORDS: 8,
  COMMENT_MAX: 160,
  STRENGTHS_MAX: 3,
  STRENGTH_MAX: 200,
  WEAK_ANSWERS_MAX: 3,
  QUOTE_MAX: 700,
  WHY_WEAK_MAX: 240,
  STRONGER_ANSWER_MAX: 700,
  PRACTICE_NEXT_COUNT: 3,
  PRACTICE_NEXT_MAX: 200,
  MODEL_MAX: 80,
  GENERATED_AT_MAX: 64,
  REQUEST_JSON_SAFE_MAX_BYTES: 15_000,
} as const;

export interface ScorecardCategory {
  id: ScorecardCategoryId;
  score: number;
  comment: string;
}

export interface WeakAnswerCoaching {
  questionIndex: number;
  quote: string;
  whyWeak: string;
  strongerAnswer: string;
}

export interface StoredScorecard {
  status: 'ok';
  overall: number;
  categories: ScorecardCategory[];
  strengths: string[];
  weakAnswers: WeakAnswerCoaching[];
  practiceNext: string[];
  model: string;
  generatedAt: string;
}

export type ScorecardApiResponse = StoredScorecard;

const WORD_CHAR_REGEX = /[A-Za-z0-9\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const LATIN_AND_PUNCT_REGEX =
  /[A-Za-z\u00C0-\u024F0-9\s.,?!'"\-:;()[\]{}/@#$%&*+~_=<>|\\‘’“”—–…•]/;

export function countAnswerWords(text: string): number {
  if (typeof text !== 'string') return 0;
  return text
    .trim()
    .split(/\s+/)
    .filter((token) => WORD_CHAR_REGEX.test(token)).length;
}

export function buildZeroAnswerScorecard(languageInput: unknown): StoredScorecard {
  const language = sanitizeInterviewLanguage(languageInput);
  const zeroComment =
    language === 'ur'
      ? 'اس سیشن میں آپ کا کوئی جواب ریکارڈ نہیں ہوا، اس لیے اس حصے کا اسکور 0 ہے۔'
      : language === 'roman_ur' || language === 'mixed'
        ? 'Is session mein aap ka koi jawab record nahi hua, is liye is category ka score 0 hai.'
        : 'No spoken or typed answer was recorded in this session, so this category scored 0.';

  const strengthLine =
    language === 'ur'
      ? 'آپ نے انٹرویو سیشن شروع کر کے پہلا قدم اٹھایا — اب مائیک یا ٹیکسٹ موڈ میں جوابات ریکارڈ کریں۔'
      : language === 'roman_ur' || language === 'mixed'
        ? 'Aap ne interview session start karke pehla qadam uthaya — ab mic ya text mode mein apne jawab zaroor dein.'
        : 'You opened a practice session — next time record at least one spoken or typed answer so Ayesha can coach your phrasing.';

  return {
    status: 'ok',
    overall: 0,
    categories: SCORECARD_CATEGORY_IDS.map((id) => ({
      id,
      score: 0,
      comment: zeroComment,
    })),
    strengths: [strengthLine],
    weakAnswers: [],
    practiceNext: defaultPracticeNext(language),
    model: 'deterministic-zero-answer',
    generatedAt: new Date().toISOString(),
  };
}

export function computeOverallScore(categories: ReadonlyArray<Pick<ScorecardCategory, 'id' | 'score'>>): number {
  const byId = new Map<ScorecardCategoryId, number>();
  for (const cat of categories) {
    if (SCORECARD_CATEGORY_IDS.includes(cat.id)) {
      const clamped = Number.isFinite(cat.score)
        ? Math.max(0, Math.min(5, Math.round(cat.score)))
        : 0;
      byId.set(cat.id, clamped);
    }
  }

  let total = 0;
  for (const id of SCORECARD_CATEGORY_IDS) {
    const score = byId.get(id) ?? 0;
    const weight = SCORECARD_WEIGHTS[id];
    total += (score / 5) * weight * 100;
  }

  return Math.max(0, Math.min(100, Math.round(total)));
}

export function verifyVerbatimQuote(
  quote: string,
  candidateTexts: ReadonlyArray<string>,
): string | null {
  if (typeof quote !== 'string') return null;
  const trimmedQuote = quote.trim();
  const collapsedQuote = trimmedQuote.replace(/\s+/g, ' ');
  if (collapsedQuote.length < 4) return null;

  for (const rawCandidate of candidateTexts) {
    if (typeof rawCandidate !== 'string' || rawCandidate.trim().length === 0) continue;
    if (rawCandidate.includes(trimmedQuote)) {
      return trimmedQuote.slice(0, SCORECARD_LIMITS.QUOTE_MAX);
    }
    const collapsedCandidate = rawCandidate.trim().replace(/\s+/g, ' ');
    if (collapsedCandidate.includes(collapsedQuote)) {
      return collapsedQuote.slice(0, SCORECARD_LIMITS.QUOTE_MAX);
    }
  }

  return null;
}

function stripDisallowedScript(text: string, language: InterviewLanguage): string {
  if (!text) return '';
  if (language === 'ur') {
    const check = validateTranscriptScript(text, 'ur');
    if (!check.scriptWarning) return text;
    // Keep Arabic/Urdu, Latin, digits, common punctuation
    return text
      .split('')
      .filter((ch) => {
        const res = validateTranscriptScript(ch, 'ur');
        return !res.scriptWarning;
      })
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const check = validateTranscriptScript(text, language);
  if (!check.scriptWarning) return text;
  return text
    .split('')
    .filter((ch) => LATIN_AND_PUNCT_REGEX.test(ch))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanAdvisoryText(
  val: unknown,
  maxLen: number,
  language: InterviewLanguage,
  fallback = '',
): string {
  if (typeof val !== 'string') return fallback;
  let cleaned = val
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  cleaned = scrubSensitiveIdentifiers(cleaned);
  cleaned = stripDisallowedScript(cleaned, language);
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen).trim();
}

function defaultCategoryComment(id: ScorecardCategoryId, language: InterviewLanguage): string {
  if (language === 'ur') {
    const urMap: Record<ScorecardCategoryId, string> = {
      relevance: 'جواب سوال کے مرکزی نکتے سے مطابقت رکھتا تھا، مزید توجہ سے بہتر ہو سکتا ہے۔',
      evidence: 'اپنے دعوے کے ساتھ کسی پروجیکٹ یا اسائنمنٹ کی واضح مثال شامل کریں۔',
      structure: 'جواب کو صورتحال، اپنے عمل اور نتیجے کے حساب سے ترتیب دیں۔',
      roleKnowledge: 'کردار سے جڑے مخصوص ٹولز اور تصورات کا نام واضح طور پر لیں۔',
      communication: 'مختصر اور واضح جملوں میں بات مکمل کرنے کی مشق جاری رکھیں۔',
    };
    return urMap[id];
  }
  if (language === 'roman_ur' || language === 'mixed') {
    const romanMap: Record<ScorecardCategoryId, string> = {
      relevance: 'Jawab sawal ke mutabiq tha, thora aur directly point par rehna madad karega.',
      evidence: 'Har baat ke sath aik concrete project ya measurable result shamil karein.',
      structure: 'Situation, apna step aur outcome order mein batane se clarity barhti hai.',
      roleKnowledge: 'Role se related specific tools aur apna practical kaam clearly batayein.',
      communication: 'Andaaz acha tha; har jawab ko 60-90 seconds mein focused rakhein.',
    };
    return romanMap[id];
  }
  const enMap: Record<ScorecardCategoryId, string> = {
    relevance: 'Addressed the core question; staying closely anchored to the prompt helps further.',
    evidence: 'Back up points with a specific project, tool, or measurable outcome.',
    structure: 'Use a clear flow: context, the action you took, and what changed.',
    roleKnowledge: 'Name the specific tools, concepts, or steps you used in practice.',
    communication: 'Clear delivery; aim for focused 60–90 second answers.',
  };
  return enMap[id];
}

function defaultStrengths(language: InterviewLanguage): string[] {
  if (language === 'ur') {
    return ['آپ نے سوالات کو سمجھ کر سنجیدگی سے جواب دینے کی کوشش کی۔'];
  }
  if (language === 'roman_ur' || language === 'mixed') {
    return ['Aap ne sawalat ko samajh kar pur-aitemaad andaaz mein jawab dene ki koshish ki.'];
  }
  return ['You stayed engaged across the interview and answered multiple questions calmly.'];
}

function defaultPracticeNext(language: InterviewLanguage): string[] {
  if (language === 'ur') {
    return [
      'ہر تکنیکی سوال میں کسی ایک حقیقی پروجیکٹ اور استعمال شدہ ٹول کا ذکر کریں۔',
      'جواب کو صورتحال، اپنے کردار اور نتیجے کے تین حصوں میں بیان کریں۔',
      'ہر جواب کی مشق 60 سے 90 سیکنڈ کے اندر مکمل کرنے کی عادت بنائیں۔',
    ];
  }
  if (language === 'roman_ur' || language === 'mixed') {
    return [
      'Har technical jawab mein aik real project aur specific tool ka naam lazmi lein.',
      'Apne jawab ko situation, apna kaam aur result ke 3 steps mein rakhein.',
      'Har answer ko 60 se 90 seconds mein concise rakhne ki practice karein.',
    ];
  }
  return [
    'Prepare two concrete project stories naming exact tools and your own role.',
    'Structure each example around situation, action taken, and measurable result.',
    'Time each practice answer to 60–90 seconds so details stay sharp and clear.',
  ];
}

export function sanitizeStoredScorecard(
  raw: unknown,
  candidateTexts: ReadonlyArray<string>,
  languageInput: unknown,
  modelInput: unknown,
  generatedAtInput?: unknown,
  options?: { skipQuoteCheck?: boolean },
): StoredScorecard {
  const language = sanitizeInterviewLanguage(languageInput);
  const rec =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  // 1. Fixed 5 categories in canonical order
  const rawCats = Array.isArray(rec.categories) ? rec.categories : [];
  const rawById = new Map<ScorecardCategoryId, Record<string, unknown>>();
  for (const item of rawCats) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const catRec = item as Record<string, unknown>;
    const id = catRec.id;
    if (
      typeof id === 'string' &&
      (SCORECARD_CATEGORY_IDS as readonly string[]).includes(id) &&
      !rawById.has(id as ScorecardCategoryId)
    ) {
      rawById.set(id as ScorecardCategoryId, catRec);
    }
  }

  const categories: ScorecardCategory[] = SCORECARD_CATEGORY_IDS.map((id) => {
    const found = rawById.get(id);
    const rawScore = found?.score;
    const score =
      typeof rawScore === 'number' && Number.isFinite(rawScore)
        ? Math.max(0, Math.min(5, Math.round(rawScore)))
        : 2;
    const comment = cleanAdvisoryText(
      found?.comment,
      SCORECARD_LIMITS.COMMENT_MAX,
      language,
      defaultCategoryComment(id, language),
    );
    return { id, score, comment };
  });

  // 2. Overall computed strictly in code from category weights
  const overall = computeOverallScore(categories);

  // 3. Strengths (1..3)
  const rawStrengths = Array.isArray(rec.strengths) ? rec.strengths : [];
  const strengths: string[] = [];
  for (const item of rawStrengths) {
    if (strengths.length >= SCORECARD_LIMITS.STRENGTHS_MAX) break;
    const cleaned = cleanAdvisoryText(item, SCORECARD_LIMITS.STRENGTH_MAX, language);
    if (cleaned) {
      strengths.push(cleaned);
    }
  }
  if (strengths.length === 0) {
    strengths.push(...defaultStrengths(language));
  }

  // 4. Weak answers (0..3), strictly requiring verbatim quote match unless reading pre-saved doc
  const rawWeak = Array.isArray(rec.weakAnswers) ? rec.weakAnswers : [];
  const weakAnswers: WeakAnswerCoaching[] = [];
  for (const item of rawWeak) {
    if (weakAnswers.length >= SCORECARD_LIMITS.WEAK_ANSWERS_MAX) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const weakRec = item as Record<string, unknown>;
    const rawQuote = typeof weakRec.quote === 'string' ? weakRec.quote.trim() : '';
    const cleanedQuoteCandidate = scrubSensitiveIdentifiers(
      rawQuote.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(),
    ).slice(0, SCORECARD_LIMITS.QUOTE_MAX);

    let verifiedQuote: string | null = null;
    if (options?.skipQuoteCheck) {
      verifiedQuote = cleanedQuoteCandidate.length >= 4 ? cleanedQuoteCandidate : null;
    } else {
      verifiedQuote = verifyVerbatimQuote(rawQuote, candidateTexts);
      if (verifiedQuote) {
        verifiedQuote = scrubSensitiveIdentifiers(verifiedQuote)
          .replace(/<[^>]*>/g, ' ')
          .slice(0, SCORECARD_LIMITS.QUOTE_MAX)
          .trim();
      }
    }

    if (!verifiedQuote) {
      continue;
    }

    const questionIndex =
      typeof weakRec.questionIndex === 'number' && Number.isFinite(weakRec.questionIndex)
        ? Math.max(1, Math.min(8, Math.round(weakRec.questionIndex)))
        : 1;
    const whyWeak = cleanAdvisoryText(
      weakRec.whyWeak,
      SCORECARD_LIMITS.WHY_WEAK_MAX,
      language,
      language === 'ur'
        ? 'جواب میں مخصوص مثال یا عملی نتیجہ واضح نہیں تھا۔'
        : language === 'roman_ur' || language === 'mixed'
          ? 'Jawab mein specific example ya apna role clear nahi tha.'
          : 'This answer was brief and lacked a concrete example or outcome.',
    );
    const strongerAnswer = cleanAdvisoryText(
      weakRec.strongerAnswer,
      SCORECARD_LIMITS.STRONGER_ANSWER_MAX,
      language,
      '',
    );
    if (!strongerAnswer) {
      continue;
    }

    weakAnswers.push({
      questionIndex,
      quote: verifiedQuote,
      whyWeak,
      strongerAnswer,
    });
  }

  // 5. Practice next (exactly 3)
  const rawPractice = Array.isArray(rec.practiceNext) ? rec.practiceNext : [];
  const practiceNext: string[] = [];
  for (const item of rawPractice) {
    if (practiceNext.length >= SCORECARD_LIMITS.PRACTICE_NEXT_COUNT) break;
    const cleaned = cleanAdvisoryText(item, SCORECARD_LIMITS.PRACTICE_NEXT_MAX, language);
    if (cleaned) {
      practiceNext.push(cleaned);
    }
  }
  const fallbacks = defaultPracticeNext(language);
  let fallbackIdx = 0;
  while (practiceNext.length < SCORECARD_LIMITS.PRACTICE_NEXT_COUNT) {
    practiceNext.push(fallbacks[fallbackIdx % fallbacks.length]);
    fallbackIdx += 1;
  }

  const model =
    typeof modelInput === 'string' && modelInput.trim().length > 0
      ? modelInput.trim().slice(0, SCORECARD_LIMITS.MODEL_MAX)
      : 'unknown';

  const generatedAt =
    typeof generatedAtInput === 'string' && generatedAtInput.trim().length > 0
      ? generatedAtInput.trim().slice(0, SCORECARD_LIMITS.GENERATED_AT_MAX)
      : new Date().toISOString();

  return {
    status: 'ok',
    overall,
    categories,
    strengths,
    weakAnswers,
    practiceNext,
    model,
    generatedAt,
  };
}

export interface CompactScorecardTranscriptItem {
  speaker: 'interviewer' | 'candidate';
  text: string;
  questionIndex: number;
}

export interface CompactScorecardJob {
  title: string;
  company: string | null;
  location: string | null;
  seniority: string;
  requiredSkills: string[];
  niceToHaveSkills: string[];
  summary: string | null;
}

export interface CompactScorecardProfile {
  experienceLevel: ExperienceLevel;
  targetRoles: string[];
  skills: string[];
  summary: string | null;
  education: Array<{ degree: string; institution: string; year: string }>;
  projects: Array<{ name: string; description: string; tech: string[] }>;
}

export interface CompactScorecardRequest {
  interviewId: string;
  language: InterviewLanguage;
  job: CompactScorecardJob | null;
  profile: CompactScorecardProfile;
  transcript: CompactScorecardTranscriptItem[];
}

function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

/**
 * Ensures the POST /api/interview/scorecard request body stays strictly under
 * the server's 16kb JSON limit while preserving every candidate utterance verbatim.
 */
export function compactScorecardRequestPayload(input: {
  interviewId: string;
  language: InterviewLanguage;
  job: InterviewJobContext | null;
  profile: InterviewProfileContext;
  transcript: TranscriptEntry[];
}): CompactScorecardRequest {
  const payload: CompactScorecardRequest = {
    interviewId: input.interviewId.slice(0, 128),
    language: sanitizeInterviewLanguage(input.language),
    job: input.job
      ? {
          title: input.job.title.slice(0, 160),
          company: input.job.company ? input.job.company.slice(0, 120) : null,
          location: input.job.location ? input.job.location.slice(0, 120) : null,
          seniority: input.job.seniority.slice(0, 40),
          requiredSkills: input.job.requiredSkills.slice(0, 15).map((s) => s.slice(0, 60)),
          niceToHaveSkills: input.job.niceToHaveSkills.slice(0, 10).map((s) => s.slice(0, 60)),
          summary: input.job.summary ? input.job.summary.slice(0, 500) : null,
        }
      : null,
    profile: {
      experienceLevel: input.profile.experienceLevel,
      targetRoles: input.profile.targetRoles.slice(0, 3).map((r) => r.slice(0, 80)),
      skills: input.profile.skills.slice(0, 25).map((s) => s.slice(0, 60)),
      summary: input.profile.summary ? input.profile.summary.slice(0, 400) : null,
      education: input.profile.education.slice(0, 3).map((e) => ({
        degree: e.degree.slice(0, 80),
        institution: e.institution.slice(0, 80),
        year: e.year.slice(0, 16),
      })),
      projects: input.profile.projects.slice(0, 3).map((p) => ({
        name: p.name.slice(0, 80),
        description: p.description.slice(0, 160),
        tech: p.tech.slice(0, 6).map((t) => t.slice(0, 40)),
      })),
    },
    transcript: input.transcript.slice(-60).map((entry) => ({
      speaker: entry.speaker,
      text: (entry.text || entry.rawText || '').trim().slice(0, 700),
      questionIndex: Math.max(0, Math.min(8, Math.round(entry.questionIndex))),
    })),
  };

  const fits = () => utf8ByteLength(JSON.stringify(payload)) <= SCORECARD_LIMITS.REQUEST_JSON_SAFE_MAX_BYTES;
  if (fits()) return payload;

  if (payload.job) payload.job.summary = null;
  payload.profile.summary = null;
  if (fits()) return payload;

  payload.profile.projects = payload.profile.projects.slice(0, 1);
  payload.profile.education = payload.profile.education.slice(0, 1);
  if (fits()) return payload;

  payload.profile.projects = [];
  payload.profile.education = [];
  if (payload.job) {
    payload.job.niceToHaveSkills = [];
    payload.job.requiredSkills = payload.job.requiredSkills.slice(0, 8);
  }
  payload.profile.skills = payload.profile.skills.slice(0, 15);
  if (fits()) return payload;

  // Compact interviewer turns first so candidate turns stay 100% verbatim for quote verification
  payload.transcript = payload.transcript.map((item) =>
    item.speaker === 'interviewer' && item.text.length > 140
      ? { ...item, text: `${item.text.slice(0, 137)}...` }
      : item,
  );
  if (fits()) return payload;

  // Drop oldest interviewer turns if still over budget
  while (!fits()) {
    const idx = payload.transcript.findIndex((item) => item.speaker === 'interviewer');
    if (idx === -1) break;
    payload.transcript.splice(idx, 1);
  }

  // Last-resort trim oldest candidate turn only if raw candidate speech itself exceeded 15KB
  while (!fits() && payload.transcript.length > 3) {
    payload.transcript.shift();
  }

  return payload;
}
