import { describe, expect, it } from 'vitest';
import { readDebug, readTester } from './debug';

describe('readDebug', () => {
	it('keeps the stored value when the address has no debug parameter', () => {
		expect(readDebug('', true)).toBe(true);
		expect(readDebug('?x=1', false)).toBe(false);
	});
	it('turns debug mode on for ?debug with any value except off', () => {
		expect(readDebug('?debug', false)).toBe(true);
		expect(readDebug('?debug=1', false)).toBe(true);
	});
	it('turns debug mode off for ?debug=off', () => {
		expect(readDebug('?debug=off', true)).toBe(false);
	});
});

describe('readTester', () => {
	it('keeps the stored value when the address has no tester parameter', () => {
		expect(readTester('', null)).toBeNull();
		expect(readTester('?debug', 'abc')).toBe('abc');
	});
	it('takes the code of ?tester=CODE', () => {
		expect(readTester('?tester=abc', 'old')).toBe('abc');
	});
	it('gives null for ?tester=off and for an empty value', () => {
		expect(readTester('?tester=off', 'abc')).toBeNull();
		expect(readTester('?tester=', 'abc')).toBeNull();
	});
});
