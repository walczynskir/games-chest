import { mountSolitaireClock } from './vendor/games-chest-ui/game-clock.js?v=1.47.0-f63d7ffc3d5a';
import { mountCardPileViewer } from './vendor/games-chest-ui/card-pile.js?v=1.47.0-f63d7ffc3d5a';
import { bindGamePageFullscreen, bindGamePageOrientation, mountGamePage } from './vendor/games-chest-ui/game-page.js?v=1.47.0-f63d7ffc3d5a';
import { mountGameHeader } from './vendor/games-chest-ui/game-header.js?v=1.47.0-f63d7ffc3d5a';
import { bindSettingsInfo, mountSettingsDialog } from './vendor/games-chest-ui/shared-settings.js?v=1.47.0-f63d7ffc3d5a';
import { renderUndoButtons, undoRedoText } from './vendor/games-chest-ui/shared-undo-redo.js?v=1.47.0-f63d7ffc3d5a';
import { mountHistoryOrder, mountHistoryPanel } from './vendor/games-chest-ui/history-panel.js?v=1.47.0-f63d7ffc3d5a';
import { cardName, copy, languages } from './strings.js?v=1.0.0';
import {
  suits, suit, rank, columns, bases, reserves, baseSuit, joker, home,
  deal, move, accepts, targets, collected, outcome, rulesFor, finishPlan,
} from './engine.js?v=1.0.0';
import { newMatch, resume, act, navigate } from './session.js?v=1.0.0';
import { mergeProgress, updateRewards } from './progress.js';
import { storageKey, schema, saved, readProgress, persist, checkpoint } from './storage.js';

const byId = id => document.getElementById(id);
const root = document.documentElement;
const page = byId('game-page');
const board = byId('board');
const toolbar = byId('toolbar');
const gallery = GamesChestThemeGallery;
const { standardIds, scenicIds } = gallery.catalogue;
const themeIds = [...standardIds, ...scenicIds];
bindGamePageOrientation(document.body);

const previous = saved.preferences ?? {};
let progress = readProgress();
let preferences = {
  language: languages.includes(previous.language) ? previous.language : 'pl',
  theme: [...standardIds, ...progress.unlocked].includes(previous.theme) ? previous.theme : 'classic',
  large: previous.large === true, contrast: previous.contrast === true,
  showClock: previous.showClock !== false,
  undo: previous.undo === true,
  rules: rulesFor(previous.rules),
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

const clock = mountSolitaireClock(board, {
  language: preferences.language, saved: game.id === saved.match?.id ? saved.timing : null,
  started: game.moves.length > 0, finished: Boolean(outcome(game)),
  onCheckpoint() {
    try { checkpoint(clock.snapshot()); } catch { saveFailed = true; }
  },
  onPauseChange() {
    stack.reset();
    selected = null;
    render();
  },
});
const clockHost = board.querySelector('.gc-game-clock');
const clockRow = clockHost.parentElement;

function save() {
  try {
    progress = persist(game, preferences, progress, clock.snapshot());
    stats = updateRewards(progress);
    saveFailed = false;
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
function card(id, state = game) {
  if (joker(id)) {
    const wild = state.wild[id];
    const index = wild ? indexName(faces[wild.rank - 1]) : '★';
    const color = wild ? (wild.red ? labels().red : labels().black) : '';
    // The shared renderer uses suit for ink. The joker has its own emblem
    // instead of a suit, also in the viewer, drag preview and flights.
    return { id, rank: 'joker', state: 'joker', index, suit: wild?.red ? '♥' : '♠',
      label: [labels().joker, id - 51, color, wild ? index : ''].filter(Boolean).join(' ') };
  }
  const value = faces[rank(id) - 1];
  const index = indexName(value);
  return { id, rank: value, index, suit: suits[suit(id)], label: cardName(labels(), value, suit(id)) };
}

function indexName(value) {
  return preferences.language === 'pl' ? ({ J: 'W', Q: 'D' })[value] ?? value : value;
}

function pileName(i) {
  if (columns.includes(i)) return labels().column + ' ' + (i + 1);
  if (bases.includes(i)) return labels().base + ' ' + labels().suits.split(' ')[baseSuit(i)];
  return labels().reserve + ' ' + (reserves.indexOf(i) + 1);
}

function preview(entry) {
  const scene = document.createElement('span');
  scene.className = 'gc-theme-preview-scene joker-solitaire-preview';
  scene.dataset.gcPalette = entry.id;
  scene.dir = 'ltr';
  for (const ids of [[38, 24, 10], [52, 33, 19], [49, 35, 21], [45, 5, 17], [12, 50, 36]]) {
    const pile = document.createElement('span');
    GamesChestSolitaireLayout.renderPile(pile, { cards: ids.map(id => card(id, { wild: {} })), label: labels().column });
    scene.append(pile);
  }
  return scene;
}

const hosts = game.piles.map((_, i) => {
  const host = document.createElement('div');
  host.dataset.pile = i;
  return host;
});
byId('bases').append(...bases.map(i => hosts[i]));
byId('columns').append(...columns.map(i => hosts[i]));
byId('supply').append(...reserves.map(i => hosts[i]));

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
  onDoubleTap(from) {
    const to = targets(game, from).find(i => bases.includes(i) || reserves.includes(i));
    return to !== undefined && play(from, to);
  },
});
felt.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    const i = selected;
    selected = null;
    stack.reset();
    draw();
    if (i != null) focusCard(i);
  }
});

const columnView = mountCardPileViewer({
  id: 'column-view', labels, beforeOpen: () => stack.reset(),
  restoreFocus: host => focusCard(hosts.indexOf(host)),
});

function draw() {
  const text = labels();
  const piles = game.piles;
  const possible = selected == null ? [] : targets(game, selected);
  const result = outcome(game);
  const count = collected(game);
  byId('score').textContent = count + ' / 52';
  byId('meter').value = count;
  const prompt = selected == null ? 'chooseCard' : possible.length ? 'land' : 'blocked';
  byId('instructions').textContent = text[result === 'won' ? 'win' : result === 'lost' ? 'noJumps' : prompt];
  for (const [i, pile] of piles.entries()) {
    const column = columns.includes(i);
    const foundation = bases.includes(i);
    const label = pileName(i);
    GamesChestSolitaireLayout.renderPile(hosts[i], {
      preview: column ? columnView : undefined,
      kind: column ? 'tableau' : foundation ? 'foundation' : 'reserve',
      cards: (column ? pile : pile.slice(-1)).map(id => card(id)),
      count: pile.length, label, showCount: foundation,
      marker: column ? '+' : '★',
      bind(button, { card, empty }) {
        const legal = possible.includes(i);
        const movable = !result && !foundation && !empty;
        if (movable && targets(game, i).length) button.dataset.playable = '';
        stack.bind(button, { ref: i, value: card?.id, selected, movable, count: 1, legal });
        if (legal) button.setAttribute('aria-label', button.getAttribute('aria-label') + ' · ' + text.land);
        if (!movable && !legal) button.tabIndex = -1;
        if (result) button.disabled = true;
      },
    });
    if (column || reserves.includes(i)) pile.forEach((id, depth) => {
      if (joker(id)) hosts[i].children[depth].dataset.joker = home(id);
    });
    hosts[i].title = label;
  }
}

// The shared stack hides the lifted card. Switch the newly exposed face
// to the same adaptive format as a normal top card until drop or cancel.
const liftObserver = new MutationObserver(records => {
  for (const { target } of records) {
    const below = target.previousElementSibling;
    if (!below || !target.isConnected) continue;
    const i = Number(target.parentElement.dataset.pile);
    const id = game.piles[i].at(-2);
    const edge = target.hasAttribute('data-gc-stack-lifted') ? 'center' : 'top';
    below.replaceChildren(GamesChestPlayingCard.face(card(id), 'solitaire', { edge }));
  }
});
liftObserver.observe(byId('columns'), { subtree: true, attributeFilter: ['data-gc-stack-lifted'] });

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
const automatic = reset.querySelector('[value=auto]');
const manual = reset.querySelector('[value=manual]');
bindSettingsInfo(reset);
const dealDialog = GamesChestNewGameDialog.mountSolitaire(reset, {
  pending,
  prepare() {
    (preferences.rules.autoFinish ? automatic : manual).checked = true;
  },
  onDeal(action) {
    restart(action === 'new' ? { autoFinish: automatic.checked } : undefined, action === 'replay');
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

function restart(rules = preferences.rules, repeat = false) {
  const next = repeat ? GamesChestNewGameDialog.replayMatch(game, resume) : newMatch(rules);
  const nextPreferences = { ...preferences, rules };
  const nextProgress = structuredClone(progress);
  if (pending()) nextProgress.results[game.id] = 'interrupted';
  try {
    progress = persist(next, nextPreferences, nextProgress, null);
  } catch {
    saveFailed = true;
    render();
    return;
  }
  game = next;
  previousCountGC = coinCount();
  preferences = nextPreferences;
  stats = updateRewards(progress);
  clock.reset();
  drawer.reset();
  commit();
  showDeal();
}

function showDeal() {
  motion.dealSolitaire({
    groups: [byId('bases'), byId('columns'), byId('supply')],
  });
}

function coinCount() { return collected(game); }
let previousCountGC = coinCount();

function commit(live = false) {
  stack.reset();
  selected = null;
  const result = outcome(game);
  if (game.moves.length) clock.start();
  if (result) clock.finish();
  const progressGC = coinCount();
  const milestoneGC = 26;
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

// A move can also release one or both jokers. Their return is part of
// the same undo step. Each automatic foundation play gets its own step.
function transition(from, to, mode, origins) {
  const flights = [];
  const covered = new Set();
  function add(start, dest) {
    const under = bases.includes(dest) && !covered.has(dest) ? motion.capture(topCard(dest)) : null;
    covered.add(dest);
    flights.push({ from: start, dest, under });
  }
  const plan = mode === 'move' ? finishPlan(game) : [];
  const trigger = game.piles[to].at(-1);
  const start = origins?.[0] ?? motion.capture(topCard(from));
  if (!plan.length || !columns.includes(to)) add(start, to);
  for (const [source, dest] of plan) {
    const pile = game.piles[source];
    const id = pile.at(-1);
    const origin = id === trigger ? start : motion.capture(hosts[source].children[pile.length - 1]);
    add(origin, dest);
    act(game, source, dest);
  }
  for (const reserve of reserves) {
    if (from === reserve || to === reserve || !game.piles[reserve].length) continue;
    const old = felt.querySelector('[data-joker="' + reserve + '"]');
    if (old && old.parentElement !== hosts[reserve]) add(motion.capture(old), reserve);
  }
  const result = commit(mode === 'move');
  lastFocus = topCard(to);
  if (mode === 'move' && !result) focusCard(to);
  motion.playSolitaire(flights.map(({ from, dest, under }) => ({ from, to: topCard(dest), under })), mode, {
    result,
    onWin: () => GameVictory(true, labels().win, felt),
    onLoss() {
      byId('defeat-reason').textContent = labels().noJumps;
      defeatWindow.render({ heading: labels().defeat, closeLabel: labels().close });
      defeatWindow.open();
    },
  });
}

function play(from, to, origins) {
  if (clock.paused || outcome(game)) return false;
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
  const replay = deal(game.cards, game.rules);
  const names = game.moves.slice(0, game.cursor).map(([from, to]) => {
    const pile = replay.piles[from];
    const id = pile.at(-1);
    const name = card(id, replay).label;
    move(replay, from, to);
    if (reserves.includes(from)) return card(id, replay).label;
    return name;
  });
  for (let offset = 0; offset < game.cursor; offset++) {
    const i = order.index(offset);
    const [from, to] = game.moves[i];
    const row = document.createElement('li');
    row.dataset.gcHistoryAnchor = i;
    if (i === game.cursor - 1) row.setAttribute('aria-current', 'step');
    row.textContent = (i + 1) + '. ' + names[i] +
      ' · ' + pileName(from) + (root.dir === 'rtl' ? ' ← ' : ' → ') + pileName(to);
    log.append(row);
  }
}

function renderHelpText(element, text) {
  const parts = text.split(/([A0-9]+[♥♦♣♠])/u);
  element.replaceChildren(...parts.map((part, i) => {
    if (i % 2 === 0) return part;
    const symbol = part.at(-1);
    const example = document.createElement('bdi');
    example.dir = 'ltr';
    example.dataset.gcSuit = symbol;
    example.setAttribute('role', 'img');
    example.setAttribute('aria-label', cardName(labels(), part.slice(0, -1), suits.indexOf(symbol)));
    example.textContent = part;
    return example;
  }));
}

function introduction(text) {
  return text.rules + ' ' + text.playHelp + ' ' + text.jokerHelp;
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
  byId('columns').setAttribute('aria-label', text.columns);
  byId('supply').setAttribute('aria-label', text.reserve);
  byId('bases').setAttribute('aria-label', text.bases);
  toolbar.setAttribute('aria-label', text.title);
  byId('help-dialog').querySelector('[data-copy=autoFinish]').hidden = !game.rules.autoFinish;
  for (const element of document.querySelectorAll('[data-copy]')) {
    const key = element.dataset.copy;
    const value = text[key];
    if (element.closest('#help-dialog')) renderHelpText(element, value);
    else element.textContent = value;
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
    link.download = 'joker-solitaire.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { showBackupMessage('exportError'); }
});
let imported;
const confirmRestore = GamesChestDialogWindow.mountConfirmation(byId('restore'), {
  beforeConfirm() {
    const merged = structuredClone(progress);
    mergeProgress(merged, imported.progress);
    updateRewards(merged);
    const next = { ...preferences, ...imported.preferences };
    try {
      progress = persist(game, next, merged, clock.snapshot());
      preferences = next;
      stats = updateRewards(progress);
      saveFailed = false;
    } catch { saveFailed = true; }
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
