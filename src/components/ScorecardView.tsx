import { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type { InterviewLanguage } from '../shared/interview';
import {
  SCORECARD_CATEGORY_META,
  type StoredScorecard,
} from '../shared/scorecard';

export interface ScorecardViewProps {
  jobTitle: string;
  company: string;
  language: InterviewLanguage;
  status: 'generating' | 'ok' | 'error';
  scorecard?: StoredScorecard | null;
  errorMessage?: string | null;
  onRetry?: () => void;
  onPracticeAgain?: () => void;
  onBack?: () => void;
}

function PracticeScoreRing({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const size = 136;
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Practice score ${clamped} out of 100`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--perch-border)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={clamped >= 70 ? 'var(--perch-accent)' : 'var(--perch-warn)'}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-heading text-3xl font-bold text-[var(--perch-ink)] tabular-nums leading-none">
          {clamped}
        </span>
        <span className="text-[11px] font-medium text-[var(--perch-ink-muted)] mt-1">
          Practice score
        </span>
      </div>
    </div>
  );
}

export function ScorecardView({
  jobTitle,
  company,
  status,
  scorecard,
  errorMessage,
  onRetry,
  onPracticeAgain,
  onBack,
}: ScorecardViewProps) {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const handleCopy = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIndex(idx);
      window.setTimeout(() => {
        setCopiedIndex((prev) => (prev === idx ? null : prev));
      }, 2000);
    } catch {
      // Clipboard unavailable in restricted browser frame
    }
  };

  if (status === 'generating') {
    return (
      <section className="perch-card p-8 sm:p-10 text-center space-y-5" aria-busy="true">
        <div className="w-14 h-14 mx-auto rounded-full bg-[var(--perch-accent)]/12 text-[var(--perch-accent)] flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
        </div>
        <div className="space-y-1.5 max-w-md mx-auto">
          <h2 className="font-heading text-xl font-bold text-[var(--perch-ink)]">
            Building your practice scorecard...
          </h2>
          <p className="text-sm text-[var(--perch-ink-muted)]">
            Your transcript is safely saved. Reviewing your answers for {jobTitle} and preparing
            stronger phrasing where needed.
          </p>
        </div>
      </section>
    );
  }

  if (status === 'error' || !scorecard) {
    return (
      <section className="perch-card p-7 sm:p-8 space-y-5 border-[var(--perch-danger)]/35">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-6 h-6 text-[var(--perch-danger)] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1.5">
            <h2 className="font-heading text-lg font-bold text-[var(--perch-ink)]">
              Scorecard could not be generated right now
            </h2>
            <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed">
              {errorMessage ??
                'Your interview transcript is safely saved. Please retry generating your scorecard.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="perch-btn inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold perch-primary  cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Retry scorecard</span>
            </button>
          )}
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="perch-btn inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-[var(--perch-border)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to Interviews</span>
            </button>
          )}
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Practice Score Ring + Category Breakdown */}
      <section className="perch-card overflow-hidden">
        <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6 border-b border-[var(--perch-border)]">
          <div className="space-y-2 min-w-0">
            <p className="text-xs font-semibold text-[var(--perch-accent)]">
              AI practice scorecard · Advisory only
            </p>
            <h2 className="font-heading text-xl sm:text-2xl font-bold text-[var(--perch-ink)]">
              {jobTitle}
            </h2>
            <p className="text-sm text-[var(--perch-ink-muted)]">{company}</p>
            <p className="text-xs text-[var(--perch-ink-muted)] leading-relaxed max-w-xl">
              These scores evaluate answer structure, concrete evidence, and clarity for practice
              purposes only.
            </p>
          </div>

          <div className="flex justify-center sm:justify-end">
            <PracticeScoreRing score={scorecard.overall} />
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-4">
          <h3 className="font-heading text-sm font-semibold text-[var(--perch-ink)]">
            Category breakdown
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5">
            {scorecard.categories.map((cat) => {
              const meta = SCORECARD_CATEGORY_META[cat.id];
              const pct = Math.max(0, Math.min(100, Math.round((cat.score / 5) * 100)));
              return (
                <div key={cat.id} className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-medium text-[var(--perch-ink)]">
                      {meta.label}
                      <span className="text-xs font-normal text-[var(--perch-ink-muted)] ml-1.5 tabular-nums">
                        ({meta.weightPercent}%)
                      </span>
                    </span>
                    <span className="font-heading font-bold text-[var(--perch-accent)] tabular-nums shrink-0">
                      {cat.score} / 5
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--perch-surface-subtle)] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        cat.score >= 4 ? 'perch-primary' : 'bg-[var(--perch-warn)]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="text-xs text-[var(--perch-ink-muted)] leading-relaxed">
                    {cat.comment}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Strengths */}
      <section className="perch-card p-6 sm:p-7 space-y-3.5">
        <h3 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
          What worked well
        </h3>
        <ul className="space-y-2.5">
          {scorecard.strengths.map((item, idx) => (
            <li
              key={idx}
              className="flex items-start gap-2.5 text-sm text-[var(--perch-ink)] leading-relaxed"
            >
              <CheckCircle2 className="w-4 h-4 text-[var(--perch-accent)] shrink-0 mt-1" aria-hidden="true" />
              <span className="min-w-0 flex-1">{item}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* Weak Answers & Rewritten Coaching */}
      {scorecard.weakAnswers.length > 0 && (
        <section className="perch-card overflow-hidden">
          <div className="px-6 py-5 border-b border-[var(--perch-border)] space-y-1">
            <h3 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
              Weak-answer coaching ({scorecard.weakAnswers.length})
            </h3>
            <p className="text-xs text-[var(--perch-ink-muted)]">
              Quotes come directly from your session. Bracketed placeholders like{' '}
              <code className="font-mono text-[11px]">[add your real result]</code> mark spots to
              replace with your own numbers.
            </p>
          </div>

          <div className="divide-y divide-[var(--perch-border)]">
            {scorecard.weakAnswers.map((item, idx) => {
              const copied = copiedIndex === idx;
              return (
                <article key={idx} className="p-6 space-y-4">
                  <span className="text-xs font-semibold text-[var(--perch-warn)] tabular-nums block">
                    Question {item.questionIndex}
                  </span>

                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-[var(--perch-ink-muted)]">You said</p>
                    <blockquote className="rounded-lg bg-[var(--perch-surface-subtle)]/55 border border-[var(--perch-border)] px-3.5 py-2.5 text-sm text-[var(--perch-ink)] italic leading-relaxed">
                      {item.quote}
                    </blockquote>
                  </div>

                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[var(--perch-ink-muted)]">
                      Why it was weak
                    </p>
                    <p className="text-sm text-[var(--perch-ink)] leading-relaxed">
                      {item.whyWeak}
                    </p>
                  </div>

                  <div className="p-4 rounded-lg border border-[var(--perch-accent)]/30 bg-[var(--perch-accent)]/[0.06] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[var(--perch-accent)]">
                        Try saying it like this
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleCopy(item.strongerAnswer, idx)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--perch-accent)] hover:underline cursor-pointer"
                      >
                        {copied ? (
                          <>
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Copy answer</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-sm text-[var(--perch-ink)] leading-relaxed">
                      {item.strongerAnswer}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Practice Next */}
      <section className="perch-card p-6 sm:p-7 space-y-4">
        <h3 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
          Practice next
        </h3>
        <ol className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {scorecard.practiceNext.map((habit, idx) => (
            <li
              key={idx}
              className="text-sm text-[var(--perch-ink)] leading-relaxed flex items-start gap-2.5"
            >
              <span className="font-heading text-xs font-bold text-[var(--perch-warn)] mt-0.5 tabular-nums shrink-0">
                0{idx + 1}.
              </span>
              <span className="min-w-0 flex-1">{habit}</span>
            </li>
          ))}
        </ol>
      </section>

      {/* Bottom Actions */}
      {(onPracticeAgain || onBack) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="perch-btn inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-[var(--perch-border)] bg-[var(--perch-surface)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to Interviews</span>
            </button>
          )}
          {onPracticeAgain && (
            <button
              type="button"
              onClick={onPracticeAgain}
              className="perch-btn inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold perch-primary  cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Practise again</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
