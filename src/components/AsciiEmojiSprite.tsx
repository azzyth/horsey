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

interface PixelSpriteDef {
  palette: Record<string, string>;
  rows: string[];
}

/**
 * Hand-crafted 16x16 8-bit pixel-art emoji sprites rendered with crispEdges
 * (zero anti-aliasing blur) for Horsey's logo, 5 Major Categories, and preview.
 */
const PIXEL_SPRITES: Record<string, PixelSpriteDef> = {
  // Smiling 8-bit horse head (mint-cream coat, lavender mane, bright eye, rosy smile)
  horse: {
    palette: {
      k: '#0D1210',
      m: '#A994F5',
      M: '#DED5FF',
      c: '#7EE3CE',
      h: '#D7FFF4',
      s: '#49A897',
      w: '#FFFFFF',
      p: '#F2A39A',
    },
    rows: [
      '.....kk..kk.....',
      '....kMkk.kck....',
      '...kMmkckchk....',
      '..kMmkkcchcck...',
      '..kmmkcckwcck...',
      '.kMmkccckkccck..',
      '.kmmkccccccccck.',
      '.kmmkcccccccccck',
      '..kmmkccccccccpk',
      '..kmmkccsccpppk.',
      '...kmkccssccck..',
      '...kmkccsskkk...',
      '...kckccsk......',
      '...kcccssk......',
      '...kccccsk......',
      '...kkkkkkk......',
    ],
  },
  // Otaku: 8-bit lavender headphones + glowing cyan anime sparkle
  otaku: {
    palette: {
      k: '#0D1210',
      b: '#B8A8F8',
      h: '#EDE6FF',
      c: '#F2A39A',
      r: '#C86D88',
      s: '#6AD9C5',
    },
    rows: [
      '....kkkkkkkk....',
      '...khhhhhhhhk...',
      '..khbbbbbbbbhk..',
      '..kbbkkkkkkbbk..',
      '.kbbk..s...kbbk.',
      '.kbk..sss...kbk.',
      '.kbk...s....kbk.',
      'kkck........kckk',
      'kccrk......krcck',
      'kccrk..ss..krcck',
      'kccrk.ssss.krcck',
      'kccrk..ss..krcck',
      'kccrk......krcck',
      '.krrk......krrk.',
      '..kkk......kkk..',
      '................',
    ],
  },
  // Games: 8-bit coral gamepad with crisp D-pad & mint/gold buttons
  controller: {
    palette: {
      k: '#0D1210',
      b: '#F2A39A',
      h: '#FFD4CE',
      s: '#B86660',
      w: '#F2EFE6',
      g: '#6AD9C5',
      y: '#EAB668',
    },
    rows: [
      '................',
      '................',
      '...kkkkkkkkkk...',
      '..khhhhhhhhhhk..',
      '.khbbbbbbbbbbhk.',
      '.kbbwbbbbbbgbbk.',
      '.kbwwwbbbbybbbk.',
      '.kbbwbbbbbbgbbk.',
      '.kbbbbssssbbbbk.',
      '.kbbbskkkkssbbk.',
      '.kbbbsk..ksbbbk.',
      '.kbbk......kbbk.',
      '..kk........kk..',
      '................',
      '................',
      '................',
    ],
  },
  // Interests: 8-bit teal microchip with gold pins & glowing mint core
  chip: {
    palette: {
      k: '#0D1210',
      p: '#EAB668',
      b: '#264B44',
      t: '#6AD9C5',
      h: '#D2FFF7',
    },
    rows: [
      '................',
      '....p..p..p.....',
      '....p..p..p.....',
      '...kkkkkkkkkk...',
      '.ppkbbbbbbbbkpp.',
      '...kbttttttbk...',
      '...kbtbbbbtbk...',
      '.ppkbtbhhbtbkpp.',
      '...kbtbhhbtbk...',
      '...kbtbbbbtbk...',
      '.ppkbttttttbkpp.',
      '...kbbbbbbbbk...',
      '...kkkkkkkkkk...',
      '....p..p..p.....',
      '....p..p..p.....',
      '................',
    ],
  },
  // Creative: 8-bit wooden painter's palette with colorful paint dabs
  palette: {
    palette: {
      k: '#0D1210',
      w: '#D7C3A3',
      h: '#F3E5CE',
      s: '#9E8768',
      r: '#F28B7D',
      y: '#EAB668',
      g: '#6AD9C5',
      v: '#B8A8F8',
    },
    rows: [
      '................',
      '.....kkkkkk.....',
      '...kkhhhhhhkk...',
      '..khwwwwwwwwhk..',
      '.khwwrrwwyywwhk.',
      '.kwwwrrwwyywwwk.',
      '.kwwwwwwwwwwvvk.',
      '.kwwggwwwwwwvvk.',
      '.kwwggwwwwwwwwk.',
      '.kwwwwwwkkkwwwk.',
      '.kswwwwk..ksswk.',
      '..kswwwk..kksk..',
      '...ksssskk.kk...',
      '....kkkkk.......',
      '................',
      '................',
    ],
  },
  // Other: 8-bit blue bezel compass with red/cream needle & gold center
  compass: {
    palette: {
      k: '#0D1210',
      r: '#7CB4E8',
      h: '#CBE5FF',
      f: '#1B2732',
      n: '#F28B7D',
      w: '#F2EFE6',
      g: '#EAB668',
    },
    rows: [
      '.....kkkkkk.....',
      '...kkhhhhhhkk...',
      '..khrkkkkkkrhk..',
      '..krkffffffkrk..',
      '.krkfffnnfffkrk.',
      '.krkfffnnfffkrk.',
      '.krkffnnnnffkrk.',
      '.krkfffggfffkrk.',
      '.krkffwwwwffkrk.',
      '.krkfffwwfffkrk.',
      '.krkfffwwfffkrk.',
      '..krkffffffkrk..',
      '..krrkkkkkkrrk..',
      '...kkrrrrrrkk...',
      '.....kkkkkk.....',
      '................',
    ],
  },
  // Coffee: 8-bit steaming mug for the custom board icon preview
  coffee: {
    palette: {
      k: '#0D1210',
      s: '#9AA6A0',
      c: '#F2EFE6',
      h: '#FFFFFF',
      d: '#B9B3A5',
      b: '#EAB668',
    },
    rows: [
      '.....s...s......',
      '....s...s.......',
      '.....s...s......',
      '................',
      '..kkkkkkkkkk....',
      '.khbbbbbbbbck...',
      '.khccccccccckkk.',
      '.khccccccccck.ck',
      '.kcccccccccdk.ck',
      '.kcccccccccdk.ck',
      '.kcccccccccdkkk.',
      '..kccccccccdk...',
      '...kccccccdk....',
      '..kkkkkkkkkkk...',
      '.kdddddddddddk..',
      '..kkkkkkkkkkk...',
    ],
  },
};

PIXEL_SPRITES.torii = PIXEL_SPRITES.otaku;

/**
 * Renders razor-sharp 8-bit pixel-art emojis:
 * - Hand-crafted 16x16 crispEdges SVGs for Horsey's logo & 5 Major Categories.
 * - Automatic 8-bit color-quantized pixelated canvas converter for any arbitrary
 *   Unicode emoji entered in the custom board icon preview modal.
 */
export function AsciiEmojiSprite({
  iconKey,
  emoji = '✨',
  size = 44,
  density = 'fine',
  className = '',
  label,
}: AsciiEmojiSpriteProps) {
  const sprite = PIXEL_SPRITES[iconKey];
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (sprite) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const grid = density === 'chunky' ? 12 : 16;
    canvas.width = grid;
    canvas.height = grid;

    ctx.clearRect(0, 0, grid, grid);
    ctx.imageSmoothingEnabled = false;
    ctx.font = `${Math.round(grid * 0.82)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji || '✨', grid * 0.5, grid * 0.54);

    // Quantize to true 8-bit retro color steps with hard 1-bit alpha cutoff
    const imgData = ctx.getImageData(0, 0, grid, grid);
    const d = imgData.data;
    const step = 51; // 6-level retro RGB quantization
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 110) {
        d[i + 3] = 0;
        continue;
      }
      d[i] = Math.round(d[i] / step) * step;
      d[i + 1] = Math.round(d[i + 1] / step) * step;
      d[i + 2] = Math.round(d[i + 2] / step) * step;
      d[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
  }, [sprite, emoji, density]);

  if (sprite) {
    const rects: { x: number; y: number; fill: string }[] = [];
    sprite.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x += 1) {
        const fill = sprite.palette[row[x]];
        if (fill) rects.push({ x, y, fill });
      }
    });

    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 16"
        shapeRendering="crispEdges"
        role={label ? 'img' : undefined}
        aria-label={label}
        aria-hidden={label ? undefined : true}
        className={`block shrink-0 select-none ${className}`}
      >
        {rects.map((r) => (
          <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={1} height={1} fill={r.fill} />
        ))}
      </svg>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ width: size, height: size, imageRendering: 'pixelated' }}
      className={`block shrink-0 select-none ${className}`}
    />
  );
}
