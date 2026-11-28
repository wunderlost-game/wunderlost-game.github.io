import data from '../../../content/categories.json';

export type Category = { id: string; label: string; short: string };

/** The categories, from content/categories.json. The content scripts read the same file. */
export const categories: readonly Category[] = data;

const byId = new Map(categories.map((c) => [c.id, c]));

/** The category with this id. An unknown id gives its own id as both labels. */
export function category(id: string): Category {
	return byId.get(id) ?? { id, label: id, short: id };
}
