import { createClockStore } from './vendor/games-chest-ui/game-clock.js?v=1.51.0-305997c5930b';
import { rulesFor } from './engine.js?v=1.0.0';
import { resume, snapshot, validId } from './session.js?v=1.0.0';
import { languages } from './strings.js?v=1.0.0';

export const storageKey = 'trojaczki';
const store = createClockStore(storageKey);
const { standardIds, scenicIds } = GamesChestThemeGallery.catalogue;
const schema = {
  game: storageKey, languages,
  options: {
    showClock: value => typeof value === 'boolean',
    undo: value => typeof value === 'boolean',
    rules: value => ['auto', 'manual'].includes(value),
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
  let progress = saved.progress;
  if (!schema.validProgress(progress)) progress = { results: {}, unlocked: [] };
  const preferences = {
    language: languages.includes(previous.language) ? previous.language : 'pl',
    theme: [...standardIds, ...progress.unlocked].includes(previous.theme) ? previous.theme : 'classic',
    large: previous.large === true, contrast: previous.contrast === true,
    showClock: previous.showClock !== false,
    undo: previous.undo === true,
    rules: rulesFor(previous.rules),
  };
  const game = resume(saved.match);
  const timing = game.id === saved.match?.id ? saved.timing : null;
  return { game, preferences, progress, timing, fresh: game.id !== saved.match?.id };
}

// The match, result and clock always reach storage in the same write.
export function persist(game, timing, preferences, progress) {
  store.write({ preferences, progress, match: snapshot(game) }, timing);
}

export const checkpoint = timing => store.checkpoint(timing);
export const exportBackup = (preferences, progress) => GamesChestBackup.stringify(preferences, progress, schema);
export function parseBackup(raw) {
  const data = GamesChestBackup.parse(raw, schema);
  if (![...standardIds, ...data.progress.unlocked].includes(data.preferences.theme)) throw Error('Locked theme');
  return data;
}
