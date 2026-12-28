import { AsciiEmojiSprite } from './AsciiEmojiSprite';

interface HorseyLogoProps {
  compact?: boolean;
  showVersion?: boolean;
}

/**
 * Top-left Horsey brand mark:
 * Option 3 smiling pixel/ASCII horse profile (mint -> lavender tint)
 * paired with crisp lowercase "horsey" wordmark and 0.10v badge.
 */
export function HorseyLogo({ compact = false, showVersion = true }: HorseyLogoProps) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="animate-horsey-glow relative flex items-center justify-center rounded-xl border border-white/10 bg-[#18211d]/80 p-1 shadow-[0_0_20px_rgba(106,217,197,0.12)]">
        <AsciiEmojiSprite
          iconKey="horse"
          accentHex="#6AD9C5"
          size={compact ? 28 : 34}
          density="fine"
          label="Smiling Horsey ASCII mascot"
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
              0.20v · live
            </span>
          )}
        </div>
      )}
    </div>
  );
}
