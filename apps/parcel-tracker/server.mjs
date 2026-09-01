// Parcelly: a second test target for Hallway (HW-207). Plain HTML, no framework, no build.
// Known issues are listed in bugs.json. `?clean=1` (cookie) or ISSUES=off serves the fixed version.
import { createServer } from 'node:http';

export const ISSUE_IDS = [
  'tracking-format',
  'low-contrast-continue',
  'unlabelled-time-select',
  'tiny-radio-targets',
  'error-title-on-success',
  'help-leaves-site',
  'unexplained-disabled-submit',
  'utc-times',
];

const PARCEL = { id: 'PX1234567', status: 'Out for delivery', etaUtc: '2026-11-27T13:00:00Z' };

function page(title, body, clean) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Parcelly</title><style>
body{font-family:Georgia,serif;margin:0;background:#fffdf8;color:#222}header{background:#173f5f;color:#fff;padding:12px 20px}
header a{color:#fff;margin-right:16px}main{max-width:640px;margin:24px auto;padding:0 16px}
label{display:block;margin:12px 0 4px}input,select{font:inherit;padding:8px}button{font:inherit;padding:10px 18px;background:#20639b;color:#fff;border:0;border-radius:4px}
button:disabled{background:#999}.err{color:#b00020}.faint{color:${clean ? '#555' : '#c9c9c9'}}.slot{display:inline-flex;align-items:center;gap:6px;margin:6px 12px 6px 0}
</style></head><body><header><a href="/">Parcelly</a><a href="/help">Help</a></header><main>${body}</main></body></html>`;
}

function issuesOn(req) {
  const cookie = req.headers.cookie ?? '';
  if (/parcelly_clean=1/.test(cookie)) return new Set();
  return process.env.ISSUES === 'off' ? new Set() : new Set(ISSUE_IDS);
}

function fmtTime(iso, on, tz) {
  const d = new Date(iso);
  if (on.has('utc-times')) return `${d.toISOString().slice(11, 16)} UTC`;
  return d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: tz || 'UTC',
    timeZoneName: 'short',
  });
}

export function handle(req, res) {
  const url = new URL(req.url ?? '/', 'http://x');
  const headers = { 'content-type': 'text/html; charset=utf-8' };
  if (url.searchParams.get('clean') === '1') headers['set-cookie'] = 'parcelly_clean=1; Path=/';
  const on = url.searchParams.get('clean') === '1' ? new Set() : issuesOn(req);
  const clean = on.size === 0;
  const send = (status, html) => {
    res.writeHead(status, headers);
    res.end(html);
  };
  const tz = url.searchParams.get('tz') ?? '';

  if (url.pathname === '/') {
    return send(
      200,
      page(
        'Track a parcel',
        `<h1>Where's my parcel?</h1>
<form action="/track" method="get"><label for="n">Tracking number</label>
<input id="n" name="n" placeholder="${on.has('tracking-format') ? '' : 'e.g. PX1234567 (spaces and lower case are fine)'}">
<input type="hidden" name="tz" id="tz"><button type="submit">Track</button></form>
<script>document.getElementById('tz').value = Intl.DateTimeFormat().resolvedOptions().timeZone</script>`,
        clean,
      ),
    );
  }
  if (url.pathname === '/track') {
    const raw = url.searchParams.get('n') ?? '';
    const n = on.has('tracking-format') ? raw : raw.replace(/\s+/g, '').toUpperCase();
    if (n !== PARCEL.id) {
      const msg = on.has('tracking-format')
        ? 'Invalid.'
        : `We couldn't find "${raw}". Tracking numbers look like PX1234567.`;
      return send(
        404,
        page(
          'Not found',
          `<h1>Track a parcel</h1><p class="err" role="alert">${msg}</p><p><a href="/">Try again</a></p>`,
          clean,
        ),
      );
    }
    return send(
      200,
      page(
        'Parcel PX1234567',
        `<h1>Parcel ${PARCEL.id}</h1><p>${PARCEL.status}. Expected around <strong>${fmtTime(PARCEL.etaUtc, on, tz)}</strong> today.</p>
<p>Not going to be home?</p><a class="faint" href="/reschedule?tz=${encodeURIComponent(tz)}">Continue to reschedule</a>`,
        clean,
      ),
    );
  }
  if (url.pathname === '/reschedule') {
    const slots = ['2026-11-28T09:00:00Z', '2026-11-28T13:00:00Z', '2026-11-29T09:00:00Z'];
    const radios = slots
      .map((s, i) =>
        on.has('tiny-radio-targets')
          ? `<span class="slot"><input type="radio" name="slot" value="${s}" id="s${i}"><span>${s.slice(0, 10)} · ${fmtTime(s, on, tz)}</span></span>`
          : `<label class="slot" for="s${i}"><input type="radio" name="slot" value="${s}" id="s${i}">${s.slice(0, 10)} · ${fmtTime(s, on, tz)}</label>`,
      )
      .join('');
    const select = on.has('unlabelled-time-select')
      ? `<select name="window"><option>Any time</option><option>Morning</option><option>Afternoon</option></select>`
      : `<label for="w">Preferred time window</label><select id="w" name="window"><option>Any time</option><option>Morning</option><option>Afternoon</option></select>`;
    const terms = on.has('unexplained-disabled-submit')
      ? `<label><input type="checkbox" id="news"> Send me Parcelly news (optional)</label>
<button type="submit" id="go" disabled>Confirm new day</button>
<script>document.getElementById('news').addEventListener('change', e => document.getElementById('go').disabled = !e.target.checked)</script>`
      : `<label><input type="checkbox"> Send me Parcelly news (optional)</label><button type="submit">Confirm new day</button>`;
    return send(
      200,
      page(
        'Reschedule',
        `<h1>Pick a new day</h1><form action="/done" method="get"><fieldset><legend>Delivery day</legend>${radios}</fieldset>
${select}<input type="hidden" name="tz" value="${tz}">${terms}</form>`,
        clean,
      ),
    );
  }
  if (url.pathname === '/done') {
    const title = on.has('error-title-on-success') ? 'Error' : 'Rescheduled';
    return send(
      200,
      page(
        title,
        `<h1>${on.has('error-title-on-success') ? 'Error' : 'All set'}</h1><p role="status">Your delivery has been moved. We'll email you the details.</p><p><a href="/">Track another parcel</a></p>`,
        clean,
      ),
    );
  }
  if (url.pathname === '/help') {
    const link = on.has('help-leaves-site')
      ? `<a href="https://support.parcelly.example/contact" target="_blank">Contact support</a>`
      : `<a href="/help/contact">Contact support</a>`;
    return send(200, page('Help', `<h1>Help</h1><p>Questions about a delivery?</p>${link}`, clean));
  }
  if (url.pathname === '/help/contact') {
    return send(
      200,
      page('Contact', `<h1>Contact support</h1><p>Call 0800 000 000, 8am to 6pm.</p>`, clean),
    );
  }
  return send(404, page('Not found', '<h1>Page not found</h1>', clean));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT ?? 4200);
  createServer(handle).listen(port, '127.0.0.1', () =>
    console.log(`Parcelly on http://127.0.0.1:${port}`),
  );
}
