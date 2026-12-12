export type RiskLevel = 'low' | 'medium' | 'high';
export type ScamRuleSeverity = 'high' | 'medium' | 'low';

export interface ScamRuleFlag {
  id: string;
  label: string;
  why: string;
  severity: ScamRuleSeverity;
}

export interface ScamRuleDefinition {
  id: string;
  label: string;
  why: string;
  severity: ScamRuleSeverity;
  match: (normalizedText: string, compactText: string, rawText: string) => boolean;
}

export interface ScamRulesResult {
  flags: ScamRuleFlag[];
  riskLevel: RiskLevel;
}

const RISK_RANK: Record<RiskLevel, number> = {
  low: 0,
  medium: 1,
  high: 2,
};

export function maxRiskLevel(a: RiskLevel, b: RiskLevel): RiskLevel {
  return RISK_RANK[a] >= RISK_RANK[b] ? a : b;
}

export function computeRulesRiskLevel(flags: readonly ScamRuleFlag[]): RiskLevel {
  let highCount = 0;
  let mediumCount = 0;
  for (const flag of flags) {
    if (flag.severity === 'high') highCount += 1;
    if (flag.severity === 'medium') mediumCount += 1;
  }
  if (highCount >= 1 || mediumCount >= 2) {
    return 'high';
  }
  if (mediumCount === 1) {
    return 'medium';
  }
  return 'low';
}

const EMAIL_REGEX = /[a-z0-9._%+-]+@([a-z0-9.-]+\.[a-z]{2,})/gi;
const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.uk',
  'ymail.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'msn.com',
  'proton.me',
  'protonmail.com',
]);

const MONEY_PAYMENT_PATTERNS: RegExp[] = [
  /\b(registration|joining|training|processing|application|form|interview|security|verification|onboarding)\s*(fee|fees|charges|deposit|amount)\b/i,
  /\b(pay\s*first|advance\s*(payment|fee|fees|charges|money)|security\s*deposit|courier\s*charges|kit\s*charges|refundable\s*deposit)\b/i,
  /\b(easy\s*paisa|easypaisa|jazz\s*cash|jazzcash|sada\s*pay|sadapay|naya\s*pay|nayapay)\b.*\b(send|transfer|pay|deposit|fee|bhej|jama|account|number)\b/i,
  /\b(send|transfer|pay|deposit|bhej\w*|jama)\b.*\b(easy\s*paisa|easypaisa|jazz\s*cash|jazzcash|bank\s*transfer|ibft)\b/i,
  /\b(paisay|paise|pesay|rupees|rs\.?\s*\d{3,5})\s*(pehle|first|advance|jama|bhejen|bhejna|lagain|dena)\b/i,
  /\b(fee\s*jama|registration\s*charges|advance\s*paisay|advance\s*paise|security\s*jama)\b/i,
];

const SENSITIVE_ID_PATTERNS: RegExp[] = [
  /\b(cnic|national\s*id|id\s*card|shanakhti\s*card)\b.*\b(send|submit|upload|share|whatsapp|copy|front|back|photo|number|bhej)\b/i,
  /\b(send|submit|upload|share|whatsapp|bhej\w*)\b.*\b(cnic|shanakhti\s*card|bank\s*account|iban|atm\s*(card|pin)|otp|cvv)\b/i,
  /\b(atm\s*pin|card\s*pin|cvv|otp\s*(code|share|batayen|batao)|bank\s*account\s*details\s*before)\b/i,
];

const UNREALISTIC_PAY_PATTERNS: RegExp[] = [
  /\b(earn|make|kamayen|kamao|income)\b.{0,35}\b(\d{2,3}\s*k|\d{1,3},\d{3}|lakhs?|hazaron)\b.{0,25}\b(daily|per\s*day|a\s*day|weekly|per\s*week|rozana)\b/i,
  /\b(daily|weekly|rozana)\b.{0,25}\b(earn|income|salary|payout|kamai)\b.{0,35}\b(\d{2,3}\s*k|\d{1,3},\d{3}|lakhs?)\b/i,
  /\b(no\s*experience\s*(needed|required)|bina\s*tajurba).{0,40}\b(guaranteed|100%|pakka|confirm)\b/i,
  /\b(guaranteed\s*(job|income|salary|earning)|easy\s*money|work\s*from\s*home.{0,25}(daily|weekly)\s*(income|payout))\b/i,
  /\b(ghar\s*baithe).{0,35}\b(hazaron|lakhon|kamayen|daily|weekly)\b/i,
];

const FORWARD_SHARE_PATTERNS: RegExp[] = [
  /\b(share|forward)\b.{0,35}\b(\d+\s*(groups|friends|contacts|logon)|whatsapp\s*groups|doston)\b/i,
  /\b(doston\s*ko\s*bhej|groups\s*mein\s*share|invite\s*\d+\s*(friends|people)|refer\s*\d+\s*to\s*(unlock|join|withdraw))\b/i,
];

const URGENCY_PATTERNS: RegExp[] = [
  /\b(urgent\s*hiring.{0,30}(today\s*only|within\s*\d+\s*hours?|immediate)|last\s*\d+\s*(seats?|slots?|vacancies)\s*(left|only)|only\s*\d+\s*seats?\s*left)\b/i,
  /\b(apply\s*(immediately|right\s*now|today\s*only)\s*(or\s*(lose|miss)|before\s*it\s*closes)|limited\s*time\s*offer)\b/i,
  /\b(abhi\s*message\s*karein\s*warna|aakhri\s*mauqa|sirf\s*aaj|foran\s*rabta\s*karein\s*warna)\b/i,
];

const HAS_CORPORATE_DOMAIN_EMAIL = (rawText: string): boolean => {
  const matches = rawText.matchAll(EMAIL_REGEX);
  for (const m of matches) {
    const domain = m[1]?.toLowerCase();
    if (domain && !FREE_EMAIL_DOMAINS.has(domain)) {
      return true;
    }
  }
  return false;
};

const HAS_HTTPS_LINK = (rawText: string): boolean =>
  /https?:\/\/(?!wa\.me\/|api\.whatsapp\.com\/|chat\.whatsapp\.com\/)[a-z0-9.-]+\.[a-z]{2,}/i.test(
    rawText,
  );

const HAS_FREE_EMAIL = (rawText: string): boolean => {
  const matches = rawText.matchAll(EMAIL_REGEX);
  for (const m of matches) {
    const domain = m[1]?.toLowerCase();
    if (domain && FREE_EMAIL_DOMAINS.has(domain)) {
      return true;
    }
  }
  return false;
};

const HAS_COMPANY_CUE = (rawText: string): boolean => {
  if (HAS_CORPORATE_DOMAIN_EMAIL(rawText)) return true;
  if (
    /\b(company|employer|organization)\s*:\s*(?!not\s*specified|n\/a|none|confidential|reputed)[a-z0-9][a-z0-9 &.,'-]{2,}/i.test(
      rawText,
    )
  ) {
    return true;
  }
  if (
    /\b[A-Z][A-Za-z0-9&'-]{1,}\s+(Pvt\.?\s*Ltd\.?|Private\s+Limited|Ltd\.?|Technologies|Systems|Labs|Studios|Digital|Solutions|Bank|Group|Network|Analytics|Works|Holdings|Services)\b/.test(
      rawText,
    )
  ) {
    return true;
  }
  return false;
};

/**
 * Extensible table of deterministic Pakistani & general job-scam heuristic rules.
 */
export const SCAM_RULES: readonly ScamRuleDefinition[] = [
  {
    id: 'upfront_fee',
    label: 'Asks for money or upfront fees',
    why: 'Legitimate employers never ask candidates to pay registration, training, security, kit, or Easypaisa/JazzCash fees.',
    severity: 'high',
    match: (normalized, compact) =>
      MONEY_PAYMENT_PATTERNS.some((rx) => rx.test(normalized) || rx.test(compact)),
  },
  {
    id: 'sensitive_financial_docs',
    label: 'Requests CNIC, bank, or OTP details early',
    why: 'Asking for CNIC copies, bank account/IBAN details, ATM PINs, or OTP codes before a formal offer is a serious identity-theft risk.',
    severity: 'high',
    match: (normalized, compact) =>
      SENSITIVE_ID_PATTERNS.some((rx) => rx.test(normalized) || rx.test(compact)),
  },
  {
    id: 'unrealistic_earnings',
    label: 'Unrealistic or guaranteed pay claims',
    why: 'Claims of guaranteed high daily or weekly payouts from home with zero experience are common task-scam hooks.',
    severity: 'high',
    match: (normalized, compact) =>
      UNREALISTIC_PAY_PATTERNS.some((rx) => rx.test(normalized) || rx.test(compact)),
  },
  {
    id: 'forwarding_chain',
    label: 'Asks you to forward or invite others',
    why: 'Real job postings never require sharing to WhatsApp groups or referring contacts to unlock an interview or payout.',
    severity: 'high',
    match: (normalized, compact) =>
      FORWARD_SHARE_PATTERNS.some((rx) => rx.test(normalized) || rx.test(compact)),
  },
  {
    id: 'free_email_contact',
    label: 'Uses a free personal email domain',
    why: 'Using Gmail, Yahoo, Hotmail, or Outlook instead of a verifiable company domain makes it harder to confirm the recruiter.',
    severity: 'medium',
    match: (_normalized, _compact, rawText) =>
      HAS_FREE_EMAIL(rawText) && !HAS_CORPORATE_DOMAIN_EMAIL(rawText),
  },
  {
    id: 'whatsapp_only_contact',
    label: 'WhatsApp-only application contact',
    why: 'Applying solely through a personal WhatsApp number with no official company email or career portal increases impersonation risk.',
    severity: 'medium',
    match: (normalized, compact, rawText) => {
      const mentionsWhatsApp =
        /\b(whats\s*app|wa\.me|chat\.whatsapp\.com)\b/i.test(normalized) ||
        compact.includes('whatsapp');
      if (!mentionsWhatsApp) return false;
      return !HAS_CORPORATE_DOMAIN_EMAIL(rawText) && !HAS_HTTPS_LINK(rawText);
    },
  },
  {
    id: 'urgency_pressure',
    label: 'High-pressure urgency tactics',
    why: 'Artificially short deadlines or "last 2 seats today only" warnings are often used to rush candidates past due diligence.',
    severity: 'medium',
    match: (normalized, compact) =>
      URGENCY_PATTERNS.some((rx) => rx.test(normalized) || rx.test(compact)),
  },
  {
    id: 'missing_company_name',
    label: 'No identifiable company name',
    why: 'The post does not clearly identify a specific employer or official corporate domain to research independently.',
    severity: 'low',
    match: (_normalized, _compact, rawText) => !HAS_COMPANY_CUE(rawText),
  },
];

export function runScamRules(text: string): ScamRulesResult {
  const rawText = typeof text === 'string' ? text : '';
  const normalized = rawText.replace(/\s+/g, ' ').trim();
  const compact = normalized.toLowerCase().replace(/\s+/g, '');

  const flags: ScamRuleFlag[] = [];
  for (const rule of SCAM_RULES) {
    if (rule.match(normalized, compact, rawText)) {
      flags.push({
        id: rule.id,
        label: rule.label,
        why: rule.why,
        severity: rule.severity,
      });
    }
  }

  return {
    flags,
    riskLevel: computeRulesRiskLevel(flags),
  };
}
