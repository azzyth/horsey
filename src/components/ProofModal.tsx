import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Copy,
  Link2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import type { CommunityServer, MemberProfile, ProofChallenge, ProofRecord } from '../types';

interface ProofModalProps {
  server: CommunityServer;
  initialNiche?: string;
  onClose: () => void;
  onRequestChallenge: (serverId: string, mode: 'camera' | 'digital_api') => Promise<ProofChallenge>;
  onSubmitProof: (payload: {
    serverId: string;
    nicheTag?: string;
    mode: 'camera' | 'screenshot' | 'digital_api' | 'android_usage';
    challengeId?: string;
    isGalleryUpload?: boolean;
    mimeType?: string;
    byteSize?: number;
    luminanceGrid?: number[];
    livenessDelta?: number;
    panShiftX?: number;
    gyroDeltaGamma?: number;
    hasGyro?: boolean;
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

/** Luminance-weighted horizontal centroid shift in [-1, 1] between two 16x16 frames. */
function horizontalShift(a: number[], b: number[]): number {
  if (a.length !== 256 || b.length !== 256) return 0;
  const centroid = (g: number[]) => {
    let sum = 0;
    let wx = 0;
    for (let y = 0; y < 16; y += 1) {
      for (let x = 0; x < 16; x += 1) {
        const v = g[y * 16 + x];
        sum += v;
        wx += v * (x / 15);
      }
    }
    return sum > 0 ? wx / sum : 0.5;
  };
  return centroid(b) - centroid(a);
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
  initialNiche = '',
  onClose,
  onRequestChallenge,
  onSubmitProof,
  onSubmitAppeal,
}: ProofModalProps) {
  const availableNiches = Array.from(
    new Set(
      server.channels
        .filter((c) => c.verifiedOnly)
        .flatMap((c) => c.tags || [])
    )
  );
  const [selectedNiche, setSelectedNiche] = useState<string>(() =>
    initialNiche && availableNiches.includes(initialNiche)
      ? initialNiche
      : availableNiches[0] || server.id
  );
  const [tab, setTab] = useState<ProofTab>('camera');
  const [isNewcomer, setIsNewcomer] = useState(false);
  const [provider, setProvider] = useState<'anilist' | 'github'>(
    server.id === 'interests' || server.id === 'other' ? 'github' : 'anilist'
  );
  const [handle, setHandle] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [challenge, setChallenge] = useState<ProofChallenge | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [copiedBio, setCopiedBio] = useState(false);
  const [panProgress, setPanProgress] = useState(0);
  const [result, setResult] = useState<{
    proof: ProofRecord;
    digitalSummary?: string | null;
  } | null>(null);
  const [appealNote, setAppealNote] = useState('');
  const [appealSent, setAppealSent] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pollRef = useRef<number | null>(null);
  const baseFrameRef = useRef<number[] | null>(null);
  const gyroStartRef = useRef<number | null>(null);
  const gyroMaxDeltaRef = useRef(0);
  const hasGyroRef = useRef(false);
  const submittingRef = useRef(false);

  const stopCamera = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    baseFrameRef.current = null;
    setCameraActive(false);
    setPanProgress(0);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  // Listen silently to phone gyroscope when camera is open
  useEffect(() => {
    if (!cameraActive) return;
    gyroStartRef.current = null;
    gyroMaxDeltaRef.current = 0;
    hasGyroRef.current = false;
    const onOrient = (e: DeviceOrientationEvent) => {
      if (e.gamma === null || e.gamma === undefined) return;
      hasGyroRef.current = true;
      if (gyroStartRef.current === null) gyroStartRef.current = e.gamma;
      const d = Math.abs(e.gamma - gyroStartRef.current);
      if (d > gyroMaxDeltaRef.current) gyroMaxDeltaRef.current = d;
    };
    window.addEventListener('deviceorientation', onOrient, true);
    return () => window.removeEventListener('deviceorientation', onOrient, true);
  }, [cameraActive]);

  // Countdown timer for active challenge nonce
  useEffect(() => {
    if (!challenge || result) return;
    const update = () => {
      const s = Math.max(0, Math.ceil((Date.parse(challenge.expiresAt) - Date.now()) / 1000));
      setSecondsLeft(s);
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [challenge, result]);

  const handleClose = () => {
    stopCamera();
    onClose();
  };

  const submitLiveFrame = useCallback(
    async (activeChallenge: ProofChallenge, frameB: number[], shiftX: number, delta: number) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setIsSubmitting(true);
      setError(null);
      stopCamera();
      try {
        const res = await onSubmitProof({
          serverId: server.id,
          nicheTag: selectedNiche,
          mode: 'camera',
          challengeId: activeChallenge.id,
          isGalleryUpload: false,
          mimeType: 'image/jpeg',
          byteSize: 180_000,
          luminanceGrid: frameB,
          livenessDelta: delta,
          panShiftX: shiftX,
          gyroDeltaGamma: gyroMaxDeltaRef.current,
          hasGyro: hasGyroRef.current,
          isNewcomerSelfReport: isNewcomer,
        });
        setResult({ proof: res.proof, digitalSummary: res.digitalSummary });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Check-in failed.');
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [isNewcomer, onSubmitProof, selectedNiche, server.id, stopCamera]
  );

  const loadChallenge = useCallback(
    async (mode: 'camera' | 'digital_api') => {
      const ch = await onRequestChallenge(server.id, mode);
      setChallenge(ch);
      setCopiedBio(false);
      return ch;
    },
    [onRequestChallenge, server.id]
  );

  // Fetch bio-code challenge automatically when opening Digital tab
  useEffect(() => {
    if (tab !== 'digital' || result) return;
    if (challenge?.mode === 'digital_api' && secondsLeft > 15) return;
    loadChallenge('digital_api').catch((err) =>
      setError(err instanceof Error ? err.message : 'Could not prepare verification code.')
    );
  }, [tab, result, challenge?.mode, secondsLeft, loadChallenge]);

  const startCamera = async () => {
    setError(null);
    submittingRef.current = false;
    try {
      const ch = await loadChallenge('camera');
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
      setPanProgress(0);
      baseFrameRef.current = null;

      // Auto-capture loop: snaps automatically once the 1s nudge matches!
      pollRef.current = window.setInterval(() => {
        const video = videoRef.current;
        if (!video || video.readyState < 2 || submittingRef.current) return;
        const curr = frameLuminanceFromVideo(video);
        if (!curr.length) return;
        if (!baseFrameRef.current) {
          baseFrameRef.current = curr;
          return;
        }
        const shift = horizontalShift(baseFrameRef.current, curr);
        const delta = computeFrameDelta(baseFrameRef.current, curr);
        const directed = ch.direction === 'right' ? shift : -shift;
        const pct = Math.max(0, Math.min(100, Math.round((Math.max(directed, delta * 0.45) / 0.022) * 100)));
        setPanProgress(pct);

        if (directed >= 0.018 || delta >= 0.065) {
          void submitLiveFrame(ch, curr, shift, delta);
        }
      }, 140);
    } catch (err) {
      stopCamera();
      setError(
        err instanceof Error && err.message.includes('attempts')
          ? err.message
          : 'Camera unavailable here — upload a photo (Provisional) or verify via Digital bio code.'
      );
    }
  };

  const manualSnap = () => {
    const video = videoRef.current;
    if (!video || !challenge) return;
    const curr = frameLuminanceFromVideo(video);
    const base = baseFrameRef.current || curr;
    void submitLiveFrame(challenge, curr, horizontalShift(base, curr), computeFrameDelta(base, curr));
  };

  const handleFileUpload = async (file: File | null, isGallery: boolean) => {
    if (!file) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const { grid, mimeType, byteSize } = await sampleImageLuminance(file);
      const res = await onSubmitProof({
        serverId: server.id,
        nicheTag: selectedNiche,
        mode: isGallery ? 'camera' : 'screenshot',
        isGalleryUpload: true,
        mimeType,
        byteSize,
        luminanceGrid: grid,
        livenessDelta: 0,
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
    if (!challenge || challenge.mode !== 'digital_api') {
      setError('Preparing your bio code — try again in a second.');
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await onSubmitProof({
        serverId: server.id,
        nicheTag: selectedNiche,
        mode: 'digital_api',
        challengeId: challenge.id,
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
        className="horsey-glass animate-modal-in relative max-h-[92vh] w-full max-w-lg overflow-y-auto p-5 sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[var(--color-cream)]">
              Verify for {server.name}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-sage-muted)]">
              One quick check unlocks every board under {server.name} and raises your Anti-LARP Meter for the niche you pick below.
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

        {!result && availableNiches.length > 0 && (
          <div className="mt-3 rounded-xl border border-white/10 bg-black/25 p-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <span className="text-[var(--color-sage-muted)]">Raise Anti-LARP Meter for</span>
              <span className="font-pixel text-[10px] text-[var(--color-verified)]">
                #{selectedNiche}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {availableNiches.slice(0, 12).map((niche) => (
                <button
                  key={niche}
                  type="button"
                  onClick={() => setSelectedNiche(niche)}
                  className={`rounded-full px-2.5 py-0.5 font-pixel text-[10px] transition ${
                    selectedNiche === niche
                      ? 'bg-[var(--color-verified)]/22 text-[var(--color-verified)] ring-1 ring-[var(--color-verified)]/40'
                      : 'bg-white/[0.04] text-[var(--color-sage-muted)] hover:text-[var(--color-cream)]'
                  }`}
                >
                  #{niche}
                </button>
              ))}
            </div>
          </div>
        )}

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
                #{result.proof.nicheTag || selectedNiche} · CONFIDENCE {result.proof.confidence}% · PRIVATE VAULT (7D PURGE)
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
                Appeal sent to Core reviewers. You can also retry anytime.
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
                Retry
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
                  {cameraActive && challenge ? (
                    <div className="pointer-events-none absolute inset-x-3 bottom-3 space-y-2 rounded-2xl border border-white/15 bg-black/55 p-3 backdrop-blur-md">
                      <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--color-cream)]">
                        <span>
                          {challenge.direction === 'left' ? '← Nudge camera left' : 'Nudge camera right →'}
                        </span>
                        <span className="font-pixel text-[11px] text-[var(--color-verified)]">
                          {secondsLeft}s
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-white/15">
                        <div
                          className="h-full rounded-full bg-[var(--color-verified)] transition-all duration-150"
                          style={{ width: `${panProgress}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="px-6 text-center">
                      <Camera className="mx-auto h-7 w-7 text-[var(--color-verified)]/80" />
                      <p className="mt-2 text-xs text-[var(--color-sage-muted)]">
                        Opens viewfinder for a 1-second auto-capture nudge (← or →). No shutter tap needed.
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {cameraActive ? (
                    <>
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={manualSnap}
                        className="flex-1 rounded-full border border-[var(--color-verified)]/45 bg-[var(--color-verified)]/15 px-4 py-2 text-xs font-medium text-[var(--color-verified)] disabled:opacity-60"
                      >
                        {isSubmitting ? 'Checking…' : 'Snap Manually'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void startCamera()}
                        className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-2 text-xs text-[var(--color-cream)] hover:bg-white/5"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Swap</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void startCamera()}
                      className="flex-1 rounded-full bg-[var(--color-verified)] px-4 py-2.5 text-xs font-semibold text-[#0F1513] transition active:scale-[0.97]"
                    >
                      Open Camera (1s Check)
                    </button>
                  )}

                  <label className="cursor-pointer rounded-full border border-white/15 px-4 py-2.5 text-xs font-medium text-[var(--color-sage-muted)] transition hover:bg-white/5 hover:text-[var(--color-cream)]">
                    <span>{isSubmitting ? 'Checking…' : 'Upload (Provisional)'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => void handleFileUpload(e.target.files?.[0] || null, true)}
                    />
                  </label>
                </div>
              </div>
            )}

            {tab === 'digital' && (
              <form onSubmit={handleDigitalSubmit} className="space-y-3">
                <div className="horsey-inset space-y-2 p-3 text-xs text-[var(--color-sage-muted)]">
                  <div className="flex items-center justify-between gap-2 text-[var(--color-cream)]">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <ShieldCheck className="h-4 w-4 text-[var(--color-verified)]" />
                      Paste this code in your bio, then delete it after
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-white/10 bg-black/35 px-3 py-2">
                    <code className="font-pixel text-sm text-[var(--color-verified)]">
                      {challenge?.mode === 'digital_api' ? challenge.bioCode : 'horsey-····'}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        if (!challenge?.bioCode) return;
                        navigator.clipboard?.writeText(challenge.bioCode).catch(() => {});
                        setCopiedBio(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-[var(--color-cream)] hover:bg-white/10"
                    >
                      <Copy className="h-3 w-3" />
                      <span>{copiedBio ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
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
                  {isSubmitting ? 'Checking bio & stats…' : `Verify via ${provider === 'github' ? 'GitHub' : 'AniList'}`}
                </button>

                <div className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] text-[var(--color-sage-muted)]">
                  <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-newcomer)]" />
                  <span>
                    Android APK adds scoped <strong className="text-[var(--color-cream)]">allowlist-only app usage</strong> (MANGA Plus, Webtoon, Kindle, Hevy) — never full screen time.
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
                    Crop to just your niche app card (never your full screen time). Screenshots always stay <strong className="text-[var(--color-cream)]">Provisional</strong>.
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
                    onChange={(e) => void handleFileUpload(e.target.files?.[0] || null, false)}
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
