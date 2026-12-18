// The terrain surface: a MeshStandardMaterial extended through onBeforeCompile, so scene lights, shadows, fog, tone
// mapping and whatever the engine patches in (cascades, cloud shadows) keep working. Only APPENDS code next to the
// standard shader includes — no include is ever removed — so other patches still find their anchors.
//
// Everything is procedural: the ground is a blend of layers chosen per pixel from height above the sea, slope,
// fertility, tree cover, weather and several octaves of tiling noise:
//   sea bed · wet sand · dry sand · lush turf · dry grass · meadow flowers · forest floor · bare / cracked earth ·
//   charred ground · gravel and scree · layered cliff rock (triplanar) · alpine ground · summit snow · weather snow.
// Normals are the smooth heightfield normal (from the field texture) perturbed by the layers' detail normals.
import * as THREE from 'three';
import { getNoiseTexture, getDetailTexture, getWaterTexture } from './textures.js';

const VERT_PARS = /* glsl */`
uniform sampler2D uTField;
uniform vec4 uTMap;
varying vec3 vTPos;
`;

// the heightfield normal for lighting-independent uses (shadow normal bias); the fragment shader recomputes it per pixel
const VERT_NORMAL = /* glsl */`
{
  vec4 tField = texture2D( uTField, position.xz * uTMap.x + uTMap.y );
  objectNormal = normalize( vec3( -tField.g, 1.0, -tField.b ) );
}
`;

const FRAG_PARS = /* glsl */`
uniform sampler2D uTField;
uniform sampler2D uTMask;
uniform sampler2D uTNoise;
uniform sampler2D uTCaust;   // water detail texture: B = cell-border lace (caustics)
uniform highp sampler2DArray uTDetail;
uniform vec4 uTMap;        // uv = xz * x + y
uniform vec2 uTMaskMap;    // uv = xz * x + y
uniform float uTSea;       // sea level (m)
uniform float uTTime;      // seconds
uniform vec4 uTClimate;    // x wetness · y snow cover · z drought · w rain
uniform vec4 uTSeason;     // x lushness · y summer gold · z autumn rust · w flowers
uniform vec4 uTSeason2;    // x winter dullness · y snow line shift (m) · z caustics strength · w unused
uniform sampler2D uTSettle;  // settlement mask (settle.js): R wall feet · G settled ground · B roads · A tree canopies (mipmapped)
uniform vec4 uTSettleMap;    // uv = xz * x + yz ; w = 1 while the town window holds anything
varying vec3 vTPos;

vec2 tDn( vec4 t ) { return t.rg * 2.0 - 1.0; }
float tLuma( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
`;

// Runs right after <map_fragment>: computes albedo (into diffuseColor), tRough and the world normal tNw.
const FRAG_SURFACE = /* glsl */`
vec3 tNw; float tRough; float tAO = 1.0;
{
  vec3 P = vTPos;
  vec4 tf = texture2D( uTField, P.xz * uTMap.x + uTMap.y );
  vec3 N0 = normalize( vec3( -tf.g, 1.0, -tf.b ) );
  float H = tf.r - uTSea;                       // height above the sea
  float steep = length( tf.gb );                // rise over run
  float camD = length( cameraPosition - P );
  float nearW = 1.0 - smoothstep( 35.0, 240.0, camD );   // how much of the finest detail is visible
  float midW = 1.0 - smoothstep( 300.0, 1400.0, camD );

  vec4 mk = texture2D( uTMask, P.xz * uTMaskMap.x + uTMaskMap.y );   // R trees · G burnt · B water exposure

  // ---- variation noise at four scales (nothing may visibly tile from 2 km up or from 2 m away)
  vec4 nA = texture2D( uTNoise, P.xz * ( 1.0 / 1873.0 ) + 0.13 );
  vec4 nB = texture2D( uTNoise, P.xz * ( 1.0 / 419.0 ) + nA.rg * 0.2 );
  vec4 nC = texture2D( uTNoise, P.xz * ( 1.0 / 67.0 ) + nB.gr * 0.1 );
  vec4 nD = texture2D( uTNoise, P.xz * ( 1.0 / 9.7 ) + 0.57 );
  float macro = clamp( nA.r * 0.55 + nB.r * 0.3 + nC.g * 0.15, 0.0, 1.0 );
  float jit = ( nC.r - 0.5 ) + ( nD.g - 0.5 ) * 0.6 * nearW;       // breaks up every layer boundary

  // ---- detail tiles (RG normal · B height · A mask), each at a fine and a coarse scale to hide repetition
  vec4 dTurf = texture( uTDetail, vec3( P.xz * ( 1.0 / 3.1 ), 0.0 ) );
  vec4 dGrain = texture( uTDetail, vec3( P.xz * ( 1.0 / 2.3 ) + 0.31, 3.0 ) );
  vec4 dGravel = texture( uTDetail, vec3( P.xz * ( 1.0 / 4.7 ) + 0.63, 2.0 ) );
  #if TERRAIN_Q > 0
    vec4 dTurfB = texture( uTDetail, vec3( P.zx * ( 1.0 / 27.0 ) + 0.37, 0.0 ) );
    vec4 dGrainB = texture( uTDetail, vec3( P.zx * ( 1.0 / 37.0 ) + 0.11, 3.0 ) );
    vec4 dGravelB = texture( uTDetail, vec3( P.zx * ( 1.0 / 31.0 ) + 0.83, 2.0 ) );
  #else
    // low quality: broad noise with a neutral normal stands in for the second scale, so distant ground never shows the fine tile's grid
    float lowK = 0.55 * ( 1.0 - smoothstep( 60.0, 320.0, camD ) );                                      // the 10 m noise tile must fade before it can read as a grid
    vec4 dTurfB = vec4( 0.5, 0.5, mix( nC.g, nD.a, lowK ), 0.0 );
    vec4 dGrainB = vec4( 0.5, 0.5, mix( nC.g, nD.r, lowK ), 0.5 );
    vec4 dGravelB = vec4( 0.5, 0.5, mix( nC.r, nD.b, lowK ), nD.g );
  #endif

  // ---- rock: triplanar so cliffs never stretch
  vec3 tw = pow( abs( N0 ), vec3( 4.0 ) );
  tw /= ( tw.x + tw.y + tw.z );
  vec4 rY = texture( uTDetail, vec3( P.xz * ( 1.0 / 15.0 ), 1.0 ) );
  #if TERRAIN_Q > 0
    vec4 rX = texture( uTDetail, vec3( P.zy * ( 1.0 / 15.0 ) + 0.29, 1.0 ) );
    vec4 rZ = texture( uTDetail, vec3( P.xy * ( 1.0 / 15.0 ) + 0.57, 1.0 ) );
  #else
    // low quality: one side projection chosen by the dominant horizontal axis
    vec4 rX = texture( uTDetail, vec3( ( abs( N0.x ) > abs( N0.z ) ? P.zy : P.xy ) * ( 1.0 / 15.0 ), 1.0 ) );
    vec4 rZ = rX;
  #endif
  // fine rock grain from the dominant plane only (its seams vanish among the cracks)
  vec2 rfUv = tw.y > 0.5 ? P.xz : ( abs( N0.x ) > abs( N0.z ) ? P.zy : P.xy );
  vec4 rF = texture( uTDetail, vec3( rfUv * ( 1.0 / 3.7 ) + 0.17, 1.0 ) );
  vec4 rk = rX * tw.x + rY * tw.y + rZ * tw.z;

  // ---- layer weights ------------------------------------------------------------------------------
  float wRock = smoothstep( 0.6, 0.95, steep + jit * 0.3 );
  float wScree = smoothstep( 0.36, 0.62, steep + jit * 0.22 ) * ( 1.0 - wRock );
  float alt = H + ( nB.g - 0.5 ) * 70.0 + ( nC.g - 0.5 ) * 18.0;
  float wAlpine = smoothstep( 150.0, 265.0, alt );
  float shoreN = ( nC.a - 0.5 ) * 1.3 + ( nB.r - 0.5 ) * 2.4 + ( nD.r - 0.5 ) * 0.5 * nearW;
  float coast = smoothstep( 0.0, 0.1, mk.b );                    // 1 near open water, 0 beside rivers and ponds
  float wSand = 1.0 - smoothstep( 1.9 * coast + 0.25, 4.6 * coast + 0.7, H + shoreN * ( 0.15 + 0.85 * coast ) );
  float under = smoothstep( 0.05, -0.35, H );                   // 1 below the still water line
  float flat1 = 1.0 - wRock - wScree;                           // ground gentle enough to hold soil
  float wVeg = flat1 * ( 1.0 - wSand ) * ( 1.0 - wAlpine );

  float fert = tf.a + ( nB.r - 0.5 ) * 0.2 + ( nC.g - 0.5 ) * 0.14 + ( nD.b - 0.5 ) * 0.08 * nearW;
  float drought = uTClimate.z;
  // meadow: ground that holds grass at all (flowers, tussocks) · green: only well-watered ground keeps a deep green
  // (river flats, valley floors, the shade of woods); the open land is the Aegean's sage and olive, gold in summer
  float lush = smoothstep( 0.27, 0.6, fert - drought * 0.3 ) * uTSeason.x * ( 1.0 - drought * 0.6 );
  float barren = 1.0 - smoothstep( 0.03, 0.19, fert - drought * 0.06 );
  float forest = smoothstep( 0.12, 0.65, mk.r + jit * 0.18 );
  float charred = smoothstep( 0.1, 0.55, mk.g + jit * 0.15 );
  float shadeSide = clamp( 0.5 - N0.z * 3.0, 0.0, 1.0 );           // north-facing slopes hold their moisture
  float green = smoothstep( 0.5, 0.86, fert - drought * 0.35 + forest * 0.18 + shadeSide * 0.06 + ( uTSeason.x - 0.85 ) * 0.25 + ( nB.a - 0.5 ) * 0.12 ) * ( 1.0 - drought * 0.7 );
  float sageW = smoothstep( 0.1, 0.42, fert - drought * 0.2 + ( uTSeason.x - 0.85 ) * 0.2 + ( nC.b - 0.5 ) * 0.16 );

  // ---- colours (linear). Low-key, but saturated where life is --------------------------------------
  // watered turf: deep, slightly blue green, drifting in hue across the island (never lime)
  vec3 cLush = mix( vec3( 0.026, 0.056, 0.020 ), vec3( 0.068, 0.118, 0.036 ), macro );
  cLush = mix( cLush, vec3( 0.090, 0.130, 0.040 ), nC.a * 0.3 );
  cLush = mix( cLush, vec3( 0.034, 0.080, 0.044 ), nA.g * 0.4 );
  // sage and olive grassland: grey-green, warm, silvery where the wind turns the leaves
  vec3 cSage = mix( vec3( 0.074, 0.082, 0.040 ), vec3( 0.150, 0.150, 0.078 ), macro );
  cSage = mix( cSage, vec3( 0.125, 0.135, 0.090 ), smoothstep( 0.4, 0.8, nC.a ) * 0.5 );
  cSage = mix( cSage, vec3( 0.105, 0.118, 0.050 ), nA.g * 0.35 );
  // dry golden grass and ochre
  vec3 cDry = mix( vec3( 0.240, 0.180, 0.080 ), vec3( 0.400, 0.300, 0.135 ), nB.g );
  cDry = mix( cDry, vec3( 0.290, 0.245, 0.125 ), nC.g * 0.4 );
  cLush = mix( cLush, cSage * vec3( 0.9, 0.95, 0.8 ), uTSeason.y * 0.45 );                       // summer: even the wet ground dulls
  cSage = mix( cSage, cDry * vec3( 0.9, 0.95, 0.75 ), uTSeason.y * 0.6 );                         // summer: sun-bleached
  cLush = mix( cLush, vec3( 0.200, 0.105, 0.035 ), uTSeason.z * smoothstep( 0.35, 0.8, nB.a ) * 0.6 ); // autumn: rust drifts
  cSage = mix( cSage, vec3( 0.230, 0.140, 0.060 ), uTSeason.z * smoothstep( 0.4, 0.85, nB.a ) * 0.5 );
  cDry = mix( cDry, vec3( 0.300, 0.170, 0.070 ), uTSeason.z * 0.35 );
  vec3 cGrass = mix( mix( cDry, cSage, sageW ), cLush, green );
  cGrass = mix( cGrass, vec3( tLuma( cGrass ) ) * vec3( 0.95, 0.88, 0.70 ), uTSeason2.x * 0.55 ); // winter: dull straw
  float turfH = mix( dTurfB.b, dTurf.b, nearW * 0.7 );
  cGrass *= mix( 0.62, 1.32, turfH ) * mix( 0.72, 1.24, dTurfB.b );
  // broad swells of darker, bluer sward and paler dry ground (tens to hundreds of metres): from the god's height a
  // meadow must never read as one even lawn
  float swell = nB.b * 0.55 + nC.a * 0.45;
  cGrass *= mix( 0.74, 1.08, smoothstep( 0.25, 0.75, swell ) );
  cGrass = mix( cGrass, cGrass * vec3( 0.78, 0.95, 1.05 ), smoothstep( 0.55, 0.8, nB.a * 0.6 + nC.r * 0.4 ) * 0.5 * lush );
  // mottling a few metres across: sun-dried patches, sedge, bare scuffs — keeps the middle distance alive
  cGrass = mix( cGrass, cGrass * vec3( 1.22, 1.08, 0.74 ), smoothstep( 0.45, 0.8, nD.r ) * 0.4 * midW );
  cGrass = mix( cGrass, cGrass * vec3( 0.80, 0.92, 0.86 ), smoothstep( 0.5, 0.85, nD.a ) * 0.4 * midW );
  // tussocks: clumps of a deeper green between paler, drier stems — only where single clumps can be made out
  float nearT = nearW * nearW;
  float tuss = smoothstep( 0.3, 0.8, nD.b + ( dTurf.b - 0.5 ) * 0.5 );
  cGrass = mix( cGrass, cGrass * vec3( 1.14, 1.1, 0.78 ), ( 1.0 - tuss ) * nearT * 0.45 );
  cGrass *= mix( 1.0, 0.86, tuss * nearT );

  // meadow flowers: soft drifts that resolve into clumps, then single blooms as the camera comes down
  float drift = smoothstep( 0.42, 0.9, nB.b * 0.6 + nC.b * 0.4 + ( nD.g - 0.5 ) * 0.3 ) * lush * uTSeason.w;
  vec3 cFlower = mix( vec3( 0.78, 0.66, 0.12 ), vec3( 0.80, 0.78, 0.72 ), smoothstep( 0.4, 0.6, nC.a ) );
  cFlower = mix( cFlower, vec3( 0.46, 0.22, 0.62 ), smoothstep( 0.52, 0.66, nB.a ) );
  cFlower = mix( cFlower, vec3( 0.74, 0.07, 0.05 ), smoothstep( 0.6, 0.7, nA.g ) * smoothstep( 0.45, 0.6, nC.g ) );
  float bloom = max( smoothstep( 0.25, 0.6, dTurf.a ) * nearW, smoothstep( 0.3, 0.7, dTurfB.a ) * 0.4 * ( 1.0 - nearW ) * midW );
  cGrass = mix( cGrass, cFlower, drift * ( bloom * 0.9 + 0.025 ) );

  // bare earth: ochre-brown, cracked; scorched ground under burnt forest
  vec3 cSoil = mix( vec3( 0.135, 0.085, 0.052 ), vec3( 0.270, 0.180, 0.105 ), nC.r * 0.6 + nB.g * 0.4 );
  float grainH = mix( dGrainB.b, dGrain.b, nearW * 0.7 );
  cSoil *= mix( 0.7, 1.22, grainH ) * ( 1.0 - 0.35 * smoothstep( 0.55, 0.8, 1.0 - dGravelB.b ) * barren );
  cSoil = mix( cSoil, cSoil * 1.25 + vec3( 0.03 ), dGrain.a * nearW * 0.5 );
  vec3 cForest = mix( vec3( 0.030, 0.038, 0.016 ), vec3( 0.085, 0.062, 0.030 ), nC.g ) * mix( 0.7, 1.25, grainH );
  vec3 cChar = mix( vec3( 0.022, 0.020, 0.019 ), vec3( 0.085, 0.078, 0.072 ), dGrainB.b * nC.b ) ;

  // sand: pale warm beach, wet and dark at the water's edge, rippled sea bed with weed below
  vec3 cSand = mix( vec3( 0.680, 0.535, 0.320 ), vec3( 0.860, 0.745, 0.510 ), nB.g * 0.6 + nC.r * 0.4 );
  cSand *= mix( 0.88, 1.08, grainH );
  cSand = mix( cSand, cSand * 0.6, dGrain.a * nearW * 0.5 );
  float wetShore = ( 1.0 - smoothstep( 0.35, 1.25 + mk.b * 0.6, H + ( nC.g - 0.5 ) * 0.5 ) ) * ( 1.0 - under );

  // gravel and scree
  float gravH = mix( dGravelB.b, dGravel.b, nearW * 0.75 );
  // warm limestone rubble (a neutral grey here reads as drifting haze from the god's height under a blue sky)
  vec3 cScree = mix( vec3( 0.180, 0.150, 0.112 ), vec3( 0.335, 0.290, 0.222 ), mix( dGravelB.a, dGravel.a, nearW ) * 0.7 + nC.r * 0.3 );
  cScree *= mix( 0.55, 1.2, gravH );
  // tufts of dry grass and scrub hold on between the stones, more of them where the slope eases
  cScree = mix( cScree, cDry * 0.75, smoothstep( 0.45, 0.75, nD.g * 0.5 + nC.b * 0.5 ) * 0.45 * ( 1.0 - wAlpine ) );

  // cliff rock: beds of grey and warm limestone with ochre seams, following (warped) horizontal strata
  float sY = P.y + ( nB.r - 0.5 ) * 46.0 + ( nC.r - 0.5 ) * 9.0;
  float band = texture2D( uTNoise, vec2( sY * ( 1.0 / 151.0 ), sY * ( 1.0 / 533.0 ) + 0.3 ) ).r;
  float thin = texture2D( uTNoise, vec2( sY * ( 1.0 / 19.0 ), 0.61 + sY * 0.0007 ) ).g;
  float side = 1.0 - tw.y;
  // (kept below ~0.36 linear: brighter limestone burns out to the same white as the summit snow under a noon sun)
  vec3 cRock = mix( vec3( 0.150, 0.138, 0.125 ), vec3( 0.360, 0.318, 0.262 ), smoothstep( 0.3, 0.7, mix( nB.g, band, side ) ) );
  cRock = mix( cRock, vec3( 0.400, 0.255, 0.140 ), smoothstep( 0.6, 0.82, thin ) * side * 0.55 );
  cRock *= mix( 1.0, mix( 0.74, 1.14, thin ), side );
  cRock = mix( cRock, vec3( tLuma( cRock ) ) * vec3( 0.94, 0.95, 0.98 ) * 0.74, wAlpine * 0.5 );        // cold, darker grey up high (keeps the peak from washing out)
  cRock = mix( cRock, cRock * vec3( 0.80, 0.92, 0.55 ), smoothstep( 0.55, 0.8, nC.b ) * ( 1.0 - wAlpine ) * 0.35 ); // lichen
  float rockH = mix( rk.b, rk.b * 0.6 + rF.b * 0.4, nearW );
  cRock *= mix( 0.5, 1.25, rockH ) * ( 1.0 - 0.55 * max( rk.a, rF.a * nearW ) );
  // seaweed-dark rock at the tide line
  cRock = mix( cRock, cRock * vec3( 0.35, 0.42, 0.32 ), ( 1.0 - smoothstep( 0.3, 2.2, H + ( nC.g - 0.5 ) ) ) );

  // alpine ground: thin tundra over frost-shattered stone
  vec3 cAlp = mix( cScree * vec3( 0.78, 0.79, 0.82 ), cDry * 0.62, smoothstep( 0.45, 0.75, nC.g + ( 1.0 - wAlpine ) * 0.3 ) * 0.7 );
  // dark maquis and juniper scrub in drifts over the lower flanks, thinning out toward the snow line
  float scrub = smoothstep( 0.5, 0.7, nC.g * 0.55 + nB.r * 0.3 + nD.b * 0.15 ) * ( 1.0 - smoothstep( 260.0, 360.0, alt ) );
  cAlp = mix( cAlp, vec3( 0.045, 0.058, 0.026 ) * mix( 0.8, 1.3, nD.a ), scrub * 0.75 );

  // ---- compose ---------------------------------------------------------------------------------------
  // behind the beach the poor ground is blown sand and marram, not ploughland
  cSoil = mix( cSoil, mix( cSand * 0.8, cDry, 0.35 ), coast * ( 1.0 - smoothstep( 4.0, 11.0, H ) ) * 0.75 );
  vec3 cGround = mix( cGrass, cSoil, barren );
  cGround = mix( cGround, cForest, forest * ( 1.0 - barren * 0.5 ) );
  cGround = mix( cGround, cChar, charred );
  vec3 col = mix( cGround, cAlp, wAlpine );
  // sea bed: sand fading to dark silt, with meadows of sea grass in the shallows
  vec3 cBed = mix( cSand * 0.92, vec3( 0.105, 0.120, 0.105 ), smoothstep( 4.0, 40.0, -H ) );
  float weed = smoothstep( 0.50, 0.66, nA.b * 0.5 + nB.b * 0.38 + ( nC.g - 0.5 ) * 0.12 + ( nD.g - 0.5 ) * 0.1 ) * smoothstep( 1.5, 4.0, -H ) * ( 1.0 - smoothstep( 14.0, 30.0, -H ) );
  cBed = mix( cBed, vec3( 0.020, 0.055, 0.035 ), weed * 0.85 );
  // river and pond margins: dark silt and waterworn pebbles instead of beach sand
  vec3 cMud = mix( vec3( 0.090, 0.070, 0.045 ), vec3( 0.170, 0.140, 0.095 ), nC.r ) * mix( 0.7, 1.2, gravH );
  cSand = mix( cMud, cSand, coast );
  cBed = mix( cMud * 0.8, cBed, coast );
  vec3 cShore = mix( mix( cSand, cSand * vec3( 0.40, 0.42, 0.44 ), wetShore ), cBed, under );
  col = mix( col, cShore, wSand * flat1 + wSand * wScree * 0.5 );
  col = mix( col, cScree, wScree * ( 1.0 - wSand * 0.5 ) );
  col = mix( col, cRock, wRock );

  // roughness per layer
  float rough = mix( 0.86, 0.95, barren );
  rough = mix( rough, 0.93, wAlpine );
  rough = mix( rough, mix( 0.9, 0.28, wetShore ), wSand * flat1 );
  rough = mix( rough, 0.9, wScree );
  rough = mix( rough, 0.78, wRock );

  // detail normal (xz perturbation of the up-facing layers; UDN triplanar for rock)
  float wTurfN = ( 1.0 - barren ) * ( 1.0 - forest * 0.6 ) * wVeg;
  float wGrainN = flat1 * ( wSand + ( 1.0 - wSand ) * ( barren + forest * 0.6 + wAlpine * 0.3 ) );
  float wGravN = wScree + wAlpine * flat1 * 0.7;
  vec2 dn = ( tDn( dTurf ) * nearW * 1.1 + tDn( dTurfB ) * midW * 0.35 ) * wTurfN
          + ( tDn( dGrain ) * nearW * mix( 0.75, 0.4, wSand ) + tDn( dGrainB ) * midW * 0.3 ) * wGrainN * mix( 1.0, 0.5, under )
          + ( tDn( dGravel ) * nearW * 1.2 + tDn( dGravelB ) * midW * 0.45 ) * wGravN;
  vec2 nx = tDn( rX ), ny = tDn( rY ), nz = tDn( rZ ), nf = tDn( rF ) * nearW * 0.8;
  vec3 rockPert = vec3( 0.0, nx.y, nx.x ) * tw.x + vec3( ny.x, 0.0, ny.y ) * tw.y + vec3( nz.x, nz.y, 0.0 ) * tw.z;
  rockPert += tw.y > 0.5 ? vec3( nf.x, 0.0, nf.y ) : ( abs( N0.x ) > abs( N0.z ) ? vec3( 0.0, nf.y, nf.x ) : vec3( nf.x, nf.y, 0.0 ) );
  vec3 pert = vec3( dn.x, 0.0, dn.y ) * ( 1.0 - wRock ) + rockPert * wRock * ( 0.55 + 0.6 * midW );

  // ---- the town: trodden earth, dust and kitchen gardens round the houses, worn verges, shade at the feet of walls
  // and under trees. The mask is read at several mip levels for several blur radii (level n ≈ 2^(n+1) m).
  {
    vec2 sUv = P.xz * uTSettleMap.x + uTSettleMap.yz;
    if ( uTSettleMap.w > 0.5 && sUv.x > 0.0 && sUv.x < 1.0 && sUv.y > 0.0 && sUv.y < 1.0 ) {
      vec4 s1 = textureLod( uTSettle, sUv, 1.0 );   // ~4 m
      vec4 s2 = textureLod( uTSettle, sUv, 2.3 );   // ~10 m
      vec4 s4 = textureLod( uTSettle, sUv, 4.2 );   // ~37 m
      vec4 s6 = textureLod( uTSettle, sUv, 5.8 );   // ~110 m
      float town = clamp( s4.g * 2.4 + s6.g * 2.4 - 0.05, 0.0, 1.0 );
      // beaten earth: yards and lanes, frayed by two scales of noise so no edge follows a building's outline and the
      // open ground between houses stays a patchwork of dust, straw, sage scrub and the odd green corner
      float patchN = nC.r * 0.6 + nB.b * 0.4;
      float trod = s2.g * 0.95 + s1.g * 0.25 + s1.b * 0.85 + ( patchN - 0.5 ) * 0.9 + ( nD.g - 0.5 ) * 0.45 * nearW + ( dGrainB.b - 0.5 ) * 0.3;
      float soilOk = flat1 * ( 1.0 - wSand * 0.8 ) * ( 1.0 - under ) * ( 1.0 - wAlpine );
      // grass in a town is grazed, trampled and sunburnt: straw, sage and thyme in patches, green only where watered
      float sageP = smoothstep( 0.4, 0.7, nD.a * 0.45 + nC.b * 0.35 + nB.a * 0.2 );
      vec3 cTownGrass = mix( cDry * vec3( 0.7, 0.66, 0.58 ), cSage * vec3( 0.82, 0.88, 0.82 ), 0.25 + sageP * 0.65 );
      cTownGrass = mix( cTownGrass, cLush, green * 0.5 );
      cTownGrass *= mix( 0.72, 1.08, turfH );
      // sun-baked umber earth, paler and dustier toward the roads, a little deeper where feet rarely go (kept light
      // enough that the low gold light of dawn and dusk reads it as dry dust, not mud)
      vec3 cTrod = mix( vec3( 0.128, 0.094, 0.062 ), vec3( 0.205, 0.158, 0.106 ), clamp( nC.r * 0.4 + grainH * 0.6, 0.0, 1.0 ) );
      cTrod = mix( cTrod, vec3( 0.235, 0.195, 0.140 ) * mix( 0.85, 1.1, grainH ), smoothstep( 0.25, 0.85, s1.b ) * 0.55 );
      cTrod = mix( cTrod, cTrod * 1.25 + vec3( 0.015, 0.012, 0.006 ), dGrain.a * nearW * 0.45 );        // pebbles and potsherds
      vec3 cTown = mix( cTownGrass, cTrod, smoothstep( 0.62, 0.92, trod ) );
      // kitchen gardens: small plots in the yards at the edge of town — rows of greens, beans and vines, turned earth, stubble
      vec2 gq = P.xz * vec2( 1.0 / 10.0, 1.0 / 7.0 ) + vec2( 0.37, 0.61 );
      gq.x += fract( sin( floor( gq.y ) * 91.7 ) * 43758.5453 );                                      // rows of plots do not line up
      vec2 gc = floor( gq ), gf = fract( gq );
      float gh = fract( sin( dot( gc, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ), gh2 = fract( gh * 17.31 + 0.13 ), gh3 = fract( gh * 29.7 + 0.71 );
      vec2 ext = vec2( mix( 0.5, 0.94, gh3 ), mix( 0.55, 0.94, gh2 ) );                                 // each plot fills part of its cell
      float plot = step( gh, 0.34 ) * smoothstep( 0.18, 0.4, town ) * ( 1.0 - smoothstep( 0.42, 0.75, s2.g + s1.b ) ) * ( 1.0 - smoothstep( 0.25, 0.6, s1.r ) ) * smoothstep( 0.28, 0.12, steep );
      float edge = smoothstep( 0.03, 0.08, gf.x ) * smoothstep( ext.x, ext.x - 0.05, gf.x ) * smoothstep( 0.03, 0.1, gf.y ) * smoothstep( ext.y, ext.y - 0.07, gf.y );
      float rim = smoothstep( 0.0, 0.03, gf.x ) * smoothstep( ext.x + 0.04, ext.x, gf.x ) * smoothstep( 0.0, 0.03, gf.y ) * smoothstep( ext.y + 0.05, ext.y, gf.y ) * ( 1.0 - edge );
      float rowK = 1.0 - smoothstep( 70.0, 190.0, camD );
      float rows = 0.5 + 0.5 * sin( ( gh2 > 0.5 ? P.x : P.z ) * ( 6.2832 / 1.15 ) );
      vec3 cTilled = mix( vec3( 0.062, 0.042, 0.028 ), vec3( 0.125, 0.088, 0.056 ), grainH );
      // mostly turned earth and stubble; rows of greens, beans and vines in some
      vec3 cCrop = gh3 < 0.38 ? vec3( 0.036, 0.066, 0.022 ) : gh3 < 0.6 ? vec3( 0.075, 0.088, 0.032 ) : gh3 < 0.8 ? vec3( 0.240, 0.185, 0.085 ) : cTilled * 1.2;
      cCrop *= mix( 0.75, 1.2, dTurf.b * nearW + 0.5 * ( 1.0 - nearW ) );
      vec3 cPlot = mix( cTilled, cCrop, mix( 0.5, smoothstep( 0.35, 0.75, rows ), rowK ) );
      cTown = mix( cTown, cPlot, plot * edge );
      cTown = mix( cTown, cTown * 0.68, plot * rim );                                                     // dry-stone and hedge margins
      col = mix( col, cTown, town * soilOk );
      rough = mix( rough, 0.96, town * soilOk * 0.8 );
      pert = mix( pert, vec3( dn.x, 0.0, dn.y ) * 0.4 + vec3( tDn( dGrain ).x, 0.0, tDn( dGrain ).y ) * nearW * 0.5, town * soilOk * smoothstep( 0.3, 0.7, trod ) * ( 1.0 - wRock ) );
      // contact shade: walls and canopies keep the sky off the ground at their feet (indirect light, see the AO hook)
      float contact = clamp( s1.r * 0.8 + s2.r * 0.45, 0.0, 1.0 );
      float canopy = clamp( s1.a * 0.85 + s2.a * 0.3, 0.0, 1.0 );
      tAO = 1.0 - 0.62 * contact - 0.45 * canopy * ( 1.0 - contact );
      col *= 1.0 - 0.14 * contact - 0.1 * canopy;                                                          // damp, unswept ground in the lee of things
    }
    tAO *= 1.0 - 0.32 * forest * ( 1.0 - wRock );                                                          // the forest floor beyond the town
    tAO = max( tAO, 0.22 );
  }

  // ---- snow: the summit keeps it all year; weather snow settles on flat and high ground first ----------
  // a cap on the summit, not a white mountain: below it the grey limestone and its scrub must read; crags shed snow
  float snowLine = 385.0 + uTSeason2.y + ( nB.g - 0.5 ) * 90.0;
  float snow = smoothstep( snowLine, snowLine + 70.0, H + ( nC.r - 0.5 ) * 45.0 ) * ( 1.0 - smoothstep( 0.6, 1.3, steep + jit * 0.3 ) );
  float cover = uTClimate.y;
  float settle = cover * 1.9 - ( 1.0 - N0.y ) * 1.8 + ( clamp( H / 300.0, 0.0, 1.0 ) - 0.5 ) * 0.9 * ( 1.0 - cover )
               + ( nA.r - 0.5 ) * 0.5 + ( nB.g - 0.5 ) * 0.7 + ( nC.g - 0.5 ) * 0.22 + ( nD.r - 0.5 ) * 0.2 * nearW
               - forest * 0.2 * ( 1.0 - cover );
  snow = max( snow, smoothstep( 0.55, 0.9, settle ) * smoothstep( 0.0, 0.04, cover ) );
  snow *= smoothstep( 0.1, 0.9, H );                                   // never on the sea bed or in the wash
  vec3 cSnow = vec3( 0.80, 0.845, 0.90 ) * mix( 0.9, 1.04, dGrainB.b );
  col = mix( col, cSnow, snow );
  rough = mix( rough, 0.55, snow );
  pert *= 1.0 - snow * 0.8;
  pert.xz += tDn( dGrainB ) * snow * 0.18;                              // soft drifts

  // ---- wetness: rain darkens and saturates porous ground, gathers into puddles on the flat --------------
  float wet = uTClimate.x * ( 1.0 - snow ) * ( 1.0 - under );
  float porous = 1.0 - 0.45 * wRock;
  col *= mix( 1.0, 0.68, wet * porous );
  col = mix( col, col * col * 3.0, wet * 0.12 );
  // puddles gather in broad clusters (67 m and 419 m noise); the 10 m tile only frays their edges close up, because
  // seen from a few hundred metres it repeats into a honeycomb of dark spots across every meadow
  float pudN = nC.b * 0.62 + nB.b * 0.3 + ( nD.r - 0.5 ) * 0.3 * nearW + wet * 0.08;
  // turf drinks the rain: standing water collects on bare earth and tracks, only rarely in a meadow
  float puddle = smoothstep( 0.62, 0.76, pudN ) * wet * smoothstep( 0.16, 0.04, steep ) * ( 1.0 - forest * 0.6 ) * mix( 0.45, 1.0, midW ) * mix( 0.3, 1.0, barren );
  rough = mix( rough, 0.38, wet * 0.7 );
  rough = mix( rough, 0.16, puddle );
  col = mix( col, col * 0.7, puddle );
  pert *= 1.0 - puddle;
  // falling rain dimples the puddles
  pert.xz += ( texture2D( uTNoise, P.xz * 1.9 + uTTime * vec2( 1.7, 2.3 ) ).rg - 0.5 ) * puddle * uTClimate.w * nearW * 0.5;

  // ---- under water: light absorbed with depth (the sea surface is drawn over this), dancing caustics ------
  #if TERRAIN_Q > 0
  {
    float depth = max( 0.0, -H );
    // two drifting cell-border networks; light gathers where their strands meet
    float k1 = texture2D( uTCaust, P.xz * ( 1.0 / 11.0 ) + uTTime * vec2( 0.031, 0.017 ) ).b;
    float k2 = texture2D( uTCaust, P.zx * ( 1.0 / 7.9 ) - uTTime * vec2( 0.019, 0.027 ) + 0.37 ).b;
    float caust = ( pow( k1, 5.0 ) + pow( k2, 5.0 ) + k1 * k2 * 0.6 ) * 0.62 * exp( -depth * 0.14 ) * smoothstep( 0.05, 0.7, depth ) * uTSeason2.z;
    col *= 1.0 + caust * 1.1 * under;
  }
  #endif
  col = mix( col, col * exp( min( H, 0.0 ) * vec3( 0.30, 0.070, 0.055 ) ), under );
  rough = mix( rough, 0.8, under );

  tNw = normalize( N0 + pert );
  tRough = clamp( rough, 0.04, 1.0 );
  diffuseColor.rgb = max( col, vec3( 0.0 ) );
}
`;

// Baked contact occlusion from the settlement mask and the forest mask: all of the sky light and a little of the sun.
const FRAG_AO = /* glsl */`
reflectedLight.indirectDiffuse *= tAO;
reflectedLight.indirectSpecular *= tAO;
reflectedLight.directDiffuse *= mix( 1.0, tAO, 0.3 );
`;

const SEASONS = [
  // lushness, summer gold, autumn rust, flowers, winter dullness, snow-line shift (m)
  [1.0, 0.0, 0.0, 1.0, 0.0, 0],
  [0.82, 0.55, 0.0, 0.3, 0.0, 40],
  [0.7, 0.3, 1.0, 0.05, 0.15, 0],
  [0.6, 0.1, 0.25, 0.0, 1.0, -70],
];

/** @returns {{material: THREE.MeshStandardMaterial, uniforms: Object, setQuality(q:number, renderer):void, update(...)}} */
export function createTerrainMaterial(data, renderer, settle) {
  const maxAniso = renderer && renderer.capabilities ? renderer.capabilities.getMaxAnisotropy() : 1;
  const uniforms = {
    uTField: { value: data.texture },
    uTMask: { value: data.mask },
    uTNoise: { value: getNoiseTexture() },
    uTCaust: { value: getWaterTexture() },
    uTDetail: { value: null },
    uTMap: { value: data.map },
    uTMaskMap: { value: data.maskMap },
    uTSea: { value: 0 },
    uTTime: { value: 0 },
    uTClimate: { value: new THREE.Vector4(0, 0, 0, 0) },
    uTSeason: { value: new THREE.Vector4(1, 0, 0, 1) },
    uTSeason2: { value: new THREE.Vector4(0, 0, 1, 0) },
    uTSettle: { value: settle ? settle.texture : null },
    uTSettleMap: { value: settle ? settle.map : new THREE.Vector4(1, 0, 0, 0) },
  };
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  material.name = 'terrain';
  material.defines = { TERRAIN_Q: 2 };
  let quality = -1;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + VERT_NORMAL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + FRAG_SURFACE)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = tRough;')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + FRAG_AO)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize( ( viewMatrix * vec4( tNw, 0.0 ) ).xyz );');
  };
  material.customProgramCacheKey = () => 'eoo-terrain-q' + quality;

  const season = new Float32Array(SEASONS[0]);
  return {
    material, uniforms,
    /** q: 0 low · 1 medium · 2 high/ultra */
    setQuality(q) {
      if (q === quality) return;
      quality = q;
      material.defines.TERRAIN_Q = q;
      uniforms.uTDetail.value = getDetailTexture(q >= 2 ? 512 : 256, Math.min(maxAniso, q >= 2 ? 8 : q === 1 ? 4 : 2));
      material.needsUpdate = true;
    },
    /** Per-frame uniforms from the state. `blend` 0..1 eases the season tint (1 = snap). */
    update(state, env, time, blend) {
      const w = state.weather || {}, world = state.world;
      const num = (v, d) => (typeof v === 'number' && v === v ? v : d);
      uniforms.uTSea.value = num(world.seaLevel, 0);
      uniforms.uTTime.value = time;
      const wet = Math.max(num(w.wetness, 0), num(env && env.wetness, 0));
      const snow = Math.max(num(w.snowCover, 0), num(env && env.snow, 0));
      uniforms.uTClimate.value.set(Math.min(1, Math.max(0, wet)), Math.min(1, Math.max(0, snow)), Math.min(1, Math.max(0, num(w.drought, 0))), Math.min(1, Math.max(0, num(w.rain, 0))));
      const target = SEASONS[(num(state.time && state.time.season, 0) | 0) & 3];
      for (let i = 0; i < 6; i++) season[i] += (target[i] - season[i]) * blend;
      uniforms.uTSeason.value.set(season[0], season[1], season[2], season[3]);
      // caustics need the sun: fade them out at night and under heavy cloud
      const night = num(env && env.night, 0), cloud = num(w.cloud, 0);
      uniforms.uTSeason2.value.set(season[4], season[5], Math.max(0, 1 - night * 1.2) * (1 - 0.6 * cloud), 0);
    },
    dispose() { material.dispose(); },
  };
}
