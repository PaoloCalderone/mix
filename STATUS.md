# STATUS — sito Paolo Calderone

## Stato attuale (30 dicembre 2026)

- Modulo contatti spostato da FormSubmit (dominio sospeso) a un Worker Cloudflare.
- Spotify caricato solo dopo un clic; privacy IT/EN versione 1.1.
- Corretti: footer invisibile, overlay e volo del player, Tab nelle anteprime nascoste,
  ridimensionamento con player aperto, contrasto e link del modulo.
- Pausa dello sfondo animato, titoli sotto le copertine, nuovi testi dei servizi. `?v=18`.

## Stato precedente (30 novembre 2026)

- Player affidabile con iframe diretto `/embed/track/ID` (nessuna API): il retro della
  copertina e del flyer mostrano solo il player, che riempie tutta l'area (inclusa
  l'altezza della scheda). La finestra più grande si apre al clic sulla copertina.
  `?v=15`.
- Flyer: retro con **solo il player Spotify** a tutta la finestra rettangolare
  (senza titolo/artista/credito/stato/link; resta un piccolo pulsante Chiudi),
  rettangolo orizzontale calcolato per restare leggibile; preview delle card senza
  meta e **una sola animazione alla volta** (nuova preview chiude la precedente,
  il click chiude tutte). Playlist mobile a tutta larghezza e almeno 380px alta.
  Il blu di Spotify non è personalizzabile (iframe cross-origin).
- Sfondo e tipografia allineati a `home/`: `--bg: #0a0a09`, `--bg-alt: #121211`,
  `--text: #efece3`; font locali Archivo / Instrument Serif / IBM Plex Mono in
  `assets/fonts/`, con preload in `index.html`.
- Linee di fondo animate portate da `home/`: `<canvas class="bg-wave">`, CSS
  (`position: fixed`, maschera sfumata) e loop JS con lo stesso colore
  `rgba(201, 242, 79, …)` e la stessa reazione al puntatore.
- Sezione **Studio** rimossa del tutto: link nella nav, sezione HTML, regole CSS,
  gestione di `.reveal-img` in `app.js`, controlli in `checks.mjs` e le tre foto in
  `assets/photos/` (cancellate anche dal repository GitHub).
- Verifica: `node checks.mjs` → **137 PASS, 0 FAIL**.

Le note qui sotto sono lo storico delle sessioni precedenti.

Sessione: overnight-pi. Direttiva: PROMPT.md, SPEC.md, content.json, CHECKLIST.md.

| Fase | Descrizione | Stato |
|---|---|---|
| 1 | Inventario: input, copertine, foto, tooling | FATTI |
| 2 | Versione completa: struttura, catalogo, griglia, player, servizi, studio, contatti | FATTI |
| 3 | Qualità visiva: tipografia, spazi, mobile, stati, tastiera | FATTI |
| 4 | Verifica: CHECKLIST (statica; browser non disponibile) | FATTI |
| 5 | Consegna: README, REPORT, STATUS finale | FATTI |

## Note fase 1 (inventario)

- `new-website/` trovata vuota: si parte da zero, nessuna ripresa di lavoro precedente.
- SHA-256 `my-website/index.html` = `4cb83e63…8302` → corrisponde a content.json. OK.
- Catalogo: 12 tracce, 12 ID unici, 12 `localArtwork` (15 JPEG disponibili in `assets/covers/`, JPEG 640×640). OK.
- Foto studio: 3 file presenti in `paolocalderone_00/img/` (6000×4000). Da ottimizzare in `assets/photos/`, originali intatti.
- Tooling: node v26.8.1, python3 3.15.0, sips disponibili. Browser di test NON disponibile (Orca = runtime agenti, non test browser) → controlli 6–11 della CHECKLIST dichiarati NON ESEGUITI, verifiche statiche.
- Documentazione Spotify iFrame API consultata (1 fetch, 20 s): `script src=https://open.spotify.com/embed/iframe-api/v1 async` + `window.onSpotifyIframeApiReady(IFrameAPI)` + `IFrameAPI.createController(element, {uri,width,height}, cb)` + `loadEntity/play/pause/destroy` + eventi `ready`, `playback_started`, `playback_update`.
- Decisione: player = API iFrame ufficiale (percorso primario) con fallback automatico a iframe `open.spotify.com/embed/track/ID` se l'API non risponde; pannello in `<dialog>`.

## File creati (fase 2)

- `index.html` — struttura completa: header, intro compatta, griglia lavori, servizi, studio (poi rimosso), contatti (FormSubmit identico all'originale), footer, `<dialog>` player, bootstrap API Spotify in `<head>`.
- `styles.css` — direzione SPEC: carbone/avorio/verde acido, griglia 4/3/2, stati hover/selezione/riproduzione, focus visibile, `prefers-reduced-motion`.
- `app.js` — rendering catalogo, selezione per ID, player unico (iFrame API + fallback iframe), dialog con focus/Escape, stati onesti.
- `catalog.json` — 12 tracce da `overnight-pi/catalog.json`, `localArtwork` rimappato in `assets/covers/`.
- `assets/covers/` — 15 JPEG 640×640 copiati da `overnight-pi/covers/`.
- `assets/photos/` — 3 foto ottimizzate (1600px, q80) da `paolocalderone_00/img/`, originali intatti (directory poi rimossa).
- `STATUS.md` — questo file.

## Note fase 3

- Race condition API script async vs `app.js` eliminata: callback definito in `<head>`, app.js legge il flag/evento.
- `embed-wrap` non può più causare overflow sotto i 320px (`min-width: min(280px, 100%)`).
- HTML verificato ben formato (parser), JS `node --check`, JSON valido.
- Confronto evento `playback_started`↔brano corrente fatto per ID Spotify (robusto a variazioni di formato URI).

## Esito fase 4 (CHECKLIST)

- 1–5: PASS (statici, evidenze in REPORT.md).
- 6–11: NON ESEGUITO — nessun browser di test disponibile; non installato nulla.
- Server locale `python3 -m http.server 4173`: tutte le risorse servite con HTTP 200 (smoke test, poi fermato).

## Esito fase 5

- `README.md` (avvio in un comando) e `REPORT.md` (PASS / NON ESEGUITO, fallback, da provare al mattino) scritti.
- Sito pronto per l'uso locale. Nessun deploy, nessun invio del modulo, nessun file fuori da `new-website/` modificato.
- **Stato finale: FASE FINALE COMPLETATA.**
# Revisione successiva

Avvio Python non richiesto: catalog.js ora evita fetch per l'apertura locale e
README descrive il servizio statico con Caddy. Il brief aggiornato è
`overnight-pi/REVISIONE.md`: proseguire da quello per design e player, senza
considerare la revisione visiva già completata. Vedere l'aggiornamento in REPORT.

# Incarico PIANO-PLAYER-GRIGLIA (21 novembre)

COMPLETATO (vedi sezione dedicata qui sotto).

# Incarico ANIMAZIONI-INTRO-SERVIZI (22 novembre)

| Fase | Descrizione | Stato |
|---|---|---|
| 1 | Intro full-viewport (100svh − header misurato) + testi allegati + CTA «Esplora i brani» | FATTI |
| 2 | Giallo #f6d447 accento unico; glow dietro copertina (hover, pointer fine, senza layout shift) | FATTI |
| 3 | Click → flyer (fixed, volo left/top/size) + flip 3D fronte/retro; player /embed/track/ID sul retro; WAAPI + token | FATTI |
| 4 | Stato idle/opening/open/closing; chiusura = iframe rimosso subito + unflip + ritorno su rect rimisurato; 6 varianti ≠ precedente | FATTI |
| 5 | Servizi: nuovi testi (2 paragrafi) dall'allegato, senza fatti inventati | FATTI |
| 6 | Motion: variabili durate/easing, reveal IO una-volta (poi unobserved), reduced-motion senza flight/flip | FATTI |
| 7 | checks.mjs aggiornato (lifecycle, stato, varianti, reduced motion) + ?v=3 | FATTI — 95 PASS, 0 FAIL |
| 8 | README / REPORT / STATUS | FATTI |

- Player: conservata la scelta dell'iframe diretto del singolo brano; nessuna
  implementazione parallela. L'iframe vive ora sul retro del flyer (352px desktop,
  152px ≤559px; ≥280px utili a 320px).
- Tracce, copertine, endpoint, campi form, social: invariati (verificato).
- Controlli: `node checks.mjs` → 95 PASS, 0 FAIL; HTTP 21/21 riferimenti locali;
  integrità input (hash) e HTML ben formato verificati.
- **Stato finale: incarico completato; da provare in browser (checklist in REPORT.md).**

## PIANO-PLAYER-GRIGLIA (storico)

| Fase | Descrizione | Stato |
|---|---|---|
| 1 | Percorso dati: catalog.js ↔ mappa verificata, handler per oggetto, link /track/ID | FATTI — nessuna discrepanza, dati invariati |
| 2 | Player deterministico: un iframe /embed/track/ID per selezione; API controller rimosso | FATTI |
| 3 | Griglia: 3 colonne minmax(0,1fr) (2 ≤959px, 1 ≤559px), copertine uguali | FATTI |
| 4 | Verifiche: checks.mjs (56 PASS 0 FAIL); browser NON ESEGUITO | FATTI |
| 5 | Consegna: README, REPORT, STATUS, suffisso ?v=2 | FATTI |

- Player: bootstrap `onSpotifyIframeApiReady` + script `iframe-api/v1` rimossi da
  index.html; da app.js rimossi controller, ready promise, pendingSelect, timer,
  resume, listener. Ogni selezione: validazione ID (22 alfanumerici) → rimozione
  iframe precedente → info da textContent/href → nuovo iframe `data-track-id` →
  dialog. Chiusura: iframe rimosso, focus restituito. Stato onesto: «Premi Play nel
  player Spotify» / scheda «Selezionato». ID invalido: errore locale, nessuna playlist.
- Griglia: `repeat(3, minmax(0,1fr))` + `align-items:start`; `min-width:0` su
  track/card/meta; aspect-ratio sul wrapper; `object-fit: contain`; nessuna
  transform; media query modificate (959/559), non sovrascritte.
- `checks.mjs` nuovo: fake DOM minimale che esegue il vero app.js; 56 PASS 0 FAIL.
- index.html: `?v=2` su styles.css/catalog.js/app.js (cache busting coerente).
- catalog.json/catalog.js/sync-catalog.mjs/assets invariati; my-website e input del
  piano invariati; nessun deploy, nessun invio del modulo.
- **Stato finale: incarico completato; da provare in browser (vedi REPORT).**

