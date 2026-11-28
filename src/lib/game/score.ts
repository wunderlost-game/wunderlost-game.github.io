import type { Reveal } from '../api/types';

/** A score with thousands separators and a real minus sign: "1,200", "−50". */
export function formatScore(score: number): string {
	const text = Math.abs(score).toLocaleString('en-US');
	return score < 0 ? `−${text}` : text;
}

/** Points with a sign: "+10", "0", "−5". */
export function signed(points: number): string {
	return points > 0 ? `+${formatScore(points)}` : formatScore(points);
}

/** The hint under the pick slots, for the number of picks (spec sections 3.1 and 4). */
export function scoreHint(count: number): string {
	if (count >= 4) return 'All 4 correct: ×3 (120 points). One wrong pick removes all +10 points.';
	if (count === 3) return 'All 3 correct: ×2 (60 points). You can risk a 4th pick for ×3.';
	return 'Each correct pick gives +10. Each wrong pick gives −5.';
}

/** The points of each pick on the reveal, as in private.score. In a lost gamble, a correct pick gives 0. */
export function pickPoints(reveal: Reveal): number[] {
	return reveal.picks.map((p) => (p.correct ? (reveal.multiplier === 0 ? 0 : 10) : -5));
}

/** The bonus line on the reveal, or null when there is no bonus. */
export function bonusLine(multiplier: number): string | null {
	if (multiplier === 2) return 'All 3 correct: ×2';
	if (multiplier === 3) return 'All 4 correct: ×3';
	if (multiplier === 0) return 'You lost the gamble. The +10 points do not count.';
	return null;
}
