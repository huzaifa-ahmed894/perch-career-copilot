import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Calendar,
  Clock,
  Headphones,
  Loader2,
  MessageSquare,
  Mic,
  Play,
  RotateCcw,
  Trash2,
  TrendingDown,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { authedFetch } from '../../lib/api';
import {
  deleteInterviewDocument,
  listUserCvs,
  listUserInterviews,
  listUserJobs,
  updateInterviewScorecard,
  type StoredCvDoc,
  type StoredInterviewDoc,
  type StoredJobDoc,
} from '../../lib/collections';
import {
  acquireMicrophoneStream,
  classifyMicrophoneError,
  type AudioInitError,
} from '../../lib/interviewAudio';
import sampleJobsData from '../../data/sampleJobs.json';
import { sanitizeJobSeniority, sanitizeParsedJob } from '../../shared/jobs';
import type {
  InterviewJobContext,
  InterviewLanguage,
  InterviewMode,
  InterviewProfileContext,
} from '../../shared/interview';
import {
  compactScorecardRequestPayload,
  type ScorecardApiResponse,
} from '../../shared/scorecard';
import type { AppPageId } from '../../types/navigation';
import { InterviewRoom } from '../InterviewRoom';
import { ScorecardView } from '../ScorecardView';

interface InterviewsPageProps {
  onNavigate?: (page: AppPageId) => void;
}

interface RawSampleJob {
  id: string;
  title: string;
  company: string;
  location: string;
  employmentType: string;
  seniority: string;
  requiredSkills: string[];
  niceToHaveSkills: string[];
  applyMethod: string;
  applyEmail: string | null;
  applyUrl: string | null;
  salaryText: string | null;
  summary: string;
  rawText: string;
}

const LANGUAGE_OPTIONS: Array<{ id: InterviewLanguage; label: string; hint: string }> = [
  { id: 'en', label: 'English', hint: 'Professional English' },
  { id: 'ur', label: 'Urdu', hint: 'Urdu script' },
  { id: 'roman_ur', label: 'Roman Urdu', hint: 'Latin script' },
  { id: 'mixed', label: 'Mixed', hint: 'English + conversational' },
];

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatDate(ms: number): string {
  try {
    return new Date(ms).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

function pickMatchedSampleJob(uid: string, targetRoles: string[]): StoredJobDoc {
  const samples = sampleJobsData as RawSampleJob[];
  const tokens = targetRoles
    .flatMap((r) => r.toLowerCase().split(/[^a-z0-9]+/))
    .filter((t) => t.length >= 2);

  let best = samples[0];
  let bestScore = -1;
  for (const s of samples) {
    const haystack = `${s.title} ${s.requiredSkills.join(' ')}`.toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (haystack.includes(token)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }

  const parsed = sanitizeParsedJob({
    title: best.title,
    company: best.company,
    location: best.location,
    employmentType: best.employmentType,
    seniority: sanitizeJobSeniority(best.seniority),
    requiredSkills: best.requiredSkills,
    niceToHaveSkills: best.niceToHaveSkills,
    applyMethod: best.applyMethod,
    applyEmail: best.applyEmail,
    applyUrl: best.applyUrl,
    salaryText: best.salaryText,
    summary: best.summary,
    parseConfidence: 'high',
    warnings: [],
  });

  const now = Date.now();
  return {
    id: `quick-sample-${best.id}`,
    ownerUid: uid,
    title: parsed.title,
    company: parsed.company ?? best.company,
    location: parsed.location ?? best.location,
    status: 'saved',
    source: 'sample',
    rawText: best.rawText,
    parsed,
    createdAtMs: now,
    updatedAtMs: now,
  };
}

function toJobContextFromStoredJob(job: StoredJobDoc | null): InterviewJobContext | null {
  if (!job) return null;
  return {
    title: job.parsed.title || job.title,
    company: job.parsed.company ?? (job.company || null),
    location: job.parsed.location ?? (job.location || null),
    seniority: job.parsed.seniority,
    requiredSkills: job.parsed.requiredSkills,
    niceToHaveSkills: job.parsed.niceToHaveSkills,
    summary: job.parsed.summary,
  };
}

export function InterviewsPage(_props: InterviewsPageProps) {
  const { user, profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<StoredJobDoc[]>([]);
  const [cvs, setCvs] = useState<StoredCvDoc[]>([]);
  const [interviews, setInterviews] = useState<StoredInterviewDoc[]>([]);

  const [selectedJobId, setSelectedJobId] = useState<string>('general');
  const [quickSampleJob, setQuickSampleJob] = useState<StoredJobDoc | null>(null);
  const [selectedLanguage, setSelectedLanguage] = useState<InterviewLanguage>(
    profile?.preferredLanguage ?? 'en',
  );
  const [selectedMode, setSelectedMode] = useState<InterviewMode>('voice');
  const [startingVoice, setStartingVoice] = useState(false);

  const [activeSessionConfig, setActiveSessionConfig] = useState<{
    job: StoredJobDoc | null;
    canReferenceSavedJob: boolean;
    language: InterviewLanguage;
    mode: InterviewMode;
    initialMicStream?: MediaStream | null;
    initialMicError?: AudioInitError | null;
  } | null>(null);

  const [selectedInterviewId, setSelectedInterviewId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [detailScorecardStatus, setDetailScorecardStatus] = useState<
    'idle' | 'generating' | 'error'
  >('idle');
  const [detailErrorMessage, setDetailErrorMessage] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [userJobs, userCvs, userInterviews] = await Promise.all([
        listUserJobs(user.uid),
        listUserCvs(user.uid),
        listUserInterviews(user.uid),
      ]);
      setJobs(userJobs);
      setCvs(userCvs);
      setInterviews(userInterviews);
    } catch {
      setError('Unable to load your interview history right now.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeCv = useMemo(
    () => cvs.find((cv) => cv.status === 'active') ?? cvs[0] ?? null,
    [cvs],
  );

  const profileContext: InterviewProfileContext = useMemo(
    () => ({
      experienceLevel: profile?.experienceLevel ?? 'fresh_graduate',
      targetRoles: profile?.targetRoles ?? [],
      skills: activeCv?.parsed.skills ?? [],
      summary: activeCv?.parsed.summary ?? null,
      education: (activeCv?.parsed.education ?? []).slice(0, 4),
      projects: (activeCv?.parsed.projects ?? []).slice(0, 4),
    }),
    [activeCv, profile],
  );

  const selectedInterview = useMemo(
    () => interviews.find((item) => item.id === selectedInterviewId) ?? null,
    [interviews, selectedInterviewId],
  );

  const scoredInterviews = useMemo(
    () => interviews.filter((item) => item.scorecard?.status === 'ok'),
    [interviews],
  );

  const scoreTrend = useMemo(() => {
    if (scoredInterviews.length < 2) return null;
    const latest = scoredInterviews[0].scorecard?.overall ?? 0;
    const previous = scoredInterviews[1].scorecard?.overall ?? 0;
    return { delta: latest - previous, latest };
  }, [scoredInterviews]);

  const startPracticeSession = useCallback(
    async (
      job: StoredJobDoc | null,
      canRefSaved: boolean,
      lang: InterviewLanguage,
      mode: InterviewMode,
    ) => {
      if (mode !== 'voice') {
        setActiveSessionConfig({
          job,
          canReferenceSavedJob: canRefSaved,
          language: lang,
          mode,
        });
        return;
      }

      setStartingVoice(true);
      try {
        const stream = await acquireMicrophoneStream();
        setActiveSessionConfig({
          job,
          canReferenceSavedJob: canRefSaved,
          language: lang,
          mode: 'voice',
          initialMicStream: stream,
          initialMicError: null,
        });
      } catch (err) {
        setActiveSessionConfig({
          job,
          canReferenceSavedJob: canRefSaved,
          language: lang,
          mode: 'voice',
          initialMicStream: null,
          initialMicError: classifyMicrophoneError(err),
        });
      } finally {
        setStartingVoice(false);
      }
    },
    [],
  );

  const handleStart = async () => {
    const chosenJob =
      selectedJobId === 'general'
        ? null
        : quickSampleJob && selectedJobId === quickSampleJob.id
          ? quickSampleJob
          : (jobs.find((j) => j.id === selectedJobId) ?? null);
    const canRefSaved = Boolean(chosenJob && jobs.some((j) => j.id === chosenJob.id));
    await startPracticeSession(chosenJob, canRefSaved, selectedLanguage, selectedMode);
  };

  const handleQuickStartSample = () => {
    if (!user) return;
    const matched = pickMatchedSampleJob(user.uid, profile?.targetRoles ?? []);
    setQuickSampleJob(matched);
    setSelectedJobId(matched.id);
  };

  const handleGenerateDetailScorecard = async (interview: StoredInterviewDoc) => {
    if (!user) return;
    setDetailScorecardStatus('generating');
    setDetailErrorMessage(null);

    try {
      const matchedJob = interview.jobId
        ? (jobs.find((j) => j.id === interview.jobId) ?? null)
        : null;
      const fallbackJobContext: InterviewJobContext | null = matchedJob
        ? toJobContextFromStoredJob(matchedJob)
        : interview.company !== 'General Practice'
          ? {
              title: interview.jobTitle,
              company: interview.company,
              location: null,
              seniority: 'fresh_graduate',
              requiredSkills: [],
              niceToHaveSkills: [],
              summary: null,
            }
          : null;

      const payload = compactScorecardRequestPayload({
        interviewId: interview.id,
        language: interview.language,
        job: fallbackJobContext,
        profile: profileContext,
        transcript: interview.transcript,
      });

      const response = await authedFetch('/api/interview/scorecard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const err = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(err?.error ?? 'Unable to generate your scorecard right now.');
      }

      const result = (await response.json()) as ScorecardApiResponse;

      try {
        await updateInterviewScorecard(user.uid, interview.id, result);
      } catch {
        // Ignore if already saved on server side; still show in UI
      }

      setInterviews((prev) =>
        prev.map((item) => (item.id === interview.id ? { ...item, scorecard: result } : item)),
      );
      setDetailScorecardStatus('idle');
    } catch (err) {
      setDetailErrorMessage(
        err instanceof Error ? err.message : 'Unable to generate your scorecard right now.',
      );
      setDetailScorecardStatus('error');
    }
  };

  const handleDeleteInterview = async (interviewId: string) => {
    if (!user) return;
    setDeleting(true);
    try {
      await deleteInterviewDocument(user.uid, interviewId);
      setInterviews((prev) => prev.filter((item) => item.id !== interviewId));
      setSelectedInterviewId(null);
      setConfirmDeleteId(null);
      setDetailScorecardStatus('idle');
    } catch {
      setError('Unable to delete this interview right now.');
    } finally {
      setDeleting(false);
    }
  };

  if (!user) return null;

  // Active Interview Room
  if (activeSessionConfig) {
    return (
      <InterviewRoom
        uid={user.uid}
        job={activeSessionConfig.job}
        canReferenceSavedJob={activeSessionConfig.canReferenceSavedJob}
        profile={profileContext}
        language={activeSessionConfig.language}
        initialMode={activeSessionConfig.mode}
        initialMicStream={activeSessionConfig.initialMicStream}
        initialMicError={activeSessionConfig.initialMicError}
        onExit={(saved) => {
          activeSessionConfig.initialMicStream?.getTracks().forEach((t) => t.stop());
          setActiveSessionConfig(null);
          if (saved) {
            setInterviews((prev) => [saved, ...prev.filter((i) => i.id !== saved.id)]);
            setSelectedInterviewId(null);
          }
        }}
        onPracticeAgain={(saved) => {
          const prevJob = activeSessionConfig.job;
          const prevCanRef = activeSessionConfig.canReferenceSavedJob;
          const prevLang = activeSessionConfig.language;
          const prevMode = activeSessionConfig.mode;
          activeSessionConfig.initialMicStream?.getTracks().forEach((t) => t.stop());
          setActiveSessionConfig(null);
          if (saved) {
            setInterviews((prev) => [saved, ...prev.filter((i) => i.id !== saved.id)]);
          }
          void startPracticeSession(prevJob, prevCanRef, prevLang, prevMode);
        }}
      />
    );
  }

  // Interview Scorecard & Transcript Detail View
  if (selectedInterview) {
    const langLabel =
      LANGUAGE_OPTIONS.find((l) => l.id === selectedInterview.language)?.label ??
      selectedInterview.language;
    const linkedJob = selectedInterview.jobId
      ? (jobs.find((j) => j.id === selectedInterview.jobId) ?? null)
      : null;

    return (
      <div className="space-y-6 max-w-4xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedInterviewId(null);
              setConfirmDeleteId(null);
              setDetailScorecardStatus('idle');
            }}
            className="inline-flex items-center gap-2 text-sm font-medium text-[var(--perch-ink-muted)] hover:text-[var(--perch-ink)] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Interviews</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={startingVoice}
              onClick={() => {
                setSelectedInterviewId(null);
                setDetailScorecardStatus('idle');
                void startPracticeSession(
                  linkedJob,
                  Boolean(linkedJob),
                  selectedInterview.language,
                  selectedInterview.mode,
                );
              }}
              className="perch-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold perch-primary  disabled:opacity-60 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Practise again</span>
            </button>

            {confirmDeleteId !== selectedInterview.id ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(selectedInterview.id)}
                className="perch-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[var(--perch-danger)]/30 text-[var(--perch-danger)] hover:bg-[var(--perch-danger)]/10 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Delete interview</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDeleteInterview(selectedInterview.id)}
                  className="perch-btn px-3.5 py-2 text-xs font-semibold bg-[var(--perch-danger)] text-white hover:opacity-90 cursor-pointer"
                >
                  {deleting ? 'Deleting...' : 'Confirm delete'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="perch-btn px-3 py-2 text-xs font-medium border border-[var(--perch-border)] text-[var(--perch-ink)] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        <section className="perch-card p-6 sm:p-7 space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--perch-ink-muted)]">
            <span>{selectedInterview.company}</span>
            <span aria-hidden="true">·</span>
            <span>{langLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{selectedInterview.mode === 'voice' ? 'Voice' : 'Text'}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                selectedInterview.status === 'completed'
                  ? 'text-[var(--perch-accent)] font-semibold'
                  : 'text-[var(--perch-warn)] font-semibold'
              }
            >
              {selectedInterview.status === 'completed' ? 'Completed' : 'Ended early'}
            </span>
          </div>
          <h1 className="font-heading text-2xl font-bold text-[var(--perch-ink)]">
            {selectedInterview.jobTitle}
          </h1>
          <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--perch-ink-muted)] tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{formatDate(selectedInterview.endedAtMs)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Duration: {formatDuration(selectedInterview.durationSeconds)}</span>
            </span>
            <span>
              Median reply: {selectedInterview.stats.medianReplyLatencySeconds.toFixed(1)}s
            </span>
          </div>
        </section>

        {/* Saved Scorecard OR On-Demand Generation */}
        {selectedInterview.scorecard?.status === 'ok' ? (
          <ScorecardView
            jobTitle={selectedInterview.jobTitle}
            company={selectedInterview.company}
            language={selectedInterview.language}
            status="ok"
            scorecard={selectedInterview.scorecard}
          />
        ) : detailScorecardStatus !== 'idle' ? (
          <ScorecardView
            jobTitle={selectedInterview.jobTitle}
            company={selectedInterview.company}
            language={selectedInterview.language}
            status={detailScorecardStatus}
            errorMessage={detailErrorMessage}
            onRetry={() => void handleGenerateDetailScorecard(selectedInterview)}
            onPracticeAgain={() => {
              setSelectedInterviewId(null);
              setDetailScorecardStatus('idle');
              void startPracticeSession(
                linkedJob,
                Boolean(linkedJob),
                selectedInterview.language,
                selectedInterview.mode,
              );
            }}
          />
        ) : (
          <section className="perch-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
                Scorecard not generated yet
              </h2>
              <p className="text-xs text-[var(--perch-ink-muted)]">
                Generate your practice score breakdown and rewritten coaching examples from this
                saved transcript.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleGenerateDetailScorecard(selectedInterview)}
              className="perch-btn inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold perch-primary  cursor-pointer shrink-0"
            >
              <BarChart3 className="w-4 h-4" aria-hidden="true" />
              <span>Generate scorecard</span>
            </button>
          </section>
        )}

        <section className="perch-card p-6 sm:p-7 space-y-4">
          <h2 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
            Saved transcript ({selectedInterview.transcript.length} turns)
          </h2>

          {selectedInterview.transcript.length === 0 ? (
            <p className="text-sm text-[var(--perch-ink-muted)]">No transcript turns recorded.</p>
          ) : (
            <div className="space-y-3">
              {selectedInterview.transcript.map((entry) => {
                const isAyesha = entry.speaker === 'interviewer';
                return (
                  <div
                    key={entry.id}
                    className={`p-4 rounded-[12px] border space-y-1.5 ${
                      isAyesha
                        ? 'bg-[var(--perch-bg)] border-[var(--perch-border)]'
                        : 'bg-[var(--perch-accent)]/8 border-[var(--perch-accent)]/25'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span
                        className={`font-semibold ${
                          isAyesha ? 'text-[var(--perch-accent)]' : 'text-[var(--perch-ink)]'
                        }`}
                      >
                        {isAyesha ? 'Ayesha' : 'You'}
                      </span>
                      <div className="flex items-center gap-2 text-[var(--perch-ink-muted)]">
                        {entry.interrupted && <span>Interrupted</span>}
                        {entry.replyLatencySeconds !== null && (
                          <span className="tabular-nums">
                            {entry.replyLatencySeconds.toFixed(1)}s
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-sm text-[var(--perch-ink)] leading-relaxed break-words">
                      <span dir="auto">{entry.text}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-[var(--perch-ink)]">
          Mock Interviews
        </h1>
        <p className="text-sm text-[var(--perch-ink-muted)]">
          Practice realistic 8-question interviews with Ayesha — tailored to your CV, job post, and
          language preference.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="perch-card p-4 border-[var(--perch-danger)]/40 bg-[var(--perch-danger)]/10 text-sm text-[var(--perch-danger)]"
        >
          {error}
        </div>
      )}

      {/* Start Interview Card */}
      <section className="perch-card p-6 sm:p-8 space-y-6">
        <div className="space-y-1">
          <h2 className="font-heading text-xl font-bold text-[var(--perch-ink)]">
            Start interview
          </h2>
          <p className="text-sm text-[var(--perch-ink-muted)]">
            Pick a saved job, try a matched sample, or practice generally.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Job Selector + Quick Start Sample Button */}
          <div className="lg:col-span-12 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="interview-job-select"
                className="block text-xs font-semibold text-[var(--perch-ink)]"
              >
                Role to practice for
              </label>
              <button
                type="button"
                onClick={handleQuickStartSample}
                className="perch-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[var(--perch-accent)]/40 bg-[var(--perch-accent)]/10 text-[var(--perch-accent)] hover:bg-[var(--perch-accent)]/18 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Quick start with a sample job</span>
              </button>
            </div>
            <select
              id="interview-job-select"
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
              className="w-full px-4 py-3 text-sm rounded-[10px] border border-[var(--perch-border)] bg-[var(--perch-bg)] text-[var(--perch-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--perch-accent)]"
            >
              <option value="general">
                General practice for my target role (
                {profile?.targetRoles[0] || 'Entry-level role'})
              </option>
              {quickSampleJob && (
                <option value={quickSampleJob.id}>
                  Quick Sample: {quickSampleJob.title} — {quickSampleJob.company}
                </option>
              )}
              {jobs.map((job) => (
                <option key={job.id} value={job.id}>
                  {job.title} — {job.company}
                  {job.source === 'sample' ? ' (Sample)' : ''}
                </option>
              ))}
            </select>
            {quickSampleJob && selectedJobId === quickSampleJob.id && (
              <p className="text-xs text-[var(--perch-accent)]">
                Sample role preselected ({quickSampleJob.title}). Click Start interview when ready.
              </p>
            )}
          </div>

          {/* Language Selector */}
          <div className="lg:col-span-7 space-y-2">
            <span className="block text-xs font-semibold text-[var(--perch-ink)]">
              Interview language
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              {LANGUAGE_OPTIONS.map((opt) => {
                const active = selectedLanguage === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedLanguage(opt.id)}
                    aria-pressed={active}
                    className={`perch-btn p-3.5 text-left border cursor-pointer ${
                      active
                        ? 'border-[var(--perch-accent)] bg-[var(--perch-accent)]/10 text-[var(--perch-ink)]'
                        : 'border-[var(--perch-border)] bg-[var(--perch-bg)] text-[var(--perch-ink-muted)] hover:text-[var(--perch-ink)]'
                    }`}
                  >
                    <p className="text-sm font-semibold text-[var(--perch-ink)]">{opt.label}</p>
                    <p className="text-xs text-[var(--perch-ink-muted)] mt-0.5">{opt.hint}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mode Selector */}
          <div className="lg:col-span-5 space-y-2">
            <span className="block text-xs font-semibold text-[var(--perch-ink)]">Mode</span>
            <div className="grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => setSelectedMode('voice')}
                aria-pressed={selectedMode === 'voice'}
                className={`perch-btn p-3.5 text-left border flex items-start gap-3 cursor-pointer ${
                  selectedMode === 'voice'
                    ? 'border-[var(--perch-accent)] bg-[var(--perch-accent)]/10'
                    : 'border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)]'
                }`}
              >
                <Mic className="w-4 h-4 text-[var(--perch-accent)] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-[var(--perch-ink)]">Voice Interview</p>
                  <p className="text-xs text-[var(--perch-ink-muted)] mt-0.5">
                    Real-time speech with Ayesha (8 min max).
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedMode('text')}
                aria-pressed={selectedMode === 'text'}
                className={`perch-btn p-3.5 text-left border flex items-start gap-3 cursor-pointer ${
                  selectedMode === 'text'
                    ? 'border-[var(--perch-accent)] bg-[var(--perch-accent)]/10'
                    : 'border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)]'
                }`}
              >
                <MessageSquare
                  className="w-4 h-4 text-[var(--perch-warn)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-semibold text-[var(--perch-ink)]">Text Mode</p>
                  <p className="text-xs text-[var(--perch-ink-muted)] mt-0.5">
                    Quiet text practice — same 8-question plan.
                  </p>
                </div>
              </button>
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-[var(--perch-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-xs text-[var(--perch-ink-muted)] inline-flex items-center gap-2">
            <Headphones className="w-4 h-4 text-[var(--perch-accent)] shrink-0" aria-hidden="true" />
            <span>
              Tip: headphones give the cleanest voice experience and allow speaking anytime to
              interrupt.
            </span>
          </p>

          <button
            type="button"
            disabled={startingVoice}
            onClick={() => void handleStart()}
            className="perch-btn inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold perch-primary  disabled:opacity-60 cursor-pointer shrink-0"
          >
            {startingVoice ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{startingVoice ? 'Checking microphone...' : 'Start interview'}</span>
          </button>
        </div>
      </section>

      {/* Past Interviews List */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-lg font-semibold text-[var(--perch-ink)]">
            Past interviews ({interviews.length})
          </h2>

          {scoreTrend && (
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums ${
                scoreTrend.delta > 0
                  ? 'text-[var(--perch-accent)]'
                  : scoreTrend.delta < 0
                    ? 'text-[var(--perch-warn)]'
                    : 'text-[var(--perch-ink-muted)]'
              }`}
            >
              {scoreTrend.delta > 0 ? (
                <>
                  <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Up {scoreTrend.delta} since last time</span>
                </>
              ) : scoreTrend.delta < 0 ? (
                <>
                  <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Down {Math.abs(scoreTrend.delta)} since last time</span>
                </>
              ) : (
                <span>Steady at {scoreTrend.latest}/100</span>
              )}
            </span>
          )}
        </div>

        {loading ? (
          <div className="perch-card p-8 flex items-center justify-center gap-2.5 text-sm text-[var(--perch-ink-muted)]">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            <span>Loading your interview history...</span>
          </div>
        ) : interviews.length === 0 ? (
          <div className="perch-card p-7 text-center space-y-2">
            <p className="text-sm font-medium text-[var(--perch-ink)]">No interviews saved yet</p>
            <p className="text-xs text-[var(--perch-ink-muted)] max-w-md mx-auto">
              Completed and ended-early practice sessions with Ayesha will appear here with
              scorecards and transcripts.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {interviews.map((item) => {
              const langLabel =
                LANGUAGE_OPTIONS.find((l) => l.id === item.language)?.label ?? item.language;
              const score = item.scorecard?.status === 'ok' ? item.scorecard.overall : null;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setDetailScorecardStatus('idle');
                    setSelectedInterviewId(item.id);
                  }}
                  className="perch-card p-5 text-left space-y-2.5 hover:border-[var(--perch-accent)]/50 transition-colors cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <h3 className="font-heading text-base font-semibold text-[var(--perch-ink)] truncate">
                        {item.jobTitle}
                      </h3>
                      <p className="text-xs text-[var(--perch-ink-muted)] truncate">
                        {item.company}
                      </p>
                    </div>
                    {score !== null ? (
                      <span className="text-xs font-bold text-[var(--perch-accent)] tabular-nums shrink-0">
                        Score: {score}/100
                      </span>
                    ) : (
                      <span
                        className={`text-xs font-semibold shrink-0 ${
                          item.status === 'completed' ? 'text-[var(--perch-accent)]' : 'text-[var(--perch-warn)]'
                        }`}
                      >
                        {item.status === 'completed' ? 'Completed' : 'Ended early'}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--perch-ink-muted)] tabular-nums">
                    <span>{item.mode === 'voice' ? 'Voice' : 'Text'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{langLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDuration(item.durationSeconds)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDate(item.endedAtMs)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
