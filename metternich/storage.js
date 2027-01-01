import { createClockStore } from './vendor/games-chest-ui/game-clock.js?v=1.51.3-e3a428a6dd27';
import { newMatch, resume, snapshot, validId } from './session.js?v=1.0.0';
import { rulesFor } from './engine.js?v=1.0.0';
import { languages } from './strings.js?v=1.0.0';

export const storageKey = 'metternich';
const progressKey = storageKey + '.progress';
const clockStore = createClockStore(storageKey);

export function backupSchema(scenicIds) {
  return {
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
}

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)) ?? {}; }
  catch { return {}; }
}

export function restore(schema, standardIds) {
  const saved = read(storageKey);
  const previous = saved.preferences ?? {};
  let progress = read(progressKey);
  if (!schema.validProgress(progress)) progress = { results: {}, unlocked: [] };
  const preferences = {
    language: languages.includes(previous.language) ? previous.language : 'pl',
    theme: [...standardIds, ...progress.unlocked].includes(previous.theme) ? previous.theme : 'classic',
    large: previous.large === true, contrast: previous.contrast === true,
    showClock: previous.showClock !== false,
    undo: previous.undo === true,
    rules: rulesFor(previous.rules),
  };
  const game = saved.match ? resume(saved.match) : newMatch(preferences.rules);
  const timing = game.id === saved.match?.id ? saved.timing : null;
  return { preferences, progress, game, timing, fresh: game.id !== saved.match?.id };
}

export function checkpoint(timing) {
  clockStore.checkpoint(timing);
}

// Restore the previous results if the corresponding deal could not be saved.
export function persist(game, preferences, progress, timing) {
  const previous = localStorage.getItem(progressKey);
  const updated = JSON.stringify(progress);
  if (previous !== updated) localStorage.setItem(progressKey, updated);
  try {
    clockStore.write({ preferences, match: snapshot(game) }, timing);
  } catch (error) {
    if (previous !== updated) {
      if (previous === null) localStorage.removeItem(progressKey);
      else localStorage.setItem(progressKey, previous);
    }
    throw error;
  }
}
