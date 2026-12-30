// Modulo contatti di mix.paolinosound.com (Cloudflare Worker).
// Riceve POST /api/contatti e inoltra il messaggio per email.
// Non salva e non scrive nei log il contenuto del messaggio.

const FROM = 'contact@paolinosound.com';
const SERVICES = new Set(['Mixing', 'Mastering', 'Produzione Completa']);
const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const MAX_BODY = 32_768;

const line = (value, max) =>
  (typeof value === 'string' ? value : '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);

// Con JavaScript il modulo riceve JSON; senza, una pagina semplice.
function reply(request, status, message) {
  const ok = status < 400;
  const headers = { 'cache-control': 'no-store' };
  if ((request.headers.get('accept') || '').includes('application/json')) {
    return Response.json({ ok, message }, { status, headers });
  }
  return new Response(
    `<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${ok ? 'Richiesta inviata' : 'Richiesta non inviata'}</title><body style="font:18px/1.6 sans-serif;background:#0a0a09;color:#efece3;max-width:40em;margin:15vh auto;padding:0 24px"><h1>${ok ? 'Richiesta inviata' : 'Richiesta non inviata'}</h1><p>${message}</p><p><a style="color:#c9f24f" href="/#contatti">Torna al sito</a></p></body></html>`,
    { status, headers: { ...headers, 'content-type': 'text/html; charset=utf-8' } }
  );
}

async function contact(request, env) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return reply(request, 403, 'Richiesta non accettata.');
  if (Number(request.headers.get('content-length') || 0) > MAX_BODY) {
    return reply(request, 413, 'Il messaggio è troppo lungo.');
  }

  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const { success } = await env.CONTACT_LIMIT.limit({ key: ip });
  if (!success) return reply(request, 429, 'Troppi invii ravvicinati. Riprova fra un minuto.');

  let form;
  try {
    form = await request.formData();
  } catch {
    return reply(request, 400, 'Richiesta non valida.');
  }

  // Campo trappola: invisibile alle persone, compilato dai bot.
  if (line(form.get('sito_web'), 10)) return reply(request, 200, 'Grazie, ti rispondo appena possibile.');

  const name = line(form.get('Nome'), 120);
  const email = line(form.get('Email'), 254);
  const service = line(form.get('Servizio'), 40);
  const raw = form.get('Messaggio');
  const message = (typeof raw === 'string' ? raw : '').trim().slice(0, 5000);

  if (!name) return reply(request, 400, 'Scrivi il tuo nome o quello della band.');
  if (!EMAIL_RE.test(email)) return reply(request, 400, 'Controlla l\'indirizzo email.');
  if (!SERVICES.has(service)) return reply(request, 400, 'Scegli un servizio.');
  if (!form.get('Privacy')) return reply(request, 400, 'Conferma di aver letto l\'informativa privacy.');

  try {
    await env.EMAIL.send({
      to: env.CONTACT_TO,
      from: { email: FROM, name: 'Modulo mix.paolinosound.com' },
      replyTo: email,
      subject: `Nuova richiesta dal sito: ${service}`,
      text: `Nome / band: ${name}\nEmail: ${email}\nServizio: ${service}\n\n${message || '(nessuna descrizione)'}\n`,
    });
  } catch (err) {
    console.error('Invio email non riuscito:', err && err.code ? err.code : 'errore'); // mai dati personali
    return reply(request, 502, `Invio non riuscito. Riprova più tardi o scrivi a ${FROM}.`);
  }
  return reply(request, 200, 'Grazie, ti rispondo appena possibile.');
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/api/contatti') return new Response('Non trovato', { status: 404 });
    if (request.method !== 'POST') return new Response('Metodo non consentito', { status: 405, headers: { allow: 'POST' } });
    return contact(request, env);
  },
};
