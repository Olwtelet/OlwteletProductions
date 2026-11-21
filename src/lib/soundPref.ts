// The sound preference of earlier versions of the site ("off" or "on", saved when a visitor used the header's sound
// control). The control is gone and the audio is always enabled (owner's request, 2026-11-21): the saved choice is
// erased at the first load, so it can never keep a visitor silent. Nothing is written any more.
export const SOUND_PREF_KEY = 'olwtelet:sound';

export function clearLegacySoundPref(): void {
  try {
    window.localStorage.removeItem(SOUND_PREF_KEY);
  } catch {
    // storage unavailable (private mode, blocked): there is nothing to erase
  }
}
