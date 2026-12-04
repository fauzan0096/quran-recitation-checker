// © 2026 F A FS — Bayyin (بيّن). All rights reserved. Copying, redistribution
// or modification without written permission is not permitted (see LICENSE).

// In the native wrapper (Capacitor) this points the Play Billing bridge at the
// plugin; in a browser and in the TWA it does nothing at all.
import './capacitor-bridge.js';

// Bayyin (بيّن) — Quran reader with recitation checking.
//
// Surah tab: every aya its own card with a Record button.
// Mushaf tab: a whole page as one continuous mushaf (Madani 604 pages from
// bundled Tanzil text, IndoPak 610 pages from Quran.com), one Record button
// for the page plus tap-to-select a single aya.
// Search tab: find by word, by aya (2:255) or by juz (5).

import { SURAHS, surahName } from './surahs.js';
import {
  loadQuran,
  isLoaded,
  ayaCount,
  getAyaText,
  getVerses,
  INDOPAK_BASMALA,
} from './quran.js';
import { loadPages, juzAyahs, juzOfAya } from './quran-pages.js';
import {
  MADANI_PAGE_TOTAL,
  madaniPageAyahs,
  madaniPageLines,
  madaniPageOf,
} from './madani-layout.js';
import { indopakPageData, evenLines, INDOPAK_PAGES } from './indopak.js';
import { pageSvg } from './mushaf-image.js';
import { alignWords, WORD_STATUS } from './align.js';
import { tajweedHints } from './tajweed.js';
import { normalizeArabic } from './normalize.js';
import {
  MODELS,
  loadModel,
  transcribe,
  decodeToMono16k,
  startRecording,
  micSupport,
  micPermissionState,
  peakOf,
} from './asr.js';
import './strings-v2.js';
import './premium-strings.js';
import './extra-strings.js';
import { mountPrayer } from './prayer.js';
import {
  available as billingAvailable,
  buy as billingBuy,
  diagnostics as billingDiagnostics,
  manage as billingManage,
  manageAvailable as billingManageAvailable,
  refreshPrices as billingRefreshPrices,
  restore as billingRestore,
  warmUp as billingWarmUp,
} from './billing.js';
import { download as backupDownload, restore as backupRestore, share as backupShare } from './backup.js';
import { mountBadges, checkBadges, celebrate } from './badges.js';
import {
  reciters,
  current as currentQari,
  setReciter,
  repeatCount,
  setRepeatCount,
  play as playQari,
  toggle as toggleQari,
  isPlaying as isQariPlaying,
  isPaused as isQariPaused,
  stop as stopQari,
} from './qari.js';
import { mountCard as mountReminderCard, start as startDailyReminder, state as reminderState } from './reminder.js';
import { enable as pushEnable, disable as pushDisable } from './push.js';
import { record as recordAccuracy, stats as accuracyStats, reset as resetAccuracy, percent as accuracyPercent } from './accuracy.js';
import { playWord, segmentsFor } from './word-audio.js';
import {
  list as adhanList,
  current as currentAdhan,
  setId as setAdhanId,
  state as adhanState,
  setOn as setAdhanOn,
  play as playAdhan,
  playing as isAdhanPlaying,
  onChange as onAdhanChange,
  stop as stopAdhan,
  check as checkAdhan,
  prime as primeAdhan,
  unlock as unlockAdhan,
  arm as armAdhan,
  disarm as disarmAdhan,
  saveLocalFile as saveAdhanFile,
  clearLocalFile as clearAdhanFile,
  hasLocalFile as hasAdhanFile,
} from './adhan.js';
import { location as prayerLocation } from './prayer.js';
import { mountMurajaa, dueCount, updateFromCheck } from './murajaa.js';
import { mountTasbeeh } from './tasbeeh-v2.js';
import { mountReport, recordReport } from './premium-tools.js';
import { mountDuas } from './duas.js';
import { mountHifz, mountKhatam, pendingToday, startReminderLoop } from './planners.js';
import { mountHifzTest } from './hifz-test.js';
import { hijriArabic, todayHijri } from './hijri.js';
import { mountQibla } from './qibla.js';
import { mountCalendar } from './calendar.js';
import { mountDaily } from './daily.js';
import { LANGUAGES, initLanguage, getLanguage, setLanguage, t } from './i18n.js';
import {
  DEMO_UI,
  PLANS,
  activate as activatePlan,
  canCheck,
  cancel as cancelPlan,
  isPlayBuild,
  isPremium,
  premiumState,
  recordCheck,
  regionName,
  resetDemo,
  skipTrial,
} from './premium.js';
import { makeGiftCode, redeemGift } from './gift.js';
import {
  clearAll,
  cycleMark,
  isStarred,
  listOf,
  markOf,
  resumeKey,
  scoreOf,
  setResume,
  setScore,
  stats,
  toggleStar,
} from './progress.js';

const STORAGE = {
  selection: 'tc.selection',
  model: 'tc.modelId',
  modelReady: 'tc.modelReady', // id of a model that finished loading once on this device
  reading: 'tc.reading',
  speed: 'tc.speed',
  welcomed: 'tc.welcomed',
};
const CHUNK = 25;
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const SIZE_MIN = 18;
const SIZE_MAX = 44;
const LINES_DEFAULT = 15;

const state = {
  mode: 'surah', // surah | page | search
  mushaf: 'madani', // madani | indopak
  mushafFull: true, // the mushaf tab opens as one full page, like a printed mus'haf
  mushafImage: true, // the mushaf tab is a picture of the printed safha
  surah: 1,
  page: 1,
  indopakLens: null, // words per printed line of the IndoPak page, when known
  mushafLens: [], // words per line of the safha on screen right now
  turn: '', // 'fwd' | 'back' while a page turn is being drawn
  verses: [],
  visible: CHUNK,
  results: new Map(),
  pageAlignment: null,
  selectedKey: null,
  mushafPanel: '', // '' | 'search' | 'qari' — the panel under the full-page mushaf
  mpRange: 'surah', // the qari panel: page | surah | count
  mpCount: 3, // "itni ayat", when mpRange is 'count'
  playingKey: null, // the aya the qari is reciting right now
  theme: 'light',
  fontSize: 26,
  model: null,
  modelId: null,
  modelLoading: false,
  recorder: null,
  recording: null, // { id, keys }
  recordingStarted: 0,
  timer: null,
  levelState: '',
  busyId: null,
  micChecking: false,
  recordings: new Map(), // aya key -> object URL of the person's own recording
};

const els = {};
const ERROR_KEY = 'tc.errors';
const TIMING_KEY = 'tc.timings';

function readErrors() {
  try {
    const raw = JSON.parse(localStorage.getItem(ERROR_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch (error) {
    return [];
  }
}

function logError(message) {
  const list = readErrors();
  list.push(`${new Date().toISOString()} ${message}`);
  try {
    localStorage.setItem(ERROR_KEY, JSON.stringify(list.slice(-20)));
  } catch (error) {
    /* private mode */
  }
}

function paintErrors() {
  if (!els.errorLog) return;
  const list = readErrors().concat(readList(TIMING_KEY));
  list.sort();
  els.errorLog.textContent = list.length ? list.join('\n') : t('errors.none');
}

function readList(key) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch (error) {
    return [];
  }
}

/** One line per check in the error report: where the time went (audio, decode, load, ASR). */
function logTiming(timing, seconds, accurate) {
  const line = `${new Date().toISOString()} timing: audio ${seconds}s, decode ${timing.decode}ms, load ${timing.load}ms, asr ${timing.asr}ms, ${accurate ? 'accurate' : 'fast'}, model ${state.modelId || '?'}`;
  const list = readList(TIMING_KEY);
  list.push(line);
  try {
    localStorage.setItem(TIMING_KEY, JSON.stringify(list.slice(-20)));
  } catch (error) {
    /* private mode */
  }
}

/** Is a speech model already on this phone (so the next check needs no download)? */
function modelIsCached() {
  try {
    const ready = localStorage.getItem(STORAGE.modelReady) || '';
    return MODELS.some((m) => m.id === ready);
  } catch (error) {
    return false;
  }
}

/** After a check or a ✓ mark, tell the person about a badge just earned. */
function announceBadges() {
  const fresh = checkBadges();
  if (!fresh.length) return;
  celebrate(fresh);
  if (els.viewBadges && !els.viewBadges.hidden) moreViews.badges?.refresh();
}

/** The little count on the More grid's Murajaa card (Premium, so free users never see it). */
function paintMurajaaCount() {
  if (!els.moreMurajaaCount) return;
  const n = isPremium() ? dueCount() : 0;
  els.moreMurajaaCount.textContent = String(n);
  els.moreMurajaaCount.hidden = n === 0;
}
let toastTimer = null;
const bootAt = Date.now();
let splashGone = false;
let currentView = 'home';
let quranReady = null;
const moreViews = {
  daily: null,
  homeNoor: null,
  tasbeeh: null,
  qibla: null,
  calendar: null,
  duas: null,
  khatam: null,
  hifz: null,
  hztest: null,
  report: null,
  prayer: null,
  badges: null,
  murajaa: null,
};

async function init() {
  cacheElements();
  initLanguage();

  // iPhone/iPad layouts differ in a few measured places (see body.is-ios in
  // v2.css); Android is left exactly as it is.
  try {
    const ua = navigator.userAgent || '';
    const touchMac = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    if (/iphone|ipad|ipod/i.test(ua) || touchMac) document.body.classList.add('is-ios');
  } catch (error) {
    /* no navigator: leave the default */
  }

  // A Play build has no in-app trial any more (there the trial is Play's own
  // free-trial offer), so the comparison chart must not promise one.
  if (isPlayBuild()) {
    const trialNote = document.getElementById('chart-trial');
    if (trialNote) trialNote.hidden = true;
  }
  fillLanguages();
  fillSurahs();
  fillModels();
  fillQaris();
  restoreSelection();
  wireEvents();
  setGlobalStatus('');

  window.addEventListener('error', (event) => {
    logError(`${event.message} @ ${event.filename || '?'}:${event.lineno || 0}`);
  });
  window.addEventListener('unhandledrejection', (event) => {
    logError(String(event.reason || 'unhandled rejection'));
  });

  // Quran is the app's first page, and Roz ki Naiki opens over it on a first
  // visit. A reload must not throw the person back to the first page: the screen
  // they were last on comes back instead.
  paintHomeDate();
  const params = new URLSearchParams(window.location.search);
  const go = params.get('go');
  const wantAdhan = params.get('adhan');

  if (wantAdhan) {
    setView('prayer');
  } else if (go) {
    setView(go);
  } else {
    const last = storedView() || 'reader';
    setView(last);
    if (last === 'reader') setView('daily');
  }

  // A prayer notification opens the app with ?adhan=fajr: the person tapped it,
  // so the sound is allowed and the azaan starts straight away.
  if (wantAdhan) {
    window.setTimeout(() => {
      playAdhan().then((ok) => {
        if (!ok) toast(t('adhan.failed'));
      });
    }, 500);
  }

  // Browsers only allow sound after one touch: open that door on the first one.
  const unlockOnce = () => {
    unlockAdhan();
    window.removeEventListener('pointerdown', unlockOnce);
    window.removeEventListener('keydown', unlockOnce);
  };
  window.addEventListener('pointerdown', unlockOnce, { passive: true });
  window.addEventListener('keydown', unlockOnce);

  // Tapping the prayer notification sends this message from the service worker.
  // It plays the azaan even when the app was already open (navigate() is often
  // refused in an installed app, and then nothing used to play).
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      const data = event.data || {};
      if (data.type !== 'ADHAN') return;
      // When the app is open (even in the background) the push itself starts
      // the azaan — no tap. The screen is only switched when it is visible.
      if (!document.hidden) setView('namaz');
      playAdhan().then((ok) => {
        if (!ok) toast(t('adhan.failed'));
      });
    });
  }

  hideSplash();
  maybeWelcome();
  watchBackSwipe();
  loadQuranInBackground();
  handleLaunch();

  // Everything that is not needed for the first paint waits for a free moment:
  // the first screen was being held up by work nobody can see yet.
  const later = (fn) => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(() => fn(), { timeout: 2000 });
    else window.setTimeout(fn, 250);
  };
  later(() => {
    watchForUpdate();
    fillAdhans();
    mountReminderCardUI();
    startReminderLoop();
    startDailyReminder();
    autoLoadModel();
    syncSubscription();
  });
}

/**
 * A new service worker means new code on the phone. This takes it at once —
 * at launch, when the app comes back to the screen, and whenever the browser
 * offers one — so a fix is never stuck behind whatever the old worker cached.
 */
function watchForUpdate() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloaded = false;

  const reloadNow = () => {
    if (reloaded) return;
    reloaded = true;
    window.location.reload();
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // The very first install also "changes" the controller: that is not an
    // update and must not reload the page.
    if (!hadController || reloaded) return;
    if (state.recording) {
      window.bayyinReloadPending = reloadNow;
      return;
    }
    reloadNow();
  });

  const check = () => {
    navigator.serviceWorker
      .getRegistration()
      .then((registration) => {
        if (!registration) return null;
        // A worker that is waiting never takes over on its own.
        if (registration.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        return registration.update();
      })
      .catch(() => {
        /* offline: try again when the app is back on screen */
      });
  };

  check();
  window.addEventListener('load', check);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
}

/**
 * A Play build: ask the store once at launch so a renewed (or lapsed)
 * subscription is picked up without the person opening the paywall.
 */
function syncSubscription() {
  if (!billingAvailable()) return;
  // The service and both products are asked for once at launch, so the tap on a
  // plan opens Play's sheet inside the tap itself (see billing.js → warmUp).
  billingWarmUp()
    .catch(() => false)
    .then(() => billingRestore())
    .then(() => {
      // The card and the paywall follow whatever Play reported, including a
      // subscription that lapsed and a price Play has changed since.
      renderPremiumCard();
      paintPremiumTabs();
      if (els.viewPremium && !els.viewPremium.hidden) renderPremium();
    })
    .catch(() => {
      /* the paywall's Restore button is still there */
    });
}

/** Share target, web+bayyin: links and opened files all end in the Search tab. */
async function openSearchWith(query) {
  const text = String(query || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!text) return;
  setView('reader');
  setMode('search');
  els.searchInput.value = text;
  try {
    await loadQuranInBackground();
  } catch (error) {
    /* the search below reports it */
  }
  runSearch();
}

function handleLaunch() {
  const params = new URLSearchParams(window.location.search);
  const screens = ['dua', 'tasbeeh', 'daily', 'reader', 'qibla', 'calendar', 'prayer'];
  let query = params.get('q') || params.get('text') || params.get('url') || params.get('title') || '';

  const protocol = params.get('protocol');
  if (protocol) {
    const value = protocol.replace(/^web\+bayyin:\/*/i, '').trim();
    if (screens.includes(value)) setView(value);
    else query = value;
  }
  if (query) openSearchWith(query);

  // File handler: a .txt file opened with the app searches its first line.
  if ('launchQueue' in window && window.launchQueue) {
    window.launchQueue.setConsumer(async (launchParams) => {
      if (!launchParams.files || !launchParams.files.length) return;
      try {
        const file = await launchParams.files[0].getFile();
        const first = (await file.text()).split(/\r?\n/).find((line) => line.trim());
        if (first) openSearchWith(first);
      } catch (error) {
        /* unreadable file: ignore */
      }
    });
  }
}

/** Quran text + page data load after first paint; the reader fills in when they arrive. */
function loadQuranInBackground() {
  if (quranReady) return quranReady;
  quranReady = (async () => {
    try {
      await loadQuran();
    } catch (error) {
      showError(t('error.quranLoad'));
      return;
    }
    try {
      await loadPages();
    } catch (error) {
      console.warn('page data failed', error);
    }
    updatePageTotal();
    await showList();
    moreViews.daily?.refresh();
    moreViews.homeNoor?.refresh();
  })();
  return quranReady;
}

/** Gregorian + Hijri date line on the home banner. */
function paintHomeDate() {
  if (!els.homeDate) return;
  const english = new Date().toLocaleDateString(getLanguage() === 'ur' ? 'ur-PK-u-nu-latn' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  els.homeDate.textContent = '';
  const line1 = document.createElement('span');
  line1.className = 'date-en';
  line1.textContent = english;
  const line2 = document.createElement('span');
  line2.className = 'date-ar';
  line2.lang = 'ar';
  line2.dir = 'rtl';
  try {
    line2.textContent = hijriArabic(todayHijri());
  } catch (error) {
    /* optional */
  }
  els.homeDate.append(line1, line2);
}

// ---------------------------------------------------------------- boot UIs

/** Fade the logo splash away — but never so fast that it just flashes. */
function hideSplash() {
  const splash = els.splash || document.getElementById('splash');
  if (splashGone || !splash) {
    splashGone = true;
    return;
  }
  splashGone = true;
  const wait = Math.max(0, 350 - (Date.now() - bootAt));
  window.setTimeout(() => {
    splash.classList.add('is-gone');
    window.setTimeout(() => splash.remove(), 420);
  }, wait);
}

/** Very first visit: one short welcome screen, in the language they pick. */
function maybeWelcome() {
  const welcome = els.welcome;
  if (!welcome) return;
  let seen = '1'; // private mode: don't nag on every open
  try {
    seen = localStorage.getItem(STORAGE.welcomed) || '';
  } catch (error) {
    seen = '1';
  }
  if (seen === '1') return;
  welcome.hidden = false;
  document.body.classList.add('has-overlay');
}

function closeWelcome() {
  if (!els.welcome) return;
  els.welcome.hidden = true;
  document.body.classList.remove('has-overlay');
  try {
    localStorage.setItem(STORAGE.welcomed, '1');
  } catch (error) {
    /* private mode */
  }
}

/** Switch language and redraw whatever is on screen. */
async function changeLanguage(value) {
  setLanguage(value);
  applyReading(false);
  renderTajweed();
  renderProgress();
  renderPremiumCard();
  if (els.viewPremium && !els.viewPremium.hidden) renderPremium();
  paintHomeDate();
  moreViews.daily?.refresh();
  moreViews.homeNoor?.refresh();
  moreViews.tasbeeh?.refresh();
  moreViews.calendar?.refresh();
  moreViews.qibla?.refresh();
  moreViews.duas?.refresh();
  if (!isLoaded()) return;
  if (state.mode === 'search') {
    els.listTitle.textContent = t('list.searchTitle');
    return;
  }
  await showList();
}

function cacheElements() {
  const ids = [
    'open-settings', 'close-settings', 'view-reader', 'view-settings',
    'toggle-theme', 'font-smaller', 'font-larger',
    'reading-meta',
    'tab-surah', 'tab-page', 'tab-search',
    'picker-surah', 'picker-page', 'picker-search',
    'surah-select', 'mushaf-select', 'mushaf-prints', 'page-prev', 'page-next', 'page-number', 'page-total',
    'search-input', 'search-go', 'search-results',
    'list-title', 'global-status', 'range-error', 'aya-list', 'qari-all',
    'list-footer', 'load-more', 'share-app', 'model-select', 'load-model',
    'remind-root', 'qari-select', 'qari-repeat', 'adhan-select', 'adhan-toggle', 'adhan-test', 'adhan-credit',
    'adhan-file', 'adhan-file-clear', 'adhan-local-status',
    'model-progress', 'model-progress-bar', 'model-status', 'audio-file',
    'accurate-mode',
    'mic-check', 'mic-check-output', 'player', 'tajweed',
    'toast',
    'splash', 'welcome', 'welcome-start', 'welcome-lang', 'lang-select',
    'resume-aya', 'progress-stats', 'progress-lists', 'progress-reset',
    'view-home', 'more-tasbeeh', 'more-calendar',
    'home-mushaf', 'home-open-quran', 'home-todo', 'home-daily-all',
    'more-khatam', 'more-premium', 'view-more',
    'view-khatam', 'khatam-root', 'close-khatam',
    'hifz-root', 'hztest-root', 'murajaa-root', 'report-root', 'open-report',
    'more-badges', 'view-badges', 'badges-root', 'close-badges',
    'more-murajaa-count',
    'backup-export', 'backup-import', 'backup-file', 'backup-share', 'error-log', 'errors-copy',
    'view-premium', 'close-premium', 'premium-root', 'open-premium', 'premium-status',
    'accuracy-root',
    'premium-chart', 'premium-tabs', 'premium-plan', 'premium-test',
    'premium-murajaa', 'premium-report',
    'view-namaz', 'namaz-tabs', 'namaz-times', 'namaz-qibla', 'namaz-adhan',
    'prayer-root', 'qibla-root',
    'home-date', 'home-noor', 'view-dua', 'close-dua', 'dua-root', 'bottom-nav',
    'more-daily', 'view-daily', 'close-daily', 'daily-root',
    'more-dua', 'more-settings',
    'view-tasbeeh', 'close-tasbeeh', 'tasbeeh-root',
    'view-calendar', 'close-calendar', 'calendar-root',
    'more-settings',
  ];
  for (const id of ids) {
    const name = id.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    els[name] = document.getElementById(id);
  }
}

// ------------------------------------------------------------------ setup

function fillLanguages() {
  for (const select of [els.welcomeLang, els.langSelect]) {
    if (!select) continue;
    select.innerHTML = '';
    for (const language of LANGUAGES) {
      const option = document.createElement('option');
      option.value = language.id;
      option.textContent = language.label;
      select.appendChild(option);
    }
    select.value = getLanguage();
  }
}

function fillSurahs() {
  els.surahSelect.innerHTML = '';
  for (const surah of SURAHS) {
    const option = document.createElement('option');
    option.value = String(surah.n);
    option.textContent = `${surah.n}. ${surah.latin} — ${surah.arabic}`;
    els.surahSelect.appendChild(option);
  }
  els.surahSelect.value = '1';
}

function fillModels() {
  els.modelSelect.innerHTML = '';
  for (const model of MODELS) {
    const option = document.createElement('option');
    option.value = model.id;
    option.textContent = model.label;
    els.modelSelect.appendChild(option);
  }
  els.modelSelect.value = MODELS[0].id;
}

/** The reciter list for the "Qari ki tilawat" setting. */
function fillQaris() {  if (!els.qariSelect) return;
  els.qariSelect.textContent = '';
  for (const item of reciters()) {
    const option = document.createElement('option');
    option.value = item.id;
    option.textContent = item.name;
    els.qariSelect.appendChild(option);
  }
  els.qariSelect.value = currentQari();
  els.qariSelect.addEventListener('change', () => setReciter(els.qariSelect.value));

  if (els.qariRepeat) {
    els.qariRepeat.value = String(repeatCount());
    els.qariRepeat.addEventListener('change', () => setRepeatCount(Number(els.qariRepeat.value)));
  }
}

/** The daily reminder card lives in Settings. */
function mountReminderCardUI() {
  if (els.remindRoot) mountReminderCard(els.remindRoot);
}

/** Azaan: the app's own recordings, the person's own file, on or off. */
async function fillAdhans() {
  if (els.adhanSelect) {
    const items = adhanList();
    // A file the person picked is a choice of its own: before this it silently
    // replaced BOTH recordings, so both options played the same azaan.
    const own = await hasAdhanFile().catch(() => false);
    if (own) items.unshift({ id: 'own', name: t('adhan.ownFile'), credit: '' });

    const ids = items.map((item) => item.id);
    els.adhanSelect.textContent = '';
    for (const item of items) {
      const option = document.createElement('option');
      option.value = item.id;
      option.textContent = item.name;
      els.adhanSelect.appendChild(option);
    }
    els.adhanSelect.value = ids.includes(adhanState().id) ? adhanState().id : ids[0] || 'one';
    els.adhanSelect.addEventListener('change', () => {
      setAdhanId(els.adhanSelect.value);
      paintAdhan();
      armAdhanNow();
    });
    if (ids.length < 2) {
      const field = els.adhanSelect.closest('.field, .pl-row');
      if (field) field.hidden = true;
    }
  }

  if (els.adhanToggle) {
    els.adhanToggle.addEventListener('click', () => {
      setAdhanOn(!adhanState().on);
      syncPushFromToggles();
      paintAdhan();
      armAdhanNow();
      const loc = prayerLocation();
      if (adhanState().on && (!loc.lat || !loc.lon)) toast(t('prayer.needPlace'));
    });
  }
  if (els.adhanTest) {
    els.adhanTest.addEventListener('click', async () => {
      // A second tap stops it; the button says which one it will do.
      if (isAdhanPlaying()) {
        stopAdhan();
        paintAdhan();
        return;
      }
      els.adhanTest.disabled = true;
      primeAdhan();
      let ok = false;
      try {
        ok = await playAdhan();
      } finally {
        els.adhanTest.disabled = false;
      }
      if (!els.adhanCredit) return;
      if (ok) {
        els.adhanCredit.textContent = currentAdhan().credit || currentAdhan().name || '';
        paintAdhan();
        return;
      }
      const own = await hasAdhanFile().catch(() => false);
      els.adhanCredit.textContent = own ? t('adhan.failed') : t('adhan.noFile');
    });
  }

  if (els.adhanFile) {
    els.adhanFile.addEventListener('change', async () => {
      const file = els.adhanFile.files && els.adhanFile.files[0];
      els.adhanFile.value = '';
      if (!file) return;
      try {
        await saveAdhanFile(file);
        toast(t('adhan.localSet'));
      } catch (error) {
        toast(t('adhan.failed'));
      }
      paintAdhan();
    });
  }
  if (els.adhanFileClear) {
    els.adhanFileClear.addEventListener('click', async () => {
      await clearAdhanFile().catch(() => {});
      paintAdhan();
    });
  }

  onAdhanChange(paintAdhan);
  paintAdhan();
  primeAdhan();
  armAdhanNow();

  // Catch-up: if the phone slept through the exact second, the azaan still
  // plays within the first quarter of an hour. The exact timing comes from the
  // timer `armAdhan` sets, not from this poll.
  window.setInterval(tickAdhan, 30000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tickAdhan();
  });
}

/** The location + settings the azaan timer was last armed for. */
let adhanArmKey = '';

function tickAdhan() {
  const loc = prayerLocation();
  if (!loc.lat || !loc.lon) return;
  checkAdhan(loc.lat, loc.lon, loc.hanafi);
  armAdhanNow();
}

/** Arm the exact-second timer once per location/muazzin change. */
function armAdhanNow() {
  const loc = prayerLocation();
  const settings = adhanState();
  const key = `${loc.lat}|${loc.lon}|${loc.hanafi}|${settings.on}|${settings.id}`;
  const before = adhanArmKey;
  if (key === before) return;
  adhanArmKey = key;

  if (!loc.lat || !loc.lon || !settings.on) {
    disarmAdhan();
  } else {
    armAdhan(loc.lat, loc.lon, loc.hanafi);
  }

  // A new place means new prayer times: tell the Worker without asking for
  // anything, so the closed-app notifications follow the person.
  if (
    before &&
    typeof Notification !== 'undefined' &&
    (settings.on || reminderState().on) &&
    Notification.permission === 'granted'
  ) {
    syncPushFromToggles(false);
  }
}

/**
 * One push subscription serves both the azaan and the daily reminder, so the
 * azaan keeps arriving when the app is closed and the two switches do not undo
 * each other. It is dropped only when both are off.
 */
async function syncPushFromToggles(requestPermission = true) {
  const adhan = adhanState().on;
  const reminder = reminderState();
  if (!adhan && !reminder.on) {
    pushDisable().catch(() => {});
    return;
  }
  if (typeof Notification === 'undefined') return;

  if (Notification.permission !== 'granted') {
    if (!requestPermission) return;
    const granted = await Notification.requestPermission().catch(() => 'denied');
    if (granted !== 'granted') return;
  }

  pushEnable(reminder.time || '20:00', t('remind.body'), { daily: reminder.on }).catch(() => {});
}

function paintAdhan() {
  const on = adhanState().on;
  if (els.adhanToggle) {
    els.adhanToggle.textContent = on ? t('adhan.on') : t('adhan.off');
    els.adhanToggle.className = `btn small ${on ? 'ghost' : 'primary'}`;
  }
  if (els.adhanCredit) {
    els.adhanCredit.textContent = currentAdhan().credit || currentAdhan().name || '';
  }
  if (els.adhanTest) {
    els.adhanTest.textContent = isAdhanPlaying() ? t('adhan.stop') : t('adhan.test');
  }

  hasAdhanFile()
    .then((has) => {
      if (els.adhanLocalStatus) els.adhanLocalStatus.textContent = has ? t('adhan.localSet') : '';
      if (els.adhanFileClear) els.adhanFileClear.hidden = !has;
    })
    .catch(() => {});
}

/** One qari button at the top of the reader plays the whole list, aya by aya. */
let qariQueue = null;

function paintQariAll() {
  if (!els.qariAll) return;
  const on = Boolean(qariQueue);
  els.qariAll.textContent = on ? t('qari.stopAll') : `${t('qari.playAll')} ▾`;
  els.qariAll.classList.toggle('is-on', on);
}

function stopAyaAudio() {
  qariQueue = null;
  stopQari();
  stopMyAudio();
  paintPlaying(0, 0);
  paintQariAll();
  closeQariMenu();
  renderMushafBar();
}

/**
 * ▶ Qari: a queue of ayaat, one after another. The audio keeps going when the
 * app goes to the background (qari.js holds one media session), and the
 * lock-screen next/previous buttons walk the queue too.
 *
 * On the mushaf page the page turns by itself to follow the reciter, and the aya
 * being recited is coloured (with Alafasy, word by word).
 */
function startQueue(list) {
  if (!list.length) return;
  const times = Math.max(1, repeatCount());
  const expanded = [];
  for (const [surah, aya] of list) {
    for (let r = 0; r < times; r += 1) expanded.push([surah, aya]);
  }
  if (!expanded.length) return;

  const queue = { list: expanded, index: 0, times, current: null, lastAt: Date.now() };
  qariQueue = queue;
  paintQariAll();
  renderMushafBar();

  const next = async () => {
    if (qariQueue !== queue) return;
    if (queue.index >= queue.list.length) {
      stopAyaAudio();
      return;
    }
    const [s, a] = queue.list[queue.index];
    queue.index += 1;
    queue.current = [s, a];
    queue.lastAt = Date.now();
    queue.turning = true;

    // The reciter may already be on the next page: turn to it first, so the aya
    // is on screen before the sound starts. A page that cannot be turned (offline,
    // a slow answer) must never end the recitation — every aya is still streamed.
    try {
      await ensurePageFor(s, a);
    } catch (error) {
      /* the sound goes on, the page catches up later */
    }
    if (qariQueue !== queue) return;
    queue.turning = false;

    paintPlaying(s, a);
    queue.lastAt = Date.now();
    const started = playQari(s, a, {
      onEnd: next,
      onError: next,
      onTime: paintPlayingTime,
      onNext: () => {
        if (qariQueue !== queue) return;
        queue.index = Math.min(queue.index + 1, queue.list.length);
        next();
      },
      onPrev: () => {
        if (qariQueue !== queue) return;
        queue.index = Math.max(0, queue.index - queue.times - 1);
        next();
      },
    });
    // No audio element on this phone: walk on instead of stopping silently.
    if (!started) window.setTimeout(next, 50);
  };

  // The phone pauses a sound on its own (a call, the lock screen, a low battery,
  // a memory squeeze). The recitation must go on by itself instead of ending in
  // the middle of a surah: if nothing plays and nothing was paused on purpose,
  // the next aya starts again.
  const watchdog = window.setInterval(() => {
    if (qariQueue !== queue) {
      window.clearInterval(watchdog);
      return;
    }
    if (isQariPaused()) return;
    if (queue.turning) return;
    if (queue.current && isQariPlaying(queue.current[0], queue.current[1])) return;
    if (Date.now() - queue.lastAt < 6000) return;
    next();
  }, 3000);

  next();
}

// ------------------------------------------------- the page turns with the qari

/** IndoPak page of an aya, once that page has been seen in this session. */
const indopakPageOf = new Map();

/**
 * The mushaf page an aya is printed on. Madani is known offline from the bundled
 * page map. IndoPak asks Quran.com once (its 610-page map differs from Madani's);
 * offline, the Madani page is the nearest guess.
 */
async function pageForAya(surah, aya) {
  if (state.mushaf !== 'indopak') return clamp(madaniPageOf(surah, aya), 1, MADANI_PAGE_TOTAL);
  const key = keyOf(surah, aya);
  if (indopakPageOf.has(key)) return indopakPageOf.get(key);
  try {
    const response = await fetch(
      `https://api.quran.com/api/v4/verses/by_key/${surah}:${aya}?mushaf=6&fields=page_number`,
      { cache: 'no-store' }
    );
    if (response.ok) {
      const data = await response.json();
      const page = Number(data.verse && data.verse.page_number);
      if (page >= 1 && page <= INDOPAK_PAGES) {
        indopakPageOf.set(key, page);
        return page;
      }
    }
  } catch (error) {
    /* offline: fall through to the nearest guess */
  }
  return clamp(madaniPageOf(surah, aya), 1, INDOPAK_PAGES);
}

/** Turn to one page and wait until it is drawn. */
async function goPageTo(page) {
  const next = clamp(page, 1, pageMax());
  if (next === state.page) return;
  state.turn = next > state.page ? 'fwd' : 'back';
  state.page = next;
  els.pageNumber.value = String(next);
  await showList();
}

/**
 * Turn to the page that holds this aya, so the reciter is always on screen.
 * The IndoPak mus'haf has six pages more than the Madani one, so its page
 * number can be a page out: either side is tried once before giving up.
 */
async function ensurePageFor(surah, aya) {
  if (state.mode !== 'page' || !isLoaded()) return;
  const here = state.verses.some((verse) => verse.surah === surah && verse.aya === aya);
  if (here) return;
  await goPageTo(await pageForAya(surah, aya));
}

// ------------------------------------------------------- the aya being recited
let wordSegments = null;
let wordSpans = [];

/** The word spans of the aya on screen, with their index in the aya. */
function collectWordSpans() {
  wordSpans = [];
  if (!state.playingKey) return;
  const scope = mushafScope();
  if (!scope) return;
  const segs = scope.querySelectorAll(`.aya-seg[data-key="${state.playingKey}"] .mw`);
  for (const span of segs) {
    const index = Number(span.dataset.w);
    if (Number.isFinite(index) && index >= 0) wordSpans.push([index, span]);
  }
}

/** Colour one aya, and (with the Alafasy recording) follow its words. */
function paintPlaying(surah, aya) {
  const key = surah && aya ? keyOf(surah, aya) : '';
  const changed = key !== state.playingKey;
  state.playingKey = key;

  const scope = mushafScope();
  if (scope) {
    scope.querySelectorAll('.aya-seg.is-playing').forEach((seg) => seg.classList.remove('is-playing'));
    scope.querySelectorAll('.mw.is-now').forEach((word) => word.classList.remove('is-now'));
    if (key) {
      const segs = scope.querySelectorAll(`.aya-seg[data-key="${key}"]`);
      segs.forEach((seg) => seg.classList.add('is-playing'));
      // A page taller than the screen follows the reciter instead of hiding it.
      const text = scope.querySelector('.page-text');
      if (segs.length && text && text.scrollHeight > text.clientHeight + 2) {
        const box = text.getBoundingClientRect();
        const rect = segs[0].getBoundingClientRect();
        if (rect.top < box.top + 8 || rect.bottom > box.bottom - 8) {
          text.scrollTop += rect.top - box.top - 16;
        }
      }
    }
  }

  if (!key) {
    wordSegments = null;
    wordSpans = [];
    return;
  }
  if (!changed && wordSegments) {
    collectWordSpans();
    return;
  }

  wordSegments = null;
  wordSpans = [];
  // Word timings exist for the Alafasy recording only (quran-align, CC BY 4.0).
  // Any other reciter is highlighted aya by aya, which is the honest limit.
  if (currentQari() !== 'alafasy') return;
  const [s, a] = key.split(':').map(Number);
  segmentsFor(s, a)
    .then((segments) => {
      if (state.playingKey !== key || !segments) return;
      wordSegments = segments;
      collectWordSpans();
    })
    .catch(() => {});
}

/** Called a few times a second by qari.js while the aya plays. */
function paintPlayingTime(ms) {
  if (!wordSegments || !state.playingKey) return;
  // A page redrawn while the aya plays leaves the old word nodes behind.
  if (!wordSpans.length || !wordSpans[0][1].isConnected) collectWordSpans();
  if (!wordSpans.length) return;
  let range = null;
  for (const segment of wordSegments) {
    if (segment[2] <= ms && ms <= segment[3]) {
      range = segment;
      break;
    }
  }
  if (!range) return;
  for (const [index, span] of wordSpans) {
    const on = index >= range[0] && index < range[1];
    if (on !== span.classList.contains('is-now')) span.classList.toggle('is-now', on);
  }
}

// ------------------------------------------------------ the page's bottom bar

// The bar stays on the page: nothing hides it and nothing locks it, so a button
// the person came for is always where it was left.

/** Make sure the bar is on the page (it is never hidden). */
function armMushafBar() {
  const page = mushafScope();
  if (page) page.classList.remove('is-bar-hidden');
}

/** The aya the qari starts from: the one tapped, else the page's first aya. */
function mushafStartAya() {
  const key = state.selectedKey;
  if (key) {
    const [surah, aya] = String(key).split(':').map(Number);
    if (surah && aya) return { surah, aya };
  }
  const first = state.verses[0];
  return first ? { surah: first.surah, aya: first.aya } : null;
}

/** How much the qari reads: this safha, this surah, or a given number of ayaat. */
function mushafQueue() {
  const start = mushafStartAya();
  if (!start) return [];
  const total = Math.max(start.aya, ayaCount(start.surah));

  if (state.mpRange === 'surah' || state.mpRange === 'count') {
    const last =
      state.mpRange === 'count'
        ? Math.min(total, start.aya + clamp(state.mpCount, 1, 300) - 1)
        : total;
    const list = [];
    for (let aya = start.aya; aya <= last; aya += 1) list.push([start.surah, aya]);
    return list;
  }

  const list = [];
  let started = false;
  for (const verse of state.verses) {
    if (!started) {
      if (verse.surah !== start.surah || verse.aya !== start.aya) continue;
      started = true;
    }
    list.push([verse.surah, verse.aya]);
  }
  return list;
}

/** Search the loaded Quran for a word (normalised), a few hits only. */
function findAyaat(query, limit = 8) {
  const needle = normalizeArabic(String(query || '')).trim();
  if (needle.length < 2) return [];
  const hits = [];
  for (let surah = 1; surah <= 114 && hits.length < limit; surah += 1) {
    const total = ayaCount(surah);
    for (let aya = 1; aya <= total; aya += 1) {
      const text = getAyaText(surah, aya);
      if (!text) continue;
      if (normalizeArabic(text).includes(needle)) {
        hits.push({ surah, aya, text });
        if (hits.length >= limit) break;
      }
    }
  }
  return hits;
}

/** The bar itself: talash, qari, and the safha number. */
function mushafBar(page) {
  const bar = document.createElement('div');
  bar.className = 'mpage-bar';

  const button = (id, label) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'mpage-btn';
    item.dataset.panel = id;
    item.textContent = label;
    item.addEventListener('click', () => toggleMushafPanel(page, id));
    bar.appendChild(item);
    return item;
  };

  // Five even boxes, shaped like the player bar of the other Quran apps:
  // ▶ (the qari recites this safha), his name (opens his panel), talash, the
  // safha number and the page's own size.
  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = 'mpage-btn mpage-play';
  playBtn.addEventListener('click', () => toggleQariPage(page));
  bar.appendChild(playBtn);

  const qariBtn = document.createElement('button');
  qariBtn.type = 'button';
  qariBtn.className = 'mpage-btn mpage-qari';
  qariBtn.addEventListener('click', () => toggleMushafPanel(page, 'qari'));
  bar.appendChild(qariBtn);

  button('search', t('mpage.search'));

  const pageBtn = document.createElement('button');
  pageBtn.type = 'button';
  pageBtn.className = 'mpage-btn mpage-num';
  pageBtn.textContent = toArabicDigits(state.page);
  pageBtn.title = t('page.label');
  pageBtn.addEventListener('click', () => toggleMushafPanel(page, 'search'));
  bar.appendChild(pageBtn);

  // The size of the safha itself, in words. The floating ✕ of the old page read
  // as "close" — a cross never says "make the page small".
  const sizeBtn = document.createElement('button');
  sizeBtn.type = 'button';
  sizeBtn.className = 'mpage-btn mpage-size';
  sizeBtn.addEventListener('click', () => toggleMushafFull(page));
  bar.appendChild(sizeBtn);

  paintMushafBar(bar);
  armMushafBar();
  return bar;
}

function paintMushafBar(bar) {
  if (!bar) return;
  const search = bar.querySelector('[data-panel="search"]');
  const qari = bar.querySelector('[data-panel="qari"]');
  if (search) search.classList.toggle('is-on', state.mushafPanel === 'search');
  if (qari) qari.classList.toggle('is-on', Boolean(qariQueue) || state.mushafPanel === 'qari');

  // ▶ / ⏹ says what the qari is doing right now.
  const play = bar.querySelector('.mpage-play');
  if (play) {
    const on = Boolean(qariQueue);
    play.textContent = on ? '⏹' : '▶';
    play.classList.toggle('is-on', on);
    play.setAttribute('aria-label', on ? t('qari.stopAll') : t('qari.playAll'));
  }

  // The reciter's name sits in the bar; tapping it opens his panel.
  const qariName = bar.querySelector('.mpage-qari');
  if (qariName) qariName.textContent = `${qariShortName()} ▾`;

  // The size button says what the next tap does: small safha or full page.
  const size = bar.querySelector('.mpage-size');
  if (size) {
    const label = state.mushafFull !== false ? t('mpage.shrink') : t('mpage.expand');
    size.textContent = label;
    size.title = label;
  }
}

function toggleMushafPanel(page, id) {
  state.mushafPanel = state.mushafPanel === id ? '' : id;
  renderMushafBar(page);
}

/** The mushaf page on screen, or null when the mushaf tab is not showing. */
function mushafScope() {
  return els.ayaList ? els.ayaList.querySelector('.mushaf-page') : null;
}

/** Redraw the bar and its panel inside the page (safe before one exists). */
function renderMushafBar(page) {
  const target = page && page.isConnected ? page : mushafScope();
  if (!target) return;

  // A recording of the selected aya keeps its own tab open, so the Stop button
  // is always on screen while it runs.
  if (state.recording && String(state.recording.id || '').startsWith('sel-')) {
    const key = String(state.recording.id).slice(4);
    if (key) state.selectedKey = key;
    state.mushafPanel = 'aya';
  }

  // One bar and one panel, never two: anything left over is dropped first, so
  // they can never come one behind the other.
  target.querySelectorAll('.mpage-bar').forEach((node) => node.remove());
  target.querySelectorAll('.mpage-panel').forEach((node) => node.remove());

  const nextBar = mushafBar(target);
  target.appendChild(nextBar);
  armMushafBar();

  if (!state.mushafPanel) return;
  target.insertBefore(mushafPanelEl(target, state.mushafPanel), nextBar);
}

/** The panel above the bar. Talash and qari are two tabs of the one panel. */
function mushafPanelEl(page, id) {
  const panel = document.createElement('div');
  panel.className = 'mpage-panel';
  panel.dataset.panel = id;

  const head = document.createElement('div');
  head.className = 'mpage-head';

  // Both are tabs of this single panel, so choosing the other never opens a
  // second panel behind this one. A selected aya adds its own tab, with the
  // Record button that used to sit in a bar of its own.
  const tabs = document.createElement('div');
  tabs.className = 'mpage-tabs';
  const choices = [
    ['search', t('mpage.search')],
    ['qari', t('mpage.qari')],
  ];
  if (state.selectedKey) choices.push(['aya', t('mpage.aya')]);
  for (const [tabId, label] of choices) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'mpage-tab';
    item.dataset.tab = tabId;
    item.textContent = label;
    item.addEventListener('click', () => {
      state.mushafPanel = tabId;
      renderMushafBar(page);
    });
    tabs.appendChild(item);
  }

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'mpage-x';
  close.textContent = '✕';
  close.setAttribute('aria-label', t('mpage.close'));
  close.addEventListener('click', () => {
    state.mushafPanel = '';
    renderMushafBar(page);
  });

  head.append(tabs, close);
  panel.appendChild(head);

  const search = searchPanelBody(page);
  search.dataset.tab = 'search';
  const qari = qariPanelBody(page);
  qari.dataset.tab = 'qari';
  panel.append(search, qari);
  if (state.selectedKey) panel.append(selectionPanelBody());

  paintMushafPanel(panel);
  return panel;
}

/** Surah : aya, safha, juz and a word — the four ways into the Quran. */
function searchPanelBody(page) {
  const body = document.createElement('div');
  body.className = 'mpage-body';

  const openAt = async (surah, aya) => {
    const s = clamp(surah, 1, 114);
    const a = clamp(aya, 1, Math.max(1, ayaCount(s)));
    if (!s || !a) return;
    const target = await pageForAya(s, a);
    state.mushafPanel = '';
    if (target === state.page) {
      state.selectedKey = keyOf(s, a);
      renderList();
      return;
    }
    await goPageTo(target);
  };

  // ---- surah + aya
  const rowAya = document.createElement('div');
  rowAya.className = 'mpage-row';

  const surahSelect = document.createElement('select');
  surahSelect.className = 'mpage-in';
  surahSelect.setAttribute('aria-label', t('mpage.surah'));
  for (const surah of SURAHS) {
    const option = document.createElement('option');
    option.value = String(surah.n);
    option.textContent = `${surah.n}. ${surah.latin}`;
    surahSelect.appendChild(option);
  }

  const ayaInput = document.createElement('input');
  ayaInput.type = 'number';
  ayaInput.min = '1';
  ayaInput.max = '286';
  ayaInput.inputMode = 'numeric';
  ayaInput.className = 'mpage-in mpage-aya';
  ayaInput.setAttribute('aria-label', t('mpage.aya'));

  const start = mushafStartAya();
  surahSelect.value = String(start ? start.surah : state.surah);
  ayaInput.value = String(start ? start.aya : 1);
  surahSelect.addEventListener('change', () => {
    const total = Math.max(1, ayaCount(Number(surahSelect.value)));
    ayaInput.max = String(total);
    if (Number(ayaInput.value) > total) ayaInput.value = String(total);
  });

  const openAya = document.createElement('button');
  openAya.type = 'button';
  openAya.className = 'mpage-go';
  openAya.textContent = t('mpage.open');
  openAya.addEventListener('click', () => {
    openAt(Number(surahSelect.value), Number(ayaInput.value) || 1);
  });
  rowAya.append(surahSelect, ayaInput, openAya);

  // ---- safha + juz
  const rowPage = document.createElement('div');
  rowPage.className = 'mpage-row';

  const pageInput = document.createElement('input');
  pageInput.type = 'number';
  pageInput.min = '1';
  pageInput.max = String(pageMax());
  pageInput.inputMode = 'numeric';
  pageInput.className = 'mpage-in mpage-num';
  pageInput.value = String(state.page);
  pageInput.setAttribute('aria-label', t('mpage.page'));

  const openPage = document.createElement('button');
  openPage.type = 'button';
  openPage.className = 'mpage-go';
  openPage.textContent = t('mpage.page');
  openPage.addEventListener('click', async () => {
    state.mushafPanel = '';
    await goPageTo(Number(pageInput.value) || 1);
    if (!state.mushafPanel) renderMushafBar();
  });

  const juzInput = document.createElement('input');
  juzInput.type = 'number';
  juzInput.min = '1';
  juzInput.max = '30';
  juzInput.inputMode = 'numeric';
  juzInput.className = 'mpage-in mpage-num';
  juzInput.value = String(juzOfAya(start ? start.surah : 1, start ? start.aya : 1) || 1);
  juzInput.setAttribute('aria-label', t('mpage.juz'));

  const openJuz = document.createElement('button');
  openJuz.type = 'button';
  openJuz.className = 'mpage-go';
  openJuz.textContent = t('mpage.juz');
  openJuz.addEventListener('click', () => {
    const first = juzAyahs(clamp(juzInput.value, 1, 30))[0];
    if (first) openAt(first.surah, first.aya);
  });
  rowPage.append(pageInput, openPage, juzInput, openJuz);

  // ---- Madani / IndoPak
  const rowMushaf = document.createElement('div');
  rowMushaf.className = 'mpage-row';
  for (const [id, label] of [
    ['madani', 'Madani'],
    ['indopak', 'IndoPak'],
  ]) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'mpage-chip';
    chip.dataset.mushaf = id;
    chip.textContent = label;
    chip.classList.toggle('is-on', state.mushaf === id);
    chip.addEventListener('click', async () => {
      if (state.mushaf === id) return;
      state.mushaf = id;
      if (els.mushafSelect) els.mushafSelect.value = id;
      state.page = clamp(state.page, 1, pageMax());
      updatePageTotal();
      await showList();
    });
    rowMushaf.appendChild(chip);
  }

  // ---- word search
  const rowWord = document.createElement('div');
  rowWord.className = 'mpage-row';
  const wordInput = document.createElement('input');
  wordInput.type = 'search';
  wordInput.className = 'mpage-in mpage-word';
  wordInput.placeholder = t('mpage.word');
  wordInput.setAttribute('aria-label', t('mpage.word'));
  const find = document.createElement('button');
  find.type = 'button';
  find.className = 'mpage-go';
  find.textContent = t('mpage.wordFind');
  const hits = document.createElement('div');
  hits.className = 'mpage-hits';

  const search = () => {
    hits.textContent = '';
    const list = findAyaat(wordInput.value);
    if (!list.length) {
      hits.textContent = t('mpage.wordNone');
      return;
    }
    for (const hit of list) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'mpage-hit';
      const ref = document.createElement('span');
      ref.className = 'mpage-hit-ref';
      ref.textContent = `${hit.surah}:${hit.aya}`;
      const text = document.createElement('span');
      text.className = 'mpage-hit-text';
      text.lang = 'ar';
      text.dir = 'rtl';
      text.textContent = hit.text;
      row.append(ref, text);
      row.addEventListener('click', () => openAt(hit.surah, hit.aya));
      hits.appendChild(row);
    }
  };
  find.addEventListener('click', search);
  wordInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    search();
  });
  rowWord.append(wordInput, find);

  body.append(rowAya, rowPage, rowMushaf, rowWord, hits);
  return body;
}

/** Shuru se kitna, kitni dafa, kis qari se — all from the same panel. */
function qariPanelBody(page) {
  const body = document.createElement('div');
  body.className = 'mpage-body';

  const startRow = document.createElement('div');
  startRow.className = 'mpage-row';
  const startLabel = document.createElement('span');
  startLabel.className = 'mpage-start-label';
  startLabel.dataset.live = 'start';
  startRow.appendChild(startLabel);

  // how much to read
  const rangeRow = document.createElement('div');
  rangeRow.className = 'mpage-row';
  const rangeLabel = document.createElement('span');
  rangeLabel.className = 'mpage-lbl';
  rangeLabel.textContent = t('mpage.howMuch');
  rangeRow.appendChild(rangeLabel);
  for (const [id, label] of [
    ['page', t('mpage.thisPage')],
    ['surah', t('mpage.thisSurah')],
    ['count', t('mpage.count')],
  ]) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'mpage-chip';
    chip.dataset.range = id;
    chip.textContent = label;
    chip.addEventListener('click', () => {
      state.mpRange = id;
      renderMushafBar(page);
    });
    rangeRow.appendChild(chip);
  }

  const countInput = document.createElement('input');
  countInput.type = 'number';
  countInput.min = '1';
  countInput.max = '300';
  countInput.inputMode = 'numeric';
  countInput.className = 'mpage-in mpage-num';
  countInput.value = String(state.mpCount);
  countInput.setAttribute('aria-label', t('mpage.count'));
  countInput.addEventListener('change', () => {
    state.mpCount = clamp(countInput.value, 1, 300);
    state.mpRange = 'count';
    const panel = countInput.closest('.mpage-panel');
    if (panel) {
      for (const chip of panel.querySelectorAll('[data-range]')) {
        chip.classList.toggle('is-on', chip.dataset.range === 'count');
      }
    }
    paintMushafPanel(panel);
    paintMushafBar(els.ayaList.querySelector('.mpage-bar'));
  });
  rangeRow.appendChild(countInput);

  // how many times each aya
  const repeatRow = document.createElement('div');
  repeatRow.className = 'mpage-row';
  const repeatLabel = document.createElement('span');
  repeatLabel.className = 'mpage-lbl';
  repeatLabel.textContent = t('mpage.repeat');
  repeatRow.appendChild(repeatLabel);
  for (const n of [1, 2, 3, 5]) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'mpage-chip';
    chip.dataset.repeat = String(n);
    chip.textContent = `${n}×`;
    chip.classList.toggle('is-on', repeatCount() === n);
    chip.addEventListener('click', () => {
      setRepeatCount(n);
      if (els.qariRepeat) els.qariRepeat.value = String(n);
      const panel = chip.closest('.mpage-panel');
      if (panel) {
        for (const other of panel.querySelectorAll('[data-repeat]')) {
          other.classList.toggle('is-on', other === chip);
        }
      }
    });
    repeatRow.appendChild(chip);
  }

  // which reciter
  const qariRow = document.createElement('div');
  qariRow.className = 'mpage-row';
  const qariLabel = document.createElement('span');
  qariLabel.className = 'mpage-lbl';
  qariLabel.textContent = t('mpage.reciter');
  const qariSelect = document.createElement('select');
  qariSelect.className = 'mpage-in';
  qariSelect.dataset.live = 'qari';
  qariSelect.setAttribute('aria-label', t('mpage.reciter'));
  for (const item of reciters()) {
    const option = document.createElement('option');
    option.value = item.id;
    option.textContent = item.name;
    qariSelect.appendChild(option);
  }
  qariSelect.value = currentQari();
  qariSelect.addEventListener('change', () => {
    setReciter(qariSelect.value);
    if (els.qariSelect) els.qariSelect.value = qariSelect.value;
    // A reciter change takes effect from the next aya.
    if (state.playingKey) paintPlaying(0, 0);
  });
  qariRow.append(qariLabel, qariSelect);

  // play / stop
  const playRow = document.createElement('div');
  playRow.className = 'mpage-row mpage-play';
  const play = document.createElement('button');
  play.type = 'button';
  play.className = 'btn primary mpage-play-btn';
  play.dataset.live = 'play';
  play.addEventListener('click', () => {
    if (qariQueue) {
      stopAyaAudio();
      return;
    }
    const list = mushafQueue();
    if (!list.length) {
      toast(t('mpage.noQari'));
      return;
    }
    startQueue(list);
  });
  playRow.appendChild(play);

  body.append(startRow, rangeRow, repeatRow, qariRow, playRow);
  return body;
}

/** Keep the panel's live bits in step with the app's state. */
function paintMushafPanel(panel) {
  if (!panel) return;

  // One panel with three possible tabs: only the chosen one is on screen. The
  // aya's tab only exists while an aya is selected.
  const tab =
    state.mushafPanel === 'qari'
      ? 'qari'
      : state.mushafPanel === 'aya' && state.selectedKey
        ? 'aya'
        : 'search';
  for (const button of panel.querySelectorAll('.mpage-tab')) {
    button.classList.toggle('is-on', button.dataset.tab === tab);
  }
  for (const body of panel.querySelectorAll('.mpage-body[data-tab]')) {
    body.hidden = body.dataset.tab !== tab;
  }

  const start = mushafStartAya();
  const label = panel.querySelector('[data-live="start"]');
  if (label) {
    label.textContent = start
      ? `${t('mpage.start')}: ${start.surah}:${start.aya} · ${
          state.selectedKey ? t('mpage.startSelected') : t('mpage.startPage')
        }`
      : t('mpage.noQari');
  }
  for (const chip of panel.querySelectorAll('[data-range]')) {
    chip.classList.toggle('is-on', chip.dataset.range === state.mpRange);
  }
  for (const chip of panel.querySelectorAll('[data-repeat]')) {
    chip.classList.toggle('is-on', Number(chip.dataset.repeat) === repeatCount());
  }
  for (const chip of panel.querySelectorAll('[data-mushaf]')) {
    chip.classList.toggle('is-on', chip.dataset.mushaf === state.mushaf);
  }
  const qariSelect = panel.querySelector('[data-live="qari"]');
  if (qariSelect) qariSelect.value = currentQari();
  const play = panel.querySelector('[data-live="play"]');
  if (play) play.textContent = qariQueue ? t('mpage.stop') : t('mpage.play');
}

/** The whole surah, from the aya on screen to its end. */
function playSurahFromHere() {
  const first = state.verses[0];
  if (!first) return;
  const total = Math.max(first.aya, ayaCount(first.surah) || first.aya);
  const list = [];
  for (let aya = first.aya; aya <= total; aya += 1) list.push([first.surah, aya]);
  startQueue(list);
}

/** Everything on the page that is open right now. */
function playThisPage() {
  const list = state.verses.map((verse) => [verse.surah, verse.aya]);
  startQueue(list);
}

/** One ayaat that the person picked on the page. */
function playPickedAya() {
  const key = state.selectedKey;
  if (!key) {
    toast(t('qari.pickAya'));
    return;
  }
  const [surah, aya] = String(key).split(':').map(Number);
  if (!surah || !aya) {
    toast(t('qari.pickAya'));
    return;
  }
  startQueue([[surah, aya]]);
}

let qariMenu = null;

function closeQariMenu() {
  if (qariMenu) qariMenu.hidden = true;
}

/** A small menu under the Qari button: whole surah, this page, or one aya. */
function openQariMenu() {
  if (!els.qariAll) return;
  if (!qariMenu || !qariMenu.isConnected) {
    const box = document.createElement('div');
    box.className = 'qari-menu';
    box.setAttribute('role', 'menu');
    const items = [
      ['surah', 'qari.optSurah', playSurahFromHere],
      ['page', 'qari.optPage', playThisPage],
      ['aya', 'qari.optAya', playPickedAya],
    ];
    for (const [kind, label, run] of items) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'qari-menu-item';
      button.dataset.kind = kind;
      button.setAttribute('role', 'menuitem');
      button.textContent = t(label);
      button.addEventListener('click', () => {
        closeQariMenu();
        run();
      });
      box.appendChild(button);
    }
    document.body.appendChild(box);
    qariMenu = box;
  }

  // Fresh labels every time: the language may have changed since it was built.
  qariMenu.querySelector('[data-kind="surah"]').textContent = t('qari.optSurah');
  qariMenu.querySelector('[data-kind="page"]').textContent = t('qari.optPage');
  qariMenu.querySelector('[data-kind="aya"]').textContent = t('qari.optAya');

  const rect = els.qariAll.getBoundingClientRect();
  qariMenu.hidden = false;
  const width = qariMenu.offsetWidth;
  const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8));
  qariMenu.style.left = `${left}px`;
  qariMenu.style.top = `${Math.round(rect.bottom + 6)}px`;
}

function toggleQariMenu() {
  if (qariQueue) {
    stopAyaAudio();
    closeQariMenu();
    return;
  }
  if (qariMenu && !qariMenu.hidden) closeQariMenu();
  else openQariMenu();
}

function restoreSelection() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE.selection) || 'null');
    if (stored) {
      if (['surah', 'page'].includes(stored.mode)) state.mode = stored.mode;
      if (stored.mushaf === 'indopak' || stored.mushaf === 'madani') state.mushaf = stored.mushaf;
      if (Number.isInteger(stored.surah)) state.surah = clamp(stored.surah, 1, 114);
      if (Number.isInteger(stored.page)) state.page = clamp(stored.page, 1, 610);
    }
    const modelId = localStorage.getItem(STORAGE.model);

    if (modelId && MODELS.some((m) => m.id === modelId)) els.modelSelect.value = modelId;
    if (els.accurateMode) els.accurateMode.checked = localStorage.getItem(STORAGE.speed) === 'accurate';
  } catch (error) {
    console.warn('selection restore failed', error);
  }

  els.surahSelect.value = String(state.surah);
  els.mushafSelect.value = state.mushaf;
  els.pageNumber.value = String(state.page);

  try {
    const reading = JSON.parse(localStorage.getItem(STORAGE.reading) || 'null');
    if (reading) {
      if (reading.theme === 'dark' || reading.theme === 'light') state.theme = reading.theme;
      if (Number.isFinite(reading.fontSize)) {
        state.fontSize = Math.min(SIZE_MAX, Math.max(SIZE_MIN, reading.fontSize));
      }
    } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      state.theme = 'dark';
    }
  } catch (error) {
    console.warn('reading prefs restore failed', error);
  }
  applyReading();
  applyMode();
}

function persistSelection() {
  try {
    localStorage.setItem(
      STORAGE.selection,
      JSON.stringify({
        mode: state.mode,
        mushaf: state.mushaf,
        surah: state.surah,
        page: state.page,
      })
    );
  } catch (error) {
    console.warn('selection persist failed', error);
  }
}

function clamp(value, min, max) {
  const n = Number.parseInt(value, 10);
  if (Number.isNaN(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function applyReading(persist = true) {
  document.body.dataset.theme = state.theme;
  document.documentElement.style.setProperty('--aya-size', `${state.fontSize}px`);
  if (els.toggleTheme) {
    els.toggleTheme.textContent = state.theme === 'dark' ? '☀' : '🌙';
    els.toggleTheme.setAttribute('aria-pressed', String(state.theme === 'dark'));
  }
  if (els.readingMeta) {
    els.readingMeta.textContent = `${state.fontSize}px`;
  }
  if (persist) {
    try {
      localStorage.setItem(
        STORAGE.reading,
        JSON.stringify({
          theme: state.theme,
          fontSize: state.fontSize,
        })
      );
    } catch (error) {
      console.warn('reading prefs persist failed', error);
    }
  }
}

function stepFont(delta) {
  state.fontSize = Math.min(SIZE_MAX, Math.max(SIZE_MIN, state.fontSize + delta));
  applyReading();
}

function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  applyReading();
  toast(state.theme === 'dark' ? t('theme.on') : t('theme.off'));
}

// ---------------------------------------------------------------- listing

function applyMode() {
  const isPage = state.mode === 'page';
  const isSearch = state.mode === 'search';
  els.pickerSurah.hidden = state.mode !== 'surah';
  els.pickerPage.hidden = !isPage;
  if (isPage) paintMushafPrints();
  els.pickerSearch.hidden = !isSearch;
  els.tabSurah.classList.toggle('is-active', state.mode === 'surah');
  els.tabPage.classList.toggle('is-active', isPage);
  els.tabSearch.classList.toggle('is-active', isSearch);

  els.ayaList.hidden = isSearch;
  els.searchResults.hidden = !isSearch;
  els.listFooter.hidden = isSearch || state.visible >= state.verses.length;
  document.body.dataset.mode = state.mode;

  const immersive = isPage && currentView === 'reader' && state.mushafFull !== false;
  document.body.classList.toggle('is-mushaf-full', immersive);
  // The page's own bar and panel belong to the mushaf tab only.
  if (!isPage) state.mushafPanel = '';
}

function updatePageTotal() {
  const total = pageMax();
  els.pageTotal.textContent = t('page.total', { total });
  els.pageNumber.max = String(total);
}

function pageMax() {
  return state.mushaf === 'indopak' ? INDOPAK_PAGES : MADANI_PAGE_TOTAL;
}

/**
 * The printed mushafs to choose from — two cards, the one in hand ticked, like
 * the other Quran apps. No Quran text sits in a card: only the print's name and
 * its number of safhe, so the text itself is never touched.
 */
function paintMushafPrints() {
  const root = els.mushafPrints;
  if (!root) return;
  root.innerHTML = '';

  const prints = [
    ['madani', 'Mushaf Al Madina', 'Uthmani print · 604 safhe'],
    ['indopak', 'IndoPak', 'Nastaleeq print · 610 safhe'],
  ];

  for (const [id, name, sub] of prints) {
    const selected = state.mushaf === id;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `print-card${selected ? ' is-on' : ''}`;
    card.dataset.mushaf = id;
    card.setAttribute('aria-pressed', String(selected));

    const thumb = document.createElement('span');
    thumb.className = `print-thumb print-${id}`;

    const tick = document.createElement('span');
    tick.className = 'print-tick';
    tick.textContent = '✓';
    thumb.appendChild(tick);

    const strong = document.createElement('strong');
    strong.textContent = name;
    const note = document.createElement('span');
    note.className = 'print-sub';
    note.textContent = sub;

    card.append(thumb, strong, note);
    card.addEventListener('click', () => {
      if (state.mushaf === id) return;
      state.mushaf = id;
      if (els.mushafSelect) els.mushafSelect.value = id;
      state.page = 1;
      updatePageTotal();
      paintMushafPrints();
      showList();
    });
    root.appendChild(card);
  }
}

/** The qari's short name for the bar (his first name), or "Qari". */
function qariShortName() {
  const id = currentQari();
  const found = reciters().find((reciter) => reciter.id === id);
  const name = found ? String(found.name || '') : '';
  return name ? name.split(' ')[0] : t('mpage.qari');
}

/** ▶ in the bar: the qari recites on to the end of the surah, page after page. */
function toggleQariPage(page) {
  if (qariQueue) {
    stopAyaAudio();
    return;
  }
  const start = mushafStartAya();
  if (!start) {
    toast(t('mpage.noQari'));
    return;
  }
  // From this safha to the end of the surah, not just this one page: the
  // recitation must not stop at the page's edge.
  const list = [];
  const total = Math.max(start.aya, ayaCount(start.surah));
  for (let aya = start.aya; aya <= total; aya += 1) list.push([start.surah, aya]);
  if (!list.length) {
    toast(t('mpage.noQari'));
    return;
  }
  startQueue(list);
}

/**
 * The lines of the safha on screen.
 *
 * At the print's own 15 lines the printed line breaks are used, so every lafz
 * sits where the mus'haf has it. Another count (A− / A+ in the bar) is the same
 * page cut into that many even lines: fewer lines give every word more room and
 * more lines give it less, so the words can be made bigger or smaller, and not
 * one word is dropped.
 */
function linesForPage() {
  const words = state.verses.reduce((n, verse) => n + verse.words.length, 0);
  const printed = state.mushaf === 'madani' ? madaniPageLines(state.page) : state.indopakLens;
  // The printed line breaks are used when they account for exactly these words:
  // every lafz then sits on the line the print has it on.
  if (Array.isArray(printed) && printed.reduce((a, b) => a + b, 0) === words) return printed;
  // A page never opened online has no printed lines: it is cut into the print's
  // own fifteen even lines, never left as one flow of text.
  return evenLines(words, LINES_DEFAULT);
}

async function showList() {
  if (!isLoaded()) return;
  state.visible = CHUNK;
  state.selectedKey = null;
  // The aya's tab belongs to that aya: a new page closes it.
  if (state.mushafPanel === 'aya') state.mushafPanel = '';
  state.pageAlignment = null;
  els.rangeError.hidden = true;
  state.page = clamp(state.page, 1, pageMax());

  try {
    if (state.mode === 'page') {
      if (state.mushaf === 'indopak') {
        setGlobalStatus(t('status.indopak', { page: state.page }));
        const data = await indopakPageData(state.page);
        state.verses = data.verses.map((entry) =>
          verseFromWords(entry.surah, entry.aya, entry.words)
        );
        // The printed lines come with the page itself (15 to a safha, like a
        // hafizi mus'haf), so every lafz sits on the line the print has it on.
        // A page never opened while online has no line numbers: it is cut into
        // 15 even lines instead, so it is never left as one flow of text.
        const words = state.verses.reduce((n, verse) => n + verse.words.length, 0);
        const printedTotal = data.lens.reduce((a, b) => a + b, 0);
        state.indopakLens = printedTotal === words ? data.lens : evenLines(words, 15);
        // Remember which page each aya came from: the qari can then turn the
        // page straight to it instead of guessing.
        state.verses.forEach((verse) => indopakPageOf.set(keyOf(verse.surah, verse.aya), state.page));
        setGlobalStatus('');
        els.listTitle.textContent = t('list.pageIndopak', {
          page: state.page,
          total: INDOPAK_PAGES,
        });
      } else {
        const list = madaniPageAyahs(state.page);
        if (!list.length) throw new Error(t('error.pageText'));
        state.verses = list.map(({ surah, aya }) => getVerses(surah, aya, aya)[0]).filter(Boolean);
        els.listTitle.textContent = t('list.pageMadani', { page: state.page, total: pageMax() });
      }
    } else {
      const total = Math.max(1, ayaCount(state.surah));
      state.verses = getVerses(state.surah, 1, total);
      els.listTitle.textContent = t('list.surah', {
        name: surahName(state.surah),
        total,
      });
    }
    els.pageNumber.value = String(state.page);
  } catch (error) {
    setGlobalStatus('');
    showError(error.message);
    state.verses = [];
  }

  renderList();
  renderTajweed();
  persistSelection();
}

/**
 * An aya of a printed page, word for word, exactly as that page has it: nothing
 * is re-split, so a word can never drift onto another line. The IndoPak page
 * carries no basmala of a surah as words, so it is supplied for aya 1 and drawn
 * on its own line, as the print does.
 */
function verseFromWords(surah, aya, words) {
  const list = (Array.isArray(words) ? words : []).filter((word) => String(word || '').trim());
  const basmala = surah !== 1 && surah !== 9 && aya === 1 ? INDOPAK_BASMALA : null;
  const text = list.join(' ');
  return {
    surah,
    aya,
    text,
    ayaText: text,
    basmala,
    words: list,
    prefixWords: basmala ? basmala.split(/\s+/).filter(Boolean) : [],
    optional: list.map(() => false),
    hasBasmala: Boolean(basmala),
  };
}

function keyOf(surah, aya) {
  return `${surah}:${aya}`;
}

function verseOf(key) {
  return state.verses.find((verse) => keyOf(verse.surah, verse.aya) === key) || null;
}

function renderList() {
  els.ayaList.innerHTML = '';
  renderResume();
  if (state.mode === 'page') {
    renderMushafPage();
    updateRecordButtons();
    return;
  }

  const verses = state.verses.slice(0, state.visible);
  if (!verses.length) {
    const empty = document.createElement('p');
    empty.className = 'hint';
    empty.textContent = t('list.none');
    els.ayaList.appendChild(empty);
  }
  for (const verse of verses) els.ayaList.appendChild(ayaCard(verse));

  els.listFooter.hidden = state.visible >= state.verses.length;
  updateRecordButtons();
}

// ------------------------------------------------------------- aya cards

function ayaCard(verse) {
  const key = keyOf(verse.surah, verse.aya);
  const alignment = state.results.get(key);

  const card = document.createElement('article');
  card.className = 'aya-card';
  card.id = `card-${idOf(key)}`;

  const head = document.createElement('div');
  head.className = 'aya-head';

  const badge = document.createElement('span');
  badge.className = 'aya-badge';
  badge.textContent = key;

  const share = document.createElement('button');
  share.type = 'button';
  share.className = 'icon-btn small';
  share.title = t('share.aya');
  share.textContent = '↗';
  share.addEventListener('click', () => shareAya(verse));

  const mine = myAudioButton(key);
  head.append(badge, starButton(key), hearButton(key));
  if (mine) head.appendChild(mine);
  head.appendChild(share);

  const text = document.createElement('div');
  text.className = 'aya-text';
  text.lang = 'ar';
  text.dir = 'rtl';
  renderAyaText(text, verse, alignment);

  const status = document.createElement('p');
  status.className = 'aya-status';
  status.dataset.role = 'status';

  const result = document.createElement('div');
  result.className = 'aya-result';
  if (alignment) renderAyaResult(result, alignment, key);

  const actions = document.createElement('div');
  actions.className = 'aya-actions';

  const record = document.createElement('button');
  record.type = 'button';
  record.className = 'btn primary record-aya';
  record.dataset.recId = key;
  record.dataset.label = t('record');
  record.textContent = t('record');
  record.addEventListener('click', () => toggleRecording(key, [key]));
  actions.appendChild(record);

  card.append(head);
  if (verse.basmala) card.appendChild(basmalaLine(verse.basmala));
  card.append(text, ayaMeta(key), status, result, actions);
  return card;
}

/** The surah's basmala as its own line, above the first aya. */
function basmalaLine(text) {
  const line = document.createElement('div');
  line.className = 'basmala-line';
  line.lang = 'ar';
  line.dir = 'rtl';
  line.textContent = text;
  return line;
}

function idOf(key) {
  return key.replace(/[^a-zA-Z0-9]/g, '-');
}

// -------------------------------------------------------------- aya marks

/** ★ bookmark toggle for one aya. */
function starButton(key) {
  const star = document.createElement('button');
  star.type = 'button';
  star.className = 'icon-btn small star-btn';
  star.title = t('mark.star');
  star.setAttribute('aria-label', t('mark.star'));
  const paint = () => {
    const on = isStarred(key);
    star.textContent = on ? '★' : '☆';
    star.classList.toggle('is-on', on);
    star.setAttribute('aria-pressed', String(on));
  };
  paint();
  star.addEventListener('click', () => {
    toggleStar(key);
    paint();
    renderProgress();
  });
  return star;
}

/** ✓ memorised / ↺ redo / ＋ unmarked — tap to cycle. */
function markChip(key) {
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'chip mark-chip';
  const paint = () => {
    const mark = markOf(key);
    chip.dataset.mark = mark;
    chip.textContent =
      mark === 'ok'
        ? `✓ ${t('mark.ok')}`
        : mark === 'redo'
          ? `↺ ${t('mark.redo')}`
          : `＋ ${t('mark.none')}`;
    chip.setAttribute('aria-pressed', String(mark !== 'none'));
  };
  paint();
  chip.addEventListener('click', () => {
    cycleMark(key);
    paint();
    renderProgress();
    announceBadges();
  });
  return chip;
}

/** Mark chip + last score, under an aya's text. */
function ayaMeta(key) {
  const row = document.createElement('div');
  row.className = 'aya-meta';
  row.appendChild(markChip(key));
  const score = scoreOf(key);
  if (typeof score === 'number') {
    const mini = document.createElement('span');
    mini.className = 'mini-score';
    mini.title = t('progress.average');
    mini.textContent = `${score}%`;
    row.appendChild(mini);
  }
  return row;
}

/** The "back where you were" chip in the surah picker. */
function renderResume() {
  if (!els.resumeAya) return;
  const key = resumeKey();
  els.resumeAya.hidden = !key;
  els.resumeAya.textContent = key ? `↩ ${key}` : '';
  els.resumeAya.title = t('progress.resume');
  els.resumeAya.setAttribute('aria-label', t('progress.resume'));
}

// ------------------------------------------------------------- mushaf page

/** The selected aya's own options — a tab of the one panel, not a second bar. */
function selectionPanelBody() {
  const body = document.createElement('div');
  body.className = 'mpage-body';
  body.dataset.tab = 'aya';
  if (!state.selectedKey) return body;
  const selected = verseOf(state.selectedKey);
  if (!selected) return body;
  const key = state.selectedKey;

  const label = document.createElement('span');
  label.className = 'selection-label';
  label.textContent = t('selection.aya', { ref: key });

  const share = document.createElement('button');
  share.type = 'button';
  share.className = 'btn ghost small';
  share.textContent = t('share');
  share.addEventListener('click', () => shareAya(selected));

  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'btn ghost small';
  clear.textContent = t('cancel');
  clear.addEventListener('click', () => {
    state.selectedKey = null;
    state.mushafPanel = '';
    renderList();
  });

  const record = document.createElement('button');
  record.type = 'button';
  record.className = 'btn primary small';
  record.dataset.recId = `sel-${key}`;
  record.dataset.label = t('record.aya');
  record.textContent = t('record.aya');
  record.addEventListener('click', () => toggleRecording(`sel-${key}`, [key]));

  const status = document.createElement('span');
  status.className = 'aya-status';
  status.dataset.role = 'status';

  // The buttons sit in one wrapping row, as they did in the old bar.
  const row = document.createElement('div');
  row.className = 'mpage-row';
  row.append(record, starButton(key), hearButton(key));
  const mine = myAudioButton(key);
  if (mine) row.appendChild(mine);
  row.append(markChip(key), share, clear);

  body.append(label, row, status);
  return body;
}

/**
 * A tap on an aya selects it and opens its options as a tab of the one panel.
 * Nothing else on the page is thrown away, so tapping stays quick.
 */
function selectAya(page, key) {
  state.selectedKey = state.selectedKey === key ? null : key;
  if (state.selectedKey) setResume(state.selectedKey);

  for (const seg of page.querySelectorAll('.aya-seg.is-selected')) {
    seg.classList.remove('is-selected');
  }
  if (state.selectedKey) {
    const segs = page.querySelectorAll('.aya-seg');
    for (const seg of segs) {
      if (seg.dataset.key === state.selectedKey) seg.classList.add('is-selected');
    }
  }

  // The aya's options live in the same panel as talash and qari: tapping an aya
  // opens it, tapping it again closes it.
  state.mushafPanel = state.selectedKey ? 'aya' : '';
  renderMushafBar(page);

  window.requestAnimationFrame(() => fitMushafPage(page));
}


/**
 * The safha as one picture (an SVG), with the bar and its panel under it.
 * Returns false when the picture could not be made: the caller then draws the
 * page as text, so the mushaf is never blank.
 */
function renderMushafSheet(page) {
  const sheet = document.createElement('div');
  sheet.className = 'mushaf-sheet';
  sheet.dir = 'rtl';
  try {
    sheet.innerHTML = pageSvg({
      mushaf: state.mushaf,
      number: state.page,
      verses: state.verses,
      lens: state.mushafLens,
    });
  } catch (error) {
    return false;
  }
  if (!sheet.querySelector('svg')) return false;

  page.classList.add('is-sheet');
  page.appendChild(sheet);

  page.appendChild(mushafBar(page));
  if (state.mushafPanel) page.appendChild(mushafPanelEl(page, state.mushafPanel));

  // A tap on the picture brings the bar back (it slides away by itself).
  page.addEventListener('pointerdown', (event) => {
    const target = event.target;
    if (target && target.closest && target.closest('.mpage-bar, .mpage-panel')) return;
    armMushafBar();
  });

  if (state.turn) page.classList.add(state.turn === 'fwd' ? 'turn-fwd' : 'turn-back');
  state.turn = '';
  els.ayaList.appendChild(page);
  armMushafBar();
  attachPageSwipe(page);
  return true;
}

function renderMushafPage() {
  const page = document.createElement('div');
  page.className = 'mushaf-page';
  page.id = 'mushaf-page';
  page.dir = 'rtl';
  page.classList.add(state.mushaf === 'indopak' ? 'mf-indopak' : 'mf-madani');

  const text = document.createElement('div');
  text.className = 'page-text';
  text.lang = 'ar';
  text.dir = 'rtl';

  // The lines of the safha: the print's own fifteen (or the lines of an even cut
  // when a page never opened online has no printed lines).
  state.mushafLens = linesForPage();

  // The mushaf tab is a PICTURE of the printed safha: one SVG drawn at the
  // print's own width, so no line re-flows, nothing slides under the frame and
  // the phone's pinch-zoom enlarges it like a printed page. If the picture
  // cannot be made, the page is drawn as text — never left blank.
  if (state.mushafImage !== false && renderMushafSheet(page)) return;

  const asLines = renderMadaniLines(text, page, state.mushafLens);
  if (!asLines) {
    text.classList.remove('is-lines');
    text.textContent = '';
    state.verses.forEach((verse) => {
      if (verse.basmala) text.appendChild(basmalaLine(verse.basmala));
      const key = keyOf(verse.surah, verse.aya);
      const seg = document.createElement('span');
      seg.className = 'aya-seg';
      seg.dataset.key = key;
      if (state.selectedKey === key) seg.classList.add('is-selected');

      renderAyaText(seg, verse, state.results.get(key));

      const marker = document.createElement('span');
      marker.className = 'aya-marker';
      marker.textContent = toArabicDigits(verse.aya);
      marker.setAttribute('aria-label', `Aya ${verse.aya}`);
      seg.appendChild(document.createTextNode(' '));
      seg.appendChild(marker);
      seg.appendChild(document.createTextNode(' '));

      seg.addEventListener('click', () => selectAya(page, key));

      text.appendChild(seg);
    });
  }
  page.appendChild(mushafTopStrip());
  page.appendChild(text);

  if (state.pageAlignment) {
    const strip = document.createElement('div');
    strip.className = `aya-score ${scoreClass(state.pageAlignment.score)}`;
    const score = document.createElement('span');
    score.className = 'score-value';
    score.textContent = `${state.pageAlignment.score}%`;
    const verdict = document.createElement('span');
    verdict.className = 'score-verdict';
    verdict.textContent = state.pageAlignment.verdict;
    const counts = document.createElement('span');
    counts.className = 'score-counts';
    counts.textContent = countsLine(state.pageAlignment.counts);
    strip.append(score, verdict, counts);
    page.appendChild(strip);

    const mistakes = document.createElement('div');
    mistakes.className = 'page-mistakes';
    for (const verse of state.verses) {
      const key = keyOf(verse.surah, verse.aya);
      const alignment = state.results.get(key);
      if (!alignment) continue;
      const problems = alignment.results.filter((r) => r.status !== WORD_STATUS.CORRECT);
      if (!problems.length) continue;
      mistakes.appendChild(mistakeBlock(key, problems));
    }
    page.appendChild(mistakes);
  }

  const actions = document.createElement('div');
  actions.className = 'page-actions';

  // No page-level recording here: the mushaf page is for reading along. A single
  // aya can still be checked from the aya list, or recorded aya by aya.

  const status = document.createElement('p');
  status.className = 'aya-status';
  status.dataset.role = 'status';
  actions.appendChild(status);

  page.appendChild(actions);

  // The bar along the bottom of the page: talash (surah / safha / juz / lafz),
  // the qari, the size of the safha and the page number. It floats over the page,
  // so opening it never makes the safha smaller.
  page.appendChild(mushafBar(page));
  if (state.mushafPanel) page.appendChild(mushafPanelEl(page, state.mushafPanel));

  // A tap on the safha itself (not on the bar or its panel) brings the bar
  // back, so a hidden bar is always one tap away.
  page.addEventListener('pointerdown', (event) => {
    const target = event.target;
    if (target && target.closest && target.closest('.mpage-bar, .mpage-panel')) return;
    armMushafBar();
  });

  if (state.turn) page.classList.add(state.turn === 'fwd' ? 'turn-fwd' : 'turn-back');
  state.turn = '';
  els.ayaList.appendChild(page);
  // The bar is on screen for a moment and then slides away, so the safha is
  // read like a printed page; a tap brings it back.
  armMushafBar();
  // A page turn while the qari is reciting keeps the colour on the right aya.
  if (state.playingKey) {
    for (const seg of page.querySelectorAll('.aya-seg')) {
      if (seg.dataset.key === state.playingKey) seg.classList.add('is-playing');
    }
  }
  fitMushafPage(page);
  attachPageSwipe(page);
  if (window.ResizeObserver) {
    const text = page.querySelector('.page-text');
    let last = '';
    const ro = new ResizeObserver(() => {
      if (!page.isConnected) { ro.disconnect(); return; }
      const size = `${text.clientWidth}x${text.clientHeight}`;
      if (size === last || !text.clientWidth) return;
      last = size;
      fitMushafPage(page);
    });
    ro.observe(text);
  }
  // The Arabic font may arrive after the first fit: fit once more when it has.
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (page.isConnected) fitMushafPage(page);
    });
  }
}

const BASMALA_FALLBACK = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';

/** Thin strip above the page, as in the printed mus'haf: juz, page number, surah. */
function mushafTopStrip() {
  const strip = document.createElement('div');
  strip.className = 'mpage-top';
  strip.dir = 'rtl';
  const first = state.verses[0];
  const juz = first ? juzOfAya(first.surah, first.aya) : 0;
  const right = document.createElement('span');
  right.className = 'mpage-juz';
  right.lang = 'ar';
  // IndoPak pages head the same corner with "پارہ", the Madani ones with "الجزء".
  right.textContent = juz
    ? state.mushaf === 'indopak'
      ? `پارہ ${toArabicDigits(juz)}`
      : `الجزء ${toArabicDigits(juz)}`
    : '';
  const mid = document.createElement('span');
  mid.className = 'mpage-no';
  mid.textContent = toArabicDigits(state.page);
  const left = document.createElement('span');
  left.className = 'mpage-surah';
  left.lang = 'ar';
  const last = state.verses[state.verses.length - 1] || first;
  const sOf = (n) => (SURAHS[n - 1] ? SURAHS[n - 1].arabic : '');
  left.textContent = last ? `سورة ${sOf(last.surah)}` : '';
  strip.append(right, mid, left);
  return strip;
}

/**
 * Fill `text` with the printed lines of the current page. Returns false (and
 * leaves `text` for the flowing fallback) when the line data does not add up to
 * the words on the page, so a page is never shown with a word missing.
 *
 * Two things the printed page needs: a surah that begins in the middle of a line
 * splits that line in two (its banner can never sit under the previous surah's
 * words), and the IndoPak pages carry the basmala as words of their own, so those
 * are counted into the flow instead of being drawn as a separate line.
 */
function renderMadaniLines(text, page, lens) {
  const flat = [];
  for (const verse of state.verses) {
    const key = keyOf(verse.surah, verse.aya);
    const alignment = state.results.get(key);
    verse.words.forEach((word, i) => {
      flat.push({
        verse,
        key,
        i,
        word,
        alignment,
        lastWord: i === verse.words.length - 1,
        first: i === 0,
      });
    });
  }
  const total = lens.reduce((a, b) => a + b, 0);
  if (!lens.length || total !== flat.length) return false;

  text.classList.add('is-lines');

  const surahBanner = (verse) => {
    const banner = document.createElement('div');
    banner.className = 'msurah';
    const inner = document.createElement('div');
    inner.className = 'msurah-in';
    inner.lang = 'ar';
    const info = SURAHS[verse.surah - 1];
    inner.textContent = `سورة ${info ? info.arabic : ''}`;
    banner.appendChild(inner);
    text.appendChild(banner);
  };

  const basmalaRow = (verse) => {
    const row = document.createElement('div');
    row.className = 'mbasmala';
    const inner = document.createElement('div');
    inner.className = 'mbasmala-in';
    inner.lang = 'ar';
    inner.dir = 'rtl';
    inner.textContent = verse.basmala || BASMALA_FALLBACK;
    row.appendChild(inner);
    text.appendChild(row);
  };

  const emitRow = (entries) => {
    const row = document.createElement('div');
    row.className = 'mline';
    const inner = document.createElement('div');
    inner.className = 'mline-in';
    inner.lang = 'ar';
    inner.dir = 'rtl';

    let seg = null;
    entries.forEach((entry, n) => {
      if (!seg || seg.dataset.key !== entry.key) {
        if (seg) inner.appendChild(document.createTextNode(' '));
        seg = document.createElement('span');
        seg.className = 'aya-seg';
        seg.dataset.key = entry.key;
        if (state.selectedKey === entry.key) seg.classList.add('is-selected');
        const key = entry.key;
        seg.addEventListener('click', () => selectAya(page, key));
        inner.appendChild(seg);
      } else {
        seg.appendChild(document.createTextNode(' '));
      }

      const result = entry.alignment ? entry.alignment.results[entry.i] : null;
      // Every word is its own span so the qari's word can be coloured without
      // touching a single letter of the text.
      const span = document.createElement('span');
      span.className = 'mw';
      // Word timings count the Tanzil words, basmala included, so only the Madani
      // text (which is Tanzil's) gets word colouring; IndoPak words are not aligned.
      const timed = state.mushaf === 'madani';
      span.dataset.w = String(timed ? entry.i + (entry.verse.hasBasmala ? entry.verse.prefixWords.length : 0) : -1);
      if (result && result.status !== WORD_STATUS.CORRECT) {
        span.classList.add('w', `is-${result.status}`);
        span.title = noteFor(result);
      }
      span.textContent = entry.word;
      seg.appendChild(span);

      if (entry.lastWord) {
        const marker = document.createElement('span');
        marker.className = 'aya-marker';
        marker.textContent = toArabicDigits(entry.verse.aya);
        marker.setAttribute('aria-label', `Aya ${entry.verse.aya}`);
        seg.appendChild(document.createTextNode(' '));
        seg.appendChild(marker);
        // The last line of a surah is not stretched, as in the printed mus'haf.
        if (n === entries.length - 1 && entry.verse.aya === Math.max(1, ayaCount(entry.verse.surah))) {
          inner.classList.add('is-end');
        }
      }
    });

    row.appendChild(inner);
    text.appendChild(row);
  };

  let at = 0;
  for (const len of lens) {
    const slice = flat.slice(at, at + len);
    at += len;

    // A surah that begins inside this printed line: the words before it stay on
    // this line, then its banner (and basmala) comes, then the rest.
    let buffer = [];
    for (const entry of slice) {
      if (entry.first && entry.verse.aya === 1) {
        if (buffer.length) {
          emitRow(buffer);
          buffer = [];
        }
        surahBanner(entry.verse);
        if (entry.verse.surah !== 1 && entry.verse.surah !== 9) basmalaRow(entry.verse);
      }
      buffer.push(entry);
    }
    if (buffer.length) emitRow(buffer);
  }
  return true;
}


/** The size of the safha: one full page, or the app's bars back around it. */
function toggleMushafFull(page) {
  state.mushafFull = state.mushafFull === false;
  document.body.classList.toggle('is-mushaf-full', state.mushafFull && state.mode === 'page');
  paintMushafBar(page ? page.querySelector('.mpage-bar') : null);
  // The frame changes size the moment the class is toggled; fitting inside a
  // single animation frame measured the old height and left the page with an
  // oversized font that got clipped (paper with no ayaat). Fit again after the
  // layout has really settled.
  if (page) refitMushafSoon();
  return state.mushafFull;
}

/**
 * Fit one page of the mus'haf into the frame, like a printed page.
 * A binary search over the font size instead of a 0.5px walk: the old loop could
 * touch the layout ninety times per page, which is what made the mushaf stutter
 * on a slow phone.
 */
function fitMushafPage(page) {
  try {
    fitMushafPageInner(page);
  } catch (error) {
    // A measurement must never leave the page blank: show it readable instead.
    const text = page && page.querySelector('.page-text');
    if (text) {
      text.classList.remove('is-measuring');
      text.style.fontSize = '18px';
    }
  }
}

function fitMushafPageInner(page) {
  const text = page.querySelector('.page-text');
  if (!text) return;
  if (text.classList.contains('is-lines')) {
    fitMadaniLines(text);
    return;
  }
  text.style.fontSize = '';

  const room = text.clientHeight;
  if (!room || room < 120) return;

  const fits = (size) => {
    text.style.fontSize = `${size}px`;
    return text.scrollHeight <= room;
  };

  const base = parseFloat(window.getComputedStyle(text).fontSize) || 26;

  // A short page (Fatihah, a page of few ayas) grows a little so the frame is
  // not half empty, but never so much that pages look different from each other.
  if (fits(base)) {
    const cap = Math.min(52, Math.round(base * 1.4));
    let size = base;
    while (size + 2 <= cap && fits(size + 2)) size += 2;
    text.style.fontSize = `${size}px`;
    markTall(page, text, false);
    return;
  }

  let low = 12;
  let high = base;
  while (high - low > 0.5) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid;
    else high = mid;
  }
  const finalSize = Math.max(12, Math.floor(low * 10) / 10);
  // Last check at the size that actually stays on screen: on a very short screen
  // even 12px may not fit, and the page is allowed to scroll — a clipped aya is
  // worse than a page that moves.
  const tall = !fits(finalSize);
  text.style.fontSize = `${finalSize}px`;
  markTall(page, text, tall);
}

/** Never hide a word: a page taller than the screen scrolls instead of clipping. */
function markTall(page, text, tall) {
  text.classList.toggle('is-tall', tall);
  if (page) page.classList.toggle('is-tall', tall);
}

/**
 * Size the printed lines so the widest one just fills the page width and no
 * line wraps; every line is then stretched to the same width (justify), like
 * the printed mus'haf. Width and height are measured, never guessed.
 */
function fitMadaniLines(text) {
  const width = text.clientWidth;
  let room = text.clientHeight;
  // A frame that has not been measured yet (still hidden, or a very short
  // screen) must not leave the page unsized: use the window as a stand-in.
  if (!room) room = Math.max(200, Math.round(window.innerHeight * 0.5));
  if (!width) return;
  const lines = Array.from(text.querySelectorAll('.mline-in'));
  if (!lines.length) return;

  // The same page keeps the same size after a check: colouring a word must not
  // re-flow the page and move the ayaat around. Only a new page or a new width
  // (rotation, keyboard) measures again.
  const remembered = state.mushafFit;
  const full = document.body.classList.contains('is-mushaf-full');
  if (
    remembered &&
    remembered.page === state.page &&
    remembered.mushaf === state.mushaf &&
    remembered.width === width &&
    remembered.full === full &&
    remembered.size
  ) {
    text.style.fontSize = `${remembered.size}px`;
    spreadMushafLines(text);
    markTall(text.closest('.mushaf-page'), text, text.scrollHeight > text.clientHeight + 1);
    return;
  }

  // Measure with the lines laid out left-aligned (justify would stretch them).
  // Everything here is guarded: iOS sometimes reports a zero width while the
  // page is still settling, and a thrown Range must never leave a blank page.
  text.classList.add('is-measuring');
  let size = 18;
  try {
    const range = document.createRange();
    const widest = () => {
      let max = 0;
      for (const line of lines) {
        range.selectNodeContents(line);
        max = Math.max(max, range.getBoundingClientRect().width);
      }
      return max;
    };

    // Two measurements instead of up to nine: the width of a line is linear in
    // the font size, so one scale gets very close and one more corrects it.
    text.style.fontSize = '40px';
    let natural = widest();
    if (natural > 0) {
      // A few pixels inside the frame: a line and the aya circle after it must
      // never touch the frame's edge (a word hidden by the edge is worse than a
      // letter a fraction smaller).
      size = (40 * (width - 8)) / natural;
      text.style.fontSize = `${Math.floor(size * 10) / 10}px`;
      if (widest() > width - 7) {
        natural = widest();
        if (natural > 0) {
          size *= (width - 8) / natural;
          text.style.fontSize = `${Math.floor(size * 10) / 10}px`;
        }
      }
    }
  } catch (error) {
    size = 18;
  } finally {
    text.classList.remove('is-measuring');
  }

  if (!Number.isFinite(size) || size <= 0) size = 18;
  let finalSize = Math.floor(Math.max(12, Math.min(size, 64)) * 10) / 10;
  text.style.fontSize = `${finalSize}px`;

  // Inside the reader (not the full-screen page) the frame is much shorter. The
  // page is then shrunk until those fifteen lines fit, so no word is pushed out
  // of the frame and no line is cut off at the bottom.
  if (!document.body.classList.contains('is-mushaf-full')) {
    let guard = 0;
    // The reader's frame is much shorter than the full page: shrink until the
    // fifteen lines fit inside it. More steps than before, so a full-size page
    // that is opened small really ends up fitting instead of being cut off.
    while (text.scrollHeight > room + 1 && finalSize > 12 && guard < 24) {
      finalSize = Math.max(12, Math.floor(finalSize * 0.92 * 10) / 10);
      text.style.fontSize = `${finalSize}px`;
      guard += 1;
    }
  }

  text.classList.remove('is-measuring');
  spreadMushafLines(text);
  // 15 printed lines can still be taller than the frame on a short screen: let the
  // page scroll rather than cut the last line off.
  markTall(text.closest('.mushaf-page'), text, text.scrollHeight > room + 1);
  state.mushafFit = { page: state.page, mushaf: state.mushaf, width, full, lines: state.mushafLines, size: finalSize };
}

/**
 * Fill every printed line edge to edge by widening only the spaces between
 * words (word-spacing). The browser's own `justify` can stretch the gaps
 * between the letters of a word on some phones, which breaks the joining
 * (ال ك تاب); this never touches a letter.
 */
function spreadMushafLines(text) {
  const lines = Array.from(text.querySelectorAll('.mline-in'));
  if (!lines.length) return;
  try {
    const range = document.createRange();

    // Read every line first, then write every gap: measuring after each write
    // forced a fresh layout fifteen times per fit, which is what made the page
    // feel slow to open and to swipe.
    const plans = [];
    for (const line of lines) {
      line.style.wordSpacing = '0px';
      if (line.classList.contains('is-end')) continue;
      const gaps = (line.textContent.match(/ /g) || []).length;
      if (!gaps) continue;
      range.selectNodeContents(line);
      const natural = range.getBoundingClientRect().width;
      const extra = (line.clientWidth - natural - 4) / gaps;
      // A sane range only: a wrong measurement (iOS before layout settles) must
      // not pull the words into each other or throw them off the page.
      plans.push([line, Number.isFinite(extra) ? Math.max(0, Math.min(extra, 48)) : 0]);
    }
    for (const [line, extra] of plans) {
      // Only the spaces between words are widened, and the line is `nowrap`, so no
      // word is ever pushed onto another line and no gap is left at the edge.
      if (extra > 0) line.style.wordSpacing = `${extra.toFixed(2)}px`;
    }
  } catch (error) {
    /* leave the lines as they are: readable without the stretch */
  }
}

/** Fit the page again once the reader is really on screen (it was hidden before). */
function refitMushafSoon() {
  // Two passes: one now, one after the view transition has settled. Each pass
  // measures 15 lines, so a third only cost time without changing anything.
  for (const wait of [0, 200]) {
    window.setTimeout(() => {
      if (currentView !== 'reader') return;
      const page = els.ayaList.querySelector('.mushaf-page');
      if (page) fitMushafPage(page);
    }, wait);
  }
}

/** Swipe left/right on the mushaf page to move to the next/previous page. */
function attachPageSwipe(page) {
  let x0 = 0;
  let y0 = 0;
  let started = 0;

  page.addEventListener(
    'touchstart',
    (event) => {
      const touch = event.changedTouches[0];
      x0 = touch.clientX;
      y0 = touch.clientY;
      started = Date.now();
    },
    { passive: true }
  );

  page.addEventListener(
    'touchend',
    (event) => {
      const touch = event.changedTouches[0];
      const dx = touch.clientX - x0;
      const dy = touch.clientY - y0;
      if (Date.now() - started > 900) return;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      // RTL mus'haf: the next page lies to the LEFT, so the finger moves
      // left-to-right to turn forward (like a printed Arabic book and the
      // mus'haf apps); right-to-left turns back.
      goPage(dx > 0 ? 1 : -1);
    },
    { passive: true }
  );
}

function goPage(delta) {
  const next = clamp(state.page + delta, 1, pageMax());
  if (next === state.page) return;
  state.turn = delta > 0 ? 'fwd' : 'back';
  state.page = next;
  els.pageNumber.value = String(next);
  showList();
}

/** The little 🔊 button — listen to this aya's qari before or after recording. */
function hearButton(key) {
  const [surah, aya] = String(key || '')
    .split(':')
    .map(Number);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'icon-btn small aya-hear';
  btn.title = t('qari.listen');
  btn.textContent = '🔊';
  if (!surah || !aya) return btn;

  btn.addEventListener('click', () => {
    qariQueue = null;
    paintQariAll();
    toggleQari(surah, aya, {
      onStop: () => setHearLabel(btn, false),
      onEnd: () => setHearLabel(btn, false),
      onError: () => {
        setHearLabel(btn, false);
        toast(t('qari.failed'));
      },
    });
    setHearLabel(btn, isQariPlaying(surah, aya));
  });
  return btn;
}

function setHearLabel(btn, on) {
  btn.textContent = on ? '⏹' : '🔊';
  btn.classList.toggle('is-on', on);
}

/** Play back the person's own recording of this aya — the proof of what they said. */
let myAudio = null;

function stopMyAudio() {
  if (myAudio) {
    try {
      myAudio.pause();
    } catch (error) {
      /* already gone */
    }
    myAudio = null;
  }
  document.querySelectorAll('.aya-mine.is-on').forEach((btn) => {
    btn.classList.remove('is-on');
    btn.textContent = '🎧';
  });
}

function playMyAudio(key, btn) {
  const url = state.recordings.get(key);
  if (!url) return;

  if (btn.classList.contains('is-on')) {
    stopMyAudio();
    return;
  }
  stopAyaAudio();
  stopMyAudio();

  myAudio = new Audio(url);
  btn.classList.add('is-on');
  btn.textContent = '⏸';
  myAudio.addEventListener('ended', stopMyAudio);
  const started = myAudio.play();
  if (started && typeof started.catch === 'function') {
    started.catch(() => {
      stopMyAudio();
      toast(t('mine.failed'));
    });
  }
}

function myAudioButton(key) {
  if (!state.recordings.has(key)) return null;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'icon-btn small aya-mine';
  btn.title = t('mine.listen');
  btn.textContent = '🎧';
  btn.addEventListener('click', () => playMyAudio(key, btn));
  return btn;
}

function setQariLabel(btn, on) {
  btn.textContent = on ? t('qari.stop') : t('qari.listen');
  btn.classList.toggle('is-on', on);
}

/** "Suno" button: the qari's recitation of this aya, right next to the mistakes. */
function qariRow(key) {
  const [surah, aya] = String(key || '')
    .split(':')
    .map(Number);
  const row = document.createElement('div');
  row.className = 'qari-row';
  if (!surah || !aya) return row;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn ghost small qari-btn';
  btn.textContent = t('qari.listen');
  btn.addEventListener('click', () => {
    toggleQari(surah, aya, {
      onStop: () => setQariLabel(btn, false),
      onEnd: () => setQariLabel(btn, false),
      onError: () => {
        setQariLabel(btn, false);
        toast(t('qari.failed'));
      },
    });
    setQariLabel(btn, isQariPlaying(surah, aya));
  });
  row.appendChild(btn);
  return row;
}

/** The plain-language "what went wrong" line under the word list. */
function explainLine(problems) {
  const p = document.createElement('p');
  p.className = 'mistake-explain';

  const bits = problems.slice(0, 3).map((r) => {
    const heard = r.heard || t('note.unread');
    if (r.status === WORD_STATUS.MISSING) return t('explain.missing', { expected: r.expected });
    if (r.status === WORD_STATUS.CLOSE) return t('explain.close', { expected: r.expected, heard });
    return t('explain.wrong', { expected: r.expected, heard });
  });
  if (problems.length > 3) bits.push(t('explain.more', { n: problems.length - 3 }));

  p.textContent = bits.join(' ');
  return p;
}

function mistakeBlock(key, problems) {
  const [surah, aya] = String(key || '')
    .split(':')
    .map(Number);
  const block = document.createElement('div');
  block.className = 'page-mistake';
  const label = document.createElement('span');
  label.className = 'page-mistake-key';
  label.textContent = key;
  block.appendChild(label);

  const list = document.createElement('ul');
  list.className = 'mistake-list';
  for (const r of problems) {
    const li = document.createElement('li');
    li.className = `mistake is-${r.status}`;

    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = r.hamza
      ? t('count.hamza')
      : r.vowel
        ? t('count.vowel')
        : r.status === WORD_STATUS.CLOSE
          ? t('count.close')
          : r.status === WORD_STATUS.UNSURE
            ? t('count.unsure')
            : r.status === WORD_STATUS.MISSING
              ? t('note.missing')
              : t('count.wrong');

    const expected = document.createElement('span');
    expected.className = 'aya-word';
    expected.textContent = r.expected;
    // The correct word is shown exactly as the mushaf has it — with harakat — so
    // the person can compare by eye what the model cannot judge.
    expected.title = t('note.correctForm');
    expected.lang = 'ar';
    expected.dir = 'rtl';

    const arrow = document.createElement('span');
    arrow.className = 'arrow';
    arrow.textContent = '→';

    const heard = document.createElement('span');
    heard.className = r.heard ? 'spoken-word' : 'spoken-word muted';
    heard.textContent = r.heard || t('note.unread');

    li.append(tag, expected, arrow, heard);

    if (surah && aya && Number.isInteger(r.index)) {
      const wordHear = document.createElement('button');
      wordHear.type = 'button';
      wordHear.className = 'icon-btn small word-hear';
      wordHear.textContent = '🔊';
      wordHear.title = t('qari.word');
      wordHear.addEventListener('click', async () => {
        const ok = await playWord(surah, aya, r.index);
        if (!ok) toast(t('qari.wordNo'));
      });
      li.appendChild(wordHear);
    }

    list.appendChild(li);
  }
  block.appendChild(list);
  block.appendChild(explainLine(problems));
  // Hamza and madd are judged (see align.js) when the recogniser wrote them, so
  // this line says what the two symbols above mean.
  if (problems.some((r) => r.hamza)) {
    const hamzaHint = document.createElement('p');
    hamzaHint.className = 'hint';
    hamzaHint.textContent = t('mistake.hamzaHint');
    block.appendChild(hamzaHint);
  }
  // Harakat are not judged (the model returns bare letters); the correct word is
  // printed with them above, so this says what to do instead of guessing.
  if (problems.some((r) => r.status !== WORD_STATUS.CORRECT)) {
    const hint = document.createElement('p');
    hint.className = 'hint';
    hint.textContent = t('mistake.harakatHint');
    block.appendChild(hint);
  }
  if (key && String(key).includes(':')) block.appendChild(qariRow(key));
  return block;
}

// ---------------------------------------------------------------- rendering

function renderAyaText(target, verse, alignment) {
  target.textContent = '';
  const source = verse.ayaText || verse.text;
  if (!alignment) {
    target.textContent = source;
    return;
  }

  // The aya is never moved, shortened or rewritten: the words stay exactly as
  // they are in the mushaf and only the ones that need attention are coloured
  // and underlined. Everything else (heard word, extras) is in the box below.
  const tokens = source.split(/(\s+)/);
  let wordIndex = -1;

  for (const token of tokens) {
    if (!token) continue;
    if (/^\s+$/.test(token)) {
      target.appendChild(document.createTextNode(token));
      continue;
    }
    wordIndex += 1;
    const result = alignment.results[wordIndex];

    if (!result || result.status === WORD_STATUS.CORRECT) {
      target.appendChild(document.createTextNode(token));
      continue;
    }

    const span = document.createElement('span');
    span.className = `w is-${result.status}`;
    span.textContent = token;
    span.title = noteFor(result);
    target.appendChild(span);
  }
}

function noteFor(result) {
  if (result.status === WORD_STATUS.MISSING || !result.heard) return t('note.missing');
  if (result.status === WORD_STATUS.UNSURE) return t('note.unsure');
  if (result.vowel) return t('note.vowel', { word: result.heard });
  if (result.status === WORD_STATUS.CLOSE) return t('note.closeHeard', { word: result.heard });
  return t('note.readHeard', { word: result.heard });
}

function countsLine(c) {
  return [
    `${c.correct} ${t('count.correct')}`,
    c.close ? `${c.close} ${t('count.close')}` : '',
    c.unsure ? `${c.unsure} ${t('count.unsure')}` : '',
    c.wrong ? `${c.wrong} ${t('count.wrong')}` : '',
    c.missing ? `${c.missing} ${t('count.missing')}` : '',
    c.extra ? `${c.extra} ${t('count.extra')}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function renderAyaResult(target, alignment, key) {
  const strip = document.createElement('div');
  strip.className = `aya-score ${scoreClass(alignment.score)}`;

  const score = document.createElement('span');
  score.className = 'score-value';
  score.textContent = `${alignment.score}%`;

  const verdict = document.createElement('span');
  verdict.className = 'score-verdict';
  verdict.textContent = alignment.verdict;

  const counts = document.createElement('span');
  counts.className = 'score-counts';
  counts.textContent = countsLine(alignment.counts);

  strip.append(score, verdict, counts);
  target.appendChild(strip);

  // The engine hears words, not tajweed: say so where the result is read, so
  // nobody expects a madd or ghunnah to be judged here.
  const scope = document.createElement('p');
  scope.className = 'hint result-scope';
  scope.textContent = t('result.tajweedNote');
  target.appendChild(scope);

  const problems = alignment.results.filter((r) => r.status !== WORD_STATUS.CORRECT);
  if (!problems.length) {
    const ok = document.createElement('p');
    ok.className = 'hint';
    ok.textContent =
      alignment.score === 100 ? t('hint.allWords') : t('hint.noWordErrors');
    target.appendChild(ok);
    return;
  }
  target.appendChild(mistakeBlock(key, problems));
  target.appendChild(accuracyButtons());
}

/**
 * "Sahi tha / Galat tha": the person's own verdict on what the app said. It is
 * what turns "the checker feels right" into a counted accuracy in Settings.
 */
function accuracyButtons() {
  const row = document.createElement('div');
  row.className = 'verdict-ask';

  const ask = document.createElement('span');
  ask.className = 'hint accuracy-ask';
  ask.textContent = t('accuracy.ask');
  row.appendChild(ask);

  const yes = document.createElement('button');
  yes.type = 'button';
  yes.className = 'btn small';
  yes.textContent = t('accuracy.yes');

  const no = document.createElement('button');
  no.type = 'button';
  no.className = 'btn ghost small';
  no.textContent = t('accuracy.no');

  const finish = (right) => {
    recordAccuracy(right);
    row.textContent = '';
    const done = document.createElement('span');
    done.className = 'hint';
    done.textContent = t('accuracy.thanks');
    row.appendChild(done);
  };

  yes.addEventListener('click', () => finish(true));
  no.addEventListener('click', () => finish(false));

  row.append(yes, no);
  return row;
}

function scoreClass(score) {
  if (score >= 85) return 'good';
  if (score >= 60) return 'mid';
  return 'bad';
}

function toArabicDigits(value) {
  return String(value).replace(/\d/g, (digit) => ARABIC_DIGITS[Number(digit)]);
}

// ---------------------------------------------------------------- recording

function statusElementFor(id) {
  if (id.startsWith('sel-')) {
    return document.querySelector('#mushaf-page .mpage-panel [data-role="status"]');
  }
  if (id === 'page') {
    return document.querySelector('#mushaf-page .page-actions [data-role="status"]');
  }
  const card = document.getElementById(`card-${idOf(id)}`);
  return card ? card.querySelector('[data-role="status"]') : null;
}

function setStatus(id, message, kind = 'info') {
  const element = statusElementFor(id);
  if (!element) return;
  element.textContent = message;
  element.className = kind === 'info' ? 'aya-status' : `aya-status is-${kind}`;
}

function updateRecordButtons() {
  const buttons = document.querySelectorAll('[data-rec-id]');
  buttons.forEach((button) => {
    const id = button.dataset.recId;
    const isActive = state.recording && state.recording.id === id;
    const locked = Boolean(state.busyId) || state.modelLoading || state.micChecking;
    button.disabled = locked || (state.recording !== null && !isActive);
    if (isActive) {
      button.classList.add('recording');
      if (button.dataset.active !== '1') {
        button.dataset.active = '1';
        button.textContent = `${t('stop')} · 0:00`;
      }
    } else {
      button.classList.remove('recording');
      delete button.dataset.active;
      button.textContent = button.dataset.label || t('record');
    }
  });

  // A page reload for a new service worker must wait until nothing is running.
  const busy = Boolean(state.recording || state.busyId || state.modelLoading || state.micChecking);
  document.body.dataset.busy = busy ? '1' : '0';
  if (!busy && typeof window.bayyinReloadPending === 'function') {
    const reload = window.bayyinReloadPending;
    window.bayyinReloadPending = null;
    reload();
  }
}

async function toggleRecording(id, keys) {
  stopQari();
  if (state.recording && state.recording.id === id) {
    await finishRecording(false);
    return;
  }
  if (state.recording || state.busyId || state.modelLoading || state.micChecking) return;
  if (!canCheck()) {
    toast(t('premium.limit'));
    setView('premium');
    return;
  }

  state.recording = { id, keys };
  state.levelState = '';
  setStatus(id, t('status.mic'));
  updateRecordButtons();

  try {
    // A whole surah is much longer than one aya: the time the recording may run
    // follows how many ayaat are being recited, so a long passage is not cut off
    // after three minutes in the middle of a surah.
    const seconds = Math.min(600, Math.max(180, 90 + keys.length * 15));
    state.recorder = await startRecording({ maxSeconds: seconds });
    state.recordingStarted = Date.now();
    setStatus(id, t('status.recording'));
    startTimer(id);
  } catch (error) {
    state.recording = null;
    state.recorder = null;
    setStatus(id, error.message, 'error');
    updateRecordButtons();
  }
}

async function finishRecording(byItself) {
  const current = state.recording;
  const recorder = state.recorder;
  if (!current || !recorder) return;

  state.recorder = null;
  state.recording = null;
  stopTimer();
  updateRecordButtons();
  setStatus(current.id, t(byItself ? 'status.byItself' : 'status.preparing'));

  let blob = null;
  try {
    blob = await recorder.stop();
  } catch (error) {
    setStatus(current.id, t('status.recordError', { message: error.message }), 'error');
    return;
  }
  if (!blob || !blob.size) {
    setStatus(current.id, t('status.empty'), 'error');
    return;
  }

  // Keep this recording so the person can hear exactly what the app heard.
  const url = URL.createObjectURL(blob);
  for (const key of current.keys) {
    const old = state.recordings.get(key);
    if (old && old !== url) URL.revokeObjectURL(old);
    state.recordings.set(key, url);
  }

  await checkTarget(current.id, current.keys, blob);
}

function startTimer(id) {
  stopTimer();
  state.timer = window.setInterval(() => {
    if (!state.recording) return;
    const seconds = Math.floor((Date.now() - state.recordingStarted) / 1000);
    const button = document.querySelector(`[data-rec-id="${id}"]`);
    if (button) button.textContent = `${t('stop')} · ${formatClock(seconds)}`;
    const recorder = state.recorder;
    if (recorder && typeof recorder.getState === 'function' && recorder.getState() === 'inactive') {
      finishRecording(true);
      return;
    }
    const peak = recorder && typeof recorder.getPeak === 'function' ? recorder.getPeak() : -1;
    if (peak >= 0) {
      if (peak >= 0.01 && state.levelState !== 'ok') {
        state.levelState = 'ok';
        setStatus(id, t('status.hearing'));
      } else if (peak < 0.002 && seconds >= 3 && state.levelState !== 'silent') {
        state.levelState = 'silent';
        setStatus(id, t('status.silentAlert'), 'error');
      }
    }
  }, 300);
}

function stopTimer() {
  if (state.timer) {
    window.clearInterval(state.timer);
    state.timer = null;
  }
}

function formatClock(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

// ----------------------------------------------------------------- checking

async function checkTarget(id, keys, blob) {
  const verses = keys.map(verseOf).filter(Boolean);
  if (!verses.length) return;

  state.busyId = id;
  updateRecordButtons();

  try {
    setStatus(id, t('status.preparing'));
    const timing = { decode: 0, load: 0, asr: 0 };
    let mark = Date.now();
    const audio = await decodeToMono16k(blob);
    timing.decode = Date.now() - mark;
    if (audio.length < 6400) throw new Error(t('status.short'));
    if (peakOf(audio) < 0.003) throw new Error(t('status.silent'));

    if (!state.model) {
      // The first download is big: on mobile data, ask before it starts. Wi-Fi never asks.
      if (!modelIsCached() && !canDownloadModel() && navigator.onLine !== false) {
        if (!window.confirm(t('model.askMobile'))) throw new Error(t('model.askMobileNo'));
      }
      setGlobalStatus(t('status.modelDownload'));
      mark = Date.now();
      const loaded = await handleLoadModel();
      timing.load = Date.now() - mark;
      if (!loaded) throw new Error(t('status.modelFailed'));
      setGlobalStatus('');
    }

    setStatus(id, t('status.transcribing'));
    const accurate = Boolean(els.accurateMode && els.accurateMode.checked);
    const seconds = Math.max(1, Math.round(audio.length / 16000));
    const startedAt = Date.now();
    const ticker = window.setInterval(() => {
      const s = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      setGlobalStatus(t('status.thinking', { s, audio: seconds }));
    }, 1000);
    setGlobalStatus(t('status.thinking', { s: 0, audio: seconds }));

    let text;
    mark = Date.now();
    try {
      text = await transcribe(state.model, audio, {
        fast: !accurate,
        prompt: verses.map((verse) => verse.ayaText || verse.text).join(' '),
        // A whole surah is many chunks; a slow phone needs more than a fixed
        // three minutes to decode it, and the check must not give up on it.
        timeoutMs: Math.max(180000, seconds * 5000),
      });
    } catch (error) {
      // A model whose worker died must be loaded again, not reused.
      if (state.model && state.model.worker) state.model = null;
      throw error;
    } finally {
      timing.asr = Date.now() - mark;
      window.clearInterval(ticker);
      setGlobalStatus('');
    }
    if (!text) throw new Error(t('status.nothing'));
    logTiming(timing, seconds, accurate);

    const expected = [];
    const wordVerse = [];
    verses.forEach((verse, vi) => {
      // A surah's basmala may be recited or skipped without it being an error.
      (verse.prefixWords || []).forEach((word) => {
        expected.push({ word, optional: true });
        wordVerse.push(vi);
      });
      verse.words.forEach((word, wi) => {
        expected.push({ word, optional: Boolean(verse.optional[wi]) });
        wordVerse.push(vi);
      });
    });

    const heard = text
      .split(/\s+/)
      .map((word) => word.trim())
      .filter((word) => normalizeArabic(word).length > 0);

    const alignment = alignWords(expected, heard);

    // Store a per-aya slice so each aya shows its own mistakes.
    const slices = verses.map(() => []);
    const report = [];
    alignment.results.forEach((result, index) => {
      const vi = wordVerse[index];
      slices[vi].push({ ...result, index: slices[vi].length });
    });
    verses.forEach((verse, vi) => {
      const prefix = (verse.prefixWords || []).length;
      const key = keyOf(verse.surah, verse.aya);
      const summary = summarise(slices[vi].slice(prefix), []);
      state.results.set(key, summary);
      setScore(key, summary.score);
      report.push({
        key,
        score: summary.score,
        problems: slices[vi].slice(prefix).filter((result) => result.status !== WORD_STATUS.CORRECT),
      });
    });
    recordReport(report);
    updateFromCheck(report);
    paintMurajaaCount();
    if (verses.length) setResume(keyOf(verses[0].surah, verses[0].aya));
    recordCheck();
    announceBadges();
    renderPremiumCard();

    state.pageAlignment =
      verses.length > 1 ? summarise(alignment.results, alignment.extras) : null;

    setStatus(id, '');
    renderList();
  } catch (error) {
    setStatus(id, error.message, 'error');
  } finally {
    state.busyId = null;
    setGlobalStatus('');
    updateRecordButtons();
  }
}

/** counts + score + verdict for a set of word results. */
function summarise(results, extras) {
  const counts = { correct: 0, close: 0, unsure: 0, wrong: 0, missing: 0, extra: extras.length };
  let gained = 0;
  let counted = 0;
  for (const result of results) {
    if (result.optional && !result.heard) continue;
    counted += 1;
    counts[result.status] += 1;
    if (result.status === WORD_STATUS.CORRECT) gained += 1;
    else if (result.status === WORD_STATUS.CLOSE) gained += 0.6;
    else if (result.status === WORD_STATUS.WRONG) gained += 0.15;
  }
  let score = counted ? (gained / counted) * 100 : 0;
  score -= Math.min(15, extras.length * 2);
  score = Math.max(0, Math.min(100, Math.round(score)));

  let verdict = t('verdict.nothing');
  if (counted) {
    if (!counts.wrong && !counts.missing && !counts.extra) {
      verdict = score === 100 ? t('verdict.perfect') : t('verdict.near');
    } else if (score >= 85) verdict = t('verdict.good');
    else if (score >= 65) verdict = t('verdict.ok');
    else if (score >= 40) verdict = t('verdict.retry');
    else verdict = t('verdict.learn');
  }

  return { results, extras, counts, score, verdict };
}

// -------------------------------------------------------------------- model

/**
 * Load the speech model once and keep it for the whole session. Calls that
 * arrive while it is loading (Record pressed, Load pressed, auto-load at start)
 * wait for the SAME load instead of failing or starting a second one.
 */
function handleLoadModel() {
  const modelId = els.modelSelect.value;
  if (state.model && state.modelId === modelId) return Promise.resolve(true);
  if (state.modelPromise && state.modelPromiseId === modelId) return state.modelPromise;
  if (state.modelLoading) return state.modelPromise || Promise.resolve(false);
  state.modelPromiseId = modelId;
  state.modelPromise = doLoadModel(modelId).finally(() => {
    state.modelPromise = null;
    state.modelPromiseId = null;
  });
  return state.modelPromise;
}

async function doLoadModel(modelId) {
  state.modelLoading = true;
  els.loadModel.disabled = true;
  els.modelSelect.disabled = true;
  els.modelProgress.hidden = false;
  setProgress(0);
  els.modelStatus.textContent = t('model.downloading');
  updateRecordButtons();

  try {
    state.model = await loadModel(modelId, onModelProgress);
    state.modelId = modelId;
    // Our own name, never the library's: the engine is part of Bayyin.
    els.modelStatus.textContent = `${t('model.ready')} — Bayyin`;
    setProgress(100);
    try {
      localStorage.setItem(STORAGE.model, modelId);
      // Remember that this model is already on the device: next launch loads it
      // from the browser cache by itself, no tap and no download.
      localStorage.setItem(STORAGE.modelReady, modelId);
    } catch (error) {
      console.warn('model id persist failed', error);
    }
    keepStorage();
    setGlobalStatus('');
    return true;
  } catch (error) {
    state.model = null;
    state.modelId = null;
    els.modelStatus.textContent = t('model.loadFail', { message: error.message });
    els.modelProgress.hidden = true;
    setGlobalStatus(t('model.loadFail', { message: error.message }));
    return false;
  } finally {
    state.modelLoading = false;
    els.loadModel.disabled = false;
    els.modelSelect.disabled = false;
    updateRecordButtons();
  }
}

/** Ask the browser not to evict the cached model weights when space runs low. */
function keepStorage() {
  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch (error) {
    /* optional */
  }
}

/**
 * Bring the speech model in quietly, without waiting for a tap.
 *
 * The app itself stays light: the first screen downloads about 1.5 MB (code,
 * fonts, icons), the Quran text comes when the reader opens, and this 39 MB
 * model comes last, in the background, so nobody waits for it.
 *
 * - Already on this phone: it is loaded again soon (weights come from the
 *   browser cache), so Record answers at once.
 * - Not on the phone yet: it is downloaded later — never on save-data, never on
 *   2G/3G, and a first download on mobile data is asked about first; on Wi-Fi
 *   (or a good 4G/5G) it starts on its own, so the first Record is not the wait.
 */
function autoLoadModel() {
  let ready = '';
  try {
    ready = localStorage.getItem(STORAGE.modelReady) || '';
  } catch (error) {
    ready = '';
  }
  const known = MODELS.some((m) => m.id === ready);
  const wanted = els.modelSelect.value || '';
  // The choice the person made always wins. Before any choice, a phone with enough
  // cores and memory starts on the Base model — it is more accurate, and it loads
  // at launch anyway — while a small phone starts on the Tiny one, which answers
  // fast.
  const modelId = known
    ? ready
    : wanted && wanted !== MODELS[0].id
      ? wanted
      : strongPhone()
        ? 'bayyin-base'
        : MODELS[0].id;
  els.modelSelect.value = modelId;

  if (!known && !canDownloadModel()) return;

  const run = () => {
    if (document.visibilityState === 'hidden') return;
    if (state.model || state.modelLoading) return;
    handleLoadModel();
  };

  // Cached weights start soon; a first 39 MB download waits until the app has
  // been open a while (and the mind is on reading, not on waiting).
  const delay = known ? 2500 : 12000;
  if ('requestIdleCallback' in window) {
    window.setTimeout(() => window.requestIdleCallback(run, { timeout: 4000 }), delay);
  } else {
    window.setTimeout(run, delay);
  }
}

/** Is this phone strong enough for the big (Base) model to be worth it? */
function strongPhone() {
  try {
    const cores = Number(navigator.hardwareConcurrency) || 0;
    const memory = Number(navigator.deviceMemory) || 0;
    // An unknown value is treated as weak: the small model is always safe.
    return cores >= 6 && memory >= 4;
  } catch (error) {
    return false;
  }
}

/** Is this network fit for a ~39 MB download nobody asked for? */
function canDownloadModel() {
  try {
    if (navigator.onLine === false) return false;
    const connection =
      navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (connection) {
      if (connection.saveData) return false;
      const type = String(connection.effectiveType || '');
      if (['slow-2g', '2g', '3g'].includes(type)) return false;
      // A 4G/5G phone may fetch the model at launch too: otherwise the first
      // Record waits for that same download, and on a slow phone every aya then
      // feels like a minute while it finishes. Save-data and 3G still wait for
      // Wi-Fi, and the person is asked before a first download on mobile data.
    }
  } catch (error) {
    return false;
  }
  return true;
}

function onModelProgress(progress) {
  if (progress.status === 'progress' && typeof progress.progress === 'number') {
    setProgress(progress.progress);
    const pct = Math.round(progress.progress);
    if (progress.file) els.modelStatus.textContent = `${progress.file} — ${pct}%`;
    if (progress.file) setGlobalStatus(t('model.downloadingPct', { pct }));
  } else if (progress.status === 'initiate' && progress.file) {
    els.modelStatus.textContent = t('model.start', { file: progress.file });
  } else if (progress.status === 'done' && progress.file) {
    els.modelStatus.textContent = t('model.done', { file: progress.file });
  } else if (progress.status === 'ready') {
    els.modelStatus.textContent = t('model.readying');
  }
}

function setProgress(percent) {
  els.modelProgressBar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
}

// ----------------------------------------------------------------- search

async function runSearch() {
  const raw = els.searchInput.value.trim();
  if (!raw) {
    els.searchResults.innerHTML = '';
    return;
  }

  const ref = raw.match(/^(\d{1,3})\s*[:.]\s*(\d{1,3})$/);
  if (ref) {
    const surah = Number(ref[1]);
    const aya = Number(ref[2]);
    if (surah >= 1 && surah <= 114 && aya >= 1) await jumpToAya(surah, aya);
    return;
  }

  const juzMatch = raw.match(/^(?:juz\s*)?(\d{1,2})$/i);
  if (juzMatch) {
    const juz = Number(juzMatch[1]);
    if (juz >= 1 && juz <= 30) {
      const list = juzAyahs(juz);
      renderSearchResults(list, t('list.juz', { juz, total: list.length }));
      return;
    }
  }

  const needle = normalizeArabic(raw);
  if (needle.length < 2) {
    els.searchResults.innerHTML = '';
    const hint = document.createElement('p');
    hint.className = 'hint';
    hint.textContent = t('list.minChars');
    els.searchResults.appendChild(hint);
    return;
  }

  const found = [];
  for (let surah = 1; surah <= 114 && found.length < 100; surah += 1) {
    const total = ayaCount(surah);
    for (let aya = 1; aya <= total && found.length < 100; aya += 1) {
      const text = getVerses(surah, aya, aya)[0];
      if (!text) continue;
      if (normalizeArabic(text.ayaText || text.text).includes(needle)) found.push({ surah, aya });
    }
  }
  renderSearchResults(found, t('list.results', { query: raw, total: found.length }));
}

function renderSearchResults(list, heading) {
  els.ayaList.hidden = true;
  els.searchResults.hidden = false;
  els.searchResults.innerHTML = '';

  const title = document.createElement('p');
  title.className = 'list-title';
  title.textContent = heading;
  els.searchResults.appendChild(title);

  if (!list.length) {
    const empty = document.createElement('p');
    empty.className = 'hint';
    empty.textContent = t('list.noResults');
    els.searchResults.appendChild(empty);
    return;
  }

  for (const item of list) {
    const verse = getVerses(item.surah, item.aya, item.aya)[0];
    if (!verse) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'search-hit';
    const ref = document.createElement('span');
    ref.className = 'search-hit-ref';
    ref.textContent = `${item.surah}:${item.aya}`;
    const text = document.createElement('span');
    text.className = 'search-hit-text';
    text.lang = 'ar';
    text.dir = 'rtl';
    text.textContent = verse.ayaText || verse.text;
    button.append(ref, text);
    button.addEventListener('click', () => jumpToAya(item.surah, item.aya));
    els.searchResults.appendChild(button);
  }
}

async function jumpToAya(surah, aya) {
  state.mode = 'surah';
  state.surah = clamp(surah, 1, 114);
  els.surahSelect.value = String(state.surah);
  applyMode();
  await showList();

  setResume(keyOf(state.surah, aya));

  const index = state.verses.findIndex((verse) => verse.aya === aya);
  if (index < 0) return;
  state.visible = Math.max(CHUNK, index + 1);
  renderList();

  const card = document.getElementById(`card-${idOf(keyOf(state.surah, aya))}`);
  if (card) {
    card.classList.add('is-flash');
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => card.classList.remove('is-flash'), 1600);
  }
}

// ------------------------------------------------------------------ views

/** Mount a section the first time it is needed (keeps the first screen light). */
function ensureMounted(name) {
  if (moreViews[name]) return;
  if (name === 'daily') moreViews.daily = mountDaily(els.dailyRoot);
  else if (name === 'homeNoor') moreViews.homeNoor = mountDaily(els.homeNoor, { compact: true });
  else if (name === 'tasbeeh') moreViews.tasbeeh = mountTasbeeh(els.tasbeehRoot);
  else if (name === 'qibla') moreViews.qibla = mountQibla(els.qiblaRoot);
  else if (name === 'calendar') moreViews.calendar = mountCalendar(els.calendarRoot);
  else if (name === 'duas') moreViews.duas = mountDuas(els.duaRoot);
  else if (name === 'khatam') moreViews.khatam = mountKhatam(els.khatamRoot);
  else if (name === 'hifz') moreViews.hifz = mountHifz(els.hifzRoot);
  else if (name === 'hztest') {
    moreViews.hztest = mountHifzTest(els.hztestRoot, {
      ensureQuran: () => loadQuranInBackground(),
      ensureModel: async () => {
        if (state.model) return state.model;
        const ok = await handleLoadModel();
        return ok ? state.model : null;
      },
    });
  } else if (name === 'report') {
    moreViews.report = mountReport(els.reportRoot, {
      openAya: async (surah, aya) => {
        setView('reader');
        await jumpToAya(surah, aya);
      },
    });
  } else if (name === 'prayer') {
    moreViews.prayer = mountPrayer(els.prayerRoot);
  } else if (name === 'badges') {
    moreViews.badges = mountBadges(els.badgesRoot);
  } else if (name === 'murajaa') {
    moreViews.murajaa = mountMurajaa(els.murajaaRoot, {
      openAya: async (surah, aya) => {
        setView('reader');
        await jumpToAya(surah, aya);
      },
      onDone: ({ due }) => {
        paintMurajaaCount();
        toast(t('murajaa.doneToast', { date: due }));
      },
    });
  }
}

/** The four Premium tabs: Hifz plan, Hifz Test, Murajaa and the report. */
const PREMIUM_TABS = { plan: 'hifz', test: 'hztest', murajaa: 'murajaa', report: 'report' };
let premiumTab = 'plan';
let namazTab = 'times';

/** Show one Premium tab; only Premium has them at all. */
function setPremiumTab(tab) {
  const key = PREMIUM_TABS[tab] ? tab : 'plan';
  if (premiumTab === 'test' && key !== 'test') moreViews.hztest?.stop?.();
  premiumTab = key;

  for (const button of document.querySelectorAll('[data-premium-tab]')) {
    button.classList.toggle('is-active', button.dataset.premiumTab === key);
  }
  const panels = {
    plan: els.premiumPlan,
    test: els.premiumTest,
    murajaa: els.premiumMurajaa,
    report: els.premiumReport,
  };
  for (const [id, panel] of Object.entries(panels)) {
    if (panel) panel.hidden = id !== key;
  }

  const mounted = PREMIUM_TABS[key];
  ensureMounted(mounted);
  if (typeof moreViews[mounted]?.refresh === 'function') moreViews[mounted].refresh();
}

/**
 * Premium in one screen: plans when free, the four tools once it is paid.
 * `tab` opens a named tool — when a card, a reminder or the home list asked for
 * "Murajaa", say — and without one the tab last used stays.
 */
function paintPremiumTabs(tab) {
  const on = isPremium();
  if (els.premiumTabs) els.premiumTabs.hidden = !on;
  if (els.premiumChart) els.premiumChart.hidden = on;
  if (tab && PREMIUM_TABS[tab]) premiumTab = tab;
  if (on) setPremiumTab(premiumTab);
}

/** Auqaat, Qibla and the Azaan card live on one screen, under three tabs. */
function setNamazTab(tab) {
  const key = ['times', 'qibla', 'adhan'].includes(tab) ? tab : 'times';
  namazTab = key;

  if (els.namazTabs) {
    for (const button of els.namazTabs.querySelectorAll('[data-namaz-tab]')) {
      button.classList.toggle('is-active', button.dataset.namazTab === key);
    }
  }
  if (els.namazTimes) els.namazTimes.hidden = key !== 'times';
  if (els.namazQibla) els.namazQibla.hidden = key !== 'qibla';
  if (els.namazAdhan) els.namazAdhan.hidden = key !== 'adhan';

  if (key === 'times') {
    ensureMounted('prayer');
    if (typeof moreViews.prayer?.refresh === 'function') moreViews.prayer.refresh();
  }
  if (key === 'qibla') ensureMounted('qibla');
  else moreViews.qibla?.stop?.();
}

// ------------------------------------------------------------- back button
// Every screen is a real history entry, and each entry carries the trail that
// led to it. So the phone's back button (and the left-edge swipe on a new
// iPhone) always goes exactly one screen back, and at the first page it leaves
// the app instead of silently doing nothing.
const navStack = [];
let navSkipPush = false;
let navBooted = false;
const VIEW_KEY = 'tc.view';

function navState(view) {
  return { bayyin: true, view, trail: navStack.slice() };
}

function pushHistory(view) {
  try {
    history.pushState(navState(view), '');
  } catch (error) {
    /* some in-app browsers refuse */
  }
}

function replaceHistory(view) {
  try {
    history.replaceState(navState(view), '');
  } catch (error) {
    /* some in-app browsers refuse */
  }
}

function rememberNav(name) {
  // The screen is kept, so a reload — a pull down, an update, a crash — comes
  // back to it instead of throwing the person to the first page. Roz ki Naiki
  // is a layer over the reader, so the reader is what gets kept.
  try {
    localStorage.setItem(VIEW_KEY, name === 'daily' ? 'reader' : name);
  } catch (error) {
    /* private mode */
  }

  if (navSkipPush) return;
  if (navStack[navStack.length - 1] === name) return;
  navStack.push(name);
  if (navStack.length > 30) navStack.shift();

  // The very first screen replaces the entry the page loaded with instead of
  // adding one, so the first back at the first page goes out of the app.
  if (!navBooted) {
    navBooted = true;
    replaceHistory(name);
    return;
  }
  pushHistory(name);
}

/** The screen a reload should come back to, when it is one we know. */
function storedView() {
  try {
    const saved = localStorage.getItem(VIEW_KEY) || '';
    const known = [
      'reader',
      'more',
      'dua',
      'tasbeeh',
      'namaz',
      'calendar',
      'khatam',
      'badges',
      'premium',
      'settings',
    ];
    return known.includes(saved) ? saved : '';
  } catch (error) {
    return '';
  }
}

/**
 * The browser has already moved: show the screen the entry it landed on names.
 * Nothing is pushed here, so the history and the screens cannot drift apart.
 */
function handleBack(event) {
  const data = event && event.state;
  if (!data || !data.bayyin || !data.view) return; // not ours: the app is leaving

  // The full-screen mushaf is a layer over the reader: back leaves it first.
  if (state.mushafFull && state.mode === 'page') {
    state.mushafFull = false;
    document.body.classList.remove('is-mushaf-full');
    const page = els.ayaList ? els.ayaList.querySelector('.mushaf-page') : null;
    if (page) {
      paintMushafBar(page.querySelector('.mpage-bar'));
      refitMushafSoon();
    }
    // Put an entry back, so this press only closed the page.
    pushHistory(currentView);
    return;
  }

  const trail = Array.isArray(data.trail) && data.trail.length ? data.trail : [data.view];
  navStack.length = 0;
  navStack.push(...trail);

  navBooted = true;
  navSkipPush = true;
  setView(data.view);
  navSkipPush = false;
}

/** One step back, through the browser so both stay in step. */
function navigateBack() {
  try {
    history.back();
  } catch (error) {
    navSkipPush = true;
    setView('reader');
    navSkipPush = false;
  }
}

window.addEventListener('popstate', handleBack);

function watchBackSwipe() {
  let start = null;
  document.addEventListener(
    'touchstart',
    (event) => {
      if (event.touches.length !== 1) {
        start = null;
        return;
      }
      const touch = event.touches[0];
      start = { x: touch.clientX, y: touch.clientY, at: Date.now() };
    },
    { passive: true }
  );
  document.addEventListener(
    'touchend',
    (event) => {
      if (!start) return;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      const edge = start.x < 26;
      const quick = Date.now() - start.at < 800;
      start = null;
      if (!edge || !quick) return;
      if (dx < 70 || Math.abs(dy) > 70) return;
      // Never while the welcome screen or the splash is in front.
      if (document.querySelector('#welcome:not([hidden]), #splash:not(.is-gone)')) return;
      navigateBack();
    },
    { passive: true }
  );
}

/** Show exactly one section, keep the bottom bar in step, and stop what is not on screen. */
function setView(view, tab) {
  let name = view;
  let tabName = tab;

  // The Hifz plan, the Hifz Test, Murajaa and the report all live in one
  // Premium screen now; every way in (a card, a reminder, the home list) comes
  // through here. The view names are not the tab keys, so they are mapped:
  // "hifz" opens the plan tab and "hztest" the test tab (PREMIUM_TABS).
  if (name === 'hifz' || name === 'hztest' || name === 'murajaa' || name === 'report') {
    if (!isPremium()) {
      toast(t('premium.locked'));
      name = 'premium';
      tabName = undefined;
    } else {
      tabName = { hifz: 'plan', hztest: 'test' }[name] || name;
      name = 'premium';
    }
  }
  // Namaz: times, qibla and azaan are one screen with three tabs.
  if (name === 'prayer') {
    name = 'namaz';
    tabName = tabName || 'times';
  }
  if (name === 'qibla') {
    name = 'namaz';
    tabName = 'qibla';
  }
  // The reader is the first screen; the old "home" is the same page.
  if (name === 'home') name = 'reader';

  const sections = {
    reader: els.viewReader,
    settings: els.viewSettings,
    home: els.viewHome,
    more: els.viewMore,
    dua: els.viewDua,
    daily: els.viewDaily,
    tasbeeh: els.viewTasbeeh,
    namaz: els.viewNamaz,
    calendar: els.viewCalendar,
    khatam: els.viewKhatam,
    badges: els.viewBadges,
    premium: els.viewPremium,
  };

  if (currentView === 'namaz' && name !== 'namaz') moreViews.qibla?.stop?.();
  if (currentView === 'dua' && name !== 'dua') moreViews.duas?.stop();
  if (currentView === 'tasbeeh' && name !== 'tasbeeh') moreViews.tasbeeh?.stop();
  if (name !== 'reader') stopAyaAudio();
  if (name !== 'reader') document.body.classList.remove('is-mushaf-full');
  if (name === 'reader' && state.mode === 'page' && state.mushafFull !== false) {
    document.body.classList.add('is-mushaf-full');
  }
  currentView = name;

  for (const [key, element] of Object.entries(sections)) {
    if (element) element.hidden = key !== name;
  }

  if (name === 'home') ensureMounted('homeNoor');
  if (name === 'daily') ensureMounted('daily');
  if (name === 'tasbeeh') ensureMounted('tasbeeh');
  if (name === 'calendar') ensureMounted('calendar');
  if (name === 'dua') ensureMounted('duas');
  if (name === 'khatam') ensureMounted('khatam');
  if (name === 'badges') ensureMounted('badges');
  if (name === 'namaz') setNamazTab(tabName || namazTab);
  if (name === 'khatam') moreViews.khatam?.refresh();
  if (name === 'badges') moreViews.badges?.refresh();
  if (name === 'home') {
    paintHomeTodo();
    paintMurajaaCount();
  }
  if (name === 'settings') {
    renderPremiumCard();
    renderAccuracyCard();
    paintErrors();
  }
  if (name === 'premium') {
    renderPremium();
    paintPremiumTabs(tabName);
    loadQuranInBackground();
  }
  if (name === 'reader') refitMushafSoon();
  if (name === 'daily') moreViews.daily?.refresh();
  if (name === 'tasbeeh') moreViews.tasbeeh?.refresh();
  if (name === 'calendar') moreViews.calendar?.refresh();
  if (name === 'reader') loadQuranInBackground();

  const navKey = {
    home: 'reader',
    reader: 'reader',
    namaz: 'namaz',
    more: 'more',
    premium: 'more',
    dua: 'dua',
    tasbeeh: 'tasbeeh',
    daily: '',
    khatam: 'more',
    calendar: 'more',
    badges: 'more',
    settings: '',
  }[name];
  document.querySelectorAll('.bn-item').forEach((item) => {
    const on = item.dataset.nav === navKey;
    item.classList.toggle('is-on', on);
    if (on) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
  rememberNav(name);
}

function openSettings() {
  setView('settings');
  if (els.modelStatus && !els.modelStatus.textContent) {
    els.modelStatus.textContent = t('model.status');
  }
  renderTajweed();
  renderProgress();
}

function closeSettings() {
  setView('home');
}

// ---------------------------------------------------------------- premium

function premiumStatusText() {
  const s = premiumState();
  if (s.phase === 'open') return t('premium.statusOpen');
  if (s.phase === 'paid') {
    // No date = a lifetime gift (or a demo unlock): never say "until".
    if (!s.expires) return t('premium.statusLife');
    const date = new Date(s.expires).toLocaleDateString();
    return t('premium.statusPaid', { date });
  }
  if (s.phase === 'trial') return t('premium.statusTrial', { days: Math.max(1, s.trialDaysLeft) });
  return t('premium.statusFree', { left: s.remaining, limit: s.limit });
}

/** The plan block in Settings. */
function renderPremiumCard() {
  if (els.premiumStatus) els.premiumStatus.textContent = premiumStatusText();
  if (els.openPremium) {
    els.openPremium.textContent =
      premiumState().phase === 'paid' ? t('premium.manage') : t('premium.open');
  }
}

/**
 * Settings: how often the checker's verdict was actually right. The person
 * rates each result ("Sahi tha / Galat tha") and this counts it — the only
 * honest way to know, instead of a guess.
 */
function renderAccuracyCard() {
  const root = els.accuracyRoot;
  if (!root) return;
  root.textContent = '';

  const data = accuracyStats();
  const pct = accuracyPercent(data);

  const line = document.createElement('p');
  line.className = 'hint';
  line.textContent =
    pct === null
      ? t('accuracy.none')
      : t('accuracy.line', { ok: data.ok, total: data.total, pct });
  root.appendChild(line);

  if (!data.total) return;

  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'btn ghost small';
  reset.textContent = t('accuracy.reset');
  reset.addEventListener('click', () => {
    resetAccuracy();
    renderAccuracyCard();
  });
  root.appendChild(reset);
}

function premiumLine(text) {
  const row = document.createElement('li');
  const mark = document.createElement('span');
  mark.className = 'premium-mark';
  mark.textContent = '✓';
  const body = document.createElement('span');
  body.textContent = text;
  row.append(mark, body);
  return row;
}

/**
 * "Gift code hai?" — a code from the owner (or from anyone the owner gave one to)
 * opens Premium on this phone. The code is judged by our Worker, because the
 * secret that signs it is not in this file; see gift.js.
 */
function giftBox() {
  const box = document.createElement('div');
  box.className = 'gift-box';

  const title = document.createElement('h4');
  title.textContent = t('gift.title');

  const hint = document.createElement('p');
  hint.className = 'hint';
  hint.textContent = t('gift.hint');

  const row = document.createElement('div');
  row.className = 'gift-row';

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'gift-input';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('autocapitalize', 'characters');
  input.placeholder = 'BAYYIN-365-XXXX-XXXXXXXX';

  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'btn primary small';
  go.textContent = t('gift.redeem');

  const note = document.createElement('p');
  note.className = 'hint';
  note.hidden = true;

  // The Worker is the one place a code is judged, so this tap waits for it: say
  // that it is checking rather than leaving the button dead for a second.
  let busy = false;
  const submit = async () => {
    if (busy) return;
    busy = true;
    go.disabled = true;
    note.hidden = false;
    note.textContent = t('gift.checking');

    const result = await redeemGift(input.value);

    busy = false;
    go.disabled = false;
    if (!result.ok) {
      note.textContent =
        result.reason === 'bad'
          ? t('gift.bad')
          : result.reason === 'offline'
            ? t('gift.offline')
            : result.reason === 'gift not configured'
              ? t('gift.notReady')
              : t('gift.badFormat');
      return;
    }
    note.hidden = true;
    toast(t('gift.ok'));
    renderPremium();
    renderPremiumCard();
    paintPremiumTabs();
  };

  go.addEventListener('click', () => {
    submit();
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') submit();
  });

  row.append(input, go);
  box.append(title, hint, row, note);
  return box;
}

/**
 * The gift block for someone who already has it: the line saying what they have,
 * and — for the owner — the tool that makes codes for other people.
 */
function giftInfo(gift) {
  const box = document.createElement('div');
  box.className = 'gift-box';

  if (gift.active) {
    const line = document.createElement('p');
    line.className = 'hint';
    line.textContent = gift.lifetime
      ? t('gift.activeLife')
      : t('gift.activeLine', { date: new Date(gift.until).toLocaleDateString() });
    box.appendChild(line);
  }

  // Anyone can open this tool, but only the owner passphrase (held by the Worker,
  // never in this app) makes a code — so the owner can make the very first code
  // without already having a gift on this phone.

  const title = document.createElement('h4');
  title.textContent = t('gift.makeTitle');

  const hint = document.createElement('p');
  hint.className = 'hint';
  hint.textContent = t('gift.makeHint');

  const phrase = document.createElement('input');
  phrase.type = 'password';
  phrase.className = 'gift-input';
  phrase.autocomplete = 'off';
  phrase.spellcheck = false;
  phrase.placeholder = t('gift.ownerLabel');
  phrase.setAttribute('aria-label', t('gift.ownerLabel'));

  const choices = document.createElement('div');
  choices.className = 'gift-choices';

  const out = document.createElement('output');
  out.className = 'gift-code';
  out.textContent = '—';

  const note = document.createElement('p');
  note.className = 'hint';
  note.hidden = true;

  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'btn ghost small';
  copy.textContent = t('gift.copy');
  copy.disabled = true;
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(out.textContent);
      toast(t('gift.copied'));
    } catch (error) {
      // No clipboard permission: select the code so it can be copied by hand.
      const range = document.createRange();
      range.selectNodeContents(out);
      const selection = window.getSelection();
      if (selection) {
        selection.removeAllRanges();
        selection.addRange(range);
      }
      toast(t('gift.copyManual'));
    }
  });

  for (const [days, label] of [
    [30, t('gift.month')],
    [365, t('gift.year')],
    [0, t('gift.life')],
  ]) {
    const make = document.createElement('button');
    make.type = 'button';
    make.className = 'btn ghost small';
    make.textContent = label;
    make.addEventListener('click', async () => {
      if (!phrase.value.trim()) {
        note.hidden = false;
        note.textContent = t('gift.ownerLabel');
        phrase.focus();
        return;
      }
      make.disabled = true;
      note.hidden = false;
      note.textContent = t('gift.checking');

      const result = await makeGiftCode(days, phrase.value);

      make.disabled = false;
      if (!result.ok) {
        note.textContent = result.reason === 'offline' ? t('gift.offline') : t('gift.ownerBad');
        return;
      }
      note.hidden = true;
      out.textContent = result.code;
      copy.disabled = false;
    });
    choices.appendChild(make);
  }

  box.append(title, hint, phrase, choices, out, copy, note);
  return box;
}

let askedStorePrices = false;
// The words the browser used for the last purchase failure, shown on the paywall.
let lastPurchaseError = '';
// What the store answered, step by step (billing.js → diagnostics), printed
// under the error so a tester's screenshot names the cause.
let lastPurchaseTrace = '';

/**
 * A purchase that did not finish: say what actually went wrong — Chrome's own
 * error name and message — instead of a friendly line that hides the cause.
 */
function purchaseFailure(result) {
  const name = result && result.name ? String(result.name) : '';
  const message = result && result.message ? String(result.message) : '';
  const detail = [name, message].filter(Boolean).join(': ') || String((result && result.reason) || '');

  // A tap whose Play sheet did not open (Chrome's `NotAllowedError`): the store
  // is warm now, so one more tap opens it — that is what the line says.
  lastPurchaseError =
    result && result.reason === 'gesture'
      ? [t('premium.tapAgain'), detail].filter(Boolean).join(' — ')
      : detail;

  lastPurchaseTrace = '';
  toast(
    result && result.reason === 'gesture'
      ? t('premium.tapAgain')
      : detail || t('premium.purchaseFailed')
  );
  renderPremium();
  renderPremiumCard();

  billingDiagnostics()
    .then((trace) => {
      lastPurchaseTrace = String(trace || '');
      if (lastPurchaseTrace && els.viewPremium && !els.viewPremium.hidden) renderPremium();
    })
    .catch(() => {
      /* the error line alone is enough */
    });
}

/** The paywall: region prices, the trial, the free limits and demo switches. */
function renderPremium() {
  const root = els.premiumRoot;
  if (!root) return;
  const s = premiumState();

  // On a Play build the price on the card must be the one Play will charge, not
  // a converted guess: ask the store once, then repaint with its answer.
  if (billingAvailable() && !askedStorePrices) {
    askedStorePrices = true;
    billingRefreshPrices()
      .then((ok) => {
        if (ok && els.viewPremium && !els.viewPremium.hidden) renderPremium();
      })
      .catch(() => {
        /* the converted price stays */
      });
  }
  root.innerHTML = '';
  root.className = 'premium';

  const status = document.createElement('p');
  status.className = 'premium-status';
  status.textContent = premiumStatusText();
  root.appendChild(status);

  if (s.phase !== 'paid') {
    const regionLine = document.createElement('p');
    regionLine.className = 'hint';
    const where = regionName(s.prices.region) || t('premium.worldwide');
    regionLine.textContent = t('premium.region', { region: where });
    root.appendChild(regionLine);

    const grid = document.createElement('div');
    grid.className = 'premium-plans';
    for (const id of ['yearly', 'monthly']) {
      if (!PLANS[id]) continue;
      const price = id === 'yearly' ? s.prices.yearly : s.prices.monthly;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = id === 'yearly' ? 'premium-plan is-best' : 'premium-plan';

      const name = document.createElement('span');
      name.className = 'premium-plan-name';
      name.textContent = id === 'yearly' ? t('premium.yearly') : t('premium.monthly');

      const amount = document.createElement('strong');
      amount.className = 'premium-plan-price';
      const offer = id === 'monthly' ? s.prices.monthlyOffer : null;
      // One price only: what Play will charge (or, in a browser, the country
      // table). A crossed-out "regular" price that was never charged is not
      // drawn at all — see PLAY-COMPLIANCE-CHECK.md §3.1.
      amount.textContent = offer ? offer.label : price.label;

      const note = document.createElement('span');
      note.className = 'premium-plan-note';
      if (offer) {
        let text = t('premium.offerNote', { offer: offer.label, n: offer.periods, regular: price.label });
        if (offer.endsAt) text += ` ${t('premium.offerUntil', { date: offer.endsAt })}`;
        note.textContent = text;
      } else {
        note.textContent =
          id === 'yearly'
            ? t('premium.yearlyNote', { price: price.label })
            : t('premium.monthlyNote', { price: price.label });
      }

      if (id === 'yearly') {
        const badge = document.createElement('span');
        badge.className = 'premium-badge';
        badge.textContent = t('premium.bestValue');
        card.appendChild(badge);
      }
      card.append(name, amount, note);
      card.addEventListener('click', async () => {
        if (billingAvailable()) {
          card.disabled = true;
          const result = await billingBuy(id);
          card.disabled = false;
          if (result.ok) {
            lastPurchaseError = '';
            toast(t('premium.activated'));
            renderPremium();
            renderPremiumCard();
            paintPremiumTabs();
          } else if (result.reason === 'cancelled') {
            /* the person closed Play's sheet: say nothing */
          } else {
            purchaseFailure(result);
          }
          return;
        }
        if (DEMO_UI) {
          activatePlan(id);
          toast(t('premium.activated'));
          renderPremium();
          renderPremiumCard();
          paintPremiumTabs();
          return;
        }
        toast(t('premium.notAvailable'));
      });
      grid.appendChild(card);
    }
    root.appendChild(grid);

    const hint = document.createElement('p');
    hint.className = 'hint';
    // In a browser there is no Play Billing, so a card can never charge anyone:
    // say that in plain words instead of leaving a tap to fall on a toast.
    hint.textContent = billingAvailable() ? t('premium.buyHint') : t('premium.notAvailable');
    root.appendChild(hint);

    // Whatever went wrong last time, in the browser's own words, until it works.
    if (lastPurchaseError) {
      const errLine = document.createElement('p');
      errLine.className = 'hint';
      errLine.textContent = lastPurchaseError;
      root.appendChild(errLine);

      // And what the store answered, step by step — billing.js → diagnostics.
      if (lastPurchaseTrace) {
        const traceLine = document.createElement('p');
        traceLine.className = 'hint';
        traceLine.textContent = lastPurchaseTrace;
        root.appendChild(traceLine);
      }
    }

    // Play asks that the renewal terms are on screen before anyone subscribes.
    if (billingAvailable()) {
      const terms = document.createElement('p');
      terms.className = 'hint';
      terms.textContent = t('premium.renewNote');
      root.appendChild(terms);
    }

    if (billingAvailable()) {
      const restore = document.createElement('button');
      restore.type = 'button';
      restore.className = 'btn ghost small';
      restore.textContent = t('premium.restore');
      restore.addEventListener('click', async () => {
        const result = await billingRestore();
        if (result.ok) {
          lastPurchaseError = '';
          toast(t('premium.restored'));
          renderPremium();
          renderPremiumCard();
          paintPremiumTabs();
        } else if (result.reason === 'none') {
          toast(t('premium.restoreNone'));
        } else {
          purchaseFailure(result);
        }
      });
      root.appendChild(restore);
    } else if (!DEMO_UI) {
      const note = document.createElement('p');
      note.className = 'hint';
      note.textContent = t('premium.notAvailable');
      root.appendChild(note);
    }
  } else if (s.gift && s.gift.active) {
    // A gift code (or a phone the owner unlocked with the owner phrase): Premium
    // lives on this phone only, so it can be switched off right here — there is
    // no Play subscription to cancel.
    const off = document.createElement('button');
    off.type = 'button';
    off.className = 'btn ghost';
    off.textContent = t('premium.cancelPlan');
    off.addEventListener('click', () => {
      cancelPlan();
      toast(t('premium.cancelledLocal'));
      renderPremium();
      renderPremiumCard();
      paintPremiumTabs();
    });
    root.appendChild(off);

    if (billingManageAvailable()) {
      const manage = document.createElement('button');
      manage.type = 'button';
      manage.className = 'btn ghost small';
      manage.textContent = t('premium.managePlay');
      manage.addEventListener('click', () => billingManage());
      root.appendChild(manage);
    }
  } else if (billingManageAvailable()) {
    const manage = document.createElement('button');
    manage.type = 'button';
    manage.className = 'btn ghost';
    manage.textContent = t('premium.managePlay');
    manage.addEventListener('click', () => billingManage());
    root.appendChild(manage);

    // Play holds the subscription: cancelling is done on Play's own page.
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn ghost small';
    cancel.textContent = t('premium.cancelPlan');
    cancel.addEventListener('click', () => billingManage());
    root.appendChild(cancel);
  } else if (s.phase === 'paid') {
    // No store involved (a gift, or a phone unlocked by the owner): Premium can
    // be turned off right here.
    const off = document.createElement('button');
    off.type = 'button';
    off.className = 'btn ghost small';
    off.textContent = t('premium.cancelPlan');
    off.addEventListener('click', () => {
      cancelPlan();
      toast(t('premium.cancelledLocal'));
      renderPremium();
      renderPremiumCard();
      paintPremiumTabs();
    });
    root.appendChild(off);
  } else if (DEMO_UI) {
    const manage = document.createElement('button');
    manage.type = 'button';
    manage.className = 'btn ghost';
    manage.textContent = t('premium.demoOff');
    manage.addEventListener('click', () => {
      cancelPlan();
      toast(t('premium.cancelled'));
      renderPremium();
      renderPremiumCard();
    });
    root.appendChild(manage);
  }

  // Gift: a code opens Premium on this phone; the owner also gets the code maker.
  const gift = s.gift || { active: false, lifetime: false, until: 0 };
  if (s.on && s.phase === 'paid' && gift.active) {
    root.appendChild(giftInfo(gift));
  } else if (s.on && s.phase !== 'paid') {
    root.appendChild(giftBox());
    // The maker sits under the redeem box too: the owner has to be able to make
    // the first code before any gift is on this phone.
    root.appendChild(giftInfo(gift));
  }

  // The Free/Premium boxes are the sales page: once it is paid they only push
  // the four tools down, so a member goes straight to them.
  if (s.phase !== 'paid') {
    const features = document.createElement('div');
    features.className = 'premium-features';

    const freeBox = document.createElement('div');
    freeBox.className = 'premium-feature';
    const freeTitle = document.createElement('h4');
    freeTitle.textContent = t('premium.freeHeading');
    const freeList = document.createElement('ul');
    for (const key of ['premium.free1', 'premium.free2', 'premium.free3']) {
      freeList.appendChild(premiumLine(t(key)));
    }
    freeBox.append(freeTitle, freeList);

    const proBox = document.createElement('div');
    proBox.className = 'premium-feature is-pro';
    const proTitle = document.createElement('h4');
    proTitle.textContent = t('premium.proHeading');
    const proList = document.createElement('ul');
    for (const key of ['premium.pro1', 'premium.pro2', 'premium.pro3', 'premium.pro4', 'premium.pro5']) {
      proList.appendChild(premiumLine(t(key)));
    }
    proBox.append(proTitle, proList);

    features.append(freeBox, proBox);
    root.appendChild(features);
  }

  if (DEMO_UI) {
    const demo = document.createElement('p');
    demo.className = 'hint';
    demo.textContent = t('premium.demoNote');
    root.appendChild(demo);

    const tools = document.createElement('div');
    tools.className = 'premium-tools';
    if (!s.premium) {
      const on = document.createElement('button');
      on.type = 'button';
      on.className = 'btn ghost small';
      on.textContent = t('premium.demoOn');
      on.addEventListener('click', () => {
        activatePlan('monthly');
        toast(t('premium.activated'));
        renderPremium();
        renderPremiumCard();
      });
      tools.appendChild(on);
    }
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'btn ghost small';
    skip.textContent = t('premium.resetTrial');
    skip.addEventListener('click', () => {
      resetDemo();
      toast(t('premium.reset'));
      renderPremium();
      renderPremiumCard();
    });
    const jump = document.createElement('button');
    jump.type = 'button';
    jump.className = 'btn ghost small';
    jump.textContent = t('premium.skipTrial');
    jump.addEventListener('click', () => {
      skipTrial(4);
      renderPremium();
      renderPremiumCard();
    });
    tools.append(skip, jump);
    root.appendChild(tools);
  }
}

// --------------------------------------------------------------- progress

/** Stats + the starred / memorised / redo lists in Settings. */
function renderProgress() {
  if (!els.progressStats || !els.progressLists) return;
  const s = stats();

  els.progressStats.innerHTML = '';
  const cells = [
    [t('progress.streak'), t('progress.days', { count: s.streak })],
    [t('progress.checked'), String(s.checked)],
    [t('progress.average'), `${s.average}%`],
    [t('progress.okCount'), String(s.ok)],
    [t('progress.redoCount'), String(s.redo)],
    [t('progress.starCount'), String(s.star)],
  ];
  for (const [label, value] of cells) {
    const cell = document.createElement('div');
    cell.className = 'stat';
    const strong = document.createElement('strong');
    strong.textContent = value;
    const span = document.createElement('span');
    span.textContent = label;
    cell.append(strong, span);
    els.progressStats.appendChild(cell);
  }

  els.progressLists.innerHTML = '';
  const groups = [
    ['ok', t('progress.okList')],
    ['redo', t('progress.redoList')],
    ['star', t('progress.starList')],
  ];
  for (const [kind, title] of groups) {
    const keys = listOf(kind);
    if (!keys.length) continue;
    const block = document.createElement('div');
    block.className = 'jump-block';
    const heading = document.createElement('h4');
    heading.textContent = `${title} (${keys.length})`;
    const list = document.createElement('div');
    list.className = 'jump-list';
    for (const key of keys.slice(0, 60)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'jump-btn';
      button.textContent = key;
      button.addEventListener('click', () => goToKey(key));
      list.appendChild(button);
    }
    block.append(heading, list);
    els.progressLists.appendChild(block);
  }
  if (!els.progressLists.children.length) {
    const empty = document.createElement('p');
    empty.className = 'hint';
    empty.textContent = t('progress.empty');
    els.progressLists.appendChild(empty);
  }
}

/** Jump to an aya from the progress lists or the resume chip. */
async function goToKey(key) {
  const [surah, aya] = key.split(':').map(Number);
  if (!surah || !aya) return;
  closeSettings();
  await jumpToAya(surah, aya);
}

function setGlobalStatus(text) {
  if (!els.globalStatus) return;
  els.globalStatus.textContent = text || '';
  els.globalStatus.hidden = !text;
}

function showError(message) {
  els.rangeError.textContent = message;
  els.rangeError.hidden = false;
}

// ------------------------------------------------------------------- share

import { PLAY_URL } from './status-card.js';

async function shareApp() {
  await shareOrCopy({
    title: 'Bayyin (بيّن)',
    text: t('share.text'),
    url: PLAY_URL,
  });
}

async function shareAya(verse) {
  const reference = t('share.ref', { name: surahName(verse.surah), aya: verse.aya });
  await shareOrCopy({
    title: reference,
    text: `${reference}\n\n${verse.text}\n\n${location.href}`,
    url: location.href,
  });
}

async function shareOrCopy(data) {
  try {
    if (navigator.share) {
      await navigator.share(data);
      return;
    }
  } catch (error) {
    if (error && error.name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(`${data.text}\n${data.url}`);
    toast(t('share.copied'));
  } catch (error) {
    toast(t('share.unsupported'));
  }
}

// ----------------------------------------------------------------- tajweed

function renderTajweed() {
  if (!els.tajweed) return;
  els.tajweed.innerHTML = '';
  const verse = state.verses[0];
  if (!verse) {
    els.tajweed.textContent = t('tajweed.pick');
    return;
  }
  const hints = tajweedHints(verse.ayaText || verse.text, 8);
  if (!hints.length) {
    els.tajweed.textContent = t('tajweed.none', { ref: `${verse.surah}:${verse.aya}` });
    return;
  }
  const intro = document.createElement('p');
  intro.className = 'hint';
  intro.textContent = t('tajweed.intro', {
    ref: `${surahName(verse.surah)} ${verse.aya}`,
  });
  els.tajweed.appendChild(intro);
  const list = document.createElement('ul');
  list.className = 'hint-list';
  for (const hint of hints) {
    const li = document.createElement('li');
    li.className = 'hint-item';
    const glyph = document.createElement('span');
    glyph.className = 'glyph';
    glyph.lang = 'ar';
    glyph.dir = 'rtl';
    glyph.textContent = hint.glyph;
    const rule = document.createElement('span');
    rule.className = 'rule-name';
    rule.textContent = hint.rule;
    const note = document.createElement('span');
    note.textContent = hint.note;
    li.append(glyph, rule, note);
    list.appendChild(li);
  }
  els.tajweed.appendChild(list);
}

// --------------------------------------------------------------- mic check

async function runMicCheck() {
  if (!els.micCheckOutput || state.recording) return;
  state.micChecking = true;
  updateRecordButtons();
  els.micCheckOutput.hidden = false;
  const items = [];
  const render = () => {
    els.micCheckOutput.innerHTML = '';
    for (const item of items) {
      const li = document.createElement('li');
      li.className = item.ok === true ? 'diag-ok' : item.ok === false ? 'diag-bad' : 'diag-wait';
      const label = document.createElement('span');
      label.className = 'diag-label';
      label.textContent = item.label;
      const value = document.createElement('span');
      value.textContent = item.value;
      li.append(label, value);
      els.micCheckOutput.appendChild(li);
    }
  };
  const push = (label, value, ok = null) => {
    const existing = items.find((item) => item.label === label);
    if (existing) {
      existing.value = value;
      existing.ok = ok;
    } else {
      items.push({ label, value, ok });
    }
    render();
  };

  const support = micSupport();
  push(t('diag.secure'), support.secure ? t('diag.yes') : t('diag.no'), support.secure);
  push(t('diag.micApi'), support.hasApi ? t('diag.present') : t('diag.no'), support.hasApi);
  push(t('diag.permission'), await micPermissionState(), null);

  try {
    const recorder = await startRecording({ maxSeconds: 8 });
    push(t('diag.record'), t('diag.running'), null);
    await new Promise((resolve) => window.setTimeout(resolve, 2000));
    const peak = recorder.getPeak();
    const blob = await recorder.stop();
    push(t('diag.record'), t('diag.bytes', { bytes: blob.size }), blob.size > 0);
    if (peak >= 0) {
      push(t('diag.sound'), peak >= 0.01 ? t('diag.good') : t('diag.low'), peak >= 0.01);
    }
  } catch (error) {
    push(t('diag.record'), error.message, false);
  } finally {
    state.micChecking = false;
    updateRecordButtons();
  }
}

// ----------------------------------------------------------------- events

function setMode(mode) {
  // Entering the Mushaf tab always starts on the full page; leaving it forgets
  // the choice so the next visit is a full page again.
  if (mode === 'page' && state.mode !== 'page') state.mushafFull = true;
  state.mode = mode;
  applyMode();
  if (mode === 'search') {
    els.ayaList.hidden = true;
    els.searchResults.hidden = false;
    els.listTitle.textContent = t('list.searchTitle');
    return;
  }
  els.searchResults.hidden = true;
  els.ayaList.hidden = false;
  showList();
}

/** "Aaj baaki hai" cards on Home (Khatam / Hifz). */
function paintHomeTodo() {
  if (!els.homeTodo) return;
  els.homeTodo.textContent = '';

  const due = isPremium() ? dueCount() : 0;
  if (due) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'todo-item';
    row.innerHTML = '<span class="todo-dot"></span><span class="todo-text"></span><span aria-hidden="true">›</span>';
    row.querySelector('.todo-text').textContent = t('murajaa.todo', { n: due });
    row.addEventListener('click', () => setView('murajaa'));
    els.homeTodo.appendChild(row);
  }

  for (const item of pendingToday()) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'todo-item';
    row.innerHTML = '<span class="todo-dot"></span><span class="todo-text"></span><span aria-hidden="true">›</span>';
    row.querySelector('.todo-text').textContent = item.text;
    row.addEventListener('click', () => setView(item.view));
    els.homeTodo.appendChild(row);
  }
}

window.addEventListener('bayyin:planner', paintHomeTodo);
window.addEventListener('bayyin:hztest', async (event) => {
  const items = (event.detail && event.detail.items) || [];
  setView('hztest');
  await loadQuranInBackground();
  moreViews.hztest?.startCustom(items);
});
window.addEventListener('bayyin:open', async (event) => {
  const detail = event.detail || {};
  setView('reader');
  await loadQuranInBackground();
  if (detail.page) {
    state.mode = 'page';
    state.page = clamp(detail.page, 1, pageMax());
    applyMode();
    await showList();
  } else if (detail.surah) {
    await jumpToAya(detail.surah, detail.aya || 1);
  }
});

function wireEvents() {
  els.openSettings.addEventListener('click', openSettings);

  els.tabSurah.addEventListener('click', () => setMode('surah'));
  els.tabPage.addEventListener('click', () => setMode('page'));
  els.tabSearch.addEventListener('click', () => setMode('search'));

  els.surahSelect.addEventListener('change', () => {
    state.surah = clamp(els.surahSelect.value, 1, 114);
    showList();
  });

  els.mushafSelect.addEventListener('change', () => {
    state.mushaf = els.mushafSelect.value === 'indopak' ? 'indopak' : 'madani';
    state.page = 1;
    updatePageTotal();
    paintMushafPrints();
    showList();
  });

  paintMushafPrints();
  els.pageNumber.addEventListener('change', () => {
    state.page = clamp(els.pageNumber.value, 1, pageMax());
    showList();
  });
  // ◀ (left) is the NEXT page and ▶ (right) the previous one: the mus'haf runs
  // right to left, so its next page lies on the left.
  els.pagePrev.addEventListener('click', () => goPage(-1));
  els.pageNext.addEventListener('click', () => goPage(1));
  window.addEventListener('keydown', (event) => {
    if (state.mode !== 'page' || currentView !== 'reader') return;
    const tag = event.target && event.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (event.key === 'ArrowLeft') goPage(1);
    else if (event.key === 'ArrowRight') goPage(-1);
  });

  els.searchGo.addEventListener('click', runSearch);
  if (els.qariAll) els.qariAll.addEventListener('click', toggleQariMenu);
  // Anywhere else on the screen closes the Qari menu.
  document.addEventListener('click', (event) => {
    if (!qariMenu || qariMenu.hidden) return;
    if (qariMenu.contains(event.target)) return;
    if (els.qariAll && els.qariAll.contains(event.target)) return;
    closeQariMenu();
  });
  window.addEventListener('resize', () => {
    if (state.mode !== 'page') return;
    if (state.fitFrame) window.cancelAnimationFrame(state.fitFrame);
    state.fitFrame = window.requestAnimationFrame(() => {
      state.fitFrame = 0;
      const page = els.ayaList.querySelector('.mushaf-page');
      if (page) fitMushafPage(page);
    });
  });
  els.searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      runSearch();
    }
  });

  els.toggleTheme.addEventListener('click', toggleTheme);
  els.fontSmaller.addEventListener('click', () => stepFont(-1));
  els.fontLarger.addEventListener('click', () => stepFont(1));

  els.loadMore.addEventListener('click', () => {
    state.visible += CHUNK;
    renderList();
  });

  els.shareApp.addEventListener('click', shareApp);

  els.modelSelect.addEventListener('change', () => {
    if (state.model && state.modelId !== els.modelSelect.value) {
      state.model = null;
      state.modelId = null;
      els.modelStatus.textContent = t('model.newOne');
    }
  });
  els.loadModel.addEventListener('click', () => {
    handleLoadModel();
  });

  els.audioFile.addEventListener('change', () => {
    const file = els.audioFile.files && els.audioFile.files[0];
    if (!file) return;
    els.player.src = URL.createObjectURL(file);
    els.player.hidden = false;
    toast(t('audio.loaded'));
  });

  els.micCheck.addEventListener('click', runMicCheck);

  if (els.welcomeStart) els.welcomeStart.addEventListener('click', closeWelcome);
  if (els.welcomeLang) {
    els.welcomeLang.addEventListener('change', () => changeLanguage(els.welcomeLang.value));
  }
  if (els.langSelect) {
    els.langSelect.addEventListener('change', () => changeLanguage(els.langSelect.value));
  }

  if (els.resumeAya) {
    els.resumeAya.addEventListener('click', () => {
      const key = resumeKey();
      if (key) goToKey(key);
    });
  }

  if (els.progressReset) {
    els.progressReset.addEventListener('click', () => {
      if (!window.confirm(t('progress.resetAsk'))) return;
      clearAll();
      renderProgress();
      renderList();
      renderResume();
      toast(t('progress.cleared'));
    });
  }

  const go = (element, view, mode) => {
    if (!element) return;
    element.addEventListener('click', () => {
      setView(view);
      if (mode) setMode(mode);
    });
  };
  go(els.homeMushaf, 'reader');
  go(els.morePremium, 'premium');
  go(els.moreKhatam, 'khatam');
  go(els.moreBadges, 'badges');
  go(els.homeOpenQuran, 'reader');
  go(els.homeDailyAll, 'daily');
  go(els.moreDaily, 'daily');
  go(els.moreCalendar, 'calendar');
  if (els.moreSettings) els.moreSettings.addEventListener('click', openSettings);

  if (els.namazTabs) {
    for (const button of els.namazTabs.querySelectorAll('[data-namaz-tab]')) {
      button.addEventListener('click', () => setNamazTab(button.dataset.namazTab));
    }
  }
  for (const button of document.querySelectorAll('[data-premium-tab]')) {
    button.addEventListener('click', () => setPremiumTab(button.dataset.premiumTab));
  }

  // Every "◀ Wapas" is a real step back, not a jump to the first page.
  for (const closer of [els.closeTasbeeh, els.closeCalendar, els.closeDaily, els.closeDua, els.closeKhatam, els.closeBadges, els.closePremium, els.closeSettings]) {
    if (closer) closer.addEventListener('click', () => navigateBack());
  }
  if (els.openReport) els.openReport.addEventListener('click', () => setView('report'));

  if (els.backupExport) {
    els.backupExport.addEventListener('click', () => {
      const result = backupDownload();
      toast(result.ok ? t('backup.done', { count: result.count }) : t('backup.failed'));
    });
  }

  if (els.backupShare) {
    els.backupShare.addEventListener('click', async () => {
      const result = await backupShare();
      if (result.ok) toast(t('backup.shared', { count: result.count }));
      else toast(t('backup.shareFailed'));
    });
  }

  if (els.backupImport && els.backupFile) {
    els.backupImport.addEventListener('click', () => els.backupFile.click());
    els.backupFile.addEventListener('change', async () => {
      const file = els.backupFile.files && els.backupFile.files[0];
      els.backupFile.value = '';
      if (!file) return;
      const result = await backupRestore(file);
      if (!result.ok) {
        toast(t('backup.badFile'));
        return;
      }
      toast(t('backup.restored', { count: result.count }));
      window.setTimeout(() => window.location.reload(), 1200);
    });
  }

  if (els.errorsCopy) {
    els.errorsCopy.addEventListener('click', async () => {
      const text = readErrors().join('\n') || t('errors.none');
      try {
        await navigator.clipboard.writeText(text);
        toast(t('errors.copied'));
      } catch (error) {
        toast(t('errors.none'));
      }
    });
  }

  if (els.accurateMode) {
    els.accurateMode.addEventListener('change', () => {
      try {
        localStorage.setItem(STORAGE.speed, els.accurateMode.checked ? 'accurate' : 'fast');
      } catch (error) {
        /* private mode: the choice lasts this session only */
      }
    });
  }
  if (els.openPremium) els.openPremium.addEventListener('click', () => setView('premium'));
  window.addEventListener('bayyin:paywall', () => setView('premium'));
  document.querySelectorAll('.bn-item').forEach((item) => {
    item.addEventListener('click', () => setView(item.dataset.nav));
  });
}

function toast(message) {
  if (!els.toast) return;
  els.toast.textContent = message;
  els.toast.hidden = false;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    els.toast.hidden = true;
  }, 3200);
}



// Start last, on purpose: `init()` reaches into consts and lets declared further
// down this file (the Premium tabs, the azaan timer key). Calling it above them
// throws "Cannot access before initialization" and leaves the splash on screen
// forever — which is exactly what a boot at the top of the file did.
/**
 * A startup that fails must say so. The old try/catch only caught a synchronous
 * error; an async one left a blank screen with no way out.
 */
function failStartup(error) {
  logError(`init: ${error && error.message ? error.message : error}`);
  hideSplash();
  try {
    const box = document.createElement('div');
    box.className = 'startup-error';
    const title = document.createElement('h2');
    title.textContent = 'بيّن — Bayyin';
    const text = document.createElement('p');
    text.textContent = 'App shuru nahi ho saki. Ek dafa band kar ke dobara kholen.';
    const detail = document.createElement('p');
    detail.className = 'startup-error-detail';
    detail.textContent = error && error.message ? String(error.message) : String(error || '');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn primary';
    button.textContent = 'Dobara koshish';
    button.addEventListener('click', () => window.location.reload());
    box.append(title, text, detail, button);
    document.body.appendChild(box);
  } catch (inner) {
    /* nothing more can be done here */
  }
}

Promise.resolve()
  .then(() => init())
  .catch(failStartup);
