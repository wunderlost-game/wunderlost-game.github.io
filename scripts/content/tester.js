/**
 * Stores the SHA-256 hash of a tester code. The database computes the hash, so it matches start_practice.
 * @param {import('postgres').Sql | import('postgres').TransactionSql} sql
 * @param {string} code
 */
export async function setTesterCode(sql, code) {
	await sql`
		insert into private.settings (key, value)
		values ('tester_code_sha256', encode(sha256(convert_to(${code}, 'UTF8')), 'hex'))
		on conflict (key) do update set value = excluded.value`;
}
