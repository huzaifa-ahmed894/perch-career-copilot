import { describe, expect, it } from 'vitest';
import {
  buildZeroAnswerScorecard,
  compactScorecardRequestPayload,
  computeOverallScore,
  countAnswerWords,
  sanitizeStoredScorecard,
  SCORECARD_CATEGORY_IDS,
  SCORECARD_LIMITS,
  verifyVerbatimQuote,
} from '../src/shared/scorecard';
import type { TranscriptEntry } from '../src/shared/interview';

function makeTurn(
  speaker: 'interviewer' | 'candidate',
  text: string,
  questionIndex = 1,
  id = `${speaker}-${questionIndex}-${text.slice(0, 6)}`,
): TranscriptEntry {
  return {
    id,
    speaker,
    rawText: text,
    text,
    timestampMs: 1000,
    questionIndex,
    isFollowUp: false,
    replyLatencySeconds: 1.5,
    interrupted: false,
    interruptSource: null,
    scriptWarning: false,
    genderWarning: false,
  };
}

describe('computeOverallScore', () => {
  it('computes fixed weighted overall score (25/25/15/20/15) and clamps category bounds', () => {
    expect(
      computeOverallScore([
        { id: 'relevance', score: 5 },
        { id: 'evidence', score: 5 },
        { id: 'structure', score: 5 },
        { id: 'roleKnowledge', score: 5 },
        { id: 'communication', score: 5 },
      ]),
    ).toBe(100);

    expect(
      computeOverallScore([
        { id: 'relevance', score: 4 },
        { id: 'evidence', score: 2 },
        { id: 'structure', score: 5 },
        { id: 'roleKnowledge', score: 3 },
        { id: 'communication', score: 5 },
      ]),
    ).toBe(72);

    expect(
      computeOverallScore([
        { id: 'relevance', score: 99 },
        { id: 'evidence', score: -4 },
        { id: 'structure', score: Number.NaN },
        { id: 'roleKnowledge', score: 0 },
        { id: 'communication', score: 5 },
      ]),
    ).toBe(40);
  });
});

describe('scoring regardless of answer count', () => {
  it('builds a valid zero-score scorecard when no candidate turns were captured and counts words across scripts', () => {
    expect(countAnswerWords('Yes sure okay')).toBe(3);
    expect(countAnswerWords('میں نے ری ایکٹ اور ٹائپ اسکرپٹ پر کام کیا ہے')).toBe(11);

    const zeroMixed = buildZeroAnswerScorecard('mixed');
    expect(zeroMixed.status).toBe('ok');
    expect(zeroMixed.overall).toBe(0);
    expect(zeroMixed.categories).toHaveLength(5);
    expect(zeroMixed.categories.every((c) => c.score === 0)).toBe(true);
    expect(zeroMixed.categories[0].comment).not.toMatch(/[\u0600-\u06FF]/);
    expect(zeroMixed.strengths.length).toBeGreaterThanOrEqual(1);
    expect(zeroMixed.practiceNext).toHaveLength(SCORECARD_LIMITS.PRACTICE_NEXT_COUNT);

    const zeroUrdu = buildZeroAnswerScorecard('ur');
    expect(zeroUrdu.status).toBe('ok');
    expect(zeroUrdu.overall).toBe(0);
    expect(zeroUrdu.categories[0].comment).toMatch(/[\u0600-\u06FF]/);
  });

  it('scores brief 1-turn interviews cleanly without blocking on answer count', () => {
    const singleBriefTurn = ['Yes I know React.'];
    const scored = sanitizeStoredScorecard(
      {
        categories: [
          { id: 'relevance', score: 2, comment: 'Answered briefly' },
          { id: 'evidence', score: 1, comment: 'Needs a project example' },
          { id: 'structure', score: 1, comment: 'Only one sentence' },
          { id: 'roleKnowledge', score: 2, comment: 'Named React' },
          { id: 'communication', score: 2, comment: 'Polite but very short' },
        ],
        strengths: ['Direct response'],
        weakAnswers: [
          {
            questionIndex: 1,
            quote: 'Yes I know React.',
            whyWeak: 'Too brief without project proof.',
            strongerAnswer: 'I used React hooks and TypeScript to build [add your project feature].',
          },
        ],
        practiceNext: ['Give a real example', 'Speak for 60 seconds', 'State your outcome'],
      },
      singleBriefTurn,
      'en',
      'gemini-4-hydrogen',
    );

    expect(scored.status).toBe('ok');
    expect(scored.overall).toBe(32);
    expect(scored.weakAnswers).toHaveLength(1);
    expect(scored.weakAnswers[0].quote).toBe('Yes I know React.');
  });
});

describe('verifyVerbatimQuote and sanitizeStoredScorecard', () => {
  const candidateTurns = [
    'I worked on some frontend tasks in university and learned a bit about web development.',
    'Main ne React aur Tailwind CSS use karke aik portal banaya tha jis mein login aur dashboard tha.',
    'In my internship I fixed bugs and attended daily standups with the engineering team.',
  ];

  it('verifies exact and whitespace-collapsed candidate quotes and rejects fabricated quotes', () => {
    expect(
      verifyVerbatimQuote(
        'learned a bit about web development.',
        candidateTurns,
      ),
    ).toBe('learned a bit about web development.');

    expect(
      verifyVerbatimQuote(
        'I worked   on some\nfrontend tasks',
        candidateTurns,
      ),
    ).toBe('I worked on some frontend tasks');

    expect(
      verifyVerbatimQuote('I led a team of 12 engineers at Google.', candidateTurns),
    ).toBeNull();

    expect(verifyVerbatimQuote('abc', candidateTurns)).toBeNull();
  });

  it('recomputes overall, enforces canonical categories, drops non-verbatim quotes, scrubs PII, and normalizes lengths', () => {
    const sanitized = sanitizeStoredScorecard(
      {
        overall: 99,
        categories: [
          { id: 'communication', score: 4.4, comment: '<b>Clear</b> tone 42101-1234567-1.' },
          { id: 'relevance', score: 8, comment: 'On topic' },
          { id: 'evidence', score: 1, comment: 'Needs concrete metrics' },
          // missing structure & roleKnowledge should be filled deterministically
        ],
        strengths: ['Polite pacing', 'Honest answers'],
        weakAnswers: [
          {
            questionIndex: 12,
            quote: 'I worked on some frontend tasks in university',
            whyWeak: 'Too vague without tool names or outcome.',
            strongerAnswer: 'During my final-year project I built three React views that cut form errors by 30%.',
          },
          {
            questionIndex: 2,
            quote: 'This quote was completely invented by the model',
            whyWeak: 'Should be dropped',
            strongerAnswer: 'Should not appear',
          },
        ],
        practiceNext: ['Add metrics to project stories'],
      },
      candidateTurns,
      'en',
      'gemini-4-hydrogen',
      '2026-12-11T00:00:00.000Z',
    );

    expect(sanitized.status).toBe('ok');
    expect(sanitized.categories.map((c) => c.id)).toEqual([...SCORECARD_CATEGORY_IDS]);
    // relevance=5(25), evidence=1(5), structure=2(6), roleKnowledge=2(8), communication=4(12) => 56
    expect(sanitized.overall).toBe(56);
    expect(sanitized.categories.find((c) => c.id === 'communication')?.comment).not.toContain('<b>');
    expect(sanitized.categories.find((c) => c.id === 'communication')?.comment).not.toContain(
      '42101-1234567-1',
    );

    expect(sanitized.weakAnswers).toHaveLength(1);
    expect(sanitized.weakAnswers[0].questionIndex).toBe(8);
    expect(sanitized.weakAnswers[0].quote).toBe('I worked on some frontend tasks in university');

    expect(sanitized.practiceNext).toHaveLength(SCORECARD_LIMITS.PRACTICE_NEXT_COUNT);
    expect(sanitized.strengths).toEqual(['Polite pacing', 'Honest answers']);
  });

  it('strips Urdu script in roman_ur mode and Devanagari in ur mode', () => {
    const roman = sanitizeStoredScorecard(
      {
        categories: [
          { id: 'relevance', score: 3, comment: 'Acha jawab پراجیکٹ ke baray mein.' },
        ],
        strengths: ['Achi koshish اردو'],
        weakAnswers: [],
        practiceNext: ['Practice karein تمرین'],
      },
      candidateTurns,
      'roman_ur',
      'gemini-4-hydrogen',
    );
    expect(roman.categories[0].comment).not.toMatch(/[\u0600-\u06FF]/);
    expect(roman.strengths[0]).not.toMatch(/[\u0600-\u06FF]/);
    expect(roman.practiceNext[0]).not.toMatch(/[\u0600-\u06FF]/);

    const urdu = sanitizeStoredScorecard(
      {
        categories: [
          { id: 'relevance', score: 3, comment: 'آپ کا جواب اچھا था لیکن مختصر تھا۔' },
        ],
        strengths: ['پُراعتماد انداز'],
        weakAnswers: [],
        practiceNext: ['مثال شامل کریں'],
      },
      candidateTurns,
      'ur',
      'gemini-4-hydrogen',
    );
    expect(urdu.categories[0].comment).not.toMatch(/[\u0900-\u097F]/);
    expect(urdu.categories[0].comment).toContain('آپ کا جواب');
  });
});

describe('compactScorecardRequestPayload', () => {
  it('keeps large requests under 15KB while preserving candidate utterances verbatim', () => {
    const longTranscript: TranscriptEntry[] = [];
    for (let i = 1; i <= 25; i += 1) {
      longTranscript.push(
        makeTurn(
          'interviewer',
          `Question ${i}: ` + 'Please walk me through every detail of how you architected and tested your system. '.repeat(8),
          Math.min(8, Math.ceil(i / 3)),
          `q-${i}`,
        ),
      );
      longTranscript.push(
        makeTurn(
          'candidate',
          `Candidate verbatim answer ${i}: I built an Express API with TypeScript and Vitest unit tests.`,
          Math.min(8, Math.ceil(i / 3)),
          `a-${i}`,
        ),
      );
    }

    const compacted = compactScorecardRequestPayload({
      interviewId: 'int-123',
      language: 'en',
      job: {
        title: 'Junior Software Engineer',
        company: 'Acme Tech',
        location: 'Lahore',
        seniority: 'fresh_graduate',
        requiredSkills: Array.from({ length: 15 }, (_, idx) => `Skill-${idx}`),
        niceToHaveSkills: Array.from({ length: 10 }, (_, idx) => `Bonus-${idx}`),
        summary: 'Summary '.repeat(80),
      },
      profile: {
        experienceLevel: 'fresh_graduate',
        targetRoles: ['Backend Engineer', 'Full Stack Developer'],
        skills: Array.from({ length: 25 }, (_, idx) => `MySkill-${idx}`),
        summary: 'Profile '.repeat(80),
        education: [{ degree: 'BSCS', institution: 'FAST', year: '2026' }],
        projects: [{ name: 'Perch', description: 'Project '.repeat(40), tech: ['React', 'Node'] }],
      },
      transcript: longTranscript,
    });

    const jsonBytes = new TextEncoder().encode(JSON.stringify(compacted)).length;
    expect(jsonBytes).toBeLessThanOrEqual(SCORECARD_LIMITS.REQUEST_JSON_SAFE_MAX_BYTES);

    const candidateItems = compacted.transcript.filter((t) => t.speaker === 'candidate');
    expect(candidateItems.length).toBeGreaterThanOrEqual(20);
    expect(candidateItems[0].text).toContain('Candidate verbatim answer 1:');
  });
});
