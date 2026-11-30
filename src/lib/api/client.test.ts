import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameApi } from './types';

const fake = vi.hoisted(() => ({
	session: null as object | null,
	signIns: 0,
	signOutOptions: [] as unknown[],
	signOutError: null as { message: string } | null,
	rpcs: [] as [string, unknown][],
	options: undefined as { auth?: { detectSessionInUrl?: boolean } } | undefined
}));

vi.mock('@supabase/supabase-js', () => ({
	createClient: (_url: string, _key: string, options: typeof fake.options) => {
		fake.options = options;
		return {
			auth: {
				getSession: async () => ({ data: { session: fake.session }, error: null }),
				signOut: async (options: unknown) => {
					fake.signOutOptions.push(options);
					// Like supabase-js: scope 'local' removes the session before the server call.
					fake.session = null;
					return { error: fake.signOutError };
				},
				signInAnonymously: async () => {
					fake.signIns++;
					fake.session = { user: {} };
					return { data: {}, error: null };
				}
			},
			rpc: async (fn: string, args: unknown) => {
				fake.rpcs.push([fn, args]);
				return { data: { finished: 0, currentStreak: 0, bestStreak: 0 }, error: null };
			}
		};
	}
}));

let api: GameApi;
let newPlayer: () => Promise<void>;

beforeEach(async () => {
	// client.ts keeps module state, so each test loads a fresh copy.
	vi.resetModules();
	({ api, newPlayer } = await import('./client'));
	fake.session = null;
	fake.signIns = 0;
	fake.signOutOptions = [];
	fake.signOutError = null;
	fake.rpcs = [];
});

describe('the game calls of client.ts', () => {
	it('sign in, then pass the date of a past day and the month on', async () => {
		await api.getPuzzle('2026-11-28');
		await api.getMyMonth('2026-11-01');
		expect(fake.signIns).toBe(1);
		expect(fake.rpcs).toEqual([
			['get_puzzle', { p_date: '2026-11-28' }],
			['get_my_month', { p_month: '2026-11-01' }]
		]);
	});
});

describe('the sign-in of client.ts', () => {
	it('signs in once for calls at the same time', async () => {
		await Promise.all([api.getMyStats(), api.getMyStats(), api.getMyStats()]);
		expect(fake.signIns).toBe(1);
	});

	it('signs in again when the session is gone', async () => {
		await api.getMyStats();
		fake.session = null;
		await api.getMyStats();
		expect(fake.signIns).toBe(2);
	});

	it('never reads a session from the page URL', async () => {
		await api.getMyStats();
		expect(fake.options?.auth?.detectSessionInUrl).toBe(false);
	});
});

describe('newPlayer', () => {
	it('signs out only this browser, and the next call signs in again', async () => {
		await api.getMyStats();
		await newPlayer();
		await api.getMyStats();
		expect(fake.signOutOptions).toEqual([{ scope: 'local' }]);
		expect(fake.signIns).toBe(2);
	});

	it('still forgets the player when the server cannot revoke the session', async () => {
		await api.getMyStats();
		fake.signOutError = { message: 'down' };
		await newPlayer();
		await api.getMyStats();
		expect(fake.signIns).toBe(2);
	});
});
