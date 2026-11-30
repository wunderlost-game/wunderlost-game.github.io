import { describe, it, expect } from 'vitest';
import { gameApi, practiceApi, toGameError, type RpcClient } from './game';
import { GameError } from './types';

type Result = { data: unknown; error: { message: string } | null };

/** A client that records each call and gives the same result every time. */
function fakeClient(result: Result | Error) {
	const calls: [string, Record<string, unknown> | undefined][] = [];
	const client: RpcClient = {
		rpc(fn, args) {
			calls.push([fn, args]);
			return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
		}
	};
	return { client, calls };
}

describe('gameApi', () => {
	it('calls get_end_screen with no arguments and gives its data, or null', async () => {
		const end = { score: 100, players: 3, below: 1, average: 92, best: 200, bands: [], days: [], tomorrow: [] };
		const { client, calls } = fakeClient({ data: end, error: null });
		expect(await gameApi(client).getEndScreen()).toEqual(end);
		expect(calls).toEqual([['get_end_screen', undefined]]);
		expect(await gameApi(fakeClient({ data: null, error: null }).client).getEndScreen()).toBeNull();
	});

	it('calls get_puzzle with no arguments and gives its data', async () => {
		const puzzle = { date: '2026-11-28', number: 1, questions: [] };
		const { client, calls } = fakeClient({ data: puzzle, error: null });
		expect(await gameApi(client).getPuzzle()).toEqual(puzzle);
		expect(calls).toEqual([['get_puzzle', undefined]]);
	});

	it('sends the date of a past day to get_puzzle', async () => {
		const { client, calls } = fakeClient({ data: null, error: null });
		await gameApi(client).getPuzzle('2026-11-28');
		expect(calls).toEqual([['get_puzzle', { p_date: '2026-11-28' }]]);
	});

	it('calls get_my_month with a date in the month and gives its data', async () => {
		const month = { first: '2026-11-28', days: [{ date: '2026-11-28', number: 1, score: 120 }] };
		const { client, calls } = fakeClient({ data: month, error: null });
		expect(await gameApi(client).getMyMonth('2026-11-01')).toEqual(month);
		expect(calls).toEqual([['get_my_month', { p_month: '2026-11-01' }]]);
	});

	it('sends the picks of one question to submit_picks', async () => {
		const { client, calls } = fakeClient({ data: { score: 100 }, error: null });
		await gameApi(client).submitPicks('2026-11-28', 2, ['FRA', 'DEU']);
		expect(calls).toEqual([
			['submit_picks', { p_date: '2026-11-28', p_question: 2, p_picks: ['FRA', 'DEU'] }]
		]);
	});

	it('turns a game error name into a GameError of that kind', async () => {
		const { client } = fakeClient({ data: null, error: { message: 'already_submitted' } });
		await expect(gameApi(client).submitPicks('2026-11-28', 1, ['FRA'])).rejects.toMatchObject({
			name: 'GameError',
			kind: 'already_submitted'
		});
	});

	it('treats every other error as offline', async () => {
		const { client } = fakeClient({ data: null, error: { message: 'TypeError: fetch failed' } });
		await expect(gameApi(client).getMyStats()).rejects.toMatchObject({ kind: 'offline' });
	});

	it('treats a client that throws as offline', async () => {
		const { client } = fakeClient(new Error('network down'));
		await expect(gameApi(client).getPuzzle()).rejects.toMatchObject({ kind: 'offline' });
	});

	it('calls the board functions with their arguments', async () => {
		const { client, calls } = fakeClient({ data: null, error: null });
		const api = gameApi(client);
		await api.getBoards();
		await api.suggestName();
		await api.setMyName('Bold Cartographer', true);
		await api.newFriendCode();
		await api.peekCode('K7QXM2PA');
		await api.addFriend('K7QXM2PA');
		await api.removeFriend('K7QXM2PA');
		expect(calls).toEqual([
			['get_boards', undefined],
			['suggest_name', undefined],
			['set_my_name', { p_name: 'Bold Cartographer', p_on_board: true }],
			['new_friend_code', undefined],
			['peek_code', { p_code: 'K7QXM2PA' }],
			['add_friend', { p_code: 'K7QXM2PA' }],
			['remove_friend', { p_code: 'K7QXM2PA' }]
		]);
	});

	it('knows the errors of names and friends', () => {
		for (const kind of ['bad_name', 'name_not_allowed', 'no_name', 'bad_code', 'too_many_friends']) {
			expect(toGameError({ message: kind }).kind).toBe(kind);
		}
	});
});

/** A client that records each call and gives the result of that function name. */
function fakeClientByFn(results: Record<string, Result>) {
	const calls: [string, Record<string, unknown> | undefined][] = [];
	const client: RpcClient = {
		rpc(fn, args) {
			calls.push([fn, args]);
			return Promise.resolve(results[fn] ?? { data: null, error: null });
		}
	};
	return { client, calls };
}

describe('practiceApi', () => {
	const puzzle = { date: '2026-11-28', number: 0, questions: [] };
	const results = {
		start_practice: { data: 7, error: null },
		get_practice_day: { data: puzzle, error: null }
	};

	it('starts a day on the first getPuzzle and loads it', async () => {
		const { client, calls } = fakeClientByFn(results);
		expect(await practiceApi(client, 'code').getPuzzle()).toEqual(puzzle);
		expect(calls).toEqual([
			['start_practice', { p_code: 'code' }],
			['get_practice_day', { p_day: 7 }]
		]);
	});

	it('loads the same day again on a second getPuzzle', async () => {
		const { client, calls } = fakeClientByFn(results);
		const api = practiceApi(client, 'code');
		await api.getPuzzle();
		calls.length = 0;
		await api.getPuzzle();
		expect(calls).toEqual([['get_practice_day', { p_day: 7 }]]);
	});

	it('gives null and calls nothing more when no day starts', async () => {
		const { client, calls } = fakeClientByFn({ start_practice: { data: null, error: null } });
		expect(await practiceApi(client, 'code').getPuzzle()).toBeNull();
		expect(calls).toEqual([['start_practice', { p_code: 'code' }]]);
	});

	it('sends the picks of one question of the day', async () => {
		const { client, calls } = fakeClientByFn(results);
		const api = practiceApi(client, 'code');
		await api.getPuzzle();
		calls.length = 0;
		await api.submitPicks('2026-11-28', 2, ['FRA']);
		expect(calls).toEqual([
			['submit_practice_picks', { p_day: 7, p_question: 2, p_picks: ['FRA'] }]
		]);
	});

	it('calls get_my_practice_stats', async () => {
		const { client, calls } = fakeClientByFn({
			get_my_practice_stats: { data: { finished: 1, average: 250, best: 250 }, error: null }
		});
		expect(await practiceApi(client, 'code').getMyPracticeStats()).toEqual({
			finished: 1,
			average: 250,
			best: 250
		});
		expect(calls).toEqual([['get_my_practice_stats', undefined]]);
	});

	it('turns not_tester into a GameError of that kind', async () => {
		const { client } = fakeClientByFn({ start_practice: { data: null, error: { message: 'not_tester' } } });
		await expect(practiceApi(client, 'bad').getPuzzle()).rejects.toMatchObject({
			name: 'GameError',
			kind: 'not_tester'
		});
	});
});

describe('toGameError', () => {
	it('keeps the server message', () => {
		const error = toGameError({ message: 'puzzle_closed' });
		expect(error).toBeInstanceOf(GameError);
		expect([error.kind, error.message]).toEqual(['puzzle_closed', 'puzzle_closed']);
	});
});
