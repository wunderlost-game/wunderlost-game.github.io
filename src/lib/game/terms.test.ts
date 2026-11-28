import { describe, it, expect } from 'vitest';
import { splitTerms } from './terms';

const bear = { term: 'sun bear', definition: 'A small bear.' };
const quokka = { term: 'quokka', definition: 'A small animal.' };

describe('splitTerms', () => {
	it('gives the prompt as one text part when it has no terms', () => {
		expect(splitTerms('Pick countries', [])).toEqual([{ text: 'Pick countries' }]);
	});

	it('marks the first place of each term, in the order of the prompt', () => {
		expect(splitTerms('Pick countries with a quokka or a sun bear', [bear, quokka])).toEqual([
			{ text: 'Pick countries with a ' },
			{ text: 'quokka', definition: 'A small animal.' },
			{ text: ' or a ' },
			{ text: 'sun bear', definition: 'A small bear.' }
		]);
		expect(splitTerms('sun bear, sun bear', [bear])).toEqual([
			{ text: 'sun bear', definition: 'A small bear.' },
			{ text: ', sun bear' }
		]);
	});

	it('skips a term that is not in the prompt or that overlaps an earlier term', () => {
		const sun = { term: 'sun', definition: 'A star.' };
		expect(splitTerms('Pick a sun bear', [bear, sun, quokka])).toEqual([
			{ text: 'Pick a ' },
			{ text: 'sun bear', definition: 'A small bear.' }
		]);
	});
});
