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
import { computeMatch, type MatchComponents } from '../shared/matching';
import { type RiskLevel } from '../shared/scamRules';
import {
  isSafeHttpUrl,
  JOB_LIMITS,
  sanitizeBoundedStringArray,
  sanitizeJobSeniority,
  sanitizeParsedJob,
  sanitizeRiskLevel,
  sanitizeScamReport,
  type JobSource,
  type JobStatus,
  type ParsedJobData,
  type ScamCheckReport,
} from '../shared/jobs';
import {
  computeInterviewStats,
  INTERVIEW_LIMITS,
  sanitizeInterviewLanguage,
  sanitizeTranscriptEntries,
  type InterviewLanguage,
  type InterviewMode,
  type InterviewStats,
  type InterviewStatus,
  type TranscriptEntry,
} from '../shared/interview';
import { sanitizeStoredScorecard, type StoredScorecard } from '../shared/scorecard';
import sampleJobsData from '../data/sampleJobs.json';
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

export interface StoredJobDoc {
  id: string;
  ownerUid: string;
  title: string;
  company: string;
  location: string;
  status: JobStatus;
  source: JobSource;
  sourceUrl?: string;
  rawText: string;
  parsed: ParsedJobData;
  scamRiskLevel?: RiskLevel;
  scamCheckedAtMs?: number;
  scamReport?: ScamCheckReport;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StoredMatchDoc {
  id: string;
  ownerUid: string;
  jobId: string;
  score: number;
  components: MatchComponents;
  matchedSkills: string[];
  missingSkills: string[];
  niceToHaveMatched: string[];
  reasons: string[];
  suggestions: string[];
  levelFit: number;
  summary?: string;
  unverifiedCompanyNote: boolean;
  computedAtMs: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StoredInterviewDoc {
  id: string;
  ownerUid: string;
  jobId?: string;
  jobTitle: string;
  company: string;
  language: InterviewLanguage;
  mode: InterviewMode;
  status: InterviewStatus;
  transcript: TranscriptEntry[];
  durationSeconds: number;
  stats: InterviewStats;
  scorecard?: StoredScorecard;
  createdAtMs: number;
  endedAtMs: number;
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
          limit(60),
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

function sanitizeMatchComponents(raw: unknown): MatchComponents {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const clamp01 = (v: unknown, fallback = 0) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
  return {
    requiredCoverage: clamp01(rec.requiredCoverage, 0),
    niceCoverage: clamp01(rec.niceCoverage, 0),
    levelFit: clamp01(rec.levelFit, 0.5),
    requiredWeight: clamp01(rec.requiredWeight, 0.75),
    niceWeight: clamp01(rec.niceWeight, 0),
    levelWeight: clamp01(rec.levelWeight, 0.25),
  };
}

export async function listUserJobs(uid: string): Promise<StoredJobDoc[]> {
  if (!isValidDocumentId(uid)) {
    throw new Error('Invalid workspace identifier.');
  }

  const path = `users/${uid}/jobs`;
  let snap;
  try {
    const q = query(
      getUserSubcollectionRef(uid, 'jobs'),
      where('ownerUid', '==', uid),
      limit(60),
    );
    snap = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }

  const docs: StoredJobDoc[] = snap.docs.map((d) => {
    const data = d.data();
    const parsed = sanitizeParsedJob(data.parsed);
    const source: JobSource =
      data.source === 'sample' || data.source === 'manual' ? data.source : 'pasted';
    const status: JobStatus =
      data.status === 'preparing' || data.status === 'closed' ? data.status : 'saved';

    return {
      id: d.id,
      ownerUid: uid,
      title: typeof data.title === 'string' ? data.title : parsed.title,
      company: typeof data.company === 'string' ? data.company : (parsed.company ?? 'Unspecified company'),
      location: typeof data.location === 'string' ? data.location : (parsed.location ?? ''),
      status,
      source,
      sourceUrl: isSafeHttpUrl(data.sourceUrl) ? data.sourceUrl : undefined,
      rawText: typeof data.rawText === 'string' ? data.rawText : '',
      parsed,
      scamRiskLevel:
        data.scamRiskLevel === 'low' ||
        data.scamRiskLevel === 'medium' ||
        data.scamRiskLevel === 'high'
          ? data.scamRiskLevel
          : undefined,
      scamCheckedAtMs:
        data.scamCheckedAt instanceof Timestamp ? data.scamCheckedAt.toMillis() : undefined,
      scamReport: data.scamReport ? sanitizeScamReport(data.scamReport, []) : undefined,
      createdAtMs: timestampToMs(data.createdAt),
      updatedAtMs: timestampToMs(data.updatedAt),
    };
  });

  return docs.sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export async function listUserMatches(uid: string): Promise<StoredMatchDoc[]> {
  if (!isValidDocumentId(uid)) {
    throw new Error('Invalid workspace identifier.');
  }

  const path = `users/${uid}/matches`;
  let snap;
  try {
    const q = query(
      getUserSubcollectionRef(uid, 'matches'),
      where('ownerUid', '==', uid),
      limit(60),
    );
    snap = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }

  return snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      ownerUid: uid,
      jobId: typeof data.jobId === 'string' ? data.jobId : d.id,
      score:
        typeof data.score === 'number' && Number.isFinite(data.score)
          ? Math.max(0, Math.min(100, Math.round(data.score)))
          : 0,
      components: sanitizeMatchComponents(data.components),
      matchedSkills: sanitizeBoundedStringArray(
        data.matchedSkills,
        JOB_LIMITS.SKILLS_MAX,
        JOB_LIMITS.SKILL_MAX,
      ),
      missingSkills: sanitizeBoundedStringArray(
        data.missingSkills,
        JOB_LIMITS.SKILLS_MAX,
        JOB_LIMITS.SKILL_MAX,
      ),
      niceToHaveMatched: sanitizeBoundedStringArray(
        data.niceToHaveMatched,
        JOB_LIMITS.SKILLS_MAX,
        JOB_LIMITS.SKILL_MAX,
      ),
      reasons: sanitizeBoundedStringArray(
        data.reasons,
        JOB_LIMITS.REASONS_MAX,
        JOB_LIMITS.REASON_MAX,
      ),
      suggestions: sanitizeBoundedStringArray(
        data.suggestions,
        JOB_LIMITS.SUGGESTIONS_MAX,
        JOB_LIMITS.SUGGESTION_MAX,
      ),
      levelFit:
        typeof data.levelFit === 'number' && Number.isFinite(data.levelFit)
          ? Math.max(0, Math.min(1, data.levelFit))
          : 0.5,
      summary: typeof data.summary === 'string' ? data.summary : undefined,
      unverifiedCompanyNote:
        typeof data.unverifiedCompanyNote === 'boolean' ? data.unverifiedCompanyNote : true,
      computedAtMs: timestampToMs(data.computedAt),
      createdAtMs: timestampToMs(data.createdAt),
      updatedAtMs: timestampToMs(data.updatedAt),
    };
  });
}

export interface CreateJobWithMatchInput {
  source: JobSource;
  sourceUrl?: string;
  rawText: string;
  parsed: ParsedJobData;
  scamReport?: ScamCheckReport;
  match: {
    score: number;
    components: MatchComponents;
    matchedSkills: string[];
    missingSkills: string[];
    niceToHaveMatched: string[];
    levelFit: number;
    reasons: string[];
    suggestions: string[];
    summary?: string;
  };
}

export async function createJobWithAnalysis(
  uid: string,
  input: CreateJobWithMatchInput,
): Promise<{ job: StoredJobDoc; match: StoredMatchDoc }> {
  if (!isValidDocumentId(uid)) {
    throw new Error('Invalid workspace identifier.');
  }

  const jobId = crypto.randomUUID();
  const parsed = sanitizeParsedJob(input.parsed);
  const title = sanitizeBoundedText(parsed.title || 'Untitled role', JOB_LIMITS.TITLE_MAX);
  const company = sanitizeBoundedText(
    parsed.company || 'Unspecified company',
    JOB_LIMITS.COMPANY_MAX,
  );
  const location = sanitizeOptionalText(parsed.location ?? '', JOB_LIMITS.LOCATION_MAX);
  const rawText = sanitizeBoundedText(input.rawText, JOB_LIMITS.RAW_TEXT_MAX);
  const sourceUrl = isSafeHttpUrl(input.sourceUrl)
    ? input.sourceUrl.trim().slice(0, JOB_LIMITS.SOURCE_URL_MAX)
    : undefined;

  const jobPayload: Record<string, unknown> = {
    ownerUid: uid,
    title,
    company,
    status: 'saved',
    source: input.source,
    rawText,
    parsed,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (location) {
    jobPayload.location = location;
  }
  if (sourceUrl) {
    jobPayload.sourceUrl = sourceUrl;
  }

  let cleanedScamReport: ScamCheckReport | undefined;
  if (input.scamReport) {
    cleanedScamReport = sanitizeScamReport(input.scamReport, input.scamReport.ruleFlags);
    jobPayload.scamRiskLevel = sanitizeRiskLevel(cleanedScamReport.riskLevel);
    jobPayload.scamCheckedAt = serverTimestamp();
    jobPayload.scamReport = cleanedScamReport;
  }

  const matchComponents = sanitizeMatchComponents(input.match.components);
  const matchedSkills = sanitizeBoundedStringArray(
    input.match.matchedSkills,
    JOB_LIMITS.SKILLS_MAX,
    JOB_LIMITS.SKILL_MAX,
  );
  const missingSkills = sanitizeBoundedStringArray(
    input.match.missingSkills,
    JOB_LIMITS.SKILLS_MAX,
    JOB_LIMITS.SKILL_MAX,
  );
  const niceToHaveMatched = sanitizeBoundedStringArray(
    input.match.niceToHaveMatched,
    JOB_LIMITS.SKILLS_MAX,
    JOB_LIMITS.SKILL_MAX,
  );
  const reasons = sanitizeBoundedStringArray(
    input.match.reasons,
    JOB_LIMITS.REASONS_MAX,
    JOB_LIMITS.REASON_MAX,
  );
  const suggestions = sanitizeBoundedStringArray(
    input.match.suggestions,
    JOB_LIMITS.SUGGESTIONS_MAX,
    JOB_LIMITS.SUGGESTION_MAX,
  );
  const score = Math.max(0, Math.min(100, Math.round(input.match.score)));
  const levelFit = Math.max(0, Math.min(1, input.match.levelFit));
  const summary = input.match.summary
    ? sanitizeOptionalText(input.match.summary, JOB_LIMITS.SUMMARY_MAX)
    : undefined;

  const matchPayload: Record<string, unknown> = {
    ownerUid: uid,
    jobId,
    score,
    components: matchComponents,
    matchedSkills,
    missingSkills,
    niceToHaveMatched,
    reasons,
    suggestions,
    levelFit,
    unverifiedCompanyNote: true,
    computedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (summary) {
    matchPayload.summary = summary;
  }

  assertUnderMaxBytes(
    {
      ...jobPayload,
      createdAt: 'ts',
      updatedAt: 'ts',
      scamCheckedAt: 'ts',
    },
    JOB_LIMITS.MAX_FIRESTORE_DOC_BYTES,
  );
  assertUnderMaxBytes(
    {
      ...matchPayload,
      computedAt: 'ts',
      createdAt: 'ts',
      updatedAt: 'ts',
    },
    JOB_LIMITS.MAX_FIRESTORE_DOC_BYTES,
  );

  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid, 'jobs', jobId), jobPayload);
  batch.set(doc(db, 'users', uid, 'matches', jobId), matchPayload);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${uid}/jobs/${jobId}`);
  }

  const nowMs = Date.now();
  return {
    job: {
      id: jobId,
      ownerUid: uid,
      title,
      company,
      location,
      status: 'saved',
      source: input.source,
      sourceUrl,
      rawText,
      parsed,
      scamRiskLevel: cleanedScamReport?.riskLevel,
      scamCheckedAtMs: cleanedScamReport ? nowMs : undefined,
      scamReport: cleanedScamReport,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    },
    match: {
      id: jobId,
      ownerUid: uid,
      jobId,
      score,
      components: matchComponents,
      matchedSkills,
      missingSkills,
      niceToHaveMatched,
      reasons,
      suggestions,
      levelFit,
      summary,
      unverifiedCompanyNote: true,
      computedAtMs: nowMs,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    },
  };
}

interface RawSampleJob {
  id: string;
  title: string;
  company: string;
  location: string;
  employmentType: string;
  seniority: string;
  requiredSkills: string[];
  niceToHaveSkills: string[];
  applyMethod: string;
  applyEmail: string | null;
  applyUrl: string | null;
  salaryText: string | null;
  summary: string;
  rawText: string;
}

export async function loadSampleJobsBatch(
  uid: string,
  profileSkills: string[],
  experienceLevel: ExperienceLevel,
  targetRoles: string[],
): Promise<{ createdCount: number; skippedCount: number }> {
  if (!isValidDocumentId(uid)) {
    throw new Error('Invalid workspace identifier.');
  }

  const existingJobs = await listUserJobs(uid);
  const existingIds = new Set(existingJobs.map((j) => j.id));

  const samples = sampleJobsData as RawSampleJob[];
  const batch = writeBatch(db);
  let createdCount = 0;
  let skippedCount = 0;

  for (const sample of samples) {
    const jobId = `sample-${sample.id}`.replace(/[^a-zA-Z0-9_-]/g, '-');
    if (existingIds.has(jobId)) {
      skippedCount += 1;
      continue;
    }

    const parsed = sanitizeParsedJob({
      title: sample.title,
      company: sample.company,
      location: sample.location,
      employmentType: sample.employmentType,
      seniority: sanitizeJobSeniority(sample.seniority),
      requiredSkills: sample.requiredSkills,
      niceToHaveSkills: sample.niceToHaveSkills,
      applyMethod: sample.applyMethod,
      applyEmail: sample.applyEmail,
      applyUrl: sample.applyUrl,
      salaryText: sample.salaryText,
      summary: sample.summary,
      parseConfidence: 'high',
      warnings: [],
    });

    const computed = computeMatch(
      { skills: profileSkills, experienceLevel, targetRoles },
      {
        title: parsed.title,
        company: parsed.company,
        requiredSkills: parsed.requiredSkills,
        niceToHaveSkills: parsed.niceToHaveSkills,
        seniority: parsed.seniority,
      },
    );

    const reasons: string[] = [];
    if (computed.matchedSkills.length > 0) {
      reasons.push(`Matches required skills: ${computed.matchedSkills.join(', ')}.`);
    } else {
      reasons.push('No required skills from this sample post matched your current CV skills yet.');
    }
    if (computed.missingSkills.length > 0) {
      reasons.push(`Missing required skills: ${computed.missingSkills.join(', ')}.`);
    }
    if (computed.niceToHaveMatched.length > 0) {
      reasons.push(`Nice-to-have skills matched: ${computed.niceToHaveMatched.join(', ')}.`);
    }
    reasons.push(`Seniority fit is ${Math.round(computed.levelFit * 100)}% against ${parsed.seniority.replace('_', ' ')}.`);

    const suggestions: string[] = [];
    if (computed.missingSkills.length > 0) {
      suggestions.push(`Consider building a small project or study plan covering ${computed.missingSkills.slice(0, 3).join(', ')}.`);
    }
    suggestions.push('This is a clearly labeled fictional sample job for testing Perch matching.');

    batch.set(doc(db, 'users', uid, 'jobs', jobId), {
      ownerUid: uid,
      title: parsed.title,
      company: parsed.company ?? 'Sample Company',
      location: parsed.location ?? '',
      status: 'saved',
      source: 'sample',
      rawText: sample.rawText.slice(0, JOB_LIMITS.RAW_TEXT_MAX),
      parsed,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'users', uid, 'matches', jobId), {
      ownerUid: uid,
      jobId,
      score: computed.score,
      components: computed.components,
      matchedSkills: computed.matchedSkills,
      missingSkills: computed.missingSkills,
      niceToHaveMatched: computed.niceToHaveMatched,
      reasons: reasons.slice(0, 5),
      suggestions: suggestions.slice(0, 3),
      levelFit: computed.levelFit,
      unverifiedCompanyNote: true,
      computedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    createdCount += 1;
  }

  if (createdCount === 0) {
    return { createdCount: 0, skippedCount };
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${uid}/jobs`);
  }

  return { createdCount, skippedCount };
}

export async function updateJobStatus(
  uid: string,
  jobId: string,
  status: JobStatus,
): Promise<void> {
  if (!isValidDocumentId(uid) || !isValidDocumentId(jobId)) {
    throw new Error('Invalid identifier.');
  }
  const path = `users/${uid}/jobs/${jobId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'jobs', jobId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateJobScamResult(
  uid: string,
  jobId: string,
  scamReport: ScamCheckReport,
): Promise<ScamCheckReport> {
  if (!isValidDocumentId(uid) || !isValidDocumentId(jobId)) {
    throw new Error('Invalid identifier.');
  }
  const cleaned = sanitizeScamReport(scamReport, scamReport.ruleFlags);
  const path = `users/${uid}/jobs/${jobId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'jobs', jobId), {
      scamRiskLevel: cleaned.riskLevel,
      scamCheckedAt: serverTimestamp(),
      scamReport: cleaned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  return cleaned;
}

export async function upsertJobMatch(
  uid: string,
  jobId: string,
  matchInput: {
    score: number;
    components: MatchComponents;
    matchedSkills: string[];
    missingSkills: string[];
    niceToHaveMatched: string[];
    levelFit: number;
    reasons: string[];
    suggestions: string[];
    summary?: string;
  },
): Promise<StoredMatchDoc> {
  if (!isValidDocumentId(uid) || !isValidDocumentId(jobId)) {
    throw new Error('Invalid identifier.');
  }

  const matchRef = doc(db, 'users', uid, 'matches', jobId);
  const path = `users/${uid}/matches/${jobId}`;
  let existingSnap;
  try {
    existingSnap = await getDoc(matchRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  const components = sanitizeMatchComponents(matchInput.components);
  const matchedSkills = sanitizeBoundedStringArray(
    matchInput.matchedSkills,
    JOB_LIMITS.SKILLS_MAX,
    JOB_LIMITS.SKILL_MAX,
  );
  const missingSkills = sanitizeBoundedStringArray(
    matchInput.missingSkills,
    JOB_LIMITS.SKILLS_MAX,
    JOB_LIMITS.SKILL_MAX,
  );
  const niceToHaveMatched = sanitizeBoundedStringArray(
    matchInput.niceToHaveMatched,
    JOB_LIMITS.SKILLS_MAX,
    JOB_LIMITS.SKILL_MAX,
  );
  const reasons = sanitizeBoundedStringArray(
    matchInput.reasons,
    JOB_LIMITS.REASONS_MAX,
    JOB_LIMITS.REASON_MAX,
  );
  const suggestions = sanitizeBoundedStringArray(
    matchInput.suggestions,
    JOB_LIMITS.SUGGESTIONS_MAX,
    JOB_LIMITS.SUGGESTION_MAX,
  );
  const score = Math.max(0, Math.min(100, Math.round(matchInput.score)));
  const levelFit = Math.max(0, Math.min(1, matchInput.levelFit));
  const summary = matchInput.summary
    ? sanitizeOptionalText(matchInput.summary, JOB_LIMITS.SUMMARY_MAX)
    : undefined;

  if (!existingSnap.exists()) {
    const createPayload: Record<string, unknown> = {
      ownerUid: uid,
      jobId,
      score,
      components,
      matchedSkills,
      missingSkills,
      niceToHaveMatched,
      reasons,
      suggestions,
      levelFit,
      unverifiedCompanyNote: true,
      computedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (summary) createPayload.summary = summary;
    try {
      await setDoc(matchRef, createPayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    const updatePayload: Record<string, unknown> = {
      score,
      components,
      matchedSkills,
      missingSkills,
      niceToHaveMatched,
      reasons,
      suggestions,
      levelFit,
      unverifiedCompanyNote: true,
      computedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (summary) {
      updatePayload.summary = summary;
    } else if (existingSnap.data().summary !== undefined) {
      updatePayload.summary = deleteField();
    }
    try {
      await updateDoc(matchRef, updatePayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  const nowMs = Date.now();
  return {
    id: jobId,
    ownerUid: uid,
    jobId,
    score,
    components,
    matchedSkills,
    missingSkills,
    niceToHaveMatched,
    reasons,
    suggestions,
    levelFit,
    summary,
    unverifiedCompanyNote: true,
    computedAtMs: nowMs,
    createdAtMs: existingSnap.exists() ? timestampToMs(existingSnap.data().createdAt) : nowMs,
    updatedAtMs: nowMs,
  };
}

export async function deleteJobAndMatch(uid: string, jobId: string): Promise<void> {
  if (!isValidDocumentId(uid) || !isValidDocumentId(jobId)) {
    throw new Error('Invalid identifier.');
  }
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', uid, 'jobs', jobId));
  batch.delete(doc(db, 'users', uid, 'matches', jobId));
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/jobs/${jobId}`);
  }
}

export interface SaveInterviewInput {
  jobId?: string;
  jobTitle: string;
  company: string;
  language: InterviewLanguage;
  mode: InterviewMode;
  status: InterviewStatus;
  transcript: TranscriptEntry[];
  durationSeconds: number;
  stats?: InterviewStats;
}

export async function listUserInterviews(uid: string): Promise<StoredInterviewDoc[]> {
  if (!isValidDocumentId(uid)) {
    throw new Error('Invalid workspace identifier.');
  }

  const path = `users/${uid}/interviews`;
  let snap;
  try {
    const q = query(
      getUserSubcollectionRef(uid, 'interviews'),
      where('ownerUid', '==', uid),
      limit(60),
    );
    snap = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }

  const docs: StoredInterviewDoc[] = snap.docs.map((d) => {
    const data = d.data();
    const transcript = sanitizeTranscriptEntries(data.transcript);
    const computedStats = computeInterviewStats(transcript);
    const rawStats =
      data.stats && typeof data.stats === 'object' ? (data.stats as Record<string, unknown>) : {};
    const stats: InterviewStats = {
      genderWarnings:
        typeof rawStats.genderWarnings === 'number'
          ? Math.max(0, Math.min(100, Math.round(rawStats.genderWarnings)))
          : computedStats.genderWarnings,
      scriptWarnings:
        typeof rawStats.scriptWarnings === 'number'
          ? Math.max(0, Math.min(100, Math.round(rawStats.scriptWarnings)))
          : computedStats.scriptWarnings,
      interruptions:
        typeof rawStats.interruptions === 'number'
          ? Math.max(0, Math.min(200, Math.round(rawStats.interruptions)))
          : computedStats.interruptions,
      medianReplyLatencySeconds:
        typeof rawStats.medianReplyLatencySeconds === 'number'
          ? Math.max(0, Math.min(600, rawStats.medianReplyLatencySeconds))
          : computedStats.medianReplyLatencySeconds,
    };

    const language = sanitizeInterviewLanguage(data.language);
    const rawScorecard =
      data.scorecard && typeof data.scorecard === 'object' && !Array.isArray(data.scorecard)
        ? (data.scorecard as Record<string, unknown>)
        : null;
    const scorecard =
      rawScorecard && rawScorecard.status === 'ok'
        ? sanitizeStoredScorecard(
            rawScorecard,
            transcript.filter((t) => t.speaker === 'candidate').map((t) => t.text || t.rawText),
            language,
            rawScorecard.model,
            rawScorecard.generatedAt,
            { skipQuoteCheck: true },
          )
        : undefined;

    return {
      id: d.id,
      ownerUid: uid,
      jobId: typeof data.jobId === 'string' && isValidDocumentId(data.jobId) ? data.jobId : undefined,
      jobTitle: typeof data.jobTitle === 'string' ? data.jobTitle : 'Mock Interview',
      company: typeof data.company === 'string' ? data.company : 'General Practice',
      language,
      mode: data.mode === 'text' ? 'text' : 'voice',
      status: data.status === 'ended_early' ? 'ended_early' : 'completed',
      transcript,
      durationSeconds:
        typeof data.durationSeconds === 'number' && Number.isFinite(data.durationSeconds)
          ? Math.max(0, Math.min(600, Math.round(data.durationSeconds)))
          : 0,
      stats,
      scorecard,
      createdAtMs: timestampToMs(data.createdAt),
      endedAtMs: timestampToMs(data.endedAt),
    };
  });

  return docs.sort((a, b) => b.endedAtMs - a.endedAtMs);
}

export async function saveInterviewDocument(
  uid: string,
  input: SaveInterviewInput,
): Promise<StoredInterviewDoc> {
  if (!isValidDocumentId(uid)) {
    throw new Error('Invalid workspace identifier.');
  }

  const interviewId = crypto.randomUUID();
  const jobId = input.jobId && isValidDocumentId(input.jobId) ? input.jobId : undefined;
  const jobTitle = sanitizeBoundedText(input.jobTitle || 'Target Role Practice', INTERVIEW_LIMITS.JOB_TITLE_MAX);
  const company = sanitizeBoundedText(input.company || 'General Practice', INTERVIEW_LIMITS.COMPANY_MAX);
  const language = sanitizeInterviewLanguage(input.language);
  const mode: InterviewMode = input.mode === 'text' ? 'text' : 'voice';
  const status: InterviewStatus = input.status === 'ended_early' ? 'ended_early' : 'completed';
  const transcript = sanitizeTranscriptEntries(input.transcript);
  const durationSeconds = Math.max(0, Math.min(600, Math.round(input.durationSeconds)));
  const stats = computeInterviewStats(transcript);

  const payload: Record<string, unknown> = {
    ownerUid: uid,
    jobTitle,
    company,
    language,
    mode,
    status,
    transcript,
    durationSeconds,
    stats,
    createdAt: serverTimestamp(),
    endedAt: serverTimestamp(),
  };
  if (jobId) {
    payload.jobId = jobId;
  }

  assertUnderMaxBytes(
    {
      ...payload,
      createdAt: 'ts',
      endedAt: 'ts',
    },
    INTERVIEW_LIMITS.MAX_FIRESTORE_DOC_BYTES,
  );

  const path = `users/${uid}/interviews/${interviewId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'interviews', interviewId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  const nowMs = Date.now();
  return {
    id: interviewId,
    ownerUid: uid,
    jobId,
    jobTitle,
    company,
    language,
    mode,
    status,
    transcript,
    durationSeconds,
    stats,
    createdAtMs: nowMs,
    endedAtMs: nowMs,
  };
}

export async function updateInterviewScorecard(
  uid: string,
  interviewId: string,
  scorecard: StoredScorecard,
): Promise<void> {
  if (!isValidDocumentId(uid) || !isValidDocumentId(interviewId)) {
    throw new Error('Invalid identifier.');
  }
  assertUnderMaxBytes({ scorecard }, INTERVIEW_LIMITS.MAX_FIRESTORE_DOC_BYTES);
  const path = `users/${uid}/interviews/${interviewId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'interviews', interviewId), {
      scorecard,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteInterviewDocument(uid: string, interviewId: string): Promise<void> {
  if (!isValidDocumentId(uid) || !isValidDocumentId(interviewId)) {
    throw new Error('Invalid identifier.');
  }
  const path = `users/${uid}/interviews/${interviewId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'interviews', interviewId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
