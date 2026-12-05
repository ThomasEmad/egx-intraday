// Reads the EGX Intraday Trading Statistics page and writes data/latest.json plus one snapshot per session.
// Usage: node scripts/fetch.mjs [--html file] [--force]   (--html parses a saved page instead of fetching)
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';

const URL_ = 'https://egx.com.eg/en/InradayTradingStatistics.aspx';
const args = process.argv.slice(2);
const htmlFile = args.includes('--html') ? args[args.indexOf('--html') + 1] : null;
const force = args.includes('--force');
const live = !htmlFile || args.includes('--live'); // --html with --live: a page grabbed just now by scripts/grab.mjs
const probe = args.includes('--probe'); // fetch and parse only, write nothing

function cairo(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, wd: p.weekday, min: (Number(p.hour) % 24) * 60 + Number(p.minute) };
}
const AR_DAYS = { Sun: 'الأحد', Mon: 'الاثنين', Tue: 'الثلاثاء', Wed: 'الأربعاء', Thu: 'الخميس', Fri: 'الجمعة', Sat: 'السبت' };
const num = (s) => Number(String(s).replace(/[^0-9.\-]/g, ''));
const text = (h) => h.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

export function parse(html) {
  const start = html.indexOf('id="ctl00_C_M_GridView2"');
  if (start < 0) throw new Error('table ctl00_C_M_GridView2 not found');
  const end = html.indexOf('</table>', start);
  const table = html.slice(start, end);
  const rows = [];
  let totals = null;
  for (const tr of table.split(/<tr[\s>]/i).slice(1)) {
    const cells = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => text(m[1]));
    if (cells.length < 7) {
      continue;
    }
    if (/^Com+panies/i.test(cells[0]) || /footview/.test(tr.slice(0, 80))) {
      totals = { iv: num(cells[1]), tv: num(cells[2]), iq: num(cells[4]), tq: num(cells[5]) };
      continue;
    }
    rows.push({ en: cells[0], iv: num(cells[1]), tv: num(cells[2]), iq: num(cells[4]), tq: num(cells[5]) });
  }
  return { rows, totals };
}

async function main() {
  const now = cairo();
  if (live && !force && !probe) {
    const open = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'].includes(now.wd) && now.min >= 600 && now.min <= 885;
    if (!open) { console.log(`outside session window (${now.wd} ${now.date} ${Math.floor(now.min / 60)}:${String(now.min % 60).padStart(2, '0')} Cairo), nothing to do`); return; }
  }
  let html;
  if (htmlFile) html = readFileSync(htmlFile, 'utf8');
  else {
    let res;
    try {
      res = await fetch(URL_, { headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36', 'Accept': 'text/html', 'Accept-Language': 'en' }, signal: AbortSignal.timeout(45000) });
    } catch (e) {
      console.log(`EGX_FETCH_RESULT: NO_ANSWER (${e.cause?.code || e.message})`);
      process.exitCode = 2; return;
    }
    console.log(`EGX_FETCH_RESULT: HTTP ${res.status}`);
    if (!res.ok) { process.exitCode = 2; return; }
    html = await res.text();
  }
  if (!html.includes('ctl00_C_M_GridView2')) {
    const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
    console.log(`EGX_FETCH_RESULT: NO_TABLE html length ${html.length}, title: ${title.trim().slice(0, 120)}`);
    console.log('start of page: ' + html.replace(/\s+/g, ' ').slice(0, 400));
    process.exitCode = 3; return;
  }
  const { rows, totals } = parse(html);
  console.log(`parsed ${rows.length} rows`);
  if (rows.length < 150 || !totals) { console.log('EGX_FETCH_RESULT: PAGE_CHANGED (too few rows or no total row)'); process.exitCode = 3; return; }
  const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
  for (const k of ['iv', 'tv', 'iq', 'tq']) {
    if (Math.abs(sum(k) - totals[k]) > Math.max(5, totals[k] * 0.0001)) { console.log(`EGX_FETCH_RESULT: TOTAL_MISMATCH on ${k}: rows ${sum(k)} vs page ${totals[k]}`); process.exitCode = 3; return; }
  }
  if (probe) { console.log(`EGX_FETCH_RESULT: PROBE_OK ${rows.length} companies, total value ${totals.tv}`); return; }
  if (totals.tv === 0) { console.log('no trading yet, nothing to save'); return; }

  const date = args.includes('--date') ? args[args.indexOf('--date') + 1] : now.date;
  const idx = existsSync('data/index.json') ? JSON.parse(readFileSync('data/index.json', 'utf8')) : { dates: [] };
  const prev = idx.dates.filter((d) => d !== date).sort().pop();
  if (prev && !force) {
    const p = JSON.parse(readFileSync(`data/sessions/${prev}.json`, 'utf8')).totals;
    if (p.iv === totals.iv && p.tv === totals.tv && p.iq === totals.iq && p.tq === totals.tq) { console.log(`totals identical to ${prev}: the page still shows the previous session, not saving as ${date}`); return; }
  }
  const wd = new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
  const snap = { date, weekday: AR_DAYS[wd], readAt: new Date().toISOString(), source: 'egx.com.eg, Intraday Trading Statistics', totals, rows };
  mkdirSync('data/sessions', { recursive: true });
  writeFileSync(`data/sessions/${date}.json`, JSON.stringify(snap));
  writeFileSync('data/latest.json', JSON.stringify(snap));
  if (!idx.dates.includes(date)) idx.dates.push(date);
  idx.dates.sort();
  writeFileSync('data/index.json', JSON.stringify(idx));
  console.log(`EGX_FETCH_RESULT: SAVED ${date} with ${rows.length} companies`);
}
if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) await main();
