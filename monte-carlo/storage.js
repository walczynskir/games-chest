import { resume, snapshot, validId } from './session.js?v=1.0.0';
import { validRules } from './engine.js?v=1.0.0';
import { languages } from './strings.js?v=1.0.0';

export const storageKey = 'monte-carlo';
const { standardIds, scenicIds } = GamesChestThemeGallery.catalogue;
export const schema = {
  game: storageKey, languages,
  options: {
    showClock: value => typeof value === 'boolean',
    undo: value => typeof value === 'boolean',
    rules: validRules,
  },
  validProgress: data => data && typeof data.results === 'object' && data.results &&
    !Array.isArray(data.results) && Object.entries(data.results).every(([id, value]) =>
      validId(id) && ['won', 'lost', 'interrupted'].includes(value)) &&
    Object.keys(data).length === 2 && Array.isArray(data.unlocked) && data.unlocked.every(theme => scenicIds.includes(theme)),
};
export function read(key) {
  try { return JSON.parse(localStorage.getItem(key)) ?? {}; }
  catch { return {}; }
}


export function load() {
  const saved = read(storageKey);
  const previous = saved.preferences ?? {};
  let progress = read(storageKey + '.progress');
  if (!schema.validProgress(progress)) progress = { results: {}, unlocked: [] };
  let preferences = {
    language: languages.includes(previous.language) ? previous.language : 'pl',
    theme: [...standardIds, ...progress.unlocked].includes(previous.theme) ? previous.theme : 'classic',
    large: previous.large === true, contrast: previous.contrast === true,
    showClock: previous.showClock !== false,
    undo: previous.undo === true,
    rules: validRules(previous.rules) ? previous.rules : 1,
  };
  let game = resume(saved.match);
  return { saved, preferences, progress, game };
}

export function saveSession(store, timing, game, preferences, progress) {
  localStorage.setItem(storageKey + '.progress', JSON.stringify(progress));
  store.write({ preferences, match: snapshot(game) }, timing);
}
