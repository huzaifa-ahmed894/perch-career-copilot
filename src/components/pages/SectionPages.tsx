import React, { useCallback, useEffect, useState } from 'react';
import { Briefcase, Map, Mic, ShieldCheck, TrendingUp } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { fetchCollectionCounts, type UserSubcollection } from '../../lib/collections';
import type { AppPageId } from '../../types/navigation';
import { EmptyStatePanel } from '../EmptyStatePanel';
import { ReadinessRing } from '../ReadinessRing';

interface SectionPageProps {
  onNavigate: (page: AppPageId) => void;
}

interface SectionConfig {
  heading: string;
  subcollections: readonly UserSubcollection[];
  collectionLabel: string;
  title: string;
  subtitle: string;
  urduLine: string;
  icon: React.ReactNode;
  primaryActionLabel: string;
  targetPage: AppPageId;
}

function useSectionReadiness(subcollections: readonly UserSubcollection[]) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [itemCount, setItemCount] = useState(0);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const counts = await fetchCollectionCounts(user.uid, subcollections);
      const total = Object.values(counts).reduce((sum, count) => sum + (count ?? 0), 0);
      setItemCount(total);
    } catch {
      setError('Unable to check your private records right now.');
    } finally {
      setLoading(false);
    }
  }, [user, subcollections]);

  useEffect(() => {
    void load();
  }, [load]);

  return { loading, error, itemCount, reload: load };
}

function EmptySectionView({
  config,
  onNavigate,
  extraContent,
}: {
  config: SectionConfig;
  onNavigate: (page: AppPageId) => void;
  extraContent?: React.ReactNode;
}) {
  const { loading, error, itemCount, reload } = useSectionReadiness(config.subcollections);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-[var(--perch-ink)]">
          {config.heading}
        </h1>
        <p className="text-sm text-[var(--perch-ink-muted)] tabular-nums">
          {loading ? 'Checking your workspace...' : `${itemCount} saved items`}
        </p>
      </div>

      {extraContent}

      <EmptyStatePanel
        icon={config.icon}
        title={config.title}
        subtitle={config.subtitle}
        urduLine={config.urduLine}
        collectionLabel={config.collectionLabel}
        loading={loading}
        error={error}
        onRetry={() => void reload()}
        primaryActionLabel={config.primaryActionLabel}
        onPrimaryAction={() => onNavigate(config.targetPage)}
      />
    </div>
  );
}

const JOBS_COLLECTIONS = ['jobs', 'matches', 'applications'] as const;
const INTERVIEWS_COLLECTIONS = ['interviews'] as const;
const ROADMAP_COLLECTIONS = ['roadmaps', 'profile', 'cvs'] as const;
const SCAM_COLLECTIONS = ['jobs'] as const;
const PROGRESS_COLLECTIONS = ['memory'] as const;

export function JobsPage({ onNavigate }: SectionPageProps) {
  return (
    <EmptySectionView
      onNavigate={onNavigate}
      config={{
        heading: 'Jobs',
        subcollections: JOBS_COLLECTIONS,
        collectionLabel: 'Jobs, Matches & Applications',
        title: 'No tracked jobs yet',
        subtitle:
          'When job matching launches in the next phase, your shortlisted roles, tailored application packs, and honest status updates will appear here. Perch never marks an application as Sent unless you confirm it.',
        urduLine: 'ابھی کوئی نوکری محفوظ نہیں کی گئی — جلد ہی یہاں آپ کے موزوں مواقع نظر آئیں گے',
        icon: <Briefcase className="w-6 h-6" aria-hidden="true" />,
        primaryActionLabel: 'Back to Dashboard',
        targetPage: 'dashboard',
      }}
    />
  );
}

export function InterviewsPage({ onNavigate }: SectionPageProps) {
  return (
    <EmptySectionView
      onNavigate={onNavigate}
      config={{
        heading: 'Interviews',
        subcollections: INTERVIEWS_COLLECTIONS,
        collectionLabel: 'Mock Interviews · English, Urdu, Roman Urdu',
        title: 'No mock interviews recorded yet',
        subtitle:
          'Practice calm, realistic mock interviews with Ayesha in English, Urdu, or Roman Urdu. Feedback will focus on concrete evidence from your answers rather than empty praise or hiring promises.',
        urduLine: 'انٹرویو کی مشق کے لیے پُرسکون ماحول — انگریزی، اردو اور رومن اردو میں',
        icon: <Mic className="w-6 h-6" aria-hidden="true" />,
        primaryActionLabel: 'Back to Dashboard',
        targetPage: 'dashboard',
      }}
    />
  );
}

export function RoadmapPage({ onNavigate }: SectionPageProps) {
  return (
    <EmptySectionView
      onNavigate={onNavigate}
      config={{
        heading: 'Roadmap',
        subcollections: ROADMAP_COLLECTIONS,
        collectionLabel: 'Profile, CVs & Roadmaps',
        title: 'Your career roadmap is waiting',
        subtitle:
          'Once CV intake and profile goals are enabled, Perch will organize a clear week-by-week preparation plan tailored to your target role in Pakistan or remote teams.',
        urduLine: 'اپنے ہدف کے مطابق مرحلہ وار تیاری کا منصوبہ یہاں بنے گا',
        icon: <Map className="w-6 h-6" aria-hidden="true" />,
        primaryActionLabel: 'Back to Dashboard',
        targetPage: 'dashboard',
      }}
    />
  );
}

export function ScamCheckPage({ onNavigate }: SectionPageProps) {
  return (
    <EmptySectionView
      onNavigate={onNavigate}
      config={{
        heading: 'Scam Check',
        subcollections: SCAM_COLLECTIONS,
        collectionLabel: 'Job Safety Verification',
        title: 'Stay alert before you apply',
        subtitle:
          'Soon you will be able to paste a job post or recruiter message here to check for common warning signs: upfront registration fees, fake visa processing charges, and unverified personal accounts.',
        urduLine: 'مشکوک نوکریوں اور جعلی فیس کی درخواستوں سے بچاؤ کے لیے جانچ',
        icon: <ShieldCheck className="w-6 h-6" aria-hidden="true" />,
        primaryActionLabel: 'Back to Dashboard',
        targetPage: 'dashboard',
      }}
    />
  );
}

export function ProgressPage({ onNavigate }: SectionPageProps) {
  const { workspace } = useAuth();

  return (
    <EmptySectionView
      onNavigate={onNavigate}
      extraContent={
        <div className="perch-card p-6 sm:p-7 flex flex-col sm:flex-row items-center gap-6 max-w-3xl">
          <ReadinessRing value={workspace?.readinessScore ?? 0} size={132} strokeWidth={10} />
          <div className="space-y-1.5 text-center sm:text-left">
            <h2 className="font-heading text-lg font-semibold text-[var(--perch-ink)]">
              Current Readiness: {workspace?.readinessScore ?? 0} / 100
            </h2>
            <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed">
              Readiness grows only from completed preparation milestones and verified interview
              practice.
            </p>
          </div>
        </div>
      }
      config={{
        heading: 'Progress',
        subcollections: PROGRESS_COLLECTIONS,
        collectionLabel: 'Readiness & Coaching Memory',
        title: 'No coaching notes saved yet',
        subtitle:
          'As you practice interviews and refine your applications, Perch will track recurring strengths, communication habits, and focus areas here.',
        urduLine: 'آپ کی مسلسل بہتری اور تیاری کا ریکارڈ یہاں محفوظ ہوگا',
        icon: <TrendingUp className="w-6 h-6" aria-hidden="true" />,
        primaryActionLabel: 'Back to Dashboard',
        targetPage: 'dashboard',
      }}
    />
  );
}
