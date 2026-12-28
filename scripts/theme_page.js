/* Builds theme.html: only the site's current theme art, for the iPhone app to show behind its own
   screens. The CSS and JavaScript are cut out of index.html on every deploy, so a new or changed
   theme on the site reaches the app with no app update.
     theme.html?part=header   the header picture, filling the view
     theme.html?part=page     the faded picture behind the content, transparent elsewhere
     theme.html?...#season-ramadan   preview of one theme
   Usage: node scripts/theme_page.js www/index.html www/theme.html */
var fs = require('fs');
var src = fs.readFileSync(process.argv[2], 'utf8');

function cut(from, to) {
  var a = src.indexOf(from), b = a < 0 ? -1 : src.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error('marker not found: ' + (a < 0 ? from : to));
  return src.slice(a, b);
}
var css = cut('/* v9.62 seasonal themes */', '</style>');
var js = cut('/* ===== v9.62 Seasonal themes', '/* ===== المؤقتات');
['SEASONS', 'seasonNow', 'seasonApply', 'spaceScene'].forEach(function (n) { if (js.indexOf(n) < 0) throw new Error(n + ' is missing'); });
new Function(js); // syntax check only

fs.writeFileSync(process.argv[3], `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="robots" content="noindex">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light dark"><title>theme</title>
<style>
:root{--ink:#141414;--surface:#fff}
${css}
html,body{margin:0;height:100%;overflow:hidden;background:transparent!important}
body .masthead{position:fixed!important;inset:0;margin:0!important;padding:0!important;border:0!important;border-radius:0!important}
html[data-part=page] .masthead{display:none!important}
/* visibility, not display: the header picture uses the colours defined inside the page picture */
html[data-part=header] .lk-page,html[data-part=header] .sz-page{visibility:hidden!important}
</style></head><body><div class="masthead"></div>
<script>
document.documentElement.dataset.part=new URLSearchParams(location.search).get('part')==='page'?'page':'header';
var lang='ar';
${js}
/* Change theme at midnight, or when the app comes back on another day. */
var themeKey=function(){return (seasonNow()||SPACE).id},themeShown=themeKey();
function themeCheck(){var k=themeKey();if(k!==themeShown){themeShown=k;seasonApply()}}
setInterval(themeCheck,60000);document.addEventListener('visibilitychange',themeCheck);
</script></body></html>
`);
console.log('theme.html written');
