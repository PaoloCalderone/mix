# Sito portfolio — Paolo Calderone

Sito statico (HTML + CSS + JavaScript nativi, nessun framework) con:

- **introduzione a tutta la prima schermata** (100svh − header, con fallback vh):
  ruolo, proposta, CTA «Esplora i brani» verso il catalogo;
- **catalogo di 15 mix** in griglia sempre a **tre colonne** (anche da smartphone e a
  tutte le altezze di schermo): copertine quadrate intere, bagliore verde acido che
  le illumina al passaggio del puntatore, rotazione 3D identica a quella delle card
  «Latest music» di kevingrainger.co.uk (fronte 0 → 180, retro −180 → 0, .6s,
  prospettiva 1000px), che rivela la preview del player sul retro;
- **servizi** (Mixing, Mastering, Production) con i testi approvati;
- contatti (modulo su Cloudflare Worker) e footer. La sezione studio e le sue immagini
  sono state rimosse dal sito e dal repository.

Tema: sfondo e tipografia identici a home.paolinosound.com: fondo `#0a0a09`
(sezioni alternate `#121211`), testo `#efece3`, accento verde acido `#c9f24f`
(luce, non segnalazione; `--accent-dim` `rgba(201, 242, 79, 0.16)`, hover
`#d8ff66`, testo su accento `#101208`). Stesso canvas di home con 32 linee verdi
acidhe in movimento, fisso dietro le sezioni e sensibile al puntatore. Font
locali: Archivo per i testi, Instrument Serif per l'accento del titolo, IBM Plex
Mono per etichette e note.

## Apertura locale

Apri `index.html` con il browser, anche con doppio clic. Il catalogo è caricato da
`catalog.js`, senza fetch: per vedere la griglia non serve avviare un server locale.
Spotify richiede comunque una connessione a Internet e può offrire esperienze diverse
su `file://` e sul dominio HTTPS di produzione.

## Pubblicazione (GitHub + Cloudflare)

Un push su `main` di `PaoloCalderone/mix` avvia la build di Cloudflare, che esegue
`npx wrangler deploy` e pubblica il Worker `mix` su mix.paolinosound.com.

- `wrangler.jsonc`: configurazione del Worker, dei file statici e dell'invio email.
- `.assetsignore`: file del repository che non vanno online (report, controlli, Worker).
- `worker/contact.js`: riceve il modulo su `POST /api/contatti` e lo inoltra per email
  tramite Cloudflare Email Routing, dal mittente `contact@paolinosound.com`.
- Il destinatario è nel secret `CONTACT_TO`, fuori dal repository, e deve essere un
  indirizzo verificato in Email Routing: `npx wrangler secret put CONTACT_TO`.

Prova locale completa del modulo: crea `.dev.vars` con `CONTACT_TO=test@example.com`,
poi `npx wrangler dev`. In locale nessuna email viene spedita. Aprendo `index.html`
con doppio clic il sito si vede, ma il modulo non può inviare.

Gli URL locali usano il suffisso di versione `?v=20` (coerente su CSS e script) per
invalidare la cache: quando pubblichi una nuova versione del sito, incrementalo in modo
uniforme in `index.html` e fai un ricaricamento completo. Per questa versione è
importante copiare insieme `index.html`, `styles.css` e `app.js` (il player è ora
legato alla struttura del dialog e alle classi CSS). Nessun timestamp casuale a ogni
caricamento, nessun service worker.

## Struttura

```
index.html      Pagina unica: header, intro, spotify mix (playlist), lavori, servizi, contatti, social, footer, dialog player (flyer)
styles.css      Tema di home (sfondo #0a0a09, font Archivo/Serif/Mono), griglia sempre 3 colonne, glow, flip 3D, reduced motion
app.js          Rendering catalogo, animazioni (volo/flip), player, accessibilità
catalog.js      Dati pronti per il browser, incluso per l'apertura file://
catalog.json    12 tracce (ID, titolo, artista, URI/URL Spotify, copertina locale/remota)
sync-catalog.mjs Aggiorna catalog.js dopo una modifica al JSON sorgente
checks.mjs      Controllo ripetibile completo (node checks.mjs)
assets/covers/  15 copertine JPEG 640×640 (da overnight-pi/covers)
assets/fonts/   8 file woff2 (Archivo, Instrument Serif, IBM Plex Mono) da home.paolinosound.com
```

Per aggiornare i brani modifica `catalog.json`, poi esegui una volta
`node new-website/sync-catalog.mjs` dalla cartella del progetto. Pubblica anche
`catalog.js` aggiornato. Questo passaggio serve soltanto quando cambia il catalogo;
il sito già pronto funziona senza Node e senza Python.

## Player e animazioni

- Ogni copertina si illumina al passaggio del puntatore (bagliore dietro la
  copertina, non un filtro sull'immagine) e, alla selezione, **vola al centro** e
  compie un mezzo giro: sul retro c'è **solo il player Spotify**, che occupa tutta
  la finestra rettangolare del flyer, ridimensionato per restare leggibile con tutti
  i controlli cliccabili. L'unico elemento non-Spotify è il piccolo pulsante Chiudi.
- Il player è sempre l'iframe ufficiale del **singolo brano**
  `https://open.spotify.com/embed/track/ID`, creato a ogni selezione e rimosso a ogni
  chiusura (mai duplicato; l'audio precedente cessa). Nessun avvio automatico, nessun
  `/embed/playlist/`.
- Al clic su una copertina vola al centro e si gira: sul retro c'è **solo il player
  Spotify**, che occupa tutta la finestra rettangolare del flyer, ridimensionato per
  restare leggibile con tutti i controlli cliccabili. L'unico elemento non-Spotify è
  il piccolo pulsante Chiudi. La scheda mostra solo il player (a tutta altezza) al
  passaggio del puntatore; una sola preview alla volta.
- L'ID Spotify (validato come stringa di 22 caratteri alfanumerici) determina iframe,
  link «Apri su Spotify», copertina, titolo e artista del pannello: cambiare
  copertina cambia davvero l'entità caricata.
- La copertina originale **mantiene il suo spazio** nella griglia (nascosta, non
  rimossa): nessuna copertina si sposta durante l'animazione.
- Le varianti di rotazione (6 pose) sono controllate e riusate al ritorno: l'oggetto
  torna nella posizione riletta, senza salti.
- **Una sola animazione alla volta**: se passi da una scheda all'altra, la preview
  precedente viene chiusa prima di crearne un'altra; cliccando, tutte le preview
  spariscono e resta solo il flyer. Nessuna animazione sovrapposta.
- Chiusura (pulsante, Escape, clic fuori): iframe rimosso subito, ritorno alla
  griglia, focus restituito alla scheda, scroll ripristinato.
- Il visitatore deve premere **Play** nei controlli Spotify: non garantiamo autoplay
  né ascolto integrale. Premendo Play il player sale a schermo intero.
- ID non valido: errore locale nel pannello, nessun player, nessun ripiego.
- `prefers-reduced-motion`: nessuna animazione (apertura/chiusura immediate);
  contenuti e player pienamente utilizzabili.
- Il colore dell'interfaccia di Spotify è deciso da Spotify: l'iframe è cross-origin
  e non può essere ricolorato dal CSS del sito (resta quindi il suo blu).

## Griglia

- **Tre** copertine per riga, tutte uguali e quadrate (`repeat(3, minmax(0, 1fr))`),
  a tutte le risoluzioni e su ogni altezza di schermo, incluse le schermate degli
  smartphone: gap che si accorcia (14px ≤959px, 9px ≤559px) e testo che si riduce
  con clamp.
- Artisti lunghi troncano dentro la scheda senza allargare la colonna; le copertine
  restano intere (`object-fit: contain`), senza ritaglio, filtri o scritte.

## Sezione Spotify Mix

- Sezione dedicata intitolata **Spotify Mix**, subito prima di «Lavori»: contiene la
  playlist «Mixed by Paolino» (`https://open.spotify.com/playlist/44DcriEfc8xLOe1DLFdzKX`)
  embedded in `https://open.spotify.com/embed/playlist/44DcriEfc8xLOe1DLFdzKX`
  (380px desktop, 760px di larghezza massima; sotto 559px va a tutta larghezza e
  almeno 380px di altezza, così la lista riempie l'area invece di lasciare vuoto).

## Flip delle card

- Ogni scheda di «Lavori» ruota **esattamente come** le card «Latest music» di
  kevingrainger.co.uk: `perspective: 1000px`, facce `backface-visibility: hidden` con
  `transition: 0.6s`, fronte `rotateY(0 → 180deg)` e retro `rotateY(−180 → 0)` al
  passaggio del puntatore (e al focus tastiera).
- Il fronte mostra la copertina; il retro mostra **solo il player Spotify del brano**
  (iframe `open.spotify.com/embed/track/ID` creato all'hover e rimosso alla soglia),
  a tutta la dimensione della scheda. Su touch non viene creato. Viene creata sempre
  **una sola preview alla volta**: passando a un'altra scheda la precedente si chiude.
  Al click si apre il player completo nel flyer (tutte le preview spariscono subito).
- Il bagliore resta dietro la scheda (separato dalla rotazione 3D) e compare solo con
  hover preciso (`(hover: hover) and (pointer: fine)`).
- Al click, la copertina originale vola al centro e rivela il player del brano sul
  retro (segnalazione in `dialog`), come da design esistente.

## Controlli ripetibili

```bash
cd /Users/paolo/Documents/AI/website/new-website
node checks.mjs
```

Verifica sintassi, coerenza dei 12 ID (catalog.json ↔ catalog.js ↔ mappa verificata),
struttura hero/flip/servizi, regole griglia e movimento, e il ciclo di vita completo
(selezione → volo → flip → iframe corretto, chiusura → ritorno e pulizia, varianti,
chiusura durante l'apertura, ID invalidi, reveal, reduced motion) eseguendo il vero
`app.js` contro un fake DOM. Non sostituisce un browser: layout, fluidità, audio e
console vanno provati in un browser (vedi REPORT.md).

## Note

- Le copertine si caricano dal locale; in caso di errore mostrano una
  superficie neutra (l'URL Spotify remoto solo dopo che il visitatore ha attivato Spotify). Le immagini sotto la prima schermata sono lazy.
- Il modulo contatti invia al Worker del sito, che non salva i messaggi: massimo 5 invii
  al minuto per IP e campo trappola contro i bot.
- I testi di intro e servizi sono quelli approvati in `overnight-pi/TESTI-INTRO-SERVIZI.md`;
  nessun fatto inventato (plugin, hardware, risultati garantiti).

## Spotify e privacy

Il sito non contatta Spotify finché il visitatore non carica la playlist o apre un
brano (`spotifyAllowed` in `app.js`). Prima, il retro delle card mostra titolo,
artista e invito all'ascolto. Se cambi questo comportamento, aggiorna anche
`privacy.it.html` e `privacy.html`.
La rotazione delle card e le linee di sfondo restano attive anche con
`prefers-reduced-motion`; il pulsante in basso a destra ferma lo sfondo.

## Lingue

`index.html` è in italiano, `en.html` in inglese (online: `/` e `/en`). Hanno la stessa
struttura: ogni modifica va fatta in entrambi, e `checks.mjs` segnala le differenze.
I testi creati da script stanno in `T` (`app.js`), quelli del modulo in `TEXT`
(`worker/contact.js`).
