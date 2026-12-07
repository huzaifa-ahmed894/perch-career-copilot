import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  CV_LIMITS,
  sanitizeParsedCv,
  sanitizeParseQuality,
  type CvSource,
  type CvStatus,
  type ExperienceLevel,
  type ParsedCvData,
  type ParseQuality,
  type PreferredLanguage,
} from '../../shared/cv';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestore-errors';
import {
  assertUnderMaxBytes,
  isValidDocumentId,
  sanitizeBoundedText,
  sanitizeExperienceLevel,
  sanitizeOptionalText,
  sanitizePreferredLanguage,
  sanitizeSalaryPkr,
  sanitizeTargetRoles,
  VALIDATION_LIMITS,
} from './validation';

export const USER_SUBCOLLECTIONS = [
  'profile',
  'cvs',
  'jobs',
  'matches',
  'applications',
  'interviews',
  'roadmaps',
  'memory',
] as const;

export type UserSubcollection = (typeof USER_SUBCOLLECTIONS)[number];

export interface UserWorkspaceDoc {
  uid: string;
  preferredLanguage: PreferredLanguage;
  readinessScore: number;
}

export interface UserProfileDoc {
  ownerUid: string;
  targetRoles: string[];
  city: string;
  experienceLevel: ExperienceLevel;
  expectedSalaryPkr?: number;
  preferredLanguage: PreferredLanguage;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StoredCvDoc {
  id: string;
  ownerUid: string;
  title: string;
  fileName: string;
  source: CvSource;
  status: CvStatus;
  parsed: ParsedCvData;
  parseQuality: ParseQuality;
  createdAtMs: number;
  updatedAtMs: number;
}

export type CollectionCounts = Record<UserSubcollection, number>;

export const EMPTY_COLLECTION_COUNTS: CollectionCounts = {
  profile: 0,
  cvs: 0,
  jobs: 0,
  matches: 0,
  applications: 0,
  interviews: 0,
  roadmaps: 0,
  memory: 0,
};

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) {
    return val.toMillis();
  }
  return Date.now();
}

export function getUserDocRef(uid: string) {
  if (!isValidDocumentId(uid)) {
    throw new Error('Invalid workspace identifier.');
  }
  return doc(db, 'users', uid);
}

export function getUserSubcollectionRef(uid: string, name: UserSubcollection) {
  if (!isValidDocumentId(uid)) {
    throw new Error('Invalid workspace identifier.');
  }
  return collection(db, 'users', uid, name);
}

export async function ensureUserWorkspace(uid: string): Promise<UserWorkspaceDoc> {
  const path = `users/${uid}`;
  const userRef = getUserDocRef(uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (snap.exists()) {
    const data = snap.data();
    return {
      uid,
      preferredLanguage: sanitizePreferredLanguage(data.preferredLanguage),
      readinessScore: typeof data.readinessScore === 'number' ? data.readinessScore : 0,
    };
  }

  const initialWorkspace = {
    uid,
    preferredLanguage: 'en' as PreferredLanguage,
    readinessScore: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(userRef, initialWorkspace);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    uid,
    preferredLanguage: 'en',
    readinessScore: 0,
  };
}

export async function fetchCollectionCounts(
  uid: string,
  collections: readonly UserSubcollection[] = USER_SUBCOLLECTIONS,
): Promise<Partial<CollectionCounts>> {
  if (!isValidDocumentId(uid)) {
    throw new Error('Invalid workspace identifier.');
  }

  const entries = await Promise.all(
    collections.map(async (colName) => {
      const path = `users/${uid}/${colName}`;
      try {
        const q = query(
          getUserSubcollectionRef(uid, colName),
          where('ownerUid', '==', uid),
          limit(25),
        );
        const snap = await getDocs(q);
        return [colName, snap.size] as const;
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }),
  );

  return Object.fromEntries(entries);
}

export async function getUserProfile(uid: string): Promise<UserProfileDoc | null> {
  if (!isValidDocumentId(uid)) {
    throw new Error('Invalid workspace identifier.');
  }
  const path = `users/${uid}/profile/main`;
  const profileRef = doc(db, 'users', uid, 'profile', 'main');

  let snap;
  try {
    snap = await getDoc(profileRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!snap.exists()) {
    return null;
  }

  const data = snap.data();
  return {
    ownerUid: uid,
    targetRoles: Array.isArray(data.targetRoles)
      ? data.targetRoles.filter((r): r is string => typeof r === 'string').slice(0, 3)
      : [],
    city: typeof data.city === 'string' ? data.city : '',
    experienceLevel: sanitizeExperienceLevel(data.experienceLevel),
    expectedSalaryPkr:
      typeof data.expectedSalaryPkr === 'number' ? data.expectedSalaryPkr : undefined,
    preferredLanguage: sanitizePreferredLanguage(data.preferredLanguage),
    createdAtMs: timestampToMs(data.createdAt),
    updatedAtMs: timestampToMs(data.updatedAt),
  };
}

export interface SaveProfileInput {
  targetRoles: string[];
  city: string;
  experienceLevel: ExperienceLevel;
  expectedSalaryPkr?: number;
  preferredLanguage: PreferredLanguage;
}

export async function saveUserProfile(
  uid: string,
  input: SaveProfileInput,
): Promise<UserProfileDoc> {
  if (!isValidDocumentId(uid)) {
    throw new Error('Invalid workspace identifier.');
  }

  const targetRoles = sanitizeTargetRoles(input.targetRoles);
  const city = sanitizeOptionalText(input.city, VALIDATION_LIMITS.CITY_MAX);
  const experienceLevel = sanitizeExperienceLevel(input.experienceLevel);
  const expectedSalaryPkr = sanitizeSalaryPkr(input.expectedSalaryPkr);
  const preferredLanguage = sanitizePreferredLanguage(input.preferredLanguage);

  const path = `users/${uid}/profile/main`;
  const profileRef = doc(db, 'users', uid, 'profile', 'main');

  let existingSnap;
  try {
    existingSnap = await getDoc(profileRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!existingSnap.exists()) {
    const createPayload: Record<string, unknown> = {
      ownerUid: uid,
      targetRoles,
      city,
      experienceLevel,
      preferredLanguage,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (expectedSalaryPkr !== undefined) {
      createPayload.expectedSalaryPkr = expectedSalaryPkr;
    }

    assertUnderMaxBytes({
      ownerUid: uid,
      targetRoles,
      city,
      experienceLevel,
      expectedSalaryPkr,
      preferredLanguage,
    });

    try {
      await setDoc(profileRef, createPayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    const updatePayload: Record<string, unknown> = {
      targetRoles,
      city,
      experienceLevel,
      preferredLanguage,
      expectedSalaryPkr: expectedSalaryPkr !== undefined ? expectedSalaryPkr : deleteField(),
      updatedAt: serverTimestamp(),
    };

    assertUnderMaxBytes({
      ownerUid: uid,
      targetRoles,
      city,
      experienceLevel,
      expectedSalaryPkr,
      preferredLanguage,
    });

    try {
      await updateDoc(profileRef, updatePayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  // Sync preferredLanguage on root user workspace doc (readinessScore remains untouched)
  try {
    await updateDoc(getUserDocRef(uid), {
      preferredLanguage,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }

  const nowMs = Date.now();
  return {
    ownerUid: uid,
    targetRoles,
    city,
    experienceLevel,
    expectedSalaryPkr,
    preferredLanguage,
    createdAtMs: existingSnap.exists() ? timestampToMs(existingSnap.data().createdAt) : nowMs,
    updatedAtMs: nowMs,
  };
}

export async function listUserCvs(uid: string): Promise<StoredCvDoc[]> {
  if (!isValidDocumentId(uid)) {
    throw new Error('Invalid workspace identifier.');
  }

  const path = `users/${uid}/cvs`;
  let snap;
  try {
    const q = query(
      getUserSubcollectionRef(uid, 'cvs'),
      where('ownerUid', '==', uid),
      limit(25),
    );
    snap = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }

  const docs: StoredCvDoc[] = snap.docs.map((d) => {
    const data = d.data();
    const parsed = sanitizeParsedCv(data.parsed);
    const source: CvSource = data.source === 'upload' ? 'upload' : 'manual';
    const status: CvStatus =
      data.status === 'active' || data.status === 'archived' ? data.status : 'draft';
    return {
      id: d.id,
      ownerUid: uid,
      title: typeof data.title === 'string' ? data.title : 'Untitled CV',
      fileName: typeof data.fileName === 'string' ? data.fileName : '',
      source,
      status,
      parsed,
      parseQuality: sanitizeParseQuality(data.parseQuality),
      createdAtMs: timestampToMs(data.createdAt),
      updatedAtMs: timestampToMs(data.updatedAt),
    };
  });

  return docs.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export interface SaveCvInput {
  title: string;
  fileName: string;
  source: CvSource;
  status: CvStatus;
  parsed: ParsedCvData;
}

export async function saveCvDocument(
  uid: string,
  input: SaveCvInput,
  existingCvId?: string,
): Promise<StoredCvDoc> {
  if (!isValidDocumentId(uid)) {
    throw new Error('Invalid workspace identifier.');
  }

  const cvId = existingCvId ?? crypto.randomUUID();
  if (!isValidDocumentId(cvId)) {
    throw new Error('Invalid CV identifier.');
  }

  const title = sanitizeBoundedText(input.title, VALIDATION_LIMITS.CV_TITLE_MAX);
  const fileName = sanitizeOptionalText(input.fileName, VALIDATION_LIMITS.CV_FILENAME_MAX);
  const source: CvSource = input.source === 'upload' ? 'upload' : 'manual';
  const status: CvStatus =
    input.status === 'active' || input.status === 'archived' ? input.status : 'draft';
  const parsed = sanitizeParsedCv(input.parsed);
  const parseQuality = sanitizeParseQuality(parsed.parseQuality);

  assertUnderMaxBytes(
    {
      ownerUid: uid,
      title,
      fileName,
      source,
      status,
      parsed,
      parseQuality,
    },
    CV_LIMITS.MAX_FIRESTORE_DOC_BYTES,
  );

  const cvRef = doc(db, 'users', uid, 'cvs', cvId);
  const path = `users/${uid}/cvs/${cvId}`;

  if (existingCvId) {
    try {
      await updateDoc(cvRef, {
        title,
        status,
        parsed,
        parseQuality,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    // If setting this new CV active, archive any existing active CVs atomically
    if (status === 'active') {
      const existingCvs = await listUserCvs(uid);
      const batch = writeBatch(db);
      for (const existingCv of existingCvs) {
        if (existingCv.status === 'active') {
          batch.update(doc(db, 'users', uid, 'cvs', existingCv.id), {
            status: 'archived',
            updatedAt: serverTimestamp(),
          });
        }
      }
      batch.set(cvRef, {
        ownerUid: uid,
        title,
        fileName,
        source,
        status,
        parsed,
        parseQuality,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    } else {
      try {
        await setDoc(cvRef, {
          ownerUid: uid,
          title,
          fileName,
          source,
          status,
          parsed,
          parseQuality,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    }
  }

  const nowMs = Date.now();
  return {
    id: cvId,
    ownerUid: uid,
    title,
    fileName,
    source,
    status,
    parsed,
    parseQuality,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };
}

export async function setActiveCv(uid: string, activeCvId: string): Promise<void> {
  if (!isValidDocumentId(uid) || !isValidDocumentId(activeCvId)) {
    throw new Error('Invalid identifier.');
  }

  const existingCvs = await listUserCvs(uid);
  const batch = writeBatch(db);
  for (const cv of existingCvs) {
    if (cv.id === activeCvId && cv.status !== 'active') {
      batch.update(doc(db, 'users', uid, 'cvs', cv.id), {
        status: 'active',
        updatedAt: serverTimestamp(),
      });
    } else if (cv.id !== activeCvId && cv.status === 'active') {
      batch.update(doc(db, 'users', uid, 'cvs', cv.id), {
        status: 'archived',
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/cvs/${activeCvId}`);
  }
}

export async function updateCvStatus(
  uid: string,
  cvId: string,
  status: 'active' | 'archived',
): Promise<void> {
  if (!isValidDocumentId(uid) || !isValidDocumentId(cvId)) {
    throw new Error('Invalid identifier.');
  }
  const path = `users/${uid}/cvs/${cvId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'cvs', cvId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCvDocument(uid: string, cvId: string): Promise<void> {
  if (!isValidDocumentId(uid) || !isValidDocumentId(cvId)) {
    throw new Error('Invalid identifier.');
  }
  const path = `users/${uid}/cvs/${cvId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'cvs', cvId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteAllUserCvs(uid: string): Promise<void> {
  if (!isValidDocumentId(uid)) {
    throw new Error('Invalid workspace identifier.');
  }
  const existingCvs = await listUserCvs(uid);
  if (existingCvs.length === 0) return;

  const batch = writeBatch(db);
  for (const cv of existingCvs) {
    batch.delete(doc(db, 'users', uid, 'cvs', cv.id));
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/cvs`);
  }
}
