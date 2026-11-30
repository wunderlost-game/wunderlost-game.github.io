// Font fix 3 (owner OK, 2026-11-30): no loaded font has ✓ or ✗, so the marks are SVG pen strokes. Screen readers get text.
import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import Mark from './Mark.svelte';
import Logbook from './end/Logbook.svelte';
import HowToPlay from '../../routes/how-to-play/+page.svelte';
import type { LogEntry } from '#lib/game/end';

const svgs = (html: string) => html.match(/<svg[\s\S]*?<\/svg>/g) ?? [];

describe('Mark', () => {
	it('draws a check for a correct pick and a cross for a wrong pick, as pen strokes in the text colour', () => {
		const [check = ''] = svgs(render(Mark, { props: { ok: true } }).body);
		const [cross = ''] = svgs(render(Mark, { props: { ok: false } }).body);
		for (const svg of [check, cross]) {
			expect(svg).toContain('aria-hidden="true"');
			expect(svg).toContain('stroke="currentColor"');
			expect(svg).toContain('fill="none"');
			expect(svg).toContain('stroke-linecap="round"');
		}
		expect(check.match(/<path/g)).toHaveLength(1);
		expect(cross.match(/<path/g)).toHaveLength(2);
	});
});

describe('the logbook', () => {
	const entry: LogEntry = {
		numeral: 'I',
		label: 'Food',
		prompt: 'Pick the home countries of Pozole',
		multiplier: '',
		score: 5,
		picks: [
			{ code: 'MEX', name: 'Mexico', correct: true },
			{ code: 'DEU', name: 'Germany', correct: false }
		],
		missed: [],
		lost: false,
		note: ''
	};
	const html = render(Logbook, { props: { entries: [entry] } }).body;

	it('shows SVG marks, not the characters ✓ and ✗', () => {
		expect(html).not.toMatch(/[✓✗]/);
		expect(svgs(html)).toHaveLength(4);
	});

	it('says "Correct:" or "Wrong:" before each pick in the pick list', () => {
		const list = html.slice(html.indexOf('aria-label="Your picks"'));
		expect(list).toMatch(/<span class="sr-only">Correct:<\/span>[\s\S]*Mexico/);
		expect(list).toMatch(/<span class="sr-only">Wrong:<\/span>[\s\S]*Germany/);
	});
});

describe('How to play', () => {
	const html = render(HowToPlay).body;
	const body = html.slice(html.indexOf('<tbody'), html.indexOf('</tbody>'));

	it('shows the marks of the example as SVG, and says them to a screen reader', () => {
		expect(body).not.toMatch(/[✓✗]/);
		expect(svgs(body)).toHaveLength(14);
		const said = [...body.matchAll(/<span class="sr-only">([^<]*)<\/span>/g)].map((m) => m[1]);
		expect(said).toEqual(['correct, correct, wrong', 'correct, correct, correct', 'correct, correct, correct, correct', 'correct, correct, correct, wrong']);
	});
});
