// SFL Program: game data. Numbers follow real spaceflight as closely as a game allows.
// Units: mass in tonnes (t), thrust in kN, Isp in seconds, money in millions of US dollars ($M), delta-v in m/s.
export const G0 = 9.80665;
export const MOON_G = 1.62;

// Delta-v budget from the launch pad (includes gravity and drag losses on the way up).
export const DV = { leo: 9300, tli: 3150, loi: 850, land: 1900 };
export const DEST = {
  leo:  { name: 'Low Earth orbit (test flight)', short: 'LEO', need: DV.leo, days: 0 },
  llo:  { name: 'Lunar orbit', short: 'Lunar orbit', need: DV.leo + DV.tli + DV.loi, days: 4 },
  surf: { name: 'Lunar surface (cargo landing)', short: 'Moon surface', need: DV.leo + DV.tli + DV.loi + DV.land, days: 5 },
};
export const DV_MARKS = [
  { at: DV.leo, label: 'Orbit' },
  { at: DV.leo + DV.tli, label: 'TLI' },
  { at: DV.leo + DV.tli + DV.loi, label: 'Lunar orbit' },
  { at: DV.leo + DV.tli + DV.loi + DV.land, label: 'Surface' },
];

// Propellants: bulk density (t/m^3), tank dry mass as a share of propellant, propellant price ($M per tonne)
export const FUELS = {
  kerolox:    { name: 'Kerosene / LOX', density: 1.03, tank: 0.045, price: 0.0006 },
  methalox:   { name: 'Methane / LOX', density: 0.83, tank: 0.05, price: 0.0004 },
  hydrolox:   { name: 'Hydrogen / LOX', density: 0.32, tank: 0.11, price: 0.004 },
  hypergolic: { name: 'Hydrazine / NTO', density: 1.2, tank: 0.09, price: 0.06 },
};

// Engines. stage: which stages may use it. unlock: needs that tech first.
export const ENGINES = {
  kestrel:  { name: 'Kestrel-1', fuel: 'kerolox', thrustSL: 845, thrustVac: 981, ispSL: 282, ispVac: 311, mass: 0.47, cost: 1.2, stages: [1], max: 27,
              note: 'Gas-generator kerosene engine. Cheap and proven, built in volume.' },
  kestrelV: { name: 'Kestrel-1 Vac', fuel: 'kerolox', thrustVac: 981, ispVac: 348, mass: 0.49, cost: 1.8, stages: [2], max: 2,
              note: 'Same engine with a big vacuum nozzle. Only works in space.' },
  condor:   { name: 'Condor', fuel: 'methalox', thrustSL: 2300, thrustVac: 2450, ispSL: 327, ispVac: 350, mass: 1.6, cost: 2.4, stages: [1], max: 33, unlock: 'condor',
              note: 'Full-flow staged-combustion methane engine. Powerful and reusable.' },
  condorV:  { name: 'Condor Vac', fuel: 'methalox', thrustVac: 2530, ispVac: 378, mass: 1.8, cost: 3.0, stages: [2], max: 6, unlock: 'condor',
              note: 'Vacuum Condor. Methane is easier to store than hydrogen on long trips.' },
  hydra:    { name: 'Hydra-10', fuel: 'hydrolox', thrustVac: 110, ispVac: 465, mass: 0.3, cost: 10, stages: [2, 3], max: 6,
              note: 'Hydrogen expander-cycle engine. Weak thrust, superb efficiency.' },
  aegis:    { name: 'Aegis-45', fuel: 'hypergolic', thrustVac: 45, ispVac: 320, mass: 0.11, cost: 3, stages: [3], max: 8,
              note: 'Throttleable lander engine. Fuels ignite on contact, so it always lights.' },
};

// Cargo. dest: lowest destination that makes sense. kw: power made (+) or used (-).
export const CARGO = {
  mapper:  { name: 'Lunar Mapper satellite', mass: 1.9, cost: 60, dest: 'llo', icon: '🛰️',
             desc: 'Laser altimeter, cameras and a neutron spectrometer. Maps terrain, sunlight and buried water ice, like NASA\'s LRO.' },
  relay:   { name: 'Lunar Relay satellite', mass: 0.9, cost: 35, dest: 'llo', icon: '📡',
             desc: 'Relays commands to robots where Earth sits below the horizon. Needed to drive rovers at the south pole.' },
  rover:   { name: 'Builder robot', mass: 1.4, cost: 30, dest: 'surf', icon: '🤖', build: true,
             desc: 'Autonomous rover with a scoop, robot arm and regolith printer. Builds and maintains everything.' },
  solar:   { name: 'Vertical solar array', mass: 1.2, cost: 18, dest: 'surf', icon: '☀️', kw: 30, hours: 10,
             desc: '30 kW. A tall mast that turns to follow the Sun as it circles low around the pole.' },
  battery: { name: 'Battery bank', mass: 2.5, cost: 14, dest: 'surf', icon: '🔋', kwh: 600, hours: 8,
             desc: 'Stores 600 kWh for when terrain shadows the arrays (or the long lunar night).' },
  sinter:  { name: 'Regolith sintering kit', mass: 2.0, cost: 25, dest: 'surf', icon: '🧱', hours: 60,
             desc: 'Robots bake lunar soil into a hard landing pad, so rocket blast stops sand-blasting the base.' },
  hab:     { name: 'Surface habitat', mass: 11, cost: 180, dest: 'surf', icon: '🏠', kw: -12, hours: 40,
             desc: 'Rigid core with an inflatable shell for 4 crew. Robots cover it with regolith against radiation.' },
  ecls:    { name: 'Life support unit', mass: 3.5, cost: 90, dest: 'surf', icon: '🫁', kw: -6, hours: 20,
             desc: 'Scrubs CO2, recycles water and makes breathable air. Needs oxygen and water supply.' },
  drill:   { name: 'Ice extractor', mass: 2.8, cost: 70, dest: 'surf', icon: '⛏️', kw: -10, hours: 30, ice: true,
             desc: 'Heats icy regolith in a permanently shadowed crater and traps the water vapour. Must sit on mapped ice.' },
  isru:    { name: 'Electrolysis plant', mass: 4, cost: 85, dest: 'surf', icon: '⚗️', kw: -20, hours: 30,
             desc: 'Splits water into oxygen and hydrogen: air for the crew and propellant for rockets.' },
  depot:   { name: 'Cryogenic propellant depot', mass: 3.2, cost: 55, dest: 'surf', icon: '🛢️', kw: -4, hours: 20,
             desc: 'Keeps liquid oxygen and hydrogen cold, ready to refuel landers for the trip home.' },
};
export const CARGO_ORDER = ['mapper', 'relay', 'rover', 'solar', 'battery', 'sinter', 'hab', 'ecls', 'drill', 'isru', 'depot'];

// Landing sites (real candidate regions).
export const SITES = {
  ridge: { name: 'Connecting Ridge', lat: '-89.4°', sun: 0.88, ice: true, relay: true, rough: 1.0,
           desc: 'Ridge between Shackleton and de Gerlache craters. Sunlit about 88% of the time, next to ice in Shackleton\'s shadow. Earth often below the horizon: needs the relay.' },
  malapert: { name: 'Malapert Massif', lat: '-85.9°', sun: 0.72, ice: true, relay: false, rough: 1.3,
           desc: 'A 5 km high mountain that can always see Earth, so robots work without the relay. Sunlit about 72%. Ice in nearby craters.' },
  mare: { name: 'Mare Tranquillitatis', lat: '+0.7°', sun: 0.5, ice: false, relay: false, rough: 0.35, night: true,
           desc: 'Flat lava plain near the Apollo 11 site. Easy landings, but 14-day nights and no ice: water must be shipped from Earth.' },
};

// Sponsors sign up when you hit milestones (fictional companies).
export const MILESTONES = {
  orbit:   { name: 'First rocket in orbit', sponsor: 'Aurora Aerospace', bonus: 150, monthly: 8, rep: 10 },
  landing: { name: 'First booster landing', sponsor: 'Vector Reusables', bonus: 80, monthly: 4, rep: 6 },
  mapper:  { name: 'Moon mapped from orbit', sponsor: 'Atlas Geospatial', bonus: 200, monthly: 10, rep: 12 },
  touchdown: { name: 'First cargo on the Moon', sponsor: 'Helix Robotics', bonus: 250, monthly: 15, rep: 15 },
  power:   { name: '60 kW power grid online', sponsor: 'Solaris Energy', bonus: 180, monthly: 10, rep: 10 },
  habitat: { name: 'Habitat standing', sponsor: 'Meridian Biotech', bonus: 220, monthly: 12, rep: 12 },
  water:   { name: 'First lunar water', sponsor: 'Terranova Resources', bonus: 400, monthly: 25, rep: 18 },
  crew:    { name: 'Base ready for crew', sponsor: 'Global Media Alliance', bonus: 600, monthly: 30, rep: 25 },
};

export const START = { money: 1400, monthly: 90, year: 2027, month: 2, day: 1 };
export const LAUNCH_OPS = 9;      // range, pad and team cost per launch ($M)
export const HOURS_PER_SEC = 6;   // game clock: one real second is six hours
