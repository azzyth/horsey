// Zero-LLM deterministic niche -> emoji + ASCII-art sprite recipe resolver.
// Ensures user-created niches (v2) automatically resolve an unmistakable emoji
// silhouette tinted to match the Meadow × Orbit palette.

const NICHE_EMOJI_MAP = [
  { emoji: '☕', iconKey: 'coffee', accentHex: '#EAB668', words: ['coffee', 'espresso', 'latte', 'cafe', 'barista', 'roast', 'matcha', 'tea', 'brew'] },
  { emoji: '📖', iconKey: 'manga', accentHex: '#D8CEF2', words: ['manga', 'anime', 'comics', 'webtoon', 'manhwa', 'otaku', 'light novel'] },
  { emoji: '📚', iconKey: 'books', accentHex: '#8ED1B2', words: ['book', 'books', 'reading', 'literature', 'novel', 'library', 'poetry', 'writer'] },
  { emoji: '🧠', iconKey: 'chip', accentHex: '#6AD9C5', words: ['ai', 'ml', 'science', 'research', 'machine learning', 'deep learning', 'coding', 'code', 'linux', 'robotics', 'math'] },
  { emoji: '🏋️', iconKey: 'dumbbell', accentHex: '#B6D9B2', words: ['gym', 'lifting', 'strength', 'weights', 'fitness', 'workout', 'calisthenics', 'powerlifting', 'bodybuilding'] },
  { emoji: '👟', iconKey: 'shoe', accentHex: '#7CB4E8', words: ['running', 'run', 'jogging', 'jog', 'marathon', 'trail', 'sneaker', 'sneakers', 'shoes'] },
  { emoji: '🚲', iconKey: 'bike', accentHex: '#B8A8F8', words: ['cycling', 'bike', 'bicycle', 'gravel', 'fixie', 'mtb', 'biking'] },
  { emoji: '🎮', iconKey: 'controller', accentHex: '#F2A39A', words: ['gaming', 'game', 'games', 'setup', 'pc', 'console', 'esports', 'retro', 'desk'] },
  { emoji: '📷', iconKey: 'emoji', accentHex: '#9AC7C2', words: ['camera', 'photo', 'photography', 'film', 'analog', 'leica', 'lens'] },
  { emoji: '🎹', iconKey: 'emoji', accentHex: '#B8A8F8', words: ['music', 'piano', 'synth', 'guitar', 'vinyl', 'audio', 'headphones', 'hifi'] },
  { emoji: '⌨️', iconKey: 'emoji', accentHex: '#6AD9C5', words: ['keyboard', 'keyboards', 'mechanical', 'keycaps', 'switches'] },
  { emoji: '🧗', iconKey: 'emoji', accentHex: '#EAB668', words: ['climbing', 'bouldering', 'hiking', 'camping', 'outdoor'] },
  { emoji: '🎨', iconKey: 'emoji', accentHex: '#F2A39A', words: ['art', 'drawing', 'sketch', 'painting', 'illustration', 'pottery', 'craft'] },
  { emoji: '🪴', iconKey: 'emoji', accentHex: '#8ED1B2', words: ['plant', 'plants', 'garden', 'gardening', 'bonsai', 'botany'] },
  { emoji: '♟️', iconKey: 'emoji', accentHex: '#D8CEF2', words: ['chess', 'boardgame', 'tabletop', 'go', 'poker'] },
  { emoji: '🍳', iconKey: 'emoji', accentHex: '#EAB668', words: ['cooking', 'baking', 'bread', 'ramen', 'food', 'kitchen', 'chef'] },
  { emoji: '⌚', iconKey: 'emoji', accentHex: '#7CB4E8', words: ['watch', 'watches', 'horology', 'seiko', 'mechanical watch'] },
  { emoji: '🚗', iconKey: 'emoji', accentHex: '#F28B7D', words: ['car', 'cars', 'motorsport', 'jdm', 'drift', 'motorcycle'] },
  { emoji: '🐱', iconKey: 'emoji', accentHex: '#F2A39A', words: ['cat', 'cats', 'dog', 'dogs', 'pet', 'pets'] },
  { emoji: '🌌', iconKey: 'emoji', accentHex: '#B8A8F8', words: ['astronomy', 'space', 'telescope', 'stars', 'astro'] },
];

const FALLBACK_PALETTE = ['#6AD9C5', '#B8A8F8', '#8ED1B2', '#7CB4E8', '#EAB668', '#F2A39A'];

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Resolve a niche title/tags (or explicit emoji) into an ASCII-art emoji sprite recipe.
 * Uses pure token matching with zero external API calls.
 */
export function resolveAsciiEmojiRecipe({ name = '', emoji = '', density = 'fine' } = {}) {
  const cleanName = String(name).trim().slice(0, 80);
  const lower = cleanName.toLowerCase();
  const tokens = new Set(tokenize(cleanName));
  const safeDensity = density === 'chunky' ? 'chunky' : 'fine';

  let best = null;
  let bestScore = 0;

  for (const entry of NICHE_EMOJI_MAP) {
    let score = 0;
    for (const phrase of entry.words) {
      if (phrase.includes(' ') && lower.includes(phrase)) {
        score += 3;
      } else if (tokens.has(phrase)) {
        score += 2;
      } else if (lower.includes(phrase) && phrase.length >= 4) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }

  const chosenEmoji = String(emoji || '').trim().slice(0, 8) || best?.emoji || '✨';
  const useCustomEmoji = Boolean(emoji && emoji.trim() && emoji.trim() !== best?.emoji);
  const hash = [...cleanName].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const accentHex = best?.accentHex || FALLBACK_PALETTE[hash % FALLBACK_PALETTE.length];

  return {
    name: cleanName || 'New Niche',
    emoji: chosenEmoji,
    iconKey: useCustomEmoji ? 'emoji' : best?.iconKey || 'emoji',
    accentHex,
    density: safeDensity,
    gridSize: safeDensity === 'chunky' ? 14 : 20,
    matchedScore: bestScore,
    method: useCustomEmoji
      ? 'creator_emoji_override'
      : best
        ? 'keyword_registry_match'
        : 'fallback_sparkle',
  };
}
