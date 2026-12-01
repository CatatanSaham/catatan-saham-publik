// Sapu klik halaman Chart (Rust). Membuka chart, mengklik SETIAP tombol (dan isi menu yang terbuka, kedalaman 2),
// lalu mencatat tombol yang tidak mengubah apa pun, tidak bisa diklik, atau memicu galat.
// Keluaran hanya nama tombol dan status (tanpa data pasar), aman untuk log repo publik.
// Pakai: node sapu.mjs http://localhost:8080 [maksKlik]
import { chromium } from 'playwright';

const BASE = process.argv[2] || 'http://localhost:8080';
const MAKS = +(process.argv[3] || 450);
const T0 = Date.now(), BATAS_MS = 22 * 60 * 1000;
const SEL = 'button, [role=button], select, summary, input[type=checkbox], input[type=radio], .chip';

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, acceptDownloads: true });

// Daftar elemen yang bisa diklik dan terlihat; kunci = label#urutan (tahan terhadap render ulang).
const ENUM = () => {
  const vis = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const lab = e => {
    const t = (e.getAttribute('aria-label') || e.getAttribute('title') || e.innerText || e.value || '').replace(/\s+/g, ' ').trim().slice(0, 28);
    return t || ('ikon:' + (e.className && String(e.className).slice(0, 20) || e.tagName.toLowerCase()));
  };
  const cnt = {}, out = [];
  for (const e of document.querySelectorAll(window.SEL_)) {
    if (!vis(e)) continue;
    const l = lab(e); cnt[l] = (cnt[l] || 0) + 1; out.push({ key: l + '#' + cnt[l], label: l, dis: !!e.disabled });
  }
  return out;
};
const SIG = () => {
  const cv = [...document.querySelectorAll('canvas')].map(c => { try { return c.toDataURL().length + ':' + c.toDataURL().slice(-40); } catch { return 'x'; } }).join('|');
  let ls = ''; try { ls = JSON.stringify(localStorage); } catch {}
  return document.body.innerHTML.length + '/' + document.body.innerHTML.replace(/\s+/g, '').slice(0, 400000).split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7) + '/' + cv + '/' + ls + '/' + document.querySelectorAll('*').length + '/' + (document.fullscreenElement ? 'fs' : '');
};
const inject = `window.SEL_=${JSON.stringify(SEL)};window.ENUM_=${ENUM.toString()};window.SIG_=${SIG.toString()};`;

async function segar() {
  const p = await ctx.newPage();
  p.setDefaultTimeout(2500);
  const galat = [];
  p.on('pageerror', e => galat.push(String(e.message || e).slice(0, 80)));
  p.on('dialog', d => d.accept().catch(() => {}));
  await p.addInitScript(inject);
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => document.body && document.body.innerText.trim().length > 5, null, { timeout: 40000 });
  await p.getByText('Pencarian', { exact: true }).last().click({ timeout: 8000 });
  await p.waitForTimeout(700);
  await p.getByText('Chart', { exact: true }).first().click({ timeout: 8000 });
  await p.waitForSelector('canvas', { timeout: 20000 });
  await p.waitForTimeout(1500);
  return { p, galat };
}
const enumP = p => p.evaluate(() => window.ENUM_());
const sigP = p => p.evaluate(() => window.SIG_());
async function klik(p, key) {
  const idx = await p.evaluate(k => window.ENUM_().findIndex(e => e.key === k), key);
  if (idx < 0) throw new Error('elemen hilang');
  const els = await p.$$(await p.evaluate(() => window.SEL_));
  // cocokkan dengan urutan terlihat yang sama dengan ENUM_
  const vis = [];
  for (const h of els) if (await h.evaluate(e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none'; })) vis.push(h);
  await vis[idx].scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {});
  await vis[idx].click({ timeout: 2500 });
}

const hasil = []; let n = 0;
async function coba(path, key, sebelum) {
  if (n >= MAKS || Date.now() - T0 > BATAS_MS) return { stop: true };
  n++;
  const { p, galat } = await segar();
  let unduh = false; p.on('download', () => { unduh = true; });
  try {
    for (const k of path) { await klik(p, k); await p.waitForTimeout(450); }
    const a = await sigP(p); await p.waitForTimeout(350); const b = await sigP(p);
    const eA = new Set((await enumP(p)).map(e => e.key));
    let status, baru = [];
    try { await klik(p, key); }
    catch (e) { await p.close(); return { status: 'TAK BISA DIKLIK', cat: String(e.message).split('\n')[0].slice(0, 90), baru }; }
    await p.waitForTimeout(500);
    const c = await sigP(p);
    baru = (await enumP(p)).map(e => e.key).filter(k => !eA.has(k));
    const g = galat.slice();
    await p.close();
    if (g.length) return { status: 'GALAT', cat: g[0], baru };
    if (unduh) return { status: 'HIDUP', cat: 'unduh', baru };
    if (baru.length) return { status: 'HIDUP', cat: 'membuka panel/menu (' + baru.length + ' isi)', baru };
    if (a !== b) return { status: 'TAK PASTI', cat: 'tampilan berubah sendiri sebelum klik', baru };
    return c !== b ? { status: 'HIDUP', cat: 'tampilan berubah', baru } : { status: 'MATI', cat: 'tidak ada perubahan', baru };
  } catch (e) { try { await p.close(); } catch {} return { status: 'TAK BISA DIKLIK', cat: String(e.message).split('\n')[0].slice(0, 90), baru: [] }; }
}

// Tingkat 1
const awal = await segar();
const tingkat1 = (await enumP(awal.p)).map(e => e.key);
await awal.p.close();
console.log('Elemen tingkat 1:', tingkat1.length);
const antri = tingkat1.map(k => ({ path: [], key: k }));
let stop = false;
while (antri.length && !stop) {
  const { path, key } = antri.shift();
  const r = await coba(path, key);
  if (r.stop) { stop = true; break; }
  hasil.push({ path: [...path, key], ...r });
  if (path.length < 1 && r.baru && r.baru.length && r.status === 'HIDUP') for (const k of r.baru.slice(0, 40)) antri.push({ path: [...path, key], key: k });
}
await browser.close();

const nama = h => h.path.map(k => k.replace(/#1$/, '')).join(' > ');
const per = s => hasil.filter(h => h.status === s);
const L = [];
L.push(`## Sapu klik Chart: ${hasil.length} tombol diuji${stop ? ' (BERHENTI: batas klik/waktu)' : ''}`);
L.push(`HIDUP ${per('HIDUP').length} | MATI ${per('MATI').length} | TAK BISA DIKLIK ${per('TAK BISA DIKLIK').length} | GALAT ${per('GALAT').length} | TAK PASTI ${per('TAK PASTI').length}`);
for (const s of ['MATI', 'TAK BISA DIKLIK', 'GALAT', 'TAK PASTI']) {
  if (!per(s).length) continue;
  L.push('', `### ${s}`);
  for (const h of per(s)) L.push(`- ${nama(h)}${h.cat ? ' — ' + h.cat : ''}`);
}
L.push('', '### HIDUP (ringkas)');
L.push(per('HIDUP').map(nama).join('; '));
L.push('', 'Catatan: "HIDUP" berarti tombol mengubah tampilan/status/membuka panel. Ini TIDAK membuktikan hasilnya benar (mis. garis tergambar tepat). Tombol yang hanya berefek di kanvas lewat sentuhan ikut terhitung hidup bila tampilan berubah.');
const teks = L.join('\n');
console.log(teks);
import { appendFileSync } from 'node:fs';
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, teks + '\n');
