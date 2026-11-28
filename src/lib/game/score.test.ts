import { describe, it, expect } from 'vitest';
import type { Reveal } from '../api/types';
import { bonusLine, formatScore, pickPoints, scoreHint, signed } from './score';

function reveal(multiplier: number, results: boolean[]): Reveal {
	return {
		question: 1,
		picks: results.map((correct, i) => ({ code: `C${i}`, correct })),
		multiplier,
		score: 0,
		answers: [],
		note: '',
		source: '',
		asOf: null
	};
}

describe('formatScore', () => {
	it('uses thousands separators and a real minus sign', () => {
		expect([0, 150, 1200, 3600, -50, -600].map(formatScore)).toEqual([
			'0',
			'150',
			'1,200',
			'3,600',
			'−50',
			'−600'
		]);
	});
});

describe('signed', () => {
	it('puts a plus sign on positive points', () => {
		expect([100, 0, -50].map(signed)).toEqual(['+100', '0', '−50']);
	});
});

describe('scoreHint', () => {
	it('explains the next bonus for the number of picks', () => {
		expect(scoreHint(0)).toBe('Each correct pick gives +100. Each wrong pick gives −50.');
		expect(scoreHint(2)).toBe('Each correct pick gives +100. Each wrong pick gives −50.');
		expect(scoreHint(3)).toBe('All 3 correct: ×2 (600 points). You can risk a 4th pick for ×3.');
		expect(scoreHint(4)).toBe('All 4 correct: ×3 (1,200 points). One wrong pick removes all +100 points.');
	});
});

describe('pickPoints', () => {
	it('gives +100 for a correct pick and −50 for a wrong pick', () => {
		expect(pickPoints(reveal(1, [true, false, true]))).toEqual([100, -50, 100]);
	});

	it('gives 0 for a correct pick in a lost gamble', () => {
		expect(pickPoints(reveal(0, [true, true, true, false]))).toEqual([0, 0, 0, -50]);
	});
});

describe('bonusLine', () => {
	it('names the bonus or the lost gamble', () => {
		expect([1, 2, 3, 0].map(bonusLine)).toEqual([
			null,
			'All 3 correct: ×2',
			'All 4 correct: ×3',
			'You lost the gamble. The +100 points do not count.'
		]);
	});
});
