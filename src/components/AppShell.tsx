import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  ChevronDown,
  Home,
  LogOut,
  Mic,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  APP_NAV_ITEMS,
  MOBILE_NAV_ITEMS,
  type AppPageId,
} from '../types/navigation';
import { PageSkeleton } from './EmptyStatePanel';
import { OnboardingFlow } from './OnboardingFlow';

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const JobsPage = lazy(() =>
  import('./pages/JobsPage').then((m) => ({ default: m.JobsPage })),
);
const InterviewsPage = lazy(() =>
  import('./pages/InterviewsPage').then((m) => ({ default: m.InterviewsPage })),
);
const ScamCheckPage = lazy(() =>
  import('./pages/ScamCheckPage').then((m) => ({ default: m.ScamCheckPage })),
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);

const NAV_ICONS: Record<AppPageId, React.ReactNode> = {
  dashboard: <Home className="w-4 h-4 shrink-0" aria-hidden="true" />,
  jobs: <Briefcase className="w-4 h-4 shrink-0" aria-hidden="true" />,
  interviews: <Mic className="w-4 h-4 shrink-0" aria-hidden="true" />,
  'scam-check': <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />,
  profile: <UserIcon className="w-4 h-4 shrink-0" aria-hidden="true" />,
};

function getInitials(displayName: string | null | undefined): string {
  if (!displayName) return 'P';
  const parts = displayName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

export function AppShell() {
  const { user, profile, profileLoaded, signOutUser } = useAuth();
  const { resolvedTheme, isSystemDefault, toggleTheme, useSystemTheme } = useTheme();
  const [activePage, setActivePage] = useState<AppPageId>('dashboard');
  const [menuOpen, setMenuOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const needsOnboarding = profileLoaded && !profile;
  const currentNav = APP_NAV_ITEMS.find((item) => item.id === activePage) ?? APP_NAV_ITEMS[0];
  const displayName = user?.displayName ?? 'Perch Member';
  const initials = getInitials(user?.displayName);

  const renderPage = () => {
    if (!profileLoaded) {
      return <PageSkeleton />;
    }
    if (needsOnboarding) {
      return <OnboardingFlow />;
    }
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage onNavigate={setActivePage} />;
      case 'jobs':
        return <JobsPage onNavigate={setActivePage} />;
      case 'interviews':
        return <InterviewsPage onNavigate={setActivePage} />;
      case 'scam-check':
        return <ScamCheckPage onNavigate={setActivePage} />;
      case 'profile':
        return <ProfilePage />;
    }
  };

  return (
    <div className="min-h-screen flex bg-[var(--perch-bg)] text-[var(--perch-ink)]">
      {/* Desktop Left Sidebar */}
      {!needsOnboarding && (
        <aside className="hidden md:flex md:w-60 md:flex-col md:shrink-0 border-r border-[var(--perch-border)] bg-[var(--perch-surface)]">
          <div className="h-16 px-5 flex items-center border-b border-[var(--perch-border)]">
            <button
              type="button"
              onClick={() => setActivePage('dashboard')}
              className="font-heading text-lg font-bold tracking-tight text-[var(--perch-ink)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] rounded-lg"
            >
              Perch
            </button>
          </div>

          <nav aria-label="Workspace navigation" className="flex-1 p-3.5 space-y-1">
            {APP_NAV_ITEMS.map((item) => {
              const isActive = item.id === activePage;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActivePage(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`perch-btn w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] ${
                    isActive
                      ? 'bg-[#10B981]/12 text-[#10B981] font-semibold'
                      : 'text-[var(--perch-ink-muted)] hover:text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)]'
                  }`}
                >
                  {NAV_ICONS[item.id]}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-[var(--perch-border)] bg-[var(--perch-surface)] flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`${needsOnboarding ? '' : 'md:hidden'} font-heading text-lg font-bold tracking-tight text-[var(--perch-ink)] whitespace-nowrap shrink-0`}
            >
              Perch
            </span>
            <span
              className={`${needsOnboarding ? '' : 'md:hidden'} text-[var(--perch-ink-muted)]`}
              aria-hidden="true"
            >
              /
            </span>
            <span className="font-heading text-sm sm:text-base font-semibold text-[var(--perch-ink)] truncate">
              {needsOnboarding ? 'Getting Started' : currentNav.label}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
              title={
                isSystemDefault
                  ? `Theme: System (${resolvedTheme})`
                  : `Theme: ${resolvedTheme} (saved)`
              }
              className="perch-btn w-9 h-9 inline-flex items-center justify-center border border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)] text-[var(--perch-ink)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="w-4 h-4 text-[#F59E0B]" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4 text-[#0F172A]" aria-hidden="true" />
              )}
            </button>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label="Account menu"
                className="perch-btn flex items-center gap-2 pl-1.5 pr-3 py-1.5 border border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
              >
                {user?.photoURL && !avatarFailed ? (
                  <img
                    src={user.photoURL}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="w-6 h-6 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-[#10B981]/15 text-[#10B981] font-heading text-xs font-bold flex items-center justify-center shrink-0">
                    {initials}
                  </span>
                )}
                <span className="hidden sm:inline text-sm font-medium text-[var(--perch-ink)] max-w-[140px] truncate">
                  {displayName}
                </span>
                <ChevronDown
                  className="w-4 h-4 text-[var(--perch-ink-muted)] shrink-0"
                  aria-hidden="true"
                />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="perch-card shadow-lg absolute right-0 mt-2 w-56 p-1.5 z-40 space-y-1"
                >
                  <div className="px-3 py-2 border-b border-[var(--perch-border)]">
                    <p className="text-sm font-semibold text-[var(--perch-ink)] truncate">
                      {displayName}
                    </p>
                    <p className="text-xs text-[var(--perch-ink-muted)]">Personal workspace</p>
                  </div>

                  {!needsOnboarding && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setActivePage('profile');
                        setMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)] rounded-lg cursor-pointer"
                    >
                      <UserIcon
                        className="w-4 h-4 text-[var(--perch-ink-muted)]"
                        aria-hidden="true"
                      />
                      <span>Profile &amp; CVs</span>
                    </button>
                  )}

                  {!isSystemDefault && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        useSystemTheme();
                        setMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-[var(--perch-ink)] hover:bg-[var(--perch-surface-subtle)] rounded-lg cursor-pointer"
                    >
                      <Monitor className="w-4 h-4 text-[var(--perch-ink-muted)]" aria-hidden="true" />
                      <span>Use system theme</span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      void signOutUser();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium text-[#EF4444] hover:bg-[#EF4444]/10 rounded-lg cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 md:pb-10 max-w-6xl w-full mx-auto">
          <Suspense fallback={<PageSkeleton />}>{renderPage()}</Suspense>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      {!needsOnboarding && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-[var(--perch-surface)] border-t border-[var(--perch-border)] grid grid-cols-5"
        >
          {MOBILE_NAV_ITEMS.map((item) => {
            const isActive = item.id === activePage;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActivePage(item.id)}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] px-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#10B981] ${
                  isActive
                    ? 'text-[#10B981] font-semibold'
                    : 'text-[var(--perch-ink-muted)] hover:text-[var(--perch-ink)]'
                }`}
              >
                {NAV_ICONS[item.id]}
                <span className="text-[11px] leading-none whitespace-nowrap truncate max-w-full">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
