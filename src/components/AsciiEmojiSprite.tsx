import { useEffect, useRef } from 'react';

interface AsciiEmojiSpriteProps {
  iconKey: string;
  emoji?: string;
  accentHex?: string;
  size?: number;
  density?: 'fine' | 'chunky';
  className?: string;
  label?: string;
}

// Clean, high-legibility silhouettes for Horsey's smiling head logo, 5 Major Categories, and preview.
// Rendered as sparse hatched ASCII (edge contour glyphs + translucent interior hatching) so every
// glyph breathes instead of fusing into a dense pixel blob.
const SILHOUETTE_SVG: Record<string, string> = {
  horse: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" fill="white">
    <path d="M9.5 3L12.6 6.4L15.4 3.4L17 7.8C19 9.5 20.6 12.2 21.8 15.6L23.5 18.2C24 19.1 23.4 20.3 22.3 20.6L19.1 21.3C18.2 21.5 17.3 20.9 17 19.9L16.3 17.8C15.5 19.7 14.5 22 14 25H4.8C5.4 20 4.4 14.3 6.3 9.7C7.3 7.2 8.2 5.2 9.5 3Z"/>
    <circle cx="15.8" cy="11.2" r="1.5" fill="black"/>
    <path d="M17.2 16Q19.3 17.4 21 15.6" stroke="black" stroke-width="1.6" fill="none" stroke-linecap="round"/>
  </svg>`,
  torii: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" fill="white">
    <path d="M2.5 6.5Q14 9 25.5 6.5V9.5Q14 11.4 2.5 9.5Z"/>
    <rect x="4.5" y="11.8" width="19" height="2.4" rx="0.8"/>
    <rect x="7.5" y="9.2" width="2.8" height="15.3" rx="0.8"/>
    <rect x="17.7" y="9.2" width="2.8" height="15.3" rx="0.8"/>
    <rect x="12.8" y="9.2" width="2.4" height="3.6"/>
  </svg>`,
  controller: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" fill="white">
    <path d="M7.5 9.5H20.5C23.8 9.5 25.8 12.8 25.1 17.6C24.7 20.4 22.8 21.8 20.9 20.2L18.3 17.8H9.7L7.1 20.2C5.2 21.8 3.3 20.4 2.9 17.6C2.2 12.8 4.2 9.5 7.5 9.5Z"/>
    <path d="M7.4 14H11.4M9.4 12V16" stroke="black" stroke-width="1.8" stroke-linecap="round"/>
    <circle cx="17.6" cy="13.2" r="1.15" fill="black"/>
    <circle cx="20.2" cy="15.1" r="1.15" fill="black"/>
  </svg>`,
  chip: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" fill="none" stroke="white" stroke-width="2" stroke-linecap="round">
    <rect x="7.5" y="7.5" width="13" height="13" rx="2.4" fill="rgba(255,255,255,0.45)"/>
    <rect x="11.4" y="11.4" width="5.2" height="5.2" fill="white" stroke="none"/>
    <path d="M10.5 3.2V7.2M14 3.2V7.2M17.5 3.2V7.2M10.5 20.8V24.8M14 20.8V24.8M17.5 20.8V24.8M3.2 10.5H7.2M3.2 14H7.2M3.2 17.5H7.2M20.8 10.5H24.8M20.8 14H24.8M20.8 17.5H24.8"/>
  </svg>`,
  palette: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" fill="white">
    <path d="M14 3.5C7.9 3.5 3.2 8.1 3.2 14.1C3.2 20.1 8 24.5 13.7 24.5C15.8 24.5 17 23.2 16.5 21.4C16.1 20 17 18.8 18.5 18.8H20.4C23.1 18.8 24.8 16.8 24.8 13.9C24.8 8 20.1 3.5 14 3.5Z"/>
    <circle cx="8.8" cy="11.2" r="1.6" fill="black"/>
    <circle cx="13.2" cy="8.4" r="1.6" fill="black"/>
    <circle cx="18.3" cy="9.6" r="1.6" fill="black"/>
    <circle cx="8.6" cy="16.2" r="1.6" fill="black"/>
  </svg>`,
  compass: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" fill="none" stroke="white" stroke-width="2">
    <circle cx="14" cy="14" r="10.2"/>
    <polygon points="14,6.2 16.6,14 14,21.8 11.4,14" fill="white" stroke="none"/>
    <circle cx="14" cy="14" r="1.6" fill="black" stroke="none"/>
  </svg>`,
  coffee: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" fill="none" stroke="white" stroke-width="2" stroke-linecap="round">
    <path d="M10 4.8C10 6.2 11.2 6.2 11.2 7.6M14 3.8C14 5.4 15.2 5.4 15.2 7M18 4.8C18 6.2 19.2 6.2 19.2 7.6"/>
    <path d="M5.8 10.5H19.6V17C19.6 20.5 16.7 22.8 12.7 22.8C8.7 22.8 5.8 20.5 5.8 17V10.5Z" fill="white"/>
    <path d="M19.6 12.3H21.8C23.5 12.3 24.4 13.4 24.4 14.9C24.4 16.4 23.4 17.5 21.8 17.5H19.6"/>
    <line x1="5" y1="24.6" x2="20.4" y2="24.6"/>
  </svg>`,
};

function parseHex(hex = '#6AD9C5'): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [106, 217, 197];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

/**
 * Renders crisp, airy hatched ASCII-art sprites (inspired by translucent terminal art).
 * Boundary cells use directional outline characters (`|`, `-`, `/`, `\`, `+`), while
 * interior cells alternate delicate hatching (`:`, `/`, `·`) with transparent negative space
 * so glyphs stay legible instead of clumping into a dense pixel block.
 */
export function AsciiEmojiSprite({
  iconKey,
  emoji = '✨',
  accentHex = '#6AD9C5',
  size = 46,
  density = 'fine',
  className = '',
  label,
}: AsciiEmojiSpriteProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Sparse character grid: roomy cells so each ASCII character reads cleanly
    const cols = density === 'chunky' ? 9 : 12;
    const rows = density === 'chunky' ? 9 : 11;
    const cellW = size / cols;
    const cellH = size / rows;

    const off = document.createElement('canvas');
    off.width = cols;
    off.height = rows;
    const oCtx = off.getContext('2d', { willReadFrequently: true });
    if (!oCtx) return;

    const [ar, ag, ab] = parseHex(accentHex);

    const drawAiryAscii = (useEmojiColors: boolean) => {
      const data = oCtx.getImageData(0, 0, cols, rows).data;
      const mask = new Float32Array(cols * rows);
      for (let i = 0; i < cols * rows; i += 1) {
        const a = data[i * 4 + 3] / 255;
        const lum = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255;
        mask[i] = a > 0.2 ? lum * a : 0;
      }

      ctx.clearRect(0, 0, size, size);
      const fontPx = Math.max(6, Math.round(Math.min(cellW, cellH) * 1.48));
      ctx.font = `${fontPx}px "Departure Mono", ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const at = (x: number, y: number) =>
        x >= 0 && x < cols && y >= 0 && y < rows ? mask[y * cols + x] : 0;

      for (let y = 0; y < rows; y += 1) {
        for (let x = 0; x < cols; x += 1) {
          const val = mask[y * cols + x];
          if (val < 0.18) continue;

          const up = at(x, y - 1) >= 0.18;
          const down = at(x, y + 1) >= 0.18;
          const left = at(x - 1, y) >= 0.18;
          const right = at(x + 1, y) >= 0.18;
          const isEdge = !up || !down || !left || !right;

          let ch = '';
          let alpha = 0.85;

          if (isEdge) {
            if (!up && !left) ch = '/';
            else if (!up && !right) ch = '\\';
            else if (!down && !left) ch = '\\';
            else if (!down && !right) ch = '/';
            else if (!left || !right) ch = '|';
            else ch = '-';
            alpha = 0.72 + val * 0.24;
          } else {
            // Sparse translucent interior hatching (like veil's airy horse texture)
            if ((x + y) % 2 === 0) {
              ch = val > 0.72 ? '/' : ':';
              alpha = 0.34 + val * 0.22;
            } else if (val > 0.82 && (x * 3 + y) % 3 === 0) {
              ch = '.';
              alpha = 0.26;
            } else {
              continue; // Intentional negative space keeps sprite light and crisp
            }
          }

          const idx = (y * cols + x) * 4;
          if (useEmojiColors) {
            const mr = Math.round(data[idx] * 0.62 + ar * 0.38);
            const mg = Math.round(data[idx + 1] * 0.62 + ag * 0.38);
            const mb = Math.round(data[idx + 2] * 0.62 + ab * 0.38);
            ctx.fillStyle = `rgba(${mr}, ${mg}, ${mb}, ${Math.min(0.96, alpha).toFixed(2)})`;
          } else {
            const mix = iconKey === 'horse' ? x / cols : (y / rows) * 0.28;
            const cr = Math.round(ar * (1 - mix) + 184 * mix);
            const cg = Math.round(ag * (1 - mix) + 168 * mix);
            const cb = Math.round(ab * (1 - mix) + 248 * mix);
            ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${Math.min(0.96, alpha).toFixed(2)})`;
          }

          ctx.fillText(ch, x * cellW + cellW * 0.5, y * cellH + cellH * 0.54);
        }
      }
    };

    const svg = SILHOUETTE_SVG[iconKey];
    if (svg) {
      let cancelled = false;
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        oCtx.clearRect(0, 0, cols, rows);
        oCtx.drawImage(img, 0, 0, cols, rows);
        drawAiryAscii(false);
      };
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      return () => {
        cancelled = true;
      };
    }

    oCtx.clearRect(0, 0, cols, rows);
    oCtx.font = `${Math.round(Math.min(cols, rows) * 0.85)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    oCtx.textAlign = 'center';
    oCtx.textBaseline = 'middle';
    oCtx.fillText(emoji || '✨', cols * 0.5, rows * 0.54);
    drawAiryAscii(true);
  }, [iconKey, emoji, accentHex, size, density]);

  return (
    <canvas
      ref={canvasRef}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ width: size, height: size }}
      className={`block shrink-0 ${className}`}
    />
  );
}
