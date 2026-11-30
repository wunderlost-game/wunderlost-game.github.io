import { describe, expect, it } from 'vitest';
import { version } from '../../../package.json';
import { versionLabel } from './version';

describe('versionLabel', () => {
	it('shows a feature version with two numbers', () => {
		expect(versionLabel('0.4.0')).toBe('0.4');
		expect(versionLabel('1.10.0')).toBe('1.10');
	});

	it('shows a fix version with three numbers', () => {
		expect(versionLabel('0.4.1')).toBe('0.4.1');
		expect(versionLabel('0.4.10')).toBe('0.4.10');
	});

	it('package.json has a version of three numbers', () => {
		expect(version).toMatch(/^\d+\.\d+\.\d+$/);
	});
});
