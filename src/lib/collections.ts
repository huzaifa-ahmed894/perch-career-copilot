import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestore-errors';
import { isValidDocumentId } from './validation';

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

export type PreferredLanguage = 'en' | 'ur' | 'roman_ur';

export interface UserWorkspaceDoc {
  uid: string;
  preferredLanguage: PreferredLanguage;
  readinessScore: number;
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
      preferredLanguage:
        data.preferredLanguage === 'ur' || data.preferredLanguage === 'roman_ur'
          ? data.preferredLanguage
          : 'en',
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
          limit(10),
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
