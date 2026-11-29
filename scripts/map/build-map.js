import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { buildDetail, buildWorld } from './build.js';

const kb = (/** @type {number} */ bytes) => Math.round(bytes / 1024);
mkdirSync('static/map', { recursive: true });
for (const [file, build] of /** @type {const} */ ([
	['static/map/world.json', buildWorld],
	['static/map/world-10m.json', buildDetail]
])) {
	const json = JSON.stringify(build());
	writeFileSync(file, json);
	console.log(`Wrote ${file}: ${kb(json.length)} KB, ${kb(gzipSync(json).length)} KB after gzip.`);
}
