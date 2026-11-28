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

/** The error names of the game functions (Plan 2, decision 1), and "offline" for every other failure. */
export const ERROR_KINDS = [
	'not_signed_in',
	'puzzle_closed',
	'future_puzzle',
	'bad_question',
	'bad_picks',
	'already_submitted',
	'not_tester',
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
	getPuzzle(): Promise<Puzzle | null>;
	submitPicks(date: string, question: number, picks: string[]): Promise<Reveal>;
	getMyStats(): Promise<Stats>;
};
