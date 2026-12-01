const DAY = 86_400_000;

/** Milliseconds from now to the next 00:00 UTC, when the next puzzle starts (spec section 4, rule 1). */
export function msToNextPuzzle(now: Date): number {
	// Unix time has no leap seconds, so each UTC day is exactly DAY milliseconds.
	return DAY - (now.getTime() % DAY);
}

/** "05:03:09": hours, minutes and seconds, rounded up to the next second. */
export function formatCountdown(ms: number): string {
	const total = Math.max(0, Math.ceil(ms / 1000));
	const parts = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
	return parts.map((n) => String(n).padStart(2, '0')).join(':');
}

/** "28 November 2026" for "2026-11-28". */
export function formatDate(iso: string): string {
	return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC'
	});
}

/** "1 Dec" and "2026" for "2026-12-01": the stub of the score card (item I) shows them on two lines. */
export function shortDate(iso: string): { day: string; year: string } {
	const date = new Date(`${iso}T00:00:00Z`);
	return { day: date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }), year: String(date.getUTCFullYear()) };
}

/** The date of a past day in the address (plan 2026-11-30-past-days): a real YYYY-MM-DD date, or null. */
export function dayParam(text: string | null): string | null {
	if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
	// "2026-02-30" becomes 2 March, so a date that does not exist does not come back the same.
	const day = new Date(`${text}T00:00:00Z`);
	return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(text) ? text : null;
}
