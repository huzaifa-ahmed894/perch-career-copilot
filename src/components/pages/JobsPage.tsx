import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  ChevronRight,
  Database,
  Loader2,
  Plus,
  Search,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  listUserCvs,
  listUserJobs,
  listUserMatches,
  loadSampleJobsBatch,
  type StoredCvDoc,
  type StoredJobDoc,
  type StoredMatchDoc,
} from '../../lib/collections';
import { MATCH_DISCLAIMER, type JobStatus } from '../../shared/jobs';
import type { RiskLevel } from '../../shared/scamRules';
import type { AppPageId } from '../../types/navigation';
import { JobDetailView } from '../JobDetailView';
import { PasteJobFlow } from '../PasteJobFlow';

interface JobsPageProps {
  onNavigate?: (page: AppPageId) => void;
}

type StatusFilter = 'all' | JobStatus;
type SortOption = 'match' | 'newest';

function MatchScoreBadge({ score }: { score?: number }) {
  if (score === undefined) {
    return (
      <span className="text-xs font-medium text-[var(--perch-ink-muted)] tabular-nums">
        Not scored
      </span>
    );
  }
  const colorClass =
    score >= 70
      ? 'text-[var(--perch-accent)]'
      : score >= 45
        ? 'text-[var(--perch-warn)]'
        : 'text-[var(--perch-ink-muted)]';

  return (
    <span className={`font-heading text-sm font-bold tabular-nums ${colorClass}`}>
      {score}% Match
    </span>
  );
}

function ScamBadge({ level }: { level?: RiskLevel }) {
  if (!level) return null;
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
  return <span className={`text-xs font-semibold ${styles[level]}`}>{labels[level]}</span>;
}

export function JobsPage(_props: JobsPageProps) {
  const { user, profile } = useAuth();
  const [jobs, setJobs] = useState<StoredJobDoc[]>([]);
  const [matchesByJobId, setMatchesByJobId] = useState<Record<string, StoredMatchDoc>>({});
  const [cvs, setCvs] = useState<StoredCvDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [mode, setMode] = useState<'list' | 'paste' | 'detail'>('list');
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [loadingSamples, setLoadingSamples] = useState(false);

  // Filters & sorting
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [match70Only, setMatch70Only] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('match');

  const activeOrLatestCv = useMemo(
    () => cvs.find((c) => c.status === 'active') ?? cvs[0],
    [cvs],
  );
  const profileSkills = activeOrLatestCv?.parsed.skills ?? [];
  const experienceLevel = profile?.experienceLevel ?? 'fresh_graduate';
  const targetRoles = profile?.targetRoles ?? [];
  const profileUpdatedAtMs = profile?.updatedAtMs ?? 0;
  const activeCvUpdatedAtMs = activeOrLatestCv?.updatedAtMs ?? 0;

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [loadedJobs, loadedMatches, loadedCvs] = await Promise.all([
        listUserJobs(user.uid),
        listUserMatches(user.uid),
        listUserCvs(user.uid),
      ]);
      setJobs(loadedJobs);
      const map: Record<string, StoredMatchDoc> = {};
      for (const m of loadedMatches) {
        map[m.jobId] = m;
      }
      setMatchesByJobId(map);
      setCvs(loadedCvs);
    } catch {
      setError('Unable to load your saved jobs right now.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleLoadSamples = async () => {
    if (!user) return;
    setError(null);
    setNotice(null);
    setLoadingSamples(true);
    try {
      const res = await loadSampleJobsBatch(
        user.uid,
        profileSkills,
        experienceLevel,
        targetRoles,
      );
      await loadData();
      if (res.createdCount === 0) {
        setNotice('All 30 sample jobs are already loaded in your workspace.');
      } else {
        setNotice(`Loaded ${res.createdCount} fictional sample jobs with local match scores.`);
      }
    } catch {
      setError('Could not load sample jobs right now. Please try again.');
    } finally {
      setLoadingSamples(false);
    }
  };

  const filteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = jobs.filter((job) => {
      if (statusFilter !== 'all' && job.status !== statusFilter) {
        return false;
      }
      const matchScore = matchesByJobId[job.id]?.score ?? 0;
      if (match70Only && matchScore < 70) {
        return false;
      }
      if (!q) return true;
      return (
        job.title.toLowerCase().includes(q) ||
        job.company.toLowerCase().includes(q) ||
        job.location.toLowerCase().includes(q) ||
        job.parsed.requiredSkills.some((s) => s.toLowerCase().includes(q))
      );
    });

    return list.sort((a, b) => {
      if (sortBy === 'match') {
        const scoreDiff = (matchesByJobId[b.id]?.score ?? -1) - (matchesByJobId[a.id]?.score ?? -1);
        if (scoreDiff !== 0) return scoreDiff;
      }
      return b.createdAtMs - a.createdAtMs;
    });
  }, [jobs, matchesByJobId, searchQuery, statusFilter, match70Only, sortBy]);

  if (!user) return null;

  if (mode === 'paste') {
    return (
      <PasteJobFlow
        uid={user.uid}
        profileSkills={profileSkills}
        experienceLevel={experienceLevel}
        targetRoles={targetRoles}
        onCancel={() => setMode('list')}
        onSaved={({ job, match }) => {
          setJobs((prev) => [job, ...prev]);
          setMatchesByJobId((prev) => ({ ...prev, [job.id]: match }));
          setSelectedJobId(job.id);
          setMode('detail');
          setNotice('Job saved with match breakdown and scam check.');
        }}
      />
    );
  }

  const selectedJob = selectedJobId ? jobs.find((j) => j.id === selectedJobId) : undefined;
  if (mode === 'detail' && selectedJob) {
    return (
      <JobDetailView
        uid={user.uid}
        job={selectedJob}
        match={matchesByJobId[selectedJob.id]}
        profileSkills={profileSkills}
        experienceLevel={experienceLevel}
        targetRoles={targetRoles}
        profileUpdatedAtMs={profileUpdatedAtMs}
        activeCvUpdatedAtMs={activeCvUpdatedAtMs}
        onBack={() => {
          setMode('list');
          setSelectedJobId(null);
        }}
        onJobUpdated={(updatedJob) => {
          setJobs((prev) => prev.map((j) => (j.id === updatedJob.id ? updatedJob : j)));
        }}
        onMatchUpdated={(updatedMatch) => {
          setMatchesByJobId((prev) => ({ ...prev, [updatedMatch.jobId]: updatedMatch }));
        }}
        onJobDeleted={(deletedId) => {
          setJobs((prev) => prev.filter((j) => j.id !== deletedId));
          setMatchesByJobId((prev) => {
            const next = { ...prev };
            delete next[deletedId];
            return next;
          });
          setMode('list');
          setSelectedJobId(null);
          setNotice('Job removed from your workspace.');
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-[var(--perch-ink)]">
            Jobs
          </h1>
          <p className="text-sm text-[var(--perch-ink-muted)] tabular-nums">
            {loading ? 'Loading saved jobs...' : `${jobs.length} tracked roles`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={loadingSamples}
            onClick={() => void handleLoadSamples()}
            className="perch-btn inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-[var(--perch-border)] bg-[var(--perch-surface)] hover:bg-[var(--perch-surface-subtle)] text-[var(--perch-ink)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {loadingSamples ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Database className="w-4 h-4 text-[var(--perch-warn)]" aria-hidden="true" />
            )}
            <span>Load 30 sample jobs</span>
          </button>

          <button
            type="button"
            onClick={() => setMode('paste')}
            className="perch-btn inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold perch-primary  cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Paste a job post</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="perch-card p-3.5 text-sm text-[var(--perch-accent)] border-[var(--perch-accent)]/30 bg-[var(--perch-accent)]/10">
          {notice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="perch-card p-4 border-[var(--perch-danger)]/40 bg-[var(--perch-danger)]/10 text-sm text-[var(--perch-danger)] flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadData()}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div key={n} className="perch-card p-5 h-24 animate-pulse" />
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <div className="perch-card p-8 sm:p-10 text-center space-y-5 max-w-2xl mx-auto">
          <div className="w-12 h-12 rounded-[16px] bg-[var(--perch-accent)]/12 text-[var(--perch-accent)] flex items-center justify-center mx-auto">
            <Briefcase className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h2 className="font-heading text-xl font-bold text-[var(--perch-ink)]">
              No saved jobs yet
            </h2>
            <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed max-w-lg mx-auto">
              Paste any job posting to check skill overlap and scam warning signs, or load 30
              sample jobs to evaluate your CV match right away.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setMode('paste')}
              className="perch-btn inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold perch-primary  cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Paste a job post</span>
            </button>
            <button
              type="button"
              disabled={loadingSamples}
              onClick={() => void handleLoadSamples()}
              className="perch-btn inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium border border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)] text-[var(--perch-ink)] disabled:opacity-50 cursor-pointer"
            >
              {loadingSamples ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Database className="w-4 h-4 text-[var(--perch-warn)]" aria-hidden="true" />
              )}
              <span>Load 30 sample jobs</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Filter / Search / Sort Controls */}
          <div className="perch-card p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <div className="md:col-span-5 relative">
                <Search
                  className="w-4 h-4 text-[var(--perch-ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search title, company, city, or skill..."
                  aria-label="Search saved jobs"
                  className="w-full rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)] pl-10 pr-3.5 py-2 text-sm text-[var(--perch-ink)] placeholder:text-[var(--perch-ink-muted)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
                />
              </div>

              <div className="md:col-span-7 flex flex-wrap items-center justify-between md:justify-end gap-2">
                {/* Status Filter */}
                <div className="inline-flex items-center gap-1 p-1 rounded-[12px] bg-[var(--perch-bg)] border border-[var(--perch-border)]">
                  {(['all', 'saved', 'preparing', 'closed'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-[8px] cursor-pointer whitespace-nowrap ${
                        statusFilter === st
                          ? 'perch-primary '
                          : 'text-[var(--perch-ink-muted)] hover:text-[var(--perch-ink)]'
                      }`}
                    >
                      {st === 'all'
                        ? 'All'
                        : st === 'saved'
                          ? 'Saved'
                          : st === 'preparing'
                            ? 'Preparing'
                            : 'Closed'}
                    </button>
                  ))}
                </div>

                {/* Match 70+ Toggle */}
                <button
                  type="button"
                  onClick={() => setMatch70Only((prev) => !prev)}
                  aria-pressed={match70Only}
                  className={`perch-btn px-3.5 py-2 text-xs font-medium border cursor-pointer whitespace-nowrap ${
                    match70Only
                      ? 'bg-[var(--perch-accent)]/15 border-[var(--perch-accent)] text-[var(--perch-accent)]'
                      : 'border-[var(--perch-border)] text-[var(--perch-ink-muted)] hover:text-[var(--perch-ink)]'
                  }`}
                >
                  Match 70+
                </button>

                {/* Sort Select */}
                <select
                  aria-label="Sort jobs"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)] px-3 py-2 text-xs font-medium text-[var(--perch-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
                >
                  <option value="match">Sort: Best match</option>
                  <option value="newest">Sort: Newest</option>
                </select>
              </div>
            </div>

            <p className="text-xs text-[var(--perch-ink-muted)]">{MATCH_DISCLAIMER}</p>
          </div>

          {/* Filtered Job List */}
          {filteredJobs.length === 0 ? (
            <div className="perch-card p-8 text-center space-y-2">
              <p className="text-sm font-medium text-[var(--perch-ink)]">
                No jobs match your current filters.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                  setMatch70Only(false);
                }}
                className="text-xs font-medium text-[var(--perch-accent)] hover:underline cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredJobs.map((job) => {
                const match = matchesByJobId[job.id];
                return (
                  <button
                    key={job.id}
                    type="button"
                    onClick={() => {
                      setSelectedJobId(job.id);
                      setMode('detail');
                    }}
                    className="perch-card w-full text-left p-5 sm:p-6 hover:border-[var(--perch-accent)]/50 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <h2 className="font-heading text-base font-semibold text-[var(--perch-ink)] truncate">
                        {job.title}
                      </h2>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--perch-ink-muted)]">
                        <span>{job.company}</span>
                        {job.location && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{job.location}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{job.status}</span>
                        {job.source === 'sample' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[var(--perch-warn)]">Sample</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                      <div className="flex flex-col items-start sm:items-end gap-0.5">
                        <MatchScoreBadge score={match?.score} />
                        <ScamBadge level={job.scamRiskLevel} />
                      </div>
                      <ChevronRight
                        className="w-4 h-4 text-[var(--perch-ink-muted)] shrink-0"
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
