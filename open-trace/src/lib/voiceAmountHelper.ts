const WORD_NUMBERS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
  half: 0.5,
  quarter: 0.25,
};

function parseSpokenNumberPrefix(raw: string): number | null {
  const cleaned = raw
    .toLowerCase()
    .replace(/,/g, '')
    .replace(/\b(rupees|inr|rs\.?|only)\b/g, ' ')
    .trim();

  const directMatch = cleaned.match(/([0-9]+(?:\.[0-9]+)?)/);
  if (directMatch) {
    const val = Number(directMatch[1]);
    return Number.isFinite(val) ? val : null;
  }

  const tokens = cleaned.split(/\s+/).filter(Boolean);
  let total = 0;
  let current = 0;
  let matched = false;

  for (const token of tokens) {
    if (token === 'and' || token === 'a' || token === 'an') continue;
    const n = WORD_NUMBERS[token];
    if (n !== undefined) {
      matched = true;
      if (n === 100) {
        current = (current || 1) * 100;
      } else {
        current += n;
      }
    } else if (token === 'thousand') {
      matched = true;
      total += (current || 1) * 1000;
      current = 0;
    }
  }
  total += current;
  return matched && total > 0 ? total : null;
}

/**
 * Deterministically converts spoken Indian Rupees (including lakhs and crores)
 * into a clean decimal major string suitable for OPEN TRACE INR inputs.
 */
export function parseSpokenInrAmount(transcript: string): string | null {
  const lower = transcript.toLowerCase().replace(/,/g, '').trim();
  if (!lower) return null;

  const croreMatch = lower.match(/([a-z0-9.\s-]+?)\s*(?:crores?|cr)\b/);
  if (croreMatch) {
    const base = parseSpokenNumberPrefix(croreMatch[1]);
    if (base !== null && base > 0) {
      return String(Math.round(base * 10000000));
    }
  }

  const lakhMatch = lower.match(/([a-z0-9.\s-]+?)\s*(?:lakhs?|lacs?)\b/);
  if (lakhMatch) {
    const base = parseSpokenNumberPrefix(lakhMatch[1]);
    if (base !== null && base > 0) {
      return String(Math.round(base * 100000));
    }
  }

  const thousandMatch = lower.match(/([a-z0-9.\s-]+?)\s*thousands?\b/);
  if (thousandMatch) {
    const base = parseSpokenNumberPrefix(thousandMatch[1]);
    if (base !== null && base > 0) {
      return String(Math.round(base * 1000));
    }
  }

  const plainNum = parseSpokenNumberPrefix(lower);
  if (plainNum !== null && plainNum > 0) {
    return Number.isInteger(plainNum) ? String(plainNum) : plainNum.toFixed(2).replace(/\.00$/, '');
  }

  return null;
}

/**
 * Extracts a spoken integer (e.g. "five developers", "40 hours", "90") without guessing.
 */
export function parseSpokenNumericValue(transcript: string): number | null {
  const val = parseSpokenNumberPrefix(transcript);
  return val !== null && Number.isFinite(val) ? val : null;
}

/**
 * Normalizes spacing in spoken 0x wallet input without altering hex characters.
 * Returns null if the resulting text is not a valid 42-char 0x Ethereum address.
 */
export function normalizeSpokenWalletCandidate(transcript: string): {
  cleaned: string;
  isValidAddress: boolean;
} {
  const collapsed = transcript.replace(/\s+/g, '').trim();
  const isValidAddress = /^0x[a-fA-F0-9]{40}$/.test(collapsed);
  return { cleaned: collapsed, isValidAddress };
}
