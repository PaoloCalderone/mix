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

  /* ---------- Testi: italiano (index.html) o inglese (en.html) ---------- */
  const T =
    rootEl.lang === 'en'
      ? {
          catalogError: 'The catalogue is not available. You can listen to the mixes on Spotify, from the links below.',
          noCover: 'Cover not available',
          listen: 'Play the track',
          pressPlay: 'Press Play to listen',
          badTrack: 'Invalid track: the player cannot be opened.',
          sending: 'Sending…',
          notSent: 'Not sent. Check your connection and try again: your text is still here.',
          playBg: 'Play background animation',
          pauseBg: 'Pause background animation',
        }
      : {
          catalogError: 'Il catalogo non è disponibile. Puoi ascoltare i mix su Spotify, dai link qui sotto.',
          noCover: 'Copertina non disponibile',
          listen: 'Ascolta il brano',
          pressPlay: 'Premi Play per ascoltare',
          badTrack: 'Brano non valido: impossibile aprire il player.',
          sending: 'Invio in corso…',
          notSent: 'Invio non riuscito: controlla la connessione e riprova. Il testo è ancora qui.',
          playBg: 'Avvia lo sfondo animato',
          pauseBg: 'Ferma lo sfondo animato',
        };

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

  /* ---------- Spotify: nessuna richiesta prima di un clic ---------- */
  // Il player salva cookie: si attiva caricando la playlist o aprendo un brano.
  // Vale per la pagina aperta, non viene memorizzato.
  let spotifyAllowed = false;
  const playlistLoad = $('#playlist-load');
  if (playlistLoad) {
    playlistLoad.addEventListener('click', () => {
      spotifyAllowed = true;
      const f = document.createElement('iframe');
      f.title = 'Spotify Mix — Mixed by Paolino';
      f.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
      f.src = playlistLoad.dataset.src;
      $('#playlist-gate').replaceWith(f);
      f.focus();
    });
  }

  /* ---------- Servizi: il link preseleziona il servizio nel modulo ---------- */
  const serviceField = $('#f-servizio');
  window.addEventListener('click', (e) => {
    const link = e.target && e.target.closest && e.target.closest('[data-service]');
    if (link && serviceField) serviceField.value = link.dataset.service;
  });

  /* ---------- Modulo contatti: invio senza lasciare la pagina ---------- */
  const contactForm = $('#contact-form');
  if (contactForm) {
    const formStatus = $('#form-status');
    const submit = contactForm.querySelector('button[type="submit"]');
    let sending = false;
    const say = (text, isError) => {
      formStatus.classList.toggle('is-error', isError);
      formStatus.textContent = text;
    };
    contactForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (sending) return;
      sending = true;
      submit.setAttribute('aria-disabled', 'true');
      say(T.sending, false);
      try {
        const res = await fetch(contactForm.action, {
          method: 'POST',
          headers: { accept: 'application/json' },
          body: new FormData(contactForm),
        });
        const data = await res.json();
        say(data.message, !data.ok);
        if (data.ok) contactForm.reset();
      } catch {
        say(T.notSent, true);
      }
      sending = false;
      submit.removeAttribute('aria-disabled');
    });
  }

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
        worksError.textContent = T.catalogError;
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
    fallback.innerHTML = NOTE_SVG + '<span>' + T.noCover + '</span>';

    img.addEventListener('error', () => {
      if (!img.dataset.retried && spotifyAllowed) {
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
    btn.setAttribute('aria-label', `${track.title} ${track.artist} ${T.listen}`);

    // Contenitore 3D: la rotazione avviene solo sulle due facce
    const flipper = document.createElement('span');
    flipper.className = 'track-flipper';

    // fronte: copertina intera (decorativa)
    const front = document.createElement('span');
    front.className = 'track-face track-front';
    front.setAttribute('aria-hidden', 'true');
    front.append(makeCover(track));

    // retro: invito all'ascolto; dopo il primo clic, anteprima del player Spotify
    const back = document.createElement('span');
    back.className = 'track-face track-back';
    back.setAttribute('aria-hidden', 'true');

    const preview = document.createElement('span');
    preview.className = 'track-preview';
    preview.setAttribute('inert', ''); // solo visiva: mai nell'ordine di Tab
    const invite = document.createElement('span');
    invite.className = 'track-invite';
    for (const [cls, text] of [
      ['invite-title', track.title],
      ['invite-artist', track.artist],
      ['invite-cta', T.listen],
    ]) {
      const line = document.createElement('span');
      line.className = cls;
      line.textContent = text + ' '; // lo spazio separa le righe per la sintesi vocale
      invite.append(line);
    }
    back.append(invite);
    back.append(preview);

    flipper.append(front, back);
    btn.append(flipper);

    // Solo su puntatori precisi: il player riempie la scheda in verticale.
    let previewIframe = null;
    let previewTimer = null;
    const previewAllowed = () => {
      try {
        return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
      } catch {
        return false;
      }
    };

    const createPreview = () => {
      if (previewIframe || !spotifyAllowed || !previewAllowed()) return;
      clearActivePreview(); // chiude l'eventuale preview (o timer) di un'altra scheda
      activePreviewCleanup = removePreview; // anche se il timer è ancora in sospeso
      previewTimer = setTimeout(() => {
        if (previewIframe) return;
        if (!previewAllowed()) return;
        if (activePreviewCleanup !== removePreview) return;
        const f = document.createElement('iframe');
        f.src = EMBED_TRACK_BASE + track.id;
        f.title = `Player Spotify: ${track.title} — ${track.artist}`;
        f.loading = 'eager';
        f.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
        f.tabIndex = -1;
        // Spotify disegna il player alto 352px: lo si scala alla scheda, senza bande.
        const side = btn.clientWidth;
        if (side) f.style.transform = `scale(${side / PREVIEW_SIZE})`;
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
      if (previewIframe) {
        previewIframe.remove();
        previewIframe = null;
      }
    };

    btn.addEventListener('pointerenter', createPreview);
    btn.addEventListener('pointerleave', removePreview);
    // se la selezione apre il player, la preview esce subito (niente doppio audio)
    btn._cleanupPreview = removePreview;

    // Ogni scheda cattura il PROPRIO oggetto track: mai un indice globale condiviso.
    btn.addEventListener('click', () => selectTrack(track, btn));

    // Titolo e artista leggibili senza hover; per gli screen reader li dice già il pulsante.
    const caption = document.createElement('span');
    caption.className = 'track-caption';
    caption.setAttribute('aria-hidden', 'true');
    const capTitle = document.createElement('span');
    capTitle.className = 'track-title';
    capTitle.textContent = track.title;
    const capArtist = document.createElement('span');
    capArtist.className = 'track-artist';
    capArtist.textContent = track.artist;
    caption.append(capTitle, capArtist);

    li.append(glow, btn, caption);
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
      // nessun margine negativo: il footer, a fine pagina, non lo supererebbe mai
      { threshold: 0.12 }
    );
    rootEl.querySelectorAll('.reveal').forEach((el) => io.observe(el));
  }

  /* ---------- Player: flyer con flip ---------- */

  const TRACK_ID_RE = /^[A-Za-z0-9]{22}$/;
  const TRACK_BASE = 'https://open.spotify.com/track/';
  const EMBED_TRACK_BASE = 'https://open.spotify.com/embed/track/';
  const PREVIEW_SIZE = 352;
  const PANEL_BAR = 50; // barra con Chiudi (48px) + bordi del pannello
  const FLIP_MS = 680;
  const EASE = 'cubic-bezier(0.45, 0, 0.25, 1)';

  const dialog = $('#player-panel');
  const overlay = $('#panel-overlay');
  const flyer = $('#flyer');
  const flyerInner = $('#flyer-inner');
  const flyerFront = $('#flyer-front');
  const flyerBack = $('#flyer-back');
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
  let activeVariant = null; // variante dell'apertura corrente (riusata al ritorno)
  let activeAnims = []; // tutte le animazioni attive (vanno annullate in un colpo)
  let opToken = 0; // le callback di animazioni annullate diventano innocue
  let savedScrollY = 0;
  let bodyOverflow = '';
  let touchLock = false;
  let finishing = false;

  function isValidTrackId(id) {
    return typeof id === 'string' && TRACK_ID_RE.test(id);
  }

  function removePlayerIframe() {
    if (activeIframe) {
      activeIframe.remove(); // interrompe l'audio
      activeIframe = null;
    }
  }

  function createPlayerIframe(track) {
    removePlayerIframe(); // un solo iframe alla volta
    if (!embedMount) return null;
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
      if (!img.dataset.retried && spotifyAllowed) {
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

  function rectFrame(r) {
    return { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' };
  }

  function computeFinalRect() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = Math.max(8, Math.round(vw * 0.025));
    // Spotify disegna il player solo a 352, 232 o 152px: il pannello usa la
    // misura più alta che entra nello schermo, senza bande vuote.
    const width = Math.max(0, Math.min(760, vw - margin * 2));
    const room = vh - margin * 2 - PANEL_BAR;
    const height = PANEL_BAR + (room >= 352 ? 352 : room >= 232 ? 232 : 152);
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
    if (e.touches && e.touches.length > 1) return; // lo zoom a due dita resta possibile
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
    if (state === 'open') {
      finishClose(true); // pulizia sincrona, poi nuova selezione
    }
    spotifyAllowed = true; // aprire un brano è la richiesta esplicita del player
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
    if (flyerBack) flyerBack.classList.toggle('is-error', !valid);
    if (valid) {
      createPlayerIframe(track);
      // L'iframe caricato non prova che l'audio stia suonando: lo diciamo.
      setBackInfo(track, T.pressPlay);
    } else {
      removePlayerIframe();
      setBackInfo(track, T.badTrack);
    }

    const finalRect = computeFinalRect();
    // Il player ha subito la misura finale: non si ridisegna durante il volo.
    if (flyer) flyer.style.setProperty('--panel-w', finalRect.width + 'px');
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

    // Volo: dal rettangolo della copertina a quello del pannello, senza salti.
    const flight = runAnim(flyer, [rectFrame(startRect), rectFrame(finalRect)], {
      duration: FLIP_MS,
      easing: EASE,
      fill: 'forwards',
    });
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
        placeFlyer(computeFinalRect()); // lo schermo può essere cambiato durante il volo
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
    const token = opToken;

    const flight = runAnim(flyer, [rectFrame(startRect), rectFrame(targetRect)], {
      duration: FLIP_MS,
      easing: EASE,
      fill: 'forwards',
    });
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

  /* Finestra ridimensionata o telefono ruotato: il pannello resta centrato. */
  window.addEventListener('resize', () => {
    if (state !== 'open' || !flyer) return;
    const r = computeFinalRect();
    flyer.style.setProperty('--panel-w', r.width + 'px');
    placeFlyer(r);
  });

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
    let clock = 0; // secondi di animazione: si ferma con la pausa, senza salti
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
      if (draw) draw();
    };

    window.addEventListener('resize', sizeWave);

    window.addEventListener(
      'pointermove',
      (e) => {
        pointer.x = e.clientX;
        pointer.y = e.clientY;
        pointer.active = true;
      },
      { passive: true }
    );

    draw = () => {
      const t = clock;
      ctx.clearRect(0, 0, w, h);

      const step = Math.max(6, w / 240);
      const radius = 270;
      const lime = [201, 242, 79];
      const intensities = [0.12, 0.26, 0.07, 0.18];
      // Le linee coprono 1.6 schermate di scorrimento: le pagine più lunghe rallentano,
      // così lo sfondo arriva fino al footer.
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - h);
      const scrollShift = (window.scrollY / maxScroll) * Math.min((maxScroll / h) * 0.55, 1.6);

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

    const toggle = $('#motion-toggle');
    // Scelta voluta: lo sfondo parte animato come su home, anche con «Riduci
    // movimento». Il pulsante lo ferma.
    let paused = false;
    let rafId = 0;
    let last = 0;

    const loop = (now) => {
      rafId = 0;
      if (paused || document.hidden) return;
      clock += Math.min((now - last) / 1000, 0.05);
      last = now;
      draw();
      rafId = requestAnimationFrame(loop);
    };

    const syncWave = () => {
      if (toggle) {
        toggle.hidden = false;
        toggle.setAttribute('aria-label', paused ? T.playBg : T.pauseBg);
        toggle.innerHTML = paused
          ? '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>'
          : '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="currentColor"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>';
      }
      if (!rafId && !paused && !document.hidden) {
        last = performance.now();
        rafId = requestAnimationFrame(loop);
      }
    };

    if (toggle) {
      toggle.addEventListener('click', () => {
        paused = !paused;
        syncWave();
      });
    }
    document.addEventListener('visibilitychange', () => syncWave());
    syncWave();
  }

  /* --- Avvio --- */
  initGrid();
})();
