import { useCallback, useEffect, useRef, useState } from 'react';
import { Bookmark, Check, ExternalLink, Loader2, Mail, RefreshCw } from 'lucide-react';
import { authedFetch } from '../lib/api';
import {
  createJobWithAnalysis,
  type StoredJobDoc,
  type StoredMatchDoc,
} from '../lib/collections';
import type { ExperienceLevel } from '../../shared/cv';
import { SEARCHES_PER_WINDOW, canScore, type LiveJob, type LiveSearchResponse } from '../shared/jobSearch';
import { computeMatch } from '../shared/matching';
import { JOB_LIMITS, sanitizeJobSeniority, sanitizeParsedJob } from '../shared/jobs';

interface LiveJobsProps {
  uid: string;
  roles: string[];
  city: string;
  skills: string[];
  experienceLevel: ExperienceLevel;
  hasCv: boolean;
  savedUrls: string[];
  onSaved: (saved: { job: StoredJobDoc; match: StoredMatchDoc }) => void;
}

const KEEP_MS = 12 * 60 * 60 * 1000;

interface Quota {
  searchesLeft: number;
  resetAt: string | null;
}
const FULL: Quota = { searchesLeft: SEARCHES_PER_WINDOW, resetAt: null };

// Storage can be unavailable (private windows); then nothing is remembered.
function readStored<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStored(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

function readCache(key: string): LiveSearchResponse | null {
  const value = readStored<LiveSearchResponse | null>(key, null);
  return value && Date.now() - Date.parse(value.searchedAt) < KEEP_MS ? value : null;
}

function formatWait(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return `${h}h ${String(m).padStart(2, '0')}m ${String(total % 60).padStart(2, '0')}s`;
}

function mailHref(job: LiveJob): string {
  const subject = `Application for ${job.title}`;
  const body = `Dear Hiring Team,\n\nI would like to apply for the ${job.title} position at ${job.company}. My CV is attached.\n\nKind regards,\n`;
  return `mailto:${job.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function LiveJobs(props: LiveJobsProps) {
  const { uid, roles, city, skills, experienceLevel, hasCv, savedUrls, onSaved } = props;
  const signature = JSON.stringify([roles, city, skills, experienceLevel]);
  const cacheKey = `perch-live-jobs:v3:${uid}:${signature}`;
  const [result, setResult] = useState<LiveSearchResponse | null>(() => readCache(cacheKey));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [quota, setQuota] = useState<Quota>(() => readStored<Quota>(`perch-job-quota:${uid}`, FULL));
  const [now, setNow] = useState(Date.now());
  const started = useRef<string | null>(null);
  const ready = hasCv && roles.length > 0;

  const resetMs = quota.resetAt ? Date.parse(quota.resetAt) - now : 0;
  const left = resetMs > 0 ? quota.searchesLeft : SEARCHES_PER_WINDOW;
  const waiting = left === 0;

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [waiting]);

  const search = useCallback(
    async (again: boolean) => {
      setLoading(true);
      setError(null);
      try {
        const seen = readStored<string[]>(`perch-job-seen:${uid}`, []);
        const res = await authedFetch('/api/jobs/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ roles, city, skills, experienceLevel, again, seen }),
        });
        const data = (await res.json()) as LiveSearchResponse & { error?: string };
        if (typeof data.searchesLeft === 'number') {
          const next = { searchesLeft: data.searchesLeft, resetAt: data.resetAt };
          setQuota(next);
          setNow(Date.now());
          writeStored(`perch-job-quota:${uid}`, next);
        }
        if (!res.ok) throw new Error(data.error ?? 'Job search failed. Please try again.');
        setResult(data);
        if (data.configured && data.jobs.length > 0) {
          writeStored(cacheKey, data);
          const urls = data.jobs.map((j) => j.url);
          writeStored(
            `perch-job-seen:${uid}`,
            [...seen.filter((u) => !urls.includes(u)), ...urls].slice(-200),
          );
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Job search failed. Please try again.');
      } finally {
        setLoading(false);
      }
    },
    [signature, cacheKey],
  );

  // Search automatically once a CV and target role exist.
  useEffect(() => {
    if (!ready || started.current === cacheKey) return;
    started.current = cacheKey;
    const cached = readCache(cacheKey);
    if (cached) setResult(cached);
    else void search(false);
  }, [ready, cacheKey, search]);

  const save = async (job: LiveJob) => {
    setSavingId(job.id);
    setError(null);
    try {
      const scored = canScore(job);
      const parsed = sanitizeParsedJob({
        title: job.title,
        company: job.company,
        location: job.location,
        seniority: job.seniority,
        requiredSkills: scored ? job.requiredSkills : [],
        niceToHaveSkills: scored ? job.niceToHaveSkills : [],
        applyMethod: job.email ? 'email' : 'link',
        applyEmail: job.email,
        applyUrl: job.url.length <= JOB_LIMITS.APPLY_URL_MAX ? job.url : null,
        salaryText: job.salaryText,
        summary: job.description.slice(0, JOB_LIMITS.SUMMARY_MAX),
      });
      const match = computeMatch(
        { skills, experienceLevel, targetRoles: roles },
        {
          title: job.title,
          requiredSkills: parsed.requiredSkills,
          niceToHaveSkills: parsed.niceToHaveSkills,
          seniority: sanitizeJobSeniority(job.seniority),
        },
      );
      const saved = await createJobWithAnalysis(uid, {
        source: 'pasted',
        sourceUrl: job.url.length <= JOB_LIMITS.SOURCE_URL_MAX ? job.url : undefined,
        rawText: `${job.title} — ${job.company}\n${job.location}\n${job.description}\nApply: ${job.url}`,
        parsed,
        match: { ...match, suggestions: [], reasons: job.reasons },
      });
      setSavedIds((prev) => [...prev, job.id]);
      onSaved(saved);
    } catch {
      setError('Could not save this job. Please try again.');
    } finally {
      setSavingId(null);
    }
  };

  const action =
    'perch-btn inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold border border-[var(--perch-border)] text-[var(--perch-ink)] cursor-pointer whitespace-nowrap';

  return (
    <section aria-labelledby="live-jobs-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="live-jobs-title" className="font-heading text-lg font-bold text-[var(--perch-ink)]">
            Live jobs for you
          </h2>
          <p className="text-xs text-[var(--perch-ink-muted)]">
            {ready
              ? `${roles.join(', ')} · ${city || 'Pakistan'}${result?.configured ? ` · checked ${new Date(result.searchedAt).toLocaleString()}` : ''}`
              : 'Matched to your CV and target role'}
          </p>
        </div>
        {ready && (
          <button type="button" className={action} disabled={loading || waiting} onClick={() => void search(true)}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            {waiting ? `Next searches in ${formatWait(resetMs)}` : `Search again (${left} left)`}
          </button>
        )}
      </div>

      {!ready && (
        <div className="perch-card p-5 text-sm text-[var(--perch-ink-muted)]">
          Add your CV and a target role in Profile, and Perch will search current openings for you.
        </div>
      )}
      {error && (
        <div role="alert" className="perch-card p-4 text-sm text-[var(--perch-danger)]">
          {error}
        </div>
      )}
      {loading && (
        <div className="perch-card p-5 flex items-center gap-3 text-sm text-[var(--perch-ink-muted)]" aria-busy="true">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          Searching current openings and matching them to your CV…
        </div>
      )}
      {!loading && result && !result.configured && (
        <div className="perch-card p-5 text-sm text-[var(--perch-ink-muted)]">
          Live job search is not set up yet. Add JOOBLE_API_KEY or RAPIDAPI_KEY to the server
          settings and restart the app.
        </div>
      )}
      {!loading && result?.configured && result.jobs.length === 0 && (
        <div className="perch-card p-5 text-sm text-[var(--perch-ink-muted)]">
          No suitable openings found right now. Try a broader target role or another city in Profile.
        </div>
      )}
      {!loading && result?.repeated && (
        <p className="text-xs text-[var(--perch-warn)]">
          No new openings right now, so you are seeing some from earlier. Check back later.
        </p>
      )}
      {!loading && result && result.jobs.length > 0 && !result.aiRanked && (
        <p className="text-xs text-[var(--perch-warn)]">
          AI matching was unavailable, so these are sorted by keywords only. Check each one fits.
        </p>
      )}

      {!loading &&
        result?.jobs.map((job) => {
          const saved = savedIds.includes(job.id) || savedUrls.includes(job.url);
          const scored = canScore(job);
          const strengths = [
            ...(job.matchedSkills.length ? [`You have: ${job.matchedSkills.join(', ')}`] : []),
            ...job.reasons,
          ];
          const gaps = [
            ...(job.missingSkills.length ? [`Not in your CV: ${job.missingSkills.join(', ')}`] : []),
            ...(job.gaps ?? []),
          ];
          const mode = {
            remote: 'Remote',
            hybrid: 'Hybrid',
            onsite: 'On-site',
            unspecified: 'Remote or on-site not stated',
          }[job.workMode ?? 'unspecified'];
          return (
            <article key={job.id} className="perch-card p-5 sm:p-6 space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <h3 className="font-heading text-base font-semibold text-[var(--perch-ink)] break-words">
                    {job.title}
                  </h3>
                  <p className="text-xs text-[var(--perch-ink-muted)]">
                    {[
                      job.company,
                      job.location,
                      mode,
                      job.salaryText,
                      job.postedAt && `Posted ${new Date(job.postedAt).toLocaleDateString()}`,
                      `via ${job.publisher}`,
                      job.searchedRole && `For: ${job.searchedRole}`,
                      job.looser && 'Looser match',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                {scored ? (
                  <span className="font-heading text-sm font-bold text-[var(--perch-accent)] tabular-nums whitespace-nowrap">
                    {job.score}% Match
                  </span>
                ) : (
                  <span className="text-xs font-medium text-[var(--perch-ink-muted)] whitespace-nowrap">
                    Not scored
                  </span>
                )}
              </div>

              {job.description && (
                <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed line-clamp-3">
                  {job.description}
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { title: 'Your strengths', items: strengths, tone: 'var(--perch-accent)', none: 'None clearly shown for this post.' },
                  { title: 'Your weaknesses', items: gaps, tone: 'var(--perch-warn)', none: 'No gaps found in what the post says.' },
                ].map((box) => (
                  <div key={box.title} className="rounded-[14px] bg-[var(--perch-bg)] p-3 space-y-1">
                    <h4 className="text-xs font-bold" style={{ color: box.tone }}>{box.title}</h4>
                    {box.items.length ? (
                      <ul className="text-xs text-[var(--perch-ink)] list-disc pl-4 space-y-0.5">
                        {box.items.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-[var(--perch-ink-muted)]">{box.none}</p>
                    )}
                  </div>
                ))}
              </div>
              {!scored && (
                <p className="text-xs text-[var(--perch-ink-muted)]">
                  The job site gave too little detail for a fair score. Open the post, copy the full
                  text and use “Paste a job post”.
                </p>
              )}
              {job.warnings.length > 0 && (
                <p className="text-xs font-semibold text-[var(--perch-danger)]">
                  Be careful: {job.warnings.join(', ')}
                </p>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <a href={job.url} target="_blank" rel="noopener noreferrer" className={`${action} perch-primary`}>
                  View and apply
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
                {job.email && (
                  <a href={mailHref(job)} className={action}>
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    Email {job.email}
                  </a>
                )}
                <button
                  type="button"
                  className={action}
                  disabled={saved || savingId !== null}
                  onClick={() => void save(job)}
                >
                  {saved ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />}
                  {saved ? 'Saved' : 'Save and practise'}
                </button>
              </div>
            </article>
          );
        })}

      {!loading && result && result.jobs.length > 0 && (
        <p className="text-xs text-[var(--perch-ink-muted)]">
          Listings come from outside job sites and may have closed. Perch cannot verify employers.
          Never pay to apply.
        </p>
      )}
    </section>
  );
}
