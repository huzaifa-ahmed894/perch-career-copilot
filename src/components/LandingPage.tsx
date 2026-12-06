import { AlertCircle, ArrowRight, Moon, Sun } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { UrduText } from './UrduText';

const STEPS = [
  {
    number: '01.',
    title: 'Match roles that fit your reality',
    urduTitle: 'اپنی صلاحیت کے مطابق نوکریاں تلاش کریں',
    description:
      'Compare job requirements across Pakistan and remote teams against your actual skills, with honest fit notes and clear scam checks.',
  },
  {
    number: '02.',
    title: 'Build tailored application packs',
    urduTitle: 'ہر عہدے کے لیے موزوں درخواست تیار کریں',
    description:
      'Keep role-specific CVs and application notes organized in your private workspace. Nothing is ever marked Applied unless you submit it.',
  },
  {
    number: '03.',
    title: 'Practice bilingual interviews calmly',
    urduTitle: 'انگریزی، اردو یا رومن اردو میں مشق کریں',
    description:
      'Rehearse structured interviews in English, Urdu, or Roman Urdu and track steady readiness improvements over time.',
  },
];

export function LandingPage() {
  const { signInWithGoogle, isSigningIn, authError, clearAuthError } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen flex flex-col bg-[var(--perch-bg)] text-[var(--perch-ink)]">
      {/* 3-Zone Top Bar */}
      <header className="w-full border-b border-[var(--perch-border)] bg-[var(--perch-surface)]/80 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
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
              href="#bilingual"
              className="hover:text-[var(--perch-ink)] transition-colors whitespace-nowrap shrink-0"
            >
              Bilingual Prep
            </a>
            <a
              href="#privacy"
              className="hover:text-[var(--perch-ink)] transition-colors whitespace-nowrap shrink-0"
            >
              Privacy & Honesty
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={signInWithGoogle}
              disabled={isSigningIn}
              className="perch-btn px-5 py-2.5 text-sm font-semibold bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] focus-visible:ring-offset-2"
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
                  Career coach for Pakistani job seekers
                </p>
                <h1
                  className="font-heading font-bold tracking-tight text-[var(--perch-ink)] leading-[1.12]"
                  style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
                >
                  Prepare for your next role with calm, honest structure.
                </h1>
                <p className="text-base sm:text-lg text-[var(--perch-ink-muted)] leading-relaxed max-w-xl">
                  Perch helps you organize job matches, tailored applications, and mock interviews in
                  English, Urdu, and Roman Urdu — without guesswork or empty promises.
                </p>
                <div className="pt-1">
                  <UrduText className="text-lg sm:text-xl text-[var(--perch-ink)]">
                    چلو شروع کریں — اپنے کیریئر کی تیاری پرسکون اور منظم انداز میں کریں
                  </UrduText>
                </div>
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

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  disabled={isSigningIn}
                  className="perch-btn inline-flex items-center justify-center gap-3 px-7 py-3.5 bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-white text-base font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] focus-visible:ring-offset-2"
                >
                  <span>{isSigningIn ? 'Connecting with Google...' : 'Sign in with Google'}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <span className="text-sm text-[var(--perch-ink-muted)]">
                  Chalo shuru karein · Private workspace
                </span>
              </div>

              <div className="pt-4 border-t border-[var(--perch-border)] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs sm:text-sm text-[var(--perch-ink-muted)]">
                <span>English · Urdu · Roman Urdu</span>
                <span aria-hidden="true">/</span>
                <span>Private per-user storage</span>
                <span aria-hidden="true">/</span>
                <span>No fake status claims</span>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="relative w-full min-h-[300px] lg:min-h-[460px] rounded-[16px] overflow-hidden border border-[var(--perch-border)] bg-gradient-to-br from-[#0F1B2D] via-[#16243A] to-[#10B981]/30 shadow-[var(--perch-shadow)]">
                <img
                  src="/src/assets/images/hero_perch_workspace_1796581821922.webp"
                  alt="Calm sunlit study desk with a navy notebook, brass pen, ceramic mug, and green indoor plant"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* 3-Step Explanation */}
        <section
          id="how-it-works"
          className="border-t border-[var(--perch-border)] bg-[var(--perch-surface)]/55 py-16 lg:py-20"
        >
          <div className="max-w-6xl mx-auto px-6 space-y-10">
            <div className="max-w-2xl space-y-3">
              <p className="text-sm font-medium text-[#10B981]">Three steps · Aasan aur seedha</p>
              <h2
                className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-[var(--perch-ink)]"
                style={{ textWrap: 'balance' }}
              >
                Built for steady progress, one step at a time.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {STEPS.map((step) => (
                <article key={step.number} className="perch-card p-6 sm:p-7 flex flex-col gap-4">
                  <span className="font-heading text-sm font-bold text-[#F59E0B] tabular-nums">
                    {step.number}
                  </span>
                  <h3 className="font-heading text-lg font-semibold text-[var(--perch-ink)]">
                    {step.title}
                  </h3>
                  <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed flex-1">
                    {step.description}
                  </p>
                  <div className="pt-2 border-t border-[var(--perch-border)]">
                    <UrduText className="text-sm text-[var(--perch-ink)]">
                      {step.urduTitle}
                    </UrduText>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Bilingual & Privacy Principles */}
        <section id="bilingual" className="py-16 lg:py-20">
          <div className="max-w-6xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-3">
              <p className="text-sm font-medium text-[#10B981]">Grounded coaching</p>
              <h2
                className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-[var(--perch-ink)]"
                style={{ textWrap: 'balance' }}
              >
                Speak in the language you think best in.
              </h2>
              <p className="text-sm sm:text-base text-[var(--perch-ink-muted)] leading-relaxed">
                Whether you are preparing for a software role in Lahore, a remote product interview,
                or your first graduate trainee assessment, Perch respects your context and keeps
                your data strictly yours.
              </p>
            </div>

            <div id="privacy" className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="perch-card p-6 space-y-2.5">
                <h3 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
                  Private by architecture
                </h3>
                <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed">
                  Every document lives inside your personal workspace path and is protected by
                  authenticated database rules. Other users cannot read or list your records.
                </p>
              </div>
              <div className="perch-card p-6 space-y-2.5">
                <h3 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
                  Honest status & research
                </h3>
                <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed">
                  Applications are never labelled Applied unless you confirm them, and AI-assisted
                  company notes are always marked unverified for your review.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[var(--perch-border)] bg-[var(--perch-surface)]/50">
        <div className="max-w-6xl mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-[var(--perch-ink-muted)]">
          <div className="flex items-center gap-3">
            <span className="font-heading font-semibold text-[var(--perch-ink)]">Perch</span>
            <span aria-hidden="true">·</span>
            <span>English · Urdu · Roman Urdu</span>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="perch-btn inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-[var(--perch-border)] bg-[var(--perch-surface)] text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
            aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {resolvedTheme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-[#F59E0B]" aria-hidden="true" />
                <span>Light mode</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-[#0F1B2D]" aria-hidden="true" />
                <span>Dark mode</span>
              </>
            )}
          </button>
        </div>
      </footer>
    </div>
  );
}
