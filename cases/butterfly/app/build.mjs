// 构建：esbuild 打成单个 IIFE（file:// 下不能用 ES module），复制音频，生成 index.html。
import * as esbuild from "esbuild";
import { copyFileSync, mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";

const OUT = "dist";
const AUDIO_SRC = "public/audio/butterfly.mp3";
const AUDIO_DST = join(OUT, "素材", "butterfly.mp3");

const watch = process.argv.includes("--watch");
const serve = process.argv.includes("--serve");

if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
if (!existsSync(dirname(AUDIO_DST))) mkdirSync(dirname(AUDIO_DST), { recursive: true });

// 音频按需复制（4.9MB，每次构建复制太慢，存在即跳过）
if (existsSync(AUDIO_SRC) && !existsSync(AUDIO_DST)) {
  copyFileSync(AUDIO_SRC, AUDIO_DST);
  console.log("audio copied");
}

const HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>蝴蝶 · 3D 动态歌词 PV</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; height: 100%; background: #0b1020; overflow: hidden;
               font-family: "Microsoft YaHei", "PingFang SC", sans-serif; }
  #stage { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; }
  #cv { display: block; width: 100%; height: 100%; }
  #lyrics { position: fixed; inset: 0; pointer-events: none; overflow: hidden; }
  .ln { position: absolute; white-space: nowrap; transform-origin: 0 0;
        font-family: KaiTi, "Kaiti SC", STKaiti, serif;
        text-shadow: 0 2px 10px rgba(0,0,0,.62), 0 0 30px rgba(0,0,0,.48), 0 1px 2px rgba(0,0,0,.6);
        transition: opacity .35s ease; }
  .ln .ch { display: inline-block; opacity: 0; transform: translateY(8px) scale(.94);
             transition: opacity .22s ease, transform .32s cubic-bezier(.2,1.4,.4,1); }
  .ln .ch.on { opacity: 1; transform: translateY(0) scale(1); }
  #hud { position: fixed; left: 0; right: 0; bottom: 0; padding: 14px 22px 18px;
         display: flex; align-items: center; gap: 14px; color: #dfe6f2; font-size: 12px;
         background: linear-gradient(to top, rgba(8,12,22,.82), rgba(8,12,22,0));
         opacity: 0; transition: opacity .28s ease; }
  #hud.show { opacity: 1; }
  #play { width: 34px; height: 34px; border-radius: 50%; border: 1px solid rgba(223,230,242,.35);
          background: rgba(20,28,44,.6); color: #dfe6f2; cursor: pointer; font-size: 13px;
          display: flex; align-items: center; justify-content: center; flex: 0 0 auto; }
  #play:hover { background: rgba(40,54,80,.8); }
  #bar { position: relative; flex: 1; height: 4px; border-radius: 2px;
         background: rgba(223,230,242,.18); cursor: pointer; }
  #bar > i { position: absolute; left: 0; top: 0; bottom: 0; width: 0;
             border-radius: 2px; background: linear-gradient(90deg,#7bb6e8,#f5c86a); }
  #bar > b { position: absolute; top: -4px; width: 12px; height: 12px; margin-left: -6px;
             border-radius: 50%; background: #fdf6e6; box-shadow: 0 0 8px rgba(245,200,106,.8); }
  #t { font-variant-numeric: tabular-nums; opacity: .8; min-width: 92px; text-align: right; }
  #shot { opacity: .62; min-width: 128px; }
  #gate { position: fixed; inset: 0; display: flex; flex-direction: column;
          align-items: center; justify-content: center; gap: 20px;
          background: radial-gradient(circle at 50% 45%, #17203a, #080b14 70%);
          color: #e8eef8; cursor: pointer; z-index: 10; }
  #gate h1 { margin: 0; font-family: KaiTi, serif; font-size: 54px; letter-spacing: .24em;
             font-weight: 400; color: #f4ede0; text-shadow: 0 0 40px rgba(245,200,106,.35); }
  #gate p { margin: 0; font-size: 13px; letter-spacing: .18em; opacity: .62; }
  #gate .dot { width: 46px; height: 46px; border-radius: 50%; border: 1px solid rgba(244,237,224,.4);
               display: flex; align-items: center; justify-content: center; font-size: 15px;
               animation: pulse 2.4s ease-in-out infinite; }
  @keyframes pulse { 0%,100% { transform: scale(1); opacity: .8 } 50% { transform: scale(1.12); opacity: 1 } }
  #gate.gone { display: none; }
</style>
</head>
<body>
<div id="stage"><canvas id="cv"></canvas></div>
<div id="lyrics"></div>
<div id="hud">
  <button id="play" title="播放 / 暂停">▶</button>
  <div id="bar"><i></i><b></b></div>
  <div id="t">00:00 / 00:00</div>
  <div id="shot">M01</div>
</div>
<div id="gate">
  <h1>蝴蝶</h1>
  <p>洛天依 · 3D 动态歌词 PV</p>
  <div class="dot">▶</div>
  <p style="opacity:.4">点击开始</p>
</div>
<script src="bundle.js"></script>
</body>
</html>`;

const ctx = await esbuild.context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  format: "iife",
  target: "es2020",
  outfile: join(OUT, "bundle.js"),
  minify: !watch,
  sourcemap: watch,
  loader: { ".json": "json", ".txt": "text" },
  logLevel: "info",
  define: { "process.env.NODE_ENV": '"production"' },
});

if (watch || serve) {
  await ctx.watch();
  if (serve) {
    const { createServer } = await import("node:http");
    const { readFileSync } = await import("node:fs");
    const MIME = { ".js": "text/javascript", ".html": "text/html", ".mp3": "audio/mpeg", ".json": "application/json" };
    createServer((req, res) => {
      let p = decodeURIComponent((req.url || "/").split("?")[0]);
      if (p === "/") p = "/index.html";
      const f = join(OUT, p);
      try {
        const buf = readFileSync(f);
        const ext = p.slice(p.lastIndexOf("."));
        res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
        res.end(buf);
      } catch {
        res.writeHead(404); res.end("404");
      }
    }).listen(5180, "127.0.0.1", () => console.log("dev server: http://127.0.0.1:5180"));
  }
} else {
  await ctx.rebuild();
  await ctx.dispose();
}

writeFileSync(join(OUT, "index.html"), HTML, "utf-8");
console.log("built ->", OUT);
