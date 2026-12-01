// The groups of marks that fill the mountain ranges, the large forests and the deserts (owner requests, 2026-11-29).
// scripts/map/features.js makes the marks, and WorldMap.svelte shows them. Both use these values.

/**
 * The spacing of the marks of each level, in degrees (1° is approximately 111 km), coarse to fine.
 * Each finer level adds marks between the marks of the levels before it. The marks are on a subdivided icosahedron:
 * these are its median edges after 5 to 9 steps. See MARK_MIN for the nearest two. The last two levels (item K, owner pick
 * D2, 2026-12-01) are in a file of their own (features-fine.json), which loads only after a zoom-in.
 */
const LEVELS = [2.25, 1.125, 0.5625, 0.28125, 0.140625];
export const MARK_SPACING = { peak: LEVELS, forest: LEVELS, dune: LEVELS };

/** MARK_FINE thins the levels from this one, as in 0.7 (the D2 check, option B, 2026-12-01). */
export const MARK_THIN_FROM = 2;

/** The levels from this one are in features-fine.json, which loads only after a zoom-in (item K, D2). */
export const MARK_FILE_FROM = 3;

/** No two grid points are nearer than this part of the spacing (the shortest edge of the grid, 0.881 of the median). */
export const MARK_MIN = 0.881;

/**
 * Each mark moves off its grid point by up to this part of the finest spacing, in each direction (owner pick: a little
 * random offset; owner review, 2026-11-29: 0.15 showed the grid at deep zoom). MARK_GAP_PX applies to the grid points, so
 * the nearest two moved marks can be nearer. The levels before MARK_FILE_FROM use their own finest spacing (0.5625°, as in
 * 0.7), the levels of features-fine.json the finest spacing of all (D2 option B).
 */
export const MARK_JITTER = 0.25;

/**
 * A level starts to show when its nearest two grid points are this far apart on the screen, in pixels. Its last step
 * (MARK_STEPS) shows at 2^0.75 × this gap (approximately 10 px, and 13 px for the dunes). Owner request, 2026-11-29: marks
 * only where the range, the forest or the desert is (features.js FORMATION), and dense there at the lower zoom levels.
 * Before, the gaps were 11, 10 and 14 px (owner pick after the zoom review: medium density).
 */
export const MARK_GAP_PX = { peak: 6, forest: 6, dune: 8 };

/**
 * Each level of marks shows in this many steps, spread over one zoom level, so the density changes smoothly (owner
 * request, 2026-11-29). Each mark has b: its step (features.js). The marks of each step are spread over the whole map.
 */
export const MARK_STEPS = 4;

/**
 * The part of the marks of the levels from MARK_THIN_FROM that each group keeps, at random (owner request, 2026-11-29: lighter
 * marks, so that a slow phone zooms as fast as before release B). The coarser levels keep all their marks. Fewer dunes keep a
 * desert open, and the random part hides the grid.
 */
export const MARK_FINE = { peak: 1 / 3, forest: 1, dune: 1 / 6 };

/**
 * The size of the marks of each step (MARK_STEPS). The step of each mark is random, so the marks have a little random size and
 * their grid shows less (owner review, 2026-11-29).
 */
export const MARK_SIZES = [1.08, 0.9, 1, 0.94];

/**
 * The zoom factors (of the start zoom) at which the ripple line of a lake can start to show. The line is inside the edge,
 * so it shows only when the lake is wide enough on the screen: each lake has r, one of these factors (features.js).
 * The map has one ripple layer for each factor.
 */
export const RIPPLE_FACTORS = [2, 4, 8, 16, 32, 64];
