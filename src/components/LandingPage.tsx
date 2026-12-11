import { AlertCircle, ArrowRight, Moon, Sun } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const STEPS = [
  {
    number: '01.',
    title: 'Job Fit & Scam Check',
    description:
      'Compare any job posting against your CV for a deterministic skill-match breakdown, clear gap notes, and automated scam-signal detection.',
  },
  {
    number: '02.',
    title: 'Live Mock Interviews',
    description:
      'Practice structured 8-question voice or text interviews with Ayesha tailored to the exact role, with live turn-by-turn transcripts.',
  },
  {
    number: '03.',
    title: 'Scorecard & Answer Coaching',
    description:
      'Review weighted rubric scores across five skills, inspect verbatim quotes from brief answers, and copy stronger ways to phrase them.',
  },
];

export function LandingPage() {
  const { signInWithGoogle, isSigningIn, authError, clearAuthError } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen flex flex-col bg-[var(--perch-bg)] text-[var(--perch-ink)]">
      {/* 3-Zone Top Bar */}
      <header className="w-full border-b border-[var(--perch-border)] bg-[var(--perch-surface)]/90 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-heading text-xl font-bold tracking-tight text-[var(--perch-ink)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] rounded-lg"
          >
            Perch
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--perch-ink-muted)]"
          >
            <a
              href="#how-it-works"
              className="hover:text-[var(--perch-ink)] transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#approach"
              className="hover:text-[var(--perch-ink)] transition-colors whitespace-nowrap shrink-0"
            >
              Coaching
            </a>
            <a
              href="#privacy"
              className="hover:text-[var(--perch-ink)] transition-colors whitespace-nowrap shrink-0"
            >
              Privacy
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={signInWithGoogle}
              disabled={isSigningIn}
              className="perch-btn px-5 py-2 text-sm font-semibold bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] focus-visible:ring-offset-2"
            >
              {isSigningIn ? 'Signing in...' : 'Sign in'}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="max-w-6xl mx-auto px-6 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="space-y-4">
                <p className="text-sm font-medium text-[#10B981]">
                  Structured interview preparation
                </p>
                <h1
                  className="font-heading font-bold tracking-tight text-[var(--perch-ink)] leading-[1.1]"
                  style={{ fontSize: 'clamp(2.25rem, 4vw, 3.35rem)', textWrap: 'balance' }}
                >
                  Prepare for your next role with calm, honest structure.
                </h1>
                <p className="text-base sm:text-lg text-[var(--perch-ink-muted)] leading-relaxed max-w-xl">
                  Check how your CV matches real postings, catch job scams before applying,
                  practice live voice interviews with Ayesha, and refine weak answers with concrete
                  coaching.
                </p>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="perch-card p-4 border-[#EF4444]/40 bg-[#EF4444]/8 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    <AlertCircle
                      className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <p className="text-sm text-[var(--perch-ink)]">{authError}</p>
                  </div>
                  <button
                    type="button"
                    onClick={clearAuthError}
                    className="text-xs font-medium text-[var(--perch-ink-muted)] hover:text-[var(--perch-ink)] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  disabled={isSigningIn}
                  className="perch-btn inline-flex items-center justify-center gap-2.5 px-7 py-3.5 bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-white text-sm sm:text-base font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] focus-visible:ring-offset-2"
                >
                  <span>{isSigningIn ? 'Connecting with Google...' : 'Sign in with Google'}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <span className="text-sm text-[var(--perch-ink-muted)]">
                  Private personal workspace
                </span>
              </div>

              <div className="pt-4 border-t border-[var(--perch-border)] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs sm:text-sm text-[var(--perch-ink-muted)]">
                <span>Deterministic job matching</span>
                <span aria-hidden="true">·</span>
                <span>Scam protection</span>
                <span aria-hidden="true">·</span>
                <span>Voice &amp; text mock interviews</span>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="relative w-full min-h-[300px] lg:min-h-[440px] rounded-[12px] overflow-hidden border border-[var(--perch-border)] bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#10B981]/25">
                <img
                  src="/src/assets/images/hero_perch_workspace_1796581821922.webp"
                  alt="Calm sunlit study desk with a navy notebook, pen, ceramic mug, and indoor plant"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* 3-Step Workflow */}
        <section
          id="how-it-works"
          className="border-t border-[var(--perch-border)] bg-[var(--perch-surface)] py-16 lg:py-20"
        >
          <div className="max-w-6xl mx-auto px-6 space-y-10">
            <div className="max-w-2xl space-y-2.5">
              <p className="text-sm font-medium text-[#10B981]">Workflow</p>
              <h2
                className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-[var(--perch-ink)]"
                style={{ textWrap: 'balance' }}
              >
                Built for steady progress, one step at a time.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {STEPS.map((step) => (
                <article
                  key={step.number}
                  className="rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)]/50 p-6 sm:p-7 flex flex-col gap-3.5"
                >
                  <span className="font-heading text-sm font-bold text-[#D97706] tabular-nums">
                    {step.number}
                  </span>
                  <h3 className="font-heading text-lg font-semibold text-[var(--perch-ink)]">
                    {step.title}
                  </h3>
                  <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed">
                    {step.description}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Coaching & Privacy Principles */}
        <section id="approach" className="py-16 lg:py-20 border-t border-[var(--perch-border)]">
          <div className="max-w-6xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-3">
              <p className="text-sm font-medium text-[#10B981]">Grounded feedback</p>
              <h2
                className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-[var(--perch-ink)]"
                style={{ textWrap: 'balance' }}
              >
                Practice with honest evaluation, not generic praise.
              </h2>
              <p className="text-sm sm:text-base text-[var(--perch-ink-muted)] leading-relaxed">
                Every score is tied directly to what you said in your interview, your saved CV, and
                the requirements of the role you are targeting.
              </p>
            </div>

            <div id="privacy" className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="perch-card p-6 space-y-2.5">
                <h3 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
                  Private by architecture
                </h3>
                <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed">
                  Your CVs, job posts, transcripts, and scorecards live inside your private account
                  path protected by authenticated database rules.
                </p>
              </div>
              <div className="perch-card p-6 space-y-2.5">
                <h3 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
                  Advisory practice metrics
                </h3>
                <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed">
                  Job matches use transparent skill overlap math, scam checks warn before you share
                  personal details, and scorecards focus strictly on answer craft.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[var(--perch-border)] bg-[var(--perch-surface)]">
        <div className="max-w-6xl mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-[var(--perch-ink-muted)]">
          <div className="flex items-center gap-3">
            <span className="font-heading font-semibold text-[var(--perch-ink)]">Perch</span>
            <span aria-hidden="true">·</span>
            <span>Career preparation workspace</span>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="perch-btn inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-[var(--perch-border)] bg-[var(--perch-bg)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
            aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {resolvedTheme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-[#F59E0B]" aria-hidden="true" />
                <span>Light mode</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-[#0F172A]" aria-hidden="true" />
                <span>Dark mode</span>
              </>
            )}
          </button>
        </div>
      </footer>
    </div>
  );
}
