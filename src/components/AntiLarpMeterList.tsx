import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { MeterLevel, NicheMeter } from '../types';

const LEVEL_META: Record<
  MeterLevel,
  { label: string; barColor: string; pillClass: string }
> = {
  core: {
    label: 'Core',
    barColor: '#EAB668',
    pillClass: 'bg-[#EAB668]/18 text-[#EAB668] ring-1 ring-[#EAB668]/35',
  },
  high: {
    label: 'High',
    barColor: '#6AD9C5',
    pillClass: 'bg-[#6AD9C5]/18 text-[#6AD9C5] ring-1 ring-[#6AD9C5]/35',
  },
  mid: {
    label: 'Mid',
    barColor: '#B8A8F8',
    pillClass: 'bg-[#B8A8F8]/18 text-[#B8A8F8] ring-1 ring-[#B8A8F8]/35',
  },
  low: {
    label: 'Low',
    barColor: '#7CB4E8',
    pillClass: 'bg-[#7CB4E8]/18 text-[#7CB4E8] ring-1 ring-[#7CB4E8]/35',
  },
};

interface AntiLarpMeterListProps {
  meters?: Record<string, NicheMeter>;
  pinnedNiches?: string[];
  maxVisible?: number;
  compact?: boolean;
  emptyText?: string;
}

export function AntiLarpMeterList({
  meters,
  pinnedNiches = [],
  maxVisible = 4,
  compact = false,
  emptyText = 'No niche checks yet — run one live check to start building your Anti-LARP Meter.',
}: AntiLarpMeterListProps) {
  const [expanded, setExpanded] = useState(false);

  const entries = Object.entries(meters || {}).filter(
    ([, m]) => m && typeof m.score === 'number' && m.score > 0
  );

  const pinRank = new Map(pinnedNiches.map((n, i) => [n, i]));
  entries.sort(([aKey, aVal], [bKey, bVal]) => {
    const pa = pinRank.has(aKey) ? pinRank.get(aKey)! : 99;
    const pb = pinRank.has(bKey) ? pinRank.get(bKey)! : 99;
    if (pa !== pb) return pa - pb;
    return bVal.score - aVal.score;
  });

  if (entries.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-white/10 bg-black/20 px-3 py-2.5 text-[11px] leading-relaxed text-[var(--color-sage-dim)]">
        {emptyText}
      </p>
    );
  }

  const shown = expanded ? entries : entries.slice(0, maxVisible);
  const hiddenCount = entries.length - shown.length;

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      <div className="flex items-center justify-between text-[11px]">
        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--color-cream)]">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--color-verified)]" />
          Anti-LARP Meter
        </span>
        <span className="font-pixel text-[10px] text-[var(--color-sage-dim)]">
          higher = more verified
        </span>
      </div>

      <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
        {shown.map(([niche, m]) => {
          const meta = LEVEL_META[m.level] || LEVEL_META.low;
          const isPinned = pinRank.has(niche);
          const signalTag =
            m.physical && m.digital
              ? 'live+api'
              : m.physical
                ? 'live'
                : m.digital
                  ? 'api'
                  : 'photo';

          return (
            <div key={niche} className="horsey-inset px-2.5 py-2">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate font-pixel text-[11px] text-[var(--color-cream)]">
                    #{niche}
                  </span>
                  {isPinned && (
                    <span className="rounded bg-white/[0.08] px-1 py-0.2 font-pixel text-[9px] text-[var(--color-sage-muted)]">
                      pin
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  <span className="font-pixel text-[10px] text-[var(--color-sage-dim)]">
                    {signalTag}
                  </span>
                  <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${meta.pillClass}`}>
                    {meta.label} · {m.score}%
                  </span>
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className="horsey-ease h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.max(6, Math.min(100, m.score))}%`,
                    backgroundColor: meta.barColor,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="font-pixel text-[10px] text-[var(--color-sage-muted)] transition hover:text-[var(--color-verified)]"
        >
          + show {hiddenCount} more {hiddenCount === 1 ? 'niche' : 'niches'}
        </button>
      )}
      {expanded && entries.length > maxVisible && (
        <button
          type="button"
          onClick={() => setExpanded(false)}
          className="font-pixel text-[10px] text-[var(--color-sage-muted)] transition hover:text-[var(--color-cream)]"
        >
          show less
        </button>
      )}
    </div>
  );
}
