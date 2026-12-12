export type SafeErrorCode =
  | 'AI_NOT_CONFIGURED'
  | 'AI_QUOTA'
  | 'AI_BUSY'
  | 'AI_MODEL_NOT_FOUND'
  | 'AI_KEY_PROBLEM'
  | 'AI_BAD_REQUEST'
  | 'P-SANITIZE'
  | 'P-VALIDATION';

export type AiModelRole = 'primary' | 'fallback' | 'quality';

export interface AiModelStatusEntry {
  role: AiModelRole;
  model: string;
  ok: boolean;
  errorCode: SafeErrorCode | null;
}

export type AiStatusResponse = AiModelStatusEntry[];
