import { mountSolitaireClock } from './vendor/games-chest-ui/game-clock.js?v=1.51.0-305997c5930b';
import { mountCardPileViewer } from './vendor/games-chest-ui/card-pile.js?v=1.51.0-305997c5930b';
import { bindGamePageFullscreen, bindGamePageOrientation, mountGamePage } from './vendor/games-chest-ui/game-page.js?v=1.51.0-305997c5930b';
import { mountGameHeader } from './vendor/games-chest-ui/game-header.js?v=1.51.0-305997c5930b';
import { bindSettingsInfo, mountSettingsDialog } from './vendor/games-chest-ui/shared-settings.js?v=1.51.0-305997c5930b';
import { renderUndoButtons, undoRedoText } from './vendor/games-chest-ui/shared-undo-redo.js?v=1.51.0-305997c5930b';
import { mountHistoryOrder, mountHistoryPanel } from './vendor/games-chest-ui/history-panel.js?v=1.51.0-305997c5930b';
import { cardName, copy } from './strings.js?v=1.0.0';
import {
  suits, suit, rank, columns, bases, STOCK, DRAWN, baseSuit,
  deal, move, accepts, targets, collected, outcome, finishPlan,
} from './engine.js?v=1.0.0';
import { newMatch, resume, act, navigate } from './session.js?v=1.0.0';
import { mergeProgress, updateRewards } from './progress.js?v=1.0.0';
import { storageKey, schema, persist, restore, checkpoint, parseBackup } from './storage.js?v=1.0.0';

const byId = id => document.getElementById(id);
const root = document.documentElement;
const page = byId('game-page');
const board = byId('board');
const toolbar = byId('toolbar');
const gallery = GamesChestThemeGallery;
const { standardIds, scenicIds } = gallery.catalogue;
const themeIds = [...standardIds, ...scenicIds];
bindGamePageOrientation(document.body);
let { game, preferences, progress, timing, resumed } = restore();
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
  language: preferences.language, saved: timing,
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
    persist(game, preferences, progress, clock.snapshot());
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
function card(id) {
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
  return i === STOCK ? labels().stock : labels().drawnCard;
}

function preview(entry) {
  const scene = document.createElement('span');
  scene.className = 'gc-theme-preview-scene sir-tommy-preview';
  scene.dataset.gcPalette = entry.id;
  scene.dir = 'ltr';
  for (const ids of [[38, 35, 34], [17, 15, 14], [21, 12, 11], [49, 44, 43]]) {
    const pile = document.createElement('span');
    GamesChestSolitaireLayout.renderPile(pile, { cards: ids.map(card), label: labels().column });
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

byId('supply').append(hosts[STOCK], hosts[DRAWN]);

const topCard = i => hosts[i].lastElementChild;
let lastFocus;
function focusCard(ref) {
  lastFocus = topCard(ref);
  if (lastFocus.disabled) {
    lastFocus = felt.querySelector('[data-gc-stack-source]') ?? byId('new-game');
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
    const to = targets(game, from).find(i => bases.includes(i));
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

// Keep the full face visible below a lifted card, including if the drag
// returns to its source. Covered cards normally expose only their top edge.
let exposed;
new MutationObserver(() => {
  if (exposed?.button.isConnected) exposed.button.replaceChildren(exposed.edge);
  exposed = null;
  const button = felt.querySelector('[data-gc-stack-lifted]')?.previousElementSibling;
  if (!button) return;
  const pile = game.piles[Number(button.parentElement.dataset.pile)];
  exposed = { button, edge: button.firstElementChild };
  button.replaceChildren(GamesChestPlayingCard.face(card(pile.at(-2)), 'solitaire'));
}).observe(felt, { subtree: true, attributeFilter: ['data-gc-stack-lifted'] });

function draw() {
  const text = labels();
  const piles = game.piles;
  const possible = selected == null ? [] : targets(game, selected);
  const result = outcome(game);
  const count = collected(game);
  const waiting = !!piles[DRAWN].length;
  const six = game.rules.reserves === 6;
  byId('variant').hidden = !six || !preferences.showClock;
  byId('variant').textContent = text.six.split(' · ')[0];
  if (byId('columns').childElementCount !== game.rules.reserves) {
    byId('columns').replaceChildren(...columns.slice(0, game.rules.reserves).map(i => hosts[i]));
  }
  felt.toggleAttribute('data-six', six);
  byId('score').textContent = count + ' / 52';
  byId('meter').value = count;
  const prompt = selected != null ? (possible.length ? 'land' : 'blocked') :
    waiting ? (targets(game, DRAWN).some(i => bases.includes(i)) ? 'toBase' : 'place') :
    !piles[STOCK].length ? 'toBase' : columns.some(i => targets(game, i).length) ? 'choose' : 'draw';
  byId('instructions').textContent = text[result === 'won' ? 'win' : result === 'lost' ? 'noJumps' : prompt];
  for (const [i, pile] of piles.entries()) {
    const column = columns.includes(i);
    if (column && i >= game.rules.reserves) continue;
    const foundation = bases.includes(i);
    const stock = i === STOCK;
    const symbol = foundation ? suits[baseSuit(i)] : '';
    const label = stock && !waiting && pile.length ? text.draw : pileName(i);
    GamesChestSolitaireLayout.renderPile(hosts[i], {
      preview: column ? columnView : undefined,
      kind: column ? 'tableau' : foundation ? 'foundation' : stock ? 'stock' : 'waste',
      cards: stock ? [] : (column ? pile : pile.slice(-1)).map(card),
      count: pile.length, label, backLabel: text.back,
      showCount: !!pile.length && i !== DRAWN && (!column || pile.length > 1),
      marker: foundation ? 'A' + symbol : column ? String(i + 1) : i === DRAWN ? '↷' : '',
      bind(button, { card: face, empty }) {
        if (face) button.dataset.card = face.id;
        if (empty && foundation) {
          button.firstElementChild.dataset.gcSuit = symbol;
          button.setAttribute('aria-label', label + ' · ' + cardName(text, 'A', baseSuit(i)));
        }
        if (stock) {
          button.disabled = !accepts(game, STOCK, DRAWN);
          button.addEventListener('click', () => play(STOCK, DRAWN));
          return;
        }
        if (result || (empty && i === DRAWN)) {
          button.disabled = true;
          return;
        }
        const legal = possible.includes(i);
        const movable = !foundation && !empty;
        stack.bind(button, { ref: i, value: face?.id, selected, movable, count: 1, legal });
        if (legal) button.setAttribute('aria-label', button.getAttribute('aria-label') + ' · ' + text.land);
        if (!movable && !legal) button.tabIndex = -1;
      },
    });
    hosts[i].title = label;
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
const variants = [...reset.querySelectorAll('input[name=reserves]')];
bindSettingsInfo(reset);
const dealDialog = GamesChestNewGameDialog.mountSolitaire(reset, {
  pending,
  prepare() {
    for (const option of variants) option.checked = Number(option.value) === preferences.rules.reserves;
  },
  onDeal(action) {
    restart(action === 'new' ? { reserves: Number(variants.find(option => option.checked).value) } : undefined, action === 'replay');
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
  const nextProgress = structuredClone(progress);
  const nextPreferences = { ...preferences, rules };
  if (pending()) nextProgress.results[game.id] = 'interrupted';
  try {
    persist(next, nextPreferences, nextProgress, null);
  } catch {
    saveFailed = true;
    byId('instructions').textContent = byId('save-note').textContent = labels().saveError;
    return;
  }
  game = next;
  previousCountGC = coinCount();
  preferences = nextPreferences;
  progress = nextProgress;
  stats = updateRewards(progress);
  clock.reset();
  drawer.reset();
  commit();
  showDeal();
}

function showDeal() {
  motion.dealSolitaire({
    groups: [byId('supply')],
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

// Capture origins from the previous DOM, commit the whole verified
// finish to history and storage, then play the flights together.
function transition(from, to, mode, origins) {
  const plan = mode === 'move' ? finishPlan(game) : [];
  const flights = [];
  const covered = new Set();
  function add(start, dest, flip = false) {
    const under = bases.includes(dest) && !covered.has(dest) ? motion.capture(topCard(dest)) : null;
    covered.add(dest);
    flights.push({ from: start, to: dest, under, flip });
  }
  const start = origins?.[0] ?? motion.capture(topCard(from));
  const moved = game.piles[to].at(-1);
  const turn = from === STOCK || to === STOCK;
  if (!plan.length || bases.includes(to)) add(start, to, turn);
  for (const [source, dest] of plan) {
    const pile = game.piles[source];
    const id = pile.at(-1);
    // The final draw may fly straight from its back to the foundation.
    const origin = id === moved ? start : motion.capture(hosts[source].children[pile.length - 1]);
    origin.copy = GamesChestPlayingCard.face(card(id), 'solitaire');
    add(origin, dest);
    act(game, source, dest);
  }
  const result = commit(mode === 'move');
  lastFocus = topCard(to);
  if (mode === 'move' && !result) {
    const next = game.piles[DRAWN].length ? DRAWN : game.piles[STOCK].length ? STOCK :
      columns.find(i => targets(game, i).length);
    focusCard(next);
  }
  motion.playSolitaire(flights.map(item => ({ ...item, to: topCard(item.to) })), mode, {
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
    if (clock.paused || !preferences.undo) return;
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
    const name = (from === STOCK ? labels().drawn + ' · ' : '') + card(pile.at(-1)).label;
    move(replay, from, to);
    return name;
  });
  for (let offset = 0; offset < game.cursor; offset++) {
    const i = order.index(offset);
    const [from, to] = game.moves[i];
    const row = document.createElement('li');
    row.dataset.gcHistoryAnchor = i;
    if (i === game.cursor - 1) row.setAttribute('aria-current', 'step');
    row.textContent = (i + 1) + '. ' + names[i] + (from === STOCK ? '' :
      ' · ' + pileName(from) + (root.dir === 'rtl' ? ' ← ' : ' → ') + pileName(to));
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
  return [text.rules, text.playHelp, text.reserveHelp].join(' ');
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
  GamesChestPwaIdentity.setManifest(preferences.language);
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
  byId('supply').setAttribute('aria-label', text.stock + ' · ' + text.drawnCard);
  byId('bases').setAttribute('aria-label', text.bases);
  toolbar.setAttribute('aria-label', text.title);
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
    link.download = 'sir-tommy.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { showBackupMessage('exportError'); }
});
let imported;
const confirmRestore = GamesChestDialogWindow.mountConfirmation(byId('restore'), {
  beforeConfirm() {
    mergeProgress(progress, imported.progress);
    stats = updateRewards(progress);
    changePreferences(imported.preferences);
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
    imported = parseBackup(raw);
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

if (!resumed) showDeal();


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
