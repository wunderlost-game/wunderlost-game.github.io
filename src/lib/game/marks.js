// The groups of marks that fill the mountain ranges and the large forests (owner request, 2026-11-29).
// scripts/map/features.js makes the marks, and WorldMap.svelte shows them. Both use these values.

/**
 * The spacing of the marks of each level, in degrees (1° is approximately 111 km), coarse to fine.
 * Each finer level adds marks between the marks of the levels before it. The marks are on a subdivided icosahedron:
 * these are its median edges after 5, 6 and 7 steps. See MARK_MIN for the nearest two.
 */
export const MARK_SPACING = { peak: [2.25, 1.125, 0.5625], forest: [2.25, 1.125, 0.5625] };

/** No two grid points are nearer than this part of the spacing (the shortest edge of the grid, 0.881 of the median). */
export const MARK_MIN = 0.881;

/**
 * Each mark moves off its grid point by up to this part of the finest spacing, in each direction (owner pick: a little
 * random offset). MARK_GAP_PX applies to the grid points, so the nearest two moved marks can be nearer.
 */
export const MARK_JITTER = 0.15;

/** A level shows when its marks are at least this far apart on the screen, in pixels (owner pick, 2026-11-29: medium density). */
export const MARK_GAP_PX = { peak: 12, forest: 11 };

/**
 * The zoom factors (of the start zoom) at which the ripple line of a lake can start to show. The line is inside the edge,
 * so it shows only when the lake is wide enough on the screen: each lake has r, one of these factors (features.js).
 * The map has one ripple layer for each factor.
 */
export const RIPPLE_FACTORS = [2, 4, 8, 16, 32, 64];
