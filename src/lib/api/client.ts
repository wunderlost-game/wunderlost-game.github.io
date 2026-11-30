import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from '$app/env/public';
import { gameApi, practiceApi, type PracticeApi } from './game';
import { GameError, type GameApi } from './types';

/** A request with no answer in this time fails as "offline" (spec section 10). */
const TIMEOUT_MS = 10_000;

let supabase: SupabaseClient | undefined;
let session: Promise<void> | undefined;

function client(): SupabaseClient {
	supabase ??= createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
		// A link with tokens in its URL must not replace the player's session.
		auth: { detectSessionInUrl: false },
		global: {
			fetch: (input, init) =>
				fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(TIMEOUT_MS) })
		}
	});
	return supabase;
}

/** Signs in as an anonymous player when the browser has no session. supabase-js keeps the session (spec section 8.3). */
async function signIn(): Promise<void> {
	const auth = client().auth;
	const { data, error } = await auth.getSession();
	if (error) throw new GameError('offline', error.message);
	if (data.session) return;
	const result = await auth.signInAnonymously();
	if (result.error) throw new GameError('offline', result.error.message);
}

/** Shares one sign-in between calls at the same time. Each later call checks the session again. */
function signedIn(): Promise<void> {
	session ??= signIn()
		.catch((error: unknown) => {
			console.error(error); // play.ts does not log "offline", so a sign-in problem shows here.
			throw error instanceof GameError ? error : new GameError('offline', String(error));
		})
		.finally(() => {
			session = undefined;
		});
	return session;
}

/** Debug mode: forgets the player of this browser. The next game call signs in as a new anonymous player. */
export async function newPlayer(): Promise<void> {
	// With scope 'local', supabase-js removes the session before it asks the server to revoke it.
	// So a server error does not keep the old player, and the result needs no check.
	await client().auth.signOut({ scope: 'local' });
}

function calls(): GameApi {
	return gameApi({ rpc: (fn, args) => client().rpc(fn, args) });
}

/** The game functions for this browser. Each call signs in first when necessary. */
export const api: GameApi = {
	async getPuzzle(date) {
		await signedIn();
		return calls().getPuzzle(date);
	},
	async submitPicks(date, question, picks) {
		await signedIn();
		return calls().submitPicks(date, question, picks);
	},
	async getMyStats() {
		await signedIn();
		return calls().getMyStats();
	},
	async getEndScreen() {
		await signedIn();
		return calls().getEndScreen();
	},
	async getMyMonth(month) {
		await signedIn();
		return calls().getMyMonth(month);
	},
	async getBoards() {
		await signedIn();
		return calls().getBoards();
	},
	async suggestName() {
		await signedIn();
		return calls().suggestName();
	},
	async setMyName(name, onBoard) {
		await signedIn();
		return calls().setMyName(name, onBoard);
	},
	async newFriendCode() {
		await signedIn();
		return calls().newFriendCode();
	},
	async peekCode(code) {
		await signedIn();
		return calls().peekCode(code);
	},
	async addFriend(code) {
		await signedIn();
		return calls().addFriend(code);
	},
	async removeFriend(code) {
		await signedIn();
		return calls().removeFriend(code);
	}
};

/** Debug mode: the practice day functions for one tester code. Each call signs in first. */
export function practice(code: string): PracticeApi {
	const day = practiceApi({ rpc: (fn, args) => client().rpc(fn, args) }, code);
	return {
		async getPuzzle() {
			await signedIn();
			return day.getPuzzle();
		},
		async submitPicks(date, question, picks) {
			await signedIn();
			return day.submitPicks(date, question, picks);
		},
		async getMyPracticeStats() {
			await signedIn();
			return day.getMyPracticeStats();
		}
	};
}
