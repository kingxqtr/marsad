// Builds the iPhone app's data feed from the page itself.
//
// The app shows the same news, dates, timers and prices as www/index.html, so this script
// reads the data constants out of the page (SEED, EVENTS, ONGOING, ...) and writes:
//   <out>/app.json     everything the app shows
//   <out>/widget.json  the newest headlines and nearest dates only (widget, background check)
// site.yml runs it on every deploy. Nothing here changes the page. If a constant is renamed or
// the page cannot be read, the script stops with an error and site.yml republishes the last
// good feed, so the site itself always deploys.
//
// Usage: node scripts/app_feed.js www/index.html <out dir> [previous app.json]
// (It also runs in macOS's jsc, which is how it is tested on a Mac without Node.)
'use strict';

var IS_NODE = typeof process !== 'undefined' && !!(process.versions && process.versions.node);

/* ---------- reading constants out of the page ---------- */

// End index of the array or object literal that starts at `i` (strings, templates, comments
// and regular expressions are skipped, so brackets inside text do not count).
function literalEnd(s, i) {
  var depth = 0, prev = '';
  for (; i < s.length; i++) {
    var c = s[i];
    if (c === '"' || c === "'" || c === '`') {
      var q = c;
      for (i++; i < s.length && s[i] !== q; i++) if (s[i] === '\\') i++;
      prev = q; continue;
    }
    if (c === '/' && s[i + 1] === '*') { i = s.indexOf('*/', i + 2) + 1; if (i <= 0) return -1; continue; }
    if (c === '/' && s[i + 1] === '/') { i = s.indexOf('\n', i); if (i < 0) return -1; continue; }
    if (c === '/' && '[,(=:'.indexOf(prev) >= 0) {
      var cls = false;
      for (i++; i < s.length && (cls || s[i] !== '/'); i++) {
        if (s[i] === '\\') i++; else if (s[i] === '[') cls = true; else if (s[i] === ']') cls = false;
      }
      prev = '/'; continue;
    }
    if (c === '[' || c === '{' || c === '(') depth++;
    else if (c === ']' || c === '}' || c === ')') { depth--; if (depth === 0) return i + 1; }
    if (!/\s/.test(c)) prev = c;
  }
  return -1;
}

var HELPERS = 'var p2T=function(n){return String(n).padStart(2,"0")},' +
  'H3=function(f){return [0,1,2,3,4,5,6,7].map(function(i){return p2T(f+i*3)+":00"})},' +
  'HH=function(m){return Array.from({length:24},function(_,i){return p2T(i)+":"+m})};';

function constant(src, name, optional) {
  var m = new RegExp('(?:^|\\n)\\s*(?:const|let|var)\\s+' + name + '\\s*=\\s*').exec(src);
  if (!m) { if (optional) return null; throw new Error('constant not found: ' + name); }
  var a = m.index + m[0].length, b = literalEnd(src, a);
  if (b < 0) { if (optional) return null; throw new Error('could not read: ' + name); }
  try { return new Function(HELPERS + 'return (' + src.slice(a, b) + ');')(); }
  catch (e) { if (optional) return null; throw new Error(name + ': ' + e.message); }
}

/* ---------- the page's own text rules ---------- */

var AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
function arNum(n) { return String(n).replace(/\d/g, function (d) { return AR_DIGITS[d]; }); }
function latin(x) { return x.replace(/[٠-٩]/g, function (d) { return AR_DIGITS.indexOf(d); }); }

// Same rule as half() on the page. «3:00–4:30 PM» and «5:00, 7:00 and 9:00 PM»: a time without its own AM or PM
// takes it from the next one in the range or list. Gives null when nothing after it settles the matter.
var NEXT = /^\s*(?:[–—-]|to\b|until\b|and\b|or\b|إلى|حتى|أو|و|[,،]\s*(?:and\b|or\b|أو|و)?)\s*([\d٠-٩]{1,2})(?::([\d٠-٩]{2}))?(?![\d:٠-٩])\s*(a\.?m\b|p\.?m\b|[صم](?![ء-ي])|صباح|مساء|ظهر|عصر|ليل|فجر)?/i;
function half(h, mi, after) {
  var x = NEXT.exec(after); if (!x || h < 1 || h > 12) return null;
  var H = +latin(x[1]), M = x[2] ? +latin(x[2]) : 0, pm, n; if (H < 1 || H > 12) return null;
  if (x[3]) pm = /^(?:a|ص|فجر)/i.test(x[3]) ? false : /^ليل/.test(x[3]) ? H % 12 > 4 : true;
  else if (!x[2] || !(n = half(H, M, after.slice(x[0].length)))) return null;
  else pm = n.pm;
  // A time that is not earlier than the next one belongs to the other half: «10:00–4:00 PM» starts in the morning.
  var same = h % 12 * 60 + mi < H % 12 * 60 + M;
  return { pm: same ? pm : !pm, same: same };
}

// Same rule as fix12() on the page: every clock time in the text becomes 12-hour.
function fix12(s, lang) {
  if (typeof s !== 'string' || s.indexOf(':') < 0) return s;
  return s.replace(/(^|[^\d:٠-٩.,])((?:[01]?\d|2[0-3])|(?:[٠١]?[٠-٩]|٢[٠-٣])):([0-5]\d|[٠-٥][٠-٩])(?![\d:٠-٩])/g,
    function (m, pre, h, mi, off, str) {
      var rest = str.slice(off + m.length, off + m.length + 90);
      if (/^\s*(?:a\.?m|p\.?m|صباح|مساء|ظهر|عصر|ليل|فجر|دقيق|ثاني|min|sec)/i.test(rest) || /^\s*[صم](?![ء-ۿ])/.test(rest)) return m;
      var arD = /[٠-٩]/.test(h + mi), H = +latin(h), M = latin(mi), h12 = H % 12 || 12, out = h12 + ':' + M;
      var n = half(H, +M, rest); if (n && n.same) return m;
      var pm = n ? n.pm : H > 11;
      if (arD) out = arNum(out);
      return pre + out + ' ' + (lang === 'ar' ? (pm ? 'م' : 'ص') : (pm ? 'PM' : 'AM'));
    });
}

// Same rule as srcEn() on the page: the notes the rounds add to a source name in Arabic, in English.
var SRC_EN = [[/يناير/g, 'January'], [/فبراير/g, 'February'], [/مارس/g, 'March'], [/أبريل/g, 'April'], [/مايو/g, 'May'], [/يونيو/g, 'June'],
  [/يوليو/g, 'July'], [/أغسطس/g, 'August'], [/سبتمبر/g, 'September'], [/أكتوبر/g, 'October'], [/نوفمبر/g, 'November'], [/ديسمبر/g, 'December'],
  [/نسخة من معاينة (.+?) الرسمية/, "copy of $1's official preview"], [/نسخة من إشعار (.+?) الرسمي/, "copy of $1's official notice"],
  [/إشعار (.+?) الرسمي/, 'official $1 notice'], [/محتوى برعاية/, 'content sponsored by'], [/سجل تغييرات ([^)]+)/, "$1's changelog"],
  [/ملخص (\d+ [A-Z][a-z]+)/, '$1 digest'], [/إصدار (\d+ [A-Z][a-z]+)/, '$1 issue'], [/ملخص ثانوي/, 'secondary summary'], [/ثانوي/, 'secondary'],
  [/طرف ثالث/, 'third party'], [/عنوان القائمة/, 'listing headline'], [/مجتمع/, 'community'], [/الرسمي|رسمي/, 'official'],
  [/(^|[\s(])عبر(?=\s)/g, '$1via'], [/(^|[\s(])عن(?=\s)/g, '$1citing'], [/ و(?=[A-Z])/g, ' and '],
  [/الوئام/, 'Al-Weeam'], [/الجزيرة/, 'Al Jazeera'], [/الشرق/, 'Al-Sharq'], [/واس/, 'SPA'], [/السعودية/, 'Saudi Arabia']];
function srcEn(s) {
  if (!/[ء-ي]/.test(s || '')) return s;
  var o = SRC_EN.reduce(function (x, r) { return x.replace(r[0], r[1]); }, s.replace(/[٠-٩]+/g, latin));
  // A note nobody has translated yet is left out rather than shown in Arabic.
  if (/[ء-ي]/.test(o)) o = o.replace(/\s*\([^)]*[ء-ي][^)]*\)/g, '').trim();
  return !o || /[ء-ي]/.test(o) ? s : o;
}

function text(v, lang) { return typeof v === 'string' ? fix12(v, lang).trim() : ''; }

// {ar, en} from a string or from an {ar, en} object, like B() on the page.
function pair(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'object') { var s = String(v); return { ar: text(s, 'ar'), en: text(s, 'en') }; }
  var ar = text(v.ar, 'ar'), en = text(v.en, 'en');
  if (!ar && !en) return null;
  return { ar: ar || en, en: en || ar };
}

function cyrb53(str) {
  var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (var i = 0; i < str.length; i++) {
    var ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/* ---------- the feed ---------- */

function buildFeed(html, prev, nowIso) {
  var a = html.indexOf('<script>'), b = html.lastIndexOf('</script>');
  if (a < 0 || b < a) throw new Error('no script in the page');
  var src = html.slice(a + 8, b), pageHash = cyrb53(html);

  var SEED = constant(src, 'SEED'), EVENTS = constant(src, 'EVENTS'), ONGOING = constant(src, 'ONGOING');
  var EXPL = constant(src, 'EXPL', true) || {}, DETX = constant(src, 'DETX', true) || {};
  var OFFICIAL = constant(src, 'OFFICIAL', true) || [], MEDIA = constant(src, 'MEDIA', true) || [];
  var COS = constant(src, 'COS', true) || [], CHANGELOG = constant(src, 'CHANGELOG');
  var IMP_RE = /\b(launch(es|ed)?|releases?d?|unveils?|debuts?|rolls? out|goes live|now live|is live|acquires?|buys|IPO|season \d|alpha \d|version \d|expansion|global release)\b/i,
    IMP_NO = /\b(fix(es)?|hotfix|maintenance|bug)\b/i;

  function kindOf(s) {
    s = String(s || '');
    if (/\((?:رسمي|official)\)/i.test(s)) return 'official';
    var p = s.split(' / ').map(function (x) { return x.trim(); });
    return p.some(function (x) { return OFFICIAL.indexOf(x) >= 0; }) ? 'official'
      : p.some(function (x) { return MEDIA.indexOf(x) >= 0; }) ? 'media' : 'community';
  }
  // «اشرح أكثر»: the item's own `ex`, else the page's EXPL table, like exText().
  function explain(x, k) {
    var en = x.en || {}, names = [en.title, en.name, x.title, x.name], e = null;
    for (var i = 0; i < names.length && !e; i++) if (names[i]) e = EXPL[k + ':' + names[i]];
    return { ar: x.ex || (e && e.ar) || '', en: en.ex || (e && e.en) || '' };
  }
  // The title/summary/details/ex block of one language.
  function block(lang, title, summary, details, ex) {
    var o = { t: text(title, lang), s: text(summary, lang), d: text(details, lang), x: text(ex, lang) };
    if (o.d === o.s) o.d = '';
    Object.keys(o).forEach(function (k) { if (!o[k]) delete o[k]; });
    return o;
  }
  var webUrl = function (u) { return /^https?:\/\//i.test(u || '') ? u : ''; };
  var iso = function (v) { var d = new Date(v); return isNaN(d) ? null : d.toISOString().replace('.000Z', 'Z'); };
  var used = {};
  function uid(base, extra) { var id = cyrb53(base); if (used[id]) id = cyrb53(base + '|' + extra); if (used[id]) return null; used[id] = 1; return id; }

  var news = [], skipped = 0;
  SEED.forEach(function (n) {
    var en = n.en || {}, enTitle = en.title || n.title;
    if (!n.tab || !n.title || !/^\d{4}-\d\d-\d\d/.test(n.date || '')) { skipped++; return; }
    var dx = DETX['n:' + en.title], ex = explain(n, 'i');
    var id = uid('n|' + String(n.url || '').replace(/\/+$/, '').toLowerCase() + '|' + n.date, enTitle);
    if (!id) { skipped++; return; }
    var o = { id: id, tab: n.tab, date: n.date.slice(0, 10), source: n.source || '—', kind: kindOf(n.source), url: webUrl(n.url),
      ar: block('ar', n.title, n.summary, dx ? dx.ar : n.details, ex.ar), en: block('en', enTitle, en.summary || n.summary, dx ? dx.en : (en.details || n.details), ex.en) };
    var es = en.source || srcEn(o.source); if (es !== o.source) o.sourceEn = es;
    if (n.city) o.city = n.city;
    if (n.imp !== undefined ? n.imp : (IMP_RE.test(enTitle) && !IMP_NO.test(enTitle))) o.imp = true;
    if (n.tab === 'ai') {
      var ct = enTitle + ' ' + n.title + ' ' + n.source, co = COS.filter(function (c) { return c[1].test(ct); }).map(function (c) { return c[0]; });
      if (co.length) o.co = co;
    }
    news.push(o);
  });
  news.forEach(function (n, i) { n._i = i; });
  news.sort(function (x, y) { return x.date < y.date ? 1 : x.date > y.date ? -1 : x._i - y._i; });
  news.forEach(function (n) { delete n._i; });

  var events = [];
  EVENTS.forEach(function (e) {
    var en = e.en || {}, enName = en.name || e.name, at = iso(e.at), dx = DETX['e:' + en.name], ex = explain(e, 'e');
    if (!e.tab || !e.name || !at) { skipped++; return; }
    var id = uid('e|' + e.tab + (e.city ? ':' + e.city : '') + '|' + e.at + '|' + enName, e.url);
    if (!id) { skipped++; return; }
    var o = { id: id, tab: e.tab, at: at, source: e.source || '—', kind: kindOf(e.source), url: webUrl(e.url),
      ar: block('ar', e.name, e.summary, dx ? dx.ar : e.details, ex.ar), en: block('en', enName, en.summary || e.summary, dx ? dx.en : (en.details || e.details), ex.en) };
    var es = en.source || srcEn(o.source); if (es !== o.source) o.sourceEn = es;
    if (e.city) o.city = e.city;
    if (e.approx) o.approx = true;
    events.push(o);
  });
  events.sort(function (x, y) { return x.at < y.at ? -1 : x.at > y.at ? 1 : 0; });

  var ongoing = [];
  ONGOING.forEach(function (g) {
    var en = g.en || {}, enName = en.name || g.name, st = iso(g.start), end = iso(g.end), ex = explain(g, 'o'), note = pair(g.note);
    if (!g.tab || !g.name || !st || !end) { skipped++; return; }
    if (new Date(end).getTime() < new Date(nowIso).getTime() - 864e5) return; // finished: the page hides it too
    var id = uid('o|' + g.tab + (g.city ? ':' + g.city : '') + '|' + enName, g.start);
    if (!id) { skipped++; return; }
    var o = { id: id, tab: g.tab, start: st, end: end, source: g.source || '', kind: kindOf(g.source), url: webUrl(g.url),
      ar: block('ar', g.name, note ? note.ar : '', g.details, ex.ar), en: block('en', enName, note ? note.en : '', en.details || g.enDetails || g.details, ex.en) };
    var es = en.source || srcEn(o.source); if (es !== o.source) o.sourceEn = es;
    if (g.city) o.city = g.city;
    if (g.approx) o.approx = true;
    ongoing.push(o);
  });
  ongoing.sort(function (x, y) { return x.end < y.end ? -1 : x.end > y.end ? 1 : 0; });

  // Optional parts: the app hides a section whose data is missing.
  var STATUS = constant(src, 'STATUS', true) || {}, board = {};
  Object.keys(STATUS).forEach(function (k) {
    board[k] = STATUS[k].map(function (c) { return { k: pair(c.k), v: pair(c.v), s: pair(c.s) }; }).filter(function (c) { return c.k && c.v; });
  });
  var PRICES = (constant(src, 'PRICES', true) || []).map(function (p) { return { n: p.n, c: p.c, i: p.i, o: p.o, note: pair(p.note) }; });
  var CITIES = (constant(src, 'CITIES', true) || []).map(function (c) { return { id: c[0], ar: c[1], en: c[2] }; });
  var MER = /let\s+ohMer\s*=[^\n]*?\|\|\s*Date\.UTC\(([\d,\s]+)\)/.exec(src);
  var merchantAt = MER ? Date.UTC.apply(null, MER[1].split(',').map(Number)) : 0;
  function timer(r) {
    var o = { id: r.id, icon: r.icon || '', times: r.times || [], dur: r.dur || 0 };
    ['name', 'sub', 'sched', 'desc', 'note'].forEach(function (k) { var v = pair(r[k]); if (v) o[k] = v; });
    if (r.days) o.days = r.days;
    if (r.md) o.monthDay = r.md;
    if (r.main) o.main = true;
    if (r.unsure) o.unsure = true;
    if (r.src) o.src = r.src;
    if (r.cal && merchantAt) {
      // The dashboard starts the merchant from a set countdown (ohMer) that repeats every 7 days. The app gets the
      // same moment as a weekly timer in the Europe server's clock (UTC), so it counts down without being set by hand.
      var at = new Date(merchantAt), two = function (n) { return String(n).padStart(2, '0'); };
      o.days = [at.getUTCDay()]; o.times = [two(at.getUTCHours()) + ':' + two(at.getUTCMinutes())];
      o.anchor = merchantAt; o.everyDays = 7;
      // The app no longer asks for the countdown, so the sentence about copying it is left out.
      if (o.desc) o.desc = { ar: o.desc.ar.replace(/\s*انسخ العد التنازلي.*$/, ''), en: o.desc.en.replace(/\s*Copy the countdown.*$/, '') };
    } else if (r.cal) o.manual = true;
    if (r.list) o.list = true;
    return o;
  }
  var A2T = constant(src, 'A2T', true), A2B = constant(src, 'A2B', true), OHT = constant(src, 'OHT', true), OHREG = constant(src, 'OHREG', true);
  var strong = constant(src, 'A2STRONG', true) || [];
  var IAE = constant(src, 'IAE', true), SHIPS = constant(src, 'SHIPS', true), STEAM = constant(src, 'STEAMPC', true) || {}, steam = {};
  Object.keys(STEAM).forEach(function (g) {
    var s = STEAM[g];
    steam[g] = { app: s.app, name: s.name, now: s.now, peak24: s.peak24, all: s.all, allDate: pair(s.allD), at: s.at };
  });

  var same = prev && prev.pageHash === pageHash && prev.updated;
  var feed = {
    schema: 1, version: String(CHANGELOG[0].v), day: CHANGELOG[0].d, updated: same ? prev.updated : nowIso, pageHash: pageHash,
    cities: CITIES, companies: COS.map(function (c) { return c[0]; }), watch: constant(src, 'DEFAULT_WATCH', true) || [],
    news: news, events: events, ongoing: ongoing, board: board, prices: PRICES, steam: steam,
    aion: A2T ? { tz: 'Europe/Berlin', timers: A2T.map(timer), bosses: (A2B || []).map(function (x) { return { n: x[0], area: x[1], lvl: x[2], every: x[3], strong: strong.indexOf(x[0]) >= 0 }; }), more: constant(src, 'A2M', true) || [] } : null,
    onceHuman: OHT && OHREG ? { regions: OHREG.map(function (r) { return { id: r.id, tz: r.tz, name: pair(r.name) }; }), vision: { minute: 15, dur: 30 }, timers: OHT.map(timer) } : null,
    ships: IAE && SHIPS ? { end: IAE.end, days: IAE.days.map(function (d) { return { day: d[0], makers: d[1] }; }), list: SHIPS.map(function (x) { return { n: x.n, m: x.m, day: x.day, p: x.p || '', wb: x.wb || '', note: pair(x.note) }; }) } : null,
    changelog: CHANGELOG.slice(0, 12).map(function (c) { return { v: String(c.v), d: c.d, ar: text(c.ar, 'ar'), en: text(c.en, 'en') }; })
  };
  var OHVIS = /const\s+OHVIS\s*=\s*\{[^}]*HH\('(\d\d)'\)\s*,\s*dur:\s*(\d+)/.exec(src);
  if (feed.onceHuman && OHVIS) feed.onceHuman.vision = { minute: +OHVIS[1], dur: +OHVIS[2] };

  // The sections the app shows. Sent with the feed so a new tab on the site reaches the app without a new build.
  var TABS = [['oh', 'Once Human', 'Once Human', '🧟', '#2E7D32', '#6FCF97'], ['sc', 'Star Citizen', 'Star Citizen', '🚀', '#1B5FA3', '#6FA8E8'],
    ['a2', 'Aion 2', 'Aion 2', '⚔️', '#7B1FA2', '#CE93D8'], ['gm', 'الألعاب', 'Gaming', '🎮', '#C2410C', '#FF9F6B'],
    ['ct', 'فعاليات المدن', 'City events', '🏙️', '#0E7490', '#67C7DC'], ['ai', 'الذكاء الاصطناعي', 'AI', '🤖', '#8A6508', '#E3B25B'],
    ['p3', 'طابعات 3D', '3D printers', '🖨️', '#BE185D', '#F9A8D4']];
  feed.tabs = TABS.map(function (t) { return { id: t[0], name: { ar: t[1], en: t[2] }, icon: t[3], light: t[4], dark: t[5] }; });

  // The page's themes by date, so the app can follow the site. `base` is the look outside every season.
  feed.themes = { base: 'space', seasons: (constant(src, 'SEASONS', true) || []).map(function (x) { return { id: x.id, from: x.start || x.from, to: x.end || x.to, pri: x.pri || 1 }; }) };

  // A half-read page must not replace a good feed.
  if (news.length < 50) throw new Error('only ' + news.length + ' news items');
  if (events.length < 3) throw new Error('only ' + events.length + ' events');
  if (skipped > news.length * 0.1) throw new Error(skipped + ' items could not be read');
  feed.skipped = skipped;
  return feed;
}

function widgetFeed(feed, nowMs) {
  var slim = function (x, keys) { var o = { ar: x.ar.t, en: x.en.t }; keys.forEach(function (k) { if (x[k] !== undefined) o[k] = x[k]; }); return o; };
  return {
    schema: 1, version: feed.version, updated: feed.updated,
    news: feed.news.slice(0, 60).map(function (n) { return slim(n, ['id', 'tab', 'city', 'date', 'imp', 'kind']); }),
    events: feed.events.filter(function (e) { return new Date(e.at).getTime() > nowMs - 6 * 36e5; }).slice(0, 30).map(function (e) { return slim(e, ['id', 'tab', 'city', 'at', 'approx']); })
  };
}

/* ---------- command line ---------- */

(function main() {
  var args, read, write, now = new Date();
  if (IS_NODE) {
    var fs = require('fs'), path = require('path');
    args = process.argv.slice(2);
    read = function (p) { return fs.readFileSync(p, 'utf8'); };
    write = function (name, s) { fs.mkdirSync(args[1], { recursive: true }); fs.writeFileSync(path.join(args[1], name), s); console.log(name, s.length, 'characters'); };
  } else {
    args = arguments_();
    read = function (p) { return readFile(p); };
    write = function (name, s) { writeFile(args[1] + '/' + name, s); print(name, s.length, 'characters'); };
  }
  var prev = null;
  if (args[2]) { try { prev = JSON.parse(read(args[2])); } catch (e) { prev = null; } }
  var feed = buildFeed(read(args[0]), prev, now.toISOString().replace(/\.\d+Z$/, 'Z'));
  write('app.json', JSON.stringify(feed));
  write('widget.json', JSON.stringify(widgetFeed(feed, now.getTime())));
  var line = 'v' + feed.version + ': ' + feed.news.length + ' news, ' + feed.events.length + ' events, ' + feed.ongoing.length + ' ongoing, ' + feed.prices.length + ' prices, ' + feed.skipped + ' skipped';
  if (IS_NODE) console.log(line); else print(line);
})();

function arguments_() { return Array.from(globalThis.arguments || []); }
