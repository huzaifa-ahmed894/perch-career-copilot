import React, { useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import {
  CV_LIMITS,
  sanitizeParsedCv,
  type CvEducationItem,
  type CvExperienceItem,
  type CvProjectItem,
  type CvSource,
  type ParsedCvData,
} from '../../shared/cv';
import { assertUnderMaxBytes } from '../lib/validation';

interface CvReviewEditorProps {
  initialTitle: string;
  source: CvSource;
  initialParsed: ParsedCvData;
  submitLabel: string;
  submitting?: boolean;
  onBack?: () => void;
  backLabel?: string;
  onSubmit: (title: string, sanitized: ParsedCvData) => void | Promise<void>;
}

export function CvReviewEditor({
  initialTitle,
  source,
  initialParsed,
  submitLabel,
  submitting = false,
  onBack,
  backLabel = 'Back',
  onSubmit,
}: CvReviewEditorProps) {
  const [title, setTitle] = useState(initialTitle || 'My CV');
  const [data, setData] = useState<ParsedCvData>(() => sanitizeParsedCv(initialParsed));
  const [skillInput, setSkillInput] = useState('');
  const [languageInput, setLanguageInput] = useState('');
  const [certInput, setCertInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const updateField = <K extends keyof ParsedCvData>(key: K, value: ParsedCvData[K]) => {
    setData((prev) => ({ ...prev, [key]: value }));
  };

  // --- Education helpers ---
  const addEducation = () => {
    if (data.education.length >= CV_LIMITS.EDUCATION_MAX) return;
    updateField('education', [...data.education, { degree: '', institution: '', year: '' }]);
  };

  const updateEducation = (idx: number, patch: Partial<CvEducationItem>) => {
    const next = data.education.map((item, i) => (i === idx ? { ...item, ...patch } : item));
    updateField('education', next);
  };

  const removeEducation = (idx: number) => {
    updateField(
      'education',
      data.education.filter((_, i) => i !== idx),
    );
  };

  // --- Experience helpers ---
  const addExperience = () => {
    if (data.experience.length >= CV_LIMITS.EXPERIENCE_MAX) return;
    updateField('experience', [
      ...data.experience,
      { title: '', company: '', duration: '', highlights: [''] },
    ]);
  };

  const updateExperience = (idx: number, patch: Partial<CvExperienceItem>) => {
    const next = data.experience.map((item, i) => (i === idx ? { ...item, ...patch } : item));
    updateField('experience', next);
  };

  const removeExperience = (idx: number) => {
    updateField(
      'experience',
      data.experience.filter((_, i) => i !== idx),
    );
  };

  // --- Project helpers ---
  const addProject = () => {
    if (data.projects.length >= CV_LIMITS.PROJECTS_MAX) return;
    updateField('projects', [...data.projects, { name: '', description: '', tech: [] }]);
  };

  const updateProject = (idx: number, patch: Partial<CvProjectItem>) => {
    const next = data.projects.map((item, i) => (i === idx ? { ...item, ...patch } : item));
    updateField('projects', next);
  };

  const removeProject = (idx: number) => {
    updateField(
      'projects',
      data.projects.filter((_, i) => i !== idx),
    );
  };

  // --- List tag helpers ---
  const addStringItems = (
    key: 'skills' | 'languages' | 'certifications',
    rawInput: string,
    maxItems: number,
    maxLen: number,
    clearInput: () => void,
  ) => {
    const candidates = rawInput
      .split(',')
      .map((s) => s.trim().slice(0, maxLen))
      .filter((s) => s.length > 0);
    if (candidates.length === 0) return;
    const current = data[key];
    const merged = [...current];
    for (const c of candidates) {
      if (merged.length >= maxItems) break;
      if (!merged.includes(c)) merged.push(c);
    }
    updateField(key, merged);
    clearInput();
  };

  const removeStringItem = (key: 'skills' | 'languages' | 'certifications', idx: number) => {
    updateField(
      key,
      data[key].filter((_, i) => i !== idx),
    );
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const trimmedTitle = title.trim().slice(0, CV_LIMITS.CV_TITLE_MAX);
    if (!trimmedTitle) {
      setFormError('Please provide a title for this CV.');
      return;
    }

    const sanitized = sanitizeParsedCv({
      ...data,
      skills: skillInput.trim()
        ? [
            ...data.skills,
            ...skillInput
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          ]
        : data.skills,
      languages: languageInput.trim()
        ? [
            ...data.languages,
            ...languageInput
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          ]
        : data.languages,
      certifications: certInput.trim()
        ? [
            ...data.certifications,
            ...certInput
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          ]
        : data.certifications,
    });

    try {
      assertUnderMaxBytes(sanitized, CV_LIMITS.MAX_FIRESTORE_DOC_BYTES);
    } catch {
      setFormError('Your CV details exceed the maximum saved size. Please shorten some text.');
      return;
    }

    void onSubmit(trimmedTitle, sanitized);
  };

  const qualityBannerStyle =
    data.parseQuality === 'good'
      ? 'border-[var(--perch-accent)]/35 bg-[var(--perch-accent)]/10'
      : data.parseQuality === 'partial'
        ? 'border-[var(--perch-warn)]/40 bg-[var(--perch-warn)]/10'
        : 'border-[var(--perch-danger)]/40 bg-[var(--perch-danger)]/10';

  const inputClass =
    'w-full px-3.5 py-2.5 text-sm rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)] text-[var(--perch-ink)] placeholder:text-[var(--perch-ink-muted)]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--perch-accent)]';

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Parse Quality & Honest AI Label Banner */}
      {source === 'upload' && (
        <div className={`perch-card p-5 space-y-2 ${qualityBannerStyle}`}>
          <div className="flex items-start gap-3">
            {data.parseQuality === 'good' ? (
              <CheckCircle2 className="w-5 h-5 text-[var(--perch-accent)] shrink-0 mt-0.5" aria-hidden="true" />
            ) : data.parseQuality === 'partial' ? (
              <AlertTriangle
                className="w-5 h-5 text-[var(--perch-warn)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
            ) : (
              <AlertCircle className="w-5 h-5 text-[var(--perch-danger)] shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[var(--perch-ink)]">
                Parsed by AI, please check carefully · Quality:{' '}
                {data.parseQuality === 'good'
                  ? 'Good'
                  : data.parseQuality === 'partial'
                    ? 'Partial'
                    : 'Poor'}
              </p>
              <p className="text-xs sm:text-sm text-[var(--perch-ink-muted)]">
                {data.parseQuality === 'poor'
                  ? 'This PDF looks scanned or hard to read. You can edit or type your details manually below.'
                  : 'Review each section below and fix anything that looks incomplete before saving.'}
              </p>
            </div>
          </div>
          {data.warnings.length > 0 && (
            <ul className="pl-8 list-disc text-xs sm:text-sm text-[var(--perch-ink)] space-y-1">
              {data.warnings.map((warning, i) => (
                <li key={i}>{warning}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* CV Title & Contact / Summary */}
      <section className="perch-card p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
            Basic Details
          </h2>
          <p className="text-xs text-[var(--perch-ink-muted)]">
            Do not enter CNIC numbers, date of birth, or home street addresses.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1.5 sm:col-span-2">
            <span className="text-xs font-medium text-[var(--perch-ink)]">CV Title *</span>
            <input
              type="text"
              required
              maxLength={CV_LIMITS.CV_TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Frontend Engineer CV"
              className={inputClass}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--perch-ink)]">Full name</span>
            <input
              type="text"
              maxLength={CV_LIMITS.FULL_NAME_MAX}
              value={data.fullName ?? ''}
              onChange={(e) => updateField('fullName', e.target.value || null)}
              placeholder="e.g., Sana Tariq"
              className={inputClass}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--perch-ink)]">City</span>
            <input
              type="text"
              maxLength={CV_LIMITS.CITY_MAX}
              value={data.city ?? ''}
              onChange={(e) => updateField('city', e.target.value || null)}
              placeholder="e.g., Lahore"
              className={inputClass}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--perch-ink)]">Email</span>
            <input
              type="email"
              maxLength={CV_LIMITS.EMAIL_MAX}
              value={data.email ?? ''}
              onChange={(e) => updateField('email', e.target.value || null)}
              placeholder="name@example.com"
              className={inputClass}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--perch-ink)]">Phone</span>
            <input
              type="text"
              maxLength={CV_LIMITS.PHONE_MAX}
              value={data.phone ?? ''}
              onChange={(e) => updateField('phone', e.target.value || null)}
              placeholder="+92 300 0000000"
              className={inputClass}
            />
          </label>

          <label className="space-y-1.5 sm:col-span-2">
            <span className="text-xs font-medium text-[var(--perch-ink)]">Summary</span>
            <textarea
              rows={3}
              maxLength={CV_LIMITS.SUMMARY_MAX}
              value={data.summary ?? ''}
              onChange={(e) => updateField('summary', e.target.value || null)}
              placeholder="Brief overview of your background and strengths..."
              className={inputClass}
            />
          </label>
        </div>
      </section>

      {/* Experience */}
      <section className="perch-card p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
            Experience ({data.experience.length}/{CV_LIMITS.EXPERIENCE_MAX})
          </h2>
          <button
            type="button"
            disabled={data.experience.length >= CV_LIMITS.EXPERIENCE_MAX}
            onClick={addExperience}
            className="perch-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)] disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add role</span>
          </button>
        </div>

        {data.experience.length === 0 ? (
          <p className="text-sm text-[var(--perch-ink-muted)]">
            No work experience added yet. Fresh graduates can skip this or add internships.
          </p>
        ) : (
          <div className="space-y-4">
            {data.experience.map((exp, idx) => (
              <div
                key={idx}
                className="p-4 rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)]/50 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--perch-ink-muted)] tabular-nums">
                    Role {idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeExperience(idx)}
                    aria-label={`Remove experience ${idx + 1}`}
                    className="inline-flex items-center gap-1 text-xs text-[var(--perch-danger)] hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    maxLength={CV_LIMITS.JOB_TITLE_MAX}
                    value={exp.title}
                    onChange={(e) => updateExperience(idx, { title: e.target.value })}
                    placeholder="Job title"
                    className={inputClass}
                  />
                  <input
                    type="text"
                    maxLength={CV_LIMITS.COMPANY_MAX}
                    value={exp.company}
                    onChange={(e) => updateExperience(idx, { company: e.target.value })}
                    placeholder="Company"
                    className={inputClass}
                  />
                  <input
                    type="text"
                    maxLength={CV_LIMITS.DURATION_MAX}
                    value={exp.duration}
                    onChange={(e) => updateExperience(idx, { duration: e.target.value })}
                    placeholder="e.g., Jan 2023 – Present"
                    className={inputClass}
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--perch-ink-muted)]">
                      Highlights (max {CV_LIMITS.HIGHLIGHTS_PER_ROLE_MAX})
                    </span>
                    <button
                      type="button"
                      disabled={exp.highlights.length >= CV_LIMITS.HIGHLIGHTS_PER_ROLE_MAX}
                      onClick={() =>
                        updateExperience(idx, { highlights: [...exp.highlights, ''] })
                      }
                      className="text-xs font-medium text-[var(--perch-accent)] hover:underline disabled:opacity-50 cursor-pointer"
                    >
                      + Add highlight
                    </button>
                  </div>
                  {exp.highlights.map((hl, hlIdx) => (
                    <div key={hlIdx} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={CV_LIMITS.HIGHLIGHT_MAX}
                        value={hl}
                        onChange={(e) => {
                          const nextHl = exp.highlights.map((item, j) =>
                            j === hlIdx ? e.target.value : item,
                          );
                          updateExperience(idx, { highlights: nextHl });
                        }}
                        placeholder="Key outcome or responsibility..."
                        className={inputClass}
                      />
                      <button
                        type="button"
                        aria-label="Remove highlight"
                        onClick={() =>
                          updateExperience(idx, {
                            highlights: exp.highlights.filter((_, j) => j !== hlIdx),
                          })
                        }
                        className="p-2 text-[var(--perch-ink-muted)] hover:text-[var(--perch-danger)] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Education */}
      <section className="perch-card p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
            Education ({data.education.length}/{CV_LIMITS.EDUCATION_MAX})
          </h2>
          <button
            type="button"
            disabled={data.education.length >= CV_LIMITS.EDUCATION_MAX}
            onClick={addEducation}
            className="perch-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)] disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add education</span>
          </button>
        </div>

        {data.education.length === 0 ? (
          <p className="text-sm text-[var(--perch-ink-muted)]">No education entries added yet.</p>
        ) : (
          <div className="space-y-3">
            {data.education.map((edu, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center p-3.5 rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)]/50"
              >
                <input
                  type="text"
                  maxLength={CV_LIMITS.DEGREE_MAX}
                  value={edu.degree}
                  onChange={(e) => updateEducation(idx, { degree: e.target.value })}
                  placeholder="Degree (e.g., BS Computer Science)"
                  className={`${inputClass} sm:col-span-5`}
                />
                <input
                  type="text"
                  maxLength={CV_LIMITS.INSTITUTION_MAX}
                  value={edu.institution}
                  onChange={(e) => updateEducation(idx, { institution: e.target.value })}
                  placeholder="University / Institution"
                  className={`${inputClass} sm:col-span-4`}
                />
                <input
                  type="text"
                  maxLength={CV_LIMITS.YEAR_MAX}
                  value={edu.year}
                  onChange={(e) => updateEducation(idx, { year: e.target.value })}
                  placeholder="Year"
                  className={`${inputClass} sm:col-span-2`}
                />
                <button
                  type="button"
                  onClick={() => removeEducation(idx)}
                  aria-label={`Remove education ${idx + 1}`}
                  className="sm:col-span-1 justify-self-end p-2 text-[var(--perch-ink-muted)] hover:text-[var(--perch-danger)] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Projects */}
      <section className="perch-card p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
            Projects ({data.projects.length}/{CV_LIMITS.PROJECTS_MAX})
          </h2>
          <button
            type="button"
            disabled={data.projects.length >= CV_LIMITS.PROJECTS_MAX}
            onClick={addProject}
            className="perch-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)] disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add project</span>
          </button>
        </div>

        {data.projects.length === 0 ? (
          <p className="text-sm text-[var(--perch-ink-muted)]">No projects added yet.</p>
        ) : (
          <div className="space-y-3">
            {data.projects.map((proj, idx) => (
              <div
                key={idx}
                className="p-4 rounded-[12px] border border-[var(--perch-border)] bg-[var(--perch-bg)]/50 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    maxLength={CV_LIMITS.PROJECT_NAME_MAX}
                    value={proj.name}
                    onChange={(e) => updateProject(idx, { name: e.target.value })}
                    placeholder="Project name"
                    className={inputClass}
                  />
                  <button
                    type="button"
                    onClick={() => removeProject(idx)}
                    aria-label={`Remove project ${idx + 1}`}
                    className="p-2 text-[var(--perch-ink-muted)] hover:text-[var(--perch-danger)] cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
                <textarea
                  rows={2}
                  maxLength={CV_LIMITS.PROJECT_DESC_MAX}
                  value={proj.description}
                  onChange={(e) => updateProject(idx, { description: e.target.value })}
                  placeholder="Short description of what you built and the result..."
                  className={inputClass}
                />
                <input
                  type="text"
                  value={proj.tech.join(', ')}
                  onChange={(e) =>
                    updateProject(idx, {
                      tech: e.target.value
                        .split(',')
                        .map((s) => s.trim().slice(0, CV_LIMITS.TECH_ITEM_MAX))
                        .slice(0, CV_LIMITS.TECH_PER_PROJECT_MAX),
                    })
                  }
                  placeholder="Technologies (comma-separated, e.g., React, Node.js, PostgreSQL)"
                  className={inputClass}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Skills, Languages & Certifications */}
      <section className="perch-card p-6 space-y-5">
        <h2 className="font-heading text-base font-semibold text-[var(--perch-ink)]">
          Skills, Languages & Certifications
        </h2>

        {/* Skills */}
        <div className="space-y-2">
          <span className="text-xs font-medium text-[var(--perch-ink)]">
            Skills ({data.skills.length}/{CV_LIMITS.SKILLS_MAX})
          </span>
          <div className="flex gap-2">
            <input
              type="text"
              value={skillInput}
              onChange={(e) => setSkillInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addStringItems('skills', skillInput, CV_LIMITS.SKILLS_MAX, CV_LIMITS.SKILL_MAX, () =>
                    setSkillInput(''),
                  );
                }
              }}
              placeholder="Add skill(s) separated by commas (e.g., TypeScript, SQL)"
              className={inputClass}
            />
            <button
              type="button"
              onClick={() =>
                addStringItems('skills', skillInput, CV_LIMITS.SKILLS_MAX, CV_LIMITS.SKILL_MAX, () =>
                  setSkillInput(''),
                )
              }
              className="perch-btn px-4 py-2 text-xs font-medium border border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)] shrink-0 cursor-pointer"
            >
              Add
            </button>
          </div>
          {data.skills.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {data.skills.map((skill, idx) => (
                <button
                  key={`${skill}-${idx}`}
                  type="button"
                  onClick={() => removeStringItem('skills', idx)}
                  title="Remove skill"
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-[10px] border border-[var(--perch-border)] bg-[var(--perch-bg)] text-[var(--perch-ink)] hover:border-[var(--perch-danger)]/60 cursor-pointer"
                >
                  <span>{skill}</span>
                  <span aria-hidden="true" className="text-[var(--perch-ink-muted)]">
                    ×
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Languages */}
        <div className="space-y-2">
          <span className="text-xs font-medium text-[var(--perch-ink)]">
            Languages ({data.languages.length}/{CV_LIMITS.LANGUAGES_MAX})
          </span>
          <div className="flex gap-2">
            <input
              type="text"
              value={languageInput}
              onChange={(e) => setLanguageInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addStringItems(
                    'languages',
                    languageInput,
                    CV_LIMITS.LANGUAGES_MAX,
                    CV_LIMITS.LANGUAGE_MAX,
                    () => setLanguageInput(''),
                  );
                }
              }}
              placeholder="e.g., English, Urdu, Punjabi"
              className={inputClass}
            />
            <button
              type="button"
              onClick={() =>
                addStringItems(
                  'languages',
                  languageInput,
                  CV_LIMITS.LANGUAGES_MAX,
                  CV_LIMITS.LANGUAGE_MAX,
                  () => setLanguageInput(''),
                )
              }
              className="perch-btn px-4 py-2 text-xs font-medium border border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)] shrink-0 cursor-pointer"
            >
              Add
            </button>
          </div>
          {data.languages.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {data.languages.map((lang, idx) => (
                <button
                  key={`${lang}-${idx}`}
                  type="button"
                  onClick={() => removeStringItem('languages', idx)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-[10px] border border-[var(--perch-border)] bg-[var(--perch-bg)] text-[var(--perch-ink)] hover:border-[var(--perch-danger)]/60 cursor-pointer"
                >
                  <span>{lang}</span>
                  <span aria-hidden="true" className="text-[var(--perch-ink-muted)]">
                    ×
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Certifications */}
        <div className="space-y-2">
          <span className="text-xs font-medium text-[var(--perch-ink)]">
            Certifications ({data.certifications.length}/{CV_LIMITS.CERTIFICATIONS_MAX})
          </span>
          <div className="flex gap-2">
            <input
              type="text"
              value={certInput}
              onChange={(e) => setCertInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addStringItems(
                    'certifications',
                    certInput,
                    CV_LIMITS.CERTIFICATIONS_MAX,
                    CV_LIMITS.CERTIFICATION_MAX,
                    () => setCertInput(''),
                  );
                }
              }}
              placeholder="e.g., AWS Cloud Practitioner"
              className={inputClass}
            />
            <button
              type="button"
              onClick={() =>
                addStringItems(
                  'certifications',
                  certInput,
                  CV_LIMITS.CERTIFICATIONS_MAX,
                  CV_LIMITS.CERTIFICATION_MAX,
                  () => setCertInput(''),
                )
              }
              className="perch-btn px-4 py-2 text-xs font-medium border border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)] shrink-0 cursor-pointer"
            >
              Add
            </button>
          </div>
          {data.certifications.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {data.certifications.map((cert, idx) => (
                <button
                  key={`${cert}-${idx}`}
                  type="button"
                  onClick={() => removeStringItem('certifications', idx)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-[10px] border border-[var(--perch-border)] bg-[var(--perch-bg)] text-[var(--perch-ink)] hover:border-[var(--perch-danger)]/60 cursor-pointer"
                >
                  <span>{cert}</span>
                  <span aria-hidden="true" className="text-[var(--perch-ink-muted)]">
                    ×
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {formError && (
        <div
          role="alert"
          className="perch-card p-4 border-[var(--perch-danger)]/40 bg-[var(--perch-danger)]/8 flex items-center gap-2.5 text-sm text-[var(--perch-ink)]"
        >
          <AlertCircle className="w-4 h-4 text-[var(--perch-danger)] shrink-0" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {onBack ? (
          <button
            type="button"
            disabled={submitting}
            onClick={onBack}
            className="perch-btn px-5 py-3 text-sm font-medium border border-[var(--perch-border)] bg-[var(--perch-surface)] hover:bg-[var(--perch-surface-subtle)] text-[var(--perch-ink)] cursor-pointer"
          >
            {backLabel}
          </button>
        ) : (
          <span />
        )}

        <button
          type="submit"
          disabled={submitting}
          className="perch-btn px-7 py-3 text-sm font-semibold perch-primary disabled:opacity-60  cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--perch-accent)]"
        >
          {submitting ? 'Saving...' : submitLabel}
        </button>
      </div>
    </form>
  );
}
