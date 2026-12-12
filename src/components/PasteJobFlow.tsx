import React, { useState } from 'react';
import { AlertTriangle, ArrowLeft, CheckCircle2, FileText, Link2, Loader2, Plus, X } from 'lucide-react';
import { authedFetch } from '../lib/api';
import {
  createJobWithAnalysis,
  type StoredJobDoc,
  type StoredMatchDoc,
} from '../lib/collections';
import {
  isSafeHttpUrl,
  isValidEmailFormat,
  JOB_LIMITS,
  sanitizeParsedJob,
  SCAM_DISCLAIMER,
  type ApplyMethod,
  type MatchExplanationData,
  type ParsedJobData,
  type ScamCheckReport,
} from '../shared/jobs';
import { computeMatch, type JobSeniority } from '../shared/matching';
import { runScamRules } from '../shared/scamRules';
import type { ExperienceLevel } from '../../shared/cv';

interface PasteJobFlowProps {
  uid: string;
  profileSkills: string[];
  experienceLevel: ExperienceLevel;
  targetRoles: string[];
  onCancel: () => void;
  onSaved: (created: { job: StoredJobDoc; match: StoredMatchDoc }) => void;
}

const SENIORITY_OPTIONS: { value: JobSeniority; label: string }[] = [
  { value: 'fresh_graduate', label: 'Fresh graduate' },
  { value: 'early_career', label: 'Early career (1–2 yrs)' },
  { value: 'mid_level', label: 'Mid-level (3–5 yrs)' },
  { value: 'senior', label: 'Senior (5+ yrs)' },
  { value: 'unknown', label: 'Unspecified / Unknown' },
];

const APPLY_METHOD_OPTIONS: { value: ApplyMethod; label: string }[] = [
  { value: 'link', label: 'Career link' },
  { value: 'email', label: 'Email' },
  { value: 'form', label: 'Online form' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'unknown', label: 'Unknown' },
];

export function PasteJobFlow({
  uid,
  profileSkills,
  experienceLevel,
  targetRoles,
  onCancel,
  onSaved,
}: PasteJobFlowProps) {
  const [step, setStep] = useState<'paste' | 'review'>('paste');
  const [rawText, setRawText] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [parsed, setParsed] = useState<ParsedJobData | null>(null);
  const [newReqSkill, setNewReqSkill] = useState('');
  const [newNiceSkill, setNewNiceSkill] = useState('');

  const handleParse = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedText = rawText.trim();
    if (!trimmedText) {
      setError('Please paste the job posting text first.');
      return;
    }
    if (trimmedText.length > JOB_LIMITS.RAW_TEXT_MAX) {
      setError(`Job text must be ${JOB_LIMITS.RAW_TEXT_MAX.toLocaleString()} characters or fewer.`);
      return;
    }

    const trimmedUrl = sourceUrl.trim();
    if (trimmedUrl && !isSafeHttpUrl(trimmedUrl)) {
      setError('Reference link must start with http:// or https://.');
      return;
    }

    setParsing(true);
    try {
      const response = await authedFetch('/api/jobs/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: trimmedText }),
      });

      const data = (await response.json().catch(() => null)) as {
        parsed?: ParsedJobData;
        error?: string;
      } | null;
      if (!response.ok || !data?.parsed) {
        setError(data?.error ?? 'Could not parse this job posting right now. Please try again.');
        return;
      }

      const cleaned = sanitizeParsedJob(data.parsed);
      if (trimmedUrl && !cleaned.applyUrl) {
        cleaned.applyUrl = trimmedUrl;
      }
      setParsed(cleaned);
      setStep('review');
    } catch (err) {
      if (err instanceof Error && err.message === 'Authentication required.') {
        setError('Please sign in again to parse job postings.');
      } else {
        setError('Unable to reach the job parser right now. Please try again.');
      }
    } finally {
      setParsing(false);
    }
  };

  const addSkill = (field: 'requiredSkills' | 'niceToHaveSkills', rawValue: string) => {
    if (!parsed) return;
    const cleaned = rawValue.trim();
    if (!cleaned) return;
    const current = parsed[field];
    if (current.length >= JOB_LIMITS.SKILLS_MAX) return;
    const updated = sanitizeParsedJob({
      ...parsed,
      [field]: [...current, cleaned],
    });
    setParsed(updated);
  };

  const removeSkill = (field: 'requiredSkills' | 'niceToHaveSkills', index: number) => {
    if (!parsed) return;
    setParsed({
      ...parsed,
      [field]: parsed[field].filter((_, i) => i !== index),
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed) return;
    setError(null);

    if (!parsed.title.trim()) {
      setError('Please enter a job title before saving.');
      return;
    }
    if (parsed.applyEmail && !isValidEmailFormat(parsed.applyEmail)) {
      setError('Please enter a valid application email or leave it blank.');
      return;
    }
    if (parsed.applyUrl && !isSafeHttpUrl(parsed.applyUrl)) {
      setError('Application URL must start with http:// or https://.');
      return;
    }

    const sanitizedParsed = sanitizeParsedJob(parsed);
    const trimmedSourceUrl = sourceUrl.trim();
    const safeSourceUrl = trimmedSourceUrl && isSafeHttpUrl(trimmedSourceUrl) ? trimmedSourceUrl : undefined;

    setSaving(true);
    try {
      const trimmedText = rawText.trim();
      const [matchResp, scamResp] = await Promise.allSettled([
        authedFetch('/api/match/explain', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            profile: {
              skills: profileSkills,
              experienceLevel,
              targetRoles,
            },
            job: {
              title: sanitizedParsed.title,
              company: sanitizedParsed.company,
              requiredSkills: sanitizedParsed.requiredSkills,
              niceToHaveSkills: sanitizedParsed.niceToHaveSkills,
              seniority: sanitizedParsed.seniority,
            },
          }),
        }),
        authedFetch('/api/scam/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: trimmedText }),
        }),
      ]);

      // Build match result (use server response or deterministic fallback)
      const localMatch = computeMatch(
        { skills: profileSkills, experienceLevel, targetRoles },
        {
          title: sanitizedParsed.title,
          company: sanitizedParsed.company,
          requiredSkills: sanitizedParsed.requiredSkills,
          niceToHaveSkills: sanitizedParsed.niceToHaveSkills,
          seniority: sanitizedParsed.seniority,
        },
      );

      let matchPayload = {
        score: localMatch.score,
        components: localMatch.components,
        matchedSkills: localMatch.matchedSkills,
        missingSkills: localMatch.missingSkills,
        niceToHaveMatched: localMatch.niceToHaveMatched,
        levelFit: localMatch.levelFit,
        reasons: [
          localMatch.matchedSkills.length > 0
            ? `Matched required skills: ${localMatch.matchedSkills.join(', ')}.`
            : 'No required skills matched your current CV yet.',
          ...(localMatch.missingSkills.length > 0
            ? [`Missing required skills: ${localMatch.missingSkills.join(', ')}.`]
            : []),
        ],
        suggestions: ['Review missing skills and verify the company details before applying.'],
        summary: sanitizedParsed.summary ?? undefined,
      };

      if (matchResp.status === 'fulfilled' && matchResp.value.ok) {
        const matchJson = (await matchResp.value.json()) as Partial<MatchExplanationData>;
        if (typeof matchJson.score === 'number' && matchJson.components) {
          matchPayload = {
            score: matchJson.score,
            components: matchJson.components,
            matchedSkills: matchJson.matchedSkills ?? localMatch.matchedSkills,
            missingSkills: matchJson.missingSkills ?? localMatch.missingSkills,
            niceToHaveMatched: matchJson.niceToHaveMatched ?? localMatch.niceToHaveMatched,
            levelFit: matchJson.levelFit ?? localMatch.levelFit,
            reasons:
              Array.isArray(matchJson.reasons) && matchJson.reasons.length > 0
                ? matchJson.reasons
                : matchPayload.reasons,
            suggestions:
              Array.isArray(matchJson.suggestions) && matchJson.suggestions.length > 0
                ? matchJson.suggestions
                : matchPayload.suggestions,
            summary: sanitizedParsed.summary ?? undefined,
          };
        }
      }

      // Build scam report (use server response or deterministic rules fallback)
      const localRules = runScamRules(trimmedText);
      let scamReport: ScamCheckReport = {
        riskLevel: localRules.riskLevel,
        rulesRiskLevel: localRules.riskLevel,
        modelRiskLevel: null,
        ruleFlags: localRules.flags,
        redFlags: [],
        safeSigns: [],
        advice: ['Never pay upfront fees or share CNIC/OTP details at the application stage.'],
        disclaimer: SCAM_DISCLAIMER,
        aiUnavailable: true,
      };

      if (scamResp.status === 'fulfilled' && scamResp.value.ok) {
        scamReport = (await scamResp.value.json()) as ScamCheckReport;
      }

      const created = await createJobWithAnalysis(uid, {
        source: 'pasted',
        sourceUrl: safeSourceUrl,
        rawText: trimmedText,
        parsed: sanitizedParsed,
        scamReport,
        match: matchPayload,
      });

      onSaved(created);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save this job right now. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-2 text-sm font-medium text-[var(--perch-ink-muted)] hover:text-[var(--perch-ink)] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to Jobs</span>
        </button>
        <span className="text-xs text-[var(--perch-ink-muted)]">
          {step === 'paste' ? 'Step 1 of 2 · Paste posting' : 'Step 2 of 2 · Review parsed fields'}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="perch-card p-4 border-[var(--perch-danger)]/40 bg-[var(--perch-danger)]/10 text-sm text-[var(--perch-danger)] flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-0.5">
            <p>{error}</p>
          </div>
        </div>
      )}

      {step === 'paste' && (
        <form onSubmit={handleParse} className="perch-card p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <h2 className="font-heading text-xl font-bold text-[var(--perch-ink)]">
              Paste a job post
            </h2>
            <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed">
              Copy the job description text from LinkedIn, Rozee, WhatsApp, or a company page.
              Perch treats pasted text as untrusted data and never visits external links automatically.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="job-raw-text"
                className="text-sm font-medium text-[var(--perch-ink)]"
              >
                Job posting text
              </label>
              <span className="text-xs text-[var(--perch-ink-muted)] tabular-nums">
                {rawText.length.toLocaleString()} / {JOB_LIMITS.RAW_TEXT_MAX.toLocaleString()}
              </span>
            </div>
            <textarea
              id="job-raw-text"
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              maxLength={JOB_LIMITS.RAW_TEXT_MAX}
              rows={10}
              required
              placeholder="Paste the role title, company name, requirements, location, and how to apply..."
              className="w-full rounded-[10px] border border-[var(--perch-border)] bg-[var(--perch-bg)] px-4 py-3 text-sm text-[var(--perch-ink)] placeholder:text-[var(--perch-ink-muted)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="job-source-url"
              className="text-sm font-medium text-[var(--perch-ink)] flex items-center gap-2"
            >
              <Link2 className="w-4 h-4 text-[var(--perch-ink-muted)]" aria-hidden="true" />
              <span>Reference job link (optional)</span>
            </label>
            <input
              id="job-source-url"
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              maxLength={JOB_LIMITS.SOURCE_URL_MAX}
              placeholder="https://..."
              className="w-full rounded-[10px] border border-[var(--perch-border)] bg-[var(--perch-bg)] px-4 py-2.5 text-sm text-[var(--perch-ink)] placeholder:text-[var(--perch-ink-muted)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
            />
            <p className="text-xs text-[var(--perch-ink-muted)]">
              Saved only as your bookmark reference. Perch never fetches or scrapes URLs.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="perch-btn px-5 py-2.5 text-sm font-medium border border-[var(--perch-border)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={parsing || !rawText.trim()}
              className="perch-btn inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold perch-primary  disabled:opacity-50 cursor-pointer"
            >
              {parsing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Parsing job post...</span>
                </>
              ) : (
                <>
                  <FileText className="w-4 h-4" aria-hidden="true" />
                  <span>Parse job post</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {step === 'review' && parsed && (
        <form onSubmit={handleSave} className="perch-card p-6 sm:p-8 space-y-6">
          {/* Confidence Banner */}
          <div className="rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-[var(--perch-ink)]">
                  AI-parsed, please check
                </span>
                <span aria-hidden="true" className="text-[var(--perch-ink-muted)]">
                  ·
                </span>
                <span
                  className={`text-xs font-semibold ${
                    parsed.parseConfidence === 'high'
                      ? 'text-[var(--perch-accent)]'
                      : parsed.parseConfidence === 'medium'
                        ? 'text-[var(--perch-warn)]'
                        : 'text-[var(--perch-danger)]'
                  }`}
                >
                  Parse confidence: {parsed.parseConfidence}
                </span>
              </div>
              {parsed.warnings.length > 0 && (
                <p className="text-xs text-[var(--perch-ink-muted)]">
                  Notes: {parsed.warnings.join(' · ')}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setStep('paste')}
              className="text-xs font-medium text-[var(--perch-accent)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Edit original text
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="parsed-title" className="text-xs font-medium text-[var(--perch-ink-muted)]">
                Job title *
              </label>
              <input
                id="parsed-title"
                type="text"
                required
                maxLength={JOB_LIMITS.TITLE_MAX}
                value={parsed.title}
                onChange={(e) => setParsed({ ...parsed, title: e.target.value })}
                className="w-full rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)] px-3.5 py-2.5 text-sm text-[var(--perch-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="parsed-company" className="text-xs font-medium text-[var(--perch-ink-muted)]">
                Company (unverified)
              </label>
              <input
                id="parsed-company"
                type="text"
                maxLength={JOB_LIMITS.COMPANY_MAX}
                value={parsed.company ?? ''}
                onChange={(e) => setParsed({ ...parsed, company: e.target.value || null })}
                placeholder="Unspecified company"
                className="w-full rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)] px-3.5 py-2.5 text-sm text-[var(--perch-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="parsed-location" className="text-xs font-medium text-[var(--perch-ink-muted)]">
                Location
              </label>
              <input
                id="parsed-location"
                type="text"
                maxLength={JOB_LIMITS.LOCATION_MAX}
                value={parsed.location ?? ''}
                onChange={(e) => setParsed({ ...parsed, location: e.target.value || null })}
                placeholder="e.g. Lahore / Remote"
                className="w-full rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)] px-3.5 py-2.5 text-sm text-[var(--perch-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="parsed-seniority" className="text-xs font-medium text-[var(--perch-ink-muted)]">
                Seniority
              </label>
              <select
                id="parsed-seniority"
                value={parsed.seniority}
                onChange={(e) =>
                  setParsed({ ...parsed, seniority: e.target.value as JobSeniority })
                }
                className="w-full rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)] px-3.5 py-2.5 text-sm text-[var(--perch-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
              >
                {SENIORITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="parsed-type" className="text-xs font-medium text-[var(--perch-ink-muted)]">
                Employment type
              </label>
              <input
                id="parsed-type"
                type="text"
                maxLength={JOB_LIMITS.EMPLOYMENT_TYPE_MAX}
                value={parsed.employmentType ?? ''}
                onChange={(e) =>
                  setParsed({ ...parsed, employmentType: e.target.value || null })
                }
                placeholder="Full-time, Internship, Contract..."
                className="w-full rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)] px-3.5 py-2.5 text-sm text-[var(--perch-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="parsed-salary" className="text-xs font-medium text-[var(--perch-ink-muted)]">
                Salary text (as posted)
              </label>
              <input
                id="parsed-salary"
                type="text"
                maxLength={JOB_LIMITS.SALARY_TEXT_MAX}
                value={parsed.salaryText ?? ''}
                onChange={(e) => setParsed({ ...parsed, salaryText: e.target.value || null })}
                placeholder="e.g. PKR 120,000 - 160,000"
                className="w-full rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)] px-3.5 py-2.5 text-sm text-[var(--perch-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="parsed-apply-method" className="text-xs font-medium text-[var(--perch-ink-muted)]">
                Apply method
              </label>
              <select
                id="parsed-apply-method"
                value={parsed.applyMethod}
                onChange={(e) =>
                  setParsed({ ...parsed, applyMethod: e.target.value as ApplyMethod })
                }
                className="w-full rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)] px-3.5 py-2.5 text-sm text-[var(--perch-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
              >
                {APPLY_METHOD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="parsed-apply-email" className="text-xs font-medium text-[var(--perch-ink-muted)]">
                Apply email
              </label>
              <input
                id="parsed-apply-email"
                type="email"
                maxLength={JOB_LIMITS.APPLY_EMAIL_MAX}
                value={parsed.applyEmail ?? ''}
                onChange={(e) => setParsed({ ...parsed, applyEmail: e.target.value || null })}
                placeholder="careers@company.example"
                className="w-full rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)] px-3.5 py-2.5 text-sm text-[var(--perch-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="parsed-apply-url" className="text-xs font-medium text-[var(--perch-ink-muted)]">
              Apply URL (http:// or https://)
            </label>
            <input
              id="parsed-apply-url"
              type="url"
              maxLength={JOB_LIMITS.APPLY_URL_MAX}
              value={parsed.applyUrl ?? ''}
              onChange={(e) => setParsed({ ...parsed, applyUrl: e.target.value || null })}
              placeholder="https://..."
              className="w-full rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)] px-3.5 py-2.5 text-sm text-[var(--perch-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="parsed-summary" className="text-xs font-medium text-[var(--perch-ink-muted)]">
              Role summary
            </label>
            <textarea
              id="parsed-summary"
              rows={3}
              maxLength={JOB_LIMITS.SUMMARY_MAX}
              value={parsed.summary ?? ''}
              onChange={(e) => setParsed({ ...parsed, summary: e.target.value || null })}
              className="w-full rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)] px-3.5 py-2.5 text-sm text-[var(--perch-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
            />
          </div>

          {/* Required Skills Editor */}
          <div className="space-y-2.5">
            <label className="text-xs font-medium text-[var(--perch-ink-muted)] block">
              Required skills ({parsed.requiredSkills.length}/{JOB_LIMITS.SKILLS_MAX})
            </label>
            <div className="flex flex-wrap gap-2">
              {parsed.requiredSkills.map((skill, idx) => (
                <span
                  key={`${skill}-${idx}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[12px] bg-[var(--perch-surface-subtle)] border border-[var(--perch-border)] text-xs font-medium text-[var(--perch-ink)]"
                >
                  <span>{skill}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${skill}`}
                    onClick={() => removeSkill('requiredSkills', idx)}
                    className="text-[var(--perch-ink-muted)] hover:text-[var(--perch-danger)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newReqSkill}
                onChange={(e) => setNewReqSkill(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSkill('requiredSkills', newReqSkill);
                    setNewReqSkill('');
                  }
                }}
                maxLength={JOB_LIMITS.SKILL_MAX}
                placeholder="Add required skill..."
                className="flex-1 rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)] px-3.5 py-2 text-sm text-[var(--perch-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
              />
              <button
                type="button"
                onClick={() => {
                  addSkill('requiredSkills', newReqSkill);
                  setNewReqSkill('');
                }}
                className="perch-btn inline-flex items-center gap-1 px-4 py-2 text-xs font-medium border border-[var(--perch-border)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>
          </div>

          {/* Nice to Have Skills Editor */}
          <div className="space-y-2.5">
            <label className="text-xs font-medium text-[var(--perch-ink-muted)] block">
              Nice-to-have skills ({parsed.niceToHaveSkills.length}/{JOB_LIMITS.SKILLS_MAX})
            </label>
            <div className="flex flex-wrap gap-2">
              {parsed.niceToHaveSkills.map((skill, idx) => (
                <span
                  key={`${skill}-${idx}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[12px] bg-[var(--perch-bg)] border border-[var(--perch-border)] text-xs font-medium text-[var(--perch-ink-muted)]"
                >
                  <span>{skill}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${skill}`}
                    onClick={() => removeSkill('niceToHaveSkills', idx)}
                    className="text-[var(--perch-ink-muted)] hover:text-[var(--perch-danger)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newNiceSkill}
                onChange={(e) => setNewNiceSkill(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSkill('niceToHaveSkills', newNiceSkill);
                    setNewNiceSkill('');
                  }
                }}
                maxLength={JOB_LIMITS.SKILL_MAX}
                placeholder="Add nice-to-have skill..."
                className="flex-1 rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)] px-3.5 py-2 text-sm text-[var(--perch-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
              />
              <button
                type="button"
                onClick={() => {
                  addSkill('niceToHaveSkills', newNiceSkill);
                  setNewNiceSkill('');
                }}
                className="perch-btn inline-flex items-center gap-1 px-4 py-2 text-xs font-medium border border-[var(--perch-border)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-[var(--perch-border)]">
            <button
              type="button"
              onClick={onCancel}
              className="perch-btn px-5 py-2.5 text-sm font-medium border border-[var(--perch-border)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="perch-btn inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold perch-primary  disabled:opacity-50 cursor-pointer"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Saving &amp; checking...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Save &amp; check match + scam risk</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
