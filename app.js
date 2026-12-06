(function () {
  const MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  const nf = new Intl.NumberFormat('en-US');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const st = { snap: null, bul: null, names: {}, dates: [], metric: 'q', minV: 0, sort: 'hi', q: '', shown: 30, open: new Set(), cache: {}, readAt: null, note: '', warn: false, busy: false, per: null, slugs: {}, dlog: {} };
  const app = document.getElementById('app');

  const arDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
  function cairoParts(dt) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(dt).map((x) => [x.type, x.value]));
    return p;
  }
  function arStamp(dt) {
    const p = cairoParts(dt); const h = Number(p.hour) % 24; const h12 = h % 12 || 12;
    return `${p.day} ${MONTHS[Number(p.month) - 1]} ${p.year}، ${h12}:${p.minute} ${h < 12 ? 'ص' : 'م'}`;
  }
  function inSessionNow() {
    const p = cairoParts(new Date()); const m = (Number(p.hour) % 24) * 60 + Number(p.minute);
    return ['Sun','Mon','Tue','Wed','Thu'].includes(p.weekday) && m >= 600 && m < 870;
  }
  const ratio = (r, m) => { const i = m === 'q' ? r.iq : r.iv, t = m === 'q' ? r.tq : r.tv; return t > 0 ? (i / t) * 100 : null; };
  const pct = (x) => x.toFixed(1);
  const num = (n) => `<span class="num">${n}</span>`;

  async function getJSON(path) {
    const r = await fetch(path + '?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error(path + ' ' + r.status);
    return r.json();
  }
  async function session(date) {
    if (!st.cache[date]) st.cache[date] = await getJSON('data/sessions/' + date + '.json');
    return st.cache[date];
  }
  async function bulletin(date) {
    try { const b = await getJSON('data/bulletin-' + date + '.json'); return b && b.stocks ? b : null; } catch (e) { return null; }
  }
  async function depthData() {
    try { st.slugs = await getJSON('data/depth-slugs.json'); } catch (e) { st.slugs = {}; }
    try {
      const r = await fetch('data/depth-log.jsonl?t=' + Date.now(), { cache: 'no-store' });
      const t = r.ok ? await r.text() : '';
      const m = {};
      t.split('\n').forEach((l) => { if (!l.trim()) return; try { const o = JSON.parse(l); if (o.name && (!m[o.name] || o.readAt > m[o.name].readAt)) m[o.name] = o; } catch (e) {} });
      st.dlog = m;
    } catch (e) { st.dlog = {}; }
  }
  async function period() {
    try { const p = await getJSON('data/period-avg.json'); return p && p.rows ? p : null; } catch (e) { return null; }
  }
  function rowsOf(snap) {
    return snap.rows.map((r) => { const n = st.names[r.en] || {}; return { ...r, ar: n.ar || null, tk: n.tk || null, traded: r.tv > 0 }; });
  }

  async function refresh(first) {
    st.busy = true; st.note = ''; st.warn = false; render();
    try {
      const [latest, idx] = await Promise.all([getJSON('data/latest.json'), getJSON('data/index.json')]);
      if (first) st.names = await getJSON('data/names.json').catch(() => ({}));
      const changed = !st.snap || st.snap.readAt !== latest.readAt;
      st.cache[latest.date] = latest;
      st.dates = idx.dates;
      if (!st.snap || st.snap.date === latest.date || first) st.snap = latest;
      st.bul = await bulletin(st.snap.date);
      if (!st.per) st.per = await period();
      if (first) await depthData();
      st.readAt = new Date();
      st.note = first ? '' : (changed ? 'تم تحديث الأرقام.' : 'لا توجد قراءة أحدث من البورصة بعد.');
    } catch (e) {
      st.note = 'تعذر التحديث الآن، الأرقام المعروضة هي آخر ما تم تحميله.'; st.warn = true;
    }
    st.busy = false; render();
  }

  async function toggleChart(en) {
    if (st.open.has(en)) st.open.delete(en); else { st.open.add(en); render(); try { await Promise.all(st.dates.map(session)); } catch (e) {} }
    render();
  }

  function chart(en) {
    const pts = st.dates.map((d) => { const s = st.cache[d]; const r = s && s.rows.find((x) => x.en === en); return r ? { d, r: ratio(r, st.metric) } : null; }).filter((p) => p && p.r !== null);
    if (st.dates.length < 2 || pts.length < 2) return `<div class="sx-chart">لا يوجد تاريخ كافٍ بعد. المحفوظ حتى الآن ${st.dates.length === 1 ? 'جلسة واحدة فقط' : st.dates.length + ' جلسات'}، والرسم يظهر عندما تتجمع جلستان أو أكثر لهذا السهم.</div>`;
    const W = 300, H = 70, max = Math.max(...pts.map((p) => p.r), 1);
    const xy = pts.map((p, i) => [(i / (pts.length - 1)) * (W - 16) + 8, H - 10 - (p.r / max) * (H - 24)]);
    return `<div class="sx-chart"><svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="نسبة الزيرو عبر الجلسات"><polyline points="${xy.map((a) => a.join(',')).join(' ')}" fill="none" stroke="#6ee0c8" stroke-width="2"/>${xy.map((a) => `<circle cx="${a[0]}" cy="${a[1]}" r="3" fill="#6ee0c8"/>`).join('')}</svg><div>${arDate(pts[0].d)} إلى ${arDate(pts[pts.length - 1].d)}</div></div>`;
  }

  function card(r) {
    const x = ratio(r, st.metric); const open = st.open.has(r.en);
    return `<article class="sx-card${r.traded ? '' : ' idle'}"><div class="sx-head"><div class="sx-names"><div class="sx-ar">${esc(r.ar || r.en)}${r.tk ? `<span class="sx-tk">${esc(r.tk)}</span>` : ''}</div>${r.ar ? `<div class="sx-en">${esc(r.en)}</div>` : ''}</div>${x === null ? '<div class="sx-pct none">لم يتداول</div>' : `<div class="sx-pct">${num(pct(x) + '%')}</div>`}</div>
<div class="sx-track" aria-hidden="true"><div class="sx-fill" style="width:${x || 0}%"></div></div>
<div class="sx-grid"><div><div class="l">إجمالي كمية الجلسة</div><div class="v">${num(nf.format(r.tq))}</div></div><div><div class="l">كمية الزيرو للجلسة</div><div class="v">${num(nf.format(r.iq))}</div></div><div><div class="l">إجمالي القيمة (جنيه)</div><div class="v">${num(nf.format(r.tv))}</div></div><div><div class="l">قيمة الزيرو للجلسة (جنيه)</div><div class="v">${num(nf.format(r.iv))}</div></div></div>
${(() => { const b = st.bul && st.bul.stocks ? st.bul.stocks[r.en] : null; if (!b || !b.t) return ''; return `<div class="sx-post"><div class="sx-post-h">إغلاق النشرة اليومية، بعد الجلسة، بدون الصفقات الخاصة</div><div class="sx-grid"><div><div class="l">عدد الصفقات</div><div class="v">${num(nf.format(b.t))}</div></div><div><div class="l">متوسط قيمة الصفقة (جنيه)</div><div class="v">${num(nf.format(Math.round(b.v / b.t)))}</div></div></div></div>`; })()}
${(() => { const p = st.per; if (!p) return ''; const v = p.rows[r.en]; if (!v || !v.t) return ''; const src = v.s === 'sme' ? 'سوق الشركات الصغيرة والمتوسطة' : 'السوق الرئيسي'; return `<div class="sx-per"><div class="sx-per-h"><span class="sx-per-chip">متوسط فترة</span>متوسط عدد الصفقات اليومي، ليس عدد صفقات الجلسة</div><div class="sx-grid"><div><div class="l">متوسط الصفقات اليومي</div><div class="v">${num(nf.format(v.t))}</div></div>${v.d ? `<div><div class="l">جلسات الفترة</div><div class="v">${num(nf.format(v.d))}</div></div>` : ''}</div><div class="sx-per-p">${src}، تقرير البورصة الدوري، الفترة ${p.main.periodAr}</div></div>`; })()}
${(() => { const slug = st.slugs[r.en]; const g = st.dlog[r.en]; if (!slug && !g) return ''; const fq = (n) => nf.format(n); const gd = g ? new Date(g.readAt) : null; return `<div class="sx-dep"><div class="sx-dep-h"><span class="sx-dep-chip">دفتر الأوامر</span>أوامر معلقة، وليست صفقات منفذة. الكمية بالأسهم، وليست بالجنيه</div>${g ? `<div class="sx-grid"><div><div class="l">إجمالي كمية الطلب (أسهم)</div><div class="v">${num(fq(g.bidQty))}</div></div><div><div class="l">إجمالي كمية العرض (أسهم)</div><div class="v">${num(fq(g.askQty))}</div></div><div><div class="l">الفرق: طلب ناقص عرض (أسهم)</div><div class="v">${num(fq(g.diff))}</div></div></div><div class="sx-dep-p">آخر قراءة مسجلة: ${arStamp(gd)} بتوقيت القاهرة، ${g.session === 'closed' ? 'السوق مغلق، دفتر الإغلاق المجمد' : 'السوق مفتوح'}. الكميات كما تعرضها egx.news مقربة لأقرب 0.1 ألف سهم. المصدر: egx.news</div>` : `<div class="sx-dep-p">لا توجد قراءة مسجلة لهذا السهم.</div>`}${slug ? `<a class="sx-dep-a" href="https://egx.news/ar/stock/${esc(slug)}" target="_blank" rel="noopener noreferrer">افتح دفتر الأوامر الحي على egx.news</a>` : ''}</div>`; })()}
<button type="button" class="sx-tog" data-chart="${esc(r.en)}" aria-expanded="${open}">${open ? 'إخفاء الرسم' : 'نسبة هذا السهم عبر الجلسات'}</button>${open ? chart(r.en) : ''}</article>`;
  }

  function render() {
    const keep = document.activeElement && document.activeElement.id; const caret = keep === 'q' ? document.activeElement.selectionStart : null;
    if (!st.snap) { app.innerHTML = `<div class="sx-wrap"><header class="sx-top"><h1>نسبة التداول في نفس الجلسة</h1><div class="sx-note ${st.warn ? 'warn' : ''}">${st.busy ? 'جار التحميل...' : esc(st.note)}</div><button class="sx-refresh" id="rf">إعادة المحاولة</button></header></div>`; bind(); return; }
    const s = st.snap, m = s.totals, rows = rowsOf(s);
    const rq = (m.iq / m.tq) * 100, rv = (m.iv / m.tv) * 100;
    const needle = st.q.trim().toLowerCase();
    const dir = st.sort === 'hi' ? -1 : 1;
    const list = rows.filter((r) => r.tv >= st.minV && (!needle || (r.ar || '').includes(needle) || r.en.toLowerCase().includes(needle) || (r.tk || '').toLowerCase().includes(needle))).sort((a, b) => { const ra = ratio(a, st.metric), rb = ratio(b, st.metric); if (ra === null && rb === null) return 0; if (ra === null) return 1; if (rb === null) return -1; return (ra - rb) * dir; });
    const traded = rows.filter((r) => r.traded).length, noTk = rows.filter((r) => !r.tk).length, noAr = rows.filter((r) => !r.ar).length;
    const readDt = new Date(s.readAt); const ageMin = (Date.now() - readDt.getTime()) / 60000;
    const live = inSessionNow() && ageMin < 30;
    const badge = live ? 'السوق مفتوح الآن، آخر قراءة من البورصة قبل قليل' : (inSessionNow() ? 'السوق مفتوح لكن لا توجد قراءة حديثة، المعروض آخر قراءة' : 'السوق مغلق، المعروض آخر جلسة');
    const isLatest = s.date === st.dates[st.dates.length - 1];
    app.innerHTML = `<div class="sx-wrap"><header class="sx-top"><span class="sx-badge"><span class="sx-dot${live ? ' live' : ''}"></span>${badge}</span><h1>نسبة التداول في نفس الجلسة</h1><p class="sx-sub">لكل سهم في البورصة المصرية، جلسة ${arDate(s.date)} (${esc(s.weekday)})</p>
<div class="sx-market"><div class="sx-big${st.metric === 'q' ? ' on' : ''}"><label>بالكمية</label><div class="v">${num(pct(rq) + '%')}</div><div class="d">${num(nf.format(m.iq))} من ${num(nf.format(m.tq))} ورقة</div></div><div class="sx-big${st.metric === 'v' ? ' on' : ''}"><label>بالقيمة</label><div class="v">${num(pct(rv) + '%')}</div><div class="d">${num(nf.format(m.iv))} من ${num(nf.format(m.tv))} جنيه</div></div></div>
${st.bul && st.bul.market ? `<div class="sx-post sx-post-mkt"><div class="sx-post-h">إغلاق ${arDate(st.bul.date)} من النشرة اليومية، بعد الجلسة، بدون الصفقات الخاصة</div><div class="sx-grid"><div><div class="l">عدد الصفقات في السوق</div><div class="v">${num(nf.format(st.bul.market.trades))}</div></div><div><div class="l">متوسط قيمة الصفقة (جنيه)</div><div class="v">${num(nf.format(Math.round(st.bul.market.value / st.bul.market.trades)))}</div></div></div></div>` : ''}
<div class="sx-meta"><span>تاريخ الجلسة: ${arDate(s.date)}</span><span>آخر قراءة من البورصة: ${arStamp(readDt)} بتوقيت القاهرة</span><span>الأرشيف: ${st.dates.length === 1 ? 'جلسة واحدة محفوظة' : st.dates.length + ' جلسات محفوظة'}</span></div>
${st.dates.length > 1 ? `<div class="sx-meta"><select id="sess" aria-label="اختيار الجلسة">${st.dates.slice().reverse().map((d) => `<option value="${d}"${d === s.date ? ' selected' : ''}>${arDate(d)}</option>`).join('')}</select></div>` : ''}
<button type="button" class="sx-refresh${st.busy ? ' busy' : ''}" id="rf"${st.busy ? ' disabled' : ''}><span class="sx-spin"></span>${st.busy ? 'جار التحديث' : 'تحديث'}</button>
<div class="sx-note${st.warn ? ' warn' : ''}">${esc(st.note)}${!st.note && st.readAt ? 'تمت القراءة من الملف ' + arStamp(st.readAt).split('، ')[1] : ''}</div></header>
<div class="sx-bar"><div class="row"><input type="search" id="q" placeholder="ابحث باسم السهم أو الرمز" value="${esc(st.q)}" aria-label="بحث"><div class="sx-seg" role="group" aria-label="أساس النسبة"><button type="button" data-m="q" aria-pressed="${st.metric === 'q'}">الكمية</button><button type="button" data-m="v" aria-pressed="${st.metric === 'v'}">القيمة</button></div><div class="sx-seg" role="group" aria-label="الترتيب"><button type="button" data-s="hi" aria-pressed="${st.sort === 'hi'}">الأعلى</button><button type="button" data-s="lo" aria-pressed="${st.sort === 'lo'}">الأقل</button></div><select id="minv" aria-label="الحد الأدنى لقيمة التداول">${[[0, 'أي قيمة'], [1e6, '1 مليون+'], [1e7, '10 مليون+'], [5e7, '50 مليون+'], [1e8, '100 مليون+']].map(([v, l]) => `<option value="${v}"${st.minV === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div></div>
<div class="sx-count">${list.length === rows.length ? `${rows.length} سهم، تداول منها ${traded}` : `${list.length} من ${rows.length} سهم`}</div>
${list.length === 0 ? '<div class="sx-empty">لا توجد أسهم تطابق هذا البحث أو هذا الحد الأدنى للقيمة.</div>' : `<div class="sx-list">${list.slice(0, st.shown).map(card).join('')}</div>`}
${list.length > st.shown ? `<button type="button" class="sx-more" id="more">عرض المزيد (${list.length - st.shown})</button>` : ''}
<footer class="sx-foot"><div><b>المصدر:</b> البورصة المصرية، egx.com.eg، صفحة Intraday Trading Statistics. كل الأرقام منشورة من البورصة كما هي.</div><div><b>الحساب:</b> النسبة = الزيرو ÷ الإجمالي، بالكمية أو بالقيمة حسب الاختيار. هذه القسمة هي الشيء الوحيد المحسوب هنا. الزيرو هو ما اشتُري وبيع داخل نفس الجلسة (عمود INTRA_DAY في البورصة).</div><div><b>التغطية:</b> ${rows.length} شركة في الصفحة المصدر، تداول منها ${traded}، والباقي (${rows.length - traded}) بلا تداول وبلا نسبة. الرمز ظاهر لـ ${rows.length - noTk} سهم فقط، والاسم العربي لـ ${rows.length - noAr} سهم، والباقي بالاسم الإنجليزي كما نشرته البورصة.</div>${st.bul ? `<div><b>عدد الصفقات ومتوسط قيمة الصفقة:</b> من النشرة اليومية للبورصة (Daily Report) لجلسة ${arDate(st.bul.date)}، الصادرة ${arStamp(new Date(st.bul.issuedAt))} بتوقيت القاهرة، جدول Main Market Stocks Indicators، وهو لا يشمل الصفقات الخاصة. المتوسط = قيمة التداول المنشورة في النشرة ÷ عدد الصفقات المنشور في الصف نفسه، لا من أرقام صفحة الزيرو. ${Object.keys(st.bul.stocks).length} سهماً من المعروض هنا لها صف في النشرة، و${rows.length - rows.filter((r) => st.bul.stocks[r.en]).length} بلا صف فتبقى خاناتها فارغة. مجموع أسهم النشرة لا يساوي إجمالي السوق لأن الصفقات الخاصة مستثناة منها.</div>` : ''}${st.per ? `<div><b>متوسط عدد الصفقات اليومي:</b> من تقرير البورصة الدورية «${esc(st.per.main.title)}» (ملف ${esc(st.per.main.file)})، عمود Average daily No. of Trades (No Deals): متوسط يومي على مدى الفترة ${esc(st.per.main.periodAr)}، وليس عدد صفقات الجلسة المعروضة في الأعلى. المتوسط محسوب على جلسات كل سهم داخل الفترة، وهي 196 جلسة لمعظمها. ملف الشركات الصغيرة والمتوسطة «${esc(st.per.sme.title)}» (ملف ${esc(st.per.sme.file)}) يغطي ${st.per.sme.companies} شركة، ولا واحدة منها في هذه الصفحة، فكل الأرقام هنا من ملف السوق الرئيسي. ${Object.keys(st.per.rows).length} سهماً من ${rows.length} لها صف في تقرير الفترة، والباقي بلا صف فبلا سطر.</div>` : ''}<div><b>التحديث:</b> يقرأ خادم تلقائي صفحة البورصة كل 15 دقيقة تقريباً أثناء الجلسة (10:00 إلى 14:30 بتوقيت القاهرة، من الأحد إلى الخميس) ويحفظ النتيجة في ملف. زر التحديث هنا يعيد قراءة هذا الملف فقط ولا يتصل بالبورصة. قد تتأخر القراءة بضع دقائق عن موعدها.${isLatest ? '' : ' الجلسة المعروضة من الأرشيف.'}</div></footer></div>`;
    bind();
    if (keep === 'q') { const el = document.getElementById('q'); el.focus(); el.setSelectionRange(caret, caret); }
  }

  function bind() {
    const $ = (id) => document.getElementById(id);
    if ($('rf')) $('rf').onclick = () => refresh(!st.snap);
    if ($('q')) $('q').oninput = (e) => { st.q = e.target.value; st.shown = 30; render(); };
    if ($('minv')) $('minv').onchange = (e) => { st.minV = Number(e.target.value); st.shown = 30; render(); };
    if ($('more')) $('more').onclick = () => { st.shown += 40; render(); };
    if ($('sess')) $('sess').onchange = async (e) => { try { st.snap = await session(e.target.value); st.bul = await bulletin(st.snap.date); st.shown = 30; } catch (x) { st.note = 'تعذر تحميل هذه الجلسة.'; st.warn = true; } render(); };
    app.querySelectorAll('[data-m]').forEach((b) => b.onclick = () => { st.metric = b.dataset.m; render(); });
    app.querySelectorAll('[data-s]').forEach((b) => b.onclick = () => { st.sort = b.dataset.s; render(); });
    app.querySelectorAll('[data-chart]').forEach((b) => b.onclick = () => toggleChart(b.dataset.chart));
  }

  refresh(true);
})();
