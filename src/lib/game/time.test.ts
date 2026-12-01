import { describe, it, expect } from 'vitest';
import { dayParam, formatCountdown, formatDate, msToNextPuzzle, shortDate } from './time';

const HOUR = 3_600_000;

describe('msToNextPuzzle', () => {
	it('counts to the next 00:00 UTC', () => {
		expect(msToNextPuzzle(new Date('2026-11-28T23:59:59.000Z'))).toBe(1000);
		expect(msToNextPuzzle(new Date('2026-11-28T12:00:00.000Z'))).toBe(12 * HOUR);
		expect(msToNextPuzzle(new Date('2026-11-28T00:00:00.000Z'))).toBe(24 * HOUR);
	});

	it('uses UTC, not the local time zone', () => {
		// 23:30 at UTC−5 is 04:30 UTC on the next day.
		expect(msToNextPuzzle(new Date('2026-11-28T23:30:00.000-05:00'))).toBe(19.5 * HOUR);
	});
});

describe('formatCountdown', () => {
	it('gives hours, minutes and seconds, rounded up to the next second', () => {
		expect([0, 1, 1000, 3_723_400, 24 * HOUR].map(formatCountdown)).toEqual([
			'00:00:00',
			'00:00:01',
			'00:00:01',
			'01:02:04',
			'24:00:00'
		]);
	});
});

describe('dayParam', () => {
	it('keeps a real date and drops anything else', () => {
		expect(dayParam('2026-11-30')).toBe('2026-11-30');
		expect(dayParam('2028-02-29')).toBe('2028-02-29');
		for (const text of ['2026-13-45', '2026-02-30', '2026-1-5', 'yesterday', '', null]) expect(dayParam(text)).toBeNull();
	});
});

describe('shortDate (the stub of the score card, item I)', () => {
	it('gives the day and the short month on one line and the year on the next, in UTC', () => {
		expect(shortDate('2026-12-01')).toEqual({ day: '1 Dec', year: '2026' });
		expect(shortDate('2027-01-31')).toEqual({ day: '31 Jan', year: '2027' });
	});
});

describe('formatDate', () => {
	it('gives the day, the month name and the year', () => {
		expect(formatDate('2026-11-28')).toBe('28 November 2026');
		expect(formatDate('2027-01-01')).toBe('1 January 2027');
	});
});
