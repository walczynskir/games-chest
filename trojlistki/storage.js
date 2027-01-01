import { createClockStore } from './vendor/games-chest-ui/game-clock.js?v=1.51.2-02b19e0e5213';
import { validId, snapshot } from './session.js?v=1.0.1';
import { languages } from './strings.js?v=1.0.1';
import { rulesFor } from './engine.js?v=1.0.1';
import { mergeProgress } from './progress.js?v=1.0.1';

export const storageKey = 'trojlistki';
const progressKey = storageKey + '.progress';

export function openStorage({ standardIds, scenicIds }, storage = () => localStorage) {
  const clockStore = createClockStore(storageKey, storage);
  const schema = {
    game: storageKey, languages,
    options: {
      showClock: value => typeof value === 'boolean',
      undo: value => typeof value === 'boolean',
      rules: value => typeof value?.auto === 'boolean' && Object.keys(value).length === 1,
    },
    validProgress: data => data && typeof data.results === 'object' && data.results &&
      !Array.isArray(data.results) && Object.entries(data.results).every(([id, value]) =>
        validId(id) && ['won', 'lost', 'interrupted'].includes(value)) &&
      Object.keys(data).length === 2 && Array.isArray(data.unlocked) &&
      data.unlocked.every(theme => scenicIds.includes(theme)),
  };
  function read(key) {
    try { return JSON.parse(storage().getItem(key)) ?? {}; }
    catch { return {}; }
  }
  function load() {
    const saved = read(storageKey);
    const previous = saved.preferences ?? {};
    const record = read(progressKey);
    const progress = schema.validProgress(record) ? record : { results: {}, unlocked: [] };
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

  function write(game, timing, preferences, progress) {
    const db = storage();
    const previous = db.getItem(progressKey);
    // Keep the first recorded outcome even if a second tab has older results.
    const persisted = read(progressKey);
    if (schema.validProgress(persisted)) {
      mergeProgress(persisted, progress);
      Object.assign(progress, persisted);
    }
    const next = JSON.stringify(progress);
    if (previous !== next) db.setItem(progressKey, next);
    try {
      clockStore.write({ preferences, match: snapshot(game) }, timing);
    } catch (error) {
      if (previous === null) db.removeItem(progressKey);
      else if (previous !== next) db.setItem(progressKey, previous);
      throw error;
    }
  }
  return { schema, load, write, checkpoint: clockStore.checkpoint };
}
