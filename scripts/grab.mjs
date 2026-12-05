// Opens the EGX page in a real browser (EGX serves a bot check to plain HTTP clients) and saves the HTML.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const out = process.argv[2] || '/tmp/egx.html';
const browser = await chromium.launch();
const page = await (await browser.newContext({ locale: 'en-US' })).newPage();
try {
  await page.goto('https://egx.com.eg/en/InradayTradingStatistics.aspx', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('#ctl00_C_M_GridView2', { timeout: 45000 });
  writeFileSync(out, await page.content());
  console.log('EGX_FETCH_RESULT: BROWSER_OK page grabbed');
} catch (e) {
  const t = await page.title().catch(() => '');
  console.log(`EGX_FETCH_RESULT: BROWSER_NO_TABLE (${String(e.message).split('\n')[0]}) title: ${t}`);
  process.exitCode = 2;
} finally { await browser.close(); }
