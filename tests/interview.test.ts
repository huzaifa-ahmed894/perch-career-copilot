import { describe, expect, it } from 'vitest';
import {
  appendTranscriptChunk,
  checkInterviewerGender,
  computeInterviewStats,
  INTERVIEW_QUESTION_ORDER,
  sanitizeInterviewPlan,
  validateTranscriptScript,
} from '../src/shared/interview';

describe('validateTranscriptScript', () => {
  it('allows Arabic-Urdu script and Latin in Urdu mode, flags Devanagari', () => {
    expect(validateTranscriptScript('میں React اور TypeScript پر کام کرتی ہوں۔', 'ur')).toEqual({
      scriptWarning: false,
      disallowedChars: [],
    });

    const devanagari = validateTranscriptScript('मैं ठीक हूँ', 'ur');
    expect(devanagari.scriptWarning).toBe(true);
    expect(devanagari.disallowedChars.length).toBeGreaterThan(0);
  });

  it('allows Latin only in Roman Urdu, Mixed, and English modes, flagging Urdu/Arabic and Devanagari', () => {
    expect(
      validateTranscriptScript('Assalam-o-Alaikum, main ne Next.js project banaya hai.', 'roman_ur'),
    ).toEqual({
      scriptWarning: false,
      disallowedChars: [],
    });

    expect(
      validateTranscriptScript('Okay, aap apne React project ke baray mein batayein.', 'mixed'),
    ).toEqual({
      scriptWarning: false,
      disallowedChars: [],
    });

    const urduInRoman = validateTranscriptScript('Main پراجیکٹ par kaam karti hoon.', 'roman_ur');
    expect(urduInRoman.scriptWarning).toBe(true);
    expect(urduInRoman.disallowedChars).toContain('پ');

    const urduInMixed = validateTranscriptScript('Theek hai، اب اگلا سوال.', 'mixed');
    expect(urduInMixed.scriptWarning).toBe(true);
    expect(urduInMixed.disallowedChars.length).toBeGreaterThan(0);

    const hindiInEnglish = validateTranscriptScript('Hello नमस्ते', 'en');
    expect(hindiInEnglish.scriptWarning).toBe(true);
  });
});

describe('checkInterviewerGender', () => {
  it('detects masculine first-person Urdu and Roman Urdu verbs accurately', () => {
    expect(checkInterviewerGender('میں پوچھتا ہوں کہ آپ نے کیا کیا؟', 'ur')).toBe(true);
    expect(checkInterviewerGender('میں سمجھ گیا کہ آپ کیا کہہ رہے ہیں۔', 'ur')).toBe(true);
    expect(checkInterviewerGender('Main samajh gaya aap ka point.', 'roman_ur')).toBe(true);
    expect(checkInterviewerGender('Main puch raha tha ke aap ka experience kaisa raha.', 'mixed')).toBe(true);
  });

  it('does not flag feminine or gender-neutral phrasing', () => {
    expect(checkInterviewerGender('میں پوچھ رہی تھی کہ آپ نے کون سا ٹول استعمال کیا؟', 'ur')).toBe(false);
    expect(checkInterviewerGender('Main samajh gayi. Ab agla sawal batayein.', 'roman_ur')).toBe(false);
    expect(checkInterviewerGender('Main puch rahi thi, aap ne kitne users support kiye?', 'mixed')).toBe(false);
    // Ignored in English mode
    expect(checkInterviewerGender('Main samajh gaya', 'en')).toBe(false);
  });
});

describe('sanitizeInterviewPlan', () => {
  it('enforces exact 8 questions in required order and scrubs CNIC numbers', () => {
    const plan = sanitizeInterviewPlan(
      {
        openingLine: 'Assalam-o-Alaikum 42101-1234567-1 welcome!',
        questions: [
          { type: 'motivation', question: 'Why this role?', whatGoodLooksLike: 'Clear goal' },
          { type: 'intro', question: 'Tell me about yourself.', whatGoodLooksLike: 'Concise' },
          { type: 'technical', question: 'Explain React state.', whatGoodLooksLike: 'Hooks example' },
        ],
      },
      'Frontend Developer',
      'en',
    );

    expect(plan.openingLine).not.toContain('42101-1234567-1');
    expect(plan.questions).toHaveLength(8);
    expect(plan.questions.map((q) => q.type)).toEqual([...INTERVIEW_QUESTION_ORDER]);
    expect(plan.questions[0].question).toBe('Tell me about yourself.');
    expect(plan.questions[1].question).toBe('Explain React state.');
    expect(plan.questions[7].question).toBe('Why this role?');
  });
});

describe('appendTranscriptChunk and computeInterviewStats', () => {
  it('preserves streamed spacing verbatim and computes median latency', () => {
    let text = '';
    text = appendTranscriptChunk(text, 'Hello');
    text = appendTranscriptChunk(text, ' aap');
    text = appendTranscriptChunk(text, ' kaise hain?');
    expect(text).toBe('Hello aap kaise hain?');

    const stats = computeInterviewStats([
      {
        id: '1',
        speaker: 'interviewer',
        rawText: 'Q1',
        text: 'Q1',
        timestampMs: 1,
        questionIndex: 0,
        isFollowUp: false,
        replyLatencySeconds: 1.5,
        interrupted: false,
        interruptSource: null,
        scriptWarning: false,
        genderWarning: false,
      },
      {
        id: '2',
        speaker: 'candidate',
        rawText: 'A1',
        text: 'A1',
        timestampMs: 2,
        questionIndex: 0,
        isFollowUp: false,
        replyLatencySeconds: 4.5,
        interrupted: true,
        interruptSource: 'button',
        scriptWarning: true,
        genderWarning: false,
      },
      {
        id: '3',
        speaker: 'interviewer',
        rawText: 'Q2',
        text: 'Q2',
        timestampMs: 3,
        questionIndex: 1,
        isFollowUp: false,
        replyLatencySeconds: 2.5,
        interrupted: false,
        interruptSource: null,
        scriptWarning: false,
        genderWarning: true,
      },
    ]);

    expect(stats).toEqual({
      genderWarnings: 1,
      scriptWarnings: 1,
      interruptions: 1,
      medianReplyLatencySeconds: 2.5,
    });
  });
});
