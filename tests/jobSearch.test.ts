import { describe, expect, it } from 'vitest';
import { extractEmail, fetchListings } from '../src/shared/jobSearch';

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
    const out = await fetchListings({ jooble: 'k', rapidApi: 'r' }, ['React Developer'], '', fetcher);
    expect(out).toHaveLength(1);
  });

  it('keeps one provider working when the other fails, and throws when all fail', async () => {
    const fetcher = (async (url: string) =>
      url.includes('jooble') ? json({}, 403) : json({ data: [{ job_title: 'Dev', job_apply_link: 'https://y.pk/1' }] })) as typeof fetch;
    expect(await fetchListings({ jooble: 'k', rapidApi: 'r' }, ['Dev'], 'Lahore', fetcher)).toHaveLength(1);
    await expect(fetchListings({ jooble: 'k' }, ['Dev'], '', fetcher)).rejects.toThrow();
  });

  it('ignores no-reply addresses', () => {
    expect(extractEmail('noreply@a.com or jobs@a.com')).toBe('jobs@a.com');
  });
});
