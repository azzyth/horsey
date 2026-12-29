import { useEffect, useRef } from 'react';

interface Firefly {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  glyph: string;
  hue: 'cream' | 'mint' | 'gold';
}

/**
 * Calm Meadow Nocturne ASCII background:
 * - Soft swaying ASCII grass strictly along the bottom edge (zero diagonal lines crossing text)
 * - Sparse drifting firefly dots in the twilight margins
 * - Battery-safe (~12fps), pauses when hidden or prefers-reduced-motion is enabled.
 */
export function MeadowAsciiBackdrop({ animated = true }: { animated?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      !animated || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let rafId: number | null = null;
    let lastDraw = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const fireflies: Firefly[] = Array.from({ length: 22 }, (_, i) => ({
      x: Math.random(),
      y: i % 2 === 0 ? Math.random() * 0.14 : 0.84 + Math.random() * 0.12,
      vx: (Math.random() - 0.5) * 0.000014,
      vy: (Math.random() - 0.5) * 0.000008,
      phase: Math.random() * Math.PI * 2,
      glyph: i % 5 === 0 ? '*' : '.',
      hue: i % 6 === 0 ? 'gold' : i % 3 === 0 ? 'mint' : 'cream',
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

      // Calm bottom-only ASCII meadow tufts (never crosses panels/text)
      const grassStep = width < 640 ? 14 : 16;
      const rows = [
        { y: height - 38, alpha: 0.14, chars: ['.', ',', '`'] },
        { y: height - 22, alpha: 0.2, chars: ['|', ',', ';', '.'] },
        { y: height - 9, alpha: 0.24, chars: ['_', '.', ',', '~'] },
      ];

      ctx.font = '11px "Departure Mono", ui-monospace, monospace';
      rows.forEach((row, ri) => {
        for (let x = 8; x < width; x += grassStep) {
          const seed = Math.sin(x * 0.19 + ri * 2.3);
          if (seed < -0.25 && ri === 0) continue;
          const sway = Math.sin(t * 0.0009 + x * 0.015 + ri * 0.7);
          const offsetX = reducedMotion ? 0 : sway * 1.8;
          const ch = row.chars[Math.abs(Math.floor(x + ri)) % row.chars.length];
          ctx.fillStyle =
            seed > 0.76
              ? `rgba(106, 217, 197, ${row.alpha.toFixed(2)})`
              : `rgba(218, 224, 210, ${row.alpha.toFixed(2)})`;
          ctx.fillText(ch, x + offsetX, row.y);
        }
      });

      // Subtle firefly dots strictly in top/bottom outer margins
      ctx.font = '12px "Departure Mono", ui-monospace, monospace';
      for (const f of fireflies) {
        if (!reducedMotion) {
          f.x = (f.x + f.vx * 80 + 1) % 1;
        }
        const pulse = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(t * 0.0013 + f.phase));
        const px = f.x * width;
        const py = f.y * height;
        if (f.hue === 'gold') {
          ctx.fillStyle = `rgba(234, 182, 104, ${(pulse * 0.55).toFixed(2)})`;
        } else if (f.hue === 'mint') {
          ctx.fillStyle = `rgba(106, 217, 197, ${(pulse * 0.52).toFixed(2)})`;
        } else {
          ctx.fillStyle = `rgba(242, 239, 230, ${(pulse * 0.38).toFixed(2)})`;
        }
        ctx.fillText(f.glyph, px, py);
      }
    };

    const tick = (now: number) => {
      if (document.hidden) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      if (now - lastDraw >= 85) {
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
  }, [animated]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 18% 10%, rgba(106, 217, 197, 0.07), transparent 40%), radial-gradient(circle at 82% 16%, rgba(184, 168, 248, 0.06), transparent 44%), linear-gradient(180deg, #111614 0%, #151c19 55%, #111614 100%)',
        }}
      />
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
