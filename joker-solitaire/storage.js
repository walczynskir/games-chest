import { createClockStore } from './vendor/games-chest-ui/game-clock.js?v=1.51.4-226af67659e6';
import { snapshot, validId } from './session.js?v=1.0.0';
import { languages } from './strings.js?v=1.0.0';
import { mergeProgress } from './progress.js';

export const storageKey = 'joker-solitaire';
const progressKey = storageKey + '.progress';
const clockStore = createClockStore(storageKey);
const { scenicIds } = GamesChestThemeGallery.catalogue;
export const schema = {
  game: storageKey, languages,
  options: {
    showClock: value => typeof value === 'boolean',
    undo: value => typeof value === 'boolean',
    rules: value => typeof value?.autoFinish === 'boolean' && Object.keys(value).length === 1,
  },
  validProgress: data => data && typeof data.results === 'object' && data.results &&
    !Array.isArray(data.results) && Object.entries(data.results).every(([id, value]) =>
      validId(id) && ['won', 'lost', 'interrupted'].includes(value)) &&
    Object.keys(data).length === 2 && Array.isArray(data.unlocked) && data.unlocked.every(theme => scenicIds.includes(theme)),
};
function read(key) {
  try { return JSON.parse(localStorage.getItem(key)) ?? {}; }
  catch { return {}; }
}

export const saved = read(storageKey);
export function readProgress() {
  const value = read(progressKey);
  return schema.validProgress(value) ? value : { results: {}, unlocked: [] };
}

export function checkpoint(timing) {
  clockStore.checkpoint(timing);
}

// Keep results recorded in another tab. A failed second write must not
// leave an abandoned result attached to the still-current deal.
export function persist(game, preferences, progress, timing) {
  const previous = localStorage.getItem(progressKey);
  const merged = readProgress();
  mergeProgress(merged, progress);
  localStorage.setItem(progressKey, JSON.stringify(merged));
  try {
    clockStore.write({ preferences, match: snapshot(game) }, timing);
  } catch (error) {
    if (previous === null) localStorage.removeItem(progressKey);
    else localStorage.setItem(progressKey, previous);
    throw error;
  }
  return merged;
}
