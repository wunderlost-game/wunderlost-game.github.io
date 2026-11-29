// The groups of marks that fill the mountain ranges and the large forests (owner request, 2026-11-29).
// scripts/map/features.js makes the marks, and WorldMap.svelte shows them. Both use these values.

/**
 * The spacing of the marks of each level, in degrees (1° is approximately 111 km), coarse to fine.
 * Each finer level adds marks between the marks of the levels before it. The marks are on a subdivided icosahedron:
 * these are its median edges after 5, 6 and 7 steps. No two marks are nearer than 88% of the spacing.
 */
export const MARK_SPACING = { peak: [2.25, 1.125, 0.5625], forest: [2.25, 1.125, 0.5625] };

/** A level shows when its marks are at least this far apart on the screen, in pixels. The marks are approximately 13 pixels wide. */
export const MARK_GAP_PX = 15;
