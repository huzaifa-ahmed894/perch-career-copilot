import React, { useState } from 'react';
import { AlertCircle, ArrowRight } from 'lucide-react';
import {
  CV_LIMITS,
  createEmptyParsedCv,
  type CvSource,
  type ExperienceLevel,
  type ParsedCvData,
  type PreferredLanguage,
} from '../../shared/cv';
import { useAuth } from '../context/AuthContext';
import { saveCvDocument, saveUserProfile } from '../lib/collections';
import { sanitizeSalaryPkr, sanitizeTargetRoles } from '../lib/validation';
import { CvReviewEditor } from './CvReviewEditor';
import { CvUploadDropzone } from './CvUploadDropzone';
import { UrduText } from './UrduText';

type OnboardingStep = 1 | 2 | 3;

const EXPERIENCE_OPTIONS: { value: ExperienceLevel; label: string }[] = [
  { value: 'fresh_graduate', label: 'Fresh graduate (0–1 year)' },
  { value: 'early_career', label: 'Early career (1–3 years)' },
  { value: 'mid_level', label: 'Mid-level (3–7 years)' },
  { value: 'senior', label: 'Senior (7+ years)' },
];

const LANGUAGE_OPTIONS: { value: PreferredLanguage; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'ur', label: 'Urdu (اردو)' },
  { value: 'roman_ur', label: 'Roman Urdu' },
];

export function OnboardingFlow() {
  const { user, refreshProfile } = useAuth();
  const [step, setStep] = useState<OnboardingStep>(1);

  // Step 1 -> Step 2 state
  const [cvSource, setCvSource] = useState<CvSource>('upload');
  const [cvFileName, setCvFileName] = useState('');
  const [cvTitle, setCvTitle] = useState('My Primary CV');
  const [parsedCv, setParsedCv] = useState<ParsedCvData>(() => createEmptyParsedCv('partial'));

  // Step 3 state
  const [targetRoles, setTargetRoles] = useState<string[]>([]);
  const [roleInput, setRoleInput] = useState('');
  const [city, setCity] = useState('');
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>('early_career');
  const [salaryInput, setSalaryInput] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState<PreferredLanguage>('en');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleParsed = (parsed: ParsedCvData, fileName: string) => {
    setCvSource('upload');
    setCvFileName(fileName);
    const baseName = fileName.replace(/\.pdf$/i, '').trim() || 'Uploaded CV';
    setCvTitle(baseName.slice(0, CV_LIMITS.CV_TITLE_MAX));
    setParsedCv(parsed);
    if (parsed.city && !city) {
      setCity(parsed.city);
    }
    setStep(2);
  };

  const handleManualEntry = () => {
    setCvSource('manual');
    setCvFileName('manual-entry');
    setCvTitle('My CV');
    setParsedCv(createEmptyParsedCv('good'));
    setStep(2);
  };

  const handleReviewComplete = (title: string, sanitized: ParsedCvData) => {
    setCvTitle(title);
    setParsedCv(sanitized);
    if (sanitized.city && !city) {
      setCity(sanitized.city);
    }
    setStep(3);
  };

  const addRole = () => {
    const trimmed = roleInput.trim().slice(0, CV_LIMITS.TARGET_ROLE_MAX);
    if (!trimmed) return;
    if (targetRoles.length >= CV_LIMITS.TARGET_ROLES_MAX) return;
    if (!targetRoles.includes(trimmed)) {
      setTargetRoles([...targetRoles, trimmed]);
    }
    setRoleInput('');
  };

  const removeRole = (idx: number) => {
    setTargetRoles(targetRoles.filter((_, i) => i !== idx));
  };

  const handleFinish = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) return;
    setError(null);

    const combinedRoles = roleInput.trim()
      ? [...targetRoles, roleInput.trim()]
      : targetRoles;

    let cleanRoles: string[];
    let cleanSalary: number | undefined;
    try {
      cleanRoles = sanitizeTargetRoles(combinedRoles);
      cleanSalary = sanitizeSalaryPkr(salaryInput);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Please check your career details and try again.',
      );
      return;
    }

    setSaving(true);
    try {
      await saveUserProfile(user.uid, {
        targetRoles: cleanRoles,
        city,
        experienceLevel,
        expectedSalaryPkr: cleanSalary,
        preferredLanguage,
      });

      await saveCvDocument(user.uid, {
        title: cvTitle,
        fileName: cvFileName,
        source: cvSource,
        status: 'active',
        parsed: parsedCv,
      });

      await refreshProfile();
    } catch {
      setError('We could not save your profile right now. Please check your entries and try again.');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full px-3.5 py-2.5 text-sm rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)] text-[var(--perch-ink)] placeholder:text-[var(--perch-ink-muted)]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]';

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <div className="space-y-2">
        <p className="text-sm font-medium text-[#10B981]">Chalo shuru karein · Setup</p>
        <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-[var(--perch-ink)]">
          Set up your career profile
        </h1>
        <p className="text-sm text-[var(--perch-ink-muted)]">
          Three quick steps so Perch knows your background and target roles.
        </p>
        <UrduText className="text-base text-[var(--perch-ink)]">
          آئیے آپ کا پروفائل اور سی وی ترتیب دیں
        </UrduText>
      </div>

      {/* Step Indicator */}
      <div className="grid grid-cols-3 gap-3 text-xs sm:text-sm">
        {[
          { num: 1 as const, label: '01. Upload CV' },
          { num: 2 as const, label: '02. Review & Edit' },
          { num: 3 as const, label: '03. Career Basics' },
        ].map((item) => {
          const active = step === item.num;
          const done = step > item.num;
          return (
            <div
              key={item.num}
              className={`px-4 py-3 rounded-[14px] border font-medium truncate ${
                active
                  ? 'border-[#10B981] bg-[#10B981]/10 text-[#10B981]'
                  : done
                    ? 'border-[var(--perch-border)] bg-[var(--perch-surface)] text-[var(--perch-ink)]'
                    : 'border-[var(--perch-border)] bg-[var(--perch-surface)]/50 text-[var(--perch-ink-muted)]'
              }`}
            >
              {item.label}
            </div>
          );
        })}
      </div>

      {step === 1 && (
        <CvUploadDropzone onParsed={handleParsed} onManualEntry={handleManualEntry} />
      )}

      {step === 2 && (
        <CvReviewEditor
          initialTitle={cvTitle}
          source={cvSource}
          initialParsed={parsedCv}
          submitLabel="Continue to Career Basics"
          backLabel="Back to Upload"
          onBack={() => setStep(1)}
          onSubmit={handleReviewComplete}
        />
      )}

      {step === 3 && (
        <form onSubmit={handleFinish} className="perch-card p-6 sm:p-8 space-y-6">
          <div className="space-y-1">
            <h2 className="font-heading text-lg font-semibold text-[var(--perch-ink)]">
              Career basics
            </h2>
            <p className="text-sm text-[var(--perch-ink-muted)]">
              Tell Perch what roles you are targeting and your preferred language.
            </p>
          </div>

          {/* Target Roles (max 3) */}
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
                placeholder="e.g., Backend Engineer, Data Analyst"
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
                    onClick={() => removeRole(idx)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[10px] border border-[var(--perch-border)] bg-[var(--perch-bg)] text-[var(--perch-ink)] hover:border-[#EF4444]/60 cursor-pointer"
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
                placeholder="e.g., Karachi, Lahore, Islamabad"
                className={inputClass}
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-medium text-[var(--perch-ink)]">
                Experience level *
              </span>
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

          {error && (
            <div
              role="alert"
              className="perch-card p-4 border-[#EF4444]/40 bg-[#EF4444]/8 flex items-center gap-2.5 text-sm text-[var(--perch-ink)]"
            >
              <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setStep(2)}
              className="perch-btn px-5 py-3 text-sm font-medium border border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)] text-[var(--perch-ink)] cursor-pointer"
            >
              Back to Review
            </button>

            <button
              type="submit"
              disabled={saving}
              className="perch-btn inline-flex items-center gap-2 px-7 py-3 text-sm font-semibold bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
            >
              <span>{saving ? 'Saving profile...' : 'Save & go to Dashboard'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
