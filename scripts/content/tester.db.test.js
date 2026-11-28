import { describe, it, expect, afterAll } from 'vitest';
import { createHash } from 'node:crypto';
import postgres from 'postgres';
import { setTesterCode } from './tester.js';

// The local Supabase database only (npx supabase start). Never the live project.
const sql = postgres('postgresql://postgres:postgres@127.0.0.1:54322/postgres', {
	max: 1,
	onnotice: () => {}
});
afterAll(() => sql.end());

class Rollback extends Error {}

/** @param {(tx: import('postgres').TransactionSql) => Promise<void>} body */
async function inRollback(body) {
	try {
		await sql.begin(async (tx) => {
			await tx`delete from private.settings`;
			await body(tx);
			throw new Rollback();
		});
	} catch (error) {
		if (!(error instanceof Rollback)) throw error;
	}
}

/** @param {string} code */
const sha256 = (code) => createHash('sha256').update(code).digest('hex');

/** @param {import('postgres').TransactionSql} tx */
async function stored(tx) {
	return [...(await tx`select key, value from private.settings`)];
}

describe('setTesterCode', () => {
	it('stores the SHA-256 hash of the code', () =>
		inRollback(async (tx) => {
			await setTesterCode(tx, 'abc');
			expect(await stored(tx)).toEqual([{ key: 'tester_code_sha256', value: sha256('abc') }]);
		}));

	it('replaces the old hash', () =>
		inRollback(async (tx) => {
			await setTesterCode(tx, 'abc');
			await setTesterCode(tx, 'xyz');
			expect(await stored(tx)).toEqual([{ key: 'tester_code_sha256', value: sha256('xyz') }]);
		}));
});
