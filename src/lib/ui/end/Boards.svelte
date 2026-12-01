<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { resolve } from '$app/paths';
	import type { BoardsApi } from '#lib/api/game';
	import { GameError, type Boards, type Peek } from '#lib/api/types';
	import { BOARD_MESSAGES, FRIEND_KEY, formatCode, friendLink, parseCode, worldLine } from '#lib/game/boards';
	import { MESSAGES } from '#lib/game/play';
	import { formatScore } from '#lib/game/score';

	/**
	 * Names, the world board and friends (plan 2026-11-30-names-and-friends). Only on today's score screen.
	 * `title`: false where the screen shows the name "Boards" itself (the right panel of the wide score screen).
	 */
	let { api, title = true }: { api: BoardsApi; title?: boolean } = $props();

	let boards = $state<Boards | null>(null);
	let failed = $state(false);
	let busy = $state(false);
	/** The error of the last action. */
	let message = $state('');
	/** A short note after an action, for example "The link is copied." */
	let note = $state('');

	// The name form. It opens by itself when the player has no name.
	let editing = $state(false);
	let typing = $state(false);
	let name = $state('');
	let onBoard = $state(true);

	let friendInput = $state('');
	/** The code of a friend link, and the player behind it. */
	let invite = $state<{ code: string; peek: Peek } | null>(null);
	/** The code of the friend that the player wants to remove. */
	let removing = $state<string | null>(null);
	let showAll = $state(false);
	/** The keyboard focus stays in the boards when its button goes away: after Save, and after a friend is removed. */
	let changeButton = $state<HTMLButtonElement>();
	let friendsTitle = $state<HTMLElement>();
	const focusNow = (el: HTMLElement) => el.focus();

	/** The world rows on the screen: the first 5 and the player's row, or all. */
	let rows = $derived(boards?.world ? boards.world.rows.filter((row, i) => showAll || i < 5 || row.me) : []);

	const errorText = (error: unknown) =>
		BOARD_MESSAGES[error instanceof GameError ? error.kind : 'offline'] ?? MESSAGES.offline;

	/** Runs one action at a time, and shows its error. */
	async function act(action: () => Promise<void>) {
		if (busy) return;
		busy = true;
		message = '';
		note = '';
		try {
			await action();
		} catch (error) {
			message = errorText(error);
		} finally {
			busy = false;
		}
	}

	async function load() {
		failed = false;
		try {
			boards = await api.getBoards();
		} catch {
			boards = null;
		}
		// No answer is a failure too: the rest of the code needs the data.
		if (!boards) {
			failed = true;
			return;
		}
		if (!boards.profile && !editing) await makeName();
		await readInvite();
	}

	/** A new made-up name in the form. If the server gives none, the player types a name. */
	async function makeName() {
		editing = true;
		typing = false;
		onBoard = boards?.profile?.onBoard ?? true;
		try {
			name = await api.suggestName();
		} catch {
			typing = true;
			name = '';
		}
	}

	function change() {
		editing = true;
		typing = true;
		name = boards?.profile?.name ?? '';
		onBoard = boards?.profile?.onBoard ?? true;
	}

	const save = () =>
		act(async () => {
			// The saved name shows also when the boards do not load again after it.
			const profile = await api.setMyName(name, onBoard);
			if (boards) boards.profile = profile;
			editing = false;
			await tick();
			changeButton?.focus();
			boards = await api.getBoards();
		});

	function forgetInvite() {
		try {
			localStorage.removeItem(FRIEND_KEY);
		} catch {
			// No storage: nothing to forget.
		}
		invite = null;
	}

	async function readInvite() {
		let code: string | null = null;
		try {
			code = parseCode(localStorage.getItem(FRIEND_KEY));
		} catch {
			return;
		}
		if (!code) return;
		try {
			const peek = await api.peekCode(code);
			if (!peek) message = 'The friend link is not correct.';
			if (!peek || peek.me || peek.friend) forgetInvite();
			else invite = { code, peek };
		} catch {
			// Offline: the link stays for the next visit.
		}
	}

	const add = (code: string) =>
		act(async () => {
			const friend = await api.addFriend(code).catch((error: unknown) => {
				// The code of the link does not work now (its player made a new code): the question goes away.
				if (invite?.code === code && error instanceof GameError && error.kind === 'bad_code') forgetInvite();
				throw error;
			});
			if (invite?.code === code) forgetInvite();
			friendInput = '';
			boards = await api.getBoards();
			note = `${friend.name} is your friend now.`;
		});

	function addTyped(event: SubmitEvent) {
		event.preventDefault();
		// A player can also paste a friend link, or the text that Share my code gives.
		const code = parseCode(friendInput.match(/friend=([^&\s]+)/)?.[1] ?? friendInput);
		if (code) add(code);
		else message = BOARD_MESSAGES.bad_code ?? '';
	}

	const remove = (code: string) =>
		act(async () => {
			await api.removeFriend(code);
			removing = null;
			friendsTitle?.focus();
			boards = await api.getBoards();
		});

	const newCode = () =>
		act(async () => {
			await api.newFriendCode();
			boards = await api.getBoards();
			note = 'You have a new code. The old code does not work now.';
		});

	/** The phone's share menu, or a copy on a computer, as in ShareMenu. */
	const shareCode = (code: string) =>
		act(async () => {
			const link = friendLink(code, new URL(resolve('/'), location.href).href);
			const text = `Add me as a friend on Wunderlost: ${link}`;
			if (navigator.share && matchMedia('(pointer: coarse)').matches) {
				try {
					await navigator.share({ text });
					return;
				} catch (error) {
					if (error instanceof DOMException && error.name === 'AbortError') return;
				}
			}
			try {
				await navigator.clipboard.writeText(text);
				note = 'The link is copied.';
			} catch {
				note = link;
			}
		});

	onMount(load);
</script>

<section class="boards" aria-labelledby="boards-title">
	<h2 id="boards-title" class={title ? 'muted' : 'sr-only'}>Boards</h2>
	{#if failed}
		<p class="muted">The boards did not load. <button class="link" onclick={load}>Try again</button></p>
	{:else if !boards}
		<p class="muted">Loading the boards …</p>
	{:else}
		{#if editing}
			<form class="name" onsubmit={(event) => { event.preventDefault(); save(); }}>
				{#if typing}
					<label for="board-name">Your name on the boards</label>
					<input id="board-name" bind:value={name} maxlength="24" autocomplete="nickname" spellcheck="false" />
					<p><button type="button" class="link" disabled={busy} onclick={() => act(makeName)}>Make a name for me</button></p>
				{:else}
					<p>Your name on the boards: <b>{name}</b></p>
					<p class="row">
						<button type="button" class="button" disabled={busy} onclick={() => act(makeName)}>New name</button>
						<button type="button" class="button" onclick={() => { typing = true; name = ''; }}>Type a name</button>
					</p>
				{/if}
				<label class="check"><input type="checkbox" bind:checked={onBoard} /> Show me on the world board</label>
				<p class="row">
					<button class="button primary" disabled={busy}>Save</button>
					{#if boards.profile}<button type="button" class="button" onclick={() => (editing = false)}>Cancel</button>{/if}
				</p>
			</form>
		{:else if boards.profile}
			<p>Your name: <b>{boards.profile.name}</b> <button class="link" bind:this={changeButton} onclick={change}>Change</button></p>
		{/if}

		{#if invite}
			{@const code = invite.code}
			<div class="invite plate">
				{#if boards.profile}
					<p>Add <b>{invite.peek.name}</b> as a friend?</p>
					<p class="row">
						<button class="button primary" disabled={busy} onclick={() => add(code)}>Add</button>
						<button class="button" onclick={forgetInvite}>No</button>
					</p>
				{:else}
					<p>Save a name first. Then you can add <b>{invite.peek.name}</b> as a friend.</p>
				{/if}
			</div>
		{/if}

		{#if boards.world}
			<h3>World</h3>
			{#if rows.length}
				<table class="board">
					<thead class="sr-only"><tr><th scope="col">Rank</th><th scope="col">Name</th><th scope="col">Points</th></tr></thead>
					<tbody>
						{#each rows as row, i (i)}
							<tr class:me={row.me}>
								<td class="rank">{row.rank}</td>
								<td>{row.name}</td>
								<td class="total">{formatScore(row.total)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
				{#if boards.world.rows.length > 5}
					<p>
						<button class="link" onclick={() => (showAll = !showAll)}>
							{showAll ? 'Show the first 5' : `Show the first ${boards.world.rows.length}`}
						</button>
					</p>
				{/if}
			{:else}
				<p class="muted">No player is on the world board yet.</p>
			{/if}
			<p class="muted">{worldLine(boards.world.me, boards.world.listed)}</p>
		{/if}

		<h3 tabindex="-1" bind:this={friendsTitle}>Friends</h3>
		{#if !boards.profile}
			<p class="muted">Save a name to add friends.</p>
		{:else}
			{@const profile = boards.profile}
			{#if boards.friends.length > 1}
				<table class="board">
					<thead class="sr-only"><tr><th scope="col">Name</th><th scope="col">Points</th><th scope="col">Remove</th></tr></thead>
					<tbody>
						{#each boards.friends as friend (friend.code)}
							<tr class:me={friend.me}>
								<td>{friend.name}</td>
								<td class="total">{friend.total === null ? 'Not finished' : formatScore(friend.total)}</td>
								<td class="end">
									{#if friend.me}
										<span class="sr-only">You</span>
									{:else if removing === friend.code}
										<button class="link" disabled={busy} use:focusNow onclick={() => remove(friend.code)}>Remove {friend.name}</button>
										<button class="link" onclick={() => (removing = null)}>Keep</button>
									{:else}
										<button class="link" aria-label="Remove {friend.name}" onclick={() => (removing = friend.code)}>Remove</button>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{:else}
				<p class="muted">You have no friends here yet. Share your code, or add the code of a friend.</p>
			{/if}
			<p>
				Your friend code: <b class="code">{formatCode(profile.code)}</b>
				<button class="link" disabled={busy} onclick={newCode}>New code</button>
			</p>
			<p><button class="button" disabled={busy} onclick={() => shareCode(profile.code)}>Share my code</button></p>
			<form class="add" onsubmit={addTyped}>
				<label for="friend-code">The code of a friend</label>
				<input
					id="friend-code"
					bind:value={friendInput}
					placeholder="K7QX-M2PA"
					maxlength="200"
					autocomplete="off"
					autocapitalize="characters"
					spellcheck="false"
				/>
				<button class="button" disabled={busy}>Add</button>
			</form>
		{/if}

		{#if message}<p class="message" role="alert">{message}</p>{/if}
		<p class="muted" aria-live="polite">{note}</p>
	{/if}
</section>

<style>
	.boards {
		display: grid;
		gap: 0.5rem;
	}
	.boards p {
		margin: 0;
	}
	h3 {
		margin: 0.6rem 0 0;
		font: 1.2rem/1.2 var(--font-display);
	}
	.board {
		width: 100%;
		border-collapse: collapse;
		font-variant-numeric: lining-nums tabular-nums;
	}
	.board td {
		padding: 0.25rem 0.4rem;
		border-bottom: 1px solid color-mix(in srgb, var(--sepia) 35%, transparent);
	}
	.board .rank {
		width: 2.5rem;
	}
	.board .total,
	.board .end {
		text-align: right;
		white-space: nowrap;
	}
	.board tr.me td {
		font-weight: 700;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.name,
	.add {
		display: grid;
		gap: 0.4rem;
	}
	.add {
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: end;
	}
	.add label {
		grid-column: 1 / -1;
	}
	/* The check box, the text buttons and the inputs are 44 px high for a finger (spec section 9.3, item 4). */
	.check {
		display: flex;
		gap: 0.4rem;
		align-items: center;
		min-height: 2.75rem;
	}
	.code {
		letter-spacing: 0.08em;
		font-variant-numeric: lining-nums;
	}
	.invite {
		padding: 0.6rem 0.8rem;
	}
	.link {
		display: inline-flex;
		align-items: center;
		min-height: 2.75rem;
		padding: 0 0.2rem;
		border: 0;
		background: none;
		color: var(--wax);
		font: inherit;
		text-decoration: underline;
		cursor: pointer;
	}
	.link:hover:not(:disabled) {
		color: var(--wax-deep);
	}
	.link:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.end .link + .link {
		margin-left: 0.6rem;
	}
	input:not([type='checkbox']) {
		min-width: 0;
		min-height: 2.75rem;
		padding: 0.35rem 0.5rem;
		border: 1px solid var(--ink);
		border-radius: 2px;
		background: var(--paper);
		color: var(--ink);
		font: inherit;
	}
</style>
