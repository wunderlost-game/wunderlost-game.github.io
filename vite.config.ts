import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
	// The version of package.json, for the footer (src/lib/game/version.ts).
	define: { __APP_VERSION__: JSON.stringify(pkg.version) },
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter({ fallback: '404.html' })
		})
	],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}', 'scripts/**/*.test.js'],
					exclude: [
						'src/**/*.svelte.{test,spec}.{js,ts}',
						'src/**/*.api.test.ts',
						'scripts/**/*.db.test.js'
					]
				}
			},
			{
				// Needs the local Supabase database: npx supabase db start
				extends: './vite.config.ts',
				test: {
					name: 'db',
					environment: 'node',
					include: ['scripts/**/*.db.test.js'],
					// The files share the game tables. In parallel on an empty database they can deadlock.
					fileParallelism: false
				}
			},
			{
				// Needs the local Supabase stack: npx supabase start
				extends: './vite.config.ts',
				test: {
					name: 'api',
					environment: 'node',
					include: ['src/**/*.api.test.ts']
				}
			}
		]
	}
});
