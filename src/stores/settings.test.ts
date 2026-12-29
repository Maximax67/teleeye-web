import { afterEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '@/lib/storage';
import { initSettings, loadSettings, useSettings } from './settings';

describe('safe mode', () => {
  afterEach(() => useSettings.setState({ readOnly: false }));

  it('is off by default and survives a reload once switched on', () => {
    expect(loadSettings().readOnly).toBe(false);
    useSettings.getState().update({ readOnly: true });
    expect(loadSettings().readOnly).toBe(true);
  });

  it('is not switched off by "reset to defaults"', () => {
    useSettings.getState().update({ readOnly: true, textSize: 'large' });
    useSettings.getState().reset();
    expect(useSettings.getState()).toMatchObject({ readOnly: true, textSize: 'default' });
  });

  it('follows a change made in another tab', () => {
    window.matchMedia = (() => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    const dispose = initSettings();
    storage.setJSON(STORAGE_KEYS.settings, { ...loadSettings(), readOnly: true });
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.settings }));
    expect(useSettings.getState().readOnly).toBe(true);
    dispose();
  });
});
