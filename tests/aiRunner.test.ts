import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  executeWithRetryAndFallback,
  GeminiStageError,
  resolveModelName,
} from '../src/shared/aiRunner';

describe('resolveModelName', () => {
  it('uses defaults when env vars are unset or invalid', () => {
    expect(resolveModelName(undefined, 'gemini-3.1-flash-lite')).toBe('gemini-3.1-flash-lite');
    expect(resolveModelName('  ', 'gemini-3.5-flash-lite')).toBe('gemini-3.5-flash-lite');
    expect(resolveModelName('bad model name!', 'gemini-3.1-flash-lite')).toBe(
      'gemini-3.1-flash-lite',
    );
  });

  it('uses valid env overrides cleanly', () => {
    expect(resolveModelName('gemini-3.1-flash-lite', 'fallback')).toBe('gemini-3.1-flash-lite');
    expect(resolveModelName(' gemini-3.5-flash-lite ', 'fallback')).toBe('gemini-3.5-flash-lite');
  });
});

describe('executeWithRetryAndFallback', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('triggers fallback after primary fails with 503 and logs "fallback used"', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const calledModels: string[] = [];

    const result = await executeWithRetryAndFallback({
      route: '/api/jobs/parse',
      primaryModel: 'gemini-3.1-flash-lite',
      fallbackModel: 'gemini-3.5-flash-lite',
      primaryBackoffsMs: [0, 0],
      sleep: async () => {},
      callModel: async (model) => {
        calledModels.push(model);
        if (model === 'gemini-3.1-flash-lite') {
          throw {
            status: 503,
            message: JSON.stringify({ error: { code: 503, status: 'UNAVAILABLE' } }),
          };
        }
        return JSON.stringify({ ok: true });
      },
      sanitize: (json) => json,
    });

    expect(result).toEqual({ ok: true });
    expect(calledModels).toEqual([
      'gemini-3.1-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-3.5-flash-lite',
    ]);
    expect(infoSpy).toHaveBeenCalledWith(
      '[ai-fallback] fallback used',
      JSON.stringify({ route: '/api/jobs/parse', model: 'gemini-3.5-flash-lite' }),
    );
  });

  it('triggers fallback after primary fails with 429 or timeout', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const quotaRes = await executeWithRetryAndFallback({
      route: '/api/cv/parse',
      primaryModel: 'gemini-3.1-flash-lite',
      fallbackModel: 'gemini-3.5-flash-lite',
      primaryBackoffsMs: [0],
      sleep: async () => {},
      callModel: async (model) => {
        if (model === 'gemini-3.1-flash-lite') {
          throw {
            status: 429,
            message: JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED' } }),
          };
        }
        return JSON.stringify({ rescued: 'quota' });
      },
      sanitize: (json) => json,
    });
    expect(quotaRes).toEqual({ rescued: 'quota' });

    const calledOnTimeout: string[] = [];
    const timeoutRes = await executeWithRetryAndFallback({
      route: '/api/jobs/parse',
      primaryModel: 'gemini-3.1-flash-lite',
      fallbackModel: 'gemini-3.5-flash-lite',
      primaryBackoffsMs: [0, 0],
      sleep: async () => {},
      callModel: async (model) => {
        calledOnTimeout.push(model);
        if (model === 'gemini-3.1-flash-lite') {
          const timeoutErr = new Error('The operation was aborted due to timeout');
          timeoutErr.name = 'TimeoutError';
          throw timeoutErr;
        }
        return JSON.stringify({ rescued: 'timeout' });
      },
      sanitize: (json) => json,
    });
    expect(timeoutRes).toEqual({ rescued: 'timeout' });
    // Timeouts should jump straight to fallback without burning retries
    expect(calledOnTimeout).toEqual(['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite']);
    expect(infoSpy).toHaveBeenCalledTimes(2);
  });

  it('does not retry and reports AI_MODEL_NOT_FOUND on 404/NOT_FOUND', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const calledModels: string[] = [];

    let caught: unknown = null;
    try {
      await executeWithRetryAndFallback({
        route: '/api/jobs/parse',
        primaryModel: 'missing-model',
        fallbackModel: 'gemini-3.5-flash-lite',
        primaryBackoffsMs: [0, 0],
        sleep: async () => {},
        callModel: async (model) => {
          calledModels.push(model);
          throw {
            status: 404,
            message: JSON.stringify({ error: { code: 404, status: 'NOT_FOUND' } }),
          };
        },
        sanitize: (json) => json,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(GeminiStageError);
    expect((caught as GeminiStageError).errorCode).toBe('AI_MODEL_NOT_FOUND');
    expect(calledModels).toEqual(['missing-model']);
    expect(infoSpy).not.toHaveBeenCalled();
  });

  it('reports AI_MODEL_NOT_FOUND when fallback itself returns 404 after primary 503', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});

    let caught: unknown = null;
    try {
      await executeWithRetryAndFallback({
        route: '/api/jobs/parse',
        primaryModel: 'gemini-3.1-flash-lite',
        fallbackModel: 'gemini-3.5-flash-lite',
        primaryBackoffsMs: [0],
        sleep: async () => {},
        callModel: async (model) => {
          if (model === 'gemini-3.1-flash-lite') {
            throw { status: 503 };
          }
          throw {
            status: 404,
            message: JSON.stringify({ error: { code: 404, status: 'NOT_FOUND' } }),
          };
        },
        sanitize: (json) => json,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(GeminiStageError);
    expect((caught as GeminiStageError).errorCode).toBe('AI_MODEL_NOT_FOUND');
  });
});
