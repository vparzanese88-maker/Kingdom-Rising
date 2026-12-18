// World-seed parsing for the New God screen (pure; unit-tested). Owner: ui-core.

/**
 * Turn what the player typed into a world seed.
 * '' → 0 (no seed: let the Fates choose) · up to ten digits → that number (as uint32, never 0) ·
 * anything else → a stable 32-bit FNV-1a hash of the text (never 0). Case and surrounding spaces are ignored.
 */
export function parseSeed(text) {
  const s = String(text ?? '').trim().toLowerCase();
  if (!s) return 0;
  if (/^\d{1,10}$/.test(s)) { const n = Number(s) >>> 0; return n || 1; }
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); }
  return (x >>> 0) || 1;
}
