// ORNAMENTS — original line-art emblems for the story UI (omen medallions, banners, ending screens, people cards).
// Every drawing here was made for this game: simple strokes on a 48×48 field, coloured by `currentColor`.
// emblem(name, size?) → SVG markup · medallion(name, size?) → the emblem inside a double ring with four studs.

const P = {
  // a hearth flame over two crossed logs
  fire: '<path d="M24 6c2 6 9 9 9 18a9 9 0 0 1-18 0c0-4 2-6 4-8 0 3 1 5 3 5 0-6 0-10 2-15Z"/><path d="M24 22c1 3 4 4 4 7a4 4 0 0 1-8 0c0-2 1-3 2-4"/><path d="M9 38l30 5M39 38L9 43"/>',
  // the watching eye
  eye: '<path d="M4 24c5-9 12-13 20-13s15 4 20 13c-5 9-12 13-20 13S9 33 4 24Z"/><circle cx="24" cy="24" r="6.5"/><circle cx="24" cy="24" r="2" fill="currentColor"/><path d="M24 4v4M10 9l2.5 3.5M38 9l-2.5 3.5"/>',
  // two raised hands
  hands: '<path d="M14 42V26l-4-9c-1-2 2-3 3-1l3 6V11c0-2 3-2 3 0v10M19 21V9c0-2 3-2 3 0v13"/><path d="M34 42V26l4-9c1-2-2-3-3-1l-3 6V11c0-2-3-2-3 0v10M29 21V9c0-2-3-2-3 0v13"/><path d="M14 42h20"/>',
  // a six-armed snow crystal
  snow: '<path d="M24 5v38M7.5 14.5l33 19M40.5 14.5l-33 19"/><path d="M20 9l4 4 4-4M20 39l4-4 4 4M9.5 20.5l5.5-1.5-1.5-5.5M38.5 27.5L33 29l1.5 5.5M38.5 20.5L33 19l1.5-5.5M9.5 27.5L15 29l-1.5 5.5"/>',
  // an eight-pointed star
  star: '<path d="M24 4l3.5 13.5L41 14l-9 10 9 10-13.5-3.5L24 44l-3.500-13.500L7 34l9-10-9-10 13.500 3.500Z"/><circle cx="24" cy="24" r="3"/>',
  // sighting stones on a rise, the sun between them
  stones: '<path d="M4 40h40"/><path d="M9 40V20l5-2v22M21 40V14l6-2v28M34 40V22l5-2v20"/><circle cx="30.500" cy="9" r="3.500"/><path d="M30.500 2v2M37 9h-2M24 9h2"/>',
  // a laurel wreath
  laurel: '<path d="M24 42C12 40 6 31 8 18"/><path d="M24 42c12-2 18-11 16-24"/><path d="M8 18c4 0 6 2 6 5-4 0-6-2-6-5ZM9 27c4-1 7 1 8 4-4 1-7-1-8-4ZM14 35c3-2 7-1 9 2-3 2-7 1-9-2ZM40 18c-4 0-6 2-6 5 4 0 6-2 6-5ZM39 27c-4-1-7 1-8 4 4 1 7-1 8-4ZM34 35c-3-2-7-1-9 2 3 2 7 1 9-2Z"/><path d="M12 10c3 1 4 3 4 6M36 10c-3 1-4 3-4 6"/>',
  // an ear of wheat
  wheat: '<path d="M24 44V14"/><path d="M24 14c-3-2-3-6 0-9 3 3 3 7 0 9ZM24 22c-5 0-8-3-8-7 5 0 8 3 8 7ZM24 22c5 0 8-3 8-7-5 0-8 3-8 7ZM24 30c-5 0-8-3-8-7 5 0 8 3 8 7ZM24 30c5 0 8-3 8-7-5 0-8 3-8 7ZM24 38c-5 0-8-3-8-7 5 0 8 3 8 7ZM24 38c5 0 8-3 8-7-5 0-8 3-8 7Z"/>',
  // a temple front
  temple: '<path d="M5 17L24 5l19 12Z"/><path d="M8 17v3h32v-3M10 20v17M17 20v17M24 20v17M31 20v17M38 20v17"/><path d="M6 37h36M4 42h40"/>',
  // a balance
  scales: '<path d="M24 6v34M14 42h20M8 12h32"/><path d="M8 12L3 27h10ZM40 12l-5 15h10Z"/><path d="M3 27a5 5 0 0 0 10 0M35 27a5 5 0 0 0 10 0"/><circle cx="24" cy="6" r="2"/>',
  // a rayed diadem
  crown: '<path d="M7 36l-3-20 10 9 10-17 10 17 10-9-3 20Z"/><path d="M7 41h34"/><circle cx="24" cy="29" r="2.500"/><circle cx="4" cy="15" r="1.500"/><circle cx="44" cy="15" r="1.500"/><circle cx="24" cy="6" r="1.500"/>',
  // a tower with a gnomon shadow
  tower: '<path d="M16 42V14l8-8 8 8v28"/><path d="M12 42h30M16 22h16M16 31h16"/><path d="M22 42v-6a2 2 0 0 1 4 0v6"/><path d="M32 42l11-5" stroke-dasharray="2 2.500"/>',
  // a coiled serpent
  serpent: '<path d="M10 40c12 4 28 2 28-6 0-6-9-6-14-6s-12 0-12-7c0-6 8-7 13-7 6 0 9-3 9-6"/><path d="M34 8c2-3 6-3 8 0-1 3-5 4-8 0Z"/><path d="M42 8l3-1M42 8l3 1.500"/>',
  // waves under a low sun
  wave: '<path d="M3 30c4-6 8-6 12 0s8 6 12 0 8-6 12 0c2 3 4 4 6 4"/><path d="M3 39c4-6 8-6 12 0s8 6 12 0 8-6 12 0c2 3 4 4 6 4"/><path d="M14 18a10 10 0 0 1 20 0"/><path d="M24 3v3M11 8l2 2.500M37 8l-2 2.500"/>',
  // a leaf-bladed sword
  sword: '<path d="M24 4c4 6 5 14 3 26h-6c-2-12-1-20 3-26Z"/><path d="M14 30h20M24 30v10"/><circle cx="24" cy="42.500" r="2.500"/><path d="M24 9v16"/>',
  // a skull
  skull: '<path d="M10 22a14 14 0 0 1 28 0c0 5-2 8-5 10v6H15v-6c-3-2-5-5-5-10Z"/><circle cx="18.500" cy="22" r="3.500"/><circle cx="29.500" cy="22" r="3.500"/><path d="M24 27l-2 4h4ZM20 38v-4M24 38v-4M28 38v-4"/>',
  // a theatre mask
  mask: '<path d="M9 9c10 3 20 3 30 0 1 12-1 21-6 27-3 4-6 6-9 6s-6-2-9-6C10 30 8 21 9 9Z"/><path d="M14 19c3-2 6-2 8 0M26 19c2-2 5-2 8 0"/><path d="M17 31c4 4 10 4 14 0-4-2-10-2-14 0Z"/>',
  // a scroll
  scroll: '<path d="M12 8h26v28a5 5 0 0 1-5 5H9"/><path d="M12 8a4 4 0 0 0-8 0v5h8ZM9 41a4 4 0 0 1-4-4v-2h23v2a4 4 0 0 0 5 4"/><path d="M18 16h14M18 22h14M18 28h9"/>',
  // the sacred mountain, cracked
  mountain: '<path d="M3 41L19 12l6 9 5-7 15 27Z"/><path d="M19 12l-2 9 4 3-3 6 3 4"/><path d="M30 14l1 6-3 3"/><path d="M9 5c2 0 3 1 3 3M36 4c2 0 3 1 3 3"/>',
  // a rayed sun
  sun: '<circle cx="24" cy="24" r="8.500"/><path d="M24 3v8M24 37v8M3 24h8M37 24h8M9 9l5.500 5.500M33.500 33.500L39 39M39 9l-5.500 5.500M14.500 33.500L9 39"/><circle cx="24" cy="24" r="3.500"/>',
  // a cluster of crystal spires
  crystal: '<path d="M24 3l6 10-3 29h-6l-3-29Z"/><path d="M24 3v39M18 13h12"/><path d="M11 20l4 6-1 16H9l-2-16ZM37 18l4 7-2 17h-5l-1-17Z"/><path d="M4 42h40"/>',
  // a forked thunderbolt
  bolt: '<path d="M28 3L10 26h11l-5 19 22-26H26Z"/><path d="M21 26l-9 6M26 19l10-3"/>',
  // the Titan: a horned brow and a burning eye rising behind the mountain line
  titan: '<path d="M3 42l10-12 6 5 5-9 5 9 6-5 10 12Z"/><path d="M12 24c0-9 5-15 12-15s12 6 12 15"/><path d="M12 15C8 13 6 9 7 4c4 2 7 5 8 8M36 15c4-2 6-6 5-11-4 2-7 5-8 8"/><path d="M18 21c4-3 8-3 12 0-4 3-8 3-12 0Z"/><circle cx="24" cy="21" r="1.500" fill="currentColor"/>',
  // a lone tree
  tree: '<path d="M24 44V26"/><path d="M24 26c-9 2-15-3-14-11 1-7 8-11 14-9 6-2 13 2 14 9 1 8-5 13-14 11Z"/><path d="M24 34l-5-4M24 30l5-4M14 44h20"/>',
};

const ALIAS = { omen: 'eye', beat: 'eye', deed: 'bolt', finale: 'titan', title: 'laurel', highland: 'stones', coast: 'wave', forest: 'tree', plain: 'wheat' };

/** SVG markup for one emblem (unknown names fall back to the watching eye). */
export function emblem(name, size = 48) {
  const d = P[name] || P[ALIAS[name]] || P.eye;
  return `<svg class="eos-emblem" width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
}

/** The emblem set in a double ring with four cardinal studs: the seal at the head of omens, title cards and endings. */
export function medallion(name, size = 96) {
  const d = P[name] || P[ALIAS[name]] || P.eye;
  return `<svg class="eos-medallion-svg" width="${size}" height="${size}" viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">`
    + '<circle cx="48" cy="48" r="45" stroke-width="1" opacity="0.55"/><circle cx="48" cy="48" r="40" stroke-width="1.6"/>'
    + '<circle cx="48" cy="48" r="36.500" stroke-width="0.8" stroke-dasharray="1.500 4.200" opacity="0.7"/>'
    + '<path d="M48 0.500l2.500 4-2.500 4-2.500-4ZM48 87.500l2.500 4-2.500 4-2.500-4ZM0.500 48l4-2.500 4 2.500-4 2.500ZM87.500 48l4-2.500 4 2.500-4 2.500Z" fill="currentColor" stroke="none"/>'
    + `<g transform="translate(24 24)" stroke-width="1.7">${d}</g></svg>`;
}

/** A wide divider: a meander key between two fading rules, with a central lozenge. */
export function divider(width = 280) {
  return `<svg class="eos-divider" width="${width}" height="14" viewBox="0 0 280 14" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true" preserveAspectRatio="xMidYMid meet">`
    + '<path d="M0 7h96M184 7h96" opacity="0.6"/><path d="M100 11V3h14v5h-8M180 11V3h-14v5h8" /><path d="M140 1.500l5.500 5.500-5.500 5.500-5.500-5.500Z"/><path d="M122 7h8M150 7h8"/></svg>';
}

export const EMBLEM_NAMES = Object.keys(P);
