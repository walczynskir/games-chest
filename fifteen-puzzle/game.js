import { bindGamePageFullscreen, bindGamePageOrientation, mountGamePage } from './vendor/games-chest-ui/game-page.js?v=1.15.0-85c30b876e3b';
import { mountGameHeader } from './vendor/games-chest-ui/game-header.js?v=1.15.0-85c30b876e3b';
import { bindSettingsInfo, mountSettingsDialog } from './vendor/games-chest-ui/shared-settings.js?v=1.15.0-85c30b876e3b';
import { renderUndoButtons, undoRedoText } from './vendor/games-chest-ui/shared-undo-redo.js?v=1.15.0-85c30b876e3b';
import { mountHistoryPanel } from './vendor/games-chest-ui/history-panel.js?v=1.15.0-85c30b876e3b';
import { mountGameClock, formatGameTime } from './vendor/games-chest-ui/game-clock.js?v=1.15.0-85c30b876e3b';
import { copy, languages } from './strings.js';
import { migrateSave } from './migration.js';
import { boards, variants, solved } from './engine.js';
import { newMatch, restore, act, navigate, snapshot } from './session.js?v=1.0.2';
import { mergeProgress, updateRewards, validResults } from './progress.js';
import { paint, pieceLabel, bindMoves, settleTile } from './view.js';
import { defaultResistance, resistanceLevels, validResistance, tightness } from './resistance.js';

const storageKey = 'fifteen-puzzle';
const byId = id => document.getElementById(id);
const root = document.documentElement;
const page = byId('game-page');
const board = byId('board');
const toolbar = byId('toolbar');
const gallery = GamesChestThemeGallery;
const { standardIds, scenicIds } = gallery.catalogue;
const themeIds = [...standardIds, ...scenicIds];
const legacyOptions = { undo: value => typeof value === 'boolean', variant: value => variants.includes(value) };
const schema = {
  game: storageKey, languages,
  options: { ...legacyOptions, resistance: validResistance },
  validProgress: data => data && validResults(data.results) &&
    Object.keys(data).length === 2 && Array.isArray(data.unlocked) && data.unlocked.every(theme => scenicIds.includes(theme)),
};
function read(key) {
  try { return JSON.parse(localStorage.getItem(key)) ?? {}; }
  catch { return {}; }
}
bindGamePageOrientation(document.body);

await migrateSave();
const saved = read(storageKey);
const previous = saved.preferences ?? {};
let progress = read(storageKey + '.progress');
if (!schema.validProgress(progress)) progress = { results: {}, unlocked: [] };
let preferences = {
  language: languages.includes(previous.language) ? previous.language : 'pl',
  theme: [...standardIds, ...progress.unlocked].includes(previous.theme) ? previous.theme : 'classic',
  large: previous.large === true, contrast: previous.contrast === true,
  undo: previous.undo === true,
  resistance: validResistance(previous.resistance) ? previous.resistance : defaultResistance,
  variant: variants.includes(previous.variant) ? previous.variant : 'classic',
};
let game = restore(saved.match) ?? newMatch(preferences.variant);
let stats = updateRewards(progress);
let fullscreen = false;
let saveFailed = false;
const labels = () => copy[preferences.language];
const pending = () => game.moves.length > 0 && !progress.results[game.id];

const clock = mountGameClock(byId('clock'), {
  language: preferences.language, cover: byId('play'),
  saved: game.id === saved.match?.id ? saved.match.timing : null,
  started: game.moves.length > 0, finished: Boolean(progress.results[game.id]),
  onCheckpoint() {
    // A background tab must not replace a newer match or its progress.
    if (read(storageKey).match?.id === game.id) saveMatch();
  },
  onPauseChange: draw,
});

function recordResult(interrupted = false) {
  if (!pending() || (!interrupted && !solved(game.variant, game.tiles))) return;
  const result = { variant: game.variant, moves: interrupted ? null : game.cursor };
  if (!interrupted && clock.finish()) {
    const timing = clock.snapshot();
    if (!timing.partial) result.ms = timing.ms;
  }
  progress.results[game.id] = result;
  stats = updateRewards(progress);
}

function saveMatch() {
  const match = { ...snapshot(game), timing: clock.snapshot() };
  try { localStorage.setItem(storageKey, JSON.stringify({ preferences, match })); }
  catch { saveFailed = true; }
}
function save() {
  try {
    localStorage.setItem(storageKey + '.progress', JSON.stringify(progress));
    saveFailed = false;
    saveMatch();
  } catch { saveFailed = true; }
}
function changePreferences(changes) {
  preferences = { ...preferences, ...changes };
  save();
  render();
}

const shelf = byId('history');
mountGamePage(page, {
  header: byId('game-header'), progress: byId('my-progress'), toolbar, board,
  main: page.querySelector('main'), footer: page.querySelector('footer'),
});
const refreshHeader = mountGameHeader(byId('game-header'), {
  brand: byId('brand'), language: byId('language'), theme: byId('theme'),
  contrast: byId('contrast'), textSize: byId('text-size'),
});

const renderProgress = GamesChestProgressOverview.mount({
  trigger: byId('my-progress'),
  dialog: byId('progress'),
  metricsList: byId('progress-metrics'),
});
const renderHelp = GamesChestHelpDialog.mount(byId('help-dialog'), {
  opener: byId('help'),
  restoreFocus: () => GamesChestToolbar.focus(byId('help')),
});
const resistance = () => preferences.resistance;
const updateTileFit = () => root.style.setProperty('--tile-fit', tightness(resistance()));
const slider = GamesChestLevelSlider.mount(byId('resistance-control'), { id: 'resistance', min: 0 });
const resistanceLabel = document.createElement('span');
resistanceLabel.className = 'setting-caption';
const resistanceTiming = document.createElement('small');
resistanceTiming.className = 'setting-timing';
slider.input.addEventListener('input', () => {
  preferences.resistance = slider.value;
  updateTileFit();
  save();
  showSaveResult();
});
const settings = mountSettingsDialog(byId('settings'), {
  opener: byId('settings-button'),
  sharedWindow: true,
  restoreFocus: () => GamesChestToolbar.focus(byId('settings-button')),
  onOpen() { settings.backup.status.textContent = ''; },
  backupScope: language => copy[language].backupHint,
  undoRedo: { read: () => preferences.undo, write: undo => changePreferences({ undo }),
    description: language => copy[language].undoHelp },
});
board.after(shelf);
const drawer = mountHistoryPanel(shelf, { layout: page });
const buttons = { undo: byId('undo'), redo: byId('redo') };

const puzzle = byId('puzzle');
function preview(entry) {
  const scene = document.createElement('span');
  scene.className = 'gc-theme-preview-scene puzzle-preview';
  scene.dataset.gcPalette = entry.id;
  const sample = document.createElement('span');
  paint(sample, 'classic', [1,2,3,4,5,6,7,8,9,10,null,12,13,14,11,15]);
  scene.append(sample);
  return scene;
}

function draw() {
  const { variant, tiles, cursor } = game;
  const { goal } = boards[variant];
  const text = labels();
  const correct = tiles.filter((n,i) => n !== null && n === goal[i]).length;
  byId('variant').textContent = text[variant];
  byId('count').textContent = cursor;
  byId('score').textContent = correct + ' / ' + (goal.length - 1);
  byId('instructions').textContent = text[solved(variant,tiles) ? 'win' : variant === 'peter' ? 'line' : 'choose'];
  puzzle.setAttribute('aria-label', text[variant] + ' · ' + text.moves + ' ' + cursor);
  paint(puzzle, variant, tiles, text);
  const target = byId('goal');
  if (target.dataset.shape !== variant) paint(target, variant);
  target.setAttribute('aria-label', text.goal + ' · ' + goal.map(n => n ?? text.empty).join(', '));
  renderUndoButtons(buttons, game.history, preferences.undo, clock.paused);
  drawer.update('moves', renderMoves);
  updateNewGame({ label: text.newGame, startLabel: text.newGame + ' · ' + text[preferences.variant],
    optionsLabel: text.options, confirmStart: pending() });
}

function themes() {
  const text = labels();
  return themeIds.map(id => {
    const reward = stats.rewards[id];
    return { id, label: gallery.catalogue.name(id, preferences.language),
      available: !reward || progress.unlocked.includes(id),
      reward: reward && { goal: reward.goal, count: reward.count, description: text[reward.label] } };
  });
}
const updateTheme = gallery.mountTrigger(byId('theme'), {
  dialog: byId('themes'),
  open: () => gallery.open(byId('themes'), {
    trigger: byId('theme'), current: preferences.theme, entries: themes(), preview,
    choose: theme => changePreferences({ theme }),
  }),
});

const reset = byId('new-game-dialog');
const openReset = GamesChestNewGameDialog.mount(reset, { sharedWindow: true });
const choices = byId('choices');
for (const variant of variants) {
  const row = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = 'variant';
  input.value = variant;
  const option = document.createElement('span');
  option.className = 'gc-new-game-dialog__option';
  const name = document.createElement('span');
  name.dataset.copy = variant;
  const mini = document.createElement('span');
  mini.setAttribute('aria-hidden', 'true');
  paint(mini, variant);
  option.append(mini, name);
  row.append(input, option);
  byId('variants').append(row);
}
const closeInfo = bindSettingsInfo(reset);
function ask(opener, options) {
  closeInfo();
  byId('reset-warning').hidden = !pending();
  choices.hidden = !options;
  reset.querySelector('form').elements.variant.value = preferences.variant;
  openReset({ opener });
  reset.querySelector('.gc-new-game-dialog__body').scrollTop = 0;
  if (options) reset.querySelector('input:checked').closest('label').scrollIntoView({block: 'nearest'});
}
const updateNewGame = GamesChestNewGame.mount(byId('new-game-controls'), {
  startId: 'new-game', optionsId: 'options', dialog: reset,
  onStart: opener => pending() ? ask(opener, false) : restart(preferences.variant),
  onOptions: opener => ask(opener, true),
});
reset.addEventListener('close', () => {
  if (reset.returnValue === 'restart') restart(reset.querySelector('form').elements.variant.value);
});
const refreshToolbar = GamesChestToolbar.mount(toolbar);

function restart(variant) {
  const next = newMatch(variant);
  recordResult(true);
  preferences.variant = variant;
  game = next;
  clock.reset();
  drawer.reset();
  GameVictory(false);
  save();
  render();
}

function commit(to, keyboard = false, fraction = 0) {
  GameVictory(false);
  const won = solved(game.variant, game.tiles);
  recordResult();
  save();
  if (won || saveFailed) render();
  else draw();
  const cell = puzzle.querySelector('[data-index="' + to + '"]');
  const space = puzzle.querySelector('.space');
  settleTile(cell, space.offsetLeft - cell.offsetLeft, space.offsetTop - cell.offsetTop, 1 - fraction, resistance());
  if (keyboard) (won ? byId('new-game') : cell).focus({ preventScroll: true });
  if (won) GameVictory(true, labels().win, puzzle);
}

bindMoves(puzzle, resistance, (from, keyboard, fraction) => {
  const to = game.tiles.indexOf(null);
  if (!clock.paused && act(game, from)) {
    clock.start();
    commit(to, keyboard, fraction);
  }
});
for (const [action, button] of Object.entries(buttons)) {
  button.addEventListener('click', () => {
    const to = game.tiles.indexOf(null);
    if (!clock.paused && navigate(game, action)) commit(to);
  });
}

const order = byId('log-order');
order.addEventListener('change', () => {
  renderMoves();
  byId('moves').querySelector('[data-gc-history-scroll]').scrollTop = 0;
});

let logKey;
function renderMoves() {
  const log = byId('log');
  byId('empty-log').hidden = game.cursor > 0;
  byId('log-sort').hidden = game.cursor < 2;
  const key = [game.id, order.value, preferences.language].join('/');
  // Only the last row changes on a normal move or undo.
  if (key !== logKey) log.replaceChildren();
  logKey = key;
  const descending = order.value === 'last';
  const latest = () => descending ? log.firstElementChild : log.lastElementChild;
  while (log.childElementCount > game.cursor) latest().remove();
  latest()?.removeAttribute('aria-current');
  const { points } = boards[game.variant];
  for (let i = log.childElementCount; i < game.cursor; i++) {
    const { from, to, tile } = game.moves[i];
    const [x,y] = points[from], [u,v] = points[to];
    const arrow = y === v ? (x < u ? '→' : '←') : y < v ?
      (x === u ? '↓' : x < u ? '↘' : '↙') : (x === u ? '↑' : x < u ? '↗' : '↖');
    const row = document.createElement('li');
    row.dataset.gcHistoryAnchor = i;
    row.textContent = (i + 1) + '. ' + pieceLabel(labels(), game.variant, tile) + ' ' + arrow;
    if (descending) log.prepend(row);
    else log.append(row);
  }
  latest()?.setAttribute('aria-current', 'step');
}

function showSaveResult() {
  settings.showSaveResult(!saveFailed, { scroll: false });
  byId('save-note').textContent = saveFailed ? labels().saveError : '';
}

function render() {
  const text = labels();
  if (root.lang !== preferences.language) GameVictory(false);
  clock.setLanguage(preferences.language);
  root.lang = preferences.language;
  root.dir = preferences.language === 'ar' ? 'rtl' : 'ltr';
  document.title = text.title + ' · Games Chest';
  document.querySelector('meta[name="apple-mobile-web-app-title"]').content = text.title;
  const manifest = document.querySelector('link[rel="manifest"]');
  const path = preferences.language === 'pl' ? 'manifest.webmanifest' : 'manifest-' + preferences.language + '.webmanifest';
  if (manifest.getAttribute('href') !== path) manifest.href = path;
  root.dataset.theme = root.dataset.gcPalette = preferences.contrast ? 'contrast' : preferences.theme;
  if (scenicIds.includes(root.dataset.theme)) root.dataset.scenicReward = root.dataset.theme;
  else delete root.dataset.scenicReward;
  root.toggleAttribute('data-large-text', preferences.large);
  root.classList.toggle('larger', preferences.large);
  byId('language').value = preferences.language;
  byId('language').setAttribute('aria-label', text.language);
  byId('contrast').setAttribute('aria-pressed', preferences.contrast);
  byId('contrast').setAttribute('aria-label', text.highContrast);
  byId('large').checked = preferences.large;
  board.setAttribute('aria-label', text.title);
  toolbar.setAttribute('aria-label', text.title);
  for (const element of document.querySelectorAll('[data-copy]')) {
    const value = text[element.dataset.copy];
    element.textContent = value;
  }
  byId('fullscreen').setAttribute('aria-pressed', fullscreen);
  byId("fullscreen").setAttribute("aria-label", fullscreen ? text.exitFullscreen : text.fullscreen);
  byId("help").setAttribute("aria-label", text.help);
  byId('fullscreen').querySelector('[data-gc-toolbar-label]').textContent = fullscreen ? text.exitFullscreen : text.fullscreen;
  updateTheme(gallery.catalogue.name(preferences.theme, preferences.language), text.theme);
  byId('theme').querySelector('.gc-theme-swatch').dataset.gcPalette = preferences.theme;
  renderHelp({ heading: text.help, closeLabel: text.close });
  const next = themes().find(entry => !entry.available);
  renderProgress({
    language: preferences.language, primary: { kind: 'completed', count: stats.wins },
    metrics: () => [[text.wins, stats.wins], [text.losses, stats.losses],
      [text.solvedVariants, stats.count + ' / ' + variants.length],
      ...variants.filter(id => stats.best[id]).flatMap(id => {
        const rows = [[text[id] + ' · ' + text.best, stats.best[id]]];
        if (stats.fastest[id] != null) rows.push([text[id] + ' · ' + text.fastest, formatGameTime(stats.fastest[id])]);
        return rows;
      })],
    rewards: { total: scenicIds.length, unlocked: progress.unlocked.length,
      next: next && { name: next.label, ...next.reward, detail: next.reward.description } },
  });
  settings.render(preferences.language);
  updateTileFit();
  resistanceTiming.textContent = text.immediate;
  resistanceLabel.replaceChildren(text.resistance + ' ', resistanceTiming);
  slider.set({
    label: resistanceLabel, value: resistance(), helpLabel: text.aboutOption, help: text.resistanceHelp,
    levels: resistanceLevels(preferences.language),
  });
  byId('resistance-value').dir = 'ltr';
  showSaveResult();
  for (const [key, button] of Object.entries(buttons)) {
    button.querySelector('[data-gc-toolbar-label]').textContent = undoRedoText(key, preferences.language);
    button.setAttribute("aria-label", undoRedoText(key, preferences.language));
  }
  shelf.querySelector('[data-gc-history-close]').setAttribute('aria-label', text.close);
  refreshHeader();
  draw();
  refreshToolbar();
}
byId('language').addEventListener('change', event => changePreferences({ language: event.target.value }));
byId('contrast').addEventListener('click', () => changePreferences({ contrast: !preferences.contrast }));
byId('large').addEventListener('change', event => changePreferences({ large: event.target.checked }));
bindGamePageFullscreen(page, {
  useNative: () => false,
  onChange(active) {
    fullscreen = active;
    render();
  },
});

const { exportButton, importButton, file, status } = settings.backup;
exportButton.addEventListener('click', () => {
  status.textContent = '';
  try {
    const backup = GamesChestBackup.stringify(preferences, progress, schema);
    const url = URL.createObjectURL(new Blob([backup], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'fifteen-puzzle.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { status.textContent = labels().exportError; }
});
let imported;
const confirmRestore = GamesChestDialogWindow.mountConfirmation(byId('restore'), {
  beforeConfirm() {
    mergeProgress(progress, imported.progress);
    stats = updateRewards(progress);
    changePreferences(imported.preferences);
    status.textContent = saveFailed ? labels().saveError : labels().backupDone;
  },
});
importButton.addEventListener('click', () => file.click());
file.addEventListener('change', async () => {
  const source = file.files[0];
  if (!source) return;
  status.textContent = '';
  try {
    if (source.size > GamesChestBackup.maxBytes) throw Error();
    const content = await source.text();
    const legacy = JSON.parse(content)?.configuration?.options?.resistance === undefined;
    imported = GamesChestBackup.parse(content, legacy ? { ...schema, options: legacyOptions } : schema);
    if (![...standardIds, ...imported.progress.unlocked].includes(imported.preferences.theme)) throw Error();
    byId('backup-preview').textContent = labels().backupPreview.replace('{count}', Object.keys(imported.progress.results).length);
    confirmRestore({ opener: importButton, heading: importButton.textContent, closeLabel: labels().close });
  } catch (error) {
    status.textContent = labels()[({ game: 'backupGame', version: 'backupVersion' })[error.code] ?? 'backupError'];
  } finally { file.value = ''; }
});
recordResult();
save();
render();
GamesChestWelcome.mount({
  game: storageKey,
  destination: byId('settings').querySelector('.settings-body'),
  getTitle: language => (copy[language] ?? copy.en).welcome,
  getContent: language => copy[language].rules,
});

// These classic scripts insert their panels before <main>, so start them after mountGamePage.
const { pwaInstall, pwaUpdate } = byId('game-entry').dataset;
for (const url of [pwaInstall, pwaUpdate]) {
  const script = document.createElement('script');
  script.src = url;
  if (url === pwaUpdate) script.dataset.versionUrl = 'version.json';
  document.head.append(script);
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    console.warn('Games Chest: could not register the service worker.');
  });
}
