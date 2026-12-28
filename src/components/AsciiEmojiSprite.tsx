import { useEffect, useRef } from 'react';

interface AsciiEmojiSpriteProps {
  /** Starter silhouette key ('horse'|'manga'|'books'|'chip'|'dumbbell'|'shoe'|'bike'|'controller'|'coffee') or 'emoji' */
  iconKey: string;
  /** Unicode emoji used whenever iconKey === 'emoji' or fallback */
  emoji?: string;
  /** Soft pastel tint for the ASCII glyph dots */
  accentHex?: string;
  /** Target square pixel dimension of the sprite */
  size?: number;
  /** Matrix resolution ('fine' = sharper, 'chunky' = retro pixel-ASCII) */
  density?: 'fine' | 'chunky';
  /** Optional className */
  className?: string;
  /** Accessible label */
  label?: string;
}

// High-contrast crisp vector paths (viewBox 0 0 24 24) so starter ASCII-art emoji sprites
// look identical across Windows, macOS, Linux, and Android.
const SILHOUETTE_SVG: Record<string, string> = {
  horse: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="white">
    <path d="M10.5 2.5L13 5.2L15.2 2.8L16.2 6.8C17.6 8.3 18.8 10.6 19.6 13.5L21 15.8C21.3 16.5 20.9 17.4 20.1 17.6L17.4 18.2C16.7 18.4 16.1 17.9 15.9 17.2L15.4 15.3C14.8 16.7 14 18.5 13.6 21H5.6C6 16.8 5.2 12.2 6.8 8.3C7.7 6.1 9.1 4.4 10.5 2.5Z"/>
    <circle cx="14.5" cy="9.5" r="1.2" fill="black"/>
    <path d="M15.8 13.6Q17.4 14.5 18.6 13.3" stroke="black" stroke-width="1.2" fill="none" stroke-linecap="round"/>
  </svg>`,
  manga: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8" stroke-linejoin="round">
    <path d="M2.5 5.5C6.5 4.8 9.8 5.5 12 7C14.2 5.5 17.5 4.8 21.5 5.5V19C17.5 18.2 14.2 18.8 12 20.2C9.8 18.8 6.5 18.2 2.5 19Z" fill="rgba(255,255,255,0.28)"/>
    <line x1="12" y1="7" x2="12" y2="20"/>
    <rect x="5" y="8.5" width="4.5" height="3.2" fill="white" stroke="none"/>
    <rect x="5" y="13.2" width="4.5" height="2.8" fill="white" stroke="none"/>
    <rect x="14.5" y="8.5" width="4.5" height="7.5" fill="white" stroke="none"/>
  </svg>`,
  books: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="white">
    <rect x="4" y="4" width="14" height="4.2" rx="1.2" transform="rotate(-4 11 6)"/>
    <rect x="5.5" y="9.8" width="14.5" height="4.4" rx="1.2" transform="rotate(2 12 12)"/>
    <rect x="3.8" y="15.6" width="15.5" height="4.5" rx="1.2"/>
    <rect x="6" y="17.1" width="9" height="1.4" fill="black"/>
  </svg>`,
  chip: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round">
    <rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="rgba(255,255,255,0.32)"/>
    <rect x="9.8" y="9.8" width="4.4" height="4.4" fill="white" stroke="none"/>
    <path d="M9 3V6.5M12 3V6.5M15 3V6.5M9 17.5V21M12 17.5V21M15 17.5V21M3 9H6.5M3 12H6.5M3 15H6.5M17.5 9H21M17.5 12H21M17.5 15H21"/>
  </svg>`,
  dumbbell: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="white">
    <rect x="2" y="8" width="2.8" height="8" rx="1"/>
    <rect x="5.2" y="6" width="3.2" height="12" rx="1.1"/>
    <rect x="8.4" y="10.6" width="7.2" height="2.8" rx="0.8"/>
    <rect x="15.6" y="6" width="3.2" height="12" rx="1.1"/>
    <rect x="19.2" y="8" width="2.8" height="8" rx="1"/>
  </svg>`,
  shoe: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="white">
    <path d="M3.5 15.5V11L7.8 6.5L11.2 9.4C13 11.2 15.5 12 18.8 12.6C20.5 13 21.5 14.3 21.5 16V17.4H3.5V15.5Z"/>
    <rect x="3" y="17.8" width="19" height="1.8" rx="0.9"/>
    <line x1="9" y1="10.5" x2="11" y2="8.8" stroke="black" stroke-width="1.2"/>
    <line x1="11.5" y1="12.2" x2="13.5" y2="10.8" stroke="black" stroke-width="1.2"/>
  </svg>`,
  bike: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="6.2" cy="15.8" r="4"/>
    <circle cx="17.8" cy="15.8" r="4"/>
    <path d="M6.2 15.8L10.2 9.5H15.2L17.8 15.8M10.2 9.5L12 15.8H6.2M8.8 7.8H11.5M14.6 7.5H17"/>
  </svg>`,
  controller: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="white">
    <path d="M6.5 8.5H17.5C20.2 8.5 22 11.2 21.5 15.2C21.2 17.6 19.6 18.8 18 17.5L15.8 15.5H8.2L6 17.5C4.4 18.8 2.8 17.6 2.5 15.2C2 11.2 3.8 8.5 6.5 8.5Z"/>
    <path d="M6.5 12H9.5M8 10.5V13.5" stroke="black" stroke-width="1.5" stroke-linecap="round"/>
    <circle cx="15.2" cy="11.6" r="0.95" fill="black"/>
    <circle cx="17.2" cy="13" r="0.95" fill="black"/>
  </svg>`,
  coffee: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round">
    <path d="M8.5 4.2C8.5 5.4 9.5 5.4 9.5 6.6M12 3.4C12 4.8 13 4.8 13 6.2M15.5 4.2C15.5 5.4 16.5 5.4 16.5 6.6"/>
    <path d="M5 9H17V14.5C17 17.5 14.5 19.5 11 19.5C7.5 19.5 5 17.5 5 14.5V9Z" fill="white"/>
    <path d="M17 10.5H18.8C20.3 10.5 21 11.5 21 12.8C21 14 20.1 15 18.8 15H17"/>
    <line x1="4.5" y1="21" x2="17.5" y2="21"/>
  </svg>`,
};

const GLYPH_RAMP = '.:+*#';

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
 * Renders ANY emoji or starter icon silhouette as a crisp, unmistakable mini ASCII-art sprite.
 * Preserves the exact recognizable emoji shape while styling every cell as a tiny monospace glyph.
 */
export function AsciiEmojiSprite({
  iconKey,
  emoji = '✨',
  accentHex = '#6AD9C5',
  size = 44,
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

    const cols = density === 'chunky' ? 13 : 19;
    const rows = cols;
    const cell = size / cols;

    const off = document.createElement('canvas');
    off.width = cols;
    off.height = rows;
    const oCtx = off.getContext('2d', { willReadFrequently: true });
    if (!oCtx) return;

    const [ar, ag, ab] = parseHex(accentHex);

    const drawAsciiFromBitmap = (useEmojiColors: boolean) => {
      const data = oCtx.getImageData(0, 0, cols, rows).data;
      ctx.clearRect(0, 0, size, size);
      ctx.font = `${Math.max(4, Math.round(cell * 1.18))}px "Departure Mono", ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let y = 0; y < rows; y += 1) {
        for (let x = 0; x < cols; x += 1) {
          const idx = (y * cols + x) * 4;
          const a = data[idx + 3] / 255;
          if (a < 0.18) continue;

          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          const intensity = Math.max(0.18, Math.min(1, lum * a + a * 0.25));
          const ch = GLYPH_RAMP[Math.min(GLYPH_RAMP.length - 1, Math.floor(intensity * GLYPH_RAMP.length))];

          if (useEmojiColors) {
            const mr = Math.round(r * 0.65 + ar * 0.35);
            const mg = Math.round(g * 0.65 + ag * 0.35);
            const mb = Math.round(b * 0.65 + ab * 0.35);
            ctx.fillStyle = `rgba(${mr}, ${mg}, ${mb}, ${Math.min(1, 0.55 + intensity * 0.45).toFixed(2)})`;
          } else {
            // Soft gradient tint across the ASCII horse & starter icons (mint -> lavender feel for horse)
            const mix = iconKey === 'horse' ? x / cols : y / rows * 0.35;
            const cr = Math.round(ar * (1 - mix) + 184 * mix);
            const cg = Math.round(ag * (1 - mix) + 168 * mix);
            const cb = Math.round(ab * (1 - mix) + 248 * mix);
            ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${Math.min(1, 0.45 + intensity * 0.55).toFixed(2)})`;
          }

          ctx.fillText(ch, x * cell + cell * 0.5, y * cell + cell * 0.54);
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
        drawAsciiFromBitmap(false);
      };
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      return () => {
        cancelled = true;
      };
    }

    // Dynamic Unicode emoji -> ASCII-art sprite for ANY user-created niche!
    oCtx.clearRect(0, 0, cols, rows);
    oCtx.font = `${Math.round(cols * 0.84)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    oCtx.textAlign = 'center';
    oCtx.textBaseline = 'middle';
    oCtx.fillText(emoji || '✨', cols * 0.5, rows * 0.54);
    drawAsciiFromBitmap(true);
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
