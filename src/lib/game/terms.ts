export type Term = { term: string; definition: string };
export type PromptPart = { text: string; definition?: string };

/** Splits a prompt into parts. The first place of each term carries its definition. */
export function splitTerms(text: string, terms: Term[]): PromptPart[] {
	const marks = terms
		.map((t) => ({ ...t, at: t.term ? text.indexOf(t.term) : -1 }))
		.filter((t) => t.at >= 0)
		.sort((a, b) => a.at - b.at);
	const parts: PromptPart[] = [];
	let end = 0;
	for (const { term, definition, at } of marks) {
		if (at < end) continue; // It overlaps an earlier term.
		if (at > end) parts.push({ text: text.slice(end, at) });
		parts.push({ text: term, definition });
		end = at + term.length;
	}
	if (end < text.length || !parts.length) parts.push({ text: text.slice(end) });
	return parts;
}
