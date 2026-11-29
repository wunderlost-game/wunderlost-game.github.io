import { describe, it, expect } from 'vitest';
import { mapFeature } from './mapping.js';

const codes = new Set(['FRA', 'DNK', 'XKX', 'CYP']);
/** @param {string} name @param {string} [id] */
const f = (name, id) => ({ id, properties: { name } });

describe('mapFeature', () => {
	it('maps a country by its numeric code', () => {
		expect(mapFeature(f('France', '250'), codes)).toEqual({ code: 'FRA' });
	});

	it('maps a territory to its country and keeps its name', () => {
		expect(mapFeature(f('Greenland', '304'), codes)).toEqual({ code: 'DNK', name: 'Greenland' });
	});

	it('maps a feature with no numeric code by its name', () => {
		expect(mapFeature(f('Kosovo'), codes)).toEqual({ code: 'XKX' });
	});

	it('makes a disputed area part of its UN country', () => {
		expect(mapFeature(f('N. Cyprus'), codes)).toEqual({ code: 'CYP' });
	});

	it('maps the Chagos Archipelago to Mauritius', () => {
		expect(mapFeature(f('Br. Indian Ocean Ter.', '086'), codes)).toEqual({
			code: 'MUS',
			name: 'Chagos Archipelago'
		});
	});

	it('maps Western Sahara and the Siachen Glacier to no country', () => {
		expect(mapFeature(f('W. Sahara', '732'), codes)).toEqual({
			code: null,
			name: 'Western Sahara'
		});
		expect(mapFeature(f('Siachen Glacier'), codes)).toEqual({
			code: null,
			name: 'Siachen Glacier'
		});
	});

	it('maps the small areas of the detailed map (owner decision, 2026-11-28)', () => {
		const map = (/** @type {string} */ name) => mapFeature(f(name), codes);
		// Part of the shape of their country, as on the base map: a tap picks the same country at every zoom.
		for (const name of ['Akrotiri', 'Dhekelia', 'Cyprus U.N. Buffer Zone'])
			expect(map(name)).toEqual({ code: 'CYP' });
		expect(map('USNB Guantanamo Bay')).toEqual({ code: 'CUB' });
		expect(map('Baikonur')).toEqual({ code: 'KAZ' });
		// Territories.
		expect(map('Gibraltar')).toEqual({ code: 'GBR', name: 'Gibraltar' });
		expect(map('U.S. Minor Outlying Is.')).toEqual({
			code: 'USA',
			name: 'U.S. Minor Outlying Islands'
		});
		expect(map('Coral Sea Is.')).toEqual({ code: 'AUS', name: 'Coral Sea Islands' });
		expect(map('Clipperton I.')).toEqual({ code: 'FRA', name: 'Clipperton Island' });
		// Nobody can pick these.
		expect(map('Spratly Is.')).toEqual({ code: null, name: 'Spratly Islands' });
		expect(map('Scarborough Reef')).toEqual({ code: null, name: 'Scarborough Reef' });
		expect(map('Bajo Nuevo Bank')).toEqual({ code: null, name: 'Bajo Nuevo Bank' });
		expect(map('Serranilla Bank')).toEqual({ code: null, name: 'Serranilla Bank' });
	});

	it('fails on a feature with no mapping', () => {
		expect(() => mapFeature(f('Atlantis'), codes)).toThrow(
			'Map feature "Atlantis" (id none) has no mapping'
		);
		expect(() => mapFeature(f('Nowhere', '999'), codes)).toThrow(
			'Map feature "Nowhere" (id 999) has no mapping'
		);
	});
});
