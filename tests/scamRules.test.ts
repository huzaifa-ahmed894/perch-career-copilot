import { describe, expect, it } from 'vitest';
import { maxRiskLevel, runScamRules } from '../src/shared/scamRules';
import scamCases from './scam_cases.json';

describe('runScamRules', () => {
  it('flags upfront fee requests in English and Roman Urdu as high risk', () => {
    const enResult = runScamRules(
      'Acme Logistics Ltd is hiring. Pay a Rs 1,500 registration fee via Easypaisa before interview.',
    );
    expect(enResult.riskLevel).toBe('high');
    expect(enResult.flags.some((f) => f.id === 'upfront_fee')).toBe(true);

    const urResult = runScamRules(
      'Company: Rozgar Hub Solutions. Interview ke liye 1000 paisay advance jama karwain.',
    );
    expect(urResult.riskLevel).toBe('high');
    expect(urResult.flags.some((f) => f.id === 'upfront_fee')).toBe(true);
  });

  it('flags CNIC/bank/OTP solicitation at application stage as high risk', () => {
    const res = runScamRules(
      'ABC Technologies Lahore: Please send your CNIC front back copy and ATM PIN for verification.',
    );
    expect(res.riskLevel).toBe('high');
    expect(res.flags.some((f) => f.id === 'sensitive_financial_docs')).toBe(true);
  });

  it('flags two medium signals (free email + WhatsApp only) as high risk', () => {
    const res = runScamRules(
      'ABC Solutions is hiring Sales Executive. Send CV on WhatsApp 0321-0000000 or hr.recruiter99@gmail.com.',
    );
    expect(res.flags.some((f) => f.id === 'free_email_contact')).toBe(true);
    expect(res.flags.some((f) => f.id === 'whatsapp_only_contact')).toBe(true);
    expect(res.riskLevel).toBe('high');
  });

  it('flags a single medium signal as medium risk', () => {
    const res = runScamRules(
      'Crescent Traders Pvt Ltd seeks an Office Coordinator. Email CV to crescent.hr@yahoo.com.',
    );
    expect(res.flags.map((f) => f.id)).toContain('free_email_contact');
    expect(res.riskLevel).toBe('medium');
  });

  it('respects maxRiskLevel monotonicity so model output never lowers rules risk', () => {
    expect(maxRiskLevel('high', 'low')).toBe('high');
    expect(maxRiskLevel('medium', 'low')).toBe('medium');
    expect(maxRiskLevel('low', 'high')).toBe('high');
  });
});

describe('tests/scam_cases.json', () => {
  for (const testCase of scamCases) {
    it(`evaluates ${testCase.id} as ${testCase.expectedRisk}`, () => {
      const result = runScamRules(testCase.text);
      expect(result.riskLevel).toBe(testCase.expectedRisk);
    });
  }
});
