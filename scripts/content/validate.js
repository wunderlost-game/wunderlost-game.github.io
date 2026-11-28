import { readFileSync } from 'node:fs';
import { FIVE_QUESTIONS_FROM, REUSE_AFTER_DAYS, levelsFor } from './rules.js';
/**
 * @typedef {{ id: string, category: string, difficulty: number, prompt: string, answers: string[],
 *   note: string, source: string, asOf: string, status: string, terms?: { term: string, definition: string }[] }} Question
 */

/** The category ids, from content/categories.json. The app reads the same file. */
export const CATEGORIES = JSON.parse(
	readFileSync(new URL('../../content/categories.json', import.meta.url), 'utf8')
).map((/** @type {{ id: string }} */ c) => c.id);

/**
 * Applies the rejection rules of spec section 7.
 * @param {Question[]} questions
 * @param {Set<string>} countryCodes
 * @returns {string[]} One message for each problem. Empty when all questions pass.
 */
export function validateQuestions(questions, countryCodes, countryNames = []) {
	/** @type {string[]} */
	const errors = [];
	const ids = new Set();
	const prompts = new Set();
	for (const q of questions) {
		const name = q.id || '(no id)';
		const fail = (/** @type {string} */ message) => errors.push(`${name}: ${message}`);
		if (!q.id) fail('id is missing');
		else if (ids.has(q.id)) fail('id is not unique');
		ids.add(q.id);
		const prompt = String(q.prompt ?? '').trim().toLowerCase();
		if (!prompt) fail('prompt is missing');
		else if (prompts.has(prompt)) fail('prompt is not unique');
		prompts.add(prompt);
		if (!CATEGORIES.includes(q.category)) fail(`category ${q.category} is not valid`);
		if (![1, 2, 3].includes(q.difficulty)) fail('difficulty must be 1, 2 or 3');
		if (!['draft', 'approved'].includes(q.status)) fail('status must be draft or approved');
		// A tap on the map and the search box show the names, so a question about their letters is too easy.
		if (q.status === 'approved' && /\bnames?\b.*\b(?:ends?|starts?|begins?|contains?)\b|\bletters?\b|\bspel(?:led|t|ling)\b/.test(prompt))
			fail('the map and the search box show country names, so the question gives its answers');
		if (q.status === 'approved') for (const problem of steProblems(q)) fail(problem);
		for (const problem of termProblems(q, countryNames)) fail(problem);
		if (!/^https?:\/\/\S+$/.test(q.source ?? '')) fail('source must be an http or https link');
		if (!Array.isArray(q.answers)) {
			fail('answers must be a list');
			continue;
		}
		const answers = q.answers;
		if (answers.length < 4 || answers.length > 20) fail(`needs 4 to 20 answers, has ${answers.length}`);
		const seen = new Set();
		for (const code of answers) {
			if (!countryCodes.has(code)) fail(`answer ${code} is not a country code`);
			if (seen.has(code)) fail(`answer ${code} appears twice`);
			seen.add(code);
		}
	}
	return errors;
}

/** Lower-case words that end in "ing" but are not -ing forms. Names start with a capital, so they pass. */
const NOT_ING_FORMS = new Set(['during', 'thing', 'things', 'king', 'kings', 'ring', 'rings', 'spring', 'springs', 'string', 'wing', 'wings', 'sterling', 'building', 'buildings']);

/**
 * The parts of the ASD-STE100 rule that a script can check: sentence length and -ing forms.
 * @param {Question} q
 * @returns {string[]}
 */
function steProblems(q) {
	const problems = [];
	const count = (/** @type {string} */ text) => text.split(/\s+/).filter(Boolean).length;
	const promptWords = count(String(q.prompt ?? ''));
	if (promptWords > 20) problems.push(`the prompt has ${promptWords} words, and STE allows at most 20 in an instruction`);
	for (const sentence of String(q.note ?? '').split(/(?<=[.!?])\s+/)) {
		const n = count(sentence);
		if (n > 25) {
			const start = sentence.split(/\s+/).slice(0, 6).join(' ');
			problems.push(`a note sentence has ${n} words, and STE allows at most 25: "${start} …"`);
		}
	}
	// An official name goes in quotes and keeps its own words.
	const text = `${q.prompt ?? ''} ${q.note ?? ''}`.replace(/"[^"]*"|“[^”]*”/g, ' ');
	for (const word of new Set(text.match(/(?<![\p{L}-])[a-z][a-z-]*ing\b/gu) ?? [])) {
		if (!NOT_ING_FORMS.has(word)) problems.push(`"${word}" is an -ing form, and STE allows it only in names`);
	}
	return problems;
}

/**
 * The terms that the game explains with a tap. A definition must not give an answer away.
 * @param {Question} q
 * @param {string[]} countryNames The names and other names of the countries.
 * @returns {string[]}
 */
function termProblems(q, countryNames) {
	const terms = q.terms ?? [];
	if (!Array.isArray(terms)) return ['terms must be a list'];
	const problems = [];
	if (terms.length > 4) problems.push('a question has at most 4 terms');
	for (const t of terms.slice(0, 4)) {
		if (!t || typeof t !== 'object') {
			problems.push('each term must be an object with a term and a definition');
			continue;
		}
		const { term, definition } = t;
		if (!term || !String(q.prompt ?? '').includes(term)) problems.push(`term "${term}" is not in the prompt`);
		const sentences = String(definition ?? '').split(/(?<=[.!?])\s+/).filter(Boolean);
		if (!sentences.length) problems.push(`term "${term}" needs a definition`);
		if (sentences.length > 2) problems.push(`the definition of "${term}" has more than 2 sentences`);
		if (sentences.some((s) => s.split(/\s+/).filter(Boolean).length > 25))
			problems.push(`the definition of "${term}" has a sentence of more than 25 words`);
		// shortcut: only country names and aliases, not demonyms or cities; the review agents check those by hand.
		// An alias in capitals (CAR, UAE) is an abbreviation: "car" is a common word.
		const named = countryNames.find((name) =>
			new RegExp(`(?<!\\p{L})${escape(name)}(?!\\p{L})`, name === name.toUpperCase() ? 'u' : 'iu').test(definition ?? '')
		);
		if (named) problems.push(`the definition of "${term}" names a country (${named}), so it can give an answer away`);
	}
	return problems;
}

/** @param {string} text */
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Checks content/schedule.json against the questions.
 * @param {import('./schedule.js').Day[]} schedule
 * @param {Question[]} questions
 * @param {string} [fiveFrom] S, the first day with 5 questions.
 * @returns {string[]} One message for each problem. Empty when the schedule passes.
 */
export function validateSchedule(schedule, questions, fiveFrom = FIVE_QUESTIONS_FROM) {
	/** @type {string[]} */
	const errors = [];
	const byId = new Map(questions.map((q) => [q.id, q]));
	const dates = new Set();
	const numbers = new Set();
	/** @type {Map<string, string>} The last date of each question. */
	const lastDate = new Map();
	for (const day of schedule) {
		const fail = (/** @type {string} */ message) => errors.push(`${day.date}: ${message}`);
		if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date)) fail('date must be YYYY-MM-DD');
		else if (dates.has(day.date)) fail('date is used twice');
		dates.add(day.date);
		if (!Number.isInteger(day.number) || day.number < 1) fail('number must be a whole number above 0');
		else if (numbers.has(day.number)) fail(`number ${day.number} is used twice`);
		numbers.add(day.number);
		const ids = Array.isArray(day.questions) ? day.questions : [];
		const count = levelsFor(day.date, fiveFrom).length;
		if (ids.length !== count) fail(`needs ${count} questions, has ${ids.length}`);
		for (const id of ids) {
			const q = byId.get(id);
			if (!q) fail(`question ${id} does not exist`);
			else if (q.status !== 'approved') fail(`question ${id} is not approved`);
			const last = lastDate.get(id);
			if (last && (Date.parse(day.date) - Date.parse(last)) / 86_400_000 < REUSE_AFTER_DAYS) {
				fail(`question ${id} comes back too soon: its last day was ${last}, and a question must wait ${REUSE_AFTER_DAYS} days`);
			}
			lastDate.set(id, day.date);
		}
	}
	return errors;
}

/**
 * All content rules: the questions and the schedule.
 * @param {{ countries: { code: string }[], questions: Question[], schedule: import('./schedule.js').Day[] }} content
 * @returns {string[]}
 */
export function validateContent({ countries, questions, schedule }) {
	return [
		...validateQuestions(
			questions,
			new Set(countries.map((c) => c.code)),
			countries.flatMap((c) => [c.name, ...(c.aliases ?? [])])
		),
		...validateSchedule(schedule, questions)
	];
}
