import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, CircleDot, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  listUserCvs,
  listUserInterviews,
  listUserJobs,
  type StoredCvDoc,
  type StoredInterviewDoc,
  type StoredJobDoc,
} from '../../lib/collections';
import type { AppPageId } from '../../types/navigation';

interface DashboardPageProps {
  onNavigate: (page: AppPageId) => void;
}

interface GuidedStep {
  stepNumber: number;
  title: string;
  done: boolean;
  summary: string;
  actionLabel: string;
  targetPage: AppPageId;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const { user, profile } = useAuth();
  const [cvs, setCvs] = useState<StoredCvDoc[]>([]);
  const [jobs, setJobs] = useState<StoredJobDoc[]>([]);
  const [interviews, setInterviews] = useState<StoredInterviewDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadHomeData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [userCvs, userJobs, userInterviews] = await Promise.all([
        listUserCvs(user.uid),
        listUserJobs(user.uid),
        listUserInterviews(user.uid),
      ]);
      setCvs(userCvs);
      setJobs(userJobs);
      setInterviews(userInterviews);
    } catch {
      setLoadError('Unable to load your workspace right now. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadHomeData();
  }, [loadHomeData]);

  const firstName = user?.displayName?.split(' ')[0] ?? 'there';

  const hasCv = cvs.length > 0;
  const hasJob = jobs.length > 0;
  const hasInterview = interviews.length > 0;
  const scoredInterviews = interviews.filter((i) => i.scorecard?.status === 'ok');
  const latestScored = scoredInterviews[0] ?? null;
  const hasScorecard = scoredInterviews.length > 0;

  const activeCv = cvs.find((c) => c.status === 'active') ?? cvs[0] ?? null;
  const latestJob = jobs[0] ?? null;
  const latestInterview = interviews[0] ?? null;

  const steps: GuidedStep[] = [
    {
      stepNumber: 1,
      title: 'Add your CV',
      done: hasCv,
      summary: hasCv
        ? `${activeCv?.title ?? 'CV saved'} · ${activeCv?.parsed.skills.length ?? 0} skills indexed`
        : 'Upload a PDF CV or enter your skills and projects to ground job matching and interview questions.',
      actionLabel: hasCv ? 'Manage CV' : 'Add your CV',
      targetPage: 'profile',
    },
    {
      stepNumber: 2,
      title: 'Add or pick a job',
      done: hasJob,
      summary: hasJob
        ? `${jobs.length} saved role${jobs.length === 1 ? '' : 's'} · Latest: ${latestJob?.title ?? 'Role'}`
        : 'Paste a job post or load sample roles to inspect skill overlap and scam warning signs.',
      actionLabel: hasJob ? 'View jobs' : 'Add a job',
      targetPage: 'jobs',
    },
    {
      stepNumber: 3,
      title: 'Practice interview with Ayesha',
      done: hasInterview,
      summary: hasInterview
        ? `${interviews.length} practice session${interviews.length === 1 ? '' : 's'} · Latest: ${latestInterview?.jobTitle ?? 'Mock interview'}`
        : 'Run a live voice or text mock interview tailored to your target role.',
      actionLabel: hasInterview ? 'Practise again' : 'Start interview',
      targetPage: 'interviews',
    },
    {
      stepNumber: 4,
      title: 'Review your scorecard',
      done: hasScorecard,
      summary:
        hasScorecard && latestScored?.scorecard
          ? `Latest practice score: ${latestScored.scorecard.overall}/100 with answer coaching`
          : hasInterview
            ? 'Open your saved session under Interviews to view your scorecard and coaching notes.'
            : 'Finish a session to see weighted skill scores and stronger phrasing for weak answers.',
      actionLabel: hasScorecard ? 'Open scorecard' : 'Go to Interviews',
      targetPage: 'interviews',
    },
  ];

  const firstIncompleteIndex = steps.findIndex((s) => !s.done);
  const completedCount = steps.filter((s) => s.done).length;

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <section className="perch-hero">
        <div className="space-y-2 min-w-0">
          <h1 className="text-3xl sm:text-5xl">Welcome back, {firstName}</h1>
          <p>
            {profile?.targetRoles.length
              ? `Preparing for: ${profile.targetRoles.join(' · ')}`
              : 'Follow the four steps below to prepare for your next interview.'}
          </p>
        </div>
        {!loading && (
          <div
            className="perch-ring"
            style={{ '--v': completedCount * 25 } as React.CSSProperties}
            role="img"
            aria-label={`${completedCount} of 4 steps complete`}
          >
            <span>{completedCount}/4</span>
          </div>
        )}
      </section>

      {/* Error State */}
      {loadError && (
        <div
          role="alert"
          className="perch-card p-5 border-[var(--perch-danger)]/40 bg-[var(--perch-danger)]/5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <p className="text-sm text-[var(--perch-ink)]">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadHomeData()}
            className="perch-btn inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium border border-[var(--perch-border)] bg-[var(--perch-surface)] text-[var(--perch-ink)] cursor-pointer shrink-0"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* 4-Step Guided Flow (Flat Hairline Rows — Single Elevation) */}
      <section className="perch-card overflow-hidden">
        <div className="px-6 py-5 border-b border-[var(--perch-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="font-heading text-base sm:text-lg font-semibold text-[var(--perch-ink)]">
              Interview preparation workflow
            </h2>
            <p className="text-sm text-[var(--perch-ink-muted)]">
              Job fit, scam safety, live practice, and answer coaching in one place.
            </p>
          </div>
          {!loading && (
            <span className="text-xs font-semibold text-[var(--perch-ink-muted)] tabular-nums shrink-0">
              {completedCount} of 4 complete
            </span>
          )}
        </div>

        {loading ? (
          <div className="divide-y divide-[var(--perch-border)]" aria-busy="true">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="p-6 flex items-center justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-44 rounded bg-[var(--perch-surface-subtle)] animate-pulse" />
                  <div className="h-3.5 w-80 max-w-full rounded bg-[var(--perch-surface-subtle)] animate-pulse" />
                </div>
                <div className="h-9 w-28 rounded-lg bg-[var(--perch-surface-subtle)] animate-pulse" />
              </div>
            ))}
          </div>
        ) : (
          <ol className="divide-y divide-[var(--perch-border)]">
            {steps.map((step, idx) => {
              const isNextStep =
                firstIncompleteIndex !== -1 ? idx === firstIncompleteIndex : idx === 2;
              return (
                <li
                  key={step.stepNumber}
                  className={`px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                    isNextStep ? 'bg-[var(--perch-accent)]/[0.04]' : ''
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="mt-0.5 shrink-0">
                      {step.done ? (
                        <CheckCircle2
                          className="w-5 h-5 text-[var(--perch-accent)]"
                          aria-label="Completed"
                        />
                      ) : isNextStep ? (
                        <CircleDot
                          className="w-5 h-5 text-[var(--perch-warn)]"
                          aria-label="Next step"
                        />
                      ) : (
                        <span className="w-5 h-5 rounded-full border border-[var(--perch-border)] text-xs font-semibold text-[var(--perch-ink-muted)] inline-flex items-center justify-center tabular-nums">
                          {step.stepNumber}
                        </span>
                      )}
                    </div>

                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-heading text-sm sm:text-base font-semibold text-[var(--perch-ink)]">
                          {step.stepNumber}. {step.title}
                        </h3>
                        <span aria-hidden="true" className="text-[var(--perch-ink-muted)]">
                          ·
                        </span>
                        <span
                          className={`text-xs font-medium ${
                            step.done
                              ? 'text-[var(--perch-accent)]'
                              : isNextStep
                                ? 'text-[var(--perch-warn)]'
                                : 'text-[var(--perch-ink-muted)]'
                          }`}
                        >
                          {step.done ? 'Done' : isNextStep ? 'Next' : 'Pending'}
                        </span>
                      </div>
                      <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed">
                        {step.summary}
                      </p>
                    </div>
                  </div>

                  {isNextStep ? (
                    <button
                      type="button"
                      onClick={() => onNavigate(step.targetPage)}
                      className="perch-btn inline-flex items-center justify-center gap-2 px-5 py-2.5 perch-primary  text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--perch-accent)]"
                    >
                      <span>{step.actionLabel}</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate(step.targetPage)}
                      className="perch-btn inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium border border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)] text-[var(--perch-ink)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--perch-accent)]"
                    >
                      <span>{step.actionLabel}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* Latest Scorecard & Practice Next Focus */}
      {!loading && latestScored?.scorecard && (
        <section className="perch-card overflow-hidden">
          <div className="px-6 py-5 border-b border-[var(--perch-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-[var(--perch-accent)]">
                Latest practice scorecard · Advisory only
              </p>
              <h2 className="font-heading text-lg font-semibold text-[var(--perch-ink)]">
                {latestScored.jobTitle} · {latestScored.company}
              </h2>
            </div>

            <div className="flex items-center gap-5 shrink-0">
              <div className="text-right">
                <p className="text-xs text-[var(--perch-ink-muted)]">Practice score</p>
                <p className="font-heading text-2xl font-bold text-[var(--perch-accent)] tabular-nums">
                  {latestScored.scorecard.overall}
                  <span className="text-sm font-normal text-[var(--perch-ink-muted)]"> / 100</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('interviews')}
                className="perch-btn inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)] text-[var(--perch-ink)] cursor-pointer whitespace-nowrap"
              >
                <span>Open scorecard</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="p-6 space-y-3">
            <h3 className="font-heading text-sm font-semibold text-[var(--perch-ink)]">
              Focus areas for next session
            </h3>
            <ol className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {latestScored.scorecard.practiceNext.map((item, idx) => (
                <li
                  key={idx}
                  className="text-sm text-[var(--perch-ink-muted)] leading-relaxed flex items-start gap-2.5"
                >
                  <span className="font-heading text-xs font-bold text-[var(--perch-warn)] mt-0.5 tabular-nums shrink-0">
                    0{idx + 1}.
                  </span>
                  <span className="text-[var(--perch-ink)]">{item}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}
    </div>
  );
}
