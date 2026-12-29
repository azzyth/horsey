import { AsciiEmojiSprite } from './AsciiEmojiSprite';

interface HorseyLogoProps {
  compact?: boolean;
  showVersion?: boolean;
}

/**
 * Top-left Horsey mark: airy hatched smiling horse head paired with lowercase "horsey" and 0.30v.
 */
export function HorseyLogo({ compact = false, showVersion = true }: HorseyLogoProps) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="animate-horsey-glow relative flex items-center justify-center rounded-xl border border-white/10 bg-[#141b18]/75 p-1">
        <AsciiEmojiSprite
          iconKey="horse"
          accentHex="#6AD9C5"
          size={compact ? 34 : 44}
          density="fine"
          label="Smiling horsey ASCII mascot"
        />
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <div className="flex items-center gap-1.5">
            <span className="text-[19px] font-semibold tracking-tight text-[var(--color-cream)]">
              horsey
            </span>
            <span
              className="h-2 w-2 rounded-full bg-[var(--color-verified)] shadow-[0_0_8px_#6AD9C5]"
              aria-hidden="true"
            />
          </div>
          {showVersion && (
            <span className="mt-1 font-pixel text-[11px] text-[var(--color-sage-muted)]">
              0.30v
            </span>
          )}
        </div>
      )}
    </div>
  );
}
