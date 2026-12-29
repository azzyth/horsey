import { AsciiEmojiSprite } from './AsciiEmojiSprite';

interface HorseyLogoProps {
  compact?: boolean;
  showVersion?: boolean;
  active?: boolean;
  onClick?: () => void;
}

/**
 * Top-left Horsey mark: crisp 16x16 8-bit horse head with cyan status dot
 * and lowercase "horsey 0.40v". Clicking jumps straight to the private Home Dashboard.
 */
export function HorseyLogo({
  compact = false,
  showVersion = true,
  active = false,
  onClick,
}: HorseyLogoProps) {
  const inner = (
    <>
      <div
        className={`relative flex items-center justify-center rounded-xl border p-1 transition ${
          active
            ? 'border-[var(--color-verified)]/60 bg-[var(--color-verified)]/12 shadow-[0_0_14px_rgba(106,217,197,0.18)]'
            : 'border-white/12 bg-[#131a17]/90 hover:border-[var(--color-verified)]/40'
        }`}
      >
        <AsciiEmojiSprite
          iconKey="horse"
          size={compact ? 32 : 40}
          label="Horsey 8-bit mascot"
        />
        <span
          className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#131a17] bg-[var(--color-verified)]"
          aria-hidden="true"
        />
      </div>
      {!compact && (
        <div className="flex flex-col text-left leading-none">
          <span className="text-[19px] font-semibold tracking-tight text-[var(--color-cream)]">
            horsey
          </span>
          {showVersion && (
            <span className="mt-1 font-pixel text-[11px] text-[var(--color-sage-muted)]">
              0.40v
            </span>
          )}
        </div>
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title="Home Dashboard & Direct Messages"
        className="inline-flex items-center gap-2.5 rounded-xl select-none transition active:scale-[0.98]"
      >
        {inner}
      </button>
    );
  }

  return <div className="inline-flex items-center gap-2.5 select-none">{inner}</div>;
}
