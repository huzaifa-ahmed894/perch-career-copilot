export type AppPageId = 'dashboard' | 'jobs' | 'interviews' | 'scam-check' | 'agent' | 'profile';

export interface NavItem {
  id: AppPageId;
  label: string;
  mobileLabel: string;
}

export const APP_NAV_ITEMS: readonly NavItem[] = [
  { id: 'dashboard', label: 'Home', mobileLabel: 'Home' },
  { id: 'jobs', label: 'Jobs', mobileLabel: 'Jobs' },
  { id: 'interviews', label: 'Interviews', mobileLabel: 'Interviews' },
  { id: 'scam-check', label: 'Scam Check', mobileLabel: 'Scam' },
  { id: 'agent', label: 'Chat with agent', mobileLabel: 'Agent' },
  { id: 'profile', label: 'Profile', mobileLabel: 'Profile' },
] as const;

export const MOBILE_NAV_ITEMS: readonly NavItem[] = APP_NAV_ITEMS;
