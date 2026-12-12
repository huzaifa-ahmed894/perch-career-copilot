import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  Circle,
  Edit3,
  FileText,
  Loader2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CV_LIMITS,
  createEmptyParsedCv,
  type CvSource,
  type ExperienceLevel,
  type ParsedCvData,
  type PreferredLanguage,
} from '../../../shared/cv';
import type { AiStatusResponse } from '../../shared/errors';
import { authedFetch } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import {
  deleteAllUserCvs,
  deleteCvDocument,
  listUserCvs,
  saveCvDocument,
  saveUserProfile,
  setActiveCv,
  updateCvStatus,
  type StoredCvDoc,
} from '../../lib/collections';
import { sanitizeSalaryPkr, sanitizeTargetRoles } from '../../lib/validation';
import { CvReviewEditor } from '../CvReviewEditor';
import { CvUploadDropzone } from '../CvUploadDropzone';
import { PageSkeleton } from '../EmptyStatePanel';

type CvPanelMode =
  | { type: 'list' }
  | { type: 'upload' }
  | { type: 'review-new'; source: CvSource; fileName: string; title: string; parsed: ParsedCvData }
  | { type: 'edit-existing'; cv: StoredCvDoc };

const EXPERIENCE_OPTIONS: { value: ExperienceLevel; label: string }[] = [
  { value: 'fresh_graduate', label: 'Fresh graduate (0–1 year)' },
  { value: 'early_career', label: 'Early career (1–3 years)' },
  { value: 'mid_level', label: 'Mid-level (3–7 years)' },
  { value: 'senior', label: 'Senior (7+ years)' },
];

const LANGUAGE_OPTIONS: { value: PreferredLanguage; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'ur', label: 'Urdu' },
  { value: 'roman_ur', label: 'Roman Urdu' },
];

function formatDate(ms: number): string {
  try {
    return new Intl.DateTimeFormat('en-PK', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

export function ProfilePage() {
  const { user, profile, refreshProfile } = useAuth();

  // Profile form state
  const [targetRoles, setTargetRoles] = useState<string[]>(profile?.targetRoles ?? []);
  const [roleInput, setRoleInput] = useState('');
  const [city, setCity] = useState(profile?.city ?? '');
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>(
    profile?.experienceLevel ?? 'early_career',
  );
  const [salaryInput, setSalaryInput] = useState(
    profile?.expectedSalaryPkr !== undefined ? String(profile.expectedSalaryPkr) : '',
  );
  const [preferredLanguage, setPreferredLanguage] = useState<PreferredLanguage>(
    profile?.preferredLanguage ?? 'en',
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // CV list state
  const [cvs, setCvs] = useState<StoredCvDoc[]>([]);
  const [loadingCvs, setLoadingCvs] = useState(true);
  const [cvError, setCvError] = useState<string | null>(null);
  const [cvPanel, setCvPanel] = useState<CvPanelMode>({ type: 'list' });
  const [savingCv, setSavingCv] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);

  // Developer-only AI status diagnostics (dev only)
  const [checkingAiStatus, setCheckingAiStatus] = useState(false);
  const [aiStatusResult, setAiStatusResult] = useState<AiStatusResponse | null>(null);
  const [aiStatusError, setAiStatusError] = useState<string | null>(null);

  const handleCheckAiStatus = async () => {
    setCheckingAiStatus(true);
    setAiStatusError(null);
    try {
      const response = await authedFetch('/api/ai/status');
      const data = (await response.json().catch(() => null)) as
        | AiStatusResponse
        | { error?: string }
        | null;
      if (!response.ok || !Array.isArray(data)) {
        const errMsg =
          data && !Array.isArray(data) && typeof data.error === 'string'
            ? data.error
            : 'Unable to check AI status right now.';
        setAiStatusError(errMsg);
        return;
      }
      setAiStatusResult(data);
    } catch {
      setAiStatusError('Unable to reach the AI status endpoint.');
    } finally {
      setCheckingAiStatus(false);
    }
  };

  useEffect(() => {
    if (!profile) return;
    setTargetRoles(profile.targetRoles);
    setCity(profile.city);
    setExperienceLevel(profile.experienceLevel);
    setSalaryInput(profile.expectedSalaryPkr !== undefined ? String(profile.expectedSalaryPkr) : '');
    setPreferredLanguage(profile.preferredLanguage);
  }, [profile]);

  const loadCvs = useCallback(async () => {
    if (!user) return;
    setLoadingCvs(true);
    setCvError(null);
    try {
      const list = await listUserCvs(user.uid);
      setCvs(list);
    } catch {
      setCvError('Unable to load your saved CVs right now.');
    } finally {
      setLoadingCvs(false);
    }
  }, [user]);

  useEffect(() => {
    void loadCvs();
  }, [loadCvs]);

  const addRole = () => {
    const trimmed = roleInput.trim().slice(0, CV_LIMITS.TARGET_ROLE_MAX);
    if (!trimmed) return;
    if (targetRoles.length >= CV_LIMITS.TARGET_ROLES_MAX) return;
    if (!targetRoles.includes(trimmed)) {
      setTargetRoles([...targetRoles, trimmed]);
    }
    setRoleInput('');
  };

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) return;
    setProfileError(null);
    setProfileNotice(null);

    const combinedRoles = roleInput.trim()
      ? [...targetRoles, roleInput.trim()]
      : targetRoles;

    let cleanRoles: string[];
    let cleanSalary: number | undefined;
    try {
      cleanRoles = sanitizeTargetRoles(combinedRoles);
      cleanSalary = sanitizeSalaryPkr(salaryInput);
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Please check your profile inputs and try again.',
      );
      return;
    }

    setSavingProfile(true);
    try {
      await saveUserProfile(user.uid, {
        targetRoles: cleanRoles,
        city,
        experienceLevel,
        expectedSalaryPkr: cleanSalary,
        preferredLanguage,
      });
      setRoleInput('');
      await refreshProfile();
      setProfileNotice('Profile saved.');
    } catch {
      setProfileError('Unable to save your profile right now. Please try again.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveNewCv = async (
    title: string,
    sanitized: ParsedCvData,
    source: CvSource,
    fileName: string,
  ) => {
    if (!user) return;
    setSavingCv(true);
    setCvError(null);
    try {
      await saveCvDocument(user.uid, {
        title,
        fileName,
        source,
        status: 'active',
        parsed: sanitized,
      });
      await loadCvs();
      setCvPanel({ type: 'list' });
    } catch {
      setCvError('Unable to save your CV right now. Please try again.');
    } finally {
      setSavingCv(false);
    }
  };

  const handleSaveEditedCv = async (
    cv: StoredCvDoc,
    title: string,
    sanitized: ParsedCvData,
  ) => {
    if (!user) return;
    setSavingCv(true);
    setCvError(null);
    try {
      await saveCvDocument(
        user.uid,
        {
          title,
          fileName: cv.fileName,
          source: cv.source,
          status: cv.status,
          parsed: sanitized,
        },
        cv.id,
      );
      await loadCvs();
      setCvPanel({ type: 'list' });
    } catch {
      setCvError('Unable to update this CV right now. Please try again.');
    } finally {
      setSavingCv(false);
    }
  };

  const handleSetActive = async (cvId: string) => {
    if (!user) return;
    setCvError(null);
    try {
      await setActiveCv(user.uid, cvId);
      await loadCvs();
    } catch {
      setCvError('Unable to update active CV right now.');
    }
  };

  const handleArchiveToggle = async (cv: StoredCvDoc) => {
    if (!user) return;
    setCvError(null);
    try {
      const nextStatus = cv.status === 'archived' ? 'active' : 'archived';
      if (nextStatus === 'active') {
        await setActiveCv(user.uid, cv.id);
      } else {
        await updateCvStatus(user.uid, cv.id, 'archived');
      }
      await loadCvs();
    } catch {
      setCvError('Unable to update CV status right now.');
    }
  };

  const handleDeleteCv = async (cvId: string) => {
    if (!user) return;
    setCvError(null);
    try {
      await deleteCvDocument(user.uid, cvId);
      await loadCvs();
    } catch {
      setCvError('Unable to delete this CV right now.');
    }
  };

  const handleDeleteAllCvs = async () => {
    if (!user) return;
    setDeletingAll(true);
    setCvError(null);
    try {
      await deleteAllUserCvs(user.uid);
      setConfirmDeleteAll(false);
      await loadCvs();
    } catch {
      setCvError('Unable to delete your CV data right now.');
    } finally {
      setDeletingAll(false);
    }
  };

  const activeOrLatestCv = cvs.find((c) => c.status === 'active') ?? cvs[0];
  const checklistItems = [
    { label: 'CV added', done: cvs.length > 0 },
    { label: 'Target role set', done: (profile?.targetRoles?.length ?? 0) > 0 },
    { label: 'City set', done: Boolean(profile?.city?.trim()) },
    {
      label: 'Skills present',
      done: (activeOrLatestCv?.parsed.skills.length ?? 0) > 0,
    },
    { label: 'Expected salary set', done: profile?.expectedSalaryPkr !== undefined },
  ];

  const inputClass =
    'w-full px-3.5 py-2.5 text-sm rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)] text-[var(--perch-ink)] placeholder:text-[var(--perch-ink-muted)]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--perch-accent)]';

  return (
    <div className="space-y-8">
      <div className="space-y-1.5">
        <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-[var(--perch-ink)]">
          Profile &amp; CVs
        </h1>
        <p className="text-sm text-[var(--perch-ink-muted)]">
          Manage your career preferences and review your saved CVs.
        </p>
      </div>

      {/* Client-side Profile Completeness Checklist */}
      <section className="perch-card overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--perch-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
              Profile completeness
            </h2>
            <p className="text-xs text-[var(--perch-ink-muted)]">
              Calculated from your profile and active CV.
            </p>
          </div>
          <span className="text-xs font-semibold text-[var(--perch-ink-muted)] tabular-nums">
            {checklistItems.filter((item) => item.done).length} of {checklistItems.length} complete
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[var(--perch-border)]">
          {checklistItems.map((item) => (
            <div key={item.label} className="px-4 py-3.5 flex items-center gap-2.5">
              {item.done ? (
                <CheckCircle2 className="w-4 h-4 text-[var(--perch-accent)] shrink-0" aria-hidden="true" />
              ) : (
                <Circle
                  className="w-4 h-4 text-[var(--perch-ink-muted)] shrink-0"
                  aria-hidden="true"
                />
              )}
              <span className="text-xs sm:text-sm font-medium text-[var(--perch-ink)]">
                {item.label}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Career Basics Form */}
      <form onSubmit={handleSaveProfile} className="perch-card p-6 sm:p-7 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-heading text-lg font-semibold text-[var(--perch-ink)]">
            Career details
          </h2>
          {profileNotice && (
            <span className="text-xs font-semibold text-[var(--perch-accent)]">{profileNotice}</span>
          )}
        </div>

        {/* Target Roles */}
        <div className="space-y-2">
          <span className="text-xs font-medium text-[var(--perch-ink)]">
            Target roles * ({targetRoles.length}/{CV_LIMITS.TARGET_ROLES_MAX})
          </span>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={CV_LIMITS.TARGET_ROLE_MAX}
              disabled={targetRoles.length >= CV_LIMITS.TARGET_ROLES_MAX}
              value={roleInput}
              onChange={(e) => setRoleInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addRole();
                }
              }}
              placeholder="Add target role (max 3)"
              className={inputClass}
            />
            <button
              type="button"
              disabled={targetRoles.length >= CV_LIMITS.TARGET_ROLES_MAX}
              onClick={addRole}
              className="perch-btn px-4 py-2 text-xs font-medium border border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)] disabled:opacity-50 shrink-0 cursor-pointer"
            >
              Add role
            </button>
          </div>
          {targetRoles.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {targetRoles.map((role, idx) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => setTargetRoles(targetRoles.filter((_, i) => i !== idx))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[10px] border border-[var(--perch-border)] bg-[var(--perch-bg)] text-[var(--perch-ink)] hover:border-[var(--perch-danger)]/60 cursor-pointer"
                >
                  <span>{role}</span>
                  <span aria-hidden="true" className="text-[var(--perch-ink-muted)]">
                    ×
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--perch-ink)]">City</span>
            <input
              type="text"
              maxLength={CV_LIMITS.CITY_MAX}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g., Lahore, Karachi, Islamabad"
              className={inputClass}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--perch-ink)]">Experience level *</span>
            <select
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevel)}
              className={inputClass}
            >
              {EXPERIENCE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--perch-ink)]">
              Expected monthly salary (PKR, optional)
            </span>
            <input
              type="number"
              min={CV_LIMITS.SALARY_MIN_PKR}
              max={CV_LIMITS.SALARY_MAX_PKR}
              step={1000}
              value={salaryInput}
              onChange={(e) => setSalaryInput(e.target.value)}
              placeholder="e.g., 150000"
              className={inputClass}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--perch-ink)]">
              Preferred language *
            </span>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as PreferredLanguage)}
              className={inputClass}
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {profileError && (
          <div
            role="alert"
            className="p-3.5 rounded-[12px] border border-[var(--perch-danger)]/40 bg-[var(--perch-danger)]/8 flex items-center gap-2 text-sm text-[var(--perch-ink)]"
          >
            <AlertCircle className="w-4 h-4 text-[var(--perch-danger)] shrink-0" aria-hidden="true" />
            <span>{profileError}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="perch-btn px-6 py-2.5 text-sm font-semibold perch-primary disabled:opacity-60  cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--perch-accent)]"
          >
            {savingProfile ? 'Saving...' : 'Save profile'}
          </button>
        </div>
      </form>

      {/* CV Section */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-heading text-lg font-semibold text-[var(--perch-ink)]">
              Saved CVs
            </h2>
            <p className="text-xs sm:text-sm text-[var(--perch-ink-muted)]">
              Upload a new PDF to re-parse and review, or manage your saved CVs below.
            </p>
          </div>

          {cvPanel.type === 'list' && (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setCvPanel({ type: 'upload' })}
                className="perch-btn inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold perch-primary  cursor-pointer"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>Add new CV</span>
              </button>

              {cvs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAll(true)}
                  className="perch-btn inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium border border-[var(--perch-danger)]/40 text-[var(--perch-danger)] hover:bg-[var(--perch-danger)]/10 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  <span>Delete all my CV data</span>
                </button>
              )}
            </div>
          )}
        </div>

        {cvError && (
          <div
            role="alert"
            className="perch-card p-4 border-[var(--perch-danger)]/40 bg-[var(--perch-danger)]/8 flex items-center gap-2.5 text-sm text-[var(--perch-ink)]"
          >
            <AlertCircle className="w-4 h-4 text-[var(--perch-danger)] shrink-0" aria-hidden="true" />
            <span>{cvError}</span>
          </div>
        )}

        {cvPanel.type === 'upload' && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setCvPanel({ type: 'list' })}
                className="text-xs font-medium text-[var(--perch-ink-muted)] hover:text-[var(--perch-ink)] cursor-pointer"
              >
                Cancel
              </button>
            </div>
            <CvUploadDropzone
              onParsed={(parsed, fileName) =>
                setCvPanel({
                  type: 'review-new',
                  source: 'upload',
                  fileName,
                  title: fileName.replace(/\.pdf$/i, '').trim() || 'Uploaded CV',
                  parsed,
                })
              }
              onManualEntry={() =>
                setCvPanel({
                  type: 'review-new',
                  source: 'manual',
                  fileName: 'manual-entry',
                  title: 'My CV',
                  parsed: createEmptyParsedCv('good'),
                })
              }
            />
          </div>
        )}

        {cvPanel.type === 'review-new' && (
          <CvReviewEditor
            initialTitle={cvPanel.title}
            source={cvPanel.source}
            initialParsed={cvPanel.parsed}
            submitLabel="Save CV"
            submitting={savingCv}
            backLabel="Cancel"
            onBack={() => setCvPanel({ type: 'list' })}
            onSubmit={(title, sanitized) =>
              handleSaveNewCv(title, sanitized, cvPanel.source, cvPanel.fileName)
            }
          />
        )}

        {cvPanel.type === 'edit-existing' && (
          <CvReviewEditor
            initialTitle={cvPanel.cv.title}
            source={cvPanel.cv.source}
            initialParsed={cvPanel.cv.parsed}
            submitLabel="Save changes"
            submitting={savingCv}
            backLabel="Cancel"
            onBack={() => setCvPanel({ type: 'list' })}
            onSubmit={(title, sanitized) =>
              handleSaveEditedCv(cvPanel.cv, title, sanitized)
            }
          />
        )}

        {cvPanel.type === 'list' && (
          <>
            {loadingCvs ? (
              <PageSkeleton />
            ) : cvs.length === 0 ? (
              <div className="perch-card p-8 text-center space-y-4">
                <div className="mx-auto w-12 h-12 rounded-[16px] bg-[var(--perch-accent)]/12 text-[var(--perch-accent)] flex items-center justify-center">
                  <FileText className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
                    No CVs saved yet
                  </h3>
                  <p className="text-sm text-[var(--perch-ink-muted)]">
                    Upload a PDF CV or enter your background manually to get started.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCvPanel({ type: 'upload' })}
                  className="perch-btn inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold perch-primary  cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Add CV</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {cvs.map((cv) => (
                  <article
                    key={cv.id}
                    className="perch-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--perch-ink-muted)]">
                        <span
                          className={`font-semibold ${
                            cv.status === 'active'
                              ? 'text-[var(--perch-accent)]'
                              : 'text-[var(--perch-ink-muted)]'
                          }`}
                        >
                          {cv.status === 'active'
                            ? 'Active'
                            : cv.status === 'archived'
                              ? 'Archived'
                              : 'Draft'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{cv.source === 'upload' ? 'Uploaded PDF' : 'Manual entry'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">Updated {formatDate(cv.updatedAtMs)}</span>
                      </div>

                      <h3 className="font-heading text-base font-semibold text-[var(--perch-ink)] truncate">
                        {cv.title}
                      </h3>

                      <p className="text-xs text-[var(--perch-ink-muted)] tabular-nums">
                        {cv.parsed.experience.length} roles · {cv.parsed.education.length} education
                        · {cv.parsed.skills.length} skills
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {cv.status !== 'active' && (
                        <button
                          type="button"
                          onClick={() => void handleSetActive(cv.id)}
                          className="perch-btn px-3.5 py-2 text-xs font-semibold bg-[var(--perch-accent)]/12 text-[var(--perch-accent)] hover:bg-[var(--perch-accent)] hover:text-white cursor-pointer"
                        >
                          Set active
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setCvPanel({ type: 'edit-existing', cv })}
                        className="perch-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)] text-[var(--perch-ink)] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleArchiveToggle(cv)}
                        className="perch-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)] text-[var(--perch-ink)] cursor-pointer"
                      >
                        <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{cv.status === 'archived' ? 'Restore' : 'Archive'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteCv(cv.id)}
                        aria-label={`Delete ${cv.title}`}
                        className="perch-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[var(--perch-danger)]/35 text-[var(--perch-danger)] hover:bg-[var(--perch-danger)]/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {/* Delete All Confirmation Dialog */}
      {confirmDeleteAll && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-all-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
        >
          <div className="perch-card max-w-md w-full p-6 sm:p-7 space-y-5">
            <div className="space-y-2">
              <h2
                id="delete-all-title"
                className="font-heading text-lg font-bold text-[var(--perch-ink)]"
              >
                Delete all CV data?
              </h2>
              <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed">
                This will permanently remove all saved CVs from your private workspace. Your
                career preferences will stay, and you can upload a new CV anytime.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={deletingAll}
                onClick={() => setConfirmDeleteAll(false)}
                className="perch-btn px-4 py-2.5 text-sm font-medium border border-[var(--perch-border)] bg-[var(--perch-bg)] text-[var(--perch-ink)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingAll}
                onClick={() => void handleDeleteAllCvs()}
                className="perch-btn px-5 py-2.5 text-sm font-semibold bg-[var(--perch-danger)] hover:bg-[var(--perch-danger)] disabled:opacity-60 text-white cursor-pointer"
              >
                {deletingAll ? 'Deleting...' : 'Yes, delete all CV data'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Developer-only AI diagnostics (hidden in production) */}
      {import.meta.env.DEV && (
        <section className="perch-card p-6 sm:p-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="font-heading text-base font-bold text-[var(--perch-ink)]">
                Developer settings
              </h2>
              <p className="text-xs text-[var(--perch-ink-muted)]">
                Visible only when NODE_ENV is not production. Runs one tiny test call via{' '}
                <code className="font-mono">GET /api/ai/status</code> (max 5/min).
              </p>
            </div>
            <button
              type="button"
              disabled={checkingAiStatus}
              onClick={() => void handleCheckAiStatus()}
              className="perch-btn inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold border border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)] text-[var(--perch-ink)] disabled:opacity-60 cursor-pointer"
            >
              {checkingAiStatus && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>{checkingAiStatus ? 'Checking...' : 'Check AI status'}</span>
            </button>
          </div>

          {aiStatusError && (
            <p className="text-xs text-[var(--perch-danger)]" role="alert">
              {aiStatusError}
            </p>
          )}

          {aiStatusResult && (
            <div className="overflow-x-auto rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--perch-border)] text-[var(--perch-ink-muted)]">
                  <tr>
                    <th scope="col" className="px-3.5 py-2 font-semibold">
                      Role
                    </th>
                    <th scope="col" className="px-3.5 py-2 font-semibold">
                      Model
                    </th>
                    <th scope="col" className="px-3.5 py-2 font-semibold">
                      Status
                    </th>
                    <th scope="col" className="px-3.5 py-2 font-semibold">
                      Error code
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--perch-border)] font-mono">
                  {aiStatusResult.map((row) => (
                    <tr key={`${row.role}-${row.model}`}>
                      <td className="px-3.5 py-2 text-[var(--perch-ink)]">{row.role}</td>
                      <td className="px-3.5 py-2 text-[var(--perch-ink)]">{row.model}</td>
                      <td className="px-3.5 py-2">
                        <span className={row.ok ? 'text-[var(--perch-accent)]' : 'text-[var(--perch-danger)]'}>
                          {row.ok ? 'OK' : 'Failed'}
                        </span>
                      </td>
                      <td className="px-3.5 py-2 text-[var(--perch-ink-muted)]">
                        {row.errorCode ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
