import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileVideo, Play, Upload, X } from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import type { AppRoute } from '../components/Layout';
import type { Lecture } from '../types';
import { formatFileSize, validateVideoFileMeta } from '../utils/transcriptUtils';

interface UploadPageProps {
  onNavigate: (route: AppRoute, lectureId?: string) => void;
}

export function UploadPage({ onNavigate }: UploadPageProps) {
  const { user, announce } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('General Studies');
  const [instructor, setInstructor] = useState(user?.name ?? '');
  const [description, setDescription] = useState('');

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [uploadedLecture, setUploadedLecture] = useState<Lecture | null>(null);
  const [triggeringTranscribe, setTriggeringTranscribe] = useState(false);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleSelectFile = (file: File | null) => {
    setError(null);
    setUploadedLecture(null);
    if (!file) return;

    const validation = validateVideoFileMeta({
      name: file.name,
      size: file.size,
      type: file.type,
    });
    if (!validation.valid) {
      setError(validation.error || 'Invalid video file.');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const objectUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setPreviewUrl(objectUrl);

    if (!title.trim()) {
      const derived = file.name.replace(/\.mp4$/i, '').replace(/[_-]+/g, ' ').trim();
      setTitle(derived);
    }
    announce(`Selected video file ${file.name}.`);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0] ?? null;
    handleSelectFile(file);
  };

  const handleClearFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setProgress(0);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedFile) {
      setError('Please choose an MP4 lecture video before uploading.');
      return;
    }
    if (!title.trim()) {
      setError('Please enter a title for this lecture.');
      return;
    }

    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('title', title.trim());
    formData.append('subject', subject.trim() || 'General Studies');
    formData.append('instructor', instructor.trim() || 'Classroom Instructor');
    formData.append('description', description.trim());

    setUploading(true);
    setProgress(0);

    try {
      const res = await api.uploadLecture(formData, (pct) => setProgress(pct));
      setUploadedLecture(res.lecture);
      setProgress(100);
      announce(`Uploaded lecture ${res.lecture.title} successfully.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lecture upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleTriggerAndOpen = async () => {
    if (!uploadedLecture) return;
    setTriggeringTranscribe(true);
    try {
      await api.triggerTranscription(uploadedLecture.id);
    } catch {
      // Even if queue fails or is already running, open workspace to show exact status
    } finally {
      setTriggeringTranscribe(false);
      onNavigate('lecture', uploadedLecture.id);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="space-y-1">
        <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">
          Upload Classroom Lecture
        </h1>
      </div>

      {uploadedLecture ? (
        <div className="sb-surface border sb-border rounded-xl p-6 space-y-5">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" aria-hidden />
            <div className="space-y-1">
              <h2 className="font-display font-semibold text-lg">
                Lecture Uploaded and Persisted
              </h2>
              <p className="text-sm sb-text-secondary">
                <strong>{uploadedLecture.title}</strong> ({formatFileSize(uploadedLecture.fileSizeBytes)})
                is saved in SQLite and disk storage.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              disabled={triggeringTranscribe}
              onClick={() => void handleTriggerAndOpen()}
              className="sb-btn-primary px-5 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 min-h-11"
            >
              <Play className="w-4 h-4" aria-hidden />
              {triggeringTranscribe
                ? 'Starting Transcription...'
                : 'Start Transcription & Open Workspace'}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('lecture', uploadedLecture.id)}
              className="px-4 py-2.5 rounded-lg border sb-border text-sm font-semibold hover:bg-white/[0.06] min-h-11"
            >
              Open Workspace Now
            </button>

            <button
              type="button"
              onClick={() => {
                setUploadedLecture(null);
                handleClearFile();
                setTitle('');
                setDescription('');
              }}
              className="px-4 py-2.5 text-sm font-medium text-[#9DB5FF] hover:underline min-h-11"
            >
              Upload Another Video
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleUploadSubmit} className="space-y-6">
          {/* Drag-and-Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`sb-surface border-2 border-dashed rounded-xl p-6 sm:p-8 text-center transition-colors ${
              isDragging ? 'border-[#648BFF] bg-[#648BFF]/10' : 'sb-border'
            }`}
          >
            <input
              ref={fileInputRef}
              id="lecture-video-input"
              type="file"
              accept="video/mp4,.mp4"
              onChange={(e) => handleSelectFile(e.target.files?.[0] ?? null)}
              className="sr-only"
            />

            {!selectedFile ? (
              <div className="space-y-3">
                <div className="w-12 h-12 mx-auto rounded-full bg-[#648BFF]/15 text-[#9DB5FF] flex items-center justify-center">
                  <Upload className="w-6 h-6" aria-hidden />
                </div>
                <div className="space-y-1">
                  <p className="font-display font-semibold text-base">
                    Drag and drop an MP4 lecture video here
                  </p>
                  <p className="text-xs sb-text-muted">
                    Accepted format: .mp4 · Maximum file size: 250 MB
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-5 py-2.5 rounded-lg border sb-border sb-surface text-sm font-semibold hover:bg-white/[0.06] min-h-11"
                >
                  Browse Files
                </button>
              </div>
            ) : (
              <div className="space-y-4 text-left">
                <div className="flex items-center justify-between gap-3 p-3 rounded-lg sb-surface-muted border sb-border">
                  <div className="flex items-center gap-3 min-w-0">
                    <FileVideo className="w-5 h-5 text-[#648BFF] shrink-0" aria-hidden />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{selectedFile.name}</div>
                      <div className="text-xs sb-text-muted font-mono-tabular">
                        {formatFileSize(selectedFile.size)} · MP4 video
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearFile}
                    disabled={uploading}
                    aria-label="Remove selected video file"
                    className="p-2 rounded-lg hover:bg-white/10 min-h-9 min-w-9 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                {previewUrl && (
                  <div className="rounded-lg overflow-hidden bg-[#08090C] border sb-border">
                    <video
                      src={previewUrl}
                      controls
                      preload="metadata"
                      className="w-full max-h-72 mx-auto"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Lecture Details Form */}
          <div className="sb-surface border sb-border rounded-xl p-6 space-y-4">
            <h2 className="font-display font-semibold text-base">Lecture Metadata</h2>

            <div className="space-y-1.5">
              <label htmlFor="upload-title" className="block text-sm font-medium">
                Lecture Title <span className="text-red-700">*</span>
              </label>
              <input
                id="upload-title"
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Week 3 — Introduction to Cell Respiration"
                className="w-full px-3.5 py-2.5 rounded-lg border sb-border sb-surface text-sm min-h-11"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="upload-subject" className="block text-sm font-medium">
                  Subject / Course
                </label>
                <input
                  id="upload-subject"
                  type="text"
                  maxLength={80}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g., Biology · Grade 10"
                  className="w-full px-3.5 py-2.5 rounded-lg border sb-border sb-surface text-sm min-h-11"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="upload-instructor" className="block text-sm font-medium">
                  Instructor Name
                </label>
                <input
                  id="upload-instructor"
                  type="text"
                  maxLength={80}
                  value={instructor}
                  onChange={(e) => setInstructor(e.target.value)}
                  placeholder="e.g., Dr. Meera Deshmukh"
                  className="w-full px-3.5 py-2.5 rounded-lg border sb-border sb-surface text-sm min-h-11"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="upload-description" className="block text-sm font-medium">
                Short Lecture Summary (Optional)
              </label>
              <textarea
                id="upload-description"
                rows={3}
                maxLength={600}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe key topics covered in this lecture for students and screen-reader users..."
                className="w-full px-3.5 py-2.5 rounded-lg border sb-border sb-surface text-sm"
              />
            </div>

            {uploading && (
              <div className="space-y-1.5" role="status" aria-live="polite">
                <div className="flex items-center justify-between text-xs font-medium">
                  <span>Uploading MP4 to SignBridge storage...</span>
                  <span className="font-mono-tabular">{progress}%</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#648BFF] transition-all duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={uploading || !selectedFile}
                className="sb-btn-primary px-6 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-45 min-h-11"
              >
                {uploading ? `Uploading (${progress}%)...` : 'Upload Lecture Video'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('library')}
                className="px-4 py-2.5 rounded-lg border sb-border text-sm font-medium hover:bg-white/[0.06] min-h-11"
              >
                Cancel
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
