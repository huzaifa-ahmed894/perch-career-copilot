import type { SafeErrorCode } from './errors.ts';

export type GeminiFailureStage = 'config' | 'upstream_call' | 'response_parse';

export interface GeminiDiagnostic {
  route: string;
  stage: GeminiFailureStage;
  httpStatus: number | null;
  googleStatus: string | null;
  model: string;
}

export class GeminiStageError extends Error {
  readonly stage: GeminiFailureStage;
  readonly errorCode: SafeErrorCode;
  readonly httpStatus: number | null;
  readonly googleStatus: string | null;
  readonly model: string;

  constructor(
    stage: GeminiFailureStage,
    errorCode: SafeErrorCode,
    httpStatus: number | null,
    googleStatus: string | null,
    model: string,
  ) {
    super(errorCode);
    this.stage = stage;
    this.errorCode = errorCode;
    this.httpStatus = httpStatus;
    this.googleStatus = googleStatus;
    this.model = model;
  }
}

export function resolveModelName(envValue: string | undefined, fallbackDefault: string): string {
  const trimmed = envValue?.trim() ?? '';
  if (!trimmed || !/^[a-zA-Z0-9._:-]{3,80}$/.test(trimmed)) {
    return fallbackDefault;
  }
  return trimmed;
}

export function logSafeGeminiFailure(diag: GeminiDiagnostic): void {
  console.error(
    '[ai-diagnostic]',
    JSON.stringify({
      route: diag.route,
      stage: diag.stage,
      httpStatus: diag.httpStatus,
      googleStatus: diag.googleStatus,
      model: diag.model,
    }),
  );
}

export function parseUpstreamErrorMetadata(err: unknown): {
  httpStatus: number | null;
  googleStatus: string | null;
} {
  let httpStatus: number | null = null;
  let googleStatus: string | null = null;

  if (err && typeof err === 'object') {
    const rec = err as { name?: unknown; status?: unknown; code?: unknown; message?: unknown };
    if (rec.name === 'TimeoutError' || rec.name === 'AbortError') {
      googleStatus = 'DEADLINE_EXCEEDED';
    }
    if (typeof rec.status === 'number') {
      httpStatus = rec.status;
    } else if (typeof rec.code === 'number') {
      httpStatus = rec.code;
    }

    if (typeof rec.message === 'string') {
      const trimmed = rec.message.trim();
      if (trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed) as {
            error?: {
              code?: unknown;
              status?: unknown;
              details?: Array<{ reason?: unknown }>;
            };
          };
          if (httpStatus === null && typeof parsed.error?.code === 'number') {
            httpStatus = parsed.error.code;
          }
          if (typeof parsed.error?.status === 'string') {
            googleStatus = parsed.error.status;
          }
          if (Array.isArray(parsed.error?.details)) {
            const keyInvalid = parsed.error.details.find(
              (d) => typeof d?.reason === 'string' && d.reason === 'API_KEY_INVALID',
            );
            if (keyInvalid) {
              googleStatus = 'API_KEY_INVALID';
            }
          }
        } catch {
          // Ignore non-JSON error message; never log raw message
        }
      }
    }
  }

  return { httpStatus, googleStatus };
}

export function mapUpstreamToSafeCode(
  httpStatus: number | null,
  googleStatus: string | null,
  stage: GeminiFailureStage,
): SafeErrorCode {
  if (stage === 'config') return 'AI_NOT_CONFIGURED';
  if (stage === 'response_parse') return 'P-SANITIZE';

  if (
    googleStatus === 'API_KEY_INVALID' ||
    googleStatus === 'PERMISSION_DENIED' ||
    googleStatus === 'UNAUTHENTICATED' ||
    httpStatus === 401 ||
    httpStatus === 403
  ) {
    return 'AI_KEY_PROBLEM';
  }
  if (googleStatus === 'RESOURCE_EXHAUSTED' || httpStatus === 429) {
    return 'AI_QUOTA';
  }
  if (googleStatus === 'NOT_FOUND' || httpStatus === 404) {
    return 'AI_MODEL_NOT_FOUND';
  }
  if (googleStatus === 'INVALID_ARGUMENT' || httpStatus === 400) {
    return 'AI_BAD_REQUEST';
  }
  if (
    googleStatus === 'UNAVAILABLE' ||
    googleStatus === 'DEADLINE_EXCEEDED' ||
    httpStatus === 503 ||
    httpStatus === 504 ||
    httpStatus === 500 ||
    httpStatus === 502
  ) {
    return 'AI_BUSY';
  }
  return 'AI_BUSY';
}

export function toStageError(err: unknown, model: string): GeminiStageError {
  if (err instanceof GeminiStageError) {
    return err;
  }
  const { httpStatus, googleStatus } = parseUpstreamErrorMetadata(err);
  const errorCode = mapUpstreamToSafeCode(httpStatus, googleStatus, 'upstream_call');
  return new GeminiStageError('upstream_call', errorCode, httpStatus, googleStatus, model);
}

export function isRetryableUpstreamStatus(
  httpStatus: number | null,
  googleStatus: string | null,
): boolean {
  return (
    httpStatus === 503 ||
    httpStatus === 429 ||
    googleStatus === 'UNAVAILABLE' ||
    googleStatus === 'RESOURCE_EXHAUSTED'
  );
}

export function isNonRetryableUpstreamStatus(
  httpStatus: number | null,
  googleStatus: string | null,
): boolean {
  return (
    httpStatus === 400 ||
    httpStatus === 401 ||
    httpStatus === 403 ||
    httpStatus === 404 ||
    googleStatus === 'INVALID_ARGUMENT' ||
    googleStatus === 'API_KEY_INVALID' ||
    googleStatus === 'PERMISSION_DENIED' ||
    googleStatus === 'UNAUTHENTICATED' ||
    googleStatus === 'NOT_FOUND'
  );
}

export function isFallbackEligibleFailure(stageErr: GeminiStageError): boolean {
  if (stageErr.stage === 'response_parse') return true;
  if (stageErr.stage !== 'upstream_call') return false;
  if (isNonRetryableUpstreamStatus(stageErr.httpStatus, stageErr.googleStatus)) {
    return false;
  }
  return (
    stageErr.httpStatus === 503 ||
    stageErr.httpStatus === 429 ||
    stageErr.httpStatus === 504 ||
    stageErr.googleStatus === 'UNAVAILABLE' ||
    stageErr.googleStatus === 'RESOURCE_EXHAUSTED' ||
    stageErr.googleStatus === 'DEADLINE_EXCEEDED'
  );
}

function defaultDelayMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export interface RetryFallbackOptions<T> {
  route: string;
  primaryModel: string;
  fallbackModel: string;
  callModel: (model: string) => Promise<string>;
  sanitize: (parsedJson: Record<string, unknown>, model?: string) => T;
  primaryBackoffsMs?: number[];
  primaryBudgetMs?: number;
  sleep?: (ms: number) => Promise<void>;
  onSuccess?: (info: { model: string; fallbackUsed: boolean }) => void;
}

export async function executeWithRetryAndFallback<T>(
  options: RetryFallbackOptions<T>,
): Promise<T> {
  const {
    route,
    primaryModel,
    fallbackModel,
    callModel,
    sanitize,
    primaryBackoffsMs = [400, 900],
    primaryBudgetMs = 18_000,
    sleep = defaultDelayMs,
    onSuccess,
  } = options;

  const primaryStartMs = Date.now();
  let lastStageError: GeminiStageError | null = null;

  for (let attempt = 0; attempt <= primaryBackoffsMs.length; attempt += 1) {
    try {
      const rawText = (await callModel(primaryModel)).trim();
      if (!rawText) {
        lastStageError = new GeminiStageError(
          'response_parse',
          'P-SANITIZE',
          200,
          null,
          primaryModel,
        );
        logSafeGeminiFailure({
          route,
          stage: 'response_parse',
          httpStatus: 200,
          googleStatus: null,
          model: primaryModel,
        });
        break;
      }

      try {
        const parsedJson = JSON.parse(rawText) as unknown;
        if (!parsedJson || typeof parsedJson !== 'object' || Array.isArray(parsedJson)) {
          throw new Error('Not a JSON object');
        }
        const sanitized = sanitize(parsedJson as Record<string, unknown>, primaryModel);
        onSuccess?.({ model: primaryModel, fallbackUsed: false });
        return sanitized;
      } catch {
        lastStageError = new GeminiStageError(
          'response_parse',
          'P-SANITIZE',
          200,
          null,
          primaryModel,
        );
        logSafeGeminiFailure({
          route,
          stage: 'response_parse',
          httpStatus: 200,
          googleStatus: null,
          model: primaryModel,
        });
        break;
      }
    } catch (err) {
      const stageErr = toStageError(err, primaryModel);
      lastStageError = stageErr;
      logSafeGeminiFailure({
        route,
        stage: stageErr.stage,
        httpStatus: stageErr.httpStatus,
        googleStatus: stageErr.googleStatus,
        model: primaryModel,
      });

      if (isNonRetryableUpstreamStatus(stageErr.httpStatus, stageErr.googleStatus)) {
        throw stageErr;
      }

      const elapsedMs = Date.now() - primaryStartMs;
      const canRetry =
        attempt < primaryBackoffsMs.length &&
        elapsedMs < primaryBudgetMs &&
        isRetryableUpstreamStatus(stageErr.httpStatus, stageErr.googleStatus);
      if (!canRetry) {
        break;
      }
      await sleep(primaryBackoffsMs[attempt]);
    }
  }

  if (!lastStageError || !isFallbackEligibleFailure(lastStageError)) {
    throw (
      lastStageError ??
      new GeminiStageError('upstream_call', 'AI_BUSY', null, null, primaryModel)
    );
  }

  console.info('[ai-fallback] fallback used', JSON.stringify({ route, model: fallbackModel }));

  try {
    const rawText = (await callModel(fallbackModel)).trim();
    if (!rawText) {
      const parseErr = new GeminiStageError(
        'response_parse',
        'P-SANITIZE',
        200,
        null,
        fallbackModel,
      );
      logSafeGeminiFailure({
        route,
        stage: 'response_parse',
        httpStatus: 200,
        googleStatus: null,
        model: fallbackModel,
      });
      throw parseErr;
    }

    try {
      const parsedJson = JSON.parse(rawText) as unknown;
      if (!parsedJson || typeof parsedJson !== 'object' || Array.isArray(parsedJson)) {
        throw new Error('Not a JSON object');
      }
      const sanitized = sanitize(parsedJson as Record<string, unknown>, fallbackModel);
      onSuccess?.({ model: fallbackModel, fallbackUsed: true });
      return sanitized;
    } catch {
      const parseErr = new GeminiStageError(
        'response_parse',
        'P-SANITIZE',
        200,
        null,
        fallbackModel,
      );
      logSafeGeminiFailure({
        route,
        stage: 'response_parse',
        httpStatus: 200,
        googleStatus: null,
        model: fallbackModel,
      });
      throw parseErr;
    }
  } catch (err) {
    if (err instanceof GeminiStageError) {
      throw err;
    }
    const stageErr = toStageError(err, fallbackModel);
    logSafeGeminiFailure({
      route,
      stage: stageErr.stage,
      httpStatus: stageErr.httpStatus,
      googleStatus: stageErr.googleStatus,
      model: fallbackModel,
    });
    throw stageErr;
  }
}
