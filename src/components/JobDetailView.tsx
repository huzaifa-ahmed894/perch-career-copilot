import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ExternalLink,
  Loader2,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { authedFetch } from '../lib/api';
import {
  deleteJobAndMatch,
  updateJobScamResult,
  updateJobStatus,
  upsertJobMatch,
  type StoredJobDoc,
  type StoredMatchDoc,
} from '../lib/collections';
import {
  isSafeHttpUrl,
  isValidEmailFormat,
  MATCH_DISCLAIMER,
  SCAM_DISCLAIMER,
  type JobStatus,
  type MatchExplanationData,
  type ScamCheckReport,
} from '../shared/jobs';
import { runScamRules, type RiskLevel } from '../shared/scamRules';
import type { ExperienceLevel } from '../../shared/cv';

interface JobDetailViewProps {
  uid: string;
  job: StoredJobDoc;
  match?: StoredMatchDoc;
  profileSkills: string[];
  experienceLevel: ExperienceLevel;
  targetRoles: string[];
  profileUpdatedAtMs: number;
  activeCvUpdatedAtMs: number;
  onBack: () => void;
  onJobUpdated: (job: StoredJobDoc) => void;
  onMatchUpdated: (match: StoredMatchDoc) => void;
  onJobDeleted: (jobId: string) => void;
}

function RiskLabel({ level }: { level?: RiskLevel }) {
  if (!level) {
    return <span className="text-xs font-medium text-[var(--perch-ink-muted)]">Not checked yet</span>;
  }
  const styles: Record<RiskLevel, string> = {
    high: 'text-[var(--perch-danger)]',
    medium: 'text-[var(--perch-warn)]',
    low: 'text-[var(--perch-accent)]',
  };
  const labels: Record<RiskLevel, string> = {
    high: 'High scam risk',
    medium: 'Medium scam risk',
    low: 'Low scam risk',
  };
  return <span className={`text-sm font-semibold ${styles[level]}`}>{labels[level]}</span>;
}

export function JobDetailView({
  uid,
  job,
  match,
  profileSkills,
  experienceLevel,
  targetRoles,
  profileUpdatedAtMs,
  activeCvUpdatedAtMs,
  onBack,
  onJobUpdated,
  onMatchUpdated,
  onJobDeleted,
}: JobDetailViewProps) {
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [rerunningMatch, setRerunningMatch] = useState(false);
  const [rerunningScam, setRerunningScam] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const latestProfileChangeMs = Math.max(profileUpdatedAtMs, activeCvUpdatedAtMs);
  const profileChangedSinceMatch =
    Boolean(match) && latestProfileChangeMs > (match?.computedAtMs ?? 0) + 1500;

  const isClosed = job.status === 'closed';

  const handleStatusChange = async (nextStatus: JobStatus) => {
    if (isClosed || nextStatus === job.status) return;
    setActionError(null);
    setUpdatingStatus(true);
    try {
      await updateJobStatus(uid, job.id, nextStatus);
      onJobUpdated({ ...job, status: nextStatus, updatedAtMs: Date.now() });
    } catch {
      setActionError('Unable to update the job status right now.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleRerunMatch = async () => {
    setActionError(null);
    setRerunningMatch(true);
    try {
      const response = await authedFetch('/api/match/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profile: {
            skills: profileSkills,
            experienceLevel,
            targetRoles,
          },
          job: {
            title: job.parsed.title,
            company: job.parsed.company,
            requiredSkills: job.parsed.requiredSkills,
            niceToHaveSkills: job.parsed.niceToHaveSkills,
            seniority: job.parsed.seniority,
          },
        }),
      });
      if (!response.ok) {
        const err = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(err?.error ?? 'Could not recompute match.');
      }
      const data = (await response.json()) as MatchExplanationData;
      const saved = await upsertJobMatch(uid, job.id, {
        score: data.score,
        components: data.components,
        matchedSkills: data.matchedSkills,
        missingSkills: data.missingSkills,
        niceToHaveMatched: data.niceToHaveMatched,
        levelFit: data.levelFit,
        reasons: data.reasons,
        suggestions: data.suggestions,
        summary: job.parsed.summary ?? undefined,
      });
      onMatchUpdated(saved);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to re-run match right now.');
    } finally {
      setRerunningMatch(false);
    }
  };

  const handleRerunScam = async () => {
    if (isClosed) {
      setActionError('Closed jobs are read-only. You can still inspect rules below or use Scam Check.');
      return;
    }
    setActionError(null);
    setRerunningScam(true);
    try {
      const response = await authedFetch('/api/scam/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: job.rawText }),
      });
      if (!response.ok) {
        const err = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(err?.error ?? 'Could not run scam check.');
      }
      const report = (await response.json()) as ScamCheckReport;
      const saved = await updateJobScamResult(uid, job.id, report);
      onJobUpdated({
        ...job,
        scamRiskLevel: saved.riskLevel,
        scamCheckedAtMs: Date.now(),
        scamReport: saved,
        updatedAtMs: Date.now(),
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to run scam check right now.');
    } finally {
      setRerunningScam(false);
    }
  };

  const handleDelete = async () => {
    setActionError(null);
    setDeleting(true);
    try {
      await deleteJobAndMatch(uid, job.id);
      onJobDeleted(job.id);
    } catch {
      setActionError('Unable to delete this job right now.');
      setDeleting(false);
    }
  };

  const liveRulesFallback = runScamRules(job.rawText);
  const scamReport = job.scamReport;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-[var(--perch-ink-muted)] hover:text-[var(--perch-ink)] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to Jobs</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {(['saved', 'preparing', 'closed'] as const).map((statusOption) => {
            const active = job.status === statusOption;
            const label =
              statusOption === 'saved'
                ? 'Save'
                : statusOption === 'preparing'
                  ? 'Preparing'
                  : 'Close';
            return (
              <button
                key={statusOption}
                type="button"
                disabled={updatingStatus || isClosed}
                onClick={() => void handleStatusChange(statusOption)}
                className={`perch-btn px-3.5 py-2 text-xs font-medium border cursor-pointer disabled:opacity-60 ${
                  active
                    ? 'perch-primary  border-[var(--perch-accent)]'
                    : 'border-[var(--perch-border)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)]'
                }`}
              >
                {label}
              </button>
            );
          })}

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="perch-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[var(--perch-danger)]/30 text-[var(--perch-danger)] hover:bg-[var(--perch-danger)]/10 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Delete job</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="perch-btn px-3.5 py-2 text-xs font-semibold bg-[var(--perch-danger)] text-white hover:opacity-90 cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Confirm delete'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="perch-btn px-3 py-2 text-xs font-medium border border-[var(--perch-border)] text-[var(--perch-ink)] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="perch-card p-4 border-[var(--perch-danger)]/40 bg-[var(--perch-danger)]/10 text-sm text-[var(--perch-danger)]"
        >
          <p>{actionError}</p>
        </div>
      )}

      {/* Header Summary Card */}
      <section className="perch-card p-6 sm:p-7 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--perch-ink-muted)]">
              <span>{job.company}</span>
              <span aria-hidden="true">·</span>
              <span>Company not verified by Perch</span>
              {job.source === 'sample' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[var(--perch-warn)]">Sample</span>
                </>
              )}
              {job.location && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{job.location}</span>
                </>
              )}
            </div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-[var(--perch-ink)]">
              {job.title}
            </h1>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--perch-ink-muted)]">
              {job.parsed.employmentType && <span>{job.parsed.employmentType}</span>}
              <span>Seniority: {job.parsed.seniority.replace('_', ' ')}</span>
              {job.parsed.salaryText && <span>Posted salary: {job.parsed.salaryText}</span>}
              {isClosed && <span className="text-[var(--perch-danger)] font-medium">Closed (read-only)</span>}
            </div>
          </div>

          {match && (
            <div className="text-left sm:text-right shrink-0">
              <p className="font-heading text-3xl font-bold text-[var(--perch-accent)] tabular-nums">
                {match.score}%
              </p>
              <p className="text-xs text-[var(--perch-ink-muted)]">Skill overlap match</p>
            </div>
          )}
        </div>

        {job.parsed.summary && (
          <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed">
            {job.parsed.summary}
          </p>
        )}

        {job.sourceUrl && isSafeHttpUrl(job.sourceUrl) && (
          <a
            href={job.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--perch-accent)] hover:underline"
          >
            <span>Open saved reference link</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        )}
      </section>

      {/* Profile Changed Notice */}
      {profileChangedSinceMatch && (
        <div className="perch-card p-4 border-[var(--perch-warn)]/40 bg-[var(--perch-warn)]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-sm text-[var(--perch-ink)]">
            <AlertTriangle className="w-4 h-4 text-[var(--perch-warn)] shrink-0 mt-0.5" aria-hidden="true" />
            <span>Your profile changed since this match was calculated.</span>
          </div>
          <button
            type="button"
            disabled={rerunningMatch}
            onClick={() => void handleRerunMatch()}
            className="perch-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[var(--perch-warn)] text-[#0F1B2D] cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${rerunningMatch ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Re-run match</span>
          </button>
        </div>
      )}

      {/* Match Breakdown + Scam Check Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Match Breakdown */}
        <section className="lg:col-span-7 perch-card p-6 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-lg font-semibold text-[var(--perch-ink)]">
                Match breakdown
              </h2>
              <p className="text-xs text-[var(--perch-ink-muted)] mt-0.5">{MATCH_DISCLAIMER}</p>
            </div>
            <button
              type="button"
              disabled={rerunningMatch}
              onClick={() => void handleRerunMatch()}
              className="perch-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[var(--perch-border)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)] cursor-pointer"
            >
              {rerunningMatch ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Re-run match</span>
            </button>
          </div>

          {match ? (
            <div className="space-y-5">
              {/* Component Bars */}
              <div className="space-y-3">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-[var(--perch-ink)]">
                      Required skills ({Math.round(match.components.requiredWeight * 100)}% weight)
                    </span>
                    <span className="text-[var(--perch-ink-muted)] tabular-nums">
                      {Math.round(match.components.requiredCoverage * 100)}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--perch-surface-subtle)] overflow-hidden">
                    <div
                      className="h-full perch-primary"
                      style={{ width: `${Math.round(match.components.requiredCoverage * 100)}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-[var(--perch-ink)]">
                      Nice-to-have skills (
                      {match.components.niceWeight > 0
                        ? `${Math.round(match.components.niceWeight * 100)}% weight`
                        : 'redistributed'}
                      )
                    </span>
                    <span className="text-[var(--perch-ink-muted)] tabular-nums">
                      {match.components.niceWeight > 0
                        ? `${Math.round(match.components.niceCoverage * 100)}%`
                        : 'N/A'}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--perch-surface-subtle)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--perch-warn)]"
                      style={{
                        width:
                          match.components.niceWeight > 0
                            ? `${Math.round(match.components.niceCoverage * 100)}%`
                            : '0%',
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-[var(--perch-ink)]">
                      Seniority level fit ({Math.round(match.components.levelWeight * 100)}% weight)
                    </span>
                    <span className="text-[var(--perch-ink-muted)] tabular-nums">
                      {Math.round(match.levelFit * 100)}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--perch-surface-subtle)] overflow-hidden">
                    <div
                      className="h-full perch-primary"
                      style={{ width: `${Math.round(match.levelFit * 100)}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Matched / Missing Skills */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--perch-border)]">
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[var(--perch-accent)]">
                    Matched skills ({match.matchedSkills.length})
                  </h3>
                  {match.matchedSkills.length > 0 ? (
                    <p className="text-sm text-[var(--perch-ink)] leading-relaxed">
                      {match.matchedSkills.join(' · ')}
                    </p>
                  ) : (
                    <p className="text-xs text-[var(--perch-ink-muted)]">None matched yet.</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[var(--perch-warn)]">
                    Missing required skills ({match.missingSkills.length})
                  </h3>
                  {match.missingSkills.length > 0 ? (
                    <p className="text-sm text-[var(--perch-ink)] leading-relaxed">
                      {match.missingSkills.join(' · ')}
                    </p>
                  ) : (
                    <p className="text-xs text-[var(--perch-ink-muted)]">No missing required skills.</p>
                  )}
                </div>
              </div>

              {match.niceToHaveMatched.length > 0 && (
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-[var(--perch-ink-muted)]">
                    Nice-to-have matched
                  </h3>
                  <p className="text-sm text-[var(--perch-ink)]">
                    {match.niceToHaveMatched.join(' · ')}
                  </p>
                </div>
              )}

              {/* Reasons & Suggestions */}
              <div className="space-y-3 pt-2 border-t border-[var(--perch-border)]">
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[var(--perch-ink)]">Reasons</h3>
                  <ul className="list-disc pl-5 space-y-1 text-sm text-[var(--perch-ink-muted)]">
                    {match.reasons.map((reason, idx) => (
                      <li key={idx}>{reason}</li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[var(--perch-ink)]">Suggestions</h3>
                  <ul className="list-disc pl-5 space-y-1 text-sm text-[var(--perch-ink-muted)]">
                    {match.suggestions.map((sug, idx) => (
                      <li key={idx}>{sug}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-[var(--perch-ink-muted)]">
              No match record yet. Click Re-run match to compute overlap with your current CV.
            </p>
          )}
        </section>

        {/* Scam Check & Apply Details Column */}
        <div className="lg:col-span-5 space-y-6">
          {/* Scam Check Card */}
          <section className="perch-card p-6 sm:p-7 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="font-heading text-lg font-semibold text-[var(--perch-ink)] flex items-center gap-2">
                  {job.scamRiskLevel === 'high' ? (
                    <ShieldAlert className="w-5 h-5 text-[var(--perch-danger)]" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="w-5 h-5 text-[var(--perch-accent)]" aria-hidden="true" />
                  )}
                  <span>Scam check</span>
                </h2>
                <RiskLabel level={job.scamRiskLevel ?? liveRulesFallback.riskLevel} />
              </div>

              {!isClosed && (
                <button
                  type="button"
                  disabled={rerunningScam}
                  onClick={() => void handleRerunScam()}
                  className="perch-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[var(--perch-border)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)] cursor-pointer shrink-0"
                >
                  {rerunningScam ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{job.scamCheckedAtMs ? 'Re-run scam check' : 'Run scam check'}</span>
                </button>
              )}
            </div>

            <p className="text-xs text-[var(--perch-ink-muted)]">{SCAM_DISCLAIMER}</p>

            {/* Rule flags */}
            <div className="space-y-2 pt-2 border-t border-[var(--perch-border)]">
              <h3 className="text-xs font-semibold text-[var(--perch-ink)]">
                Rule-based checks
              </h3>
              {(scamReport?.ruleFlags ?? liveRulesFallback.flags).length > 0 ? (
                <ul className="space-y-2">
                  {(scamReport?.ruleFlags ?? liveRulesFallback.flags).map((flag) => (
                    <li key={flag.id} className="text-xs space-y-0.5">
                      <p className="font-semibold text-[var(--perch-ink)]">
                        {flag.label} ({flag.severity})
                      </p>
                      <p className="text-[var(--perch-ink-muted)]">{flag.why}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[var(--perch-ink-muted)]">
                  No deterministic scam-rule keywords triggered.
                </p>
              )}
            </div>

            {/* AI flags & advice */}
            {scamReport && (
              <div className="space-y-3 pt-2 border-t border-[var(--perch-border)]">
                {scamReport.redFlags.length > 0 && (
                  <div className="space-y-1.5">
                    <h3 className="text-xs font-semibold text-[var(--perch-danger)]">AI-flagged concerns</h3>
                    <ul className="space-y-1.5 text-xs">
                      {scamReport.redFlags.map((rf, idx) => (
                        <li key={idx}>
                          <span className="font-semibold text-[var(--perch-ink)]">{rf.flag}: </span>
                          <span className="text-[var(--perch-ink-muted)]">{rf.why}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {scamReport.advice.length > 0 && (
                  <div className="space-y-1.5">
                    <h3 className="text-xs font-semibold text-[var(--perch-ink)]">Safety advice</h3>
                    <ul className="list-disc pl-4 space-y-1 text-xs text-[var(--perch-ink-muted)]">
                      {scamReport.advice.map((tip, idx) => (
                        <li key={idx}>{tip}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Apply Method Card (details only; no application actions yet) */}
          <section className="perch-card p-6 sm:p-7 space-y-3">
            <h2 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
              How this post asks you to apply
            </h2>
            <p className="text-xs text-[var(--perch-ink-muted)]">
              Method: <span className="font-medium text-[var(--perch-ink)]">{job.parsed.applyMethod}</span>
            </p>

            {job.parsed.applyEmail && isValidEmailFormat(job.parsed.applyEmail) && (
              <div className="flex items-center gap-2 text-sm text-[var(--perch-ink)]">
                <Mail className="w-4 h-4 text-[var(--perch-accent)] shrink-0" aria-hidden="true" />
                <a
                  href={`mailto:${job.parsed.applyEmail}`}
                  className="text-[var(--perch-accent)] hover:underline break-all"
                >
                  {job.parsed.applyEmail}
                </a>
              </div>
            )}

            {job.parsed.applyUrl && isSafeHttpUrl(job.parsed.applyUrl) && (
              <div className="flex items-center gap-2 text-sm text-[var(--perch-ink)]">
                <ExternalLink className="w-4 h-4 text-[var(--perch-accent)] shrink-0" aria-hidden="true" />
                <a
                  href={job.parsed.applyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--perch-accent)] hover:underline break-all"
                >
                  {job.parsed.applyUrl}
                </a>
              </div>
            )}

            {!job.parsed.applyEmail && !job.parsed.applyUrl && (
              <p className="text-xs text-[var(--perch-ink-muted)]">
                No verified email address or link was extracted from this post.
              </p>
            )}

            <p className="text-xs text-[var(--perch-ink-muted)] pt-2 border-t border-[var(--perch-border)]">
              Apply directly using the employer details above and practice for this role under
              Interviews.
            </p>
          </section>
        </div>
      </div>

      {/* Original Posting (STRICTLY PLAIN TEXT, NEVER HTML) */}
      <section className="perch-card p-6 sm:p-7 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
            Original posting text
          </h2>
          <span className="text-xs text-[var(--perch-ink-muted)]">Rendered safely as plain text</span>
        </div>
        <pre className="whitespace-pre-wrap break-words font-body text-sm leading-relaxed text-[var(--perch-ink)] bg-[var(--perch-bg)] p-4 rounded-[12px] border border-[var(--perch-border)]">
          {job.rawText}
        </pre>
      </section>
    </div>
  );
}
