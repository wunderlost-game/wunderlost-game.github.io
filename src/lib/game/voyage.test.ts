import { describe, it, expect } from 'vitest';
import { geoArea } from 'd3-geo';
import type { Puzzle, Reveal } from '../api/types';
import type { World } from './map';
import world from '../../../static/map/world.json';
import { pinsOf, sphereLand, voyageStops } from './voyage';

const land = sphereLand(world as unknown as World);
const pins = pinsOf(land);

describe('sphereLand', () => {
	it('turns the rings round for d3-geo, so a country is small and not the whole world without it', () => {
		const france = land.find((f) => f.properties.code === 'FRA' && f.properties.pin);
		expect(geoArea(france!)).toBeLessThan(0.1);
	});
});

describe('pinsOf', () => {
	it('takes the pin of the country, not of an overseas part with the same code', () => {
		expect(pins.get('FRA')).toEqual([1.71, 46.72]);
		expect(pins.get('GBR')).toEqual([-2.19, 54.33]);
	});
});

describe('voyageStops', () => {
	const reveal = (picks: [string, boolean][], answers: string[]): Reveal => ({
		question: 1, picks: picks.map(([code, correct]) => ({ code, correct })), multiplier: 1, score: 0,
		answers, note: '', source: '', asOf: null
	});
	const day = (reveals: (Reveal | null)[]): Puzzle => ({
		date: '2026-11-30',
		number: 3,
		questions: reveals.map((r, i) => ({ question: i + 1, category: 'food', difficulty: 1, prompt: '', reveal: r }))
	});

	it('colours the picks and the missed answers, and puts a seal on each pick', () => {
		const [stop] = voyageStops(day([reveal([['FRA', true], ['DEU', false]], ['FRA', 'ITA'])]), pins);
		expect([...stop.states]).toEqual([['FRA', 'ok'], ['DEU', 'bad'], ['ITA', 'miss']]);
		expect(stop.seals.map((s) => s.correct)).toEqual([true, false]);
	});

	it('zooms in on a question in one region, and not on a question around the world', () => {
		const [europe, spread] = voyageStops(
			day([reveal([['FRA', true], ['DEU', true]], ['FRA', 'DEU']), reveal([['BRA', true], ['JPN', true]], ['BRA', 'JPN'])]),
			pins
		);
		expect(europe.zoom).toBeGreaterThan(1.5);
		expect(europe.centre[1]).toBeGreaterThan(40);
		expect(europe.centre[1]).toBeLessThan(55);
		expect(spread.zoom).toBe(1);
	});

	it('has no stop for a question with no answer yet', () => {
		expect(voyageStops(day([null, reveal([['FRA', true]], ['FRA'])]), pins)).toHaveLength(1);
	});
});
