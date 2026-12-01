// The "Did you know?" note as a list (owner pick N2 on the page note-reading.html, 2026-11-30): the first sentence is the
// lead, and each other fact is one line. The rules are groupsOf and render of that page.

/** A sentence that starts with one of these words belongs to the sentence before it. */
const FOLLOW = /^(It|Its|They|Their|Them|He|His|She|Her|This|These|That|Those|Both|Each|So|But|Then)\b/;
const SOURCE = /^Sources?:/;

/**
 * The parts of a note: the lead, the lines of the list and the "Source: …" sentences (they go to the source line). A sentence
 * ends at . ! or ? before a capital, a figure, a quote or a bracket, but not at "No." before a number ("No. 1" in 2 notes).
 * A line has at most 2 sentences.
 */
export function noteParts(note: string): { lead: string; lines: string[]; sources: string[] } {
	const all = note
		.split(/(?<=[.!?])\s+(?=["“(A-ZÀ-Ý]|(?<!\bNo\.\s+)[0-9])/)
		.map((s) => s.trim())
		.filter(Boolean);
	const groups: string[][] = [];
	for (const s of all.filter((s) => !SOURCE.test(s))) {
		const last = groups.at(-1);
		if (last && last.length < 2 && FOLLOW.test(s)) last.push(s);
		else groups.push([s]);
	}
	const [lead = '', ...lines] = groups.map((g) => g.join(' '));
	return { lead, lines, sources: all.filter((s) => SOURCE.test(s)) };
}
