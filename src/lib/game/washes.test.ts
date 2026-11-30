import { describe, it, expect } from 'vitest';
// @ts-expect-error: the project has no Node types, and Vitest gives a CSS import as empty text. The test runs in Node.
import { readFileSync } from 'node:fs';

/** The colour tokens of app.css. */
const css: string = readFileSync(new URL('../../app.css', import.meta.url), 'utf8');
const token = (name: string) => css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'))?.[1].toLowerCase();
/** The WCAG contrast of two colours. */
const luminance = (hex: string) => {
	const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
	const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
	return (x + 0.05) / (y + 0.05);
};
const GROUNDS = ['vellum', 'card', 'paper'];
const WASHES = ['pick', 'right', 'wrong'];

describe('the washes of the answers (owner picks "Map Washes" O and G, 2026-11-30)', () => {
	it('has the colours of the owner: ochre for a pick, sap green for a right pick, rose madder for a wrong pick', () => {
		expect(['pick-land', 'pick-seal', 'pick-text'].map(token)).toEqual(['#dcc283', '#9c7832', '#77591d']);
		expect(['right-land', 'right-seal', 'right-text'].map(token)).toEqual(['#a7b98c', '#5d7a4c', '#4a6340']);
		expect(['wrong-land', 'wrong-seal', 'wrong-text'].map(token)).toEqual(['#d3a091', '#9b4e3f', '#8a3c2f']);
	});

	it('gives each text colour at least 5.3:1 on vellum, card and paper', () => {
		for (const wash of WASHES)
			for (const ground of GROUNDS) expect(contrast(token(`${wash}-text`)!, token(ground)!), `${wash} text on ${ground}`).toBeGreaterThanOrEqual(5.3);
	});

	it('gives each seal at least 3:1 on vellum, so it shows on the map (the page seal #a8833a gave only 2.9:1)', () => {
		for (const wash of WASHES) expect(contrast(token(`${wash}-seal`)!, token('vellum')!), `${wash} seal`).toBeGreaterThanOrEqual(3);
	});

	it('writes right and wrong answers in the right and wrong text colours (also the marks on the home page)', () => {
		expect(css).toMatch(/\.ok \{\s*color: var\(--right-text\);/);
		expect(css).toMatch(/\.bad \{\s*color: var\(--wrong-text\);/);
	});
});
