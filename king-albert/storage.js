import { createClockStore } from './vendor/games-chest-ui/game-clock.js?v=1.51.1-7352a0d09184';
import { languages } from './strings.js?v=1.0.0';
import { validId, snapshot } from './session.js?v=1.0.0';
import { rulesFor } from './engine.js?v=1.0.0';

export function createStorage(storageKey, standardIds, scenicIds) {
  const schema = {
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
  const clockStore = createClockStore(storageKey);
  const key = storageKey + '.progress';

  // Do not register an abandonment if the replacement deal cannot be saved.
  function persist(preferences, progress, game, timing) {
    const previous = localStorage.getItem(key);
    const next = JSON.stringify(progress);
    if (previous !== next) localStorage.setItem(key, next);
    try {
      clockStore.write({ preferences, match: snapshot(game) }, timing);
    } catch (error) {
      if (previous !== next) {
        if (previous === null) localStorage.removeItem(key);
        else localStorage.setItem(key, previous);
      }
      throw error;
    }
  }

  return { saved: { ...saved, progress, preferences }, schema, persist, clockStore };
}
