# Marsad 12-hour news round (instructions for the update agent)

Site: https://kingxqtr.github.io/marsad/ — repo `kingxqtr/marsad`, page `www/index.html`
(one self-contained ~1.6 MB HTML file). Local clone: `/home/claude/marsad`.

## Setup
1. `cd /home/claude/marsad && git pull --ff-only --depth 20 origin main` (if the clone is
   missing: `git clone --depth 1 https://github.com/kingxqtr/marsad /home/claude/marsad`).
2. Edit `www/index.html` in place with small scripted replacements (Python). Never retype
   the file whole. Never touch `.github/`, `scripts/`, `ops/` or the `steam-data` branch.
3. Finish with: Playwright test → commit → `git -c push.negotiate=true push origin main`
   (on rejection: `git pull --rebase` and retry). The site.yml workflow deploys Pages.

## Rules (owner's instructions)
- Verified items only: fetch real pages, never invent. Arabic and English for everything.
- How to read the web: use the WebSearch tool (mode "standard") to find each page, then
  WebFetch the exact URL a search result gave (WebFetch refuses URLs no search returned,
  even official ones). Never use curl or the shell for web pages: the shell proxy blocks them.
- Every time shown on the page is 12-hour (AM/PM, ص/م). Keep `fix12()` and `hour12:true`.
- Times are for the owner's device time zone (Belfast, Europe/London).

## What to refresh
- Every tab with new verified news, events and ongoing items (full item-specific details
  in ar and en, plus source and date). The `DETX` block holds expanded details keyed by
  English title. Archive keeps 90 days, newest first; items older than 90 days are removed.
- 3D printers tab (`p3`, «طابعات 3D», added 28 Dec 2026 on the owner's request): refresh it in
  every round like the others — new printers and firmware from Bambu Lab, Prusa, Creality,
  Elegoo, Anycubic and Snapmaker, industry, medical and construction printing, and upcoming
  events. Sources used so far: 3dprintingindustry.com, voxelmatters.com, tomshardware.com,
  3dprint.com, blog.prusa3d.com, blog.bambulab.com. No shopping deals. A tab the site adds or
  removes must also be listed in `tabs` in `scripts/app_feed.js` (the app reads it).
- «اشرح أكثر» (owner's rule): EVERY new news item, upcoming event and ongoing item you add
  must also get an in-depth explanation of that exact item: add `ex` (Arabic) on the item and
  `ex` inside its `en` object (English), 5–9 plain-text sentences each, deeper than `details`
  (what it is, background, what exactly happens or changed, practical meaning for the reader,
  when/where). Same accuracy rules: facts only from the source page or well-established
  knowledge; say plainly what the source doesn't state; 12-hour times. Older items need no
  explanation. Existing explanations also live in the `EXPL` object (key `i:`/`e:`/`o:` +
  English title or name) — keep it; drop entries whose item was removed.
- City tab «فعاليات المدن» for all seven cities (doha, belfast, dublin, manchester,
  glasgow, edinburgh, saudi; items carry a `city` field), incl. Christmas markets.
  Re-verify upcoming city events; mark times approximate when the source gives no hour.
- Aion 2 timers for EU server Ludra (Asmodian), `A2T` on the Europe/Berlin clock (data
  stays 24h in code: Shugo :00 with 3-min sign-up, Dimensional Invasion :30, rift every 3h
  from 02:00, Kaira every 3h from 01:00, siege Thu/Sat 21:00, executors Thu/Sat 21:30,
  Nahma Fri/Sun 21:00, Argo 10:30 and 22:30, Arena 11:00–14:00 and 19:00–21:00, reset
  08:00 CET) and Altgard boss timers (A2B, A2STRONG). Change only when patch notes or
  reliable sources change them.
- AI pricing table (`PRICES`, `STATUS.ai`): re-verify every row against official pricing
  pages or launch posts (Anthropic, OpenAI, Google, Z.ai, DeepSeek) plus recent reliable
  sources; add newly released models/versions with verified prices and release dates;
  apply price changes and scheduled changes that took effect; drop expired promos; change
  nothing you could not verify.
- Steam: keep `steamLive()`/`STEAM_URL` (live counts come every minute from the
  steam-data branch). Update the `STEAMPC` fallback values from
  https://raw.githubusercontent.com/kingxqtr/marsad/steam-data/steam.json.
- Once Human strip (`OHT`, `OHVIS`, `ohHTML`): keep as is (daily 06:00, weekly/Silo
  Monday 06:00, monthly 1st 06:00 server time UTC+0, crates every 3h, merchant and Echo
  War user calibration). Update only if official patch notes change these.
- Seasonal themes (`SEASONS`, `seasonApply`) and the everyday space look (`SPACE`, `spaceScene`, `.lk` CSS): keep. The owner picks every design himself;
  only correct Ramadan/Eid dates after official Qatar moon-sighting announcements.

## Test, then commit
Load the file with Playwright (Chrome at /usr/bin/google-chrome, block font requests),
open the all/oh/sc/a2/ai/p3 tabs in Arabic and English, confirm no page errors and no
horizontal overflow at 402 px and 1920 px. Bump the CHANGELOG entry, commit with a clear
message ending with the session's Co-Authored-By/Claude-Session lines, and push.

Report back: what changed (counts per tab, pricing changes), the pushed commit hash, and
anything you could not verify.

- The iPhone app shows `theme.html`, which `scripts/theme_page.js` cuts out of index.html on every deploy. Keep the comment markers `/* v9.62 seasonal themes */`, `/* ===== v9.62 Seasonal themes` and `/* ===== المؤقتات` in index.html exactly as they are.
