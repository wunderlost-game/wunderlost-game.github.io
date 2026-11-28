import { describe, it, expect } from 'vitest';
import { categories, category } from './categories';

describe('category', () => {
	it('gives the chip label and the short label', () => {
		expect(category('food')).toEqual({ id: 'food', label: 'Food and drink', short: 'Food' });
		expect(category('landmarks').short).toBe('Landmarks');
	});

	it('gives the id as both labels for an unknown category', () => {
		expect(category('space')).toEqual({ id: 'space', label: 'space', short: 'space' });
	});

	it('has the 9 categories in the order of the content scripts', () => {
		expect(categories.map((c) => c.id)).toEqual([
			'food', 'animals', 'sports', 'nature', 'culture', 'landmarks', 'flags', 'music', 'tech'
		]);
		expect(category('music')).toEqual({ id: 'music', label: 'Music and film', short: 'Music' });
		expect(category('tech')).toEqual({ id: 'tech', label: 'Tech and industry', short: 'Tech' });
		expect(category('flags')).toEqual({ id: 'flags', label: 'Flags', short: 'Flags' });
	});
});
