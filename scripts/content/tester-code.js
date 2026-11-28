import { randomBytes } from 'node:crypto';
import postgres from 'postgres';
import { setTesterCode } from './tester.js';

if (!process.env.DATABASE_URL) {
	console.error('DATABASE_URL is not set. Put the session pooler connection string in .env.');
	process.exit(1);
}

const code = randomBytes(16).toString('base64url');
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
try {
	await setTesterCode(sql, code);
	console.log(`New tester code: ${code}`);
	console.log(`Tester link: https://wunderlost-game.github.io/?debug&tester=${code}`);
	console.log('The old code no longer works.');
} finally {
	await sql.end();
}
