import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { authedFetch } from '../../lib/api';
import { JOB_LIMITS, SCAM_DISCLAIMER, type ScamCheckReport } from '../../shared/jobs';
import type { RiskLevel } from '../../shared/scamRules';
import type { AppPageId } from '../../types/navigation';

interface ScamCheckPageProps {
  onNavigate?: (page: AppPageId) => void;
}

const RISK_META: Record<
  RiskLevel,
  { heading: string; colorClass: string; borderClass: string }
> = {
  high: {
    heading: 'High risk detected',
    colorClass: 'text-[var(--perch-danger)]',
    borderClass: 'border-[var(--perch-danger)]/40 bg-[var(--perch-danger)]/10',
  },
  medium: {
    heading: 'Medium caution advised',
    colorClass: 'text-[var(--perch-warn)]',
    borderClass: 'border-[var(--perch-warn)]/40 bg-[var(--perch-warn)]/10',
  },
  low: {
    heading: 'Low rule & AI risk',
    colorClass: 'text-[var(--perch-accent)]',
    borderClass: 'border-[var(--perch-accent)]/30 bg-[var(--perch-accent)]/10',
  },
};

export function ScamCheckPage(_props: ScamCheckPageProps) {
  const [text, setText] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ScamCheckReport | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = text.trim();
    if (!trimmed) {
      setError('Paste a job post, WhatsApp message, or recruiter email to check.');
      return;
    }
    if (trimmed.length > JOB_LIMITS.RAW_TEXT_MAX) {
      setError(`Text must be ${JOB_LIMITS.RAW_TEXT_MAX.toLocaleString()} characters or fewer.`);
      return;
    }

    setChecking(true);
    try {
      const response = await authedFetch('/api/scam/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: trimmed }),
      });

      const data = (await response.json().catch(() => null)) as
        | (ScamCheckReport & { error?: string })
        | null;
      if (!response.ok || !data?.riskLevel) {
        setError(data?.error ?? 'Could not run scam check right now. Please try again.');
        return;
      }

      setReport(data);
    } catch (err) {
      if (err instanceof Error && err.message === 'Authentication required.') {
        setError('Please sign in again to run a scam check.');
      } else {
        setError('Unable to reach the scam check service right now. Please try again.');
      }
    } finally {
      setChecking(false);
    }
  };

  const riskMeta = report ? RISK_META[report.riskLevel] : null;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="space-y-1.5">
        <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-[var(--perch-ink)]">
          Scam Check
        </h1>
        <p className="text-sm text-[var(--perch-ink-muted)]">
          Paste any job post or recruiter message to check for warning signs. Nothing pasted here is saved.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="perch-card p-6 sm:p-7 space-y-5">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="standalone-scam-text"
              className="text-sm font-medium text-[var(--perch-ink)]"
            >
              Job post or recruiter message
            </label>
            <span className="text-xs text-[var(--perch-ink-muted)] tabular-nums">
              {text.length.toLocaleString()} / {JOB_LIMITS.RAW_TEXT_MAX.toLocaleString()}
            </span>
          </div>

          <textarea
            id="standalone-scam-text"
            rows={7}
            maxLength={JOB_LIMITS.RAW_TEXT_MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste message text, contact email, or payment request..."
            className="w-full rounded-[16px] border border-[var(--perch-border)] bg-[var(--perch-bg)] px-4 py-3 text-sm text-[var(--perch-ink)] placeholder:text-[var(--perch-ink-muted)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-[12px] p-3.5 border border-[var(--perch-danger)]/40 bg-[var(--perch-danger)]/10 text-sm text-[var(--perch-danger)] flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <p>{error}</p>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[var(--perch-ink-muted)]">{SCAM_DISCLAIMER}</p>
          <div className="flex items-center gap-2.5">
            {text && (
              <button
                type="button"
                onClick={() => {
                  setText('');
                  setReport(null);
                  setError(null);
                }}
                className="perch-btn px-4 py-2.5 text-sm font-medium border border-[var(--perch-border)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)] cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              type="submit"
              disabled={checking || !text.trim()}
              className="perch-btn inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold perch-primary  disabled:opacity-50 cursor-pointer"
            >
              {checking ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Checking...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Check for scam signals</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>

      {report && riskMeta && (
        <div className="space-y-5">
          {/* Overall Combined Risk Banner */}
          <section className={`perch-card p-6 border ${riskMeta.borderClass} space-y-2`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                {report.riskLevel === 'high' ? (
                  <ShieldAlert className={`w-5 h-5 ${riskMeta.colorClass}`} aria-hidden="true" />
                ) : (
                  <ShieldCheck className={`w-5 h-5 ${riskMeta.colorClass}`} aria-hidden="true" />
                )}
                <h2 className={`font-heading text-lg font-bold ${riskMeta.colorClass}`}>
                  {riskMeta.heading}
                </h2>
              </div>
              <span className="text-xs text-[var(--perch-ink-muted)]">
                Rules level: {report.rulesRiskLevel}
                {report.modelRiskLevel ? ` · AI level: ${report.modelRiskLevel}` : ''}
              </span>
            </div>
            <p className="text-xs text-[var(--perch-ink-muted)]">
              Final risk is always the higher of our deterministic rules check and AI review.{' '}
              {SCAM_DISCLAIMER}
            </p>
          </section>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Deterministic Rules Panel */}
            <section className="perch-card p-6 space-y-4">
              <div className="space-y-0.5">
                <h3 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
                  Rule-based checks
                </h3>
                <p className="text-xs text-[var(--perch-ink-muted)]">
                  Deterministic pattern and payment-scam checks
                </p>
              </div>

              {report.ruleFlags.length > 0 ? (
                <ul className="space-y-3">
                  {report.ruleFlags.map((flag) => (
                    <li
                      key={flag.id}
                      className="p-3.5 rounded-[12px] bg-[var(--perch-bg)] border border-[var(--perch-border)] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[var(--perch-ink)]">
                          {flag.label}
                        </span>
                        <span
                          className={`text-xs font-semibold uppercase ${
                            flag.severity === 'high'
                              ? 'text-[var(--perch-danger)]'
                              : flag.severity === 'medium'
                                ? 'text-[var(--perch-warn)]'
                                : 'text-[var(--perch-ink-muted)]'
                          }`}
                        >
                          {flag.severity}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--perch-ink-muted)] leading-relaxed">
                        {flag.why}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="flex items-start gap-2 text-sm text-[var(--perch-ink-muted)]">
                  <CheckCircle2 className="w-4 h-4 text-[var(--perch-accent)] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>No deterministic scam-rule triggers found in the text.</span>
                </div>
              )}
            </section>

            {/* AI Review Panel */}
            <section className="perch-card p-6 space-y-4">
              <div className="space-y-0.5">
                <h3 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
                  AI-assisted safety review
                </h3>
                <p className="text-xs text-[var(--perch-ink-muted)]">
                  {report.aiUnavailable
                    ? 'AI review is currently unavailable; showing deterministic safety guidance.'
                    : 'Model-extracted risk notes and verification advice'}
                </p>
              </div>

              {report.redFlags.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-[var(--perch-danger)]">Red flags noted by AI</h4>
                  <ul className="space-y-2 text-xs">
                    {report.redFlags.map((item, idx) => (
                      <li
                        key={idx}
                        className="p-3 rounded-[12px] bg-[var(--perch-bg)] border border-[var(--perch-border)] space-y-0.5"
                      >
                        <p className="font-semibold text-[var(--perch-ink)]">{item.flag}</p>
                        <p className="text-[var(--perch-ink-muted)]">{item.why}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {report.safeSigns.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="text-xs font-semibold text-[var(--perch-accent)]">Positive or neutral signals</h4>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-[var(--perch-ink-muted)]">
                    {report.safeSigns.map((sign, idx) => (
                      <li key={idx}>{sign}</li>
                    ))}
                  </ul>
                </div>
              )}

              {report.advice.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-[var(--perch-border)]">
                  <h4 className="text-xs font-semibold text-[var(--perch-ink)]">Verification advice</h4>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-[var(--perch-ink-muted)]">
                    {report.advice.map((tip, idx) => (
                      <li key={idx}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
