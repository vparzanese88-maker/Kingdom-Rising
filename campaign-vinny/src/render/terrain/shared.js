// A tiny registry so the sea (and anything else in this module family) can find the terrain renderer that belongs
// to an engine without depending on how engine.js stores its modules or on the order they are created in.
const registry = new WeakMap();

/** Called by createTerrain. */
export function registerTerrain(engine, terrain) { if (engine) registry.set(engine, terrain); }
/** → the object returned by createTerrain(game, engine) for this engine, or null if it does not exist (yet). */
export function terrainOf(engine) { return (engine && registry.get(engine)) || null; }

/** Map engine.quality to this module's three shader tiers: 0 low · 1 medium · 2 high and ultra. */
export function qualityTier(engine) {
  const q = engine && engine.quality;
  const name = q && typeof q === 'object' ? q.name : q;
  return name === 'low' ? 0 : name === 'medium' ? 1 : 2;
}
/** The sea's tier follows engine.quality.waterQuality (0 flat · 1 waves · 2 full detail) when the preset has one. */
export function waterTier(engine) {
  const q = engine && engine.quality;
  const w = q && typeof q === 'object' ? q.waterQuality : undefined;
  if (typeof w === 'number' && w === w) return w < 0.5 ? 0 : w < 1.5 ? 1 : 2;
  return qualityTier(engine);
}
