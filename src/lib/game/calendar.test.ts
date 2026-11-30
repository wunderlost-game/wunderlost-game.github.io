import { describe, it, expect } from 'vitest';
import { monthCells, monthOf, monthTitle, shiftMonth } from './calendar';

describe('monthOf, shiftMonth and monthTitle', () => {
	it('gives the first day of the month, moves over a year end, and names the month', () => {
		expect(monthOf('2026-12-14')).toBe('2026-12-01');
		expect(shiftMonth('2026-12-01', 1)).toBe('2027-01-01');
		expect(shiftMonth('2026-01-01', -1)).toBe('2025-12-01');
		expect(monthTitle('2026-12-01')).toBe('December 2026');
	});
});

describe('monthCells', () => {
	const november = [
		{ date: '2026-11-28', number: 1, score: 140 },
		{ date: '2026-11-29', number: 2, score: null },
		{ date: '2026-11-30', number: 3, score: -20 }
	];

	it('starts the weeks on Monday: 1 November 2026 is a Sunday', () => {
		const cells = monthCells('2026-11-01', '2026-11-30', november);
		expect(cells.slice(0, 6)).toEqual([null, null, null, null, null, null]);
		expect(cells).toHaveLength(6 + 30);
	});

	it('gives each day its kind, puzzle number, score and rank', () => {
		const cells = monthCells('2026-11-01', '2026-11-30', november);
		expect(cells[6]).toEqual({ date: '2026-11-01', day: 1, kind: 'none', number: null, score: null, rank: null });
		expect(cells[6 + 27]).toEqual({ date: '2026-11-28', day: 28, kind: 'played', number: 1, score: 140, rank: 2 });
		expect(cells[6 + 28]).toEqual({ date: '2026-11-29', day: 29, kind: 'missed', number: 2, score: null, rank: null });
		expect(cells[6 + 29]).toEqual({ date: '2026-11-30', day: 30, kind: 'today', number: 3, score: -20, rank: 0 });
	});

	it('marks the days after today, with or without a puzzle', () => {
		const cells = monthCells('2026-12-01', '2026-12-02', [{ date: '2026-12-01', number: 4, score: 300 }]);
		expect(cells[0]).toBeNull();
		expect(cells[1]).toMatchObject({ day: 1, kind: 'played', rank: 4 });
		expect(cells[2]).toMatchObject({ day: 2, kind: 'today', number: null, score: null, rank: null });
		expect(cells[3]).toMatchObject({ day: 3, kind: 'future' });
		expect(cells.at(-1)).toMatchObject({ date: '2026-12-31', kind: 'future' });
	});
});
