import { describe, it, expect } from 'vitest';
import { DEFAULT_SETTINGS } from './main';

describe('plugin settings', () => {
  it('has sane defaults', () => {
    expect(DEFAULT_SETTINGS.staleDays).toBe(90);
    expect(DEFAULT_SETTINGS.reviewField).toBe('reviewed');
    expect(DEFAULT_SETTINGS.archiveAfterDays).toBe(180);
  });
});
