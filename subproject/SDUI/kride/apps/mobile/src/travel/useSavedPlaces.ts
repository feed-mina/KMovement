import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { getSavedState, refreshSavedPlaces, startSavedPlaces, subscribeSaved } from './savedPlaces';
import type { SavedState } from './savedPlaces';

const RETRY_MS = 30_000;

/**
 * The saved places of whoever is using the app. Reads the account again when
 * the screen opens and when the app comes back to the front, so a heart removed
 * on the web disappears here too, and retries by itself after a failure.
 */
export const useSavedPlaces = (apiBase: string): SavedState => {
  const saved = useSyncExternalStore(subscribeSaved, getSavedState);

  useEffect(() => {
    startSavedPlaces(apiBase);
    void refreshSavedPlaces();
    const watch = AppState.addEventListener('change', (next) => {
      if (next === 'active') void refreshSavedPlaces();
    });
    return () => watch.remove();
  }, [apiBase]);

  useEffect(() => {
    if (saved.sync !== 'error') return undefined;
    const timer = setTimeout(() => void refreshSavedPlaces(), RETRY_MS);
    return () => clearTimeout(timer);
  }, [saved]);

  return saved;
};
