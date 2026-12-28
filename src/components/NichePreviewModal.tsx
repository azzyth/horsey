import { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import type { AsciiEmojiRecipe } from '../types';
import { AsciiEmojiSprite } from './AsciiEmojiSprite';

interface NichePreviewModalProps {
  onClose: () => void;
}

const SAMPLE_NICHES = ['Coffee & Espresso', 'Analog Camera', 'Bouldering', 'Chess', 'Vinyl & Audio'];

export function NichePreviewModal({ onClose }: NichePreviewModalProps) {
  const [name, setName] = useState('Coffee & Espresso');
  const [emoji, setEmoji] = useState('');
  const [density, setDensity] = useState<'fine' | 'chunky'>('fine');
  const [recipe, setRecipe] = useState<AsciiEmojiRecipe>({
    name: 'Coffee & Espresso',
    emoji: '☕',
    iconKey: 'coffee',
    accentHex: '#EAB668',
    density: 'fine',
    gridSize: 20,
    matchedScore: 4,
    method: 'keyword_registry_match',
  });

  useEffect(() => {
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/ascii-icon', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, emoji, density }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.recipe) setRecipe(data.recipe);
      } catch {
        // Keep previous preview quietly if offline
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [name, emoji, density]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Preview custom niche ASCII emoji"
        onClick={(e) => e.stopPropagation()}
        className="horsey-glass animate-modal-in w-full max-w-md p-5 sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-cream)]">
              <Sparkles className="h-4 w-4 text-[var(--color-core)]" />
              <span>Auto ASCII-Art Emoji Preview</span>
            </div>
            <p className="mt-1 text-xs text-[var(--color-sage-muted)]">
              Custom servers unlock in <span className="font-pixel">0.20v</span> — preview how Horsey auto-converts any niche into a rail sprite.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="rounded-xl border border-white/10 p-1.5 text-[var(--color-sage-muted)] hover:text-[var(--color-cream)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Live Conversion Showcase */}
        <div className="horsey-inset mt-4 flex items-center justify-center gap-4 p-5">
          <div className="text-center">
            <div className="text-3xl" aria-label="Source emoji">{recipe.emoji}</div>
            <div className="mt-1 font-pixel text-[11px] text-[var(--color-sage-dim)]">EMOJI</div>
          </div>
          <span className="font-pixel text-sm text-[var(--color-sage-muted)]">──►</span>
          <div className="text-center">
            <div className="rounded-2xl border border-white/10 bg-[#18211d]/90 p-2 shadow-[0_0_24px_rgba(234,182,104,0.1)]">
              <AsciiEmojiSprite
                iconKey={recipe.iconKey}
                emoji={recipe.emoji}
                accentHex={recipe.accentHex}
                size={56}
                density={density}
                label={`ASCII-art sprite for ${recipe.name}`}
              />
            </div>
            <div className="mt-1 font-pixel text-[11px] text-[var(--color-verified)]">ASCII ART</div>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs text-[var(--color-sage-muted)]">Niche name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setEmoji('');
              }}
              placeholder="e.g. Espresso Brewing, Chess, Keyboards…"
              className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-[var(--color-cream)] placeholder:text-[var(--color-sage-dim)]"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_NICHES.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setName(sample);
                  setEmoji('');
                }}
                className="rounded-full border border-white/10 px-2.5 py-1 text-[11px] text-[var(--color-sage-muted)] transition hover:border-[var(--color-verified)]/40 hover:text-[var(--color-cream)]"
              >
                {sample}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-xs text-[var(--color-sage-muted)]">
                Override emoji (optional)
              </label>
              <input
                type="text"
                value={emoji}
                maxLength={4}
                onChange={(e) => setEmoji(e.target.value)}
                placeholder={recipe.emoji}
                className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-1.5 text-sm text-[var(--color-cream)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--color-sage-muted)]">Sprite density</label>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/30 p-0.5">
                {(['fine', 'chunky'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDensity(d)}
                    className={`rounded-lg py-1 text-xs capitalize transition ${
                      density === d
                        ? 'bg-[var(--color-verified)]/20 text-[var(--color-verified)]'
                        : 'text-[var(--color-sage-muted)]'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
