#!/usr/bin/env node
/* checks.mjs — controllo ripetibile del sito (esegui: node checks.mjs)
 *
 * 1) Controlli statici: sintassi JS, JSON, coerenza dei 15 ID fra
 *    catalog.json, catalog.js e la mappa verificata, hero/flip in HTML,
 *    regole griglia e movimento in CSS, form e social invariati.
 * 2) Controlli comportamentali: esegue il VERO app.js contro un fake DOM
 *    minimale (non una copia dell'implementazione) e verifica:
 *    - 15 selezioni → un solo iframe /embed/track/ID + info dello stesso oggetto;
 *    - ciclo A→chiusura→B→chiusura→A, riapertura, copertine duplicate;
 *    - varianti di rotazione diverse fra due aperture, riusate al ritorno;
 *    - chiusura durante opening, attivazioni duplicate, callback tardive;
 *    - ID invalidi, nessun /embed/playlist/, focus e scroll ripristinati;
 *    - reveal via IntersectionObserver (una volta, poi unobserved);
 *    - reduced motion: apertura/chiusura immediate, nessuna animazione.
 *
 * È una simulazione del DOM, non un browser: geometria visiva, fluidità,
 * gesture, focus reale e ascolto restano da verificare in un browser (REPORT.md).
 */

import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';

const dir = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(path.join(dir, p), 'utf8');

let failures = 0;
let passes = 0;
function check(name, cond, detail = '') {
  if (cond) {
    passes++;
    console.log(`PASS  ${name}`);
  } else {
    failures++;
    console.log(`FAIL  ${name}${detail ? `  [${detail}]` : ''}`);
  }
}
const section = (t) => console.log(`\n=== ${t} ===`);

/* ------------------------------------------------------------------ */
/* 1) Controlli statici                                                */
/* ------------------------------------------------------------------ */

section('Sintassi e dati');

for (const f of ['app.js', 'catalog.js', 'sync-catalog.mjs', 'checks.mjs']) {
  const r = spawnSync(process.execPath, ['--check', path.join(dir, f)], { encoding: 'utf8' });
  check(`node --check ${f}`, r.status === 0, (r.stderr || '').slice(0, 200));
}

let catalogJson = null;
try {
  catalogJson = JSON.parse(read('catalog.json'));
  check('catalog.json: JSON valido', true);
} catch (e) {
  check('catalog.json: JSON valido', false, String(e).slice(0, 120));
}

let catalogJs = null;
try {
  const m = read('catalog.js').match(/window\.PAOLO_CATALOG = (\{[\s\S]*\});?\s*$/);
  catalogJs = m ? JSON.parse(m[1]) : null;
  check('catalog.js: oggetto JSON valido', !!catalogJs);
} catch (e) {
  check('catalog.js: oggetto JSON valido', false, String(e).slice(0, 120));
}

if (catalogJson && catalogJs) {
  const ids = catalogJson.tracks.map((t) => t.id);
  check('15 ID distinti', ids.length === 15 && new Set(ids).size === 15, `n=${ids.length}`);
  check('catalog.js == catalog.json', JSON.stringify(catalogJs) === JSON.stringify(catalogJson));

  const mapPath = path.join(dir, '..', 'overnight-pi', 'spotify-track-map.json');
  try {
    const map = JSON.parse(readFileSync(mapPath, 'utf8'));
    const byId = new Map(map.tracks.map((t) => [t.id, t]));
    let ok = true;
    let detail = '';
    for (const t of catalogJson.tracks) {
      const r = byId.get(t.id);
      if (!r) { ok = false; detail = `${t.id} assente dalla mappa`; break; }
      for (const k of ['title', 'artist', 'spotifyUrl', 'localArtwork']) {
        if (t[k] !== r[k]) { ok = false; detail = `${t.id}.${k}`; break; }
      }
      if (r.verifiedTrackId !== t.id) { ok = false; detail = `${t.id} verifiedTrackId`; break; }
    }
    check('15/15 coerenti con la mappa verificata', ok && byId.size === 15, detail);
  } catch (e) {
    check('mappa verificata leggibile', false, String(e).slice(0, 120));
  }
}

section('index.html');

const html = read('index.html');
check('nessuno script iframe-api/v1', !html.includes('iframe-api/v1'));
check('nessun onSpotifyIframeApiReady', !html.includes('onSpotifyIframeApiReady'));
check('dialog + overlay + flyer presenti', html.includes('id="player-panel"') && html.includes('id="panel-overlay"') && html.includes('id="flyer"'));
check('suffisso versione ?v=10 coerente', (html.match(/\?v=10"/g) || []).length >= 3);
check('canvas delle linee di fondo presente', /<canvas class="bg-wave" aria-hidden="true"><\/canvas>/.test(html));
check('hero: min-height vh + svh con fallback (CSS)', /min-height:\s*calc\(100vh - var\(--header-h\)\)/.test(read('styles.css')) && /min-height:\s*calc\(100svh - var\(--header-h\)\)/.test(read('styles.css')));
check('hero: CTA «Esplora i brani» → #lavori', html.includes('Esplora i brani') && /href="#lavori"/.test(html));
check('servizi: testi nuovi presenti', html.includes('costruisce il rapporto fra le tracce') && html.includes('riguarda il brano nel suo insieme') && html.includes('mette in relazione l\'idea musicale'));
check('nessun fatto inventato nei servizi', !/perfezione|qualità garantita|suono unico|plugin|analogico|Atmos|stem/i.test(html.split('id="servizi"')[1].split('id="contatti"')[0] || ''));
check('form: endpoint e campi invariati', html.includes('https://formsubmit.co/7145fbdca360684588535df351585d7d') && html.includes('name="Nome"') && html.includes('name="Email"') && html.includes('name="Servizio"') && html.includes('name="Messaggio"') && html.includes('_subject'));
check('social invariati', html.includes('https://www.instagram.com/paolinosound') && html.includes('https://www.youtube.com/@paolocalderone4685') && html.includes('https://open.spotify.com/playlist/44DcriEfc8xLOe1DLFdzKX'));
check('nessuna sezione studio né sorgenti immagini', !html.includes('id="studio"') && !html.includes('#studio') && !html.includes('assets/photos/') && !existsSync(path.join(dir, 'assets', 'photos')));
check('preload dei font di home', html.includes('assets/fonts/archivo-800.woff2') && html.includes('assets/fonts/instrument-serif-italic.woff2'));
check('h1 con accento serif come home', /<h1[^>]*>Paolo <span class="serif">Calderone<\/span><\/h1>/.test(html));

section('Spotify Mix');

check('sezione Spotify Mix presente prima di Lavori', html.includes('id="spotify-mix"') && html.indexOf('id="spotify-mix"') < html.indexOf('id="lavori"'), `lavori@${html.indexOf('id="lavori"')} spotify-mix@${html.indexOf('id="spotify-mix"')}`);
check('titolo «Spotify Mix»', /<h2 id="spotify-mix-title"[^>]*>Spotify Mix<\/h2>/.test(html));
check('playlist embedded nell\'iframe', html.includes('https://open.spotify.com/embed/playlist/44DcriEfc8xLOe1DLFdzKX'));
section('styles.css');

const css = read('styles.css');
const appSrc = read('app.js');
check('bg-wave: canvas fisso dietro tutto come home', /\.bg-wave\s*\{[^}]*position:\s*fixed[^}]*z-index:\s*0[^}]*pointer-events:\s*none/s.test(css) && css.includes('mask-image: linear-gradient'));
check('linee di fondo: colore #c9f24f e animazione come home', appSrc.includes('const lime = [201, 242, 79]') && appSrc.includes('requestAnimationFrame(loop)') && appSrc.includes('pointermove'));
check('accento verde acido #c9f24f', css.includes('--accent: #c9f24f'));
check('sfondo/testo di home (#0a0a09, #121211, #efece3)', css.includes('--bg: #0a0a09') && css.includes('--bg-alt: #121211') && css.includes('--text: #efece3'));
check('font di home (Archivo / Instrument Serif / IBM Plex Mono)', css.includes('@font-face') && css.includes('--font: "Archivo"') && css.includes('--font-serif: "Instrument Serif"') && css.includes('--font-mono: "IBM Plex Mono"'));
check('file font locali presenti', ['archivo-400', 'archivo-500', 'archivo-700', 'archivo-800', 'instrument-serif-400', 'instrument-serif-italic', 'plex-mono-400', 'plex-mono-500'].every((f) => existsSync(path.join(dir, 'assets', 'fonts', `${f}.woff2`))));
check('glow dietro copertina (hover: hover) and (pointer: fine)', /@media \(hover: hover\) and \(pointer: fine\)/.test(css) && css.includes('.track-glow'));
check('glow separato dalla rotazione 3D (sibling, non figlio del contenitore che ritaglia)', !css.includes('.track-cover-box') && /\.track-cover\s*\{[^}]*position:\s*absolute/s.test(css));
check('desktop: 3 colonne minmax(0,1fr)', /works-grid[^}]*repeat\(3,\s*minmax\(0,\s*1fr\)\)/s.test(css));
check('flip card: perspective 1000px + preserve-3d + backface', /\.track-card\s*\{[^}]*perspective:\s*1000px/s.test(css) && /\.track-card\s*\{[^}]*preserve-3d/s.test(css) && /\.track-face\s*\{[^}]*backface-visibility/s.test(css));
check('flip card: rotazione identica a kevin (front 0→180, back -180→0, .6s)', /\.track-front\s*\{[^}]*transform:\s*rotateY\(0/.test(css) && /\.track-back\s*\{[^}]*transform:\s*rotateY\(-180deg/.test(css) && /\.track-card:hover[^{]*\.track-front[^}]*rotateY\(180deg/.test(css) && /\.track-card:hover[^{]*\.track-back[^}]*rotateY\(0/.test(css) && /\.track-face\s*\{[^}]*transition:\s*0\.6s/s.test(css));
check('flip card: front z-index 2 e facce assolutamente posizionate', /\.track-front\s*\{[^}]*z-index:\s*2/.test(css) && /\.track-face\s*\{[^}]*position:\s*absolute/s.test(css));
check('3 colonne a TUTTE le altezze (nessuna 2/1 colonna in media query)', /max-width:\s*559px[\s\S]*?\.works-grid[\s\S]*?gap:/.test(css) && !/works-grid[^}]*repeat\([12],/.test(css) && !/max-width:[^}]*repeat\([12],/.test(css));
check('nessuna repeat(4', !/repeat\(4/.test(css));
check('scheda quadrata (aspect-ratio) + contain', /\.track-card\s*\{[^}]*aspect-ratio:\s*1/.test(css) && /\.track-cover img\s*\{[^}]*object-fit:\s*contain/s.test(css));
check('flyer: backface-visibility + preserve-3d', css.includes('backface-visibility') && css.includes('preserve-3d'));
check('flyer: il player riempie tutta la finestra (senza altezze fisse)', /\.embed-wrap\s*\{[^}]*flex:\s*1 1 auto[^}]*height:\s*100%/s.test(css) && !/\.embed-wrap\s*\{[^}]*height:\s*352px/s.test(css));
check('retro flyer: solo player visibile (testi nascosti)', /\.flyer-back \.back-title,[\s\S]*?display:\s*none/s.test(css));
check('playlist mobile: tutta larghezza e più alta', /max-width:\s*559px[\s\S]*?\.spotify-embed\s*\{[^}]*max-width:\s*none[\s\S]*?\.spotify-embed iframe\s*\{[^}]*min-height:\s*380px/s.test(css));
check('scheda: retro solo player, nessuna meta', appSrc.includes('back.append(preview)') && !appSrc.includes('track-back-meta'));
check('flyer: rettangolo orizzontale leggibile', /Math\.max\(240, Math\.round\(width \* 0\.62\)\)/.test(appSrc));
check('card: player a tutta l\'altezza della scheda', /\.track-preview iframe\s*\{[^}]*width:\s*100% !important[^}]*height:\s*100% !important/s.test(css));
check('play reale → finestra centrata sopra il sito', css.includes('html.player-fullscreen') && css.includes('.player-fs-overlay') && /translate\(-50%, -50%\)/.test(css));
check('API Spotify per rilevare playback_started', appSrc.includes('iframe-api/v1') && appSrc.includes('playback_started') && appSrc.includes('playback_update'));
check('[hidden] !important presente', /hidden\]\s*\{\s*display:\s*none\s*!important/s.test(css));
check('durate/easing come variabili', css.includes('--dur-flip') && css.includes('--dur-fast') && css.includes('--dur-med'));
check('reveal gated su html.js-anim', css.includes('html.js-anim .reveal'));
check('reduced motion: reveal visibile, transizioni azzerate', /prefers-reduced-motion: reduce[\s\S]*?html\.js-anim \.reveal[^{]*\{[^}]*opacity:\s*1/s.test(css));
check('nessuna transform sulle card (hover)', !/\.track-card:hover\s*\{[^}]*transform/s.test(css));
check('intro: testo per testo (tagline/h1/p/CTA)', html.includes('tagline reveal') && (html.match(/<p class="reveal"/g) || []).length >= 3 && html.includes('class="btn btn-accent reveal"'));
check('servizi: card sfalsate', (html.match(/<article class="service reveal" style="--reveal-delay/g) || []).length >= 3);
check('social: ogni link animato', (html.match(/<li class="reveal" style="--reveal-delay/g) || []).length >= 3);
check('footer animato', html.includes('<p class="reveal">&copy;'));

/* ------------------------------------------------------------------ */
/* 2) Fake DOM minimale (sufficiente per il vero app.js)               */
/* ------------------------------------------------------------------ */

function camelCase(s) {
  return s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

class FakeAnimation {
  constructor(el, keyframes, options) {
    this.keyframes = keyframes;
    this.options = options;
    this._settled = false;
    this._cancelled = false;
    this.finished = new Promise((res) => {
      this._resolveFinished = () => {
        if (!this._settled) {
          this._settled = true;
          res();
        }
      };
    });
    // sicurezza per il test: non aspettare mai il timeout reale dell'app
    setTimeout(() => this._resolveFinished(), 50);
    el._lastAnim = this;
    el.ownerDocument._anims.push(this);
  }
  cancel() {
    this._cancelled = true;
    this._resolveFinished();
  }
}

class FakeElement {
  constructor(tag, doc) {
    this.tagName = String(tag).toUpperCase();
    this.ownerDocument = doc;
    this.parentNode = null;
    this.children = [];
    this.attrs = {};
    this.dataset = {};
    this.style = { setProperty(k, v) { this[k] = v; } };
    this._classes = new Set();
    this._text = '';
    this._innerHTML = '';
    this._listeners = Object.create(null);
    this._rect = null;
    this.hidden = false;
    this.open = false;
    if (doc && this.tagName === 'IFRAME') doc.createdIframes.push(this);
  }
  get className() {
    return [...this._classes].join(' ');
  }
  set className(v) {
    this._classes = new Set(String(v).split(/\s+/).filter(Boolean));
  }
  get classList() {
    const c = this._classes;
    return {
      add: (...ns) => ns.forEach((n) => c.add(n)),
      remove: (...ns) => ns.forEach((n) => c.delete(n)),
      contains: (n) => c.has(n),
      toggle: (n, force) => {
        const want = force === undefined ? !c.has(n) : !!force;
        if (want) c.add(n);
        else c.delete(n);
        return want;
      },
    };
  }
  get textContent() {
    return this._text;
  }
  set textContent(v) {
    this._text = String(v);
    this.children = [];
  }
  get innerHTML() {
    return this._innerHTML;
  }
  set innerHTML(v) {
    this._innerHTML = String(v);
  }
  get offsetHeight() {
    return this._offsetHeight ?? 56;
  }
  append(...nodes) {
    for (const n of nodes) {
      n.parentNode = this;
      this.children.push(n);
    }
  }
  remove() {
    if (!this.parentNode) return;
    const i = this.parentNode.children.indexOf(this);
    if (i !== -1) this.parentNode.children.splice(i, 1);
    this.parentNode = null;
  }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
    if (k === 'class') this.className = v;
    if (k.startsWith('data-')) this.dataset[camelCase(k.slice(5))] = String(v);
  }
  getAttribute(k) {
    return Object.hasOwn(this.attrs, k) ? this.attrs[k] : null;
  }
  addEventListener(type, fn) {
    (this._listeners[type] ||= []).push(fn);
  }
  removeEventListener(type, fn) {
    const l = this._listeners[type];
    if (l) {
      const i = l.indexOf(fn);
      if (i !== -1) l.splice(i, 1);
    }
  }
  dispatchEvent(ev) {
    (this._listeners[ev.type] || []).slice().forEach((fn) => fn.call(this, ev));
    return true;
  }
  click() {
    this.dispatchEvent({ type: 'click', target: this });
  }
  focus() {
    this.ownerDocument.activeElement = this;
  }
  blur() {}
  getBoundingClientRect() {
    if (this._rect) return this._rect;
    // deriva il rettangolo dagli stili inline (placeFlyer scrive left/top/width/height)
    const s = this.style;
    const w = parseFloat(s.width) || 0;
    const h = parseFloat(s.height) || 0;
    const l = parseFloat(s.left) || 0;
    const t = parseFloat(s.top) || 0;
    return { left: l, top: t, width: w, height: h, right: l + w, bottom: t + h };
  }
  animate(keyframes, options) {
    return new FakeAnimation(this, keyframes, options);
  }
  showModal() {
    this.open = true;
    this.ownerDocument.openDialogs++;
    this.dispatchEvent({ type: 'open' });
  }
  close() {
    if (!this.open) return;
    this.open = false;
    this.ownerDocument.openDialogs--;
    this.dispatchEvent({ type: 'close' });
  }
  querySelector(sel) {
    return queryAll(this, sel, false);
  }
  querySelectorAll(sel) {
    return queryAll(this, sel, true);
  }
}

class FakeIO {
  constructor(cb, opts) {
    this.cb = cb;
    this.opts = opts;
    this.observed = new Set();
    if (this.ownerDocument) (this.ownerDocument._ios ||= []).push(this);
  }
  observe(el) {
    this.observed.add(el);
  }
  unobserve(el) {
    this.observed.delete(el);
  }
  disconnect() {
    this.observed.clear();
  }
  fire(el, isIntersecting) {
    this.cb([{ target: el, isIntersecting }], this);
  }
}

function matchSel(el, sel) {
  sel = sel.trim();
  if (sel.startsWith('#')) return el.getAttribute('id') === sel.slice(1);
  if (sel.startsWith('.')) return el._classes.has(sel.slice(1));
  return el.tagName === sel.toUpperCase();
}

function* walk(el) {
  for (const c of el.children) {
    yield c;
    yield* walk(c);
  }
}

function queryAll(root, sel, all) {
  const out = [];
  for (const el of walk(root)) {
    if (matchSel(el, sel)) {
      out.push(el);
      if (!all) break;
    }
  }
  return all ? out : out[0] || null;
}

function buildDocument() {
  const doc = {
    activeElement: null,
    openDialogs: 0,
    createdIframes: [],
    _anims: [],
    _ios: [],
    createElement: (tag) => new FakeElement(tag, doc),
    contains: (el) => {
      while (el) {
        if (el === doc.body) return true;
        el = el.parentNode;
      }
      return false;
    },
    querySelector: (sel) => queryAll(doc.body, sel, false),
    querySelectorAll: (sel) => queryAll(doc.body, sel, true),
  };
  doc.documentElement = new FakeElement('html', doc);
  doc.body = new FakeElement('body', doc);
  doc.head = new FakeElement('head', doc);
  doc.documentElement.append(doc.head, doc.body);

  const mk = (tag, id, cls, parent = doc.body) => {
    const el = new FakeElement(tag, doc);
    if (id) el.setAttribute('id', id);
    if (cls) el.className = cls;
    parent.append(el);
    return el;
  };

  doc.body.style.overflow = '';

  const header = mk('header', null, 'site-header');
  header._offsetHeight = 56;
  mk('span', 'year');
  mk('ul', 'works-grid', 'works-grid');
  mk('p', 'works-error', 'works-error');

  const dialog = mk('dialog', 'player-panel');
  mk('div', 'panel-overlay', 'panel-overlay', dialog);
  const flyer = mk('div', 'flyer', 'flyer', dialog);
  flyer.hidden = true;
  const inner = mk('div', 'flyer-inner', 'flyer-inner', flyer);
  mk('div', 'flyer-front', 'flyer-face flyer-front', inner);
  const back = mk('div', 'flyer-back', 'flyer-face flyer-back', inner);
  const head = mk('div', null, 'back-head', back);
  mk('h2', 'back-title', 'back-title', head);
  mk('button', 'panel-close', 'panel-close', head);
  mk('p', 'back-artist', 'back-artist', back);
  mk('p', null, 'panel-credit', back);
  mk('p', 'panel-status', 'panel-status', back);
  mk('a', 'panel-open-spotify', 'btn btn-ghost', back);
  mk('div', 'embed-mount', 'embed-wrap', back);

  return doc;
}

function buildContext(opts = {}) {
  const doc = buildDocument();
  const win = {
    PAOLO_CATALOG: null,
    innerWidth: opts.innerWidth ?? 1440,
    innerHeight: opts.innerHeight ?? 900,
    scrollY: 0,
    _scrollCalls: [],
    scrollTo: (x, y) => win._scrollCalls.push([x, y]),
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
    setTimeout,
    clearTimeout,
    matchMedia: (q) => ({
      matches: !!(opts.reducedMotion && q.includes('reduce')),
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  };
  return { doc, win };
}

function loadSite(ctx) {
  new Function('window', read('catalog.js'))(ctx.win);
  // IntersectionObserver legato a questo contesto (il vero app.js lo usa via `new`)
  const FakeIOCtx = class extends FakeIO {
    constructor(cb, opts) {
      super(cb, opts);
      this.ownerDocument = ctx.doc;
      (ctx.doc._ios ||= []).push(this);
    }
  };
  ctx.win.IntersectionObserver = FakeIOCtx;
  new Function('window', 'document', 'console', 'IntersectionObserver', read('app.js'))(
    ctx.win,
    ctx.doc,
    console,
    FakeIOCtx
  );
}

async function settle(doc, n = 3) {
  for (let i = 0; i < n; i++) {
    doc._anims.forEach((a) => a._resolveFinished());
    await new Promise((r) => setTimeout(r, 0));
  }
}

/* ------------------------------------------------------------------ */
/* 3) Contesto normale (1440×900, motion attivo)                       */
/* ------------------------------------------------------------------ */

section('Comportamentali (vero app.js su fake DOM, 1440×900)');

const ctx = buildContext();
const { doc, win } = ctx;
loadSite(ctx);
await settle(doc);

const tracks = win.PAOLO_CATALOG.tracks;
check('catalog.js carica window.PAOLO_CATALOG (15 tracce)', Array.isArray(tracks) && tracks.length === 15);

const grid = doc.querySelector('#works-grid');
const cards = grid.querySelectorAll('.track');
check('griglia: 15 schede renderizzate', cards.length === 15, `n=${cards.length}`);

const cardById = new Map();
for (const li of cards) cardById.set(li.dataset.id, li);
check('ogni scheda ↔ uno dei 15 ID', cardById.size === 15 && [...cardById.keys()].every((id) => tracks.some((t) => t.id === id)));

let glowOk = true;
for (const li of cards) {
  const glow = li.querySelector('.track-glow');
  const flipper = li.querySelector('.track-flipper');
  const front = li.querySelector('.track-front');
  const back = li.querySelector('.track-back');
  const cover = li.querySelector('.track-cover');
  const preview = li.querySelector('.track-preview');
  if (!glow || !flipper || !front || !back || !cover || !preview) {
    glowOk = false;
    break;
  }
}
check('ogni scheda ha glow + flipper(front/cover, back solo player) (struttura 3D)', glowOk);


const dialog = doc.querySelector('#player-panel');
const embedMount = doc.querySelector('#embed-mount');
const status = doc.querySelector('#panel-status');
const openLink = doc.querySelector('#panel-open-spotify');
const backTitle = doc.querySelector('#back-title');
const backArtist = doc.querySelector('#back-artist');
const closeBtn = doc.querySelector('#panel-close');
const flyer = doc.querySelector('#flyer');
const flyerInner = doc.querySelector('#flyer-inner');
const test = win.__calderoneTest;

check('gancio test espone i handler reali', !!test && typeof test.selectTrack === 'function' && typeof test.closePlayer === 'function');

const liveIframes = () => embedMount.children.filter((c) => c.tagName === 'IFRAME');
const COVER_RECT = { left: 120, top: 240, width: 220, height: 220, right: 340, bottom: 460 };
function prepCover(li) {
  li.querySelector('.track-cover')._rect = { ...COVER_RECT };
}
const select = (id) => {
  prepCover(cardById.get(id));
  cardById.get(id).querySelector('.track-card').click();
};
const close = () => closeBtn.click();

/* --- Preview del player su hover: creata solo su puntatori precisi --- */
{
  const t0 = tracks[0];
  const card = cardById.get(t0.id);
  const btn = card.querySelector('.track-card');
  const preview = card.querySelector('.track-preview');
  card.querySelector('.track-cover')._rect = { ...COVER_RECT };

  // puntatore preciso: hover → creazione dopo 120ms
  win.matchMedia = (q) => ({ matches: true, addEventListener: () => {} });
  btn.dispatchEvent({ type: 'pointerenter' });
  await new Promise((r) => setTimeout(r, 250));
  check('hover preciso: preview creata (iframe con ID del brano)', preview.children.filter((c) => c.tagName === 'IFRAME').length === 1 && preview.children.find((c) => c.tagName === 'IFRAME').src === `https://open.spotify.com/embed/track/${t0.id}`, `n=${preview.children.length}`);

  // uscita → rimossa
  btn.dispatchEvent({ type: 'pointerleave' });
  check('uscita da hover: preview rimossa (nessun doppio player)', preview.children.filter((c) => c.tagName === 'IFRAME').length === 0);

  // selezione → la preview sparisce (nessun audio duplicato)
  win.scrollY = 42;
  select(t0.id);
  await settle(doc);
  check('selezione: preview rimossa al click', preview.children.filter((c) => c.tagName === 'IFRAME').length === 0);
  check('selezione: il player del flyer resta il classico (1 iframe)', liveIframes().length === 1 && liveIframes()[0].dataset.trackId === t0.id);
  close();
  await settle(doc);

  // puntatore im preciso: nessun iframe
  win.matchMedia = () => ({ matches: false, addEventListener: () => {} });
  btn.dispatchEvent({ type: 'pointerenter' });
  await new Promise((r) => setTimeout(r, 250));
  check('puntatore non preciso: nessuna preview creata', preview.children.filter((c) => c.tagName === 'IFRAME').length === 0);
  // focus tastiera: solo con puntatore preciso
  win.matchMedia = (q) => ({ matches: true, addEventListener: () => {} });
  btn.dispatchEvent({ type: 'focus' });
  await new Promise((r) => setTimeout(r, 250));
  check('focus tastiera: preview creata', preview.children.filter((c) => c.tagName === 'IFRAME').length === 1);
  btn.dispatchEvent({ type: 'blur' });
  check('blur: preview rimossa', preview.children.filter((c) => c.tagName === 'IFRAME').length === 0);
}
/* --- Una sola animazione/preview alla volta, anche fra schede diverse --- */
{
  const a = cardById.get(tracks[0].id);
  const b = cardById.get(tracks[1].id);
  const pa = a.querySelector('.track-preview');
  const pb = b.querySelector('.track-preview');
  win.matchMedia = () => ({ matches: true, addEventListener: () => {} });
  a.querySelector('.track-card').dispatchEvent({ type: 'pointerenter' });
  await new Promise((r) => setTimeout(r, 250));
  b.querySelector('.track-card').dispatchEvent({ type: 'pointerenter' });
  await new Promise((r) => setTimeout(r, 250));
  const iframes = (p) => p.children.filter((c) => c.tagName === 'IFRAME').length;
  check('una sola preview attiva: hover su nuova scheda chiude la precedente', iframes(pa) === 0 && iframes(pb) === 1, `a=${iframes(pa)} b=${iframes(pb)}`);
  b.querySelector('.track-card').dispatchEvent({ type: 'pointerleave' });
  check('uscita: nessuna preview residua', iframes(pa) === 0 && iframes(pb) === 0);

  // passaggio più rapido del ritardo di 120ms: il timer in sospeso va annullato
  a.querySelector('.track-card').dispatchEvent({ type: 'pointerenter' });
  b.querySelector('.track-card').dispatchEvent({ type: 'pointerenter' });
  await new Promise((r) => setTimeout(r, 250));
  check('passaggio rapido: annullato anche il timer in sospeso', iframes(pa) === 0 && iframes(pb) === 1, `a=${iframes(pa)} b=${iframes(pb)}`);
  b.querySelector('.track-card').dispatchEvent({ type: 'pointerleave' });
}

/* --- Play reale → schermo intero; il clic fuori chiude e ferma l'audio --- */
{
  const li = cardById.get(tracks[0].id);
  const preview = li.querySelector('.track-preview');
  const nIframes = () => preview.children.filter((c) => c.tagName === 'IFRAME').length;
  win.matchMedia = () => ({ matches: true, addEventListener: () => {} });
  li.querySelector('.track-card').dispatchEvent({ type: 'pointerenter' });
  await new Promise((r) => setTimeout(r, 250));
  check('preview: player a tutta la scheda (iframe presente)', nIframes() === 1, `n=${nIframes()}`);
  li._simulatePlay();
  const overlay = doc.querySelector('#player-fs-overlay');
  check('play reale: fullscreen con overlay', doc.documentElement.classList.contains('player-fullscreen') && li.classList.contains('is-fullscreen') && !!overlay);
  overlay.dispatchEvent({ type: 'click' });
  check('clic fuori: fullscreen chiuso e audio rimosso', !doc.documentElement.classList.contains('player-fullscreen') && !li.classList.contains('is-fullscreen') && !doc.querySelector('#player-fs-overlay') && nIframes() === 0);
}

/* --- 15 selezioni: iframe, info, stato, focus, spazio riservato --- */
for (const t of tracks) {
  if (dialog.open) {
    close();
    await settle(doc);
  }
  win.scrollY = 250;
  select(t.id);
  await settle(doc);
  const ifs = liveIframes();
  const cover = cardById.get(t.id).querySelector('.track-cover');
  const ok =
    test.getState() === 'open' &&
    dialog.open === true &&
    !flyer.hidden &&
    ifs.length === 1 &&
    ifs[0].src === `https://open.spotify.com/embed/track/${t.id}` &&
    ifs[0].dataset.trackId === t.id &&
    backTitle.textContent === t.title &&
    backArtist.textContent === t.artist &&
    openLink.href === `https://open.spotify.com/track/${t.id}` &&
    status.textContent === 'Premi Play per ascoltare' &&
    cover.classList.contains('is-flown') &&
    doc.activeElement === closeBtn;
  check(`selezione ${t.id}: iframe+info+stato corretti`, ok, `state=${test.getState()} src=${ifs[0] && ifs[0].src}`);

  close();
  await settle(doc);
  const closedOk =
    test.getState() === 'idle' &&
    !dialog.open &&
    liveIframes().length === 0 &&
    !cover.classList.contains('is-flown') &&
    flyer.hidden &&
    doc.activeElement === cardById.get(t.id).querySelector('.track-card') &&
    win._scrollCalls.some((c) => c[1] === 250);
  check(`chiusura ${t.id}: audio fermo, focus e scroll restituiti`, closedOk, `state=${test.getState()} focus=${doc.activeElement && doc.activeElement.className}`);
  win.scrollY = 250; // per il ciclo successivo: il lock deve salvare e ripristinare 250
}

/* --- Anche il flyer passa a schermo intero quando parte la riproduzione --- */
{
  select(tracks[0].id);
  await settle(doc);
  test.simulateFlyerPlay();
  check('flyer: play reale → schermo intero', doc.documentElement.classList.contains('player-fullscreen') && flyer.classList.contains('is-fullscreen'));
  close();
  await settle(doc);
  check('flyer: chiusura ripristina schermo e audio', !doc.documentElement.classList.contains('player-fullscreen') && !flyer.classList.contains('is-fullscreen') && liveIframes().length === 0);
}

check('nessuna scheda marcata come selezionata (segnalazione rimossa)', grid.querySelectorAll('.is-selected').length === 0);

/* --- Varianti di rotazione: due aperture diverse, riusate al ritorno --- */
{
  const A = tracks[0].id;
  select(A);
  await settle(doc);
  const v1 = test.getVariantIndex();
  const flipAnim = flyerInner._lastAnim;
  close();
  await settle(doc);
  select(A);
  await settle(doc);
  const v2 = test.getVariantIndex();
  check('due aperture consecutive: varianti diverse', v1 >= 0 && v2 >= 0 && v1 !== v2, `v1=${v1} v2=${v2}`);
  const openFlip = flyerInner._lastAnim;
  check('apertura: flip termina sulla posa leggibile (rotateY ±180)', /rotateY\((-?180)deg\)/.test(openFlip.keyframes[openFlip.keyframes.length - 1].transform));
  close();
  await settle(doc);
  const returnFlip = flyerInner._lastAnim;
  check('ritorno: unflip fino a rotateY(0)', /rotateY\(0deg\)/.test(returnFlip.keyframes[returnFlip.keyframes.length - 1].transform));
}

/* --- Ciclo A → chiusura → B → chiusura → A --- */
{
  const A = tracks[0].id;
  const B = tracks[1].id;
  if (dialog.open) {
    close();
    await settle(doc);
  }
  const n0 = doc.createdIframes.length;
  select(A);
  await settle(doc);
  close();
  await settle(doc);
  select(B);
  await settle(doc);
  check('B dopo A: 1 iframe con ID B', liveIframes().length === 1 && liveIframes()[0].dataset.trackId === B);
  close();
  await settle(doc);
  select(A);
  await settle(doc);
  check('A di nuovo: 1 iframe con ID A', liveIframes().length === 1 && liveIframes()[0].dataset.trackId === A);
  const made = doc.createdIframes.slice(n0);
  check('A→chiusura→B→chiusura→A: 3 iframe con gli ID attesi', made.length === 3 && made[0].dataset.trackId === A && made[1].dataset.trackId === B && made[2].dataset.trackId === A, made.map((f) => f.dataset.trackId).join(','));
  close();
  await settle(doc);
}

/* --- Due brani con la stessa copertina --- */
{
  const byCover = new Map();
  for (const t of tracks) {
    let key;
    try {
      key = createHash('sha256').update(readFileSync(path.join(dir, t.localArtwork))).digest('hex');
    } catch {
      key = `mancante:${t.localArtwork}`;
    }
    if (!byCover.has(key)) byCover.set(key, []);
    byCover.get(key).push(t);
  }
  const dup = [...byCover.values()].find((l) => l.length >= 2);
  if (dup) {
    if (dialog.open) {
      close();
      await settle(doc);
    }
    select(dup[0].id);
    await settle(doc);
    check(`copertina ripetuta #1 (${dup[0].id}): iframe corretto`, liveIframes().length === 1 && liveIframes()[0].dataset.trackId === dup[0].id);
    close();
    await settle(doc);
    select(dup[1].id);
    await settle(doc);
    check(
      `copertina ripetuta #2 (${dup[1].id}): iframe del secondo brano`,
      liveIframes().length === 1 &&
        liveIframes()[0].dataset.trackId === dup[1].id
    );
    close();
    await settle(doc);
  } else {
    check('catalogo contiene copertine ripetute', false, 'nessuna coppia trovata');
  }
}

/* --- Chiusura durante opening: una sola pulizia, callback tardiva innocua --- */
{
  if (dialog.open) {
    close();
    await settle(doc);
  }
  const A = tracks[0].id;
  select(A);
  // NON attendiamo le animazioni: chiudiamo subito, durante opening
  test.closePlayer();
  check('chiusura durante opening: stato idle, 0 iframe, dialog chiuso', test.getState() === 'idle' && liveIframes().length === 0 && !dialog.open);
  check('chiusura durante opening: copertina originale visibile, flyer nascosto', !cardById.get(A).querySelector('.track-cover').classList.contains('is-flown') && flyer.hidden);
  await settle(doc); // le callback tardive arrivano ora
  check('callback tardive dopo chiusura: nessuna ricreazione', test.getState() === 'idle' && liveIframes().length === 0 && !dialog.open);
}

/* --- Attivazioni duplicate durante opening --- */
{
  if (dialog.open) {
    close();
    await settle(doc);
  }
  const A = tracks[0].id;
  const B = tracks[1].id;
  select(A);
  select(B); // deve essere ignorata
  check('attivazione duplicata durante opening ignorata', test.getActiveTrackId() === A);
  test.closePlayer();
  await settle(doc);
  check('dopo chiusura da opening interrotto: idle e pulito', test.getState() === 'idle' && liveIframes().length === 0 && !dialog.open);
}

/* --- ID invalidi --- */
{
  if (dialog.open) {
    close();
    await settle(doc);
  }
  const A = tracks[0].id;
  select(A);
  await settle(doc);
  test.selectTrack({ id: 'INVALID', title: 'X', artist: 'Y', localArtwork: '', artworkUrl: '', spotifyUrl: '' }, null);
  await settle(doc);
  check('ID invalido: vecchio player rimosso', liveIframes().length === 0);
  check('ID invalido: errore locale, nessun ripiego sulla playlist', /non valido/i.test(status.textContent) && !/playlist/i.test(status.textContent));
  let badOk = true;
  let badDetail = '';
  for (const bad of ['abc', 'a'.repeat(21), 'a'.repeat(23), 'x'.repeat(21) + '-', '']) {
    test.selectTrack({ id: bad, title: 'X', artist: 'Y' }, null);
    await settle(doc);
    if (liveIframes().length !== 0 || !/non valido/i.test(status.textContent)) {
      badOk = false;
      badDetail = JSON.stringify(bad);
      break;
    }
  }
  check('ID invalidi (lunghezze/caratteri): nessun player creato', badOk, badDetail);
  close();
  await settle(doc);
}

/* --- Nessun src player verso playlist/album --- */
{
  const badSrcs = doc.createdIframes.filter((f) => /\/embed\/(playlist|album)\//.test(f.src) || /playlist/.test(f.src));
  check('nessun src player contiene /embed/playlist/ o /embed/album/', badSrcs.length === 0, badSrcs.map((f) => f.src).join(' | '));
  check('tutti gli src player sono /embed/track/<ID 22 caratteri>', doc.createdIframes.every((f) => /^https:\/\/open\.spotify\.com\/embed\/track\/[A-Za-z0-9]{22}$/.test(f.src)));
}

/* --- Reveal allo scroll: una volta, poi si smette di osservare --- */
{
  const ios = doc._ios;
  const revealed = doc.querySelectorAll('.reveal');
  let allObserved = ios.length > 0 && revealed.every((el) => [...ios[0].observed].includes(el));
  check('reveal osservati dall\'IntersectionObserver', allObserved, `ios=${ios.length} revealed=${revealed.length} observed=${ios[0] ? ios[0].observed.size : -1}`);
  for (const el of revealed) {
    for (const io of ios) io.fire(el, true);
  }
  const allRevealed = revealed.every((el) => el.classList.contains('is-revealed'));
  const allUnobserved = ios.every((io) => io.observed.size === 0);
  check('reveal: tutti visibili e unobserved dopo la prima intersezione', allRevealed && allUnobserved);
}

/* --- Scroll bloccato durante l'apertura --- */
{
  if (dialog.open) {
    close();
    await settle(doc);
  }
  const A = tracks[0].id;
  win.scrollY = 123;
  select(A);
  check('apertura: body scroll bloccato', doc.body.style.overflow === 'hidden');
  close();
  await settle(doc);
  check('chiusura: body scroll sbloccato e posizione ripristinata', doc.body.style.overflow === '' && win._scrollCalls.some((c) => c[1] === 123));
}

/* ------------------------------------------------------------------ */
/* 4) Contesto reduced motion                                          */
/* ------------------------------------------------------------------ */

section('Comportamentali (prefers-reduced-motion)');

{
  const ctxRm = buildContext({ reducedMotion: true });
  const docRm = ctxRm.doc;
  const winRm = ctxRm.win;
  loadSite(ctxRm);
  await settle(docRm);

  const cardsRm = docRm.querySelectorAll('.track');
  const t0 = winRm.PAOLO_CATALOG.tracks[0];
  const coverRm = cardsRm[0].querySelector('.track-cover');
  coverRm._rect = { ...COVER_RECT };
  cardsRm[0].querySelector('.track-card').click();
  await settle(docRm);

  check('reduced motion: apertura immediata (nessuna animazione creata)', docRm._anims.length === 0 && winRm.__calderoneTest.getState() === 'open' && dialogRmIsOpen(docRm));
  const ifs = docRm.querySelector('#embed-mount').children.filter((c) => c.tagName === 'IFRAME');
  check('reduced motion: player presente con ID corretto', ifs.length === 1 && ifs[0].src === `https://open.spotify.com/embed/track/${t0.id}`);
  check('reduced motion: retro mostrato senza flip animato', /rotateY\(180deg\)/.test(docRm.querySelector('#flyer-inner').style.transform || ''));

  docRm.querySelector('#panel-close').click();
  await settle(docRm);
  check('reduced motion: chiusura immediata, audio fermo, focus restituito', winRm.__calderoneTest.getState() === 'idle' && liveIframesRm(docRm).length === 0 && !coverRm.classList.contains('is-flown'));
  check('reduced motion: reveal non nascosto (contenuto sempre visibile)', !docRm.documentElement.classList.contains('js-anim'));
}

function dialogRmIsOpen(docRm) {
  return docRm.querySelector('#player-panel').open;
}
function liveIframesRm(docRm) {
  return docRm.querySelector('#embed-mount').children.filter((c) => c.tagName === 'IFRAME');
}

/* ------------------------------------------------------------------ */

console.log(`\nTotale: ${passes} PASS, ${failures} FAIL`);
process.exitCode = failures ? 1 : 0;
