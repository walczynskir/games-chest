import { validRules, rulesFor } from './engine.js?v=1.0.1';
import { createClockStore } from './vendor/games-chest-ui/game-clock.js?v=1.51.1-7352a0d09184';
import { languages } from './strings.js?v=1.0.1';
import { resume, snapshot, validId } from './session.js?v=1.0.1';

export const storageKey = 'klondike';
const { standardIds, scenicIds } = GamesChestThemeGallery.catalogue;
const clockStore = createClockStore(storageKey);

export const schema = {
  game: storageKey, languages,
  options: {
    rules: validRules,
    showClock: value => typeof value === 'boolean',
    undo: value => typeof value === 'boolean',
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

export function restore() {
  const saved = read(storageKey);
  const previous = saved.preferences ?? {};
  let progress = read(storageKey + '.progress');
  if (!schema.validProgress(progress)) progress = { results: {}, unlocked: [] };
  const preferences = {
    language: languages.includes(previous.language) ? previous.language : 'pl',
    theme: [...standardIds, ...progress.unlocked].includes(previous.theme) ? previous.theme : 'classic',
    large: previous.large === true, contrast: previous.contrast === true,
    showClock: previous.showClock !== false,
    rules: rulesFor(previous.rules),
    undo: previous.undo === true,
  };
  const game = resume(saved.match);
  const timing = game.id === saved.match?.id ? saved.timing : null;
  const pendingGC = Array.isArray(saved.pendingGC) ? saved.pendingGC : [];
  return { game, preferences, progress, timing, pendingGC, resumed: game.id === saved.match?.id };
}

export function persist(game, preferences, progress, timing, pendingGC = []) {
  const key = storageKey + '.progress';
  const previous = localStorage.getItem(key);
  const next = JSON.stringify(progress);
  if (next !== previous) localStorage.setItem(key, next);
  try {
    clockStore.write({ preferences, match: snapshot(game), ...(pendingGC.length ? {pendingGC} : {}) }, timing);
  } catch (error) {
    // A failed new deal must not charge a loss against the still-active game.
    if (previous !== next) {
      if (previous === null) localStorage.removeItem(key);
      else localStorage.setItem(key, previous);
    }
    throw error;
  }
}

export function checkpoint(timing) {
  clockStore.checkpoint(timing);
}

export function parseBackup(raw) {
  const imported = GamesChestBackup.parse(raw, schema);
  if (![...standardIds, ...imported.progress.unlocked].includes(imported.preferences.theme)) throw Error();
  return imported;
}
