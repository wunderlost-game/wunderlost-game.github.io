import { describe, it, expect } from 'vitest';
import { validateContent, validateQuestions, validateSchedule } from './validate.js';

const codes = new Set(['FRA', 'DEU', 'ITA', 'ESP', 'PRT', 'GBR']);

/** @param {Partial<import('./validate.js').Question>} [changes] */
function question(changes = {}) {
	return {
		id: 'food-test',
		category: 'food',
		difficulty: 1,
		prompt: 'Pick countries that test the check',
		answers: ['FRA', 'DEU', 'ITA', 'ESP'],
		note: '',
		source: 'https://example.org/source',
		asOf: '2026-11-27',
		status: 'draft',
		...changes
	};
}

describe('validateQuestions', () => {
	it('accepts a valid question', () => {
		expect(validateQuestions([question()], codes)).toEqual([]);
	});

	it('rejects fewer than 4 or more than 20 answers', () => {
		const many = Array.from({ length: 21 }, (_, i) => `C${i}`);
		expect(validateQuestions([question({ answers: ['FRA', 'DEU', 'ITA'] })], codes)).toEqual([
			'food-test: needs 4 to 20 answers, has 3'
		]);
		expect(validateQuestions([question({ answers: many })], new Set(many))).toEqual([
			'food-test: needs 4 to 20 answers, has 21'
		]);
	});

	it('rejects an answer that is not a country code', () => {
		expect(validateQuestions([question({ answers: ['FRA', 'DEU', 'ITA', 'XXX'] })], codes)).toEqual([
			'food-test: answer XXX is not a country code'
		]);
	});

	it('rejects an answer that appears twice', () => {
		expect(
			validateQuestions([question({ answers: ['FRA', 'DEU', 'ITA', 'ESP', 'FRA'] })], codes)
		).toEqual(['food-test: answer FRA appears twice']);
	});

	it('rejects a source that is missing or not an http or https link', () => {
		expect(validateQuestions([question({ source: '' })], codes)).toEqual([
			'food-test: source must be an http or https link'
		]);
		expect(validateQuestions([question({ source: 'example.org' })], codes)).toEqual([
			'food-test: source must be an http or https link'
		]);
	});

	it('rejects a missing id, and an id or a prompt that is not unique', () => {
		expect(validateQuestions([question({ id: '' })], codes)).toEqual(['(no id): id is missing']);
		const first = question({ id: 'food-a', prompt: 'Same prompt' });
		expect(validateQuestions([first, question({ id: 'food-a', prompt: 'Other' })], codes)).toEqual([
			'food-a: id is not unique'
		]);
		expect(validateQuestions([first, question({ id: 'food-b', prompt: 'same PROMPT ' })], codes)).toEqual([
			'food-b: prompt is not unique'
		]);
	});

	it('rejects a category or a difficulty that is not valid', () => {
		expect(validateQuestions([question({ category: 'space' })], codes)).toEqual([
			'food-test: category space is not valid'
		]);
		expect(validateQuestions([question({ difficulty: 4 })], codes)).toEqual([
			'food-test: difficulty must be 1, 2 or 3'
		]);
		expect(validateQuestions([question({ difficulty: '1' })], codes)).toEqual([
			'food-test: difficulty must be 1, 2 or 3'
		]);
	});

	it('rejects a status that is not draft or approved', () => {
		expect(validateQuestions([question({ status: 'aproved' })], codes)).toEqual([
			'food-test: status must be draft or approved'
		]);
	});

	it('rejects a missing prompt', () => {
		expect(validateQuestions([question({ prompt: ' ' })], codes)).toEqual([
			'food-test: prompt is missing'
		]);
	});

	it('rejects answers that are not a list', () => {
		expect(validateQuestions([question({ answers: 'FRA' })], codes)).toEqual([
			'food-test: answers must be a list'
		]);
	});

	it('rejects an approved question about how country names are spelled', () => {
		const message = 'food-test: the map and the search box show country names, so the question gives its answers';
		for (const prompt of [
			'Pick countries with a name that ends in -stan',
			"Pick countries whose English short name ends in -land",
			'Pick countries whose name starts with the letter M'
		]) {
			expect(validateQuestions([question({ prompt, status: 'approved' })], codes)).toEqual([message]);
			expect(validateQuestions([question({ prompt })], codes)).toEqual([]);
		}
		const listing = question({ prompt: "Pick countries named in UNESCO's couscous heritage list", status: 'approved' });
		expect(validateQuestions([listing], codes)).toEqual([]);
	});

	it('rejects an approved question that breaks the STE limits', () => {
		const words = (n) => Array.from({ length: n }, (_, i) => `w${i}`).join(' ');
		const check = (changes) => validateQuestions([question({ status: 'approved', ...changes })], codes);

		expect(check({ prompt: `Pick countries ${words(18)}` })).toEqual([]);
		expect(check({ prompt: `Pick countries ${words(19)}` })).toEqual([
			'food-test: the prompt has 21 words, and STE allows at most 20 in an instruction'
		]);
		expect(check({ note: `${words(25)}. Short one.` })).toEqual([]);
		expect(check({ note: `Short one. ${words(26)}.` })).toEqual([
			'food-test: a note sentence has 26 words, and STE allows at most 25: "w0 w1 w2 w3 w4 w5 …"'
		]);
		expect(check({ note: 'The UNESCO listing names them.' })).toEqual([
			'food-test: "listing" is an -ing form, and STE allows it only in names'
		]);
		// Names, and words that only end in "ing", are not -ing forms.
		expect(check({ note: 'Peking duck and Kunming count. During the reign of a king, the pound sterling was used. The tallest building is in Dubai.' })).toEqual([]);
		// An official name in quotes keeps its words.
		expect(check({ note: 'UNESCO lists "Flatbread making and sharing culture" and “Arabic coffee, a symbol of giving”.' })).toEqual([]);
		// Drafts are not checked yet.
		expect(validateQuestions([question({ prompt: `Pick countries ${words(19)}`, note: 'A listing.' })], codes)).toEqual([]);
	});
});

describe('validateQuestions terms', () => {
	const names = ['France', 'Germany', 'Holland'];
	const check = (terms) => validateQuestions([question({ prompt: 'Pick countries with a sun bear or a quokka', terms })], codes, names);

	it('accepts no terms, or terms in the prompt with a short definition', () => {
		expect(validateQuestions([question()], codes, names)).toEqual([]);
		expect(check([{ term: 'sun bear', definition: 'A small bear with a pale mark on its chest. It lives in tropical forests.' }])).toEqual([]);
	});

	it('rejects terms that are not valid', () => {
		expect(check('sun bear')).toEqual(['food-test: terms must be a list']);
		expect(check([null, 'quokka'])).toEqual([
			'food-test: each term must be an object with a term and a definition',
			'food-test: each term must be an object with a term and a definition'
		]);
		expect(check([{ term: 'Quokka', definition: 'A small animal.' }])).toEqual(['food-test: term "Quokka" is not in the prompt']);
		expect(check([{ term: 'quokka', definition: '' }])).toEqual(['food-test: term "quokka" needs a definition']);
		expect(check(Array.from({ length: 5 }, () => ({ term: 'quokka', definition: 'A small animal.' })))).toEqual([
			'food-test: a question has at most 4 terms'
		]);
		expect(check([{ term: 'quokka', definition: 'One. Two. Three.' }])).toEqual([
			'food-test: the definition of "quokka" has more than 2 sentences'
		]);
		const long = Array.from({ length: 26 }, () => 'word').join(' ');
		expect(check([{ term: 'quokka', definition: `${long}.` }])).toEqual([
			'food-test: the definition of "quokka" has a sentence of more than 25 words'
		]);
	});

	it('rejects a definition that names a country, because it can give an answer away', () => {
		expect(check([{ term: 'quokka', definition: 'A small animal that people in holland like.' }])).toEqual([
			'food-test: the definition of "quokka" names a country (Holland), so it can give an answer away'
		]);
		// A country name inside a longer word is not a country.
		expect(check([{ term: 'quokka', definition: 'A small animal of the Francesca river.' }])).toEqual([]);
	});

	it('matches an alias in capitals only in capitals, so "car" is not CAR', () => {
		const withCar = (definition) =>
			validateQuestions([question({ prompt: 'Pick countries with a quokka', terms: [{ term: 'quokka', definition }] })], codes, ['CAR']);
		expect(withCar('An animal as small as a car.')).toEqual([]);
		expect(withCar('An animal of CAR.')).toEqual([
			'food-test: the definition of "quokka" names a country (CAR), so it can give an answer away'
		]);
	});
});

describe('validateSchedule', () => {
	/** A switch date S far in the future: every day has 3 questions. */
	const LATER = '2100-01-01';
	const questions = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8'].map((id) =>
		question({ id, prompt: id, status: 'approved' })
	);
	/** @param {Partial<import('./schedule.js').Day>} [changes] */
	const day = (changes = {}) => ({ date: '2026-11-01', number: 1, questions: ['q1', 'q2', 'q3'], ...changes });
	const day2 = day({ date: '2026-11-02', number: 2, questions: ['q4', 'q5', 'q6'] });

	it('accepts a valid schedule', () => {
		expect(validateSchedule([day(), day2], questions)).toEqual([]);
	});

	it('rejects a day before S that does not have 3 questions, and a day from S on that does not have 5', () => {
		expect(validateSchedule([day({ questions: ['q1', 'q2'] })], questions)).toEqual([
			'2026-11-01: needs 3 questions, has 2'
		]);
		const five = { ...day2, questions: ['q4', 'q5', 'q6', 'q7', 'q8'] };
		expect(validateSchedule([day(), five], questions, '2026-11-02')).toEqual([]);
		expect(validateSchedule([day(), day2], questions, '2026-11-02')).toEqual(['2026-11-02: needs 5 questions, has 3']);
		expect(validateSchedule([day(), five], questions, '2026-11-03')).toEqual(['2026-11-02: needs 3 questions, has 5']);
	});

	it('rejects a question that does not exist or is not approved', () => {
		const withDraft = [...questions, question({ id: 'q7', prompt: 'q7', status: 'draft' })];
		expect(validateSchedule([day({ questions: ['q1', 'q2', 'q9'] })], questions)).toEqual([
			'2026-11-01: question q9 does not exist'
		]);
		expect(validateSchedule([day({ questions: ['q1', 'q2', 'q7'] })], withDraft)).toEqual([
			'2026-11-01: question q7 is not approved'
		]);
	});

	it('rejects a question that comes back less than 92 days after its last day', () => {
		const back = (/** @type {string} */ date) => ({ date, number: 2, questions: ['q4', 'q5', 'q1'] });
		const message = 'question q1 comes back too soon: its last day was 2026-11-01, and a question must wait 92 days';
		expect(validateSchedule([day(), back('2026-11-02')], questions)).toEqual([`2026-11-02: ${message}`]);
		expect(validateSchedule([day(), back('2027-01-31')], questions, LATER)).toEqual([`2027-01-31: ${message}`]);
		expect(validateSchedule([day(), back('2027-02-01')], questions, LATER)).toEqual([]);
		expect(validateSchedule([day({ questions: ['q1', 'q2', 'q1'] })], questions)).toEqual([`2026-11-01: ${message}`]);
	});

	it('rejects a date or a number that is not valid or is used twice', () => {
		expect(validateSchedule([day({ date: '1 Dec' })], questions)).toEqual(['1 Dec: date must be YYYY-MM-DD']);
		expect(validateSchedule([day({ number: 0 })], questions)).toEqual([
			'2026-11-01: number must be a whole number above 0'
		]);
		expect(validateSchedule([day(), { ...day2, date: '2026-11-01' }], questions)).toEqual([
			'2026-11-01: date is used twice'
		]);
		expect(validateSchedule([day(), { ...day2, number: 1 }], questions)).toEqual([
			'2026-11-02: number 1 is used twice'
		]);
	});
});

describe('validateContent', () => {
	it('checks the questions and the schedule', () => {
		const content = {
			countries: [{ code: 'FRA', name: 'France', aliases: [] }],
			questions: [question({ answers: ['FRA'] })],
			schedule: [{ date: '2026-11-01', number: 1, questions: ['food-test', 'x', 'y'] }]
		};
		expect(validateContent(content)).toEqual([
			'food-test: needs 4 to 20 answers, has 1',
			'2026-11-01: question food-test is not approved',
			'2026-11-01: question x does not exist',
			'2026-11-01: question y does not exist'
		]);
	});
});
