import { describe, it, expect } from 'vitest';
import { VERSION, DEFAULT_CONFIG } from './index';

describe('core engine', () => {
  it('exposes a version', () => {
    expect(VERSION).toBe('0.1.0');
  });
  it('has a default config', () => {
    expect(DEFAULT_CONFIG.staleDays).toBeGreaterThan(0);
  });
});
