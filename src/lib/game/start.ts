import type { Stats } from '#lib/api/types';
import { numberWord } from './end';

/** The streak line of the start screen. No stats, or no streak ever, gives null. */
export function streakLine(stats: Stats | null): string | null {
	return stats && stats.bestStreak > 0 ? `Streak ${stats.currentStreak} · Best ${stats.bestStreak}` : null;
}

/** M1 (item J): the start screen stamps in once a day, with its own key. The end screen keeps its key. */
export const START_STAMP_KEY = 'wunderlost-start-stamped';

/** M4 (item J): the longitude where the start globe starts for puzzle `number`, −180 to 180. The golden angle gives a new view each day. */
export const startLon = (number: number) => ((((number * 137.508) % 360) + 360) % 360) - 180;

/** M2 (item J): the turn of the start globe in degrees a second, `t` seconds after its first frame: fast, then the turn of 6° a second. */
export const spinSpeed = (t: number) => 6 + 120 * Math.exp(-t / 0.42);

/** H1 (item J): a new player has no streak and no answer today. Only a new player sees the premise line with "How to play". */
export const newPlayer = (stats: Stats | null, answered: number) => streakLine(stats) === null && answered === 0;

/** H1 (item J): the premise line, with the number of questions of the day in words. "How to play" follows it as a link. */
export const premise = (total: number) => `Find the countries on the globe. ${numberWord(total, true)} question${total === 1 ? '' : 's'} a day.`;
