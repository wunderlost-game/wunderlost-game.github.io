/** The sessionStorage key that keeps debug mode on in this browser tab. */
export const DEBUG_KEY = 'wunderlost-debug';

/** `?debug` turns debug mode on, and `?debug=off` turns it off. With no parameter, the stored value stays. */
export function readDebug(search: string, stored: boolean): boolean {
	const value = new URLSearchParams(search).get('debug');
	return value === null ? stored : value !== 'off';
}

/** The localStorage key that keeps the tester code in this browser. */
export const TESTER_KEY = 'wunderlost-tester';

/** `?tester=CODE` sets the tester code. `?tester=off` and `?tester=` remove it. With no parameter, the stored code stays. */
export function readTester(search: string, stored: string | null): string | null {
	const value = new URLSearchParams(search).get('tester');
	if (value === null) return stored;
	return value === '' || value === 'off' ? null : value;
}
