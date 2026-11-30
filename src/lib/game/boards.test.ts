import { describe, expect, it } from 'vitest';
import { BOARD_MESSAGES, formatCode, friendLink, parseCode, readFriend, worldLine } from './boards';

describe('friend codes', () => {
	it('reads a code with small letters, spaces and a hyphen', () => {
		expect(parseCode(' k7qx-m2pa ')).toBe('K7QXM2PA');
	});

	it('refuses a character that codes do not use, a wrong length and no input', () => {
		expect(parseCode('K7QX-M2P0')).toBeNull();
		expect(parseCode('K7QXM2P')).toBeNull();
		expect(parseCode(null)).toBeNull();
	});

	it('shows a code in two groups of 4', () => {
		expect(formatCode('K7QXM2PA')).toBe('K7QX-M2PA');
	});

	it('makes a friend link and reads it again', () => {
		const link = friendLink('K7QXM2PA', 'https://wunderlost-game.github.io/');
		expect(link).toBe('https://wunderlost-game.github.io/?friend=K7QXM2PA');
		expect(readFriend(new URL(link).search)).toBe('K7QXM2PA');
		expect(readFriend('?tester=abc')).toBeNull();
	});
});

describe('worldLine', () => {
	it('gives the rank of a listed player, and the possible rank of the others', () => {
		expect(worldLine({ rank: 3, total: 245, status: 'listed' }, 40)).toBe('You are number 3 of 40.');
		expect(worldLine({ rank: 7, total: 100, status: 'no_name' }, 40)).toBe(
			'Choose a name to go on the world board. You would be number 7.'
		);
		expect(worldLine({ rank: 7, total: 100, status: 'off' }, 40)).toBe(
			'You are not on the world board. You would be number 7.'
		);
		expect(worldLine({ rank: 7, total: 100, status: 'new' }, 40)).toBe(
			'A new player goes on the world board from tomorrow. You would be number 7.'
		);
	});
});

describe('BOARD_MESSAGES', () => {
	it('has a text for each name and friend error', () => {
		for (const kind of ['bad_name', 'name_not_allowed', 'no_name', 'bad_code', 'too_many_friends'] as const) {
			expect(BOARD_MESSAGES[kind]).toMatch(/\.$/);
		}
	});
});
