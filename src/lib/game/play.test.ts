import { describe, it, expect, vi } from 'vitest';
import { GameError, type GameApi, type Puzzle, type Reveal } from '../api/types';
import { MESSAGES, firstOpen, load, loading, lockIn, next, type Play } from './play';

function revealOf(question: number): Reveal {
	return {
		question,
		picks: [{ code: 'FRA', correct: true }],
		multiplier: 1,
		score: 100,
		answers: ['FRA', 'DEU', 'ITA', 'ESP'],
		note: '',
		source: 'https://example.org',
		asOf: null
	};
}

/** A puzzle with the first `answered` questions submitted. */
function puzzle(answered: number, date = '2026-11-28'): Puzzle {
	return {
		date,
		number: 1,
		questions: [1, 2, 3].map((q) => ({
			question: q,
			category: 'food',
			difficulty: q,
			prompt: `Question ${q}`,
			reveal: q <= answered ? revealOf(q) : null
		}))
	};
}

/** An API that fails on every call that the test does not give. */
function fakeApi(api: Partial<GameApi>): GameApi {
	return {
		getPuzzle: () => Promise.reject(new Error('getPuzzle is not part of this test')),
		submitPicks: () => Promise.reject(new Error('submitPicks is not part of this test')),
		getMyStats: () => Promise.reject(new Error('getMyStats is not part of this test')),
		getEndScreen: () => Promise.reject(new Error('getEndScreen is not part of this test')),
		getMyMonth: () => Promise.reject(new Error('getMyMonth is not part of this test')),
		getBoards: () => Promise.reject(new Error('getBoards is not part of this test')),
		suggestName: () => Promise.reject(new Error('suggestName is not part of this test')),
		setMyName: () => Promise.reject(new Error('setMyName is not part of this test')),
		newFriendCode: () => Promise.reject(new Error('newFriendCode is not part of this test')),
		peekCode: () => Promise.reject(new Error('peekCode is not part of this test')),
		addFriend: () => Promise.reject(new Error('addFriend is not part of this test')),
		removeFriend: () => Promise.reject(new Error('removeFriend is not part of this test')),
		...api
	};
}

/** The player is at question `index` (0 to 2), and the earlier questions have a reveal. */
function atQuestion(index: number, picks: string[]): Play {
	return { ...loading, puzzle: puzzle(index), phase: { kind: 'question', index }, picks };
}

const fail = (kind: GameError['kind']) => () => Promise.reject(new GameError(kind));

describe('firstOpen', () => {
	it('finds the first question with no reveal, or the end of the day', () => {
		expect([0, 1, 2, 3].map((n) => firstOpen(puzzle(n)))).toEqual([
			{ kind: 'question', index: 0 },
			{ kind: 'question', index: 1 },
			{ kind: 'question', index: 2 },
			{ kind: 'done' }
		]);
	});
});

describe('load', () => {
	it('shows the tester message with no Retry button for not_tester', async () => {
		const play = await load(fakeApi({ getPuzzle: fail('not_tester') }));
		expect([play.phase, play.message, play.retry]).toEqual([
			{ kind: 'failed' },
			MESSAGES.tester,
			null
		]);
	});

	it('opens the first question with no reveal', async () => {
		const play = await load(fakeApi({ getPuzzle: async () => puzzle(1) }));
		expect([play.phase, play.puzzle?.number, play.message]).toEqual([
			{ kind: 'question', index: 1 },
			1,
			null
		]);
	});

	it('loads the day of the date when it has one', async () => {
		const getPuzzle = vi.fn(async () => puzzle(0, '2026-11-27'));
		const play = await load(fakeApi({ getPuzzle }), '2026-11-27');
		expect(getPuzzle).toHaveBeenCalledWith('2026-11-27');
		expect([play.puzzle?.date, play.phase]).toEqual(['2026-11-27', { kind: 'question', index: 0 }]);
	});

	it('says when there is no puzzle today', async () => {
		const play = await load(fakeApi({ getPuzzle: async () => null }));
		expect([play.phase, play.message]).toEqual([{ kind: 'empty' }, MESSAGES.empty]);
	});

	it('offers a retry when the server does not answer', async () => {
		const play = await load(fakeApi({ getPuzzle: fail('offline') }));
		expect([play.phase, play.message, play.retry]).toEqual([
			{ kind: 'failed' },
			MESSAGES.offline,
			'load'
		]);
	});
});

describe('lockIn', () => {
	it('submits the picks and shows the reveal', async () => {
		const submitPicks = vi.fn(async () => revealOf(2));
		const play = await lockIn(fakeApi({ submitPicks }), atQuestion(1, ['FRA', 'DEU']));
		expect(submitPicks).toHaveBeenCalledWith('2026-11-28', 2, ['FRA', 'DEU']);
		expect(play.phase).toEqual({ kind: 'reveal', index: 1 });
		expect(play.puzzle?.questions[1].reveal).toEqual(revealOf(2));
		expect([play.picks, play.message, play.retry]).toEqual([[], null, null]);
	});

	it('does nothing when no slot is full', async () => {
		const before = atQuestion(0, []);
		expect(await lockIn(fakeApi({}), before)).toBe(before);
	});

	it('keeps the picks and offers a retry when the server does not answer', async () => {
		const play = await lockIn(fakeApi({ submitPicks: fail('offline') }), atQuestion(0, ['FRA']));
		expect([play.phase, play.picks, play.message, play.retry]).toEqual([
			{ kind: 'question', index: 0 },
			['FRA'],
			MESSAGES.offline,
			'lockIn'
		]);
	});

	it('shows the saved reveal when the question was already submitted', async () => {
		const api = fakeApi({ submitPicks: fail('already_submitted'), getPuzzle: async () => puzzle(1) });
		const play = await lockIn(api, atQuestion(0, ['DEU']));
		expect(play.phase).toEqual({ kind: 'reveal', index: 0 });
		expect(play.puzzle?.questions[0].reveal).toEqual(revealOf(1));
	});

	it('loads the same past day again when its question was already submitted', async () => {
		const getPuzzle = vi.fn(async () => puzzle(1, '2026-11-27'));
		const api = fakeApi({ submitPicks: fail('already_submitted'), getPuzzle });
		const play = await lockIn(api, { ...atQuestion(0, ['DEU']), puzzle: puzzle(0, '2026-11-27') });
		expect(getPuzzle).toHaveBeenCalledWith('2026-11-27');
		expect([play.puzzle?.date, play.phase]).toEqual(['2026-11-27', { kind: 'reveal', index: 0 }]);
	});

	it("loads today's puzzle when the old puzzle closed", async () => {
		const api = fakeApi({
			submitPicks: fail('puzzle_closed'),
			getPuzzle: async () => puzzle(0, '2026-11-29')
		});
		const play = await lockIn(api, atQuestion(2, ['FRA']));
		expect([play.puzzle?.date, play.phase, play.picks, play.message]).toEqual([
			'2026-11-29',
			{ kind: 'question', index: 0 },
			[],
			MESSAGES.closed
		]);
	});

	it('says when the old puzzle closed and today has no puzzle', async () => {
		const api = fakeApi({ submitPicks: fail('puzzle_closed'), getPuzzle: async () => null });
		const play = await lockIn(api, atQuestion(0, ['FRA']));
		expect([play.phase, play.message]).toEqual([{ kind: 'empty' }, MESSAGES.empty]);
	});

	it('clears the slots and logs the error after bad picks', async () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		const play = await lockIn(fakeApi({ submitPicks: fail('bad_picks') }), atQuestion(0, ['FRA']));
		expect([play.phase, play.picks, play.message, play.retry]).toEqual([
			{ kind: 'question', index: 0 },
			[],
			MESSAGES.picks,
			null
		]);
		expect(log).toHaveBeenCalledOnce();
		log.mockRestore();
	});
});

describe('next', () => {
	it('goes from a reveal to the next open question, and after question 3 to the end', () => {
		const second = next({ ...loading, puzzle: puzzle(1), phase: { kind: 'reveal', index: 0 } });
		expect(second.phase).toEqual({ kind: 'question', index: 1 });
		const end = next({ ...loading, puzzle: puzzle(3), phase: { kind: 'reveal', index: 2 } });
		expect(end.phase).toEqual({ kind: 'done' });
	});
});
