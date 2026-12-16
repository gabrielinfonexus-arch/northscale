import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const file = process.argv[2];
const buf = readFileSync(file);
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.route("http://local.test/v.mp4", (r) => r.fulfill({ status: 200, contentType: "video/mp4", body: buf }));
await page.route("http://local.test/", (r) => r.fulfill({ status: 200, contentType: "text/html", body: `<video id=v src="/v.mp4" playsinline controls width=360></video><canvas id=c width=90 height=160></canvas>` }));
await page.goto("http://local.test/");
const res = await page.evaluate(async () => {
  const v = document.getElementById("v"), c = document.getElementById("c"), g = c.getContext("2d");
  const snap = () => { g.drawImage(v, 0, 0, 90, 160); const d = g.getImageData(0, 0, 90, 160).data; let h = 0; for (let i = 0; i < d.length; i += 16) h = (h * 31 + d[i]) >>> 0; return h; };
  await new Promise((r) => (v.readyState >= 2 ? r() : v.addEventListener("loadeddata", r, { once: true })));
  let muted = false;
  try { await v.play(); } catch { v.muted = true; muted = true; await v.play(); }
  const out = [{ t: v.currentTime, h: snap() }];
  for (const wait of [3000, 3000]) { await new Promise((r) => setTimeout(r, wait)); out.push({ t: v.currentTime, h: snap() }); }
  v.pause();
  return { muted, paused: v.paused, out, w: v.videoWidth, hgt: v.videoHeight, dur: v.duration };
});
console.log(JSON.stringify(res));
const ok = res.out[1].t > 2 && res.out[2].t > res.out[1].t + 2 && res.out[0].h !== res.out[1].h && res.out[1].h !== res.out[2].h;
console.log(ok ? "TESTE DOS 3 SEGUNDOS: OK (frames diferentes em 0, ~3 e ~6 s)" : "TESTE DOS 3 SEGUNDOS: FALHOU");
await browser.close();
