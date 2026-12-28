import { useEffect, useRef } from 'react';

interface Firefly {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  glyph: string;
  size: number;
  hue: 'cream' | 'mint' | 'gold';
}

/**
 * Meadow Nocturne ambient ASCII background:
 * - Soft mossy twilight hill contours made of delicate monospace glyphs
 * - Gently swaying ASCII meadow grass along the lower horizon
 * - Drifting firefly dots (., *, °) softly pulsing
 *
 * Battery-safe: throttled (~12fps), pauses when tab is hidden or prefers-reduced-motion is set.
 */
export function MeadowAsciiBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let rafId: number | null = null;
    let lastDraw = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const fireflies: Firefly[] = Array.from({ length: 34 }, (_, i) => ({
      x: Math.random(),
      y: Math.random() * 0.85,
      vx: (Math.random() - 0.5) * 0.000018,
      vy: (Math.random() - 0.5) * 0.000012,
      phase: Math.random() * Math.PI * 2,
      glyph: i % 5 === 0 ? '*' : i % 3 === 0 ? '°' : '.',
      size: i % 5 === 0 ? 14 : 11,
      hue: i % 7 === 0 ? 'gold' : i % 3 === 0 ? 'mint' : 'cream',
    }));

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';

      // 1) Faint topographic hill ridges along the upper-middle horizon
      const ridgeRows = [
        { baseY: height * 0.24, amp: 24, freq: 0.0042, speed: 0.00012, color: 'rgba(180, 210, 195, 0.14)', step: 14, glyphA: '.', glyphB: '-' },
        { baseY: height * 0.32, amp: 32, freq: 0.0034, speed: -0.00009, color: 'rgba(154, 184, 170, 0.11)', step: 16, glyphA: '~', glyphB: ',' },
      ];
      ctx.font = '11px "Departure Mono", ui-monospace, monospace';
      for (const r of ridgeRows) {
        ctx.fillStyle = r.color;
        for (let x = 0; x < width + r.step; x += r.step) {
          const wave = Math.sin(x * r.freq + t * r.speed) * r.amp + Math.cos(x * r.freq * 0.52) * 14;
          const y = r.baseY + wave;
          const slope = Math.cos(x * r.freq + t * r.speed);
          const ch = slope > 0.45 ? '/' : slope < -0.45 ? '\\' : (Math.floor(x / r.step) % 2 === 0 ? r.glyphA : r.glyphB);
          ctx.fillText(ch, x, y);
        }
      }

      // 2) Delicate swaying ASCII meadow grass across the lower edge
      const grassStep = width < 640 ? 12 : 14;
      const tiers = [
        { y: height - 96, alpha: 0.12, chars: ['.', ',', "'", '`'] },
        { y: height - 74, alpha: 0.17, chars: ['/', '|', '\\', ','] },
        { y: height - 52, alpha: 0.22, chars: ['/', '\\', '|', '~'] },
        { y: height - 30, alpha: 0.26, chars: ['/', '|', '\\', ';'] },
        { y: height - 12, alpha: 0.28, chars: ['_', '.', ',', '~'] },
      ];

      ctx.font = '12px "Departure Mono", ui-monospace, monospace';
      tiers.forEach((tier, ti) => {
        for (let x = 6; x < width; x += grassStep) {
          const seed = Math.sin(x * 0.17 + ti * 2.1);
          if (seed < -0.35 && ti < 2) continue; // airy organic tufts
          const sway = Math.sin(t * 0.001 + x * 0.014 + ti * 0.8);
          const offsetX = reducedMotion ? 0 : sway * (ti === 0 ? 1.5 : 3);
          const ch =
            ti >= 1 && ti <= 3
              ? sway > 0.35
                ? '/'
                : sway < -0.35
                  ? '\\'
                  : tier.chars[Math.abs(Math.floor(x + ti)) % tier.chars.length]
              : tier.chars[Math.abs(Math.floor(x + ti)) % tier.chars.length];
          const isHighlight = seed > 0.72;
          ctx.fillStyle = isHighlight
            ? `rgba(106, 217, 197, ${(tier.alpha * 0.9).toFixed(2)})`
            : `rgba(218, 224, 210, ${tier.alpha.toFixed(2)})`;
          ctx.fillText(ch, x + offsetX, tier.y + Math.sin(x * 0.03) * 4);
        }
      });

      // 3) Drifting firefly ASCII dots
      for (const f of fireflies) {
        if (!reducedMotion) {
          f.x = (f.x + f.vx * 80 + 1) % 1;
          f.y = (f.y + f.vy * 80 + 0.85) % 0.85;
        }
        const pulse = 0.3 + 0.55 * (0.5 + 0.5 * Math.sin(t * 0.0014 + f.phase));
        const px = f.x * width;
        const py = f.y * height;
        ctx.font = `${f.size}px "Departure Mono", ui-monospace, monospace`;
        if (f.hue === 'gold') {
          ctx.fillStyle = `rgba(234, 182, 104, ${(pulse * 0.72).toFixed(2)})`;
        } else if (f.hue === 'mint') {
          ctx.fillStyle = `rgba(106, 217, 197, ${(pulse * 0.65).toFixed(2)})`;
        } else {
          ctx.fillStyle = `rgba(242, 239, 230, ${(pulse * 0.52).toFixed(2)})`;
        }
        ctx.fillText(f.glyph, px, py);
      }
    };

    const tick = (now: number) => {
      if (document.hidden) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      if (now - lastDraw >= 80) {
        lastDraw = now;
        drawFrame(now);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    resize();
    drawFrame(0);
    if (!reducedMotion) {
      rafId = window.requestAnimationFrame(tick);
    }

    window.addEventListener('resize', resize, { passive: true });
    return () => {
      window.removeEventListener('resize', resize);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 18% 12%, rgba(106, 217, 197, 0.08), transparent 42%), radial-gradient(circle at 82% 18%, rgba(184, 168, 248, 0.07), transparent 46%), linear-gradient(180deg, #111614 0%, #161d1a 55%, #121815 100%)',
        }}
      />
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
