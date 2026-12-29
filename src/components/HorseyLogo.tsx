import { AsciiEmojiSprite } from './AsciiEmojiSprite';

interface HorseyLogoProps {
  compact?: boolean;
  showVersion?: boolean;
}

/**
 * Top-left Horsey mark: crisp grid-aligned horse head ASCII outline
 * with subtle cyan status dot and lowercase "horsey 0.31v".
 */
export function HorseyLogo({ compact = false, showVersion = true }: HorseyLogoProps) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="relative flex items-center justify-center rounded-xl border border-white/12 bg-[#131a17]/90 px-1.5 py-1">
        <AsciiEmojiSprite
          iconKey="horse"
          accentHex="#6AD9C5"
          size={compact ? 36 : 44}
          label="Horsey ASCII mascot"
        />
        <span
          className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#131a17] bg-[#6AD9C5]"
          aria-hidden="true"
        />
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="text-[19px] font-semibold tracking-tight text-[var(--color-cream)]">
            horsey
          </span>
          {showVersion && (
            <span className="mt-1 font-pixel text-[11px] text-[var(--color-sage-muted)]">
              0.31v
            </span>
          )}
        </div>
      )}
    </div>
  );
}
