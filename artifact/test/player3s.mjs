// The 3-second test inside the dashboard's own player (NS.playVideo), with the mock runtime and a real video.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const html = readFileSync(new URL("../dist/index.html", import.meta.url), "utf8");
const mock = readFileSync(new URL("./mock.js", import.meta.url), "utf8");
const buf = readFileSync(process.argv[2]);
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.addInitScript({ content: `window.__MOCK_ACCOUNTS=[];` + mock });
await page.route("https://fonts.googleapis.com/**", (r) => r.abort());
await page.route("http://local.test/_blob/**", (r) => r.fulfill({ status: 200, contentType: "video/mp4", body: buf }));
await page.route("http://local.test/", (r) => r.fulfill({ status: 200, contentType: "text/html", body: html }));
await page.goto("http://local.test/");
await page.waitForTimeout(800);
const res = await page.evaluate(async () => {
  NS.playVideo("teste", "Vídeo de teste");
  const v = document.querySelector("#pv");
  const c = document.createElement("canvas"); c.width = 90; c.height = 160; const g = c.getContext("2d");
  const snap = () => { g.drawImage(v, 0, 0, 90, 160); const d = g.getImageData(0, 0, 90, 160).data; let h = 0; for (let i = 0; i < d.length; i += 16) h = (h * 31 + d[i]) >>> 0; return h; };
  await new Promise((r) => (v.readyState >= 2 ? r() : v.addEventListener("loadeddata", r, { once: true })));
  await new Promise((r) => setTimeout(r, 300));
  const out = [{ t: v.currentTime, h: snap() }];
  for (const w of [3000, 3000]) { await new Promise((r) => setTimeout(r, w)); out.push({ t: v.currentTime, h: snap() }); }
  v.pause();
  await new Promise((r) => setTimeout(r, 100));
  return { muted: v.muted, out, bigShownWhenPaused: !document.querySelector("#pv-big").hidden, soundBtn: !document.querySelector("#pv-sound").hidden };
});
const diff = new Set(res.out.map((x) => x.h)).size === 3 && res.out[2].t > res.out[1].t + 2;
console.log(JSON.stringify(res));
console.log(`PLAYER DO PAINEL: ${diff ? "OK" : "FALHOU"} (frames diferentes em ~0, ~3 e ~6 s; ${res.muted ? "mudo com botão Tocar com som" : "com som"}; botão grande de play ${res.bigShownWhenPaused ? "aparece" : "não aparece"} ao pausar)`);
await browser.close();
