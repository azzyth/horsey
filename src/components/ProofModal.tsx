import { useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Link2,
  ShieldCheck,
  Smartphone,
  Upload,
  X,
  AlertTriangle,
} from 'lucide-react';
import type { CommunityServer, MemberProfile, ProofRecord } from '../types';

interface ProofModalProps {
  server: CommunityServer;
  onClose: () => void;
  onSubmitProof: (payload: {
    serverId: string;
    mode: 'camera' | 'screenshot' | 'digital_api' | 'android_usage';
    mimeType?: string;
    byteSize?: number;
    luminanceGrid?: number[];
    livenessDelta?: number;
    provider?: string;
    handle?: string;
    isNewcomerSelfReport?: boolean;
  }) => Promise<{ proof: ProofRecord; profile: MemberProfile; digitalSummary?: string | null }>;
  onSubmitAppeal: (proofId: string, serverId: string, note: string) => Promise<void>;
}

type ProofTab = 'camera' | 'digital' | 'screenshot';

async function sampleImageLuminance(file: Blob): Promise<{ grid: number[]; mimeType: string; byteSize: number }> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const size = 16;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { grid: [], mimeType: file.type || 'image/jpeg', byteSize: file.size };
  ctx.drawImage(bitmap, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;
  const grid: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    grid.push(Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]));
  }
  bitmap.close();
  return { grid, mimeType: file.type || 'image/jpeg', byteSize: file.size };
}

function frameLuminanceFromVideo(video: HTMLVideoElement): number[] {
  const canvas = document.createElement('canvas');
  const size = 16;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  ctx.drawImage(video, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;
  const grid: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    grid.push(Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]));
  }
  return grid;
}

function computeFrameDelta(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    sum += Math.abs(a[i] - b[i]) / 255;
  }
  return sum / a.length;
}

const SPARKLES = [
  { glyph: '+', tx: '-58px', ty: '-36px' },
  { glyph: '*', tx: '62px', ty: '-42px' },
  { glyph: '.', tx: '-74px', ty: '8px' },
  { glyph: '✧', tx: '72px', ty: '14px' },
  { glyph: '*', tx: '-32px', ty: '-60px' },
  { glyph: '+', tx: '36px', ty: '-64px' },
];

export function ProofModal({
  server,
  onClose,
  onSubmitProof,
  onSubmitAppeal,
}: ProofModalProps) {
  const [tab, setTab] = useState<ProofTab>('camera');
  const [isNewcomer, setIsNewcomer] = useState(false);
  const [provider, setProvider] = useState<'anilist' | 'github'>(
    server.id === 'ai-ml' ? 'github' : 'anilist'
  );
  const [handle, setHandle] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [result, setResult] = useState<{
    proof: ProofRecord;
    digitalSummary?: string | null;
  } | null>(null);
  const [appealNote, setAppealNote] = useState('');
  const [appealSent, setAppealSent] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  };

  const handleClose = () => {
    stopCamera();
    onClose();
  };

  const startCamera = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setError('Camera unavailable here — upload a fresh photo below or use Digital Proof.');
    }
  };

  const captureLiveCheck = async () => {
    const video = videoRef.current;
    if (!video) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const frameA = frameLuminanceFromVideo(video);
      await new Promise((r) => setTimeout(r, 450));
      const frameB = frameLuminanceFromVideo(video);
      const livenessDelta = computeFrameDelta(frameA, frameB);
      stopCamera();

      const res = await onSubmitProof({
        serverId: server.id,
        mode: 'camera',
        mimeType: 'image/jpeg',
        byteSize: 180_000,
        luminanceGrid: frameB,
        livenessDelta,
        isNewcomerSelfReport: isNewcomer,
      });
      setResult({ proof: res.proof, digitalSummary: res.digitalSummary });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Check-in failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFileUpload = async (file: File | null, mode: 'camera' | 'screenshot') => {
    if (!file) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const { grid, mimeType, byteSize } = await sampleImageLuminance(file);
      const res = await onSubmitProof({
        serverId: server.id,
        mode,
        mimeType,
        byteSize,
        luminanceGrid: grid,
        livenessDelta: mode === 'camera' ? 0.03 : 0,
        isNewcomerSelfReport: isNewcomer,
      });
      setResult({ proof: res.proof, digitalSummary: res.digitalSummary });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not analyze image.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDigitalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handle.trim()) {
      setError('Enter your public username first.');
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await onSubmitProof({
        serverId: server.id,
        mode: 'digital_api',
        provider,
        handle: handle.trim(),
        isNewcomerSelfReport: isNewcomer,
      });
      setResult({ proof: res.proof, digitalSummary: res.digitalSummary });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify handle.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAppealSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!result || !appealNote.trim()) return;
    try {
      await onSubmitAppeal(result.proof.id, server.id, appealNote.trim());
      setAppealSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send appeal.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Prove You're Real"
        onClick={(e) => e.stopPropagation()}
        className="horsey-glass animate-modal-in relative w-full max-w-lg p-5 sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[var(--color-cream)]">
              Prove You&apos;re Real
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-sage-muted)]">
              {server.name} · Raw frames stay private and auto-purge in 7 days.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close proof modal"
            className="rounded-xl border border-white/10 p-1.5 text-[var(--color-sage-muted)] transition hover:text-[var(--color-cream)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Result View */}
        {result ? (
          <div className="relative mt-5 space-y-4">
            <div className="horsey-inset relative overflow-hidden p-5 text-center">
              {result.proof.verdictTier !== 'flagged' && (
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  {SPARKLES.map((s, i) => (
                    <span
                      key={i}
                      className="horsey-sparkle-particle absolute font-pixel text-sm text-[var(--color-verified)]"
                      style={{ ['--tx' as string]: s.tx, ['--ty' as string]: s.ty }}
                    >
                      {s.glyph}
                    </span>
                  ))}
                </div>
              )}

              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-white/5">
                {result.proof.verdictTier === 'flagged' ? (
                  <AlertTriangle className="h-5 w-5 text-[var(--color-flagged)]" />
                ) : (
                  <CheckCircle2 className="h-5 w-5 text-[var(--color-verified)]" />
                )}
              </div>

              <div className="mt-3 text-base font-semibold capitalize text-[var(--color-cream)]">
                Status: {result.proof.verdictTier}
              </div>
              <div className="mt-1 font-pixel text-[11px] text-[var(--color-sage-muted)]">
                CONFIDENCE {result.proof.confidence}% · PRIVATE VAULT (7D PURGE)
              </div>

              {result.digitalSummary && (
                <p className="mt-2 rounded-xl bg-white/5 px-3 py-1.5 text-xs text-[var(--color-verified)]">
                  {result.digitalSummary}
                </p>
              )}

              <ul className="mt-3 space-y-1 text-left text-xs text-[var(--color-sage-muted)]">
                {result.proof.reasons.map((r, i) => (
                  <li key={i}>• {r}</li>
                ))}
              </ul>
            </div>

            {result.proof.verdictTier === 'flagged' && !appealSent && (
              <form onSubmit={handleAppealSubmit} className="space-y-2">
                <label className="block text-xs text-[var(--color-sage-muted)]">
                  Think this was a mistake? Send a 1-tap note to Core members (never auto-banned):
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={appealNote}
                    onChange={(e) => setAppealNote(e.target.value)}
                    maxLength={600}
                    placeholder="e.g. Sun glare on my shelf, happy to re-snap"
                    className="flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-[var(--color-cream)] placeholder:text-[var(--color-sage-dim)]"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-[var(--color-newcomer)] px-3 py-2 text-xs font-medium text-[#111514]"
                  >
                    Appeal
                  </button>
                </div>
              </form>
            )}

            {appealSent && (
              <p className="text-center text-xs text-[var(--color-verified)]">
                Appeal sent to Core reviewers. You can also re-capture anytime.
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setAppealSent(false);
                }}
                className="rounded-full border border-white/10 px-4 py-2 text-xs text-[var(--color-cream)] hover:bg-white/5"
              >
                Re-capture
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="rounded-full bg-[var(--color-verified)] px-5 py-2 text-xs font-semibold text-[#0F1513]"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Mode Tabs */}
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-black/25 p-1">
              {(
                [
                  { id: 'camera', label: 'Camera', icon: Camera },
                  { id: 'digital', label: 'Digital', icon: Link2 },
                  { id: 'screenshot', label: 'Screenshot', icon: Upload },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      stopCamera();
                      setError(null);
                      setTab(item.id);
                    }}
                    className={`horsey-ease inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-medium transition ${
                      active
                        ? 'bg-[var(--color-verified)]/20 text-[var(--color-verified)] ring-1 ring-[var(--color-verified)]/40'
                        : 'text-[var(--color-sage-muted)] hover:text-[var(--color-cream)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Day-1 Beginner Welcome Toggle */}
            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-[var(--color-sage-muted)]">
              <input
                type="checkbox"
                checked={isNewcomer}
                onChange={(e) => setIsNewcomer(e.target.checked)}
                className="accent-[#B8A8F8]"
              />
              <span>
                I&apos;m a <strong className="text-[var(--color-newcomer)]">Day-1 Newcomer</strong> just starting this hobby (never flagged for being new!)
              </span>
            </label>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--color-flagged)]/40 bg-[var(--color-flagged)]/10 px-3 py-2 text-xs text-[var(--color-flagged)]"
              >
                {error}
              </div>
            )}

            {tab === 'camera' && (
              <div className="space-y-3">
                <div className="horsey-inset relative flex aspect-[16/10] items-center justify-center overflow-hidden">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                  />
                  {!cameraActive && (
                    <div className="px-6 text-center">
                      <Camera className="mx-auto h-7 w-7 text-[var(--color-verified)]/80" />
                      <p className="mt-2 text-xs text-[var(--color-sage-muted)]">
                        Show your book, shelf, rig, shoes, or gear. We run a quick glare &amp; motion check — zero public posting.
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {cameraActive ? (
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={captureLiveCheck}
                      className="flex-1 rounded-full bg-[var(--color-verified)] px-4 py-2.5 text-xs font-semibold text-[#0F1513] transition active:scale-[0.97] disabled:opacity-60"
                    >
                      {isSubmitting ? 'Checking frame…' : 'Capture Live Check-In'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={startCamera}
                      className="flex-1 rounded-full bg-[var(--color-verified)] px-4 py-2.5 text-xs font-semibold text-[#0F1513] transition active:scale-[0.97]"
                    >
                      Open Camera
                    </button>
                  )}

                  <label className="cursor-pointer rounded-full border border-white/15 px-4 py-2.5 text-xs font-medium text-[var(--color-cream)] transition hover:bg-white/5">
                    <span>{isSubmitting ? 'Checking…' : 'Upload Photo'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => handleFileUpload(e.target.files?.[0] || null, 'camera')}
                    />
                  </label>
                </div>
              </div>
            )}

            {tab === 'digital' && (
              <form onSubmit={handleDigitalSubmit} className="space-y-3">
                <div className="horsey-inset space-y-2 p-3 text-xs text-[var(--color-sage-muted)]">
                  <div className="flex items-center gap-2 text-[var(--color-cream)]">
                    <ShieldCheck className="h-4 w-4 text-[var(--color-verified)]" />
                    <span className="font-medium">No physical shelf? Link a read-only profile.</span>
                  </div>
                  <p>
                    Only public stats are checked (e.g., reading chapters or open repos).
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setProvider('anilist')}
                    className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                      provider === 'anilist'
                        ? 'border-[var(--color-verified)]/50 bg-[var(--color-verified)]/15 text-[var(--color-verified)]'
                        : 'border-white/10 text-[var(--color-sage-muted)]'
                    }`}
                  >
                    AniList (Manga/Anime)
                  </button>
                  <button
                    type="button"
                    onClick={() => setProvider('github')}
                    className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                      provider === 'github'
                        ? 'border-[var(--color-verified)]/50 bg-[var(--color-verified)]/15 text-[var(--color-verified)]'
                        : 'border-white/10 text-[var(--color-sage-muted)]'
                    }`}
                  >
                    GitHub (AI/ML/Code)
                  </button>
                </div>

                <input
                  type="text"
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  placeholder={provider === 'github' ? 'Public GitHub username (e.g. azzyth)' : 'Public AniList username'}
                  className="w-full rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-sm text-[var(--color-cream)] placeholder:text-[var(--color-sage-dim)]"
                />

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full rounded-full bg-[var(--color-verified)] px-4 py-2.5 text-xs font-semibold text-[#0F1513] transition active:scale-[0.97] disabled:opacity-60"
                >
                  {isSubmitting ? 'Verifying handle…' : `Verify via ${provider === 'github' ? 'GitHub' : 'AniList'}`}
                </button>

                <div className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] text-[var(--color-sage-muted)]">
                  <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-newcomer)]" />
                  <span>
                    Android APK includes scoped <strong className="text-[var(--color-cream)]">allowlist-only app usage</strong> (e.g. MANGA Plus, Webtoon, Kindle, Hevy) — never full screen time.
                  </span>
                </div>
              </form>
            )}

            {tab === 'screenshot' && (
              <div className="space-y-3">
                <div className="horsey-inset space-y-1.5 p-3.5 text-xs text-[var(--color-sage-muted)]">
                  <p className="font-medium text-[var(--color-provisional)]">
                    Selective Screenshot → Provisional Tier
                  </p>
                  <p>
                    Crop to just your niche app card (never your full screen time). Screenshots earn <strong className="text-[var(--color-cream)]">Provisional</strong> trust after tamper &amp; duplicate checks.
                  </p>
                </div>

                <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 bg-white/[0.02] py-8 text-center transition hover:border-[var(--color-provisional)]/60">
                  <Upload className="h-6 w-6 text-[var(--color-provisional)]" />
                  <span className="mt-2 text-xs font-medium text-[var(--color-cream)]">
                    {isSubmitting ? 'Running tamper check…' : 'Choose a cropped screenshot'}
                  </span>
                  <span className="mt-1 text-[11px] text-[var(--color-sage-dim)]">
                    JPEG, PNG, or WebP · Private &amp; auto-purged in 7 days
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => handleFileUpload(e.target.files?.[0] || null, 'screenshot')}
                  />
                </label>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
