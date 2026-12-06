export type AppPageId =
  | 'dashboard'
  | 'jobs'
  | 'interviews'
  | 'roadmap'
  | 'scam-check'
  | 'progress';

export interface NavItem {
  id: AppPageId;
  label: string;
  mobileLabel: string;
}

export const APP_NAV_ITEMS: readonly NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Home' },
  { id: 'jobs', label: 'Jobs', mobileLabel: 'Jobs' },
  { id: 'interviews', label: 'Interviews', mobileLabel: 'Interview' },
  { id: 'roadmap', label: 'Roadmap', mobileLabel: 'Roadmap' },
  { id: 'scam-check', label: 'Scam Check', mobileLabel: 'Scam' },
  { id: 'progress', label: 'Progress', mobileLabel: 'Progress' },
] as const;
