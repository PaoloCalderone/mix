# REPORT — introduzione, animazioni delle copertine e testi dei servizi

Incarico: `overnight-pi/PROMPT-ANIMAZIONI-INTRO-SERVIZI.md` (testi:
`overnight-pi/TESTI-INTRO-SERVIZI.md`). Questo è lo stato attuale del sito.
Storico: la correzione del player del singolo brano e della griglia a tre colonne
(`overnight-pi/PIANO-PLAYER-GRIGLIA.md`) è già inclusa come base; i report delle
sessioni precedenti (consegna iniziale, revisione del 21 novembre) sono storici.

## Cosa è cambiato

### 1. Prima schermata (introduzione)

- Nuova sezione `#intro` a **tutta la prima schermata**: `min-height: calc(100svh −
  header)` con fallback `vh` (l'altezza dell'header è misurata a runtime e scritta in
  `--header-h`). A 1440×900, 1024×768, 390×844 e 375×667 la schermata mostra
  introduzione senza copertine; lo scroll raggiunge subito il catalogo.
- Contenuti: eyebrow, titolo (con accento giallo su «il tuo suono»), sottotitolo
  «Mixing, mastering e produzione», tre paragrafi, CTA «Esplora i brani» (ancora
  nativa verso `#lavori`) e nota di servizio. **Testi identici** a quelli approvati
  (verificato per frase). Nessun fatto inventato.
- Il catalogo non è più la prima cosa: la griglia parte sotto la piega.

### 2. Copertine: bagliore e flip animato

- **Bagliore**: `.track-glow` dietro la copertina (radial-gradient giallo, sfocato,
  `opacity 0 → 1` al passaggio del puntatore, solo su `hover: hover` + `pointer:
  fine`). È separato dal contenitore che ritaglia (`overflow: hidden` sul box,
  `position: absolute` sulla cover): l'alone si vede intorno, la copertina resta
  intatta. Nessun filtro sull'immagine.
- **Selezione → volo + flip**: la copertina vola dalla sua posizione alla posa
  finale al centro del viewport (WAAPI: left/top/width/height/transform con easing
  calibrato) e l'oggetto compie un **mezzo giro** (rotateY, con rotazioni X/Z
  controllate) rivelando il retro. Sei varianti di posa, riusate al ritorno:
  l'oggetto torna nella posizione **riletta** dalla griglia, senza salti.
- **Spazio riservato**: durante l'animazione la copertina originale resta nel layout
  (`visibility: hidden` via `is-flown`, `aspect-ratio` sul wrapper): nessuna
  copertina si sposta, nessun riordino.
- **Retro**: superficie scura con bordo/luce gialla, titolo + artista (sticky,
  sempre raggiungibili), credito Mixing, link «Apri su Spotify», stato
  «Premi Play per ascoltare», pulsante Chiudi, e l'iframe del brano (352px desktop,
  152px sotto 559px; larghezza utile ≥280px a 320px).
- **Chiusura** (pulsante, Escape, clic fuori): l'iframe è rimosso **subito** (l'audio
  cessa), l'oggetto torna alla griglia, focus restituito alla scheda, scroll
  ripristinato, scroll del body sbloccato. Chiusura durante l'apertura: una sola
  pulizia, senza animazioni residue; attivazioni duplicate ignorate; callback
  tardive neutralizzate da un token di operazione.
- **Reduced motion**: nessuna animazione (apertura/chiusura immediate, retro diretto);
  contenuti e player utilizzabili; reveal sempre visibili.

### 3. Player (nessun cambiamento contrattuale)

Mantiene il comportamento corretto della revisione precedente: un solo iframe
ufficiale `https://open.spotify.com/embed/track/ID` per selezione, creato e rimosso a
ogni apertura/chiusura, mai duplicato; ID validato (22 caratteri alfanumerici);
nessun `/embed/playlist/` o `/embed/album/`; nessun controller API, nessun timer,
nessun avvio automatico. L'unica differenza: l'iframe vive ora sul **retro del
flyer** (contenitore `.embed-wrap` nel dialog) invece che nel vecchio pannello.

### 4. Servizi

I tre blocchi (Mixing, Mastering, Production) usano i **testi approvati**
(verificato per frase), con l'eyebrow «Servizi» e l'introduzione «Tre modi in cui
posso aiutarti». Nessun fatto inventato (nessun plugin, hardware, garanzia o
risultato promesso). Layout 3/2/1 colonne coerente con la griglia.

### 5. Movimento generale

- Reveal allo scroll (IntersectionObserver, una sola volta, poi unobserved) su
  intro, sezioni, card, foto e contatti; gated su `html.js-anim` (senza JS o con
  reduced motion i contenuti sono sempre visibili).
- Durate/easing centralizzate in variabili CSS (`--dur-fast/med/flip`,
  `--ease-out-soft`); hover delle card senza transform (nessun movimento non
  richiesto).
- Accento aggiornato a giallo caldo `#f6d447` (luce, non segnalazione); `:focus-
  visible` coerente.

## File modificati / invariati

**Modificati:** `index.html` (hero, flyer, servizi, `?v=3`), `styles.css` (tema,
hero, glow, flip, embed 352, reduced motion), `app.js` (stato
`idle/opening/open/closing`, volo+flip, varianti, token, reveal, header-height),
`checks.mjs`, `README.md`, questo report, `STATUS.md`.
**Invariati:** `catalog.json`, `catalog.js`, `sync-catalog.mjs`, `assets/`,
modulo contatti (endpoint e campi), social, foto, contenuti.

## Controlli effettivi

`node new-website/checks.mjs` → **95 PASS, 0 FAIL** (exit 0). Include:

- statici: `node --check` su tutti i file JS; `catalog.json` valido; 12 ID distinti;
  `catalog.js == catalog.json`; 15/15 coerenti con la mappa verificata; HTML senza
  `iframe-api/v1`/`onSpotifyIframeApiReady`, con dialog+overlay+flyer, `?v=3`
  coerente, testi hero/servizi presenti, nessun fatto inventato, form e social
  invariati; CSS con accento, glow, griglia 3/2/1, embed 352/152, `[hidden]
  !important`, reveal gated, regole reduced motion, nessuna transform sulle card;
- comportamentali (il **vero** `app.js` eseguito contro un fake DOM, non una copia):
  - 15 selezioni: una sola istanza iframe con `src`/`data-track-id` esatti,
    copertina/titolo/artista/link dello stesso oggetto, stato corretto, focus sul
    Chiudi, copertina originale nascosta ma nello spazio, scheda «Selezionato»;
  - 15 chiusure: stato idle, 0 iframe, dialog chiuso, flyer nascosto, copertina
    visibile, focus e scroll restituiti;
  - due aperture consecutive: varianti diverse; flip di apertura a ±180°, ritorno a 0°;
  - ciclo A→chiusura→B→chiusura→A: 3 iframe con gli ID attesi;
  - due brani a copertina ripetuta: selezioni separate;
  - chiusura durante opening: pulizia singola e immediata, callback tardive innocue;
  - attivazioni duplicate durante opening ignorate;
  - ID invalidi (6 varianti): nessun player, errore locale, nessun ripiego;
  - nessun `src` player contiene `/embed/playlist/` o `/embed/album/`;
  - reveal: osservati, una sola volta, poi unobserved;
  - reduced motion: apertura/chiusura immediate, nessuna animazione, nessun reveal
    nascosto;
- HTTP (server locale Node): tutti i 21 riferimenti locali (6 da HTML + 15 copertine
  da `catalog.js`) rispondono 200 con content-type correti e `?v=3`;
- integrità: SHA-256 di `my-website/index.html` invariato; contenuti di
  `overnight-pi` invariati (hash); `index.html` ben formato (parser).

## Controlli NON ESEGUITI (browser non disponibile)

Non ho installato browser o framework, come richiesto. Da provare in un browser
(realistico, con connessione):

1. **1440×900 / 1024×768 / 390×844 / 375×667**: prima schermata = introduzione,
   senza copertine; CTA visibile; scroll fluido al catalogo; nessuna scrollbar
   orizzontale.
2. **Puntatore**: bagliore dietro la copertina (non un filtro), copertina intatta,
   nessuna card che si sposta.
3. **Selezione**: volo fluido (≈260–320ms), mezzo giro che rivela davvero il retro,
   nessuna doppia immagine, nessun laceramento; il player Spotify mostra il brano
   selezionato (titolo dentro l'embed); Play → suona il brano giusto.
4. **Chiusura** (Escape, pulsante, clic fuori): audio che cessa subito, ritorno
   fluido alla griglia, copertine ferme, focus sulla scheda, scroll ripristinato.
5. **Chiusura durante l'apertura** e **clic rapidi multipli**: nessun doppio
   player, nessun salto.
6. **Due brani a copertina ripetuta**: selezioni e player separati.
7. **Tastiera**: Tab/Invio/Spazio/Escape, focus visibile giallo coerente.
8. **Console**: nessun errore dell'app (eventuali errori di terze parti Spotify
   separati); embed che non si carica → errore locale, resto del sito usabile.
9. **Reduced motion** (simulato nelle impostazioni del browser): apertura/chiusura
   immediate, contenuti e player utilizzabili, nessun movimento.
10. **file://** e **HTTPS (Caddy)**: stesso comportamento.

## Limiti dichiarati

- **Clic Play necessario**: il visitatore può dover premere Play; non garantiamo
  autoplay né ascolto integrale (il pannello lo dichiara).
- Su `file://` l'embed Spotify può comportarsi diversamente che su HTTPS.
- L'identità ID/titolo/copertina non è una prova di ascolto.
- La verifica del fake DOM non dimostra layout, fluidità, gesture o audio: restano
  i controlli browser sopra.

## Pubblicazione con Caddy

File pubblici: `index.html`, `app.js`, `styles.css`, `catalog.js`, `assets/`.
Copiarli **insieme** (il player è legato alla struttura del dialog e alle classi
CSS): versioni miste non funzionano. Suffisso `?v=3` coerente; dopo la copia,
ricaricamento completo. Nessuna configurazione Caddy applicata (documentazione nel
README).
