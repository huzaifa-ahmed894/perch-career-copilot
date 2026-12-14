/**
 * Live job search: provider requests and normalisation.
 * Listings come only from the providers; the AI may rank them but never creates them.
 */
import { isSafeHttpUrl, isValidEmailFormat, JOB_LIMITS } from './jobs.ts';

export type WorkMode = 'remote' | 'hybrid' | 'onsite' | 'unspecified';

/** Only reports what the post actually says. */
export function detectWorkMode(text: string): WorkMode {
  if (/\bhybrid\b/i.test(text)) return 'hybrid';
  if (/\b(on[- ]?site|in[- ]office|office[- ]based|work from office)\b/i.test(text)) return 'onsite';
  if (/\b(remote(ly)?|work from home|wfh)\b(?! sensing)/i.test(text) && !/\b(no|not)\s+remote\b/i.test(text)) {
    return 'remote';
  }
  return 'unspecified';
}

/** Job boards often return only an excerpt, which is too little to score reliably. */
export const SHORT_POST_CHARS = 500;

export function canScore(job: { description: string; requiredSkills: string[] }): boolean {
  return job.description.length >= SHORT_POST_CHARS && job.requiredSkills.length >= 3;
}

export interface LiveListing {
  id: string;
  title: string;
  company: string;
  location: string;
  description: string;
  url: string;
  email: string | null;
  salaryText: string | null;
  postedAt: string | null;
  publisher: string;
  /** The target role whose search found this listing. */
  searchedRole?: string;
  workMode?: WorkMode;
}

export interface LiveJob extends LiveListing {
  requiredSkills: string[];
  niceToHaveSkills: string[];
  gaps: string[];
  seniority: string;
  score: number;
  matchedSkills: string[];
  missingSkills: string[];
  reasons: string[];
  warnings: string[];
  /** Added to fill the list; not one of the AI's picks. */
  looser?: boolean;
}

export interface LiveSearchResponse {
  configured: boolean;
  jobs: LiveJob[];
  searchedAt: string;
  aiRanked: boolean;
  /** "Search again" presses left in the current window. */
  searchesLeft: number;
  /** When the presses refill (ISO), once one has been used. */
  resetAt: string | null;
  /** True when no unseen openings were left, so earlier ones are shown. */
  repeated: boolean;
}

export const JOBS_PER_SEARCH = 5;
export const SEARCHES_PER_WINDOW = 3;
export const SEARCH_WINDOW_MS = 3 * 60 * 60 * 1000;

export interface SearchKeys {
  jooble?: string;
  rapidApi?: string;
}

const MAX_AGE_DAYS = 45;

export function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function extractEmail(text: string): string | null {
  const found = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [];
  return (
    found.find((e) => isValidEmailFormat(e) && !/^(no-?reply|donotreply)@|@example\./i.test(e)) ??
    null
  );
}

function toListing(raw: {
  title: unknown;
  company: unknown;
  location: unknown;
  description: unknown;
  url: unknown;
  salary: unknown;
  posted: unknown;
  publisher: unknown;
  remote?: unknown;
}): LiveListing | null {
  const title = cleanText(raw.title, JOB_LIMITS.TITLE_MAX);
  const url = typeof raw.url === 'string' ? raw.url.trim() : '';
  if (!title || !isSafeHttpUrl(url)) return null;
  const description = cleanText(raw.description, 5000);
  const posted = typeof raw.posted === 'string' ? new Date(raw.posted) : null;
  const postedOk = posted && !Number.isNaN(posted.getTime()) ? posted : null;
  if (postedOk && Date.now() - postedOk.getTime() > MAX_AGE_DAYS * 86_400_000) return null;
  return {
    id: url,
    title,
    company: cleanText(raw.company, JOB_LIMITS.COMPANY_MAX) || 'Company not named',
    location: cleanText(raw.location, JOB_LIMITS.LOCATION_MAX),
    description,
    url,
    email: extractEmail(description),
    salaryText: cleanText(raw.salary, JOB_LIMITS.SALARY_TEXT_MAX) || null,
    postedAt: postedOk ? postedOk.toISOString() : null,
    publisher: cleanText(raw.publisher, 60) || 'Job board',
    workMode: raw.remote === true ? 'remote' : detectWorkMode(`${title} ${cleanText(raw.location, 120)} ${description}`),
  };
}

type Fetcher = typeof fetch;
type Rec = Record<string, unknown>;

async function searchJooble(
  key: string,
  role: string,
  location: string,
  page: number,
  fetcher: Fetcher,
): Promise<LiveListing[]> {
  const res = await fetcher(`https://pk.jooble.org/api/${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ keywords: role, location, page }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`Jooble HTTP ${res.status}`);
  const data = (await res.json()) as { jobs?: Rec[] };
  return (data.jobs ?? []).flatMap((j) => {
    const item = toListing({
      title: j.title,
      company: j.company,
      location: j.location,
      description: j.snippet,
      url: j.link,
      salary: j.salary,
      posted: j.updated,
      publisher: j.source,
    });
    return item ? [item] : [];
  });
}

async function searchJSearch(
  key: string,
  role: string,
  location: string,
  page: number,
  fetcher: Fetcher,
): Promise<LiveListing[]> {
  const params = new URLSearchParams({
    query: `${role} jobs in ${location}`,
    country: 'pk',
    date_posted: 'month',
    page: String(page),
  });
  const call = (path: string) =>
    fetcher(`https://jsearch.p.rapidapi.com/${path}?${params}`, {
      headers: { 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': 'jsearch.p.rapidapi.com' },
      signal: AbortSignal.timeout(15_000),
    });
  let res = await call('search-v2');
  if (res.status === 404) res = await call('search');
  if (!res.ok) throw new Error(`JSearch HTTP ${res.status}`);
  const body = (await res.json()) as { data?: Rec[] | { jobs?: Rec[] } };
  const rows = Array.isArray(body.data) ? body.data : (body.data?.jobs ?? []);
  return rows.flatMap((j) => {
    const item = toListing({
      title: j.job_title,
      company: j.employer_name,
      location: [j.job_city, j.job_state, j.job_country].filter(Boolean).join(', '),
      description: j.job_description,
      url: j.job_apply_link,
      salary: j.job_salary_string ?? j.job_salary,
      posted: j.job_posted_at_datetime_utc,
      publisher: j.job_publisher,
      remote: j.job_is_remote,
    });
    return item ? [item] : [];
  });
}

export function dedupeListings(listings: LiveListing[]): LiveListing[] {
  const seen = new Set<string>();
  return listings.filter((l) => {
    const keys = [l.url, `${l.title}|${l.company}`.toLowerCase()];
    if (keys.some((k) => seen.has(k))) return false;
    keys.forEach((k) => seen.add(k));
    return true;
  });
}

/** Cheap relevance ordering, used to pick which listings the AI sees. */
export function relevance(listing: LiveListing, role: string, skills: string[]): number {
  const title = listing.title.toLowerCase();
  const text = `${title} ${listing.description.toLowerCase()}`;
  const roleWords = role.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
  return (
    roleWords.filter((w) => title.includes(w)).length * 3 +
    skills.filter((s) => s.length > 1 && text.includes(s.toLowerCase())).length
  );
}

/** Searches every target role. Each listing remembers which role found it. */
export async function fetchListings(
  keys: SearchKeys,
  roles: string[],
  city: string,
  page = 1,
  fetcher: Fetcher = fetch,
): Promise<LiveListing[]> {
  let succeeded = 0;
  const run = async (role: string, location: string) => {
    const calls: Promise<LiveListing[]>[] = [];
    if (keys.rapidApi) calls.push(searchJSearch(keys.rapidApi, role, location, page, fetcher));
    if (keys.jooble) calls.push(searchJooble(keys.jooble, role, location, page, fetcher));
    const results = await Promise.allSettled(calls);
    return results.flatMap((r) => {
      if (r.status === 'fulfilled') {
        succeeded += 1;
        return r.value.map((l) => ({ ...l, searchedRole: role }));
      }
      console.warn('[job-search]', r.reason instanceof Error ? r.reason.message : 'failed');
      return [];
    });
  };

  const perRole = await Promise.all(
    roles.map(async (role) => {
      const local = await run(role, city ? `${city}, Pakistan` : 'Pakistan');
      // Few results in the user's city: widen this role to the whole country.
      return city && local.length < JOBS_PER_SEARCH
        ? [...local, ...(await run(role, 'Pakistan'))]
        : local;
    }),
  );
  if (succeeded === 0) throw new Error('All job search providers failed.');

  // Interleave roles so no single role crowds out the others.
  const mixed: LiveListing[] = [];
  const longest = Math.max(0, ...perRole.map((l) => l.length));
  for (let i = 0; i < longest; i++) {
    for (const list of perRole) if (list[i]) mixed.push(list[i]);
  }
  return dedupeListings(mixed);
}

/**
 * Takes up to `count` items from a best-first list, taking roles in turn so
 * every role with results is represented.
 */
export function pickAcrossRoles<T extends { searchedRole?: string }>(
  ordered: T[],
  roles: string[],
  count = JOBS_PER_SEARCH,
): T[] {
  const queues = roles.map((role) => ordered.filter((l) => l.searchedRole === role));
  const picked: T[] = [];
  while (picked.length < count && queues.some((q) => q.length > 0)) {
    for (const q of queues) {
      const next = q.shift();
      if (next && picked.length < count) picked.push(next);
    }
  }
  return picked;
}
