import type { GameErrorKind, WorldMe } from '#lib/api/types';

/** The localStorage key of a friend code from a friend link. The score screen offers to add that friend. */
export const FRIEND_KEY = 'wunderlost-friend';

/** 8 characters with no 0, O, 1 or I, as private.new_code makes them. */
const CODE = /^[A-HJ-NP-Z2-9]{8}$/;

/** A friend code from what the player typed or a link gave: " k7qx-m2pa " is "K7QXM2PA". Null: not a code. */
export function parseCode(input: string | null | undefined): string | null {
	const code = (input ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
	return CODE.test(code) ? code : null;
}

/** "K7QXM2PA" is shown as "K7QX-M2PA". */
export function formatCode(code: string): string {
	return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** The link that adds a friend: the home page with ?friend=CODE. */
export function friendLink(code: string, home: string): string {
	const url = new URL(home);
	url.searchParams.set('friend', code);
	return url.href;
}

/** The friend code in the query of an address (location.search), or null. */
export function readFriend(search: string): string | null {
	return parseCode(new URLSearchParams(search).get('friend'));
}

/** The line under the world board. */
export function worldLine(me: WorldMe, listed: number): string {
	switch (me.status) {
		case 'listed':
			return `You are number ${me.rank} of ${listed}.`;
		case 'no_name':
			return `Choose a name to go on the world board. You would be number ${me.rank}.`;
		case 'off':
			return `You are not on the world board. You would be number ${me.rank}.`;
		case 'new':
			return `A new player goes on the world board from tomorrow. You would be number ${me.rank}.`;
	}
}

/** The messages of the name and friend errors. For other errors, use MESSAGES.offline of play.ts. */
export const BOARD_MESSAGES: Partial<Record<GameErrorKind, string>> = {
	bad_name: 'Use 3 to 24 letters. You can also use spaces, hyphens and apostrophes.',
	name_not_allowed: 'You cannot use this name. Choose a different name.',
	no_name: 'Choose a name first.',
	bad_code: 'This friend code is not correct.',
	too_many_friends: 'A player can have 50 friends. One of you has 50 friends.'
};
