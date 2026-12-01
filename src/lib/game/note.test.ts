import { describe, it, expect } from 'vitest';
import { noteParts } from './note';

// Two real notes from content/questions (animals-polar-bear-range and landmarks-napoleon-battles), copied on 2026-11-30.
const POLAR =
	"Wild polar bears live in five range states. The United States population is in Alaska. Norway's population is on Svalbard. Denmark's population is in Greenland. Greenland counts as Denmark. Russia and Canada are the other two range states. Other Arctic countries (Iceland, Sweden, Finland) have no resident population.";
const NAPOLEON =
	'Napoleon commanded in person in all these countries. France counts for his 1814 battles, such as Montmirail. Italy counts for Marengo and Rivoli. Austria counts for Wagram. Germany counts for Jena and Leipzig. The Czech Republic counts for Austerlitz. Poland counts for the 1813 fight at Löwenberg, now Lwówek Śląski. Spain counts for Somosierra. Belgium counts for Ligny and Waterloo. Russia counts for Borodino, and for Eylau and Friedland, which are now in the Kaliningrad region. Belarus counts for the Berezina. The near misses follow. At Toulon, he led only the artillery, but France counts for other battles. In Poland, one of his marshals fought at Pułtusk, but Poland counts for Löwenberg. Malta counts, but it is arguable. He commanded the 1798 invasion from his flagship. His generals led the troops ashore. He came ashore only after the surrender. He fought no battle in Lithuania, Slovakia or Hungary. His stepson Eugène led the battle of Raab in Hungary. His battles in Egypt and Israel do not count, because those countries are not in Europe.';

describe('noteParts: the note as a lead sentence and a list of facts (owner pick N2, 2026-11-30)', () => {
	it('the polar bear note: the first sentence is the lead, each other sentence is one line', () => {
		const { lead, lines, sources } = noteParts(POLAR);
		expect(lead).toBe('Wild polar bears live in five range states.');
		expect(lines).toEqual([
			'The United States population is in Alaska.',
			"Norway's population is on Svalbard.",
			"Denmark's population is in Greenland.",
			'Greenland counts as Denmark.',
			'Russia and Canada are the other two range states.',
			'Other Arctic countries (Iceland, Sweden, Finland) have no resident population.'
		]);
		expect(sources).toEqual([]);
	});

	it('the Napoleon note: 1 lead and 17 lines; a sentence that starts with He or His joins the one before, 2 at most', () => {
		const { lead, lines } = noteParts(NAPOLEON);
		expect(lead).toBe('Napoleon commanded in person in all these countries.');
		expect(lines).toHaveLength(17);
		expect(lines.slice(13)).toEqual([
			'Malta counts, but it is arguable. He commanded the 1798 invasion from his flagship.',
			'His generals led the troops ashore. He came ashore only after the surrender.',
			'He fought no battle in Lithuania, Slovakia or Hungary. His stepson Eugène led the battle of Raab in Hungary.',
			'His battles in Egypt and Israel do not count, because those countries are not in Europe.'
		]);
	});

	it('each word of the list joins the sentence before; a word inside a longer word does not', () => {
		const words = ['It', 'Its', 'They', 'Their', 'Them', 'He', 'His', 'She', 'Her', 'This', 'These', 'That', 'Those', 'Both', 'Each', 'So', 'But', 'Then'];
		for (const w of words) expect(noteParts(`Lead. One. ${w} two.`).lines).toEqual([`One. ${w} two.`]);
		expect(noteParts('Lead. One. Italy two. Heat three.').lines).toEqual(['One.', 'Italy two.', 'Heat three.']);
	});

	it('the lead can take a second sentence too', () => {
		expect(noteParts('Lead. It goes on. Next.')).toEqual({ lead: 'Lead. It goes on.', lines: ['Next.'], sources: [] });
	});

	it('a sentence that starts with "Source:" or "Sources:" goes to the source line', () => {
		expect(noteParts('Lead. One. Source: The World Factbook. Two. Sources: A, B.')).toEqual({
			lead: 'Lead.',
			lines: ['One.', 'Two.'],
			sources: ['Source: The World Factbook.', 'Sources: A, B.']
		});
	});

	it('splits after . ! or ? before a capital, a figure, a quote or a bracket, and not inside a sentence', () => {
		expect(noteParts('Lead! “Quoted,” she said. (In brackets) one more. 1990 was the year? Ébène. e.g. this stays.').lines).toEqual([
			'“Quoted,” she said.',
			'(In brackets) one more.',
			'1990 was the year?',
			'Ébène. e.g. this stays.'
		]);
	});

	it('"No." before a number does not end a sentence (2 of the 891 notes, 2026-11-30)', () => {
		expect(noteParts('Lead. The question counts each No. 1 restaurant. News reports confirm the 2026 No. 1. Next.').lines).toEqual([
			'The question counts each No. 1 restaurant.',
			'News reports confirm the 2026 No. 1.',
			'Next.'
		]);
		expect(noteParts('Lead. One said No. Two ended.').lines).toEqual(['One said No.', 'Two ended.']);
	});

	it('a note of one sentence has no list; an empty note has nothing', () => {
		expect(noteParts('Only one.')).toEqual({ lead: 'Only one.', lines: [], sources: [] });
		expect(noteParts('')).toEqual({ lead: '', lines: [], sources: [] });
		expect(noteParts('  Spaces  round.  ')).toEqual({ lead: 'Spaces  round.', lines: [], sources: [] });
	});
});
