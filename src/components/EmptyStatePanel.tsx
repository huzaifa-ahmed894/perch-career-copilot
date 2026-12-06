import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { UrduText } from './UrduText';

interface EmptyStatePanelProps {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  urduLine?: string;
  collectionLabel: string;
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
}

export function PageSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading workspace section">
      <div className="perch-card p-8 space-y-5">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-[16px] bg-[var(--perch-surface-subtle)] animate-pulse" />
          <div className="space-y-2.5 flex-1">
            <div className="h-5 w-48 rounded-lg bg-[var(--perch-surface-subtle)] animate-pulse" />
            <div className="h-4 w-72 max-w-full rounded-lg bg-[var(--perch-surface-subtle)] animate-pulse" />
          </div>
        </div>
        <div className="space-y-2.5 pt-2">
          <div className="h-4 w-full rounded-lg bg-[var(--perch-surface-subtle)] animate-pulse" />
          <div className="h-4 w-5/6 rounded-lg bg-[var(--perch-surface-subtle)] animate-pulse" />
        </div>
        <div className="h-11 w-44 rounded-[16px] bg-[var(--perch-surface-subtle)] animate-pulse" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="perch-card p-6 space-y-3">
          <div className="h-4 w-32 rounded-lg bg-[var(--perch-surface-subtle)] animate-pulse" />
          <div className="h-4 w-full rounded-lg bg-[var(--perch-surface-subtle)] animate-pulse" />
          <div className="h-4 w-2/3 rounded-lg bg-[var(--perch-surface-subtle)] animate-pulse" />
        </div>
        <div className="perch-card p-6 space-y-3">
          <div className="h-4 w-32 rounded-lg bg-[var(--perch-surface-subtle)] animate-pulse" />
          <div className="h-4 w-full rounded-lg bg-[var(--perch-surface-subtle)] animate-pulse" />
          <div className="h-4 w-2/3 rounded-lg bg-[var(--perch-surface-subtle)] animate-pulse" />
        </div>
      </div>
    </div>
  );
}

export function EmptyStatePanel({
  icon,
  title,
  subtitle,
  urduLine,
  collectionLabel,
  loading,
  error,
  onRetry,
  primaryActionLabel,
  onPrimaryAction,
}: EmptyStatePanelProps) {
  if (loading) {
    return <PageSkeleton />;
  }

  if (error) {
    return (
      <div role="alert" className="perch-card p-8 max-w-2xl space-y-4 border-[#EF4444]/40">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="font-heading text-lg font-semibold text-[var(--perch-ink)]">
              Could not load this section
            </h2>
            <p className="text-sm text-[var(--perch-ink-muted)]">{error}</p>
          </div>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="perch-btn inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#10B981] hover:bg-[#059669] text-white cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Try again</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="perch-card p-8 sm:p-10 max-w-3xl space-y-6">
      <div className="flex items-start gap-4">
        <div className="w-12 h-12 rounded-[16px] bg-[#10B981]/12 text-[#10B981] flex items-center justify-center shrink-0">
          {icon}
        </div>
        <div className="space-y-2">
          <p className="text-xs font-medium text-[var(--perch-ink-muted)]">{collectionLabel}</p>
          <h2 className="font-heading text-xl sm:text-2xl font-bold text-[var(--perch-ink)]">
            {title}
          </h2>
        </div>
      </div>

      <p className="text-sm sm:text-base text-[var(--perch-ink-muted)] leading-relaxed max-w-2xl">
        {subtitle}
      </p>

      {urduLine && (
        <div className="pt-2 border-t border-[var(--perch-border)]">
          <UrduText className="text-base text-[var(--perch-ink)]">{urduLine}</UrduText>
        </div>
      )}

      {primaryActionLabel && onPrimaryAction && (
        <div className="pt-1">
          <button
            type="button"
            onClick={onPrimaryAction}
            className="perch-btn px-6 py-3 text-sm font-semibold bg-[#10B981] hover:bg-[#059669] text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] focus-visible:ring-offset-2"
          >
            {primaryActionLabel}
          </button>
        </div>
      )}
    </div>
  );
}
