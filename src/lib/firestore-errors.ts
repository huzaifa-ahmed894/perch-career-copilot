import { auth } from './firebase';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerIds?: string[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  // Never log PII such as email or display name
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : 'Firestore operation failed',
    authInfo: {
      userId: auth.currentUser ? '[authenticated]' : null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerIds: auth.currentUser?.providerData?.map((p) => p.providerId) ?? [],
    },
    operationType,
    path,
  };

  throw new Error(JSON.stringify(errInfo));
}
