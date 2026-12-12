import React, { useRef, useState } from 'react';
import { AlertCircle, FileText, Loader2, Upload } from 'lucide-react';
import { CV_LIMITS, sanitizeParsedCv, type ParsedCvData } from '../../shared/cv';
import { authedFetch } from '../lib/api';

interface CvUploadDropzoneProps {
  onParsed: (parsed: ParsedCvData, fileName: string) => void;
  onManualEntry: () => void;
}

export function CvUploadDropzone({ onParsed, onManualEntry }: CvUploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    setError(null);

    const isPdfMime = file.type === 'application/pdf';
    const isPdfExt = file.name.toLowerCase().endsWith('.pdf');
    if (!isPdfMime && !isPdfExt) {
      setError('Please select a PDF file (.pdf). Other file formats are not supported.');
      return;
    }

    if (file.size === 0 || file.size > CV_LIMITS.MAX_PDF_BYTES) {
      setError('Please choose a PDF file under 5 MB.');
      return;
    }

    setSelectedFileName(file.name);
    setUploading(true);

    try {
      const response = await authedFetch('/api/cv/parse', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/pdf',
        },
        body: file,
      });

      const data = (await response.json().catch(() => null)) as {
        parsed?: unknown;
        error?: string;
      } | null;

      if (!response.ok || !data?.parsed) {
        setError(
          data?.error ??
            'We could not read this PDF right now. You can try again or fill in your details manually.',
        );
        return;
      }

      const sanitized = sanitizeParsedCv(data.parsed);
      onParsed(sanitized, file.name.slice(0, CV_LIMITS.CV_FILENAME_MAX));
    } catch (err) {
      if (err instanceof Error && err.message === 'Authentication required.') {
        setError('Please sign in again to upload and parse your CV.');
      } else {
        setError(
          'We could not upload your CV right now. Please check your connection or fill in your details manually.',
        );
      }
    } finally {
      setUploading(false);
    }
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      void handleFile(file);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    if (uploading) return;
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

  return (
    <div className="space-y-6">
      <div className="perch-card p-5 border-[var(--perch-warn)]/35 bg-[var(--perch-warn)]/8 text-sm text-[var(--perch-ink)] leading-relaxed">
        Please remove CNIC, date of birth, and photo from CVs you share online. Perch does not
        store them or save raw PDF files.
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!uploading) setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={`perch-card p-8 sm:p-10 text-center transition-colors border-2 border-dashed ${
          dragActive
            ? 'border-[var(--perch-accent)] bg-[var(--perch-accent)]/8'
            : 'border-[var(--perch-border)] bg-[var(--perch-surface)]'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          onChange={handleInputChange}
          className="hidden"
          aria-label="Upload PDF CV"
        />

        <div className="max-w-md mx-auto space-y-4">
          <div className="mx-auto w-14 h-14 rounded-[16px] bg-[var(--perch-accent)]/12 text-[var(--perch-accent)] flex items-center justify-center">
            {uploading ? (
              <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="w-6 h-6" aria-hidden="true" />
            )}
          </div>

          <div className="space-y-1.5">
            <h2 className="font-heading text-lg font-semibold text-[var(--perch-ink)]">
              {uploading ? 'Reading your CV...' : 'Upload your CV (PDF)'}
            </h2>
            <p className="text-sm text-[var(--perch-ink-muted)]">
              {uploading && selectedFileName
                ? `Extracting fields from ${selectedFileName}. This usually takes under 15 seconds.`
                : 'Drag and drop a PDF file here, or choose one from your device (up to 5 MB).'}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="perch-btn inline-flex items-center gap-2 px-6 py-3 perch-primary disabled:opacity-60  text-sm font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--perch-accent)]"
            >
              <FileText className="w-4 h-4" aria-hidden="true" />
              <span>{uploading ? 'Parsing PDF...' : 'Choose PDF file'}</span>
            </button>

            <button
              type="button"
              disabled={uploading}
              onClick={onManualEntry}
              className="perch-btn px-5 py-3 border border-[var(--perch-border)] bg-[var(--perch-bg)] hover:bg-[var(--perch-surface-subtle)] disabled:opacity-60 text-sm font-medium text-[var(--perch-ink)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--perch-accent)]"
            >
              Fill manually
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="perch-card p-4 border-[var(--perch-danger)]/40 bg-[var(--perch-danger)]/8 flex items-start gap-3"
        >
          <AlertCircle className="w-5 h-5 text-[var(--perch-danger)] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm text-[var(--perch-ink)]">{error}</p>
            <button
              type="button"
              onClick={onManualEntry}
              className="text-xs font-semibold text-[var(--perch-accent)] hover:underline cursor-pointer"
            >
              Continue by filling manually
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
