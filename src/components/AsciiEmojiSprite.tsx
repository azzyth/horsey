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

/**
 * Hand-crafted, strict-grid monospace ASCII & box-drawing icons.
 * Every line is padded to an identical character width so icons stay razor-sharp
 * at small sizes with zero canvas downsampling blur.
 */
const CRISP_ASCII_ART: Record<string, string[]> = {
  // Smiling horse head outline (pointing right: ears, mane, eye, smiling snout)
  horse: [
    '  /\\_/\\  ',
    ' //  o \\ ',
    '((    \\_)',
    ' \\\\ ,-\'  ',
    '  \\|     ',
  ],
  // Otaku: stylized headphones + happy anime face
  otaku: [
    ' ┌─────┐ ',
    'd│ ^ ^ │b',
    'd│  v  │b',
    ' └─────┘ ',
  ],
  torii: [
    ' ┌─────┐ ',
    'd│ ^ ^ │b',
    'd│  v  │b',
    ' └─────┘ ',
  ],
  // Games: crisp classic gamepad silhouette
  controller: [
    '┌───────┐',
    '│ +  o o│',
    '│  ───  │',
    '└─┘   └─┘',
  ],
  // Interests: node grid / starburst microchip
  chip: [
    '  │   │  ',
    '──┌───┐──',
    '  │ * │  ',
    '──└───┘──',
  ],
  // Creative: crisp fountain pen nib
  palette: [
    '   /\\    ',
    '  /  \\   ',
    ' / () \\  ',
    ' └─┬┬─┘  ',
  ],
  // Other: clean bracketed diamond / orb
  compass: [
    '   / \\   ',
    '[ / o \\ ]',
    '[ \\   / ]',
    '   \\ /   ',
  ],
  // Coffee cup preview for custom board icon tester
  coffee: [
    '  ( (    ',
    '┌─────┐  ',
    '│ ~~~ ├─┐',
    '└─────┴─┘',
  ],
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
 * Renders razor-sharp, grid-aligned ASCII / box-drawing icons for Horsey's logo
 * and all 5 Major Categories. Falls back to a high-contrast ASCII renderer for
 * arbitrary user-chosen emojis inside the custom board preview modal.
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
  const art = CRISP_ASCII_ART[iconKey];
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (art) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cols = density === 'chunky' ? 8 : 10;
    const rows = density === 'chunky' ? 7 : 9;
    const cellW = size / cols;
    const cellH = size / rows;

    const off = document.createElement('canvas');
    off.width = cols;
    off.height = rows;
    const oCtx = off.getContext('2d', { willReadFrequently: true });
    if (!oCtx) return;

    oCtx.clearRect(0, 0, cols, rows);
    oCtx.font = `${Math.round(Math.min(cols, rows) * 0.88)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    oCtx.textAlign = 'center';
    oCtx.textBaseline = 'middle';
    oCtx.fillText(emoji || '✨', cols * 0.5, rows * 0.54);

    const data = oCtx.getImageData(0, 0, cols, rows).data;
    const [ar, ag, ab] = parseHex(accentHex);

    ctx.clearRect(0, 0, size, size);
    ctx.font = `${Math.max(7, Math.round(Math.min(cellW, cellH) * 1.25))}px "Departure Mono", ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const ramp = '.:+*#';
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        const idx = (y * cols + x) * 4;
        const a = data[idx + 3] / 255;
        if (a < 0.25) continue;
        const lum = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255;
        const ch = ramp[Math.min(ramp.length - 1, Math.floor((lum * 0.7 + a * 0.3) * ramp.length))];
        const mr = Math.round(data[idx] * 0.55 + ar * 0.45);
        const mg = Math.round(data[idx + 1] * 0.55 + ag * 0.45);
        const mb = Math.round(data[idx + 2] * 0.55 + ab * 0.45);
        ctx.fillStyle = `rgba(${mr}, ${mg}, ${mb}, 0.95)`;
        ctx.fillText(ch, x * cellW + cellW * 0.5, y * cellH + cellH * 0.54);
      }
    }
  }, [art, emoji, accentHex, size, density]);

  if (art) {
    const isHorse = iconKey === 'horse';
    const fontSize = Math.max(7, Math.round(size * (isHorse ? 0.175 : 0.185)));
    return (
      <div
        role={label ? 'img' : undefined}
        aria-label={label}
        aria-hidden={label ? undefined : true}
        style={{ width: size, height: size }}
        className={`flex shrink-0 items-center justify-center overflow-hidden select-none ${className}`}
      >
        <pre
          className={`m-0 font-pixel leading-[1.08] tracking-normal whitespace-pre ${
            isHorse
              ? 'bg-gradient-to-br from-[#7CE8D4] via-[#A9DCE8] to-[#C8B9FF] bg-clip-text text-transparent'
              : ''
          }`}
          style={{
            fontSize: `${fontSize}px`,
            color: isHorse ? undefined : accentHex,
          }}
        >
          {art.join('\n')}
        </pre>
      </div>
    );
  }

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
