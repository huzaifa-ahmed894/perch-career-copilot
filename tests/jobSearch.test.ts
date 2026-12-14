import { describe, expect, it } from 'vitest';
import { extractEmail, fetchListings, pickAcrossRoles, detectWorkMode } from '../src/shared/jobSearch';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('live job search', () => {
  it('normalises providers, drops unsafe or stale rows and duplicates', async () => {
    const fetcher = (async (url: string) =>
      url.includes('jooble')
        ? json({
            jobs: [
              { title: '<b>React</b> Developer', company: 'A', link: 'https://x.pk/1', snippet: 'Email hr@acme.pk', updated: new Date().toISOString() },
              { title: 'Bad', company: 'B', link: 'javascript:alert(1)' },
              { title: 'Old', company: 'C', link: 'https://x.pk/3', updated: '2020-01-01' },
            ],
          })
        : json({ data: { jobs: [{ job_title: 'React Developer', employer_name: 'A', job_apply_link: 'https://y.pk/9' }] } })) as typeof fetch;
    const out = await fetchListings({ jooble: 'k', rapidApi: 'r' }, ['React Developer'], '', 1, fetcher);
    expect(out).toHaveLength(1);
  });

  it('keeps one provider working when the other fails, and throws when all fail', async () => {
    const fetcher = (async (url: string) =>
      url.includes('jooble') ? json({}, 403) : json({ data: [{ job_title: 'Dev', job_apply_link: 'https://y.pk/1' }] })) as typeof fetch;
    expect(await fetchListings({ jooble: 'k', rapidApi: 'r' }, ['Dev'], 'Lahore', 1, fetcher)).toHaveLength(1);
    await expect(fetchListings({ jooble: 'k' }, ['Dev'], '', 1, fetcher)).rejects.toThrow();
  });

  it('gives every role a place in the five', () => {
    const list = ['a', 'a', 'a', 'a', 'a', 'a', 'b', 'c'].map((searchedRole) => ({ searchedRole }));
    const roles = pickAcrossRoles(list, ['a', 'b', 'c']).map((l) => l.searchedRole);
    expect(roles).toHaveLength(5);
    expect(new Set(roles).size).toBe(3);
  });

  it('only reports a work mode the post states', () => {
    expect(detectWorkMode('This is a remote role')).toBe('remote');
    expect(detectWorkMode('On-site in Lahore')).toBe('onsite');
    expect(detectWorkMode('Hybrid, two days remote')).toBe('hybrid');
    expect(detectWorkMode('React developer wanted')).toBe('unspecified');
  });

  it('ignores no-reply addresses', () => {
    expect(extractEmail('noreply@a.com or jobs@a.com')).toBe('jobs@a.com');
  });
});
