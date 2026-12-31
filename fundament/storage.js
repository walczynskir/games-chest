import { createClockStore } from './vendor/games-chest-ui/game-clock.js?v=1.44.0-f33b3870163a';
import { snapshot, validId } from './session.js';
import { languages } from './strings.js';
import { rulesFor } from './engine.js';

export const storageKey = 'fundament';
const progressKey = storageKey + '.progress';
const clockStore = createClockStore(storageKey);
const { standardIds, scenicIds } = GamesChestThemeGallery.catalogue;
export const schema = {
  game: storageKey, languages,
  options: {
    showClock: value => typeof value === 'boolean',
    undo: value => typeof value === 'boolean',
    rules: value => typeof value?.solvable === 'boolean' && Object.keys(value).length === 1,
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
export function load() {
  const saved = read(storageKey);
  const previous = saved.preferences ?? {};
  let progress = read(storageKey + '.progress');
  if (!schema.validProgress(progress)) progress = { results: {}, unlocked: [] };
  const preferences = {
    language: languages.includes(previous.language) ? previous.language : 'pl',
    theme: [...standardIds, ...progress.unlocked].includes(previous.theme) ? previous.theme : 'classic',
    large: previous.large === true, contrast: previous.contrast === true,
    showClock: previous.showClock !== false,
    undo: previous.undo === true,
    rules: rulesFor(previous.rules),
  };
  return { saved, preferences, progress };
}

export function checkpoint(timing) {
  clockStore.checkpoint(timing);
}

// Restore the previous result map if the active deal cannot be written.
// The wake/clock checkpoint writer never owns history or permanent results.
export function persist(game, preferences, progress, timing) {
  const prior = localStorage.getItem(progressKey);
  const updated = JSON.stringify(progress);
  if (prior !== updated) localStorage.setItem(progressKey, updated);
  try {
    clockStore.write({ preferences, match: snapshot(game) }, timing);
  } catch (error) {
    if (prior === null) localStorage.removeItem(progressKey);
    else if (prior !== updated) localStorage.setItem(progressKey, prior);
    throw error;
  }
}
