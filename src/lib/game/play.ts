import type { DayApi } from '../api/game';
import { GameError, type GameApi, type GameErrorKind, type Puzzle, type Reveal } from '../api/types';

/** Where the player is in the day. `index` is the question number minus 1. */
export type Phase =
	| { kind: 'loading' }
	| { kind: 'failed' }
	| { kind: 'empty' }
	| { kind: 'question'; index: number }
	| { kind: 'reveal'; index: number }
	| { kind: 'done' };

export type Play = {
	puzzle: Puzzle | null;
	phase: Phase;
	/** The picks of the open question. */
	picks: string[];
	/** The message to show, or null. */
	message: string | null;
	/** The action that the Retry button does again, or null for no Retry button. */
	retry: 'load' | 'lockIn' | null;
};

/** The messages of spec section 10. */
export const MESSAGES = {
	offline: 'The game cannot connect to the server. Check your connection. Then try again.',
	closed: "This puzzle ended at 00:00 UTC. Today's puzzle is ready.",
	empty: 'There is no puzzle today. Come back tomorrow.',
	picks: 'The game cannot accept your picks. Pick again.',
	tester: 'This tester link is not valid. Ask for a new tester link.'
} as const;

export const loading: Play = { puzzle: null, phase: { kind: 'loading' }, picks: [], message: null, retry: null };

function kindOf(error: unknown): GameErrorKind {
	return error instanceof GameError ? error.kind : 'offline';
}

/** Logs every error except a plain "no answer from the server". The player does not see the log. */
function logUnexpected(error: unknown): void {
	if (!(error instanceof GameError) || error.kind !== 'offline') console.error(error);
}

/** The first question with no reveal. When all questions have a reveal, the day is done. */
export function firstOpen(puzzle: Puzzle): Phase {
	const index = puzzle.questions.findIndex((q) => !q.reveal);
	return index < 0 ? { kind: 'done' } : { kind: 'question', index };
}

/** Loads today's puzzle, or the puzzle of a past date. The server decides which day is today (spec section 8.6). */
export async function load(api: Pick<GameApi, 'getPuzzle'>, date?: string): Promise<Play> {
	try {
		const puzzle = await api.getPuzzle(date);
		if (!puzzle) return { ...loading, phase: { kind: 'empty' }, message: MESSAGES.empty };
		return { ...loading, puzzle, phase: firstOpen(puzzle) };
	} catch (error) {
		logUnexpected(error);
		if (kindOf(error) === 'not_tester') {
			return { ...loading, phase: { kind: 'failed' }, message: MESSAGES.tester, retry: null };
		}
		return { ...loading, phase: { kind: 'failed' }, message: MESSAGES.offline, retry: 'load' };
	}
}

function withReveal(puzzle: Puzzle, index: number, reveal: Reveal): Puzzle {
	return {
		...puzzle,
		questions: puzzle.questions.map((q, i) => (i === index ? { ...q, reveal } : q))
	};
}

/** Submits the picks of the open question. Handles each error of spec section 10. */
export async function lockIn(api: DayApi, play: Play): Promise<Play> {
	const { puzzle, phase, picks } = play;
	if (!puzzle || phase.kind !== 'question' || picks.length === 0) return play;
	try {
		const reveal = await api.submitPicks(puzzle.date, phase.index + 1, picks);
		return {
			...loading,
			puzzle: withReveal(puzzle, phase.index, reveal),
			phase: { kind: 'reveal', index: phase.index }
		};
	} catch (error) {
		const kind = kindOf(error);
		if (kind === 'already_submitted') {
			const fresh = await load(api, puzzle.date);
			const saved = fresh.puzzle?.questions[phase.index]?.reveal;
			return saved ? { ...fresh, phase: { kind: 'reveal', index: phase.index } } : fresh;
		}
		if (kind === 'puzzle_closed') {
			const today = await load(api);
			return today.puzzle ? { ...today, message: MESSAGES.closed } : today;
		}
		logUnexpected(error);
		if (kind === 'bad_picks' || kind === 'bad_question') {
			return { ...play, picks: [], message: MESSAGES.picks, retry: null };
		}
		return { ...play, message: MESSAGES.offline, retry: 'lockIn' };
	}
}

/** From a reveal to the next open question, or to the end of the day. */
export function next(play: Play): Play {
	if (!play.puzzle || play.phase.kind !== 'reveal') return play;
	return { ...play, phase: firstOpen(play.puzzle), picks: [], message: null, retry: null };
}
