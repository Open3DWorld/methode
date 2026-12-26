// Automatic audit of the model: renders a FIXED set of views (day and night, oblique and grazing), measures the load of each view,
// collects errors/warnings, compares with a previous audit and applies thresholds. Output: PNG, audit.json, audit.md.
// Usage : node tools/audit.mjs site OUT_DIR [--config tools/audit_views.json] [--only nom1,nom2] [--quick] [--night] [--chrome CHEMIN] [--gpu] [--size 1280x800]
//   --quick     : 3 views, day only          --gpu : hardware rendering (Chromium Vulkan, GPU machine) instead of SwiftShader; adds the "gpu" views (entire city) and the real FPS of the page
//   then: .venv/bin/python -I tools/audit_board.py OUT_DIR [BASELINE_DIR]   (board, differences with the previous audit, boards for the judge)
// References: tools/audit_baseline.json (one per view and per mode), to be recorded AFTER a verified state: python3 -I tools/audit_baseline.py OUT_DIR. Known constraint: entire page > 5 GB in software rendering -> each view has its own ?zone; only one browser at a time.
import { createRequire } from 'node:module'; const require = createRequire(process.env.PW_ROOT || process.cwd() + '/'); const { chromium } = require(process.env.PW_PKG || 'playwright-core');   // machine GPU : PW_ROOT=$HOME/mtp3d-gpu/node_modules/ PW_PKG=playwright
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const argv = process.argv.slice(2), pos = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && /^--(config|only|chrome|size)$/.test(argv[i - 1])));
const [root, outDir] = pos; const flag = (n) => argv.includes('--' + n), opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
if (!root || !outDir) { console.error('usage : node tools/audit.mjs site OUT_DIR [--config f.json] [--only a,b] [--quick] [--night] [--gpu]'); process.exit(1); }
fs.mkdirSync(outDir, { recursive: true });
const cfg = JSON.parse(fs.readFileSync(opt('config', path.join(path.dirname(new URL(import.meta.url).pathname), 'audit_views.json')), 'utf8'));
let views = cfg.views; const only = opt('only'); if (only) { const s = new Set(only.split(',')); views = views.filter((v) => s.has(v.name)); }
if (flag('quick')) views = views.filter((v) => v.quick);
if (!flag('gpu')) views = views.filter((v) => !v.gpu);   // "entire city": > 5 GB in software rendering
const [VW, VH] = (opt('size', '') || '').split('x').map(Number);
const modes = flag('night') ? ['day', 'night'] : ['day']; // --night: the page must have a #night button and a night.js module
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html'; fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(d); } }); }).listen(8801);
const chrome = opt('chrome', flag('gpu') ? undefined : undefined);   // GPU: Playwright's Chromium (default path)
const args = flag('gpu') ? ['--no-sandbox', '--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--disable-vulkan-surface'] : ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: chrome, args, headless: true }); const results = []; const t00 = Date.now(); let gpuInfo = null;
const BASE_PATH = path.join(path.dirname(new URL(import.meta.url).pathname), 'audit_baseline.json'), BASE = fs.existsSync(BASE_PATH) ? JSON.parse(fs.readFileSync(BASE_PATH, 'utf8')) : {};
const SUSPECT = /THREE\.|WebGL|shader|Texture marked|GL_|context lost|exceeds|NaN/i;
// groups the views by zone: a single page per zone (loading is the main cost)
const byZone = new Map(); for (const v of views) { const k = v.zone || ''; (byZone.get(k) || byZone.set(k, []).get(k)).push(v); }
for (const mode of modes) for (const [zone, vs] of byZone) {
  const pg = await b.newPage({ viewport: { width: VW || cfg.width || 800, height: VH || cfg.height || 520 } }); pg.setDefaultTimeout(420000); const errs = [], warns = new Map();
  pg.on('pageerror', (e) => errs.push(String(e))); pg.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/CORS|ERR_FAILED|Failed to load resource/.test(t)) errs.push(t.slice(0, 240)); else if (m.type() === 'warning' && SUSPECT.test(t)) warns.set(t.slice(0, 200), (warns.get(t.slice(0, 200)) || 0) + 1); });
  await pg.addInitScript(() => { window.__raf = 0; const o = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (cb) => o((t) => { window.__raf++; return cb(t); }); });   // counts the frames of the animation loop
  const t0 = Date.now(); await pg.goto('http://127.0.0.1:8801/?gel' + (zone ? '&zone=' + zone : ''), { waitUntil: 'commit' }); await pg.waitForFunction(() => !document.getElementById('load') && window.__three); await pg.addStyleTag({ content: '#card{display:none!important}' });
  const load_s = (Date.now() - t0) / 1000; if (!gpuInfo) gpuInfo = await pg.evaluate(() => { const g = window.__three.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'inconnu'; });
  if (mode === 'night') { await pg.click('#night'); await pg.waitForFunction(async () => (await import('./night.js')).nightT() > 0.97, null, { timeout: 120000 }).catch(() => {}); }
  for (const v of vs) for (const cam of v.cams || [{ n: 'obl', v: v.view }]) {
    const name = `${v.name}_${cam.n}_${mode}`; const t1 = Date.now();
    const settle = await pg.evaluate(async (c) => { window.lookAt(...c); const n0 = window.__raf, t = performance.now(); while (window.__raf < n0 + 2 && performance.now() - t < 240000) await new Promise((r) => setTimeout(r, 250)); return { images_attendues: window.__raf - n0, attente_s: Math.round((performance.now() - t) / 100) / 10 }; }, cam.v);
    // loop frames: in software rendering a frame costs 10 to 30 s; the loop updates visibilities, LOD, streets and details ON EVERY frame, so two complete frames after lookAt = up-to-date scene
    const m = await pg.evaluate(() => { const { renderer, scene, camera } = window.__three; renderer.info.autoReset = false; renderer.info.reset(); const t = performance.now(); renderer.render(scene, camera); const ms = performance.now() - t, i = renderer.info; const o = { calls: i.render.calls, tris: i.render.triangles, ms_cpu: Math.round(ms), geometries: i.memory.geometries, textures: i.memory.textures, programmes: i.programs.length }; renderer.info.autoReset = true; return o; });
    m.images_attendues = settle.images_attendues; m.attente_s = settle.attente_s;
    if (flag('gpu')) { const f = await pg.evaluate(async () => { const n0 = window.__raf, t0 = performance.now(), fr = []; let last = performance.now(); await new Promise((res) => { const step = (t) => { fr.push(t - last); last = t; if (t - t0 < 4000) requestAnimationFrame(step); else res(); }; requestAnimationFrame(step); }); fr.shift(); fr.sort((a, b) => a - b); const dt = performance.now() - t0; return { fps: +(1000 * fr.length / dt).toFixed(1), p95_ms: +fr[Math.floor(fr.length * 0.95)]?.toFixed(1), max_ms: +fr.at(-1)?.toFixed(1) }; }); Object.assign(m, f); }
    // The page may contain millions of triangles, but Chromium only delivers the background
    // CSS (observed at the Peyrou at night). Check the CAPTURE, not the WebGL statistics.
    for (let attempt = 1; attempt <= 3; attempt++) {
      const png = await pg.screenshot({ path: `${outDir}/${name}.png` });
      m.fond_pct = await pg.evaluate(async src => {
        const im = new Image(); im.src = 'data:image/png;base64,' + src; await im.decode();
        const c = document.createElement('canvas'); c.width = 64; c.height = 40;
        const ctx = c.getContext('2d'); ctx.drawImage(im, 0, 0, 64, 40);
        const { data } = ctx.getImageData(0, 0, 64, 40); let same = 0;
        for (let i=0; i<data.length; i+=4) if (data[i]===243 && data[i+1]===238 && data[i+2]===226) same++;
        return Math.round(1000 * same / (64 * 40)) / 10;
      }, png.toString('base64'));
      m.prises = attempt;
      if (m.fond_pct < 60) break;
      if (attempt < 3) {
        fs.renameSync(`${outDir}/${name}.png`, `${outDir}/${name}.png.rejet-${attempt}`);
        await pg.mouse.move(2, 2);
        await pg.waitForTimeout(600);
      }
    }
    const B = { ...(cfg.budgets || {}), ...(v.budgets || {}) }, fails = [];   // absolute ceilings (safety)
    if (m.fond_pct >= 60) fails.push('capture presque vide (fond CSS)');
    if (B.calls && m.calls > B.calls) fails.push(`draw calls ${m.calls} > limit ${B.calls}`); if (B.tris && m.tris > B.tris) fails.push(`triangles ${m.tris} > limit ${B.tris}`); if (B.textures && m.textures > B.textures) fails.push(`textures ${m.textures} > limit ${B.textures}`);
    const R = BASE[name], tol = cfg.tolerance || 1.15;   // regression: more than 15% above the recorded baseline for THIS view
    if (R) for (const [k, lab] of [['calls', 'draw calls'], ['tris', 'triangles'], ['textures', 'textures']]) if (m[k] > R[k] * tol) fails.push(`${lab} ${m[k]} > baseline ${R[k]} +${Math.round((tol - 1) * 100)} %`);
    results.push({ name, view_name: v.name, cam: cam.n, mode, zone, view: cam.v, ...m, view_seconds: +((Date.now() - t1) / 1000).toFixed(1), threshold_failures: fails }); console.log(name.padEnd(36), JSON.stringify(m), fails.length ? 'FAILED ' + fails.join(' ; ') : 'ok');
  }
  const zoneRes = { mode, zone, load_s, errors: errs.slice(0, 8), warnings: [...warns].slice(0, 6) }; results.push({ zone_info: zoneRes }); if (errs.length) console.log('  page errors:', errs.slice(0, 3));
  await pg.close();
}
const rows = results.filter((r) => r.name), zinfo = results.filter((r) => r.zone_info).map((r) => r.zone_info), errCount = zinfo.reduce((n, z) => n + z.errors.length, 0), failCount = rows.filter((r) => r.threshold_failures.length).length;
const summary = { date: new Date().toISOString(), engine: gpuInfo, rendering: flag('gpu') ? 'hardware' : 'SwiftShader (software)', views: rows.length, page_errors: errCount, failed_views: failCount, duration_s: Math.round((Date.now() - t00) / 1000), budgets: cfg.budgets, ok: errCount === 0 && failCount === 0 };
fs.writeFileSync(`${outDir}/audit.json`, JSON.stringify({ summary, views: rows, zones: zinfo }, null, 1));
let md = `# Render audit — ${summary.date.slice(0, 16)}\n\nEngine: ${summary.engine} (${summary.rendering}) · ${summary.views} views · ${summary.duration_s} s · page errors: ${errCount} · failed views: ${failCount} → **${summary.ok ? 'OK' : 'FAIL'}**\n\n| view | mode | draw calls | triangles (k) | CPU render (ms) | textures | limits |\n|---|---|---:|---:|---:|---:|---|\n`;
for (const r of rows) md += `| ${r.view_name}/${r.cam} | ${r.mode} | ${r.calls} | ${Math.round(r.tris / 1000)} | ${r.ms_cpu} | ${r.textures} | ${r.threshold_failures.join(' ; ') || 'ok'} |\n`;
for (const z of zinfo) if (z.errors.length || z.warnings.length) md += `\n**Zone ${z.zone} (${z.mode})** : errors ${JSON.stringify(z.errors)} · warnings ${JSON.stringify(z.warnings)}\n`;
fs.writeFileSync(`${outDir}/audit.md`, md); console.log('\n' + JSON.stringify(summary)); await b.close(); srv.close(); process.exit(summary.ok ? 0 : 2);
