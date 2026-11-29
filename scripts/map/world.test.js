import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { buildDetail, buildWorld } from './build.js';

describe.each([
	{ file: 'static/map/world.json', build: buildWorld, maxKb: 250 },
	{ file: 'static/map/world-10m.json', build: buildDetail, maxKb: 1100 }
])('$file', ({ file, build, maxKb }) => {
	const built = JSON.stringify(build());

	it('is the output of the map build', () => {
		const text = existsSync(file) && readFileSync(file, 'utf8');
		expect(text === built, 'Run npm run map:build').toBe(true);
	});

	it(`is smaller than ${maxKb} KB after gzip`, () => {
		expect(gzipSync(built).length).toBeLessThan(maxKb * 1024);
	});
});
