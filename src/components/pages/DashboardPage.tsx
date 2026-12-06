import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  EMPTY_COLLECTION_COUNTS,
  fetchCollectionCounts,
  USER_SUBCOLLECTIONS,
  type CollectionCounts,
  type UserSubcollection,
} from '../../lib/collections';
import type { AppPageId } from '../../types/navigation';
import { ReadinessRing } from '../ReadinessRing';
import { UrduText } from '../UrduText';

interface DashboardPageProps {
  onNavigate: (page: AppPageId) => void;
}

const NEXT_STEPS: {
  number: string;
  title: string;
  description: string;
  actionLabel: string;
  targetPage: AppPageId;
}[] = [
  {
    number: '01.',
    title: 'Define your target role',
    description:
      'Set your career focus and view upcoming CV and skill-gap milestones in your roadmap.',
    actionLabel: 'Open Roadmap',
    targetPage: 'roadmap',
  },
  {
    number: '02.',
    title: 'Review roles & scam signals',
    description:
      'Keep your job shortlist honest and check suspicious job posts before sharing personal info.',
    actionLabel: 'Open Jobs',
    targetPage: 'jobs',
  },
  {
    number: '03.',
    title: 'Prepare for bilingual interviews',
    description:
      'Explore how voice mock interviews in English, Urdu, and Roman Urdu will work.',
    actionLabel: 'Open Interviews',
    targetPage: 'interviews',
  },
];

const COLLECTION_LABELS: Record<UserSubcollection, string> = {
  profile: 'Profile',
  cvs: 'CVs',
  jobs: 'Jobs',
  matches: 'Matches',
  applications: 'Applications',
  interviews: 'Interviews',
  roadmaps: 'Roadmaps',
  memory: 'Memory',
};

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const { user, workspace } = useAuth();
  const [counts, setCounts] = useState<CollectionCounts>(EMPTY_COLLECTION_COUNTS);
  const [loadingCounts, setLoadingCounts] = useState(true);
  const [countsError, setCountsError] = useState<string | null>(null);

  const loadCounts = useCallback(async () => {
    if (!user) return;
    setLoadingCounts(true);
    setCountsError(null);
    try {
      const result = await fetchCollectionCounts(user.uid);
      setCounts({ ...EMPTY_COLLECTION_COUNTS, ...result });
    } catch {
      setCountsError('Unable to load your workspace summary right now.');
    } finally {
      setLoadingCounts(false);
    }
  }, [user]);

  useEffect(() => {
    void loadCounts();
  }, [loadCounts]);

  const firstName = user?.displayName?.split(' ')[0] ?? 'there';

  return (
    <div className="space-y-8">
      {/* Calm Greeting */}
      <section className="space-y-2">
        <p className="text-sm font-medium text-[#10B981]">
          Chalo shuru karein · Let&apos;s start
        </p>
        <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-[var(--perch-ink)]">
          Assalam-o-Alaikum, {firstName}
        </h1>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[var(--perch-ink-muted)]">
          <span>Your private Perch workspace is ready.</span>
          <UrduText className="text-base text-[var(--perch-ink)]">
            آج ایک چھوٹے قدم سے آغاز کریں
          </UrduText>
        </div>
      </section>

      {/* Main Grid: Readiness Ring + Next Steps */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Readiness Ring Card */}
        <div className="lg:col-span-5 perch-card p-7 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-1.5">
            <h2 className="font-heading text-lg font-semibold text-[var(--perch-ink)]">
              Readiness Ring
            </h2>
            <p className="text-sm text-[var(--perch-ink-muted)]">
              Reflects verified CV alignment, role fit, and mock interview evidence.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-6 py-2">
            <ReadinessRing value={workspace?.readinessScore ?? 0} />
            <div className="space-y-2 text-center sm:text-left lg:text-center xl:text-left">
              <p className="font-heading text-base font-semibold text-[var(--perch-ink)]">
                Baseline: 0 / 100
              </p>
              <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed">
                Your score begins at zero until you add real experience and complete a practice
                interview.
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-[var(--perch-border)] flex items-center justify-between text-xs text-[var(--perch-ink-muted)]">
            <span>Preferred language: {workspace?.preferredLanguage ?? 'en'}</span>
            <button
              type="button"
              onClick={() => onNavigate('progress')}
              className="font-medium text-[#10B981] hover:underline cursor-pointer"
            >
              View progress details
            </button>
          </div>
        </div>

        {/* Next Steps Cards */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-lg font-semibold text-[var(--perch-ink)]">
              Next steps
            </h2>
            <span className="text-xs text-[var(--perch-ink-muted)]">
              Foundation phase · Ready for setup
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 flex-1">
            {NEXT_STEPS.map((step) => (
              <div
                key={step.number}
                className="perch-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 max-w-lg">
                  <div className="flex items-center gap-2.5">
                    <span className="font-heading text-sm font-bold text-[#F59E0B] tabular-nums">
                      {step.number}
                    </span>
                    <h3 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
                      {step.title}
                    </h3>
                  </div>
                  <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed">
                    {step.description}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(step.targetPage)}
                  className="perch-btn inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium border border-[var(--perch-border)] bg-[var(--perch-surface-subtle)] hover:bg-[#10B981] hover:text-white hover:border-[#10B981] text-[var(--perch-ink)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
                >
                  <span>{step.actionLabel}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Private Data Collections Overview */}
      <section className="perch-card p-6 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
              Private data collections
            </h2>
            <p className="text-xs sm:text-sm text-[var(--perch-ink-muted)]">
              Scoped strictly to your signed-in account. Empty until upcoming phases add records.
            </p>
          </div>
          {countsError && (
            <button
              type="button"
              onClick={() => void loadCounts()}
              className="perch-btn inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-[var(--perch-border)] text-[var(--perch-ink)] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          )}
        </div>

        {countsError ? (
          <p className="text-sm text-[#EF4444]">{countsError}</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {USER_SUBCOLLECTIONS.map((colName) => (
              <div
                key={colName}
                className="p-4 rounded-[16px] border border-[var(--perch-border)] bg-[var(--perch-bg)]/60 flex items-center justify-between gap-2"
              >
                <span className="text-sm font-medium text-[var(--perch-ink)] truncate">
                  {COLLECTION_LABELS[colName]}
                </span>
                {loadingCounts ? (
                  <span className="h-5 w-6 rounded bg-[var(--perch-surface-subtle)] animate-pulse" />
                ) : (
                  <span className="font-heading text-sm font-semibold text-[var(--perch-ink-muted)] tabular-nums">
                    {counts[colName]}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
