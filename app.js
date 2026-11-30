/* Paolo Calderone — app.js
   Griglia lavori + player del singolo brano con flip animato.

   Ogni selezione: la copertina lascia la griglia (spazio riservato, originale
   nascosto), vola al centro del viewport e si gira mostrando il retro, dove
   vive un iframe ufficiale https://open.spotify.com/embed/track/ID.
   Chiusura (Chiudi / Escape / overlay): l'iframe è rimosso subito (audio fermo),
   la copertina torna alla posizione misurata di nuovo, focus e scroll tornano.

   Stato: idle | opening | open | closing, con token di operazione che rende
   innocue le callback di animazioni annullate. Nessuna libreria: Web Animations
   API nativa con timeout di sicurezza. */

(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const rootEl = document.documentElement;
  rootEl.classList.add('js');

  /* ---------- Preferenze di movimento ---------- */

  let reducedMotion = false;
  try {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion = mq.matches;
    const onMq = (e) => {
      reducedMotion = e.matches;
    };
    if (mq.addEventListener) mq.addEventListener('change', onMq);
    else if (mq.addListener) mq.addListener(onMq);
  } catch {
    reducedMotion = false;
  }

  /* ---------- Spotify IFrame API: serve per sapere quando il brano parte ---------- */

  let spotifyApi = null;
  let spotifyApiPromise = null;

  function loadSpotifyApi() {
    if (spotifyApi) return Promise.resolve(spotifyApi);
    if (!spotifyApiPromise) {
      spotifyApiPromise = new Promise((resolve) => {
        const previous = window.onSpotifyIframeApiReady;
        window.onSpotifyIframeApiReady = (API) => {
          spotifyApi = API;
          if (typeof previous === 'function') previous(API);
          resolve(API);
        };
        const script = document.createElement('script');
        script.src = 'https://open.spotify.com/embed/iframe-api/v1';
        script.async = true;
        if (document.head && document.head.append) document.head.append(script);
        else resolve(null); // ambienti senza head (test): si usa l'iframe diretto
      });
    }
    return spotifyApiPromise;
  }
  loadSpotifyApi();

  /* Player API: oggetto sincrono riempito dal callback di createController.
     Se l'API non è disponibile si ricade sull'iframe diretto. */
  function createApiPlayer(container, track, onPlay) {
    if (!spotifyApi || typeof spotifyApi.createController !== 'function') return null;
    const player = {
      frame: null,
      controller: null,
      dead: false,
      destroy() {
        this.dead = true;
        if (this.controller) {
          try {
            this.controller.destroy();
          } catch {
            /* noop */
          }
        }
      },
    };
    try {
      spotifyApi.createController(
        container,
        {
          uri: 'spotify:track:' + track.id,
          width: Math.max(280, Math.round(container.clientWidth || 320)),
          height: Math.max(240, Math.round(container.clientHeight || 240)),
        },
        (controller) => {
          if (!controller) return;
          if (player.dead) {
            try {
              controller.destroy();
            } catch {
              /* noop */
            }
            return;
          }
          player.controller = controller;
          player.frame = container.querySelector('iframe');
          if (player.frame) {
            player.frame.loading = 'eager';
            player.frame.setAttribute('allow', 'autoplay; fullscreen; encrypted-media; picture-in-picture');
          }
          const started = () => {
            if (!player.dead) onPlay();
          };
          controller.addListener('playback_started', started);
          controller.addListener('playback_update', (data) => {
            if (data && data.isPaused === false) started();
          });
        }
      );
    } catch {
      return null;
    }
    return player;
  }

  /* ---------- Schermo intero: un solo player alla volta ---------- */

  let fsPlayer = null;
  let fsOverlay = null;

  function onFullscreenKey(e) {
    if (e.key === 'Escape') exitFullscreen();
  }

  function exitFullscreen() {
    if (!fsPlayer) return;
    const current = fsPlayer;
    fsPlayer = null; // prima di chiamare stop, per evitare ricorsioni
    window.removeEventListener('keydown', onFullscreenKey);
    if (fsOverlay) {
      fsOverlay.remove();
      fsOverlay = null;
    }
    current.target.classList.remove('is-fullscreen');
    rootEl.classList.remove('player-fullscreen');
    if (current.prevOverflow !== undefined) document.body.style.overflow = current.prevOverflow;
    if (current.stop) current.stop();
  }

  function promoteToFullscreen(target, stop, kind) {
    if (fsPlayer) return; // una sola riproduzione a schermo intero
    const overlay = document.createElement('div');
    overlay.setAttribute('id', 'player-fs-overlay');
    overlay.className = 'player-fs-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    document.body.append(overlay);
    fsOverlay = overlay;
    fsPlayer = {
      target,
      stop,
      kind,
      prevOverflow: kind === 'preview' ? document.body.style.overflow : undefined,
    };
    target.classList.add('is-fullscreen');
    rootEl.classList.add('player-fullscreen');
    if (kind === 'preview') document.body.style.overflow = 'hidden';
    overlay.addEventListener('click', exitFullscreen);
    window.addEventListener('keydown', onFullscreenKey);
  }

  /* ---------- Altezza header reale → --header-h (per la hero) ---------- */

  const header = $('.site-header');
  function syncHeaderHeight() {
    if (header && header.offsetHeight) {
      rootEl.style.setProperty('--header-h', header.offsetHeight + 'px');
    }
  }
  syncHeaderHeight();
  window.addEventListener('resize', syncHeaderHeight);

  /* ---------- Footer: anno corrente ---------- */
  const yearEl = $('#year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  /* ---------- Icone ---------- */
  const NOTE_SVG =
    '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" fill="currentColor"><path d="M9 18.5A2.5 2.5 0 1 1 6.5 16c.2 0 .4 0 .6.1V7a1 1 0 0 1 .7-1l8-2A1 1 0 0 1 17 5v11a2.5 2.5 0 1 1-2.5-2.5c.2 0 .4 0 .6.1V8.2l-7 1.8v8.5Z"/></svg>';

  /* ---------- Catalogo → griglia ---------- */
  const grid = $('#works-grid');
  const worksError = $('#works-error');
  const tracks = new Map(); // id -> track

  /* Una sola animazione/preview di player alla volta: quando una scheda ne
     crea una, chiude quella aperta su un'altra scheda. */
  let activePreviewCleanup = null;
  function clearActivePreview() {
    if (!activePreviewCleanup) return;
    if (fsPlayer && fsPlayer.kind === 'preview') exitFullscreen();
    const cleanup = activePreviewCleanup;
    activePreviewCleanup = null;
    cleanup();
  }

  async function loadCatalog() {
    try {
      const data = window.PAOLO_CATALOG;
      if (!data) throw new Error('catalog.js non caricato');
      if (!Array.isArray(data.tracks) || data.tracks.length === 0) {
        throw new Error('catalogo vuoto');
      }
      return data;
    } catch (err) {
      console.warn('Catalogo non caricato:', err);
      if (worksError) {
        worksError.hidden = false;
        worksError.textContent =
          'Il catalogo non è disponibile. Puoi ascoltare i mix dalla playlist Spotify nei contatti.';
      }
      return null;
    }
  }

  function makeCover(track) {
    // copertina: contenitore che ritaglia l'immagine (interi, senza filtri)
    const cover = document.createElement('span');
    cover.className = 'track-cover';

    const img = document.createElement('img');
    img.src = track.localArtwork;
    img.alt = '';
    img.width = 640;
    img.height = 640;
    img.loading = 'lazy';
    img.decoding = 'async';

    const fallback = document.createElement('span');
    fallback.className = 'cover-fallback';
    fallback.hidden = true;
    fallback.innerHTML = NOTE_SVG + '<span>Copertina non disponibile</span>';

    img.addEventListener('error', () => {
      if (!img.dataset.retried) {
        img.dataset.retried = '1';
        img.src = track.artworkUrl; // fonte remota come fallback
      } else {
        img.hidden = true;
        fallback.hidden = false;
      }
    });

    cover.append(img, fallback);
    return cover;
  }

  function makeCard(track) {
    const li = document.createElement('li');
    li.className = 'track';
    li.dataset.id = track.id;

    // bagliore dietro la scheda: elemento separato dalla rotazione 3D
    const glow = document.createElement('span');
    glow.className = 'track-glow';
    glow.setAttribute('aria-hidden', 'true');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'track-card';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-controls', 'player-panel');
    btn.setAttribute('aria-label', `Ascolta «${track.title}» di ${track.artist}`);

    // Contenitore 3D: la rotazione avviene solo sulle due facce
    const flipper = document.createElement('span');
    flipper.className = 'track-flipper';

    // fronte: copertina intera (decorativa)
    const front = document.createElement('span');
    front.className = 'track-face track-front';
    front.setAttribute('aria-hidden', 'true');
    front.append(makeCover(track));

    // retro: solo il player Spotify, a tutta la dimensione della scheda
    const back = document.createElement('span');
    back.className = 'track-face track-back';
    back.setAttribute('aria-hidden', 'true');

    const preview = document.createElement('span');
    preview.className = 'track-preview';
    back.append(preview);

    flipper.append(front, back);
    btn.append(flipper);

    // Solo su puntatori precisi: il player riempie la scheda in verticale.
    let previewIframe = null;
    let previewPlayer = null; // controller dell'API, quando disponibile
    let previewTimer = null;
    const previewAllowed = () => {
      try {
        return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
      } catch {
        return false;
      }
    };

    const createPreview = () => {
      if (previewIframe || previewPlayer || !previewAllowed()) return;
      clearActivePreview(); // chiude l'eventuale preview (o timer) di un'altra scheda
      activePreviewCleanup = removePreview; // anche se il timer è ancora in sospeso
      previewTimer = setTimeout(() => {
        if (previewIframe || previewPlayer) return;
        if (!previewAllowed()) return;
        if (activePreviewCleanup !== removePreview) return;

        // API ufficiale: intercetta il Play reale e apre la finestra grande.
        previewPlayer = createApiPlayer(preview, track, () => {
          promoteToFullscreen(li, removePreview, 'preview');
        });
        if (previewPlayer) {
          // Se l'API non produce un iframe in tempo, ricado sull'iframe diretto
          // (niente schermo nero sul retro della copertina).
          const apiPlayer = previewPlayer;
          setTimeout(() => {
            if (apiPlayer.dead || previewPlayer !== apiPlayer) return;
            if (previewIframe) return;
            const frame = apiPlayer.frame || preview.querySelector('iframe');
            if (frame) {
              previewIframe = frame;
              return;
            }
            apiPlayer.destroy();
            if (previewPlayer === apiPlayer) previewPlayer = null;
            const f = document.createElement('iframe');
            f.src = EMBED_TRACK_BASE + track.id;
            f.title = `Player Spotify: ${track.title} — ${track.artist}`;
            f.loading = 'eager';
            f.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
            f.style.width = '100%';
            f.style.height = '100%';
            preview.append(f);
            previewIframe = f;
          }, 400);
          return;
        }

        // Fallback senza API: iframe diretto a tutta la scheda.
        const f = document.createElement('iframe');
        f.src = EMBED_TRACK_BASE + track.id;
        f.title = `Player Spotify: ${track.title} — ${track.artist}`;
        f.loading = 'eager';
        f.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
        f.style.width = '100%';
        f.style.height = '100%';
        preview.append(f);
        previewIframe = f;
      }, 120);
    };

    const removePreview = () => {
      if (activePreviewCleanup === removePreview) activePreviewCleanup = null;
      if (previewTimer) {
        clearTimeout(previewTimer);
        previewTimer = null;
      }
      if (previewPlayer) {
        previewPlayer.destroy();
        previewPlayer = null;
      }
      if (previewIframe) {
        previewIframe.remove();
        previewIframe = null;
      }
    };

    btn.addEventListener('pointerenter', createPreview);
    btn.addEventListener('focus', createPreview);
    btn.addEventListener('pointerleave', removePreview);
    btn.addEventListener('blur', removePreview);
    // se la selezione apre il player, la preview esce subito (niente doppio audio)
    btn._cleanupPreview = removePreview;
    // gancio per i test: stesso percorso dell'evento playback_started dell'API
    li._simulatePlay = () => promoteToFullscreen(li, removePreview, 'preview');

    // Ogni scheda cattura il PROPRIO oggetto track: mai un indice globale condiviso.
    btn.addEventListener('click', () => selectTrack(track, btn));

    li.append(glow, btn);
    return li;
  }

  async function initGrid() {
    const catalog = await loadCatalog();
    if (!catalog) return;
    catalog.tracks.forEach((track, i) => {
      tracks.set(track.id, track);
      if (!grid) return;
      const card = makeCard(track);
      card.classList.add('reveal');
      card.style.setProperty('--reveal-delay', String((i % 3) * 70) + 'ms');
      grid.append(card);
    });
    observeReveals();
  }

  /* ---------- Ingressi allo scroll (una volta, poi si smette di osservare) ---------- */

  function observeReveals() {
    if (reducedMotion) return;
    if (!('IntersectionObserver' in window)) return; // il contenuto resta visibile
    rootEl.classList.add('js-anim');
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-revealed');
          io.unobserve(entry.target);
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }
    );
    rootEl.querySelectorAll('.reveal').forEach((el) => io.observe(el));
  }

  /* ---------- Player: flyer con flip ---------- */

  const TRACK_ID_RE = /^[A-Za-z0-9]{22}$/;
  const TRACK_BASE = 'https://open.spotify.com/track/';
  const EMBED_TRACK_BASE = 'https://open.spotify.com/embed/track/';
  const FLIP_MS = 680;
  const EASE = 'cubic-bezier(0.45, 0, 0.25, 1)';

  const dialog = $('#player-panel');
  const overlay = $('#panel-overlay');
  const flyer = $('#flyer');
  const flyerInner = $('#flyer-inner');
  const flyerFront = $('#flyer-front');
  const backTitle = $('#back-title');
  const backArtist = $('#back-artist');
  const closeBtn = $('#panel-close');
  const statusEl = $('#panel-status');
  const openLink = $('#panel-open-spotify');
  const embedMount = $('#embed-mount');

  // Piccolo insieme di varianti coerenti: verso del mezzo giro, modesta
  // inclinazione iniziale su X/Z, ampiezza contenuta. Tutte terminano nella
  // stessa posa centrata e leggibile.
  const VARIANTS = [
    { ry: 180, rx: 0, rz: 0, amp: 1.1 },
    { ry: -180, rx: 0, rz: 0, amp: 1.1 },
    { ry: 180, rx: 8, rz: 0, amp: 1.16 },
    { ry: -180, rx: -8, rz: 0, amp: 1.16 },
    { ry: 180, rx: 0, rz: 5, amp: 1.13 },
    { ry: -180, rx: 0, rz: -5, amp: 1.13 },
  ];
  let lastVariantIndex = -1;

  let state = 'idle'; // idle | opening | open | closing
  let activeTrack = null;
  let activeTrigger = null; // scheda da cui proviene la selezione
  let activeCover = null; // .track-cover nella griglia (nascosta durante il volo)
  let activeIframe = null;
  let activeApiPlayer = null; // controller API del flyer, quando disponibile
  let activeVariant = null; // variante dell'apertura corrente (riusata al ritorno)
  let activeAnims = []; // tutte le animazioni attive (vanno annullate in un colpo)
  let opToken = 0; // le callback di animazioni annullate diventano innocue
  let savedScrollY = 0;
  let bodyOverflow = '';
  let touchLock = false;
  let finishing = false;

  function isNarrow() {
    return window.innerWidth < 560;
  }

  function isValidTrackId(id) {
    return typeof id === 'string' && TRACK_ID_RE.test(id);
  }

  function removePlayerIframe() {
    if (activeApiPlayer) {
      activeApiPlayer.destroy(); // interrompe l'audio
      activeApiPlayer = null;
    }
    if (activeIframe) {
      activeIframe.remove(); // interrompe l'audio (fallback senza API)
      activeIframe = null;
    }
  }

  function createPlayerIframe(track) {
    removePlayerIframe(); // un solo player alla volta
    if (!embedMount) return null;

    // Con l'API il Play reale apre lo schermo intero senza perdere l'audio.
    activeApiPlayer = createApiPlayer(embedMount, track, () => {
      promoteToFullscreen(flyer, closePlayer, 'flyer');
    });
    if (activeApiPlayer) {
      const apiPlayer = activeApiPlayer;
      setTimeout(() => {
        if (apiPlayer.dead || activeApiPlayer !== apiPlayer) return;
        // se non è arrivato nessun iframe, ricado sull'iframe diretto
        if (embedMount.children.filter((c) => c.tagName === 'IFRAME').length === 0) {
          apiPlayer.destroy();
          if (activeApiPlayer === apiPlayer) activeApiPlayer = null;
          const f = document.createElement('iframe');
          f.src = EMBED_TRACK_BASE + track.id;
          f.title = `Player Spotify: ${track.title} — ${track.artist}`;
          f.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
          f.loading = 'eager';
          f.dataset.trackId = track.id;
          f.setAttribute('width', '100%');
          f.setAttribute('height', '100%');
          embedMount.append(f);
          activeIframe = f;
        }
      }, 400);
      return null;
    }

    const f = document.createElement('iframe');
    f.src = EMBED_TRACK_BASE + track.id;
    f.title = `Player Spotify: ${track.title} — ${track.artist}`;
    f.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
    f.loading = 'eager';
    f.dataset.trackId = track.id;
    f.setAttribute('width', '100%');
    f.setAttribute('height', '100%');
    embedMount.append(f);
    activeIframe = f;
    return f;
  }

  function setBackInfo(track, statusText) {
    if (backTitle) backTitle.textContent = track.title;
    if (backArtist) backArtist.textContent = track.artist;
    if (openLink) openLink.href = TRACK_BASE + track.id;
    if (statusEl) statusEl.textContent = statusText;
  }

  function setFlyerFront(track) {
    if (!flyerFront) return;
    flyerFront.innerHTML = '';
    const img = document.createElement('img');
    img.src = track.localArtwork;
    img.alt = '';
    img.width = 640;
    img.height = 640;
    img.decoding = 'async';
    img.addEventListener('error', () => {
      if (!img.dataset.retried) {
        img.dataset.retried = '1';
        img.src = track.artworkUrl;
      } else {
        img.hidden = true; // superficie neutra scura
      }
    });
    flyerFront.append(img);
  }

  function placeFlyer(rect) {
    if (!flyer) return;
    flyer.style.left = rect.left + 'px';
    flyer.style.top = rect.top + 'px';
    flyer.style.width = rect.width + 'px';
    flyer.style.height = rect.height + 'px';
  }

  function computeFinalRect() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = Math.max(8, Math.round(vw * 0.025));
    // Rettangolo orizzontale: il player occupa tutta la finestra del flyer e
    // resta leggibile (≥ 304×240 sui telefoni, 760×~470 su desktop).
    const width = Math.max(0, Math.min(760, vw - margin * 2));
    const height = Math.max(0, Math.min(520, vh - margin * 2, Math.max(240, Math.round(width * 0.62))));
    return {
      left: (vw - width) / 2,
      top: (vh - height) / 2,
      width,
      height,
    };
  }

  function pickVariant() {
    let i = Math.floor(Math.random() * VARIANTS.length);
    while (VARIANTS.length > 1 && i === lastVariantIndex) {
      i = Math.floor(Math.random() * VARIANTS.length);
    }
    lastVariantIndex = i;
    return VARIANTS[i];
  }

  /* Promise che si risolve a fine animazione, con timeout di sicurezza:
     nessuna attesa indefinita di eventi del provider. */
  function animDone(anim) {
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve();
        }
      };
      const timer = setTimeout(done, FLIP_MS + 500);
      try {
        Promise.resolve(anim && anim.finished).then(done, done);
      } catch {
        done();
      }
    });
  }

  function runAnim(el, keyframes, options) {
    try {
      const a = el.animate(keyframes, options);
      activeAnims.push(a);
      return a;
    } catch {
      return null;
    }
  }

  function cancelCurrentAnims() {
    for (const a of activeAnims) {
      try {
        a.cancel();
      } catch {
        /* già annullata */
      }
    }
    activeAnims = [];
  }

  function lockBodyScroll() {
    if (!document.body) return;
    bodyOverflow = document.body.style.overflow || '';
    document.body.style.overflow = 'hidden';
    savedScrollY = window.scrollY || 0;
    if (!touchLock) {
      touchLock = true;
      document.body.addEventListener('touchmove', onTouchMoveLocked, { passive: false });
    }
  }

  function onTouchMoveLocked(e) {
    if (state === 'opening' || state === 'open' || state === 'closing') {
      e.preventDefault(); // niente interazione col fondo
    }
  }

  function unlockBodyScroll() {
    if (document.body) document.body.style.overflow = bodyOverflow;
    bodyOverflow = '';
    if (touchLock) {
      touchLock = false;
      document.body.removeEventListener('touchmove', onTouchMoveLocked);
    }
    try {
      window.scrollTo(0, savedScrollY); // ripristina la posizione esatta
    } catch {
      /* alcuni ambienti non lo supportano */
    }
  }

  /* ---------- Selezione ---------- */

  function selectTrack(track, trigger) {
    if (state === 'opening' || state === 'closing') return; // attivazioni duplicate
    exitFullscreen(); // una nuova selezione chiude sempre lo schermo intero
    if (state === 'open') {
      finishClose(true); // pulizia sincrona, poi nuova selezione
    }
    // il flyer è sempre l'unica animazione attiva: nessuna preview di alcuna scheda
    clearActivePreview();

    const token = ++opToken;
    activeTrack = track;
    activeTrigger = trigger || null;
    activeVariant = null;

    const valid = isValidTrackId(track.id);

    // Misura il rettangolo della copertina e riservane lo spazio.
    const coverEl = activeTrigger ? activeTrigger.querySelector('.track-cover') : null;
    activeCover = coverEl || null;
    const startRect = coverEl ? coverEl.getBoundingClientRect() : null;
    if (activeCover) activeCover.classList.add('is-flown');

    setFlyerFront(track);
    if (valid) {
      createPlayerIframe(track);
      // L'iframe caricato non prova che l'audio stia suonando: lo diciamo.
      setBackInfo(track, 'Premi Play per ascoltare');
    } else {
      removePlayerIframe();
      setBackInfo(track, 'Brano non valido: impossibile aprire il player.');
    }

    const finalRect = computeFinalRect();
    if (flyer) {
      flyer.hidden = false;
      placeFlyer(startRect && startRect.width > 0 ? startRect : finalRect);
      flyer.style.transform = 'none';
    }
    if (flyerInner) flyerInner.style.transform = 'rotateX(0deg) rotateY(0deg) rotateZ(0deg)';

    if (dialog) {
      lockBodyScroll();
      if (!dialog.open) dialog.showModal();
      if (closeBtn) closeBtn.focus(); // disponibile anche durante il flip
    }

    state = 'opening';

    const canAnimate =
      !reducedMotion &&
      !!flyer &&
      !!flyerInner &&
      typeof flyer.animate === 'function' &&
      startRect &&
      startRect.width > 0;

    if (!canAnimate) {
      // reduced motion / WAAPI assente / rettangolo non disponibile:
      // posa finale immediata, nessun movimento 3D.
      if (flyer) {
        placeFlyer(finalRect);
        flyer.style.transform = 'none';
      }
      if (flyerInner) flyerInner.style.transform = 'rotateY(180deg)';
      state = 'open';
      return;
    }

    const v = pickVariant();
    activeVariant = v;

    const cx = startRect.left + startRect.width / 2;
    const cy = startRect.top + startRect.height / 2;
    const dx = finalRect.left + finalRect.width / 2 - cx;
    const dy = finalRect.top + finalRect.height / 2 - cy;
    const scale = finalRect.width / startRect.width;

    // Volo: solo translate/scale sul contenitore.
    const flight = runAnim(
      flyer,
      [
        { transform: 'translate(0px, 0px) scale(1)' },
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
      ],
      { duration: FLIP_MS, easing: EASE, fill: 'forwards' }
    );
    // Mezzo giro: solo rotazioni sull'elemento interno.
    const flip = runAnim(
      flyerInner,
      [
        { transform: 'rotateX(0deg) rotateY(0deg) rotateZ(0deg)' },
        { transform: `rotateX(${v.rx}deg) rotateY(${v.ry * 0.45}deg) rotateZ(${v.rz}deg)` },
        { transform: `rotateX(${v.rx * 0.5}deg) rotateY(${v.ry * 0.8}deg) rotateZ(${v.rz * 0.5}deg)` },
        { transform: `rotateX(0deg) rotateY(${v.ry * v.amp}deg) rotateZ(0deg)` },
        { transform: `rotateX(0deg) rotateY(${v.ry}deg) rotateZ(0deg)` },
      ],
      { duration: FLIP_MS, easing: EASE, fill: 'forwards' }
    );

    Promise.all([animDone(flight), animDone(flip)]).then(() => {
      if (token !== opToken || state !== 'opening') return; // callback tardiva
      cancelCurrentAnims();
      if (flyer) {
        placeFlyer(finalRect);
        flyer.style.transform = 'none';
      }
      if (flyerInner) flyerInner.style.transform = `rotateX(0deg) rotateY(${v.ry}deg) rotateZ(0deg)`;
      state = 'open';
    });
  }

  /* ---------- Chiusura ---------- */

  function closePlayer() {
    if (state === 'idle') return;
    const fromOpening = state === 'opening';
    opToken++;
    state = 'closing';

    // L'audio si interrompe subito, senza attendere il ritorno animato.
    removePlayerIframe();

    if (fromOpening) {
      // Apertura in corso: la cancella e pulisce subito, senza ritorno animato.
      finishClose(true);
      return;
    }

    const canAnimate =
      !reducedMotion &&
      !!flyer &&
      !!flyerInner &&
      typeof flyer.animate === 'function' &&
      !!activeVariant &&
      !!activeCover;

    if (!canAnimate) {
      finishClose(true);
      return;
    }

    // Rimisura: resize, orientamento o contenuti potrebbero aver cambiato il layout.
    const targetRect = activeCover.getBoundingClientRect();
    const startRect = flyer.getBoundingClientRect();
    if (!targetRect || targetRect.width <= 0 || !startRect || startRect.width <= 0) {
      finishClose(true);
      return;
    }

    const v = activeVariant;
    const cx = startRect.left + startRect.width / 2;
    const cy = startRect.top + startRect.height / 2;
    const dx = targetRect.left + targetRect.width / 2 - cx;
    const dy = targetRect.top + targetRect.height / 2 - cy;
    const scale = targetRect.width / startRect.width;
    const token = opToken;

    const flight = runAnim(
      flyer,
      [
        { transform: 'translate(0px, 0px) scale(1)' },
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
      ],
      { duration: FLIP_MS, easing: EASE, fill: 'forwards' }
    );
    // Il ritorno riusa la variante dell'apertura corrente.
    const flip = runAnim(
      flyerInner,
      [
        { transform: `rotateX(0deg) rotateY(${v.ry}deg) rotateZ(0deg)` },
        { transform: `rotateX(${v.rx * 0.5}deg) rotateY(${v.ry * 0.6}deg) rotateZ(${v.rz * 0.5}deg)` },
        { transform: 'rotateX(0deg) rotateY(0deg) rotateZ(0deg)' },
      ],
      { duration: FLIP_MS, easing: EASE, fill: 'forwards' }
    );

    Promise.all([animDone(flight), animDone(flip)]).then(() => {
      if (token !== opToken) return; // callback tardiva
      finishClose(false);
    });
  }

  function finishClose(immediate) {
    exitFullscreen(); // se era a schermo intero, overlay e classe vengono via
    cancelCurrentAnims();
    removePlayerIframe(); // idempotente: nessuna istanza residua

    if (flyer) {
      if (immediate) flyer.style.transform = 'none';
      flyer.hidden = true;
      flyer.style.left = '';
      flyer.style.top = '';
      flyer.style.width = '';
      flyer.style.height = '';
    }
    if (flyerInner) flyerInner.style.transform = '';

    // L'originale torna visibile nello spazio riservato: niente buchi.
    if (activeCover) activeCover.classList.remove('is-flown');

    finishing = true;
    if (dialog && dialog.open) dialog.close();
    finishing = false;

    unlockBodyScroll();

    if (activeTrigger && document.contains(activeTrigger)) {
      activeTrigger.focus();
    }

    activeTrack = null;
    activeTrigger = null;
    activeCover = null;
    activeIframe = null;
    activeVariant = null;
    state = 'idle';
  }

  /* Chiudi: pulsante, overlay esterno, Escape (chiusura nativa del dialog). */
  if (closeBtn) closeBtn.addEventListener('click', closePlayer);
  if (overlay) overlay.addEventListener('click', closePlayer);
  if (dialog) {
    dialog.addEventListener('close', () => {
      if (finishing || state === 'idle') return;
      opToken++;
      state = 'closing';
      removePlayerIframe();
      finishClose(true);
    });
  }

  /* Gancio di test: permette al controllo automatizzato (checks.mjs)
     di guidare i handler reali senza ricopiare l'implementazione. */
  window.__calderoneTest = {
    selectTrack,
    closePlayer,
    getState: () => state,
    getActiveTrackId: () => (activeTrack ? activeTrack.id : null),
    getVariantIndex: () => (activeVariant ? VARIANTS.indexOf(activeVariant) : -1),
    getIframes: () => (embedMount ? embedMount.children.filter((c) => c.tagName === 'IFRAME') : []),
    getFlyer: () => flyer,
    simulateFlyerPlay: () => promoteToFullscreen(flyer, closePlayer, 'flyer'),
    variants: VARIANTS,
  };

  /* ---------- Linee di fondo (canvas, identiche a home) ---------- */

  const waveCanvas = $('.bg-wave');

  if (waveCanvas && waveCanvas.getContext) {
    const ctx = waveCanvas.getContext('2d');
    let w = 0;
    let h = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pointer = { x: 0, y: 0, active: false };
    const start = performance.now();
    let draw;

    const rows = 32;
    const linePositions = [];
    const rawGaps = [];
    let rawTotal = 0;
    let seed = 20261130;
    const span = 2.9;

    for (let i = 0; i < rows - 1; i++) {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      const depth = i / (rows - 2);
      const raw = (0.25 + (seed / 4294967296) * 1.9) * (1 + depth * 0.3);
      rawGaps.push(raw);
      rawTotal += raw;
    }

    const minGap = 0.055;
    const extra = span - minGap * (rows - 1);
    let lineY = -0.25;

    linePositions.push(lineY);

    for (let i = 0; i < rawGaps.length; i++) {
      lineY += minGap + (rawGaps[i] / rawTotal) * extra;
      linePositions.push(lineY);
    }

    const sizeWave = () => {
      const rect = waveCanvas.getBoundingClientRect();
      w = rect.width;
      h = rect.height;
      waveCanvas.width = Math.round(w * dpr);
      waveCanvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (draw) draw(performance.now());
    };

    window.addEventListener('resize', sizeWave);

    window.addEventListener(
      'pointermove',
      (e) => {
        pointer.x = e.clientX;
        pointer.y = e.clientY;
        pointer.active = true;

        if (reducedMotion && draw) draw(performance.now());
      },
      { passive: true }
    );

    draw = (now) => {
      const t = (now - start) / 1000;
      ctx.clearRect(0, 0, w, h);

      const step = Math.max(6, w / 240);
      const radius = 270;
      const lime = [201, 242, 79];
      const intensities = [0.12, 0.26, 0.07, 0.18];
      const scrollShift = (window.scrollY / h) * 0.55;

      for (let r = 0; r < rows; r++) {
        const pos = linePositions[r] - scrollShift;

        if (pos < -0.08 || pos > 1.08) continue;

        const drift = Math.sin(t * (0.16 + r * 0.012) + r * 1.7) * (10 + r * 0.5);
        const baseY = h * pos + drift;
        const amp = 4 + (r % 4) * 1.6;
        const freq = 4 + (r % 5) * 1.3;
        const baseAlpha = intensities[r % intensities.length];
        let rowInfluence = 0;

        ctx.beginPath();

        for (let x = 0; x <= w; x += step) {
          const nx = x / w;
          const phase = t * (0.28 + r * 0.035);
          const wave =
            Math.sin(nx * freq + phase) * amp +
            Math.sin(nx * freq * 3.1 - phase * 0.7) * amp * 0.35;

          let dist = radius;
          let influence = 0;

          if (pointer.active) {
            const dx = x - pointer.x;
            const dy = baseY - pointer.y;
            dist = Math.sqrt(dx * dx + dy * dy);

            if (dist < radius) {
              influence = Math.pow(1 - dist / radius, 2);

              if (influence > rowInfluence) rowInfluence = influence;
            }
          }

          const y =
            baseY +
            wave * (1 + influence * 3.4) +
            influence * Math.sin(dist * 0.03 - t * 2.2) * 7;

          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        const alpha = Math.min(baseAlpha * (1 + rowInfluence * 2.2), 0.55);
        ctx.strokeStyle = 'rgba(' + lime[0] + ',' + lime[1] + ',' + lime[2] + ',' + alpha.toFixed(3) + ')';
        ctx.lineWidth = baseAlpha >= 0.18 ? 1.2 : 1;

        if (baseAlpha >= 0.18) {
          ctx.shadowColor = 'rgba(' + lime[0] + ',' + lime[1] + ',' + lime[2] + ',0.35)';
          ctx.shadowBlur = 10 + rowInfluence * 12;
        } else {
          ctx.shadowBlur = 0;
        }

        ctx.stroke();
      }

      ctx.shadowBlur = 0;
    };

    sizeWave();

    const loop = (now) => {
      draw(now);
      requestAnimationFrame(loop);
    };

    requestAnimationFrame(loop);
  }

  /* --- Avvio --- */
  initGrid();
})();
