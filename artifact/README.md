# NorthScale Dashboard (Meta) - Claude artifact

Hand-made artifact app (one HTML file) published on claude.ai. It reads Meta Ads **read only** through the
viewer's "Facebook MCP - Meta Ads" connector (capability `mcp`) and keeps everything in the viewer's
private db subtree `data/users/{id}/...`.

- Live page: https://claude.ai/artifact/JzhUa6kjTQFN5xN5ThE5Yg (private to the owner)
- Build: `node artifact/build.mjs` -> `artifact/dist/index.html` (inline CSS + JS, no libraries)
- Tests: `node artifact/test/run.mjs` (metrics, status rules, id parsing); `NODE_PATH=$(npm root -g) node artifact/test/look.mjs` (renders with `test/mock.js`, a stand-in runtime that is never shipped); `tabs.mjs` (every Data tab, a note, the Watchdog scan); `builder.mjs` (the Ad Builder end to end with a fake Claude and fake uploads) and `ai.mjs` (Hive-Mind and AI Insights with a fake Claude that calls the page tools; checks that answer markup never runs); `brief.mjs` (the acceptance tests of the briefing of 19/12 that need the page: Kiaura read-only, big account fallback and paging, attribution, address and reload, URLs, small sample, final days, EN, phone width); `player3s.mjs <video.mp4>` (the 3-second test inside the dashboard player); `MOBILE=1` checks 400 px
- Media: `artifact/media-pipeline.py <dir>` downloads ad media (URLs read with ads_get_ad_videos / ads_get_creatives), compresses and makes thumbnails; Claude then uploads them with `upload_asset` and writes `media/items/{creative_id}` in the db.

Source files in `src/` are concatenated in name order. `00-util` (safe HTML, formats, dates), `01-metrics`
(single definition of every metric), `02-status` (status rules), `03-db`, `04-meta` (connector layer; only
read tools), `05-state` (cache, periods, scheduler), `06-ui`, `07-app` (routing by #hash), then one file per
screen, `50-later` (placeholders) and `99-boot`.

Declared capabilities: mcp (8 read tools), db, user, sample (images), assets, dictation, downloads, ui (claims all).
Nothing in this artifact writes to Meta.
