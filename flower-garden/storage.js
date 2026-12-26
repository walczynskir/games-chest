import { createClockStore } from './vendor/games-chest-ui/game-clock.js?v=1.24.0-4b412a498737';
import { languages } from './strings.js?v=1.1.0';
import { resume, snapshot, validId } from './session.js?v=1.1.0';

export const storageKey = 'flower-garden';
const { standardIds, scenicIds } = GamesChestThemeGallery.catalogue;
const clockStore = createClockStore(storageKey);

export const schema = {
  game: storageKey, languages,
  options: {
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
    undo: previous.undo === true,
  };
  const game = resume(saved.match);
  const timing = game.id === saved.match?.id ? saved.timing : null;
  return { game, preferences, progress, timing, resumed: game.id === saved.match?.id };
}

export function persist(game, preferences, progress, timing) {
  localStorage.setItem(storageKey + '.progress', JSON.stringify(progress));
  clockStore.write({ preferences, match: snapshot(game) }, timing);
}

export function checkpoint(timing) {
  clockStore.checkpoint(timing);
}

export function parseBackup(raw) {
  // Version 1.0 backups included the finish option. Validate it, then discard it.
  const options = { ...schema.options };
  if (Object.hasOwn(JSON.parse(raw)?.configuration?.options ?? {}, 'rules')) {
    options.rules = value => typeof value?.auto === 'boolean' && Object.keys(value).length === 1;
  }
  const imported = GamesChestBackup.parse(raw, { ...schema, options });
  delete imported.preferences.rules;
  if (![...standardIds, ...imported.progress.unlocked].includes(imported.preferences.theme)) throw Error();
  return imported;
}
