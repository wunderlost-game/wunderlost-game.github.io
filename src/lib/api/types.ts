/** The JSON shapes of the game functions (Plan 2, "Decisions in this plan", item 3). */
import type { Term } from '#lib/game/terms';

export type PickResult = { code: string; correct: boolean };

export type Reveal = {
	question: number;
	picks: PickResult[];
	/** 1, 2 or 3, or 0 when the gamble is lost. */
	multiplier: number;
	score: number;
	answers: string[];
	note: string;
	source: string;
	asOf: string | null;
};

export type PuzzleQuestion = {
	question: number;
	category: string;
	difficulty: number;
	prompt: string;
	/** Words in the prompt with a short definition. Older data has none. */
	terms?: Term[];
	/** Null until the player submits this question. */
	reveal: Reveal | null;
};

export type Puzzle = { date: string; number: number; questions: PuzzleQuestion[] };

export type PracticeStats = { finished: number; average: number | null; best: number | null };

export type Stats = { finished: number; currentStreak: number; bestStreak: number };

/**
 * The end screen data of get_end_screen (plan 2026-11-30-end-screen): today's players (F2), the last 14 days (G1) and
 * tomorrow's categories (H1). Null until the player finishes today.
 */
export type EndScreen = {
	/** The player's total today. */
	score: number;
	/** The players who finished today, the player included. */
	players: number;
	/** The players who finished today with a lower total. */
	below: number;
	/** Null with fewer than 5 players: then these give the total of another player (owner, 2026-11-30). */
	average: number | null;
	best: number | null;
	/** 14 counts of totals, in bands of 50 points from −100 (bandOf in game/end.ts). Null with fewer than 5 players. */
	bands: number[] | null;
	/** The last 14 days, oldest first. Today is last. Null: the player did not finish that day. */
	days: { date: string; score: number | null }[];
	/** The category ids of tomorrow's questions, in order. Empty when tomorrow has no puzzle yet. */
	tomorrow: string[];
};

/** The days of one month up to today (get_my_month, plan 2026-11-30-past-days). */
export type Month = {
	/** The date of puzzle #1. Null when no puzzle has started yet. */
	first: string | null;
	/** Each puzzle day of the month up to today, in order. Score: the player's total, or null when not finished. */
	days: { date: string; number: number; score: number | null }[];
};

/** The player's board name and friend code (plan 2026-11-30-names-and-friends). */
export type Profile = { name: string; onBoard: boolean; code: string };

/** The player and the world board of today. When the status is not 'listed', rank is the rank that the player would have. */
export type WorldMe = { rank: number; total: number; status: 'listed' | 'no_name' | 'off' | 'new' };

/** The world board of today: at most the first 20 listed players. */
export type WorldBoard = {
	rows: { rank: number; name: string; total: number; me: boolean }[];
	/** All the listed players of today. */
	listed: number;
	me: WorldMe;
};

/** The boards of the score screen (get_boards). */
export type Boards = {
	/** Null until the player saves a name. */
	profile: Profile | null;
	/** Null until the player finishes today. */
	world: WorldBoard | null;
	/** The player and their friends, best total first. Total null: not finished today. Empty with no profile. */
	friends: { name: string; code: string; total: number | null; me: boolean }[];
};

/** The player behind a friend code (peek_code). */
export type Peek = { name: string; me: boolean; friend: boolean };

/** The error names of the game functions (Plan 2, decision 1), and "offline" for every other failure. */
export const ERROR_KINDS = [
	'not_signed_in',
	'puzzle_closed',
	'future_puzzle',
	'bad_question',
	'bad_picks',
	'already_submitted',
	'not_tester',
	'bad_name',
	'name_not_allowed',
	'no_name',
	'bad_code',
	'too_many_friends',
	'offline'
] as const;

export type GameErrorKind = (typeof ERROR_KINDS)[number];

export class GameError extends Error {
	kind: GameErrorKind;

	constructor(kind: GameErrorKind, detail = '') {
		super(detail || kind);
		this.name = 'GameError';
		this.kind = kind;
	}
}

/** The 3 game functions of spec section 8.5. Every failure is a GameError. */
export type GameApi = {
	/** Today's puzzle, or the puzzle of a past date. */
	getPuzzle(date?: string): Promise<Puzzle | null>;
	submitPicks(date: string, question: number, picks: string[]): Promise<Reveal>;
	getMyStats(): Promise<Stats>;
	getEndScreen(): Promise<EndScreen | null>;
	/** The days of the month of `month` (any date in it). */
	getMyMonth(month: string): Promise<Month>;
	/** The boards of today's score screen. */
	getBoards(): Promise<Boards>;
	suggestName(): Promise<string>;
	setMyName(name: string, onBoard: boolean): Promise<Profile>;
	/** A new friend code. The old code stops working. */
	newFriendCode(): Promise<Profile>;
	/** The player behind a friend code, or null. */
	peekCode(code: string): Promise<Peek | null>;
	addFriend(code: string): Promise<{ name: string }>;
	removeFriend(code: string): Promise<void>;
};
