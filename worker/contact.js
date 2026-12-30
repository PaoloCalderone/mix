// Modulo contatti di mix.paolinosound.com (Cloudflare Worker).
// Riceve POST /api/contatti e inoltra il messaggio per email.
// Non salva e non scrive nei log il contenuto del messaggio.

const FROM = 'contact@paolinosound.com';
const SERVICES = new Set(['Mixing', 'Mastering', 'Produzione Completa']);
const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const TEXT = {
  it: {
    no: "Richiesta non accettata.",
    long: "Il messaggio è troppo lungo.",
    rate: "Troppi invii ravvicinati. Riprova fra un minuto.",
    bad: "Richiesta non valida.",
    ok: "Grazie, ti rispondo appena possibile.",
    email: "Controlla l'indirizzo email.",
    fail: "Invio non riuscito. Riprova più tardi o scrivi a contact@paolinosound.com.",
    sent: "Richiesta inviata",
    unsent: "Richiesta non inviata",
    back: "Torna al sito",
    name: "Scrivi il tuo nome o quello della band.",
    topic: "Scegli un servizio.",
    privacy: "Conferma di aver letto l'informativa privacy.",
  },
  en: {
    no: "Request not accepted.",
    long: "The message is too long.",
    rate: "Too many attempts. Try again in a minute.",
    bad: "Invalid request.",
    ok: "Thank you. I'll reply as soon as I can.",
    email: "Check the email address.",
    fail: "Not sent. Try again later or write to contact@paolinosound.com.",
    sent: "Message sent",
    unsent: "Message not sent",
    back: "Back to the site",
    name: "Enter your name or the name of your band.",
    topic: "Choose a service.",
    privacy: "Confirm that you have read the privacy notice.",
  },
};
const MAX_BODY = 32_768;

const line = (value, max) =>
  (typeof value === 'string' ? value : '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);

// Con JavaScript il modulo riceve JSON; senza, una pagina semplice.
function reply(request, lang, status, key) {
  const ok = status < 400;
  const t = TEXT[lang];
  const headers = { 'cache-control': 'no-store' };
  if ((request.headers.get('accept') || '').includes('application/json')) {
    return Response.json({ ok, message: t[key] }, { status, headers });
  }
  const title = ok ? t.sent : t.unsent;
  const back = lang === 'en' ? '/en#contatti' : '/#contatti';
  return new Response(
    `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><body style="font:18px/1.6 sans-serif;background:#0a0a09;color:#efece3;max-width:40em;margin:15vh auto;padding:0 24px"><h1>${title}</h1><p>${t[key]}</p><p><a style="color:#c9f24f" href="${back}">${t.back}</a></p></body></html>`,
    { status, headers: { ...headers, 'content-type': 'text/html; charset=utf-8' } }
  );
}

async function contact(request, env) {
  const url = new URL(request.url);
  const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'it';
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return reply(request, lang, 403, 'no');
  if (Number(request.headers.get('content-length') || 0) > MAX_BODY) {
    return reply(request, lang, 413, 'long');
  }

  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const { success } = await env.CONTACT_LIMIT.limit({ key: ip });
  if (!success) return reply(request, lang, 429, 'rate');

  let form;
  try {
    form = await request.formData();
  } catch {
    return reply(request, lang, 400, 'bad');
  }

  // Campo trappola: invisibile alle persone, compilato dai bot.
  if (line(form.get('sito_web'), 10)) return reply(request, lang, 200, 'ok');

  const name = line(form.get('Nome'), 120);
  const email = line(form.get('Email'), 254);
  const service = line(form.get('Servizio'), 40);
  const raw = form.get('Messaggio');
  const message = (typeof raw === 'string' ? raw : '').trim().slice(0, 5000);

  if (!name) return reply(request, lang, 400, 'name');
  if (!EMAIL_RE.test(email)) return reply(request, lang, 400, 'email');
  if (!SERVICES.has(service)) return reply(request, lang, 400, 'topic');
  if (!form.get('Privacy')) return reply(request, lang, 400, 'privacy');

  try {
    await env.EMAIL.send({
      to: env.CONTACT_TO,
      from: { email: FROM, name: 'Modulo mix.paolinosound.com' },
      replyTo: email,
      subject: `Nuova richiesta dal sito: ${service}`,
      text: `Nome / band: ${name}\nEmail: ${email}\nServizio: ${service}\nLingua della pagina: ${lang}\n\n${message || '(nessuna descrizione)'}\n`,
    });
  } catch (err) {
    console.error('Invio email non riuscito:', err && err.code ? err.code : 'errore'); // mai dati personali
    return reply(request, lang, 502, 'fail');
  }
  return reply(request, lang, 200, 'ok');
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/api/contatti') return new Response('Non trovato', { status: 404 });
    if (request.method !== 'POST') return new Response('Metodo non consentito', { status: 405, headers: { allow: 'POST' } });
    return contact(request, env);
  },
};
