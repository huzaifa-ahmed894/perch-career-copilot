import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  ensureUserWorkspace,
  getUserProfile,
  type UserProfileDoc,
  type UserWorkspaceDoc,
} from '../lib/collections';

interface AuthContextValue {
  user: User | null;
  workspace: UserWorkspaceDoc | null;
  profile: UserProfileDoc | null;
  profileLoaded: boolean;
  authReady: boolean;
  isSigningIn: boolean;
  authError: string | null;
  clearAuthError: () => void;
  refreshProfile: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function describeSignInError(err: unknown): string | null {
  const code = (err as { code?: unknown } | null)?.code;
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'The Google sign-in window was closed before you finished. Click sign in to try again.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in window. Allow pop-ups for this site, then try again.';
    case 'auth/unauthorized-domain':
      return `Google sign-in is not allowed on "${window.location.hostname}" yet. In Firebase Console, open Authentication > Settings > Authorized domains and add "${window.location.hostname}".`;
    case 'auth/operation-not-allowed':
      return 'Google sign-in is switched off. In Firebase Console, open Authentication > Sign-in method and enable Google.';
    case 'auth/network-request-failed':
      return 'Could not reach Google. Check your connection, VPN or ad blocker, then try again.';
    default:
      return `Sign-in could not be completed${typeof code === 'string' ? ` (${code})` : ''}. Please try again.`;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [workspace, setWorkspace] = useState<UserWorkspaceDoc | null>(null);
  const [profile, setProfile] = useState<UserProfileDoc | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadUserContext = useCallback(async (uid: string) => {
    const [ws, prof] = await Promise.all([
      ensureUserWorkspace(uid),
      getUserProfile(uid),
    ]);
    setWorkspace(ws);
    setProfile(prof);
    setProfileLoaded(true);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (!nextUser) {
        setUser(null);
        setWorkspace(null);
        setProfile(null);
        setProfileLoaded(false);
        setAuthReady(true);
        return;
      }

      setUser(nextUser);
      setProfileLoaded(false);
      try {
        await loadUserContext(nextUser.uid);
      } catch {
        setAuthError('Unable to prepare your private workspace. Please try again.');
        setProfileLoaded(true);
      } finally {
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, [loadUserContext]);

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    try {
      await loadUserContext(user.uid);
    } catch {
      setAuthError('Unable to refresh your profile right now. Please try again.');
    }
  }, [user, loadUserContext]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(describeSignInError(err));
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    try {
      await signOut(auth);
      setWorkspace(null);
      setProfile(null);
      setProfileLoaded(false);
    } catch {
      setAuthError('Unable to sign out right now. Please try again.');
    }
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        workspace,
        profile,
        profileLoaded,
        authReady,
        isSigningIn,
        authError,
        clearAuthError,
        refreshProfile,
        signInWithGoogle,
        signOutUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
