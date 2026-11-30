import type { Stats } from '#lib/api/types';

/** The streak line of the start screen. No stats, or no streak ever, gives null. */
export function streakLine(stats: Stats | null): string | null {
	return stats && stats.bestStreak > 0 ? `Streak ${stats.currentStreak} · Best ${stats.bestStreak}` : null;
}

/** The line above the Continue button. No answers gives null. */
export function answeredLine(answered: number, total: number): string | null {
	return answered > 0 ? `You answered ${answered} of ${total} questions.` : null;
}
