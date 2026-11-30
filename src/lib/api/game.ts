import {
	ERROR_KINDS,
	GameError,
	type Boards,
	type EndScreen,
	type GameApi,
	type GameErrorKind,
	type Month,
	type Peek,
	type PracticeStats,
	type Profile,
	type Puzzle,
	type Reveal,
	type Stats
} from './types';

/** The part of the Supabase client that the game uses. */
export type RpcClient = {
	rpc(
		fn: string,
		args?: Record<string, unknown>
	): PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

/** A GameError from a Supabase error. A message that is not a game error name means that the server did not answer. */
export function toGameError(error: { message?: string } | null | undefined): GameError {
	const message = error?.message ?? '';
	const known = (ERROR_KINDS as readonly string[]).includes(message);
	return new GameError(known ? (message as GameErrorKind) : 'offline', message);
}

/** Calls a game function. Every failure is a GameError. */
function caller(client: RpcClient) {
	return async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
		let result: { data: unknown; error: { message: string } | null };
		try {
			result = await client.rpc(fn, args);
		} catch (error) {
			throw new GameError('offline', String(error));
		}
		if (result.error) throw toGameError(result.error);
		return result.data as T;
	};
}

/** The 3 game functions of spec section 8.5. Every failure is a GameError. */
export function gameApi(client: RpcClient): GameApi {
	const call = caller(client);
	return {
		getPuzzle: (date) => call<Puzzle | null>('get_puzzle', date ? { p_date: date } : undefined),
		submitPicks: (date, question, picks) =>
			call<Reveal>('submit_picks', { p_date: date, p_question: question, p_picks: picks }),
		getMyStats: () => call<Stats>('get_my_stats'),
		getEndScreen: () => call<EndScreen | null>('get_end_screen'),
		getMyMonth: (month) => call<Month>('get_my_month', { p_month: month }),
		getBoards: () => call<Boards>('get_boards'),
		suggestName: () => call<string>('suggest_name'),
		setMyName: (name, onBoard) => call<Profile>('set_my_name', { p_name: name, p_on_board: onBoard }),
		newFriendCode: () => call<Profile>('new_friend_code'),
		peekCode: (code) => call<Peek | null>('peek_code', { p_code: code }),
		addFriend: (code) => call<{ name: string }>('add_friend', { p_code: code }),
		removeFriend: (code) => call<void>('remove_friend', { p_code: code })
	};
}

/** The game functions that a day of play needs. */
export type DayApi = Pick<GameApi, 'getPuzzle' | 'submitPicks'>;

/** The game functions of the boards on the score screen. */
export type BoardsApi = Pick<
	GameApi,
	'getBoards' | 'suggestName' | 'setMyName' | 'newFriendCode' | 'peekCode' | 'addFriend' | 'removeFriend'
>;

export type PracticeApi = DayApi & { getMyPracticeStats(): Promise<PracticeStats> };

/** Debug mode: one practice day. The first getPuzzle starts the day, and later calls load it again. */
export function practiceApi(client: RpcClient, code: string): PracticeApi {
	const call = caller(client);
	let day: number | null = null;
	return {
		async getPuzzle() {
			day ??= await call<number | null>('start_practice', { p_code: code });
			return day === null ? null : call<Puzzle | null>('get_practice_day', { p_day: day });
		},
		submitPicks: (_date, question, picks) =>
			call<Reveal>('submit_practice_picks', { p_day: day, p_question: question, p_picks: picks }),
		getMyPracticeStats: () => call<PracticeStats>('get_my_practice_stats')
	};
}
