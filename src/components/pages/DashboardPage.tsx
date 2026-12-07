import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  EMPTY_COLLECTION_COUNTS,
  fetchCollectionCounts,
  listUserCvs,
  USER_SUBCOLLECTIONS,
  type CollectionCounts,
  type StoredCvDoc,
  type UserSubcollection,
} from '../../lib/collections';
import type { AppPageId } from '../../types/navigation';
import { ReadinessRing } from '../ReadinessRing';
import { UrduText } from '../UrduText';

interface DashboardPageProps {
  onNavigate: (page: AppPageId) => void;
}

interface NextStepCard {
  number: string;
  title: string;
  description: string;
  actionLabel: string;
  targetPage: AppPageId;
}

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
  const { user, workspace, profile } = useAuth();
  const [counts, setCounts] = useState<CollectionCounts>(EMPTY_COLLECTION_COUNTS);
  const [cvs, setCvs] = useState<StoredCvDoc[]>([]);
  const [loadingCounts, setLoadingCounts] = useState(true);
  const [countsError, setCountsError] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    if (!user) return;
    setLoadingCounts(true);
    setCountsError(null);
    try {
      const [result, userCvs] = await Promise.all([
        fetchCollectionCounts(user.uid),
        listUserCvs(user.uid),
      ]);
      setCounts({ ...EMPTY_COLLECTION_COUNTS, ...result });
      setCvs(userCvs);
    } catch {
      setCountsError('Unable to load your workspace summary right now.');
    } finally {
      setLoadingCounts(false);
    }
  }, [user]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const firstName = user?.displayName?.split(' ')[0] ?? 'there';

  // Build dynamic Next steps reflecting what is missing in profile/CVs
  const activeOrLatestCv = cvs.find((c) => c.status === 'active') ?? cvs[0];
  const missingProfileFields: string[] = [];
  if (!profile?.city?.trim()) missingProfileFields.push('city');
  if ((activeOrLatestCv?.parsed.skills.length ?? 0) === 0) missingProfileFields.push('skills');
  if (profile?.expectedSalaryPkr === undefined) missingProfileFields.push('expected salary');

  const dynamicNextSteps: NextStepCard[] = [];
  if (!loadingCounts && cvs.length === 0) {
    dynamicNextSteps.push({
      number: '01.',
      title: 'Add a CV to your profile',
      description:
        'Upload a PDF CV or enter your background manually so future job matching has real details to work with.',
      actionLabel: 'Add CV',
      targetPage: 'profile',
    });
  } else if (!loadingCounts && missingProfileFields.length > 0) {
    dynamicNextSteps.push({
      number: '01.',
      title: 'Complete your profile details',
      description: `Still missing: ${missingProfileFields.join(', ')}. Adding these helps tailor upcoming recommendations.`,
      actionLabel: 'Update Profile',
      targetPage: 'profile',
    });
  } else {
    dynamicNextSteps.push({
      number: '01.',
      title: 'Keep your CV and goals current',
      description:
        profile?.targetRoles?.length
          ? `Targeting ${profile.targetRoles.join(', ')}. You can refine your CV or target roles anytime.`
          : 'Review your saved CV and career details in your profile.',
      actionLabel: 'Open Profile',
      targetPage: 'profile',
    });
  }

  dynamicNextSteps.push(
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
  );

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
        {/* Readiness Ring Card (strictly server-controlled readinessScore) */}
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
                Baseline: {workspace?.readinessScore ?? 0} / 100
              </p>
              <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed">
                Readiness scores are updated only by server-side interview and match evaluations.
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-[var(--perch-border)] flex items-center justify-between text-xs text-[var(--perch-ink-muted)]">
            <span>Preferred language: {profile?.preferredLanguage ?? workspace?.preferredLanguage ?? 'en'}</span>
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
              {cvs.length > 0 ? 'Profile & CV saved' : 'Profile needs attention'}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 flex-1">
            {dynamicNextSteps.map((step) => (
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
              Scoped strictly to your signed-in account.
            </p>
          </div>
          {countsError && (
            <button
              type="button"
              onClick={() => void loadWorkspaceData()}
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
