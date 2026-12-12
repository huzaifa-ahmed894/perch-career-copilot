import { Suspense, lazy } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';

const AppShell = lazy(() =>
  import('./components/AppShell').then((m) => ({ default: m.AppShell })),
);
const LandingPage = lazy(() =>
  import('./components/LandingPage').then((m) => ({ default: m.LandingPage })),
);

function RootFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--perch-bg)]">
      <div className="perch-card p-8 max-w-sm w-full space-y-4" aria-busy="true">
        <div className="h-6 w-24 rounded-lg bg-[var(--perch-surface-subtle)] animate-pulse" />
        <div className="h-4 w-full rounded-lg bg-[var(--perch-surface-subtle)] animate-pulse" />
        <div className="h-4 w-2/3 rounded-lg bg-[var(--perch-surface-subtle)] animate-pulse" />
      </div>
    </div>
  );
}

function AppRoot() {
  const { user, authReady } = useAuth();

  if (!authReady) {
    return <RootFallback />;
  }

  return (
    <Suspense fallback={<RootFallback />}>
      {user ? <AppShell /> : <LandingPage />}
    </Suspense>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <AppRoot />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
