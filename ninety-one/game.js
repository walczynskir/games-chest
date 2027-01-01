import { createClockStore, mountSolitaireClock } from './vendor/games-chest-ui/game-clock.js?v=1.51.2-02b19e0e5213';
import { mountCardPileViewer } from './vendor/games-chest-ui/card-pile.js?v=1.51.2-02b19e0e5213';
import { bindGamePageFullscreen, bindGamePageOrientation, mountGamePage } from './vendor/games-chest-ui/game-page.js?v=1.51.2-02b19e0e5213';
import { mountGameHeader } from './vendor/games-chest-ui/game-header.js?v=1.51.2-02b19e0e5213';
import { mountSettingsDialog } from './vendor/games-chest-ui/shared-settings.js?v=1.51.2-02b19e0e5213';
import { renderUndoButtons, undoRedoText } from './vendor/games-chest-ui/shared-undo-redo.js?v=1.51.2-02b19e0e5213';
import { mountHistoryOrder, mountHistoryPanel } from './vendor/games-chest-ui/history-panel.js?v=1.51.2-02b19e0e5213';
import { cardName, copy, languages } from './strings.js?v=1.0.0';
import { suits, suit, rank, goal, deal, move, accepts, score, outcome } from './engine.js?v=1.0.0';
import { newMatch, resume, act, navigate, snapshot, validId } from './session.js?v=1.0.0';
import { mergeProgress, updateRewards } from './progress.js';

const storageKey = 'ninety-one';
const byId = id => document.getElementById(id);
const root = document.documentElement;
const page = byId('game-page');
const board = byId('board');
const toolbar = byId('toolbar');
const gallery = GamesChestThemeGallery;
const { standardIds, scenicIds } = gallery.catalogue;
const themeIds = [...standardIds, ...scenicIds];
const schema = {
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

bindGamePageOrientation(document.body);

const saved = read(storageKey);
const previous = saved.preferences ?? {};
let progress = saved.progress;
if (!schema.validProgress(progress)) progress = { results: {}, unlocked: [] };
let preferences = {
  language: languages.includes(previous.language) ? previous.language : 'pl',
  theme: [...standardIds, ...progress.unlocked].includes(previous.theme) ? previous.theme : 'classic',
  large: previous.large === true, contrast: previous.contrast === true,
  showClock: previous.showClock !== false,
  undo: previous.undo === true,
};
let game = resume(saved.match);
let stats = updateRewards(progress);
let selected = null;
let fullscreen = false;
let saveFailed = false;
const labels = () => copy[preferences.language];
const pending = () => game.moves.length > 0 && !progress.results[game.id];

function recordResult(result) {
  if (!result || !pending()) return;
  progress.results[game.id] = result;
  stats = updateRewards(progress);
}

const clockStore = createClockStore(storageKey);
const clock = mountSolitaireClock(board, {
  language: preferences.language, saved: game.id === saved.match?.id ? saved.timing : null,
  started: game.moves.length > 0, finished: Boolean(outcome(game)),
  onCheckpoint() {
    try { clockStore.checkpoint(clock.snapshot()); } catch { saveFailed = true; }
  },
  onPauseChange(paused) {
    stack.reset();
    selected = null;
    render();
  },
});
const clockHost = board.querySelector('.gc-game-clock');
const clockRow = clockHost.parentElement;

// One write keeps the deal, its first result and its timer consistent on failure.
function save(next = game, timing = clock.snapshot()) {
  try {
    clockStore.write({ preferences, progress, match: snapshot(next) }, timing);
    saveFailed = false;
    return true;
  } catch {
    saveFailed = true;
    return false;
  }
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
const settings = mountSettingsDialog(byId('settings'), {
  opener: byId('settings-button'),
  sharedWindow: true,
  restoreFocus: () => GamesChestToolbar.focus(byId('settings-button')),
  backupScope: language => copy[language].backupHint,
  undoRedo: { read: () => preferences.undo, write: undo => changePreferences({ undo }),
    description: language => copy[language].undoHelp },
});
board.after(shelf);
const drawer = mountHistoryPanel(shelf, { layout: page });
const buttons = { undo: byId('undo'), redo: byId('redo') };

const felt = byId('felt');
const motion = GamesChestCardMotion.mount(felt);
const faces = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
function card(id) {
  const value = faces[rank(id) - 1];
  const index = indexName(value);
  return { id, rank: value, index, suit: suits[suit(id)], label: cardName(labels(), value, suit(id)) };
}

function indexName(value) {
  return preferences.language === 'pl' ? ({ J: 'W', Q: 'D' })[value] ?? value : value;
}

const pileName = i => labels().pile + ' ' + (i + 1);

function preview(entry) {
  const scene = document.createElement('span');
  scene.className = 'gc-theme-preview-scene ninety-one-preview';
  scene.dataset.gcPalette = entry.id;
  scene.dir = 'ltr';
  for (const id of [38, 17, 44, 21, 12, 32, 8, 24, 23, 0, 29, 34, 50]) {
    const pile = document.createElement('span');
    GamesChestSolitaireLayout.renderPile(pile, {
      direction: 'stack', cards: [card(id)], count: 4, label: labels().pile,
    });
    scene.append(pile);
  }
  return scene;
}

const hosts = game.piles.map((_, i) => {
  const host = document.createElement('div');
  host.dataset.pile = i;
  return host;
});
hosts.at(-1).setAttribute('data-gc-landscape-controls-target', '');
felt.append(...hosts);

const topCard = i => hosts[i].lastElementChild;
let lastFocus;
function focusCard(ref) {
  lastFocus = topCard(ref);
  if (lastFocus.disabled) {
    lastFocus = felt.querySelector('button:enabled') ?? byId('new-game');
  }
  lastFocus.focus({ preventScroll: true });
}

const stack = GamesChestCardStack.mount(felt, {
  key: i => i, motion, touchTarget: 'card',
  canDrop: (from, to) => !clock.paused && accepts(game, from, to),
  onSelect(ref, target) {
    selected = ref;
    draw();
    focusCard(target);
  },
  onMove: play,
  onDoubleTap: inspectPile,
});
felt.addEventListener('keydown', event => {
  if (event.key.toLowerCase() === 'i' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const pile = event.target.closest('[data-pile]');
    if (pile) inspectPile(Number(pile.dataset.pile));
  }
  if (event.key === 'Escape') {
    const i = selected;
    selected = null;
    stack.reset();
    draw();
    if (i != null) focusCard(i);
  }
});

const viewer = mountCardPileViewer({
  id: 'pile-view', labels,
  restoreFocus: host => focusCard(hosts.indexOf(host)),
});

// The viewer uses its own click binding. Keep single taps on the board for play.
function inspectPile(i) {
  if (clock.paused) return false;
  stack.reset();
  selected = null;
  draw();
  const pile = game.piles[i];
  const trigger = document.createElement('button');
  viewer.bind(trigger, {
    host: hosts[i], label: pileName(i) + ' · ' + pile.length, first: true,
    cards: [...Array(pile.length - 1).fill(null), card(pile.at(-1))],
    backLabel: labels().back,
  });
  trigger.click();
  return true;
}

function draw() {
  const text = labels();
  const result = outcome(game);
  const { total, danger, aces, kings } = score(game);
  const delta = goal - total;
  const reading = total + ' / ' + goal;
  byId('score').textContent = reading;
  const meter = byId('meter');
  meter.value = meter.max - Math.abs(delta);
  meter.setAttribute('aria-valuetext', reading);
  const hint = selected != null ? text.land : danger ? text.clear :
    text.chooseCard + ' \u2066' + (delta > 0 ? '+' : '−') + Math.abs(delta) + '\u2069';
  const loss = [aces >= 3 && text.aces, kings >= 3 && text.kings].filter(Boolean).join(' · ');
  byId('instructions').textContent = result === 'won' ? text.win : result === 'lost' ? loss : hint;
  for (const [i, pile] of game.piles.entries()) {
    const legal = accepts(game, selected, i);
    const label = pileName(i);
    GamesChestSolitaireLayout.renderPile(hosts[i], {
      direction: 'stack', cards: [card(pile.at(-1))], count: pile.length, label, showCount: true,
      bind(button, { card }) {
        if (result) {
          button.disabled = true;
          return;
        }
        const movable = pile.length > 1;
        const stockBelow = movable ? { count: pile.length - 1 } : undefined;
        stack.bind(button, { ref: i, value: card.id, selected, movable, stockBelow, count: 1, legal });
        if (legal) button.setAttribute('aria-label', button.getAttribute('aria-label') + ' · ' + text.land);
        if (!movable && !legal) {
          button.addEventListener('click', () => { byId('instructions').textContent = text.last; });
          button.addEventListener('dblclick', () => inspectPile(i));
        }
      },
    });
  }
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
const dealDialog = GamesChestNewGameDialog.mountSolitaire(reset, {
  pending,
  onDeal(action) {
    restart(action === 'replay');
  },
});
const updateNewGame = GamesChestNewGame.mount(byId('new-game-controls'), {
  startId: 'new-game', optionsId: 'new-game-options', dialog: reset,
  onOptions: dealDialog.onOptions,
  onStart: dealDialog.onStart,
});
reset.addEventListener('close', () => {
  // Rotation can hide the opener while the dialog is open.
  if (toolbar.inert) GamesChestToolbar.focus(byId('new-game'));
});
const refreshToolbar = GamesChestToolbar.mount(toolbar);

const defeat = byId('defeat');
const defeatWindow = GamesChestDialogWindow.mount(defeat, {
  accentHeader: true,
  restoreFocus() {
    (lastFocus?.isConnected ? lastFocus : byId('new-game')).focus({ preventScroll: true });
  },
});
byId('view-board').addEventListener('click', () => defeat.close());
byId('play-again').addEventListener('click', () => {
  defeat.close();
  restart();
});

function restart(repeat = false) {
  const next = newMatch(repeat ? game.cards : undefined);
  const oldProgress = progress;
  progress = structuredClone(progress);
  recordResult('interrupted');
  if (!save(next, null)) {
    progress = oldProgress;
    stats = updateRewards(progress);
    render();
    byId('instructions').textContent = labels().saveError;
    return;
  }
  game = next;
  previousCountGC = coinCount();
  clock.reset();
  drawer.reset();
  stack.reset();
  selected = null;
  GameVictory(false);
  render();
  showDeal();
}

function showDeal() {
  motion.dealSolitaire({ groups: [felt] });
}

function coinCount() { return 0; }
let previousCountGC = coinCount();

function commit(live = false) {
  stack.reset();
  selected = null;
  const result = outcome(game);
  if (game.moves.length) clock.start();
  if (result) clock.finish();
  const progressGC = coinCount();
  const milestoneGC = Infinity;
  if (live && (result === 'won' || (previousCountGC < milestoneGC && progressGC >= milestoneGC))) {
    const receipt = JSON.stringify([game.cards, game.variant, game.rules]);
    window.GamesChestCoins?.submit(receipt, { progress:progressGC, won:result === 'won' });
  }
  previousCountGC = progressGC;
  recordResult(result);
  save();
  render();
  GameVictory(false);
  return result;
}

function transition(from, to, mode, origins) {
  const start = origins?.[0] ?? motion.capture(topCard(from));
  const under = motion.capture(topCard(to));
  const result = commit(mode === 'move');
  lastFocus = topCard(to);
  if (!result && mode === 'move') focusCard(to);
  if (result) lastFocus = byId('new-game');
  motion.playSolitaire([{ from: start, to: topCard(to), under }], mode, {
    result,
    onWin: () => GameVictory(true, labels().win, felt),
    onLoss() {
      byId('defeat-reason').textContent = byId('instructions').textContent;
      defeatWindow.render({ heading: labels().defeat, closeLabel: labels().close });
      defeatWindow.open();
    },
  });
}

function play(from, to, origins) {
  if (clock.paused) return false;
  if (!act(game, from, to)) {
    byId('instructions').textContent = labels().invalid;
    return false;
  }
  transition(from, to, 'move', origins);
  return true;
}

for (const [action, button] of Object.entries(buttons)) {
  button.addEventListener('click', () => {
    if (clock.paused) return;
    const path = navigate(game, action);
    if (path) transition(...path, action);
  });
}

const order = mountHistoryOrder(byId('log-sort'), {
  list: byId('log'),
  onChange: renderMoves
});

function renderMoves() {
  const log = byId('log');
  byId('empty-log').hidden = game.cursor > 0;
  order.update(game.cursor, preferences.language);
  log.replaceChildren();
  const replay = deal(game.cards);
  const names = game.moves.slice(0, game.cursor).map(([from, to]) => {
    const name = card(replay.piles[from].at(-1)).label;
    move(replay, from, to);
    return name + ' · ' + pileName(from) + (root.dir === 'rtl' ? ' ← ' : ' → ') +
      pileName(to) + ' · ' + labels().total + ' ' + score(replay).total;
  });
  for (let offset = 0; offset < game.cursor; offset++) {
    const i = order.index(offset);
    const [from, to] = game.moves[i];
    const row = document.createElement('li');
    row.dataset.gcHistoryAnchor = i;
    if (i === game.cursor - 1) row.setAttribute('aria-current', 'step');
    row.textContent = (i + 1) + '. ' + names[i];
    log.append(row);
  }
}

function introduction(text) {
  return [text.rules, text.playHelp, text.dangerHelp].join(' ');
}

function render() {
  const text = labels();
  root.lang = preferences.language;
  clock.setLanguage(preferences.language);
  byId('show-clock').checked = preferences.showClock;
  // Detach only the display. Always keep Resume reachable while paused.
  if (!preferences.showClock && !clock.paused) clockHost.remove();
  else if (!clockHost.isConnected) clockRow.append(clockHost);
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
    element.textContent = text[element.dataset.copy];
  }
  byId('fullscreen').setAttribute('aria-pressed', fullscreen);
  byId("fullscreen").setAttribute("aria-label", fullscreen ? text.exitFullscreen : text.fullscreen);
  byId("help").setAttribute("aria-label", text.help);
  byId('fullscreen').querySelector('[data-gc-toolbar-label]').textContent = fullscreen ? text.exitFullscreen : text.fullscreen;
  updateTheme(gallery.catalogue.name(preferences.theme, preferences.language), text.theme);
  byId('theme').querySelector('.gc-theme-swatch').dataset.gcPalette = preferences.theme;
  updateNewGame({ label: text.newGame, optionsLabel: text.gameOptions, confirmStart: pending() });
  renderHelp({ heading: text.help, closeLabel: text.close });
  const next = themes().find(entry => !entry.available);
  renderProgress({
    language: preferences.language, primary: { kind: 'completed', count: stats.completed },
    solitaire: () => ({
      outcomes: Object.values(progress.results).map(result => result === 'won' ? 'win' : 'loss'),
      lossLabel: text.losses,
      extraMetrics: [[text.attempts, stats.completed]],
    }),
    rewards: { total: scenicIds.length, unlocked: progress.unlocked.length,
      next: next && { name: next.label, ...next.reward, detail: next.reward.description } },
  });
  settings.render(preferences.language);
  if (backupMessage) status.textContent = text[backupMessage];
  settings.showSaveResult(!saveFailed, { scroll: false });
  byId('save-note').textContent = saveFailed ? text.saveError : '';
  for (const [key, button] of Object.entries(buttons)) {
    button.querySelector('[data-gc-toolbar-label]').textContent = undoRedoText(key, preferences.language);
    button.setAttribute("aria-label", undoRedoText(key, preferences.language));
  }
  renderUndoButtons(buttons, game.history, preferences.undo, clock.paused);
  shelf.querySelector('[data-gc-history-close]').setAttribute('aria-label', text.close);
  drawer.update('moves', () => renderMoves());
  refreshHeader();
  draw();
  refreshToolbar();
}
byId('show-clock').addEventListener('change', event => changePreferences({ showClock: event.target.checked }));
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
let backupMessage;
function showBackupMessage(key) {
  backupMessage = key;
  status.textContent = labels()[key];
}
exportButton.addEventListener('click', () => {
  try {
    const backup = GamesChestBackup.stringify(preferences, progress, schema);
    const url = URL.createObjectURL(new Blob([backup], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ninety-one.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { showBackupMessage('exportError'); }
});
let imported;
const confirmRestore = GamesChestDialogWindow.mountConfirmation(byId('restore'), {
  beforeConfirm() {
    const old = { progress, preferences, stats };
    progress = structuredClone(progress);
    mergeProgress(progress, imported.progress);
    stats = updateRewards(progress);
    preferences = imported.preferences;
    if (!save()) ({ progress, preferences, stats } = old);
    render();
    showBackupMessage(saveFailed ? 'saveError' : 'backupDone');
  },
});
importButton.addEventListener('click', () => file.click());
file.addEventListener('change', async () => {
  const source = file.files[0];
  if (!source) return;
  try {
    if (source.size > GamesChestBackup.maxBytes) throw Error();
    const raw = await source.text();
    imported = GamesChestBackup.parse(raw, schema);
    if (![...standardIds, ...imported.progress.unlocked].includes(imported.preferences.theme)) throw Error();
    byId('backup-preview').textContent = labels().backupPreview.replace('{count}', Object.keys(imported.progress.results).length);
    confirmRestore({ opener: importButton, heading: labels().backupImport, closeLabel: labels().close });
  } catch (error) {
    showBackupMessage(({ game: 'backupGame', version: 'backupVersion' })[error.code] ?? 'backupError');
  } finally { file.value = ''; }
});
recordResult(outcome(game));
save();
render();
GamesChestWelcome.mount({
  game: storageKey,
  destination: byId('settings').querySelector('.settings-body'),
  getTitle: language => (copy[language] ?? copy.en).welcome,
  getContent: language => introduction(copy[language]),
});

if (saved.match?.id !== game.id) showDeal();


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

window.GamesChestCoins?.configure({
  sky:()=>themes().find(entry=>entry.id==='starry-sky'),
  saved:()=>JSON.parse(localStorage.getItem(storageKey+'.progress'))?.unlocked?.includes('starry-sky'),
  grant() {
    if (!progress.unlocked.includes('starry-sky')) {
      progress.unlocked.push('starry-sky');
      save();
    }
  },
  use:()=>changePreferences({theme:'starry-sky',contrast:false}),
  units:()=>labels().bases || labels().base
});
