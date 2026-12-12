import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Camera,
  Check,
  ClipboardPaste,
  Copy,
  Globe,
  ImagePlus,
  Loader2,
  Lock,
  RefreshCw,
  RotateCw,
  ScanSearch,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  copyTextSafe,
  requestAILensSolve,
  requestInAppWebSearch,
} from '../lib/aiClient';
import {VISUAL_ASSETS} from '../lib/assets';
import {speakTeacherText} from '../lib/voiceEngine';
import type {
  AIHistoryEntry,
  AIServiceSettings,
  LensSnapshotPayload,
  WebSource,
} from '../types';
import {AIMarkdown} from './AIMarkdown';
import {SpecialAccessGate} from './SpecialAccessGate';
import {VisualBanner} from './VisualBanner';

interface AILensViewProps {
  aiSettings: AIServiceSettings;
  aiHistory: AIHistoryEntry[];
  onRecordAIHistory: (entry: Omit<AIHistoryEntry, 'id' | 'createdAt'>) => void;
  compact?: boolean;
  autoCopyOnSearch?: boolean;
  voiceEnabled?: boolean;
  onToggleVoice?: () => void;
  specialAccessUnlocked?: boolean;
  onUnlockSpecialAccess?: () => void;
  onGoToSettings?: () => void;
  initialSnapshot?: LensSnapshotPayload | null;
}

type LensMode = 'solve' | 'hint' | 'concept';

export const AILensView: React.FC<AILensViewProps> = ({
  aiSettings,
  aiHistory,
  onRecordAIHistory,
  compact = false,
  autoCopyOnSearch = true,
  voiceEnabled = true,
  onToggleVoice,
  specialAccessUnlocked = true,
  onUnlockSpecialAccess,
  onGoToSettings,
  initialSnapshot = null,
}) => {
  const [imagePreview, setImagePreview] = useState<string | null>(initialSnapshot?.dataUrl || null);
  const [imageBase64, setImageBase64] = useState<string | null>(initialSnapshot?.base64 || null);
  const [mimeType, setMimeType] = useState<string>(initialSnapshot?.mimeType || 'image/jpeg');
  const [mode, setMode] = useState<LensMode>('solve');
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [solution, setSolution] = useState<string | null>(null);
  const [sources, setSources] = useState<WebSource[]>([]);
  const [copied, setCopied] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [pasteHint, setPasteHint] = useState<string | null>(null);
  const [showLockGate, setShowLockGate] = useState(false);

  const [webVerifyLoading, setWebVerifyLoading] = useState(false);
  const [webVerifyResult, setWebVerifyResult] = useState<{
    markdown: string;
    sources: WebSource[];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (initialSnapshot?.dataUrl && initialSnapshot?.base64) {
      setImagePreview(initialSnapshot.dataUrl);
      setImageBase64(initialSnapshot.base64);
      setMimeType(initialSnapshot.mimeType || 'image/png');
      setSolution(null);
      setSources([]);
      setWebVerifyResult(null);
    }
  }, [initialSnapshot]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const loadFile = useCallback((file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file (PNG, JPG, WebP).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Image is too large (max 10 MB). Please crop or compress it.');
      return;
    }
    setError(null);
    setPasteHint(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const parts = dataUrl.split(',');
      if (parts.length < 2) {
        setError('Could not read image data.');
        return;
      }
      setImagePreview(dataUrl);
      setImageBase64(parts[1]);
      setMimeType(file.type || 'image/jpeg');
      setSolution(null);
      setSources([]);
      setWebVerifyResult(null);
    };
    reader.readAsDataURL(file);
  }, []);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            loadFile(file);
          }
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [loadFile]);

  const handlePasteClipboardImage = async () => {
    setPasteHint(null);
    setError(null);
    try {
      if (navigator.clipboard && 'read' in navigator.clipboard) {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imageType = item.types.find((t) => t.startsWith('image/'));
          if (imageType) {
            const blob = await item.getType(imageType);
            loadFile(new File([blob], 'pasted-question.png', {type: imageType}));
            return;
          }
        }
        setPasteHint('No image found in clipboard. Take a screenshot and tap Paste again.');
        return;
      }
      setPasteHint('Press Ctrl+V (or Cmd+V) directly to paste any copied screenshot.');
    } catch {
      setPasteHint('Press Ctrl+V (or Cmd+V) directly to paste a screenshot into AI Lens.');
    }
  };

  const handleRotateImage = () => {
    if (!imagePreview) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.height;
      canvas.height = img.width;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      const rotated = canvas.toDataURL('image/jpeg', 0.92);
      setImagePreview(rotated);
      setImageBase64(rotated.split(',')[1]);
      setMimeType('image/jpeg');
    };
    img.src = imagePreview;
  };

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not supported in this browser. Use Upload or Paste instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {facingMode: 'environment'},
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);
    } catch {
      setCameraError('Camera permission denied or unavailable. Upload or paste a photo instead.');
    }
  };

  const captureFromCamera = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setImagePreview(dataUrl);
    setImageBase64(dataUrl.split(',')[1]);
    setMimeType('image/jpeg');
    setSolution(null);
    setSources([]);
    setWebVerifyResult(null);
    stopCamera();
  };

  const handleAnalyze = async (forceUnlocked = false) => {
    if (!imageBase64) return;
    if (mode === 'solve' && !specialAccessUnlocked && !forceUnlocked) {
      setShowLockGate(true);
      return;
    }
    setShowLockGate(false);
    setLoading(true);
    setError(null);
    setWebVerifyResult(null);
    try {
      const res = await requestAILensSolve({
        imageBase64,
        mimeType,
        prompt: prompt.trim() || undefined,
        mode,
        searchGrounding: aiSettings.searchGrounding,
      });
      setSolution(res.markdown);
      setSources(res.sources || []);
      onRecordAIHistory({
        kind: 'lens',
        title: `In-App Lens (${mode === 'solve' ? 'Full Solution' : mode === 'hint' ? 'Guided Hint' : 'Concept Map'})`,
        summary: res.markdown.slice(0, 500),
      });
      if (voiceEnabled) {
        speakTeacherText(res.markdown, {id: `lens_${Date.now()}`, teacherId: 'tom'});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze question image.');
    } finally {
      setLoading(false);
    }
  };

  const handleInAppWebVerify = async () => {
    if (!solution || webVerifyLoading) return;
    const snippet = solution.replace(/[#*`$]/g, '').slice(0, 420);
    if (autoCopyOnSearch) {
      await copyTextSafe(snippet);
    }
    setWebVerifyLoading(true);
    try {
      const res = await requestInAppWebSearch({
        query: snippet,
        mode: 'web_verify',
      });
      setWebVerifyResult({markdown: res.markdown, sources: res.sources || []});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Web verification failed.');
    } finally {
      setWebVerifyLoading(false);
    }
  };

  const handleCopySolution = async () => {
    if (!solution) return;
    const ok = await copyTextSafe(solution);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const lensHistory = aiHistory.filter((h) => h.kind === 'lens').slice(0, 5);

  return (
    <div className={compact ? 'space-y-4' : 'space-y-6 pb-8'}>
      {!compact && (
        <VisualBanner
          src={VISUAL_ASSETS.aiLens}
          alt="Built-in AI Lens visual optical question scanner"
          fallbackGradient="from-[#0A0E17] via-[#0F2C4C] to-[#0E7490]"
          className="p-5 sm:p-7"
        >
          <div className="max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-300">
              100% Built-In Visual Solver · Zero Browser Redirect
            </p>
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-white tracking-tight mt-1">
              In-App Optical Lens Scanner
            </h1>
            <p className="text-sm text-slate-200/90 mt-2 leading-relaxed">
              Capture active questions straight from Practice, snap a live photo with the built-in
              camera, upload a screenshot, or paste via <span className="font-mono text-white">Ctrl+V</span> — with voice walkthroughs!
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-4">
              <button
                type="button"
                onClick={cameraActive ? stopCamera : startCamera}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-slate-900 hover:bg-blue-50 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Camera className="w-3.5 h-3.5 text-blue-700" />
                {cameraActive ? 'Stop Live Camera' : 'Open In-App Camera'}
              </button>
              <button
                type="button"
                onClick={() => void handlePasteClipboardImage()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/14 hover:bg-white/22 border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Paste Screenshot
              </button>
            </div>
          </div>
        </VisualBanner>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Capture / Upload Panel */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#10182B] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <ScanSearch className="w-4 h-4 text-blue-700 dark:text-sky-400" />
              In-App Lens Capture
            </h2>
            {imagePreview && (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleRotateImage}
                  title="Rotate image 90°"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  Rotate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImagePreview(null);
                    setImageBase64(null);
                    setSolution(null);
                    setSources([]);
                    setWebVerifyResult(null);
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-500 hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) loadFile(file);
              e.target.value = '';
            }}
          />

          {cameraActive ? (
            <div className="space-y-3">
              <div className="relative rounded-xl overflow-hidden bg-black aspect-[4/3]">
                <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                <div className="pointer-events-none absolute inset-4">
                  <span className="absolute top-0 left-0 w-7 h-7 border-t-[3px] border-l-[3px] border-amber-400 rounded-tl-xl" />
                  <span className="absolute top-0 right-0 w-7 h-7 border-t-[3px] border-r-[3px] border-amber-400 rounded-tr-xl" />
                  <span className="absolute bottom-0 left-0 w-7 h-7 border-b-[3px] border-l-[3px] border-amber-400 rounded-bl-xl" />
                  <span className="absolute bottom-0 right-0 w-7 h-7 border-b-[3px] border-r-[3px] border-amber-400 rounded-br-xl" />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={captureFromCamera}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  Snap Question
                </button>
                <button
                  type="button"
                  onClick={stopCamera}
                  aria-label="Stop camera"
                  className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 text-sm font-semibold cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : imagePreview ? (
            <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-[#FAF9F5] dark:bg-black/30">
              <img
                src={imagePreview}
                alt="Captured JEE question preview"
                className="w-full max-h-[300px] object-contain mx-auto"
              />
            </div>
          ) : (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) loadFile(file);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="rounded-xl border-2 border-dashed border-slate-300 dark:border-white/15 hover:border-blue-500/60 bg-[#FAF9F5] dark:bg-white/[0.02] p-6 text-center cursor-pointer transition-colors"
            >
              <ImagePlus className="w-8 h-8 text-blue-700 dark:text-sky-400 mx-auto mb-2.5" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Drop a question photo or click to upload
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                PNG, JPG, WebP · Camera snap or Ctrl+V paste works right inside the app
              </p>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200/80 dark:hover:bg-white/10 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ImagePlus className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              Upload
            </button>
            <button
              type="button"
              onClick={cameraActive ? stopCamera : startCamera}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200/80 dark:hover:bg-white/10 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              {cameraActive ? 'Stop' : 'Camera'}
            </button>
            <button
              type="button"
              onClick={() => void handlePasteClipboardImage()}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200/80 dark:hover:bg-white/10 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ClipboardPaste className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              Paste
            </button>
          </div>

          {pasteHint && <p className="text-xs text-blue-700 dark:text-sky-300">{pasteHint}</p>}
          {cameraError && (
            <p className="text-xs text-amber-600 dark:text-amber-400">{cameraError}</p>
          )}

          {/* Mode Selector */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Lens Output Mode
            </label>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/5">
              {(
                [
                  ['solve', 'Full Solution'],
                  ['hint', 'Guided Hint'],
                  ['concept', 'Concept Map'],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    mode === m
                      ? 'bg-[#0F4C81] text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="lens-extra-prompt"
              className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
            >
              Optional Focus Question
            </label>
            <input
              id="lens-extra-prompt"
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. Solve part (b) only, or verify option C..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
            />
          </div>

          <button
            type="button"
            onClick={() => void handleAnalyze()}
            disabled={!imageBase64 || loading}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#0F4C81] hover:bg-[#1D4ED8] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold shadow-sm transition-colors cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Scanning Inside App...
              </>
            ) : mode === 'solve' && !specialAccessUnlocked ? (
              <>
                <Lock className="w-4 h-4 text-amber-300" />
                Full Lens Solve (Special Access)
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-amber-300" />
                Scan &amp; Solve Inside App
              </>
            )}
          </button>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-300 flex items-center justify-between gap-2">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void handleAnalyze()}
                className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Retry
              </button>
            </div>
          )}
        </div>

        {/* Solution Output Panel */}
        <div className="lg:col-span-7 space-y-4">
          {showLockGate && !specialAccessUnlocked && onUnlockSpecialAccess && (
            <SpecialAccessGate
              title="In-App Lens Deep Solve — Special Access Required"
              description="Guided Hint & Concept Map modes work anytime. Enter your Special Access code to unlock full step-by-step Lens Vision solutions."
              onUnlocked={() => {
                onUnlockSpecialAccess();
                setShowLockGate(false);
                void handleAnalyze(true);
              }}
              onGoToSettings={onGoToSettings}
            />
          )}

          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#10182B] p-5 sm:p-6 min-h-[320px]">
            <div className="flex flex-wrap items-center justify-between gap-2.5 pb-4 border-b border-slate-200/70 dark:border-white/10">
              <div>
                <h2 className="font-display font-bold text-base text-slate-900 dark:text-white">
                  Optical Vision Solution
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  In-app LaTeX transcription, JEE chapter mapping &amp; voice explanation
                </p>
              </div>
              {solution && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={webVerifyLoading}
                    onClick={() => void handleInAppWebVerify()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 text-xs font-semibold text-blue-700 dark:text-sky-300 cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    {webVerifyLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Globe className="w-3.5 h-3.5" />
                    )}
                    Web &amp; NCERT Verify
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopySolution()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200/70 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}
            </div>

            {loading ? (
              <div className="py-16 text-center space-y-3">
                <Loader2 className="w-8 h-8 text-blue-700 animate-spin mx-auto" />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Reading equations &amp; solving inside JEE CRUSH ♥️...
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Zero browser redirects · Full KaTeX steps
                </p>
              </div>
            ) : solution ? (
              <div className="pt-4 space-y-4">
                <AIMarkdown
                  content={solution}
                  sources={sources}
                  showVoiceControls
                  voiceEnabled={voiceEnabled}
                  onToggleVoice={onToggleVoice}
                  teacherId="tom"
                />
                {webVerifyResult && (
                  <div className="rounded-xl border border-emerald-300/60 dark:border-emerald-700/50 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                      In-App NCERT &amp; Web Cross-Check
                    </div>
                    <AIMarkdown
                      content={webVerifyResult.markdown}
                      sources={webVerifyResult.sources}
                      showVoiceControls
                      voiceEnabled={voiceEnabled}
                      onToggleVoice={onToggleVoice}
                      teacherId="tom"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="py-12 text-center max-w-md mx-auto">
                <ClipboardPaste className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Ready to scan any JEE problem inside the app
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                  Tap <strong>Scan Q in Lens</strong> from any Practice screen, use the live camera,
                  or paste a screenshot to solve Physics, Chemistry, or Maths doubts instantly.
                </p>
              </div>
            )}
          </div>

          {!compact && lensHistory.length > 0 && (
            <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#10182B] p-5">
              <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white mb-3">
                Recent In-App Lens Scans
              </h3>
              <div className="space-y-2.5">
                {lensHistory.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-[#FAF9F5] dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/5"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-100">
                      <span>{item.title}</span>
                      <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400 tabular-nums">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                      {item.summary}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
