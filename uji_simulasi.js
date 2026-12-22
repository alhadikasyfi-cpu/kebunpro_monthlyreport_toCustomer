const vm = require('vm'), fs = require('fs'), crypto = require('crypto');
const OUT = process.env.GS_DIR || '/mnt/user-data/outputs/';   // folder berisi file .gs
let UI_ON = false, CAPTURED = null;
const cells = {};   // A1 -> isi sel

const ctx = {
  console, JSON, Math, Date, Object, Array, String, Number, RegExp, Error,
  Logger: { log() {} },
  Utilities: {
    DigestAlgorithm: { MD5: 'MD5' }, Charset: { UTF_8: 'UTF_8' },
    computeDigest: (alg, text) => Array.from(crypto.createHash('md5').update(text, 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)),
    getUuid: () => crypto.randomUUID(), sleep() {}
  },
  SpreadsheetApp: {
    getUi() {
      if (!UI_ON) throw new Error('no ui');
      return { ButtonSet: { YES_NO: 1, YES_NO_CANCEL: 2 }, Button: { YES: 'Y', NO: 'N', CANCEL: 'C', CLOSE: 'X' },
        alert(...a) { CAPTURED = a; return 'Y'; }, showModalDialog(o) { CAPTURED = o.html; } };
    },
    getActiveSpreadsheet() { return { getActiveSheet: () => sheet }; }
  },
  HtmlService: { createHtmlOutput(html) { return { html, setWidth() { return this; }, setHeight() { return this; } }; } },
  SlidesApp: { ShapeType: {} }
};
vm.createContext(ctx);
const load = (code, name) => vm.runInContext(code, ctx, { filename: name });

// --- stub untuk file 3 / 7 / 8 (tidak ada di folder output) ---
load(`
const TREND_OPTIONS = ['naik','turun','stabil','fluktuatif','data kurang'];
const STATUS_OPTIONS = ['baik','perlu perhatian','kritis','data belum cukup'];
const RECO_CODES = ['R01','R18','R20','LAINNYA'];
function recoByCode(c){ return ({R01:{code:'R01',title:'Perketat rotasi panen'},R18:{code:'R18',title:'Telusuri kebocoran janjang per tahap'},R20:{code:'R20',title:'Wajibkan timbang'}})[c] || null; }
function catalogForPrompt(){ return 'R01 | Perketat rotasi panen | tindakan standar ...'; }
function detectRecommendations(){ return [{code:'R18',title:'Telusuri kebocoran',evidence:'51% janjang hilang',priority:'tinggi',pages:[17]}]; }
function describeRelations(){ return 'KONSISTEN: ok\\nPERLU DICEK: 95% janjang terjual tanpa catatan berat'; }
function describeBlocks(){ return 'Blok dipanen (3 blok)'; }
function buildMonthlyTable(){ return 'bulan;yield\\nOkt 25;1.2'; }
function monthLong(){ return 'Mei 2026'; }
function checkDataCompleteness(){ return []; }
function describeSoil(){ return 'JENIS TANAH BLOK: Belum tercatat 100%'; }
function describeFertilizer(){ return 'KEBUTUHAN PUPUK INDIKATIF: -'; }
function describeNpk(){ return 'REKOMENDASI NPK UMUM: -'; }
function buildNpkRecommendation(){ return null; }
function buildFertilizerNeed(){ return null; }
function readHaraVegetatif(){ return 0; }
function buildFertilizerStatus(){ return null; }
function describeFertStatus(){ return 'STATUS PEMUPUKAN: -'; }
function buildBlockProduction(){ return null; }
function describeBlockProduction(){ return 'PRODUKSI PER BLOK: -'; }
function describeRkh(){ return 'PERLU DICEK: RKH (Rencana Kerja Harian) belum diisi'; }
function blockProdTableRows(){ return null; }
function mkey(p){ return p.y + '-' + p.m; }
const KPI_LIBRARY = {};
function fmt(n, d){ if (n===null||n===undefined||isNaN(n)) return '-'; const p=Math.abs(n).toFixed(d===undefined?2:d).split('.'); p[0]=p[0].replace(/(?=(?:[0-9]{3})+$)(?!^)/g,'.'); return (n<0?'-':'')+p.join(','); }
function fmtPct(n,d){ return fmt(n, d===undefined?1:d)+'%'; }
function fmtRpShort(n){ return 'Rp'+fmt(n/1e6,1)+' juta'; }
function rpParts(n){ return { value: fmt(n/1e6,1), unit: 'juta Rp' }; }
function monthShort(p){ return ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'][p.m]+' '+String(p.y).slice(2); }
function valAt(s,p){ const x = p && (s||[]).find(z=>z.p.y===p.y&&z.p.m===p.m); return x ? x.value : null; }
function seriesStats(s){ const pts=(s||[]).filter(x=>x.value!==null); if(!pts.length) return null; const v=pts.map(x=>x.value), avg=v.reduce((a,b)=>a+b,0)/v.length;
  return { n:(s||[]).length, avg, sum:v.reduce((a,b)=>a+b,0), last:pts[pts.length-1], prev:pts.length>1?pts[pts.length-2]:null, negatives:pts.filter(x=>x.value<0), max:pts[0], min:pts[0] }; }
function parseNum(v){ const n = Number(String(v).split('.').join('').replace(',','.')); return v===''||isNaN(n)?null:n; }
function findCell(values, aliases){ const l = aliases.map(a=>a.toLowerCase()); for (let r=0;r<values.length;r++) for (let c=0;c<values[r].length;c++) if (l.indexOf(String(values[r][c]).trim().toLowerCase())>=0) return {r,c}; return null; }
function valueRightOf(display, aliases, fb){ for (const row of display) for (let c=0;c<row.length-1;c++) if (aliases.map(a=>a.toLowerCase()).indexOf(String(row[c]).toLowerCase())>=0) return row[c+1]===''?fb:String(row[c+1]); return fb; }
`, 'stub.js');
for (const f of ['1_ConfigAndStyle.gs', '4_ClaudeBridge.gs', '5_MainController.gs', '6_ShapeCharts.gs']) load(fs.readFileSync(OUT + f, 'utf8'), f);

// --- stub getSheetData & buildTopics (menimpa fungsi file 3 / 5 untuk uji) ---
load(`
var GRID_SEEN = null;
function getSheetData(sh) {
  const r = sh.getDataRange(); const v = r.getValues(), d = r.getDisplayValues();
  GRID_SEEN = { v: v[0][3], d: d[0][3], v2: v[1][3] };
  return { sheetName: sh.getName(), title: 'Kebun Pak Budi', location: 'Dumai', period: '', months: 6, partialMonth: null, snapshot: false,
           yield: [{ p: { y: 2026, m: 4 }, value: 1.2 }], panen: null, muat: null, rawat: null, blocks: null };
}
function buildTopics(d) {
  const ids = ['scorecard','produksi','panen','yield','marihat','alurjjg','tanpaberat','blokunsale','restan','jjg','bjr','umur','umuryield','replanting',
               'laba','biayakomposisi','biayakg','efisiensi','biayaha','upkeep','margin','mandorpanen','mandormuat','rawat'];
  const T = ids.map(id => ({ id, section: 'S', title: 'Judul ' + id, visual: 'v ' + id, facts: 'fakta ' + id + ' Kebun Pak Budi', fallback: 'Fallback ' + id + '.',
    question: 'q ' + id, link: 'l ' + id, signal: id === 'bjr' ? { trend: 'stabil', position: 'sekitar rata-rata' } : undefined }));
  T.push({ id: 'anomali', kind: 'anomali', title: 'Anomali', visual: 'v', facts: '', fallback: '' });
  T.push({ id: 'kesimpulan', kind: 'conclusion', title: 'Kesimpulan', visual: 'v', facts: '', fallback: '' });
  return T;
}
`, 'stub2.js');

// --- sheet palsu ---
// Sheet tiruan: baris 1–3 Title/Period/Lokasi (sel jawaban D1–D3 dan F1–F3), baris 4 = header tabel (D4 = luas panen), baris 5 = target
const grid = disp => { const g = [];
  for (let r = 0; r < 5; r++) {
    if (r === 3) g.push(['year_month', 'ton/ha', 'jjg/ha', 'luas panen', 'hargajual/kg', 'total_janjang']);
    else if (r === 4) g.push(['Target TBS', disp ? '1.200' : 1200, '', cells['D5'] || '', '', '']);
    else g.push(['Title', 'x', '', cells['D' + (r + 1)] || '', '', cells['F' + (r + 1)] || '']);
  }
  return g; };
const sheet = {
  getName: () => 'Sheet Budi', getDataRange: () => ({ getValues: () => grid(false), getDisplayValues: () => grid(true) }),
  getRange: a1 => ({ getValue: () => cells[a1] || '' })
};
ctx.sheet = sheet; ctx.cells0 = cells;
const run = code => vm.runInContext(code, ctx);
const ok = (c, m) => { console.log((c ? 'OK   ' : 'GAGAL'), m); if (!c) process.exitCode = 1; };

// 1. Rencana + paket
const data = run('loadSheetData(sheet)');
const plan = run('planDeck(loadSheetData(sheet))');
ctx.plan = plan; ctx.data = data;
ok(plan.mains.length === 5 && plan.appendix.length === 24 && plan.appendix[0].id === 'scorecard', `rencana: ${plan.mains.length} slide ringkasan, ${plan.appendix.length} lampiran`);
ok(data.targets.tbs === 1200, 'target owner terbaca dari sheet (Target TBS = 1.200)');
// Deck utama: Kinerja (3) → slide analisis (4–8; Kelengkapan Pencatatan dilewati karena data bulanannya tidak ada) → Temuan dan Tindakan (9, SATU slide)
ok(plan.introPage === 3 && plan.mains.map(m => m.id).join() === 'm_uang,m_hasil,m_blok,m_rawat,m_catat' && plan.mains.map(m => m.page).join() === '4,5,6,7,8' &&
   plan.actTopic === plan.anomTopic && plan.actTopic.page === 9 && plan.conclTopic.page === 9 && plan.actTopic.title === 'Temuan dan Tindakan' &&
   plan.closingPage === 10 && plan.tocPage === 12 && plan.appendix[0].page === 13 &&
   plan.appendix[0].mainOf === plan.introGroup && plan.appendix.every((t, i) => t.page === 13 + i),
  `halaman: analisis ${plan.mains.map(m => m.page)}, temuan & tindakan ${plan.actTopic.page}, penutup ${plan.closingPage}, A1 hlm ${plan.appendix[0].page}`);
const packet = run('buildClaudePacket(data, plan)');
ctx.packet = packet;
ok(/^[0-9a-f]{8}$/.test(packet.id), 'ID paket 8 hex: ' + packet.id);
ok(packet.blocks.length === 3 && packet.cells.join() === 'D1,D2,D3', 'blok jawaban: ' + packet.cells.join(','));
ok(!/Pak Budi|Dumai/.test(packet.text) && /KEBUN_X/.test(packet.text) && /LOKASI_X/.test(packet.text), 'nama disamarkan di paket (KEBUN_X, LOKASI_X)');
ok(/TARGET OWNER .*TBS 1\.200 ton\/bulan/.test(packet.text) && /PRODUK SAWITPRO/.test(packet.text) && /Dokter Sawit/.test(packet.text) && /agenda \(outcomes\), agenda_notes/.test(packet.text) && /EMPAT PILAR KPI/.test(packet.text) && /RKH/.test(packet.text), 'paket memuat target owner, produk SawitPRO, agenda, empat pilar KPI, dan RKH');
ok(packet.text.indexOf('ID_PAKET: ' + packet.id) > 0 && /=== AKHIR PAKET ===/.test(packet.text), 'header & penutup paket ada');
const packet2 = run('buildClaudePacket(data, plan)');
ok(packet2.id === packet.id, 'ID paket stabil untuk data yang sama');
console.log('--- cuplikan rencana blok ---\n' + packet.text.split('\n').filter(l => /^- Sel D/.test(l)).join('\n').slice(0, 700));

// 2. Dialog paket
UI_ON = true; run('showClaudePacket()'); UI_ON = false;
ok(typeof CAPTURED === 'string' && CAPTURED.indexOf('Salin paket') > 0 && CAPTURED.indexOf('textarea') > 0 && CAPTURED.indexOf('D1, D2, D3') > 0, 'dialog paket tampil (tombol salin, D1, D2, D3)');

// 3. Jawaban Claude palsu -> D1..D3
const mk = (id, extra) => Object.assign({ id, trend: id === 'bjr' ? 'stabil' : 'naik', status: 'baik', main_message: 'm', headline: 'Judul pendek ' + id.slice(0, 8), bridge: 'Menyambung.',
  insight: 'KEBUN_X mencatat **123** ton. Artinya baik.', speaker_notes: 'Catatan presenter. '.repeat(10) }, extra || {});
const per = Math.ceil(plan.appendix.length / Math.ceil(plan.appendix.length / 12));
const chunks = []; for (let i = 0; i < plan.appendix.length; i += per) chunks.push(plan.appendix.slice(i, i + per));
const main = { packet_id: packet.id, storyline: [], agenda: { items: [{ title: 'Kinerja dan Laba Bulan Ini', description: 'Hasil, pendapatan, dan laba', minutes: 15, pages: [4] }, { title: 'Kebocoran Janjang', description: 'Janjang tanpa berat 95%', minutes: 20, pages: [5] }, { title: 'Penyebab Hasil Rendah', description: 'BJR jauh di bawah standar', minutes: 15, pages: [6] }, { title: 'Keputusan', description: 'Tindakan, PIC, tenggat', minutes: 20, pages: [9] }], outcomes: ['Kesepakatan wajib timbang seluruh penjualan mulai Oktober 2026', 'Daftar tindak lanjut dengan PIC dan tenggat', 'Persetujuan konsultasi agronomis untuk blok BJR rendah'] }, agenda_notes: 'Catatan agenda.', summaries: plan.mains.map(m => ({ id: m.id, headline: 'Hasil rendah: BJR 6,4 kg, 45% standar', insight: 'KEBUN_X: **BJR** rendah.', speaker_notes: 'Notes.' })),
  executive_summary: 'Ringkasan **6,4 kg**.', intro_notes: 'Intro.', anomalies: [{ finding: 'Janjang tanpa berat', evidence: '95%', argument: 'Pendapatan tersembunyi', follow_up: 'PIC: admin', pages: [17], product: 'Dokter Sawit' }],
  anomaly_notes: 'AN', conclusion: { actions: [{ code: 'r18', custom_title: '', evidence: 'e', detail: 'd PIC: x', impact: 'Risiko Berkurang', timeline: 'segera (bulan ini)', priority: 'tinggi', basis_pages: [17], product: 'dokter sawit' },
    { code: 'R20', custom_title: '', evidence: 'e', detail: 'd', impact: 'data lebih akurat', timeline: '1–3 bulan', priority: 'sedang', basis_pages: [18], product: 'Produk Fiktif' }], speaker_notes: 'CN' } };
const setAnswer = (pid) => {
  cells.D1 = JSON.stringify(Object.assign({}, main, { packet_id: pid }));
  chunks.forEach((arr, i) => { cells['D' + (i + 2)] = JSON.stringify({ packet_id: pid, slides: arr.map(t => mk(t.id)) }); });
};
setAnswer(packet.id);
ok(!/\n|\t/.test(cells.D1 + cells.D2 + cells.D3), 'blok jawaban satu baris tanpa tab');

let res = run('loadClaudeAnswer(sheet, data, plan)');
const ai = res.ai;
ok(ai && Object.keys(ai.byId).length === 24 && Object.keys(ai.summaries).length === 5, `jawaban terbaca: ${ai && Object.keys(ai.byId).length} lampiran, ${ai && Object.keys(ai.summaries).length} ringkasan`);
ok(ai.summaries.m_uang.insight.indexOf('Kebun Pak Budi') === 0, 'nama asli dikembalikan dari alias: ' + ai.summaries.m_uang.insight);
ok(ai.conclusion.actions.length === 2 && ai.conclusion.actions[0].code === 'R18' && ai.conclusion.actions[0].impact === 'risiko berkurang', 'rekomendasi dinormalkan (kode & pilihan tetap)');
ok(ai.byId.bjr.headline === 'Judul pendek bjr' && ai.byId.bjr.mismatch === false, 'judul slide & tren cocok');
ok(GRID().v === '' && GRID().d === '' && GRID().v2 === '', 'sel D1/D2 disembunyikan dari pembaca data (masking)');
function GRID() { return run('GRID_SEEN'); }
ok(ai.agenda.items.length === 4 && ai.agenda.outcomes.length === 3 && ai.agenda.items[0].minutes === 15 && ai.agenda.items[3].pages[0] === 9, 'agenda & hasil yang dituju terbaca');
ok(ai.conclusion.actions[0].product && ai.conclusion.actions[0].product[0].name === 'Dokter Sawit' && ai.conclusion.actions[1].product === null, 'produk: nama dikenali (tanpa beda huruf), produk fiktif ditolak');
ok(/Solusi SawitPRO: Dokter Sawit/.test(ai.anomalies[0].follow_up), 'produk di temuan ditambahkan ke tindak lanjut');
ok(run('RUN_WARNINGS').length === 1 && /Produk Fiktif/.test(run('RUN_WARNINGS')[0]), 'satu-satunya peringatan: produk fiktif');
// produk untuk rekomendasi cadangan
const acts = run(`attachProducts([{ code: 'R04' }, { code: 'R20' }, { code: 'R07' }, { code: 'R01' }])`);
ok(acts[0].product.map(x => x.name).join() === 'Uji Tanah Dokter Sawit,Uji Daun Dokter Sawit' && acts[1].product === null && acts[2].product === null && acts[3].product === null && !JSON.stringify(acts).includes('KebunPRO'), 'cadangan: R04 -> uji tanah + uji daun; KebunPRO tidak pernah disarankan');
// KPI berpembanding
const kd = run(`({ produksiActual: true, targets: { tbs: 250 }, produksi: [{p:{y:2026,m:7},value:210},{p:{y:2026,m:8},value:234.8}],
  yield: [{p:{y:2026,m:7},value:1.1},{p:{y:2026,m:8},value:1.3}], bjr: [{p:{y:2026,m:7},value:7.0},{p:{y:2026,m:8},value:6.4}], bjrSoldCum: 6.4, marihat: { cls:'S3', month:{y:2026,m:8}, monthLabel:'September 2026', pot:{ rbt:14.1, ton:28 }, potMon:{ rbt:14.1, ton:28/12, jjgHa:166, rjt:1 }, achTon:0.29, realTonHa:0.68 },
  revenueTotal: [{p:{y:2026,m:7},value:2.1e8},{p:{y:2026,m:8},value:2.75e8}], flow: { overSold:false, lossJjg: 9256, lossPct: 51.4, lossRp: 6.569e8,
    cur: { p:{y:2026,m:8}, overSold:false, lossJjg: 1500, lossPct: 20, lossRp: 6.0e7, gapJjg: 1500, gapPct: 20, gapRp: 6.0e7 }, prev: { p:{y:2026,m:7}, overSold:false, lossJjg: 900, lossPct: 12, lossRp: 4.0e7, gapJjg: 900, gapPct: 12, gapRp: 4.0e7 } } })`);
ctx.kd = kd; const kp = run('computeOwnerKpis(kd)');
console.log(kp.map(k => `   ${k.name}: ${k.value} ${k.unit} | ${k.note} [${k.tone}]`).join('\n'));
ok(kp[0].note === 'Target 250 ton · tercapai 94%' && kp[0].tone === 'neutral', 'TBS vs target owner');
ok(/▲ 18% vs Agu 26/.test(kp[1].note) && kp[1].tone === 'good', 'yield bulan laporan vs bulan lalu');
ok(kp[2].name === 'BJR Sep 26' && /▼ 9% vs Agu 26 \(7,0 kg\)/.test(kp[2].note) && kp[2].tone === 'bad', 'BJR bulan laporan vs bulan lalu (tanpa target)');
ok(/▲ 31% vs Agu 26/.test(kp[3].note), 'pendapatan vs bulan lalu');
ok(kp[5].name === 'Belum tercatat terjual Sep 26' && kp[5].value === '1.500' && /^20% dari dipanen ≈ .*· Agu 26: 900 jjg \(12%\)$/.test(kp[5].note) && kp[5].tone === 'bad' && !/9\.256|>1 bln|kumulatif/.test(JSON.stringify(kp[5])), `alur panen BULAN LAPORAN saja (bukan kumulatif) vs bulan lalu: ${kp[5].name} ${kp[5].value} | ${kp[5].note}`);
run('kd.targets = { tbs: null, yield: null, bjr: null, revenue: null }');
const kn = run('computeOwnerKpis(kd)');
console.log(kn.slice(0, 4).map(k => `   ${k.name}: ${k.value} ${k.unit} | ${k.note} [${k.tone}]`).join('\n'));
ok(/vs Agu 26/.test(kn[0].note) && /vs Agu 26/.test(kn[1].note) && /vs Agu 26/.test(kn[2].note) && /vs Agu 26/.test(kn[3].note), 'tanpa target: semua KPI dibanding bulan lalu');
run('kd.targets = { tbs: 250 }');
// gambar slide agenda, KPI, rekomendasi (permintaan Slides API saja)
run('RUN_WARNINGS = []');
const nreq = run(`(function(){ const b = new SlideBatch('pg','agenda'); drawAgenda(b, [{title:'Kinerja dan Laba Bulan Ini',desc:'Hasil, pendapatan, dan laba',minutes:15,pageId:'p4'},{title:'Kebocoran Janjang',desc:'Janjang tanpa berat',minutes:20},{title:'Penyebab Hasil Rendah',desc:'BJR rendah',minutes:15},{title:'Keputusan',desc:'Tindakan, PIC, tenggat',minutes:20}], ['Kesepakatan wajib timbang seluruh penjualan mulai Oktober 2026','Daftar tindak lanjut dengan PIC dan tenggat','Persetujuan konsultasi agronomis']); return JSON.stringify(b.req); })()`);
ok(/HASIL YANG DITUJU/.test(nreq) && /Durasi total 70 menit/.test(nreq) && /"pageObjectId":"p4"/.test(nreq) && run('RUN_WARNINGS').length === 0, 'slide agenda tergambar (hasil yang dituju, total 70 menit, judul dapat diklik)');
const creq = run(`(function(){ const b = new SlideBatch('pg','k'); drawFindingActions(b, [{finding:'BJR rendah',evidence:'BJR 15 kg vs standar 22 kg',title:'Wajibkan timbang',detail:'d',priority:'tinggi',timeline:'1–3 bulan',pages:[],product:{name:'Dokter Sawit',short:'konsultasi agronomis'}},{finding:'',evidence:'e',title:'Rotasi',detail:'d',priority:'sedang',pages:[],product:null}], null); return JSON.stringify(b.req); })()`);
ok(/Solusi SawitPRO: Dokter Sawit/.test(creq) && /"TEMUAN"/.test(creq) && /"TINDAKAN"/.test(creq) && /BJR 15 kg vs standar 22 kg/.test(creq) && /"→"/.test(creq),
  'slide Temuan dan Tindakan: kolom TEMUAN → TINDAKAN, bukti dan Solusi SawitPRO tampil');
// Tata letak seperti screenshot: 4 kartu, judul 2 baris, detail 3 baris, 2 kartu dengan produk -> tidak boleh tumpang tindih
run('RUN_WARNINGS = []');
const lay = run(`(function(){ const b = new SlideBatch('pg','k2'); const D = 'Rekonsiliasi harian janjang TPH, muat, dan tiket timbang, mulai Blok 17 dan 12; target selisih ≤5%. PIC: mandor muat · tenggat 31 Okt 2026';
  const P = {name:'Dokter Sawit',short:'konsultasi agronomis'};
  const F = 'Janjang dipanen tidak seluruhnya tercatat terjual', E = 'Okt 26: 10.092 jjg (22%) panen bulan sebelumnya belum tercatat terjual ≈ Rp625,95 juta';
  drawFindingActions(b, [{finding:F,evidence:E,title:'Telusuri kebocoran janjang per tahap',detail:D,priority:'tinggi',timeline:'segera (bulan ini)',pages:[14],product:null},
    {finding:F,evidence:E,title:'Seimbangkan kapasitas muat dengan panen',detail:D,priority:'tinggi',timeline:'1–3 bulan',pages:[17],product:null},
    {finding:F,evidence:E,title:'Wajibkan timbang setiap janjang terjual',detail:D,priority:'tinggi',timeline:'segera (bulan ini)',pages:[15],product:P},
    {finding:F,evidence:E,title:'Tegakkan kriteria matang panen',detail:D,priority:'sedang',timeline:'1–3 bulan',pages:[13],product:P}], pg => ({pageId:'x', label:'→ Lampiran A5'}));
  return { texts: b.texts, cards: b.req.filter(r => r.createShape && r.createShape.shapeType === 'ROUND_RECTANGLE' && r.createShape.elementProperties.size.width.magnitude > 600).map(r => r.createShape.elementProperties) }; })()`);
const bottom = Math.max.apply(null, lay.cards.map(e => e.transform.translateY + e.size.height.magnitude));
const textInside = lay.texts.every(t => lay.cards.some(e => t.y >= e.transform.translateY - 16 && t.y + t.h <= e.transform.translateY + e.size.height.magnitude + 1) || t.y < 90);
ok(lay.cards.length === 4 && bottom <= run('DECK_CONFIG.LAYOUT.BOTTOM') + 1 && textInside && !/terlalu penuh/.test(run('RUN_WARNINGS').join(' ')),
  `Temuan dan Tindakan: 4 baris panjang muat di atas footer (bawah ${bottom.toFixed(1)} ≤ ${run('DECK_CONFIG.LAYOUT.BOTTOM')}), teks di dalam kartunya`);
// Pasangan temuan → tindakan: temuan Claude (finding/evidence) dipakai; tanpa bukti dipinjam dari anomali berslide sama; sisa baris = anomali tanpa tindakan
const fa = run(`buildFindingActionRows([{title:'A1',detail:'',finding:'Temuan A',evidence:'bukti A',basis_pages:[14]},{title:'A2',detail:'',basis_pages:[17]}],
  [{finding:'Anomali X',evidence:'bukti X',follow_up:'Cek X. Solusi SawitPRO: Dokter Sawit.',pages:[17]},{finding:'Anomali Y',evidence:'bukti Y',follow_up:'Cek Y',pages:[20]}])`);
ok(fa.length === 3 && fa[0].finding === 'Temuan A' && fa[1].finding === 'Anomali X' && fa[1].evidence === 'bukti X' && fa[2].finding === 'Anomali Y' && fa[2].title === 'Cek Y' &&
   run(`findingActionHeadline([{title:'Isi alasan janjang pulangan'}], 'x')`) === 'Prioritas: isi alasan janjang pulangan',
  'baris temuan → tindakan dipasangkan (bukti tindakan, anomali satu slide, anomali sisa) dan judul memakai prioritas pertama');
const kreq = run(`(function(){ const b = new SlideBatch('pg','kpi'); drawKpiCards(b, computeOwnerKpis(kd), 160); return JSON.stringify(b.req); })()`);
ok(/vs Agu 26/.test(kreq), 'kartu KPI menampilkan pembanding');
const agf = run('fallbackAgenda(plan)');
ok(agf.items.map(i => i.title).join('|') === 'Kinerja Bulan Ini|Uang dan Hasil Kebun|Blok, Perawatan, dan Pupuk|Alur Janjang dan Produktivitas Tim|Temuan dan Tindakan|Lampiran' &&
   agf.items[0].pages[0] === 3 && agf.items[1].pages[0] === 4 && agf.items[5].pages[0] === plan.dividerPage && agf.items.length <= 6 && agf.outcomes.length === 3, `agenda tetap: ${agf.items.map(i => `${i.title} (hlm ${i.pages[0]})`).join(', ')}`);
run('RUN_WARNINGS = []');

// 4. ID tidak cocok (tanpa UI -> tidak dipakai)
setAnswer('deadbeef'); run('RUN_WARNINGS = []');
res = run('loadClaudeAnswer(sheet, data, plan)');
ok(res.ai === null && !res.abort && /tidak cocok/.test(run('RUN_WARNINGS').join(' ')), 'ID paket beda -> jawaban tidak dipakai + peringatan');
// 4b. ID tidak cocok dengan UI (Ya = tetap pakai)
UI_ON = true; run('RUN_WARNINGS = []'); res = run('loadClaudeAnswer(sheet, data, plan)'); UI_ON = false;
ok(res.ai && /berbeda/.test(CAPTURED[1]), 'dengan UI: dialog konfirmasi muncul, pilihan Ya memakai jawaban');

// 5. JSON rusak di D3
setAnswer(packet.id); cells.D3 = cells.D3.slice(0, 200); run('RUN_WARNINGS = []');
res = run('loadClaudeAnswer(sheet, data, plan)');
const w = run('RUN_WARNINGS').join(' | ');
ok(res.ai && /D3: JSON tidak valid/.test(w) && /lampiran/.test(w) && Object.keys(res.ai.byId).length === chunks[0].length, 'D3 rusak -> D1 & D2 tetap dipakai, lampiran sisanya cadangan');

// 6. Tren bertentangan & judul terlalu panjang
setAnswer(packet.id);
const d2 = JSON.parse(cells.D2); const bj = d2.slides.concat(JSON.parse(cells.D3).slides).find(s => s.id === 'bjr');
const blockWith = JSON.parse(bj ? cells.D2 : cells.D3); const sl = blockWith.slides.find(s => s.id === 'bjr');
sl.trend = 'naik'; sl.headline = 'Judul yang sangat panjang sekali sehingga pasti tidak muat dalam satu baris judul slide';
cells[bj ? 'D2' : 'D3'] = JSON.stringify(blockWith); run('RUN_WARNINGS = []');
res = run('loadClaudeAnswer(sheet, data, plan)');
ok(res.ai.byId.bjr.mismatch === true && res.ai.byId.bjr.headline === '', 'tren bertentangan dengan sinyal -> ditolak (judul/insight cadangan)');

// 7. Sel kosong
for (const k of Object.keys(cells)) delete cells[k];
run('RUN_WARNINGS = []'); res = run('loadClaudeAnswer(sheet, data, plan)');
ok(res.ai === null && !res.abort && /belum berisi/.test(run('RUN_WARNINGS').join(' ')), 'D1 kosong -> teks cadangan + peringatan');
UI_ON = true; CAPTURED = null; res = run('loadClaudeAnswer(sheet, data, plan)'); UI_ON = false;
ok(res.ai === null && CAPTURED && /belum berisi/.test(CAPTURED[1]), 'D1 kosong dengan UI: pengguna ditanya dulu');

// 8. Isi sel non-JSON tidak ikut terbaca
cells.D1 = 'Catatan biasa'; res = run('readAnswerBlocks(sheet)');
ok(res.blocks.length === 0, 'sel D berisi teks biasa tidak dianggap jawaban');
// 8b. Sel jawaban = D1, D2, D3, F1 (D4 adalah header tabel); blok ke-4 dibaca dari F1 dan disembunyikan dari pembaca data
ok(run('claudeCells().join()') === 'D1,D2,D3,F1,F2,F3' && run('claudeCellA1(3)') === 'F1' && run('claudeCellA1(5)') === 'F3', 'sel jawaban: D1, D2, D3, F1, lalu F2, F3 (bukan D4 yang berisi header tabel)');
for (const k of Object.keys(cells)) delete cells[k];
setAnswer(packet.id); cells.F1 = JSON.stringify({ packet_id: packet.id, slides: [] });
res = run('readAnswerBlocks(sheet)'); run('loadSheetData(sheet)');
ok(res.blocks.map(b => b.a1).join() === 'D1,D2,D3,F1' && GRID().v === '' && run('maskAiCells([["Title","x","",cells0.D1,"",cells0.F1]])[0][5]') === '',
  'F1 terbaca sebagai blok ke-4 dan ikut disembunyikan dari pembaca data');
// 8c. Slide lebih banyak -> F2 dan F3 ikut dipakai, dibaca berurutan, dan disembunyikan dari pembaca data
const bigPlan = Object.assign({}, plan, { appendix: plan.appendix.concat(plan.appendix, plan.appendix.slice(0, 7)).map((t, i) => Object.assign({}, t, { id: t.id + '_' + i })) });
ctx.bigPlan = bigPlan;
const bigPk = run('buildClaudePacket(data, bigPlan)');
ok(bigPk.cells.join() === 'D1,D2,D3,F1,F2,F3' && /Sel F3 \(blok SLIDE 5\/5\)/.test(bigPk.text) && !/hanya .* sel/.test(run('RUN_WARNINGS').join(' ')),
  `${bigPlan.appendix.length} slide lampiran -> sel ${bigPk.cells.join(', ')} tanpa peringatan sel kurang`);
cells.F2 = JSON.stringify({ packet_id: packet.id, slides: [] }); cells.F3 = JSON.stringify({ packet_id: packet.id, slides: [] });
res = run('readAnswerBlocks(sheet)');
ok(res.blocks.map(b => b.a1).join() === 'D1,D2,D3,F1,F2,F3' && run('JSON.stringify(maskAiCells([["T","x","",cells0.D1,"",cells0.F1],["P","x","",cells0.D2,"",cells0.F2],["L","x","",cells0.D3,"",cells0.F3]]).map(r => r[3] + r[5]))') === '["","",""]',
  'F2 dan F3 terbaca sebagai blok ke-5 dan ke-6 dan ikut disembunyikan dari pembaca data');
// 9. Grafik kesimpulan slide utama (bulan laporan vs pembanding), dengan data tiruan
const sumK = run(`MAIN_SUMMARY.m_kinerja({ produksiActual: true, produksi: [{p:{y:2026,m:7},value:210},{p:{y:2026,m:8},value:234.8}],
  revenueTotal: [{p:{y:2026,m:7},value:2.1e8},{p:{y:2026,m:8},value:2.75e8}], costTotal: [{p:{y:2026,m:7},value:3.0e7},{p:{y:2026,m:8},value:3.6e7}],
  profit: [{p:{y:2026,m:7},value:1.8e8},{p:{y:2026,m:8},value:2.39e8}] })`);
ok(sumK && sumK.rows.length === 4 && sumK.rows[2].goodUp === false && /Sep 26/.test(sumK.curLabel) && /Agu 26/.test(sumK.refLabel), 'grafik kesimpulan Kinerja: 4 indikator, Sep 26 vs Agu 26, biaya = makin kecil makin baik');
ctx.sumK = sumK; run('RUN_WARNINGS = []');
const cmp = run(`(function(){ const b = new SlideBatch('pg','sum'); drawCompareRows(b, sumK); return { req: JSON.stringify(b.req), texts: b.texts }; })()`);
const A = run('DECK_CONFIG.LAYOUT.CONTENT');
ok(/▲ 20%/.test(cmp.req) && /Sep 26 \(bulan laporan\)/.test(cmp.req) && cmp.texts.every(t => t.y >= A.top - 1 && t.y + t.h <= A.top + A.height + 1 && t.x + t.w <= A.left + A.width + 1),
  'grafik kesimpulan tergambar di area konten (legenda, selisih %, tidak keluar batas)');

// 10. Uji integrasi: file 1–9 ASLI (tanpa tiruan) dengan sheet tiruan berformat terbaru (blok + jenis tanah)
const ctx2 = Object.assign({}, ctx); delete ctx2.sheet; vm.createContext(ctx2);
for (const f of ['1_ConfigAndStyle.gs', '3_TextAndDataMapper.gs', '4_ClaudeBridge.gs', '5_MainController.gs', '6_ShapeCharts.gs',
                 '7_RecommendationCatalog.gs', '8_StandarMarihat.gs', '9_TanahPupuk.gs', '10_ProduksiBlok.gs', '11_BiayaPerawatan.gs', '12_KelengkapanData.gs']) vm.runInContext(fs.readFileSync(OUT + f, 'utf8'), ctx2, { filename: f });
vm.runInContext('function setupTemplate() {}', ctx2);   // file 2 (SlidesApp/Drive) tidak dijalankan di Node
const W = 20, blank = () => Array(W).fill('');
const G = []; for (let i = 0; i < 60; i++) G.push(blank());
const put = (r, c, v) => { G[r][c] = v; };
put(0, 0, 'Title'); put(0, 1, 'Kebun Uji'); put(0, 2, 'Dosis NPK Aktual'); put(0, 3, 5); put(1, 2, 'Harga Pupuk NPK'); put(1, 3, 12000); put(1, 0, 'Period'); put(1, 1, 'Mar 2026 - Sep 2026'); put(2, 0, 'Lokasi'); put(2, 1, 'Dumai');
['year_month', 'ton/ha', 'jjg/ha', 'luas panen', 'hargajual/kg', 'total_janjang', 'total_sale_jjg', 'janjang_terjual_tanpa_berat', 'total_tonasehasil', 'avg_bjr_kg',
 'block sale (name, luas, tahun tanam, soil type, total janjang)', 'block unsale (name, luas, tahun tanam, soil type, total janjang)'].forEach((h, c) => put(3, c, h));
['Month', 'jjg Dipanen', 'jjg Dimuat', 'jjg Masuk trip', 'jjg Terjual', 'jjg Terjual tanpa berat'].forEach((h, i) => put(3, 14 + i, h));
// Blok + janjang dipanen per blok (bagian ke-5). A1 rutin dipanen tetapi janjang rendah; B1 dipanen jarang (rotasi);
// A2 lewat umur ekonomis; Robert C produktif (±110% standar). Jumlah per bulan disamakan dengan total janjang kebun.
const blokJjg = (i, pn) => { const a1 = 300, a2 = 200, b1 = i % 3 === 0 ? 900 : 0, b2 = i % 2 ? 400 : 0, c1 = 0;
  const rc = pn - a1 - a2 - b1 - b2 - c1; return { a1, a2, b1, b2, rc }; };
const saleOf = (i, pn) => { const j = blokJjg(i, pn); return `A1, 20 ha, 2007, Gambut, ${j.a1}; A2, 15 ha, 1998, Podsolik Merah Kuning, ${j.a2}; B1, 10 ha, 2015, -, ${j.b1}; Robert C, 50 ha, 2010, -, ${j.rc}`; };
const unsaleOf = (i, pn) => `B2, 12 ha, 2016, Gambut, ${blokJjg(i, pn).b2}; C1, 5 ha, 0, -`;
const M = [ // bulan, panen, terjual berberat, tanpa berat, ton, harga
  [2, 6000, 5600, 100, 110, 2900], [3, 6200, 5900, 50, 118, 2950], [4, 5800, 5500, 0, 112, 2800], [5, 6500, 6000, 200, 121, 2750],
  [6, 6400, 6100, 100, 125, 2960], [7, 6100, 5300, 300, 108, 2890], [8, 6600, 4800, 400, 96, 2910]];
M.forEach(([m, pn, sold, nw, ton, h], i) => {
  const r = 4 + i, date = `1/${m + 1}/2026`, lp = 53;
  [date, ton / lp, sold / lp, lp, h, pn, sold, nw, ton, (ton * 1000) / sold, saleOf(i, pn), i % 2 ? unsaleOf(i, pn) : ''].forEach((v, c) => put(r, c, v));
  [date, pn, pn - 100, pn - 100, sold, nw].forEach((v, k) => put(r, 14 + k, v));
});
put(24, 0, 'Analisis Pengeluaran');
['year_month', 'total_harvested_area_ha', 'total_supply_ton', 'upkeep_cost_idr', 'harvest_cost_idr', 'load_cost_idr', 'total_cost_idr', 'revenue_idr', 'total_cost_per_kg', 'revenue_per_kg', 'total_cost_per_ha', 'revenue_per_ha']
  .forEach((h, c) => put(25, 5 + c, h));
M.forEach(([m, pn, sold, nw, ton, h], i) => {
  const cost = 2.0e7 + i * 1e6, rev = ton * 1000 * h;
  [`1/${m + 1}/2026`, 53, ton, 0, cost, 0, cost, rev, cost / (ton * 1000), h, cost / 53, rev / 53].forEach((v, c) => put(26 + i, 5 + c, v));
});
put(44, 5, 'Top Mandor Panen'); ['Nama', '2 Bulan Lalu', 'Bulan Lalu', 'Bulan Ini'].forEach((h, c) => put(45, 5 + c, h));
put(46, 5, 'Robert C'); put(46, 6, '600 jjg/hari; 22 hari'); put(46, 7, '650 jjg/hari; 21 hari'); put(46, 8, '300 jjg/hari; 5 hari');
put(47, 5, 'Budi'); put(47, 6, '420 jjg/hari; 20 hari'); put(47, 7, '380 jjg/hari; 22 hari'); put(47, 8, '-');
const disp = G.map(r => r.map(v => (typeof v === 'number' ? String(v) : v)));
ctx2.sheet2 = { getName: () => 'Kebun Uji', getDataRange: () => ({ getValues: () => G.map(r => r.slice()), getDisplayValues: () => disp.map(r => r.slice()) }), getRange: () => ({ getValue: () => '' }) };
const run2 = code => vm.runInContext(code, ctx2);
run2('RUN_WARNINGS = []; var D2 = loadSheetData(sheet2); var P2 = planDeck(D2);');
const D2 = run2('D2'), P2 = run2('P2');
ok(D2.blocks && D2.blocks.blocks.length === 6 && D2.blocks.blocks.find(b => b.name === 'A1').soil === 'Gambut', `blok format terbaru terbaca: ${D2.blocks && D2.blocks.blocks.length} blok unik, jenis tanah per blok`);
ok(D2.soil && D2.soil.groups.map(g => g.name).join() === 'Gambut,Podsolik Merah Kuning,Belum tercatat' && Math.round(D2.soil.unknownHa) === 65,
  `jenis tanah: ${D2.soil && D2.soil.groups.map(g => `${g.name} ${g.ha} ha`).join(', ')}`);
ok(D2.fertilizer && D2.fertilizer.totalTon > 0 && D2.fertilizer.haNoAge === 5, `kebutuhan pupuk indikatif ${D2.fertilizer && D2.fertilizer.totalTon.toFixed(1)} ton/tahun (blok tanpa tahun tanam tidak dihitung)`);
const c2 = D2.flow.cur, p2 = D2.flow.prev;
ok(c2 && c2.p.m === 8 && c2.lossJjg === 0 && c2.agedStock === 0 && c2.pendingJjg === c2.balance && c2.balance === 3250 && p2.p.m === 7 && p2.lossJjg === 0 && p2.pendingJjg === 1850,
  `kebocoran per bulan: Sep 26 belum terjual ${c2 && c2.pendingJjg} + tertahan >1 bln ${c2 && c2.lossJjg} jjg vs Agu 26 ${p2 && p2.lossJjg} jjg (bukan kumulatif ${D2.flow.lossJjg} jjg)`);
// Restan terbawa: panen Jun belum terjual lalu terjual Jul -> Jun "belum terjual" (bukan kerugian), Jul tidak ada kerugian
const pm = m => ({ y: 2026, m }), ser = arr => arr.map((v, i) => ({ p: pm(5 + i), label: 'x', value: v }));
ctx2.dR = { flowPanen: ser([18000, 23000, 20000]), flowMuat: ser([0, 41000, 19000]), flowTrip: [], flowSold: ser([0, 41000, 19000]), flowSoldNoWeight: [],
  produksi: ser([0, 700, 330]), bjr: ser([null, 17, 17]), hargaJual: ser([2500, 2500, 2500]), revKg: [], totalJjg: ser([18000, 23000, 20000]), bjrSoldMonthly: [] };
const FR = run2('buildFlow(dR)'), FRm = FR.monthly;
ok(FRm[0].pendingJjg === 18000 && FRm[0].lossJjg === 0 && FRm[1].carrySold === 18000 && FRm[1].lossJjg === 0 && !FRm[1].overSold && FRm[2].pendingJjg === 1000 && FRm[2].lossJjg === 0,
  `restan Jun terjual Jul: Jun belum terjual ${FRm[0].pendingJjg} (kerugian ${FRm[0].lossJjg}), Jul sisa terjual ${FRm[1].carrySold}, Agu kerugian ${FRm[2].lossJjg}`);
ctx2.dR.flowSold = ser([0, 20000, 19000]); ctx2.dR.flowMuat = ser([0, 20000, 19000]);
const FR2 = run2('buildFlow(dR)').monthly;
ctx2.dR.partialFlow = { p: pm(8), panen: 2000, sold: 12000 };
const FR3 = run2('buildFlow(dR)').cur;
ok(FR3.soldLater === 10000 && FR3.lossJjg === 0 && FR3.agedStock === 0 && FR3.pendingJjg === 20000 - 8000,
  `sisa yang sudah terjual di bulan berjalan tidak dihitung kerugian: ${FR3.soldLater} jjg terjual Sep -> tertahan ${FR3.lossJjg} jjg`);
delete ctx2.dR.partialFlow;
ok(FR2[2].lossJjg === 2000 && FR2[2].agedStock === 2000 && FR2[2].pendingJjg === 20000 && FR2[2].lossRp > 0,
  `janjang lama terjual lebih dulu: Jul menjual sisa Jun dulu, Agu baru tertahan >1 bulan ${FR2[2].lossJjg} jjg (jumlah minimal), panen Agu belum terjual ${FR2[2].pendingJjg}`);
const k2 = run2('computeOwnerKpis(D2)').find(k => /tercatat/i.test(k.name));
ok(k2 && /^Belum tercatat terjual Sep 26$/.test(k2.name) && /% dari dipanen/.test(k2.note) && /· Agu 26: /.test(k2.note), `KPI alur panen tidak tercatat: ${k2 && `${k2.name} ${k2.value} ${k2.unit} | ${k2.note}`}`);
ok(P2.mains.every(m => (m.visual && m.visual.desc && m.visual.line) || m.chartTopic) && !P2.mains.find(m => m.id === 'm_rawat').visual && P2.mains.find(m => m.id === 'm_rawat').chartTopic.id === 'pupuk',
  `semua slide utama punya visual (tanpa data upkeep, slide Perawatan memakai tabel status pupuk): ${P2.mains.map(m => `${m.id}=${m.visual ? 'visual' : m.chartTopic.id}`).join(', ')}`);
ok(P2.appendix.some(t => t.id === 'tanah') && P2.appendix.some(t => t.id === 'pupuk') && P2.appendix.find(t => t.id === 'tanah').mainOf.id === 'm_rawat', 'lampiran Jenis Tanah & Status Pupuk masuk slide Perawatan dan Pemupukan');
const pk2 = run2('buildClaudePacket(D2, P2)');
ok(/ALUR JANJANG BULAN LAPORAN/.test(pk2.text) && /PER BULAN saja/.test(pk2.text) && /JENIS TANAH BLOK/.test(pk2.text) && /REKOMENDASI PUPUK PREDIKSI/.test(pk2.text) && /NERACA HARA/.test(pk2.text) && /grafik kesimpulan/.test(pk2.text) && /Uji Tanah Dokter Sawit/.test(pk2.text) && !/Robert C/.test(pk2.text),
  'paket: kebocoran bulan laporan, jenis tanah, kebutuhan pupuk, grafik kesimpulan, produk uji tanah; nama tetap disamarkan');
const fd2 = run2('describeFlow(D2)').split('\n').filter(l => !/^Definisi:/.test(l)).join('\n');
ok(!/s\.d\. akhir|saldo|sisa sebelumnya|kumulatif|tertahan >1|lebih dari sebulan/i.test(fd2) && !/\b1\.150 janjang \(3%\)/.test(fd2) && /ALUR JANJANG BULAN LAPORAN/.test(fd2) && /Pembanding bulan sebelumnya/.test(fd2),
  'paket alur janjang: hanya bulan laporan + bulan sebelumnya, tanpa angka kumulatif/saldo');
const hk = run2(`(function(){ const o = buildRecordTeam; buildRecordTeam = () => ({ flow: { p:{y:2026,m:9}, prevP:{y:2026,m:8}, gap: 7785, gapPct: 100, prevGap: 3987, prevGapPct: 96.3, panen: 7785, sold: 0 } });
  try { return dataHeadline('m_catat', D2); } finally { buildRecordTeam = o; } })()`);
ok(hk.length <= 45 && /^100% panen Okt .*Sep 96%/.test(hk), `judul slide 8 tetap berpembanding bulan lalu walau angka 3 digit: "${hk}" (${hk.length} karakter)`);
const rc2 = run2('detectRecommendations(D2, P2.topics, detectAnomalies(P2.topics, D2))').map(r => r.code);
ok(rc2.indexOf('R22') >= 0 && rc2.indexOf('R24') >= 0, `rekomendasi terindikasi: ${rc2.join(', ')} (R22 uji tanah, R24 pupuk sesuai tanah)`);
const ap2 = run2(`attachProducts([{ code: 'R22' }, { code: 'R24' }, { code: 'R04' }])`);
ok(ap2[0].product[0].name === 'Uji Tanah Dokter Sawit' && ap2[1].product.map(x => x.name).join() === 'Dokter Sawit,Pupuk SawitPRO' && ap2[2].product === null, 'produk cadangan: uji tanah, pupuk; maks. 2 kartu berproduk');
run2('RUN_WARNINGS = []');
const lay2 = run2(`(function(){ const out = []; P2.mains.forEach(m => { const b = new SlideBatch('pg', m.id); if (m.visual) m.visual.draw(b); else m.chartTopic.draw(b); out.push(b.texts || []); }); return out; })()`);
const A2 = run2('DECK_CONFIG.LAYOUT.CONTENT');
ok(lay2.every(ts => ts.every(t => t.y >= A2.top - 1 && t.y + t.h <= A2.top + A2.height + 1)), 'grafik kesimpulan kelima slide utama muat di area konten');
const tbl2 = run2(`(function(){ const t = P2.appendix.find(x => x.id === 'pupuk'); const b = new SlideBatch('pg','pupuk'); t.draw(b); const t2 = P2.appendix.find(x => x.id === 'alurjjg'); const b2 = new SlideBatch('pg','alur'); t2.draw(b2); return JSON.stringify(b.req) + JSON.stringify(b2.req); })()`);
ok(/"text":"Kesimpulan"/.test(tbl2) && /Pastikan dengan Uji Daun dan Uji Tanah Dokter Sawit/.test(tbl2) && /"text":"6.600"/.test(tbl2), 'lampiran Status Pemupukan tergambar (kesimpulan + saran uji); corong alur janjang memakai bulan laporan (6.600 dipanen)');
const N2 = D2.npk, rowOf = (age, soil) => N2.rows.find(r => r.age === age && r.soil === soil);
ok(N2 && N2.actual === 5 && N2.price === 12000, 'dosis NPK aktual 5 kg & harga Rp12.000/kg terbaca dari nilai asli sel (bukan tampilan "12.000")');
const g1419 = rowOf('TM 14–20 th', 'Gambut'), m913 = rowOf('TM 9–13 th', 'Belum tercatat'), pmk = rowOf('TM >20 th', 'Podsolik Merah Kuning');
ok(m913 && m913.dose.urea === 2.5 && m913.dose.sp36 === 2.25 && m913.dose.mop === 2.25 && m913.dose.kies === 1.5,
  'prediksi tanah mineral = tabel Permentan 131/2013 (TM 9–13 th: Urea 2,5; SP-36 2,25; MOP 2,25; Kieserit 1,5 kg/pohon/th)');
ok(g1419 && Math.abs(g1419.dose.urea - 2.75) < 1e-9 && Math.abs(g1419.dose.mop - 2.2) < 1e-9 && Math.abs(g1419.npk - 2.2 * 0.6 / 0.27) < 1e-9 && g1419.status === 'sesuai',
  `gambut = Permentan × 1,1 dan setara NPK 13-6-27-4 ${g1419 && g1419.npk.toFixed(2)} kg (status sesuai untuk dosis aktual 5 kg)`);
ok(pmk && pmk.status === 'berlebih' && pmk.gapRp > 0 && N2.lebihHa === 15 && N2.haNoAge === 5,
  `umur >20 th (interpolasi): dosis aktual 5 kg BERLEBIH ≈ Rp${pmk && Math.round(pmk.gapRp).toLocaleString('id-ID')}/tahun; blok tanpa tahun tanam tidak dihitung`);
ok(g1419.veg && g1419.veg.N === 223 && g1419.serapanPot && g1419.serapanPot.K2O > g1419.veg.K2O && g1419.serapanReal,
  'neraca hara: vegetatif dari tabel sheet "pupuk" + terangkut panen (realisasi & potensi Marihat)');
console.log(N2.rows.map(r => `   ${r.ageShort} | ${r.soil} | ${r.ha} ha | Urea ${r.dose.urea.toFixed(2)} SP36 ${r.dose.sp36.toFixed(2)} MOP ${r.dose.mop.toFixed(2)} Kies ${r.dose.kies.toFixed(2)} | NPK ${r.npk.toFixed(2)} | ${r.status}${r.gapRp ? ' Rp' + Math.round(r.gapRp) : ''}`).join('\n'));
const np2 = run2(`(function(){ const t = P2.appendix.find(x => x.id === 'pupuk'); const b = new SlideBatch('pg','npk'); t.draw(b); return t.title + '|' + JSON.stringify(b.req) + t.facts; })()`);
const FS2 = D2.fertStatus;
ok(/^Status Pemupukan Kebun\|/.test(np2) && /STATUS PEMUPUKAN \(PESAN UTAMA/.test(np2) && /bukti pendukung/.test(np2) && /Dosis NPK aktual/.test(np2) && /Permentan 131\/2013/.test(np2) && /NERACA HARA/.test(np2),
  `lampiran Status Pemupukan: ${FS2.label} (${FS2.reason}); bukti: ${FS2.evidence.map(e => e.indikator).join(', ')}`);
// Status pemupukan dari data tiruan: kurang (hasil rendah), berlebih (dosis aktual), tidak ada indikasi, belum dapat dinilai
const st = obj => { ctx2.dS = obj; return run2('buildFertilizerStatus(dS)'); };
const Mlow = { nMonths: 12, month: { y: 2026, m: 8 }, monthLabel: 'September 2026', achTon: 0.29, achBjr: 0.55, achJjg: 0.6, realTonHa: 0.68, realJjgHa: 70, pot: { ton: 28, rbt: 20, rjt: 10, jjgHa: 1400 }, potMon: { ton: 28 / 12, rbt: 20, rjt: 10 / 12, jjgHa: 1400 / 12 }, realBjr: 11, realRjt: 0.5, cls: 'S3', year: { tonHa: 8.1 } };
const Mok = Object.assign({}, Mlow, { achTon: 0.95, achBjr: 0.97, achRjt: 0.95 });
const base = { hargaJual: [], revKg: [], upkeep: { headers: ['activity_group', 'total_upkeep_cost'], rows: [['Pemupukan', '25000000'], ['Panen', '10000000']] } };
const sK = st(Object.assign({}, base, { marihat: Mlow })), sOk = st(Object.assign({}, base, { marihat: Mok })), sB = st(Object.assign({}, base, {}));
const sL = st(Object.assign({}, base, { marihat: Mok, npk: { actual: 6, rows: [{ lo: 3, hi: 4 }], ha: 50, kurangHa: 0, lebihHa: 40, lebihRp: 5e7 } }));
ok(sK.verdict === 'kurang' && /29% dari standar/.test(sK.reason) && sOk.verdict === 'sesuai' && sB.verdict === 'belum' && sL.verdict === 'berlebih' && /di atas prediksi untuk 40 ha/.test(sL.reason),
  `status pemupukan: "${sK.label}" / "${sL.label}" / "${sOk.label}" / "${sB.label}"`);
ok(sK.evidence.find(e => e.indikator === 'Pemupukan tercatat').arah === 'netral' && st(Object.assign({}, base, { marihat: Mlow, upkeep: { headers: [], rows: [['Panen', '1000']] } })).evidence.find(e => e.indikator === 'Pemupukan tercatat').kebun === 'tidak tercatat',
  'bukti catatan pemupukan dari biaya upkeep (tidak tercatat = mendukung indikasi kurang)');
const r23 = run2(`attachProducts([{ code: 'R23' }])`)[0];
ok(r23.product.map(x => x.name).join() === 'Uji Tanah Dokter Sawit,Uji Daun Dokter Sawit', 'R23 (status pupuk) -> produk Uji Tanah + Uji Daun Dokter Sawit');
ctx2.dS = Object.assign({}, D2, { fertStatus: sK, marihat: Mlow });
ok(/^Indikasi kurang pupuk: hasil 29% dari standar$/.test(run2('dataHeadline("pupuk", dS)')) && /Indikasi kurang pupuk/.test(run2('MAIN_SUMMARY.m_penyebab(dS).caption')) && /Uji Daun/.test(run2('MAIN_SUMMARY.m_penyebab(dS).caption')),
  `judul "${run2('dataHeadline("pupuk", dS)')}" dan keterangan slide Penyebab memuat status pupuk + ajakan uji`);
// Data < 3 bulan: produktivitas disetahunkan hanya indikatif (tidak jadi dasar status), BJR tetap berlaku
const sShort = st(Object.assign({}, base, { marihat: Object.assign({}, Mlow, { nMonths: 1, achBjr: 0.95 }) }));
const sShortB = st(Object.assign({}, base, { marihat: Object.assign({}, Mlow, { nMonths: 1 }) }));
ok(sShortB.verdict === 'kurang' && !/indikatif/.test(sShortB.evidence[0].arti) && /^Produktivitas Sep 26$/.test(sShortB.evidence[0].indikator) && /ton\/ha\/bln/.test(sShortB.evidence[0].kebun),
  `data 1 bulan: Marihat dibandingkan per bulan laporan, jadi tetap dapat disimpulkan -> "${sShortB.label}" (${sShortB.evidence[0].kebun} vs ${sShortB.evidence[0].acuan})`);
const sNw = st(Object.assign({}, base, { marihat: Object.assign({}, Mlow, { achTon: 0.95 }), noWeight: { share: 96 } }));
const sBjr = st(Object.assign({}, base, { marihat: Object.assign({}, Mlow, { achTon: 0.95 }) }));
ok(sNw.verdict !== 'kurang' && /dari 4% janjang ditimbang/.test(sNw.evidence.find(e => e.indikator === 'BJR').arti) && sBjr.verdict === 'kurang' && /^BJR 55%/.test(sBjr.reason),
  `BJR dari 4% janjang ditimbang tidak jadi dasar status ("${sNw.label}"); BJR dari data timbang cukup -> "${sBjr.label}"`);
ctx2.dS = Object.assign({}, D2, { fertStatus: Object.assign({}, sK, { reason: '2 blok (35% luas) rutin dipanen tetapi janjangnya di bawah 60% standar', priorityBlocks: ['A1', 'B3'] }), marihat: Object.assign({}, Mok) });
ok(run2('dataHeadline("pupuk", dS)') === 'Indikasi kurang pupuk di 2 blok rutin panen', `status kurang dari bukti blok saja -> judul "${run2('dataHeadline("pupuk", dS)')}" (bukan BJR)`);
ok(rc2.indexOf('R24') >= 0 && /di atas acuan/.test(run2('detectRecommendations(D2, P2.topics, detectAnomalies(P2.topics, D2))').find(r => r.code === 'R24').evidence), 'R24 hanya bila dosis aktual menyimpang (di atas prediksi)');
// Tabel sheet "pupuk" dibaca langsung bila ada (mengganti tabel bawaan), lalu kembalikan tabel bawaan
const pupukGrid = [['Keperluan Hara untuk Vegetative Growth Berdasarkan Umur Tanaman', '', '', '', ''], ['Age', 'N', 'P2O5', 'K2O', 'MgO'], ['', '', '', '', ''],
  [4, 543, 134.9, 1664, 242], [5, 446, 116, 1308, 185], [6, 293, 68, 779, 115], [7, 300, 53, 623, 94]];
ctx2.ssMock = { getSheetByName: n => (n === 'pupuk' ? { getDataRange: () => ({ getValues: () => pupukGrid }) } : null) };
ok(run2('readHaraVegetatif(ssMock)') === 4 && run2('haraVegetatifAt(7).N') === 300 && run2('haraVegetatifAt(30).N') === 300,
  'tabel hara vegetatif dibaca dari sheet "pupuk" (umur di atas tabel memakai baris terakhir)');
run2('HARA_VEGETATIF = HARA_VEGETATIF_DEFAULT');
ok(run2('dataHeadline("m_catat", D2)') && /Sep|September/.test(run2('dataHeadline("m_catat", D2)')), `judul otomatis Pencatatan & Tim: "${run2('dataHeadline("m_catat", D2)')}"`);

// 10b. Temuan audit data asli: label pembanding, tabel upkeep berketerangan, blok tanpa janjang, pemicu rekomendasi
ok(run2('refMonthLabel({y:2026,m:8},{y:2026,m:7})') === 'Agu 26 (bulan lalu)' && run2('refMonthLabel({y:2026,m:8},{y:2026,m:6})') === 'Jul 26 (pembanding terakhir; Agu 26 kosong)',
  'pembanding "bulan lalu" hanya untuk bulan kalender sebelumnya; bulan kosong disebut terus terang');
const upGrid = [['Upkeep Cost 12 bulan juga', ''], ['activity_group', 'total_upkeep_cost'], ['PRUNING', '1618000'], ['Pemupukan', '500000'], ['', '']];
ctx2.upGrid = upGrid;
ok(run2('readTableBelow(upGrid, DECK_CONFIG.HEADERS.UPKEEP_LABEL, DECK_CONFIG.HEADERS.UPKEEP_HEADER).rows.length') === 2 &&
   run2(`readTableBelow([['Upkeep Cost (catatan lain)'],['activity_group','total_upkeep_cost'],['A','1']].map(r => r.concat(['',''])), ['Upkeep Cost'], ['activity_group']).rows.length`) === 1,
  'tabel upkeep terbaca walau judulnya diberi catatan ("Upkeep Cost 12 bulan juga")');
const BA = run2(`buildBlockAnalytics({ blocksRaw: [1, 2, 3].map(m => ({ p: { y: 2026, m }, label: 'x', value: 'X1, 10 ha, 2015, -, 0; Y1, 5 ha, 2015, -, 100; Z1, 3 ha, 2027, -, 50' })) })`);
ok(BA.zeroJjg.map(b => b.name).join() === 'X1' && BA.zeroJjgHa === 10 && BA.yearAfterHarvest.map(b => b.name).join() === 'Z1',
  'blok dengan janjang 0 di semua bulan dikeluarkan dari pembagi; tahun tanam setelah panen pertama ditandai');
const reco = c => run2(`RECO_CATALOG.find(r => r.code === '${c}')`);
ctx2.r09 = reco('R09'); ctx2.r04 = reco('R04'); ctx2.r17 = reco('R17');
ok(run2(`r09.when({ flow: null }, { detected: [{ text: 'PERLU DICEK: janjang dimuat melebihi dipanen 5.021 jjg; cek pencatatan panen dan restan awal periode.' }] })`) === null &&
   run2(`!!r09.when({ flow: null }, { detected: [{ text: 'PERLU DICEK: restan menumpuk 3 bulan' }] })`),
  'R09 (kapasitas muat) tidak terpicu oleh temuan "dimuat melebihi dipanen"');
ok(run2(`r04.when({ yield: [], upkeep: null, marihat: { reliable: false, achTon: 0.28, realTonHa: 0.45, month: { y: 2026, m: 9 }, pot: { ton: 19.6 }, potMon: { ton: 19.6 / 12 }, cls: 'S3' } })`) === null &&
   run2(`r04.when({ yield: [], upkeep: null, marihat: { reliable: true, achTon: 0.28, realTonHa: 0.45, month: { y: 2026, m: 9 }, pot: { ton: 19.6 }, potMon: { ton: 19.6 / 12 }, cls: 'S3' } }).priority`) === 'tinggi',
  'R04 tidak terpicu dari produktivitas yang disetahunkan dari data pendek');
ctx2.yUp = [5, 6, 7, 8, 9, 10].map((v, i) => ({ p: { y: 2026, m: i }, label: 'x', value: v }));
ok(run2(`r17.when({ reportP: { y: 2026, m: 5 }, yield: yUp, marihat: { achTon: 0.29 } })`) === null && !!run2(`r17.when({ reportP: { y: 2026, m: 5 }, yield: yUp, marihat: { achTon: 0.95 } })`),
  'R17 (pertahankan praktik baik) tidak muncul bila hasil masih < 70% standar');

// 10c. File script belum lengkap -> pesan menyebut nama file (bukan "buildBlockProduction is not defined")
const missMsg = run2(`(function(){ const f = buildBlockProduction; buildBlockProduction = undefined;
  try { checkProjectFiles(); return ''; } catch (e) { return e.message; } finally { buildBlockProduction = f; } })()`);
ok(/10_ProduksiBlok\.gs/.test(missMsg) && !/9_TanahPupuk/.test(missMsg) && run2('checkProjectFiles()') === undefined,
  `file belum lengkap -> pesan jelas: "${missMsg.slice(0, 70)}..."`);

// 10d. Sheet seperti KT Segati: semua blok 0 ha, bulan Agustus tidak ada, BJR 40 kg dari sedikit janjang ditimbang
const BZ = run2(`buildBlockAnalytics({ totalJjg: [], blocksRaw: [{ p: { y: 2026, m: 8 }, label: 'x', value: 'TAUNAN 1, 0 ha, 2009, -, 72; SEMUTAN, 0 ha, 2009, Gambut, 89' }] })`);
ctx2.dZ = { blocks: BZ, unsale: null };
const SZ = run2('buildSoilAnalytics(dZ)');
ok(SZ.byCount && SZ.unknownPct === 50 && SZ.groups.every(g => g.pct === 50) && run2('buildFertilizerPlan(Object.assign({}, dZ, { yield: [], luasPanen: [], hargaJual: [], revKg: [] })).empty') === true,
  'blok 0 ha: porsi jenis tanah dihitung per jumlah blok, kebutuhan pupuk tidak dihitung (tidak error)');
ctx2.dG = { flowPanen: [ser([1713, 66])[0], ser([1713, 66])[1], { p: pm(8), label: 'x', value: 4142 }], flowMuat: [], flowTrip: [], flowSoldNoWeight: [],
  produksi: [], bjr: [], hargaJual: [], revKg: [], totalJjg: [], bjrSoldMonthly: [] };
ctx2.dG.flowMuat = [{ p: pm(5), value: 0 }, { p: pm(6), value: 0 }, { p: pm(8), value: 3033 }].map(x => Object.assign({ label: 'x' }, x));
ctx2.dG.flowSold = ctx2.dG.flowMuat;
const FG = run2('buildFlow(dG)');
ok(FG.cur.afterGap && FG.cur.carryIn === 0 && FG.cur.lossJjg === 0 && FG.cur.pendingJjg === 1109 && FG.monthly.filter(s => s.salesMissing).length === 2 && !FG.prev,
  'bulan kosong di antaranya (Agustus): sisa Juni–Juli tidak dibawa ke September, pembanding disebut "terakhir"');

// BJR di atas batas wajar (> 35 kg) tidak dipakai dan ditandai
const GB = G.map(r => r.slice()); GB[10][9] = 40.5;
ctx2.sheetB = { getName: () => 'Kebun Uji', getDataRange: () => ({ getValues: () => GB.map(r => r.slice()), getDisplayValues: () => GB.map(r => r.map(v => (typeof v === 'number' ? String(v) : v))) }), getRange: () => ({ getValue: () => '' }) };
const DB = run2('loadSheetData(sheetB)');
ok(DB.bjr.every(x => x.value === null || x.value <= 35) && DB.zeroFixes.some(z => /BJR tidak wajar \(di atas 35 kg\)/.test(z) && /40,5 kg/.test(z)),
  'BJR 40,5 kg ditandai tidak wajar dan tidak dipakai untuk tonase/rupiah');

// 10e. Sisa format chat AI: penanda sitasi dibuang, alias yang ditulis ulang ("Kebun X") tetap dikembalikan ke nama asli
ok(run2(`cleanAiArtifacts({ a: 'laba Rp7,9 juta[cite: 2], namun [cite_start]data blok[cite: 2].\\nBaris kedua【4†source】.' }).a`) === 'laba Rp7,9 juta, namun data blok.\nBaris kedua.' &&
   run2(`restoreAliases({ a: 'Kinerja Kebun X dan KEBUN_X; Blok N01 oleh MANDOR_A' }, [{ real: 'KT Segati Kiri', alias: 'KEBUN_X' }, { real: 'L2 Robert', alias: 'BLOK_N01' }, { real: 'Ador', alias: 'MANDOR_A' }]).a`) === 'Kinerja KT Segati Kiri dan KT Segati Kiri; L2 Robert oleh Ador',
  'penanda "[cite: 2]" dibuang; "Kebun X" dikembalikan ke nama kebun asli');

// 10f. Kerapian slide: baris teks dihitung per kata, nama kebun panjang di cover diperkecil, tabel temuan muat, sumbu Rp kecil
ok(run2(`estLines('Kesepakatan prioritas pembenahan administrasi timbang dan rekonsiliasi alur janjang', 10.1, 162.25)`) === 4,
  'perkiraan baris memakai pemotongan per kata (cocok dengan tampilan kartu Hasil yang dituju: 4 baris)');
const coverShape = { size: null, getText: () => ({ asString: () => 'Business Farm Estate KT Segati Kiri', getTextStyle: () => ({ setFontSize: v => { coverShape.size = v; } }) }), getWidth: () => 600 };
ctx2.presMock = { getSlides: () => [{ getShapes: () => [coverShape] }] };
run2(`fitCoverTitle(presMock, 'Business Farm Estate KT Segati Kiri')`);
ok(coverShape.size >= 20 && coverShape.size < 36 && run2(`estWidth('Business Farm Estate KT Segati Kiri', ${coverShape.size}, true)`) <= 592,
  `nama kebun panjang di cover diperkecil ke ${coverShape.size} pt agar satu baris`);
ok(run2('jtAxis(0.35)') === '0,35 jt' && run2('jtAxis(100)') === '100 jt', 'sumbu Rp juta untuk nilai kecil tidak lagi "0 jt"');
ok(/baru tercatat pada September 2026/.test(run2(`signalSentence('Produksi TBS', 'ton', [{ p: { y: 2026, m: 5 }, value: null }, { p: { y: 2026, m: 8 }, value: 6.3 }], v => fmt(v, 1))`)),
  'satu bulan data: insight "baru tercatat", bukan "tetap ... di seluruh periode"');
const longRows = [1, 2, 3, 4].map(i => ({ finding: 'Profil luas 24 blok belum tercatat di aplikasi KebunPRO', evidence: '24 blok tercatat 0,0 ha di KebunPRO sejak Juni hingga September 2026',
  argument: 'Metrik yield ton/ha dan dosis pupuk presisi tidak dapat dihitung untuk blok mana pun', follow_up: 'Pengukuran luas dan analisis tanah · PIC: Tim SawitPRO · tenggat 30 Nov · Solusi SawitPRO: Uji Tanah Dokter Sawit', pages: [] }));
ctx2.longRows = longRows;
const anomFs = run2(`(function(){ RUN_WARNINGS = []; const b = new SlideBatch('pg','an');
  drawFindingActions(b, buildFindingActionRows([{title:'Ukur luas blok dan uji tanah', detail: longRows[0].argument + '. ' + longRows[0].follow_up, finding: longRows[0].finding, evidence: longRows[0].evidence, basis_pages: [], priority: 'tinggi'}], longRows.slice(1)), null);
  const f = b.req.filter(r => r.updateTextStyle && r.updateTextStyle.style && r.updateTextStyle.style.fontSize).map(r => r.updateTextStyle.style.fontSize.magnitude);
  const bot = Math.max.apply(null, b.req.filter(r => r.createShape && r.createShape.shapeType === 'ROUND_RECTANGLE').map(r => r.createShape.elementProperties.transform.translateY + r.createShape.elementProperties.size.height.magnitude));
  return { min: Math.min.apply(null, f), bot, warn: RUN_WARNINGS.join(' ') }; })()`);
ok(anomFs.min < 10.1 && anomFs.bot <= run2('DECK_CONFIG.LAYOUT.BOTTOM') + 1 && !/terlalu penuh/.test(anomFs.warn), `temuan panjang: huruf diperkecil ke ${anomFs.min} pt agar tidak terpotong footer (bawah ${anomFs.bot.toFixed(1)})`);

// 10g. Bulan berjalan: ikut dianalisis bila sudah lewat tanggal 25
const partialAt = day => run2(`(function(){ DECK_CONFIG.TODAY = '2026-10-${day}'; const r = isPartialMonth({ y: 2026, m: 9 }); DECK_CONFIG.TODAY = null; return r; })()`);
ok(partialAt('20') === true && partialAt('25') === true && partialAt('26') === false && partialAt('28') === false &&
   run2(`(function(){ DECK_CONFIG.TODAY = '2026-10-28'; const r = isPartialMonth({ y: 2026, m: 8 }); DECK_CONFIG.TODAY = null; return r; })()`) === false,
  'bulan berjalan: tanggal ≤ 25 dikecualikan, tanggal 26–31 ikut dianalisis (28 Oktober -> Oktober masuk)');
const GO = G.map(r => r.slice()); GO[11][0] = new Date(2026, 9, 1); GO[11][5] = 9999;
ctx2.sheetO = { getName: () => 'Kebun Uji', getDataRange: () => ({ getValues: () => GO.map(r => r.slice()), getDisplayValues: () => GO.map(r => r.map(v => (v instanceof Date ? '01/10/2026' : typeof v === 'number' ? String(v) : v))) }), getRange: () => ({ getValue: () => '' }) };
const monthsAt = day => run2(`(function(){ DECK_CONFIG.TODAY = '2026-10-${day}'; RUN_WARNINGS = []; const d = loadSheetData(sheetO); DECK_CONFIG.TODAY = null;
  return { last: monthShort(d.totalJjg[d.totalJjg.length - 1].p), partial: d.partialMonth, inc: !!d.currentMonthIncluded, w: RUN_WARNINGS.join(' ') }; })()`);
const m20 = monthsAt('20'), m28 = monthsAt('28');
ok(m20.last === 'Sep 26' && m20.partial === 'Oktober 2026' && m28.last === 'Okt 26' && m28.inc && /ikut dianalisis karena sudah 28 hari/.test(m28.w),
  `data Oktober: tgl 20 -> bulan terakhir ${m20.last} (Okt dikecualikan); tgl 28 -> bulan terakhir ${m28.last} (ikut dianalisis)`);

// 10h. Upkeep per bulan (file 11): parser, kamus pekerjaan, lonjakan, nilai tidak wajar, bukti pemupukan, rekomendasi
const upG = [['Upkeep Cost 12 bulan juga', '', ''], ['month', 'activity_group (name; cost)', 'total_cost']];
const upRows = [[3, 'PRUNING; 2000000, SLASHING; 3000000, FERTILIZING; 1500000', 6500000], [4, 'PRUNINIG; 2100000, SLASHING; 2900000', 5000000],
  [5, 'SLASHING; 178482500, SPRAYING; 1000000, PRUNING; 1900000', 181382500], [6, 'SLASHING; 3100000, PRUNING; 2000000, LATE_ROTATION_SHRUB_PRUNING; 500000', 5600000],
  [7, 'SLASHING; 2800000, PRUNING; 2200000', 5000000], [8, 'SLASHING; 3000000, PRUNING; 2000000, ROAD_MAINTENANCE; 1000000', 6000000]];
upRows.forEach(([m, t, tot]) => upG.push([new Date(2026, m, 1), t, tot]));
ctx2.upV = upG; ctx2.upD = upG.map(r => r.map(v => (v instanceof Date ? `01/${String(v.getMonth() + 1).padStart(2, '0')}/2026` : String(v))));
const UM = run2('readUpkeepMonthly(upV, upD)');
ok(UM.length === 6 && UM[1].items.find(i => i.code === 'PRUNING').name === 'Penunasan' && UM[1].total === 5000000 && UM[3].items.some(i => i.name === 'Penunasan rotasi terlambat' && i.cat === 'tanaman'),
  'tabel upkeep per bulan terbaca; kode diterjemahkan (PRUNINIG -> Penunasan, LATE_ROTATION_SHRUB_PRUNING -> Penunasan rotasi terlambat)');
ctx2.dUp = { upkeepMonthly: UM, totalJjg: UM.map(m => ({ p: m.p, value: 1000 })), flowPanen: [], yield: [], produksi: UM.map(m => ({ p: m.p, value: 50 })),
  luasPanen: [], costUpkeep: UM.map(m => ({ p: m.p, value: m.p.m === 7 ? 9000000 : m.total })), marihat: { area: 100 }, blocks: null };
const UA = run2('buildUpkeepAnalysis(dUp)');
ok(UA.cur && UA.cur.label === 'Sep 26' && UA.prev.label === 'Agu 26' && UA.spikes[0].name === 'Pembabatan' && UA.spikes[0].p.m === 5 &&
   UA.crossMismatch.length === 1 && UA.fert.months === 1 && UA.fert.monthsSince === 5,
  `analisis upkeep: lonjakan ${UA.spikes[0].name} Jun ${Math.round(UA.spikes[0].ratio)}×, beda antar-tabel ${UA.crossMismatch.length} bulan, pemupukan ${UA.fert.months}/${UA.fert.of} bln (terakhir ${UA.fert.monthsSince} bln lalu)`);
ctx2.dUp.upkeepAnalysis = UA;
ok(/PERLU DICEK: biaya Pembabatan Juni 2026/.test(run2('describeUpkeepMonthly(dUp)')) && run2(`RECO_CATALOG.find(r => r.code === 'R25').when(dUp)`).evidence.indexOf('Pembabatan') === 0,
  'lonjakan biaya ditandai PERLU DICEK dan memicu R25 (cocokkan biaya dengan bukti kerja)');
ctx2.dUp2 = Object.assign({}, ctx2.dUp, { upkeepMonthly: UM.concat([{ p: { y: 2026, m: 9 }, label: 'Okt 26', items: [{ code: 'X', name: 'X', cat: 'lain', cost: 7.5e11 }], itemSum: 7.5e11, total: 7.5e11 }]),
  totalJjg: ctx2.dUp.totalJjg.concat([{ p: { y: 2026, m: 9 }, value: 1000 }]) });
const UA2 = run2('buildUpkeepAnalysis(dUp2)');
ok(UA2.curAbsurd && UA2.totalSeries[UA2.totalSeries.length - 1].value === null && UA2.avgPrev < 1e8 && /TIDAK WAJAR/.test(run2('describeUpkeepMonthly(Object.assign({}, dUp2, { upkeepAnalysis: buildUpkeepAnalysis(dUp2) }))')),
  'upkeep Rp750 miliar (Rp7,5 miliar/ha sebulan) ditandai TIDAK WAJAR dan tidak dipakai sebagai pembanding/grafik');
ok(run2(`RECO_CATALOG.find(r => r.code === 'R06').when({ upkeepAnalysis: { cur: { total: 1, items: [{ name: 'Penyemprotan herbisida', cost: 1, cat: 'gulma' }] }, months: [1] } })`) === null,
  'R06 (hama & penyakit) tidak terpicu oleh penyemprotan herbisida (itu pengendalian gulma)');
const evPupuk = run2(`buildFertilizerStatus(Object.assign({}, D2, { upkeepAnalysis: { months: [1,2,3,4,5,6], fert: { months: 0, of: 6, last: null, monthsSince: null, rp: 0, perYear: 0 } } })).evidence.find(e => e.indikator === 'Pemupukan tercatat')`);
ok(evPupuk.arah === 'kurang' && /tidak ada dalam 6 bulan/.test(evPupuk.kebun), 'tidak ada biaya pemupukan dalam 6 bulan upkeep -> bukti indikasi kurang pupuk');
ok(run2('arrowPct(1859)') === '▲ 20×' && run2('arrowPct(-30)') === '▼ 30%', 'kenaikan > 5 kali ditulis "▲ 20×", bukan persen ribuan');

// 10i. Biaya pekerja tidak wajar (Rp23 juta/ha sebulan) tidak dipakai untuk laba; KPI menyebut bulan laporan yang belum tercatat
const GC = G.map(r => r.slice()); GC[32][11] = 1.2e9; GC[32][15] = 1.2e9 / 53;   // Sep: total biaya Rp1,2 miliar di 53 ha
ctx2.sheetC = { getName: () => 'Kebun Uji', getDataRange: () => ({ getValues: () => GC.map(r => r.slice()), getDisplayValues: () => GC.map(r => r.map(v => (typeof v === 'number' ? String(v) : v))) }), getRange: () => ({ getValue: () => '' }) };
const DC = run2('loadSheetData(sheetC)');
ok(DC.costOutliers.length === 1 && DC.profit.find(x => x.p.m === 8).value === null && DC.zeroFixes.some(z => /biaya pekerja September 2026 .* tidak wajar/.test(z)),
  'biaya pekerja Rp22,6 juta/ha sebulan ditandai tidak wajar; laba bulan itu tidak dihitung');
const kpOct = run2(`computeOwnerKpis(Object.assign({}, D2, { reportP: { y: 2026, m: 9 } }))`);
ok(kpOct.filter(k => / Sep 26$/.test(k.name)).every(k => /^Okt 26 belum tercatat · /.test(k.note)) && kpOct.some(k => / Sep 26$/.test(k.name)),
  'KPI dari bulan sebelum bulan laporan diberi keterangan "Okt 26 belum tercatat"');

// 10j. Hasil audit data asli
// Penjualan belum diinput (muat = jual = tonase = 0): tidak dinilai, panen dibawa ke bulan berikutnya (pola Mahato Jun -> Jul)
ctx2.dM = { flowPanen: ser([18332, 22995, 20000]), flowMuat: ser([0, 40000, 19000]), flowTrip: [], flowSold: ser([0, 40000, 19000]), flowSoldNoWeight: [],
  produksi: ser([null, 726, 330]), tonase: ser([0, 726, 330]), bjr: [], hargaJual: ser([2900, 2900, 2900]), revKg: [], totalJjg: [], bjrSoldMonthly: [] };
const FM = run2('buildFlow(dM)');
ok(FM.monthly[0].salesMissing && FM.monthly[0].lossJjg === 0 && !FM.monthly[1].overSold && FM.monthly[1].carrySold === 18332 && FM.cur.p.m === 7,
  'bulan tanpa penjualan diinput (Jun) tidak dinilai; Juli menjual sisa Juni sehingga tidak dianggap "terjual melebihi dipanen"');
ctx2.dM.flowMuat = ser([20000, 23000, 0]); ctx2.dM.flowSold = ser([18000, 22000, 0]); ctx2.dM.tonase = ser([300, 400, 0]);
const FM2 = run2('buildFlow(dM)');
ok(FM2.cur.p.m === 6 && FM2.salesMissing.length === 1 && /PENJUALAN BELUM DIINPUT: Agustus 2026/.test(run2('describeFlow({ flow: buildFlow(dM) })')),
  'bulan terakhir dengan penjualan belum diinput: kebocoran memakai bulan terakhir yang terukur, bukan "kerugian" (pola Mutiara Okt)');
// Upkeep: kode varian digabung; "baru bulan ini" hanya bila memang belum pernah ada; bulan lonjakan tidak masuk "biasanya"
ok(run2(`parseUpkeepItems('SPRAYING; 2560000, SPRAYING_TOTAL; 1990000, ROAD_MAINTENNANCE; 100, ROAD_MAINTENANCE; 4290000').map(i => i.code + ':' + i.cost).join()`) === 'SPRAYING:4550000,ROAD_MAINTENANCE:4290100',
  'kode varian digabung (SPRAYING_TOTAL -> SPRAYING, ROAD_MAINTENNANCE -> ROAD_MAINTENANCE)');
const UT = run2(`(function(){ const mk = (m, t) => ({ p: { y: 2026, m }, label: 'b' + m, items: parseUpkeepItems(t), total: parseUpkeepItems(t).reduce((a, x) => a + x.cost, 0) });
  const M = [mk(5, 'ROAD_MAINTENANCE; 350000000, PRUNING; 1000000'), mk(6, 'SLASHING; 259904000, PRUNING; 1000000, OTHERS; 100000'), mk(7, 'SLASHING; 7000000, PRUNING; 1000000, OTHERS; 7000000'),
    mk(8, 'SLASHING; 6000000, PRUNING; 1200000'), mk(9, 'OTHERS; 5100000, SLASHING; 1000000')];
  return buildUpkeepAnalysis({ upkeepMonthly: M, totalJjg: M.map((m, i) => ({ p: m.p, value: [1813, 66, 4000, 4142, 6686][i] })), flowPanen: [], yield: [], produksi: [], luasPanen: [], costUpkeep: [], marihat: null, blocks: null }); })()`);
ok(UT.absurd.length === 2 && UT.avgPrev < 2e7 && UT.top.find(t => t.code === 'OTHERS').isNew === false,
  `tanpa luas: bulan > Rp100 ribu/janjang ditandai tidak wajar (${UT.absurd.length} bulan), "biasanya" Rp${Math.round(UT.avgPrev / 1e6)} juta, OTHERS tidak disebut baru`);
// R11: rugi yang hilang bila lonjakan biaya disisihkan bukan rugi nyata; R13 tidak bertentangan dengan bulan laporan
ctx2.dL = { margin: [{ p: { y: 2026, m: 4 }, value: 500 }, { p: { y: 2026, m: 5 }, value: -300 }, { p: { y: 2026, m: 6 }, value: 400 }],
  profit: [{ p: { y: 2026, m: 5 }, value: -4.4e7 }], upkeepAnalysis: { spikeLoss: (p, v) => (p.m === 5 && v > -1.7e8 ? { name: 'Pembabatan' } : null) } };
ok(run2(`RECO_CATALOG.find(r => r.code === 'R11').when(dL)`) === null, 'R11 tidak menyebut "margin negatif" bila ruginya akibat lonjakan biaya yang perlu dicek (R25)');
ctx2.dR13 = { upahRatio: [3, 15, 20, 10].map((v, i) => ({ p: { y: 2026, m: 5 + i }, value: v })) };
ok(run2(`RECO_CATALOG.find(r => r.code === 'R13').when(dR13)`) === null, 'R13 tidak terpicu bila porsi upah bulan laporan justru turun');
// KPI tonase dengan banyak janjang tanpa berat tidak diberi panah naik/turun
const kNw = run2(`OWNER_KPIS.produksi_total(Object.assign({}, D2, { noWeight: { monthly: [{ p: { y: 2026, m: 8 }, share: 64, ton: 250 }] } }))`);
ok(/Penjualan 64% janjang belum diinput/.test(kNw.note) && kNw.tone === 'neutral', `KPI tonase: "${kNw.note}"`);

// Blok yang baru muncul disetahunkan sejak bulan pertamanya; blok besar hampir tanpa janjang -> pencapaian Marihat dua versi
const bpLate = run2(`(function(){ const b = D2.blocks.blocks.find(x => x.name === 'Robert C'), f = b.firstP; b.firstP = D2.blocks.monthly[D2.blocks.monthly.length - 1].p;
  const P = buildBlockProduction(D2); b.firstP = f; return P.rows.find(r => r.name === 'Robert C'); })()`);
ok(bpLate.monthsOf === 1, 'blok yang baru muncul di bulan terakhir disetahunkan dari 1 bulan, bukan seluruh periode');
const mVL = run2(`(function(){ const b = D2.blocks.blocks.find(x => x.name === 'A2'), ha = b.ha, js = b.jjgSum; b.ha = 300; b.jjgSum = 10;
  const M = buildMarihat(D2); b.ha = ha; b.jjgSum = js; return M; })()`);
ok(mVL.veryLow && mVL.veryLow.blocks[0].name === 'A2' && isFinite(mVL.veryLow.achTon) && Math.abs(mVL.achTon - mVL.realTonHa / mVL.potMon.ton) < 1e-9,
  `blok 300 ha hampir tanpa janjang tetap ditandai; pencapaian ${Math.round(mVL.achTon * 100)}% memakai yield sheet (luas panen), tidak terdistorsi luas blok`);

// 11. Produksi per blok (janjang dipanen per blok) + kaitan dengan status pupuk
const pb = run2(`parseBlocks('F10, 3.39 ha, 2012, -, 342; B8, 1.49 ha, 2017, -; Blok Pasar Bingung, 5 ha, 2009, Gambut, 1084')`);
ok(pb[0].jjg === 342 && pb[0].soil === null && pb[1].jjg === null && pb[2].soil === 'Gambut' && pb[2].jjg === 1084,
  'format blok 5 bagian: janjang per blok terbaca; isian tanpa janjang = belum tercatat (bukan nol)');
const BP = D2.blockProd, rowB = n => BP.rows.find(r => r.name === n);
ok(BP && rowB('A1').cat === 'hara' && rowB('A2').cat === 'tua' && rowB('B1').cat === 'rotasi' && rowB('B2').cat === 'rotasi' && rowB('Robert C').cat === 'baik' && !BP.mismatchMonths.length,
  `penyebab blok rendah dipisahkan: A1 ${(rowB('A1').ach * 100).toFixed(0)}% standar & rutin dipanen (hara), B1 dipanen ${rowB('B1').harvestMonths}/${BP.nMonths} bln (rotasi), A2 umur ${rowB('A2').age} th (peremajaan)`);
ok(Math.abs(rowB('A1').jjgHa - 300 * 12 / 20) < 1e-9 && Math.abs(rowB('A1').std.jjgHa - 24000 / 29.8) < 1e-9 && rowB('A1').rjt === null && BP.fertRows.map(r => r.name).join() === 'A1' && BP.gapJjgTotal > 0 && BP.pareto.blocks >= 1,
  `janjang/ha/tahun per blok vs standar Marihat (ton ÷ BJR standar, tanpa asumsi pokok/ha); potensi belum tercapai ±${Math.round(BP.gapJjgTotal)} jjg/th`);
// Blok dengan janjang/pokok tak wajar (>200% standar) dikeluarkan dari analisis; catatan blok di atas ambang tapi <100% tidak disebut "sesuai"
const bpS = run2(`(function(){ const r = D2.blocks.blocks.find(b => b.name === 'Robert C'), ha = r.ha; r.ha = ha / 20;
  const P = buildBlockProduction(D2); D2.__txt = describeBlockProduction(Object.assign({}, D2, { blockProd: P })); r.ha = ha; return P; })()`);
const rcS = bpS.rows.find(r => r.name === 'Robert C');
ok(rcS.cat === 'cek' && bpS.suspectRows.length === 1 && bpS.best.name !== 'Robert C' && !bpS.priority.some(r => r.cat === 'cek') && /PERLU DICEK DATA: 1 blok/.test(D2.__txt),
  `blok >200% standar (Robert C ${Math.round(rcS.ach * 100)}%) ditandai "cek luas/nama blok", tidak jadi blok terbaik`);
ok(run2(`blockNote({ cat: 'baik', ach: 0.69 })`) === 'di bawah standar, masih di atas ambang 60%' && run2(`blockNote({ cat: 'baik', ach: 1.1 })`) === 'sesuai atau di atas standar',
  'catatan blok 69% standar tidak lagi disebut "sesuai standar"');
const bpShort = run2(`(function(){ const T = DECK_CONFIG.THRESHOLDS, old = T.MIN_MONTHS_ANNUAL; T.MIN_MONTHS_ANNUAL = 99;
  const P = buildBlockProduction(D2); D2.__txtS = describeBlockProduction(Object.assign({}, D2, { blockProd: P })); T.MIN_MONTHS_ANNUAL = old; return P; })()`);
ok(bpShort.shortData && !bpShort.fertRows.length && bpShort.rows.find(r => r.name === 'A1').cat === 'pantau' && bpShort.rows.find(r => r.name === 'A2').cat === 'tua' && /INDIKATIF/.test(D2.__txtS),
  'data blok terlalu pendek: blok rendah "pantau" (penyebab belum disimpulkan), tidak ada blok prioritas pupuk, catatan indikatif');
const FS3 = D2.fertStatus;
const blokEv = F => F.evidence.find(e => e.indikator === 'Blok janjang rendah');
ctx2.dW = Object.assign({}, D2, { blockProd: Object.assign({}, D2.blockProd, { fertPct: 35 }) });
const FS4 = run2('buildFertilizerStatus(dW)');
ok(FS3.priorityBlocks.join() === 'A1' && blokEv(FS3).arah === 'netral' && blokEv(FS4).arah === 'kurang' && FS4.verdict === 'kurang',
  `status pupuk memakai bukti per blok (${Math.round(D2.blockProd.fertPct)}% luas = netral, 35% = mendukung kurang): ${FS4.label}; blok prioritas uji daun & tanah: ${FS3.priorityBlocks.join(', ')}`);
const bpT = P2.appendix.find(t => t.id === 'blokprod');
const bpReq = run2(`(function(){ const t = P2.appendix.find(x => x.id === 'blokprod'); const b = new SlideBatch('pg','bp'); t.draw(b); return JSON.stringify(b.req); })()`);
ok(bpT && bpT.mainOf.id === 'm_blok' && /Prioritas uji daun & tanah/.test(bpReq) && /Cek rotasi panen/.test(bpReq) && /Kandidat peremajaan/.test(bpReq) && /Capaian\\njanjang/.test(bpReq),
  'lampiran Produktivitas per Blok (tema Penyebab): tabel blok prioritas + catatan penyebab');
ok(D2.unsale.jjgTotal === 1200 && /Janjang\\ndipanen/.test(run2(`(function(){ const t = P2.appendix.find(x => x.id === 'blokunsale'); const b = new SlideBatch('pg','bu'); t.draw(b); return JSON.stringify(b.req); })()`)),
  `blok tanpa penjualan kini menghitung janjang dipanen per blok (${D2.unsale.jjgTotal} jjg)`);
ok(/PRODUKSI PER BLOK/.test(pk2.text) && /Blok prioritas uji daun dan uji tanah/.test(pk2.text) &&
   run2(`MAIN_SUMMARY.m_penyebab(D2).rows.map(r => r.label).join()`).indexOf('Luas blok sesuai standar') >= 0 &&
   /^1 blok (rutin dipanen|janjang rendah)/.test(run2('dataHeadline("blokprod", D2)')) && run2('dataHeadline("blokprod", D2)').length <= 45 &&
   /mulai dari blok A1/.test(run2('detectRecommendations(D2, P2.topics, detectAnomalies(P2.topics, D2))').find(r => r.code === 'R23').evidence),
  'paket, grafik kesimpulan Penyebab, judul otomatis, dan R23 memakai produksi per blok');

// 11. Deck utama 10 slide: Kinerja (3), Uang, Hasil vs Potensi, Blok Prioritas, Perawatan & Pupuk, Alur Janjang & Tim, Kelengkapan Pencatatan (9), Temuan dan Tindakan (10)
ok(P2.mains.map(m => m.id).join() === 'm_uang,m_hasil,m_blok,m_rawat,m_catat,m_data' && P2.mains.every(m => m.visual || m.chartTopic) && P2.mains[5].page === 9 &&
   P2.actTopic.page === 10 && P2.conclTopic.page === 10 && P2.closingPage === 11 &&
   P2.appendix[0].id === 'scorecard' && P2.appendix[0].page === 14 && P2.mains.find(m => m.id === 'm_uang').members.every(t => t.mainOf.id === 'm_uang'),
  `deck utama: ${P2.mains.map(m => `${m.page} ${m.title}`).join(', ')}, temuan & tindakan ${P2.actTopic.page}; lampiran mulai hlm ${P2.appendix[0].page}`);
const PL = run2('computePillars(D2)');
ok(PL.map(p => p.title).join('|') === 'Panen|Penjualan & Pendapatan|Produktivitas' && PL[0].main.name === 'TBS terjual' && PL[0].main.note === '▼ 11% vs Agu 26' && PL[0].sub.name === 'BJR' && PL[0].sub.unit === 'kg/jjg' &&
   PL[1].main.name === 'Pendapatan' && /^Rp279,4$/.test(PL[1].main.value) && PL[1].main.unit === 'juta' && PL[1].sub.name === 'Harga jual' &&
   PL[2].main.name === 'Yield' && PL[2].sub.name === 'Capaian standar Marihat' && PL.every(p => p.main && p.main.note && !/\(.*\d.*\)$/.test(p.main.note)),
  `empat pilar KPI: ${PL.map(p => `${p.title}: ${p.main.name} ${p.main.value} (${p.main.note})${p.sub ? ` + ${p.sub.name}` : ''}`).join(' | ')}`);
ok(!PL.some(p => p.title === 'Perawatan') && PL.every(p => p.main.value !== '-' && p.main.value !== '–'), 'pilar tanpa data bulan laporan (Perawatan) dihilangkan, bukan kartu kosong');
const CS = run2('buildCostStructure(D2)');
const csRow = n => CS.rows.find(r => r.name === n);
ok(CS && mkeyT(CS.p) === '2026-8' && csRow('Panen').share === 100 && Math.round(csRow('Total biaya pekerja').cur) === 2.6e7 && csRow('Laba kotor') && CS.refN === 6 &&
   /belum termasuk pupuk dan bahan/.test(CS.caption) && /STRUKTUR BIAYA September 2026/.test(CS.facts),
  `struktur biaya ${run2('monthLong(buildCostStructure(D2).p)')}: ${CS.rows.map(r => `${r.name} ${Math.round(r.cur / 1e6)} jt`).join(', ')}; ${CS.caption}`);
function mkeyT(p) { return p.y + '-' + p.m; }
const csDraw = run2(`(function(){ RUN_WARNINGS = []; const b = new SlideBatch('pg','cs'); MAIN_VISUAL.m_uang(D2).draw(b); return { req: JSON.stringify(b.req), texts: b.texts, w: RUN_WARNINGS.slice() }; })()`);
const CSA = run2('DECK_CONFIG.LAYOUT.CONTENT');
ok(/Laba kotor per bulan/.test(csDraw.req) && /Pendapatan September 2026: Rp279,4 juta/.test(csDraw.req) && /Biaya pekerja September 2026: Rp26,0 juta/.test(csDraw.req) && /Laba kotor Rp253/.test(csDraw.req) && !csDraw.w.length &&
   csDraw.texts.every(t => t.y + t.h <= CSA.top + CSA.height + 1 && t.x + t.w <= CSA.left + CSA.width + 1), 'slide Uang tergambar: laba kotor 6 bulan, pendapatan = biaya + laba, komposisi biaya; tidak keluar batas');
// Komponen yang rutin tercatat tetapi kosong di bulan laporan = "belum diinput", bukan biaya nol
ctx2.dMiss = Object.assign({}, D2, { costHarvest: D2.costHarvest.map(x => (x.p.m === 8 ? Object.assign({}, x, { value: 0 }) : x)),
  costUpkeep: D2.costTotal.map(x => ({ p: x.p, label: x.label, value: x.value })) });
const CSM = run2('buildCostStructure(dMiss)');
ok(CSM.missing.length === 1 && CSM.missing[0].name === 'Panen' && CSM.rows.find(r => r.name === 'Panen').cur === null && /Biaya panen belum diinput/.test(CSM.caption) &&
   run2('dataHeadline("m_biaya", dMiss)') === 'Biaya panen Sep belum diinput' && /Panen belum diinput/.test(run2(`(function(){ const b = new SlideBatch('pg','m'); drawMoneySlide(b, buildCostStructure(dMiss), []); return JSON.stringify(b.req); })()`)),
  `biaya panen yang rutin tercatat tetapi kosong bulan ini ditulis "belum diinput": ${CSM.caption.split('. ')[0]}`);
const plDraw = run2(`(function(){ RUN_WARNINGS = []; const b = new SlideBatch('pg','pl'); drawPillarCards(b, computePillars(D2), 150); return { req: JSON.stringify(b.req), texts: b.texts, w: RUN_WARNINGS.slice() }; })()`);
const BOT = run2('DECK_CONFIG.LAYOUT.BOTTOM');
ok(/PENJUALAN & PENDAPATAN/.test(plDraw.req) && /PRODUKTIVITAS/.test(plDraw.req) && !plDraw.w.length && plDraw.texts.every(t => t.y + t.h <= BOT + 1),
  `kartu empat pilar tergambar tanpa peringatan dan di atas footer (bawah ${Math.max.apply(null, plDraw.texts.map(t => t.y + t.h)).toFixed(1)} ≤ ${BOT})`);
ok(/^Laba kotor Sep Rp253,4 juta, biaya 9%$/.test(run2('dataHeadline("m_uang", D2)')), `judul otomatis slide Uang: "${run2('dataHeadline("m_uang", D2)')}"`);
// RKH: belum diisi -> temuan + rekomendasi R26; terisi lengkap -> tidak ada temuan
const anomR = run2('detectAnomalies(P2.topics, D2)');
const recR = run2('detectRecommendations(D2, P2.topics, detectAnomalies(P2.topics, D2))');
// RKH tidak dipakai di aplikasi (kosong / 0;0): tidak dianalisis sama sekali (kebun bisa memakai rencana manual)
ok(D2.rkh === null && !anomR.some(a => /RKH/.test(a.text)) && !recR.some(r => r.code === 'R26') && /Tidak dipakai di aplikasi/.test(pk2.text) && !P2.appendix.some(t => t.id === 'rkh'),
  'RKH tidak dipakai: tanpa temuan, rekomendasi, maupun lampiran');
ctx2.dK = Object.assign({}, D2, { rkhRaw: D2.yield.map(x => ({ p: x.p, value: '0;0' })) });
run2('dK.rkh = buildRkh(dK)');
ok(ctx2.dK.rkh === null, 'RKH "0;0" di semua bulan = tidak dipakai');
ok(run2(`findCell([['x', 'RKH count (Created; completed)']], DECK_CONFIG.HEADERS.RKH) !== null`) && run2(`JSON.stringify(parseRkhCell('45; 30'))`) === '{"created":45,"completed":30}',
  'kolom RKH dikenali dari header "RKH count (Created; completed)" dan isi "45; 30" = 45 dibuat, 30 selesai');
ctx2.dRk = Object.assign({}, D2, { rkhRaw: D2.yield.map(x => ({ p: x.p, value: '45; 30' })) });
run2('dRk.rkh = buildRkh(dRk)');
const rk26 = run2(`RECO_CATALOG.find(r => r.code === 'R26').when(dRk)`);
ok(ctx2.dRk.rkh.cur.done === 30 / 45 && /RKH September 2026 baru selesai 30 dari 45 yang dibuat \(67%\)/.test(run2('describeRkh(dRk)')) && rk26 && rk26.priority === 'sedang' && /selesai 30 dari 45/.test(rk26.evidence) &&
   run2('(function(){ const P = planDeck(Object.assign(dRk, {})); const t = P.appendix.find(x => x.id === "rkh"); return !!t && t.mainOf.id === "m_catat"; })()'),
  `RKH terisi tetapi baru selesai 67%: temuan + R26 (${rk26 && rk26.evidence})`);
// Legenda komposisi biaya selalu lengkap (pola Mahato Okt: Panen 21%, Muat 4%, Perawatan 74% -> legenda Perawatan dulu tidak tampil)
ctx2.csM = { p: { y: 2026, m: 9 }, total: 57.86e6, revenue: 1.19e9, profit: 1.13e9, caption: '', rows: [
  { name: 'Panen', cur: 12.2e6, kind: 'part', color: '#007200' }, { name: 'Muat', cur: 2.59e6, kind: 'part', color: '#595959' }, { name: 'Perawatan', cur: 43.08e6, kind: 'part', color: '#fcd102' }] };
const lgM = run2(`(function(){ RUN_WARNINGS = []; const b = new SlideBatch('pg','lg'); drawMoneySlide(b, csM, []); return { req: JSON.stringify(b.req), texts: b.texts }; })()`);
ok(/Panen Rp12,2 juta \(21%\)/.test(lgM.req) && /Muat Rp2,6 juta \(4%\)/.test(lgM.req) && /Perawatan Rp43,1 juta \(74%\)/.test(lgM.req) &&
   lgM.texts.every(t => t.y + t.h <= CSA.top + CSA.height + 1 && t.x + t.w <= CSA.left + CSA.width + 1), 'legenda komposisi biaya selalu lengkap (Perawatan 74% tampil), pindah baris bila tidak muat');
// Format data terbaru: tonase per blok ("19.38ton"), blok tanpa angka janjang, upkeep per blok ("KODE; biaya; blok")
const pbN = run2(`JSON.stringify(parseBlocks('F1, 5.27 ha, 2007, -, 342, 19.38ton; NEW BP2, 6.33 ha, 2025, Mineral, 0.15ton; A2, 15 ha, 1998, Podsolik Merah Kuning, 200'))`);
ok(pbN === JSON.stringify([{ name: 'F1', ha: 5.27, year: 2007, soil: null, jjg: 342, ton: 19.38 }, { name: 'NEW BP2', ha: 6.33, year: 2025, soil: 'Mineral', jjg: null, ton: 0.15 },
  { name: 'A2', ha: 15, year: 1998, soil: 'Podsolik Merah Kuning', jjg: 200, ton: null }]), `blok format baru terbaca: ${pbN}`);
const puN = run2(`JSON.stringify(parseUpkeepItems('SPRAYING; 333000; F2, SPRAYING; 747000; F3, SLASHING; 1200000; Blok 13').map(x => [x.code, x.cost, x.blocks]))`);
ok(puN === JSON.stringify([['SLASHING', 1200000, { 'Blok 13': 1200000 }], ['SPRAYING', 1080000, { F2: 333000, F3: 747000 }]]), `upkeep per blok dijumlah benar (bukan 10×): ${puN}`);
// Lampiran tabel panjang berlanjut ke slide berikutnya (tidak dipotong), slide lanjutan tanpa teks Claude
ctx2.bigT = [{ id: 'blokprod', title: 'Produktivitas Semua Blok', section: 'S', visual: 'v', facts: 'f', fallback: 'x', rows: Array.from({ length: 23 }, (_, i) => ['B' + i, '1']),
  table: { headers: ['Blok', 'Umur'], o: {}, perPage: 10 } }];
const pgTN = run2('paginateTopics(bigT)');
ok(pgTN.length === 1 && pgTN[0].pageCount === 3 && pgTN[0].conts.length === 2 && pgTN[0].conts[1].title === 'Produktivitas Semua Blok (lanjutan 3/3)' && pgTN[0].conts[0].cont,
  'tabel 23 blok dibagi 3 slide (10 + 10 + 3), slide lanjutan diberi judul "lanjutan k/n"');
const rtN = run2('JSON.stringify(buildRecordTeam(D2).inputs.map(r => r.label))');
ok(/Panen tercatat dimuat/.test(rtN) && /Penjualan diinput/.test(rtN) && !/RKH/.test(rtN), `slide Pencatatan & Tim: indikator input ${rtN} (RKH tidak tampil karena tidak dipakai)`);
const brqN = run2(`(function(){ RUN_WARNINGS = []; const b = new SlideBatch('pg','bk'); MAIN_VISUAL.m_blok(D2).draw(b); return { req: JSON.stringify(b.req), w: RUN_WARNINGS.slice(), texts: b.texts }; })()`);
ok(/luas blok di bawah 60% standar janjang/.test(brqN.req) && /A1/.test(brqN.req) && /Blok A1/.test(brqN.req) && /Tindak lanjut/.test(brqN.req) && /uji daun & tanah/.test(brqN.req) && !brqN.w.length &&
   brqN.texts.every(t => t.y + t.h <= CSA.top + CSA.height + 1), 'slide Blok Prioritas tergambar: ringkasan luas di bawah standar + batang capaian blok prioritas dengan tindak lanjut');
// Tabel panjang dipaskan: huruf diperkecil / baris dikurangi agar tidak melewati footer; baris kesimpulan tetap ada
const longRowsT = Array.from({ length: 9 }, (_, i) => ['Blok ' + i, 'teks panjang '.repeat(8), '1', 'catatan yang panjang sekali '.repeat(4)]).concat([['Kesimpulan', 'x', 'y', 'z']]);
ctx2.longRowsT = longRowsT;
const ft = run2(`(function(){ RUN_WARNINGS = []; const A = DECK_CONFIG.LAYOUT.CONTENT; return fitTable(['Indikator','Kebun','Acuan','Artinya'], longRowsT, { colWidths: [1.8, 2, 1.7, 3.5], keepLast: true }, A.width, A.height); })()`);
ok(ft.rows.length < 10 && ft.rows[ft.rows.length - 1][0] === 'Kesimpulan' && ft.o.fontSize === run2('DECK_CONFIG.TYPE.TABLE_CELL_MIN') && /dipotong/.test(run2('RUN_WARNINGS.join()')),
  `tabel panjang dipaskan ke slide: ${ft.rows.length} baris, huruf ${ft.o.fontSize} pt, baris kesimpulan tetap ada`);
// Istilah: tidak ada "kebocoran", "kerugian janjang", atau "terjual tanpa berat" di paket dan teks deck
const deckText = pk2.text + JSON.stringify(PL) + JSON.stringify(run2('fallbackAnomalies(detectAnomalies(P2.topics, D2))')) +
  JSON.stringify(run2('MAIN_VISUAL.m_catat(D2).line')) + P2.appendix.map(t => t.fallback + t.title).join(' ') + P2.mains.map(m => m.title).join(' ');
// id internal (m_kebocoran) dan larangan untuk Claude ("BUKAN janjang hilang", "jangan menulisnya ...") bukan teks deck
const bad = deckText.replace(/m_kebocoran|BUKAN janjang hilang|sebagai janjang hilang|jangan menulisnya "terjual tanpa berat"/g, '').match(/kebocoran|kerugian janjang|terjual tanpa (catatan )?berat|janjang hilang|estimasi kerugian/gi);
ok(!bad, `istilah baru dipakai di paket & deck (penjualan belum diinput, alur panen ke muat tidak tercatat)${bad ? `; masih ada: ${[...new Set(bad)].join(', ')}` : ''}`);
ok(/data penjualannya \(berat\/tiket timbang\) belum diinput/.test(run2('describeNoWeight(D2)')) && /Data Penjualan Belum Diinput/.test(P2.appendix.find(t => t.id === 'tanpaberat').title) &&
   (!P2.appendix.find(t => t.id === 'blokunsale') || P2.appendix.find(t => t.id === 'blokunsale').title === 'Blok yang Penjualannya Belum Tercatat') &&
   !/blok tanpa penjualan|tidak tercatat menjual/i.test(pk2.text), 'lampiran memakai istilah baru (penjualan belum diinput; blok yang penjualannya belum tercatat)');

// BJR dasar Marihat: bulan dengan tonase terisi tetapi janjang berberat sangat sedikit (kasus Julfi: 46 ton dari 70 janjang) tidak dipakai
const bjrM = run2(`(function(){ const P = m => ({ y: 2026, m });
  const d = { produksi: [{p:P(5),label:'Jun',value:46.3},{p:P(6),label:'Jul',value:33.7},{p:P(8),label:'Sep',value:46.4},{p:P(9),label:'Okt',value:52.7}],
              totalJjg: [{p:P(5),value:2332},{p:P(6),value:7339},{p:P(8),value:5664},{p:P(9),value:4190}] };
  const sold = [{p:P(5),value:70},{p:P(6),value:182},{p:P(8),value:1623},{p:P(9),value:4389}];
  const ms = bjrBaseMonths(d, sold);
  const d2 = { produksi: d.produksi.slice(0, 2), totalJjg: [] };
  return { a: ms.map(x => x.label).join(), b: bjrBaseMonths(d2, sold).length }; })()`);
ok(bjrM.a === 'Okt' && bjrM.b === 0, `BJR untuk pencapaian Marihat hanya dari bulan yang janjang berberatnya cukup (${bjrM.a}); bulan dengan BJR tidak wajar dibuang`);

// Marihat PER BULAN LAPORAN: produksi bulan itu per ha vs potensi tahunan ÷ 12; paket tidak menyajikan angka per tahun
const MM = run2(`(function(){ const M = D2.marihat; if (!M) return null; return { same: !D2.reportP || M.stale || mkey(M.month) === mkey(D2.reportP),
  unit: Math.abs(M.potMon.ton - M.pot.ton / 12) < 1e-9 && Math.abs(M.achTon - M.realTonHa / M.potMon.ton) < 1e-9, txt: describeMarihat(D2) }; })()`);
ok(MM && MM.same && MM.unit && /ton TBS\/ha\/bulan/.test(MM.txt) && !/ton TBS\/ha\/tahun|ton\/ha\/tahun/.test(MM.txt),
  'pencapaian Marihat dihitung untuk bulan laporan saja, satuan per bulan (potensi tahunan ÷ 12)');

// Pembanding Marihat = yield di sheet bulan itu (sama dengan yang dilihat owner), bukan estimasi dari janjang dipanen
const MY = run2(`(function(){ const M = D2.marihat; return { y: valAt(D2.yield, M.month), r: M.realTonHa, b: M.basis }; })()`);
ok(MY.b === 'yield' && MY.y !== null && Math.abs(MY.y - MY.r) < 1e-9, `pembanding Marihat memakai yield sheet bulan itu (${MY.r})`);

// Template alur baru: "Month | Janjang Panen | Janjang Muat | Janjang Terjual" terbaca sebagai alur panen -> muat -> terjual
const nf = run2(`(function(){ const v = [['Month', 'Janjang Panen', 'Janjang Muat', 'Janjang Terjual'], [new Date(2026, 9, 1), 19644, 20567, 16283]];
  return [readMonthly(v, DECK_CONFIG.HEADERS.FLOW_PANEN), readMonthly(v, DECK_CONFIG.HEADERS.FLOW_MUAT), readMonthly(v, DECK_CONFIG.HEADERS.FLOW_SOLD)].map(x => x.length ? x[0].value : null); })()`);
ok(nf.join() === '19644,20567,16283', `template alur baru (Janjang Panen/Muat/Terjual) terbaca: ${nf.join(' → ')}`);
// Slide 8: alur janjang + kartu tim; angka judul = saldo belum tercatat terjual yang tertulis di slide; semua teks di dalam area isi
const s8 = run2(`(function(){ RUN_WARNINGS = []; const rt = buildRecordTeam(D2), b = new SlideBatch('pg','s8'); drawRecordTeam(b, rt);
  return { rt, h: dataHeadline('m_catat', D2), req: JSON.stringify(b.req), texts: b.texts }; })()`);
const fl8 = s8.rt.flow;
ok(fl8 && fl8.gap === fl8.panen - fl8.sold && fl8.balance === undefined && fl8.carryIn === undefined && /Dihitung per bulan/.test(s8.req) && !/s\.d\. akhir|kumulatif|saldo|sisa sebelumnya|>1 bulan|lebih dari sebulan/i.test(s8.req + s8.h),
  `slide 8: hanya bulan laporan vs bulan lalu (selisih ${fl8 && fl8.gap} = panen ${fl8 && fl8.panen} − terjual ${fl8 && fl8.sold}); tanpa angka kumulatif/saldo`);
ok(/Alur janjang/.test(s8.req) && /Produktivitas tim/.test(s8.req) && s8.rt.tiles.some(t => t.key === 'panen') &&
   s8.texts.every(t => t.y + t.h <= CSA.top + CSA.height + 1 && t.x + t.w <= CSA.left + CSA.width + 1) &&
   s8.h.length <= 45 && (!fl8 || fl8.gapPct < run2('DECK_CONFIG.THRESHOLDS.FLOW_LOSS_PCT') || (s8.h.indexOf(run2('fmt(' + fl8.gapPct + ', 0)') + '%') === 0 && s8.req.indexOf(run2('fmt(' + fl8.gap + ', 0)') + ' jjg') >= 0)),
  `slide 8 tergambar (alur + kartu tim di dalam area isi); judul "${s8.h}" memakai angka yang sama dengan isi slide`);

// Janjang pulangan: alasan diurai & dikelompokkan; tidak dianalisis bila kolom tidak pernah diisi; total 0 tapi alasan terisi
const rtP = run2(`(function(){ const P = m => ({ y: 2026, m });
  const base = { reportP: P(10), flowMuat: [{p:P(9),value:12000},{p:P(10),value:10000}], hargaJual: [{p:P(9),value:3000},{p:P(10),value:3000}], bjrSoldCum: 20, bjrSoldMonthly: [] };
  const a = buildReturns(Object.assign({}, base, { flowReturn: [{p:P(9),label:'Okt 26',value:120},{p:P(10),label:'Nov 26',value:300}],
    flowReturnReason: [{p:P(9),value:'100 - mentah, 20 - tanpa alasan'},{p:P(10),value:'150 - busuk / terlalu matang, 100 - mentah, 50 - tanpa alasan'}] }));
  const none = buildReturns(Object.assign({}, base, { flowReturn: [{p:P(9),label:'Okt 26',value:0},{p:P(10),label:'Nov 26',value:0}], flowReturnReason: [{p:P(9),value:'-'},{p:P(10),value:'-'}] }));
  const miss = buildReturns(Object.assign({}, base, { flowReturn: [{p:P(10),label:'Nov 26',value:0}], flowReturnReason: [{p:P(10),value:'80 - kecil'}] }));
  const dd = Object.assign({}, base, { returns: a }), d28 = Object.assign({}, base, { returns: buildReturns(Object.assign({}, base, { flowReturn: [{p:P(10),label:'Nov 26',value:300}], flowReturnReason: [{p:P(10),value:'300 - tanpa alasan'}] })) });
  return { rate: a.cur.rate, top: a.topCause.name, pct: a.curReasons[0].pct, none, missJ: miss.cur.jjg, missF: miss.cur.totalMissing,
    r27: !!RECO_CATALOG.find(r => r.code === 'R27').when(dd), r28: !!RECO_CATALOG.find(r => r.code === 'R28').when(d28), r28a: !!RECO_CATALOG.find(r => r.code === 'R28').when(dd),
    txt: describeReturns(dd) }; })()`);
ok(rtP.rate === 3 && rtP.top === 'Busuk / terlalu matang' && rtP.pct === 50 && rtP.none === null && rtP.missJ === 80 && rtP.missF &&
   rtP.r27 && rtP.r28 && !rtP.r28a && /PERLU DICEK: janjang pulangan November 2026 3,0%/.test(rtP.txt),
  'janjang pulangan: % dari dimuat, alasan terbanyak, R27 (di atas 2%) & R28 (tanpa alasan); kolom yang tidak pernah diisi tidak dianalisis');

// 13. Kelengkapan Pencatatan Kebun (slide 9): pencocokan nama Weekly report, minggu berjalan, sel sebagian/belum diinput, dampak
const wkNames = ['Business Farm Estate Becquini Dumai', 'Business Farm Estate Becquini Mahato', 'Business Farm Estate KPS Pangowan', 'Business Farm Estate Kebun Wijaya'];
ctx2.wkNames = wkNames;
ok(run2(`matchWeeklyName(['Becquini Dumai', 'Becquini'], wkNames)`) === wkNames[0] && run2(`matchWeeklyName(['Becquini'], wkNames)`) === null &&
   run2(`matchWeeklyName(['Business Farm Estate KPS Pagowa', 'KPS Pagowan'], wkNames)`) === wkNames[2] && run2(`matchWeeklyName(['Wieyanto', 'Wieyanto'], wkNames)`) === null,
  'nama kebun Weekly report: Dumai cocok, "Becquini" saja ambigu, Pagowa≈Pangowan, Wieyanto tidak dipaksa ke Wijaya');
const wkGrid = [['week_start', 'kebun_id', 'nama_kebun', 'lokasi', 'luas_total_ha', 'akhir_langganan', 'hari_aktif_input', 'tgl_input_terakhir', 'user_terdaftar', 'user_aktif', 'catatan_panen', 'catatan_muat', 'catatan_jual', 'catatan_rawat']];
[['2026-10-26', 7, '2026-11-01', 3], ['2026-11-02', 5, '2026-11-08', 0], ['2026-11-09', 0, '2026-11-15', 0], ['2026-11-16', 2, '2026-11-18', 0], ['2026-12-07', 7, '2026-12-08', 0]].forEach(([d, days, last, jual]) => {
  wkGrid.push([new Date(d + 'T00:00:00'), 'id1', 'Business Farm Estate Kebun Contoh', '', 100, '', days, new Date(last + 'T00:00:00'), 10, 2, 50, 10, jual, 5]);
  wkGrid.push([new Date(d + 'T00:00:00'), 'id2', 'Business Farm Estate Lain', '', 50, '', 7, new Date(last + 'T00:00:00'), 4, 1, 5, 1, 1, 1]); });
ctx2.wkSS = { getSheetByName: n => (n === 'Weekly report' ? { getDataRange: () => ({ getValues: () => wkGrid }) } : null) };
const WK = run2(`readWeeklyInput(wkSS, ['Kebun Contoh'], { y: 2026, m: 10 })`);
ok(WK && WK.weeks.length === 4 && WK.weeks[3].partial && !WK.weeks[2].partial && WK.weeks[0].label === '26/10' && WK.weeks[1].jual === 0,
  'Weekly report: minggu s.d. akhir bulan laporan saja, minggu yang belum penuh ditandai berjalan');
const KD = run2(`(function(){ const P = m => ({ y: 2026, m }), ser = vals => vals.map((v, i) => ({ p: P(5 + i), label: '', value: v }));
  const d = { reportP: P(10), flowPanen: ser([100, 110, 120, 115, 118, 112]), flowMuat: ser([100, 110, 120, 115, 118, 0]), tonase: ser([20, 22, 24, 23, 24, 1]),
    luasPanen: ser([0, 0, 0, 0, 0, 0]), revenueIdr: ser([5, 5, 5, 5, 5, 0]), costHarvest: ser([1, 1, 1, 1, 1, 1]), costLoad: ser([0, 0, 0, 0, 0, 0]),
    flowReturn: ser([0, 0, 0, 0, 0, 0]), flowReturnReason: [], marihat: null, weekly: { name: 'x', weeks: WKW } };
  const s = buildDataCompleteness(d); return { names: s.rows.map(r => r.name), jual: s.rows[2].cells.join(), muat: s.rows[1].k, okCur: s.okCur, n: s.nCur,
    impacts: s.impacts, heads: completenessHeadlines(s), avg: s.avgDays, stop: s.stoppedSince && s.stoppedSince.label, facts: s.facts }; })()`.replace('WKW', JSON.stringify(WK.weeks)).replace(/"start":"[^"]*",/g, ''));
ok(KD.names.join() === 'Janjang panen,Janjang muat,Penjualan (tonase),Luas panen,Pendapatan,Biaya panen' && KD.jual === 'ok,ok,ok,ok,ok,part' && KD.muat === 5 && KD.okCur === 2 && KD.n === 6,
  'matriks: kolom inti selalu tampil, opsional (biaya muat, pulangan) hanya bila pernah diisi; penjualan Nov 1 ton = "sebagian"');
ok(/Tidak ada input aplikasi sejak minggu 9\/11/.test(KD.impacts[0]) && /Luas panen belum pernah diinput/.test(KD.impacts[1]) && KD.stop === '9/11' && KD.avg === 4 &&
   KD.heads[0] === 'Tidak ada input aplikasi sejak 9/11' && KD.heads.every(h => h.length <= 45) && /Penjualan \(tonase\): 5\/6 bulan tercatat lengkap, 1 bulan baru sebagian; Nov BARU SEBAGIAN/.test(KD.facts),
  `dampak & judul kelengkapan: ${KD.heads[0]} | ${KD.impacts.join(' | ')}`);

// Template upkeep baru: labor_cost (biaya pekerja) + material_cost (biaya material) = biaya perawatan
const UPI = run2(`parseUpkeepItems('FERTILIZING; 100000; 50000; B07, SPRAYING; 62000; 0; A Jalan, FERTILIZING; 20000; 0; B08', true)`);
ok(UPI[0].code === 'FERTILIZING' && UPI[0].cost === 170000 && UPI[0].labor === 120000 && UPI[0].material === 50000 && UPI[0].blocks.B07 === 150000 && UPI[1].blocks['A Jalan'] === 62000,
  `item upkeep baru "KODE; pekerja; material; blok": pemupukan ${UPI[0].labor} + ${UPI[0].material} = ${UPI[0].cost}, blok ${Object.keys(UPI[0].blocks).join('/')}`);
const UPO = run2(`parseUpkeepItems('PRUNING; 19110000; B03, SPRAYING; 180000; B06', false)`);
ok(UPO[0].cost === 19110000 && UPO[0].blocks.B03 === 19110000 && UPO[1].blocks.B06 === 180000, 'item upkeep format lama "KODE; biaya; blok" tetap terbaca');
const upGridLM = (mat) => `(function(){ const H = ['month', 'labor_cost(pekerja)', 'material_cost', 'activity_group (name; labor_cost; material_cost; block_name)'];
  const R = [[new Date(2026, 6, 1), 1000000, 0, 'SPRAYING; 1000000; 0; B01'], [new Date(2026, 7, 1), 1200000, 0, 'SPRAYING; 1200000; 0; B01'],
             [new Date(2026, 8, 1), 1500000, ${mat}, 'SPRAYING; 900000; ${mat}; B01, PRUNING; 600000; 0; B02']];
  const v = [['Upkeep Cost 12 bulan juga', '', '', '']].concat([H], R), disp = v.map(r => r.map(x => x instanceof Date ? (x.getDate() + '/' + (x.getMonth() + 1) + '/' + x.getFullYear()) : String(x)));
  const D3 = Object.assign({}, D2); D3.upkeepMonthly = readUpkeepMonthly(v, disp); D3.upkeepAnalysis = buildUpkeepAnalysis(D3);
  const U = D3.upkeepAnalysis, rs = rawatSummary(D3);
  return { m: D3.upkeepMonthly.map(x => [x.labor, x.material, x.total]), split: U.split, mat: U.matAny, facts: describeUpkeepMonthly(D3), cap: rs ? rs.caption : '',
           row: upkeepTableRows(D3)[0], lab: (U.catSeriesLabor.find(c => c.key === 'gulma').series.pop() || {}).value }; })()`;
const UG = run2(upGridLM(800000));
ok(JSON.stringify(UG.m) === '[[1000000,0,1000000],[1200000,0,1200000],[1500000,800000,2300000]]' && UG.split && UG.mat &&
   /biaya perawatan = biaya pekerja \(upah\) \+ biaya material/.test(UG.facts) && /Komposisi September 2026: biaya pekerja Rp1,50 juta, biaya material Rp800\.000 \(35% dari biaya perawatan\)/.test(UG.facts) &&
   /= pekerja .* \+ material /.test(UG.cap) && UG.row.length === 7 && UG.lab === 900000,
  `upkeep template baru: total = pekerja + material (${UG.m[2].join(' / ')}); slide: "${UG.cap.split('. ').pop()}"; tabel ada kolom material; slide biaya pekerja memakai upah saja`);
const UG0 = run2(upGridLM(0));
ok(UG0.split && !UG0.mat && /Biaya material \(kolom material_cost\) bernilai 0 di seluruh 3 bulan/.test(UG0.facts) && !/Komposisi/.test(UG0.facts) &&
   /Biaya material belum diinput; angka ini biaya pekerja saja/.test(UG0.cap) && UG0.row.length === 6,
  'material 0 di semua bulan = belum diinput: tidak dianalisis, slide menyebut angka = biaya pekerja saja');

// FOKUS: temuan & rekomendasi hanya bulan laporan vs bulan sebelumnya (bulan lama bisa belum rapi pencatatannya)
const MT = run2(`monthsInText('Terjual Feb/Jul/Okt 26 beda; Mei 2026 naik; Des 25 rugi; Juni 2026; 26 jjg').map(mkey).join()`);
ok(MT === '2026-4,2026-5,2026-1,2026-6,2026-9,2025-11', `bulan di teks terbaca (Feb/Jul/Okt 26, Mei 2026, Des 25, Juni 2026): ${MT}`);
const FO = run2(`(function(){ const d = { reportP: { y: 2026, m: 10 } };
  return [isOldMonthFinding(d, 'PERLU DICEK: biaya Pembabatan Mei 2026 Rp178 juta'), isOldMonthFinding(d, 'TIDAK KONSISTEN: janjang terjual Nov 26 alur 100 vs 120 (Okt 26 sama)'),
          isOldMonthFinding(d, 'Rugi pada Mei 2026.'), isOldMonthFinding(d, 'PERLU DICEK: BJR di bawah standar'),
          focusFacts(d, 'a\\nPERLU DICEK: biaya Pembabatan Mei 2026 Rp178 juta\\nb'), isOldMonthFinding(d, 'PERLU DICEK: BJR di bawah standar pada Oktober 2026 (19,94 kg vs 27,5 kg)')]; })()`);
ok(FO[0] === true && FO[1] === false && FO[2] === false && FO[3] === false && /^a\n- Konteks bulan lama \(BUKAN temuan.*\): biaya Pembabatan Mei 2026/.test(FO[4]) && !/PERLU DICEK/.test(FO[4]) && FO[5] === true,
  'temuan yang tidak menyebut bulan laporan (hanya bulan lalu/lama) diturunkan jadi konteks; temuan bulan laporan tetap');
ctx2.dUpF = Object.assign({}, ctx2.dUp, { reportP: { y: 2026, m: 8 } });
const UF1 = run2('describeUpkeepMonthly(dUpF)'), R25F = run2(`RECO_CATALOG.find(r => r.code === 'R25').when(dUpF)`);
ok(!/PERLU DICEK: biaya Pembabatan/.test(UF1) && /Catatan \(bukan temuan\): biaya Jun 26/.test(UF1) && /TIDAK KONSISTEN: .* Agu 26/.test(UF1) && R25F && /Agu 26/.test(R25F.evidence) && !/Pembabatan|Jun/.test(R25F.evidence),
  `lonjakan upkeep Jun (3 bulan sebelum bulan laporan Sep) bukan temuan; rekomendasi hanya dari bulan lalu: ${R25F && R25F.evidence}`);
const MS = run2(`(function(){ const pm = m => ({ y: 2026, m }); const d = { reportP: pm(8), jjgHa: [{p:pm(6),value:100},{p:pm(7),value:120},{p:pm(8),value:96}] };
  return [momSignal(d, d.jjgHa), RECO_CATALOG.find(r => r.code === 'R01').when(Object.assign({ blockProd: null }, d))]; })()`);
ok(MS[0].trend === 'turun' && Math.round(MS[0].pct) === -20 && /JJG\/ha Sep 26 turun 20% vs Agu 26/.test(MS[1].evidence),
  `rekomendasi memakai bulan laporan vs bulan lalu, bukan tren 12 bulan: ${MS[1].evidence}`);
const NW = run2(`(function(){ const pm = m => ({ y: 2026, m }); const mk = (m, nw, sold) => ({ p: pm(m), label: 'x', nw, sold, share: nw / (nw + sold) * 100, rp: null });
  const R = RECO_CATALOG.find(r => r.code === 'R20');
  return [R.when({ reportP: pm(8), noWeight: { share: 40, nwSum: 9000, monthly: [mk(5, 9000, 1000), mk(7, 0, 5000), mk(8, 10, 5000)] } }),
          R.when({ reportP: pm(8), noWeight: { share: 5, nwSum: 2000, monthly: [mk(7, 0, 5000), mk(8, 2000, 3000)] } })]; })()`);
ok(NW[0] === null && NW[1] && /^Sep 26: data penjualan 40% janjang belum diinput .*Agu 26 0%/.test(NW[1].evidence),
  'R20 (input penjualan) dinilai dari bulan laporan vs bulan lalu, bukan total periode');

// Janjang terjual antar-tabel: alur = total_sale_jjg (tanpa ditambah janjang tanpa berat) dianggap konsisten; bulan lama tidak dicek
const SV = run2(`(function(){ const rp = D2.reportP, keys = [mkey(rp), mkey(prevMonthOf(rp))];
  const sale = D2.flowSold.map(x => ({ p: x.p, label: x.label, value: x.value }));
  const nw = D2.flowSold.map(x => ({ p: x.p, label: x.label, value: 300 }));
  const D4 = Object.assign({}, D2, { saleJjg: sale, noWeightJjg: nw, flowSoldNoWeight: [] });
  const a = buildFlow(D4).soldVsMain.length;
  // bulan lama berbeda jauh -> tetap tidak ditandai; bulan laporan berbeda dari kedua definisi -> ditandai
  const old = D2.flowSold.find(x => keys.indexOf(mkey(x.p)) < 0);
  const sale2 = sale.map(x => (mkey(x.p) === mkey(old.p) ? Object.assign({}, x, { value: x.value + 5000 }) : x));
  const b = buildFlow(Object.assign({}, D4, { saleJjg: sale2 })).soldVsMain.length;
  const sale3 = sale.map(x => (mkey(x.p) === mkey(rp) ? Object.assign({}, x, { value: x.value + 5000 }) : x));
  const c = buildFlow(Object.assign({}, D4, { saleJjg: sale3 })).soldVsMain.map(x => mkey(x.p));
  return [a, b, c.join(), mkey(rp)]; })()`);
ok(SV[0] === 0 && SV[1] === 0 && SV[2] === SV[3],
  'janjang terjual antar-tabel: alur = total_sale_jjg tidak dianggap beda; selisih bulan lama tidak ditandai; selisih bulan laporan tetap ditandai');

// Bukti di kartu Temuan dipotong per klausa, bukan per kata (tidak ada sisa "; biaya." / "mulai dari blok.")
const TE = run2(`fallbackActionsFromCatalog([{ code: 'R04', priority: 'tinggi', evidence: 'produktivitas November 2026 0,77 t/ha, baru 36% dari standar Marihat S3 per bulan (2,11); biaya pupuk 3% upkeep' },
  { code: 'R23', priority: 'tinggi', evidence: 'indikasi kurang pupuk: hasil 36% dari standar Marihat dan BJR 42% dari standar; mulai dari blok A08, A07, A06' }]).map(a => a.evidence)`);
ok(TE[0] === 'produktivitas November 2026 0,77 t/ha, baru 36% dari standar Marihat S3 per bulan (2,11)' &&
   TE[1] === 'indikasi kurang pupuk: hasil 36% dari standar Marihat dan BJR 42% dari standar', `bukti dipotong per klausa: ${JSON.stringify(TE)}`);

// Masukan deck Wieyanto: bulan laporan = November, Oktober hanya pembanding
const WY = run2(`(function(){ const pm = m => ({ y: 2026, m }), mk = (a, b) => [{ p: pm(9), label: 'Okt 26', value: a }, { p: pm(10), label: 'Nov 26', value: b }];
  const d = { reportP: pm(10), yield: mk(1.09, 1.16), produksi: mk(426.5, 392.58), bjr: mk(21.18, 21.42), saleJjg: mk(21392, 4316),
    flow: { cur: { p: pm(10), stages: [{ name: 'Dipanen', total: 19202 }, { name: 'Dimuat', total: 4143 }, { name: 'Terjual', total: 4316 }] } } };
  const pc = pillarCard({ name: 'Biaya perawatan Okt 26', value: '1,1', unit: 'juta Rp', note: '▲ 5% vs Sep 26', tone: 'bad' }, d);
  return { sum: fallbackSummary(d), pc, head: findingActionHeadline([{ title: 'Input panen, muat, dan jual setiap hari' }], 'x', pm(10)),
           headDes: findingActionHeadline([], 'x', pm(11)) }; })()`);
ok(/^Pada November 2026 yield \*\*1,16 ton\/ha\*\* \(Oktober 2026 1,09 ton\/ha\), dihitung dari 392,6 ton TBS terjual\. Dari 19\.202 janjang dipanen, 4\.316 janjang tercatat terjual dan 14\.886 janjang \(78%\) belum tercatat terjual\./.test(WY.sum) &&
   /setara ±18\.328 janjang .*belum selesai diinput/.test(WY.sum) && !/rata-rata/.test(WY.sum), `ringkasan: yield bulan laporan dari berapa janjang (terjual/belum/dipanen), pembanding bulan lalu: ${WY.sum}`);
ok(WY.pc.value === '–' && /^Nov 26 belum tercatat; Okt 26: Rp1,1 juta$/.test(WY.pc.note) && WY.pc.tone === 'neutral', `kartu pilar: angka Oktober hanya pembanding, bukan angka utama: ${JSON.stringify(WY.pc)}`);
ok(WY.head === 'Temuan dan tindak lanjut bulan Desember 2026' && WY.headDes === 'Temuan dan tindak lanjut bulan Januari 2027', `judul slide temuan menyebut bulan tindak lanjut: ${WY.head} / ${WY.headDes}`);
const WC = run2(`(function(){ const pm = m => ({ y: 2026, m }), mk = (a, b) => [{ p: pm(9), label: 'Okt 26', value: a }, { p: pm(10), label: 'Nov 26', value: b }];
  const d = { reportP: pm(10), costTotal: mk(17740615, 0), costHarvest: mk(16660615, 0), costLoad: [], costUpkeep: mk(1080000, 0), revenueTotal: mk(null, null), profit: [], produksi: mk(426, 392) };
  const cs = buildCostStructure(d), V = MAIN_VISUAL.m_uang(d), b = new SlideBatch('pg', 'u'); V.draw(b);
  return { stale: cs.stale, facts: cs.facts, insight: V.insight, req: JSON.stringify(b.req) }; })()`);
ok(WC.stale && /^BULAN LAPORAN November 2026: biaya pekerja BELUM TERCATAT/.test(WC.facts) && /^Pada November 2026 belum ada data biaya pekerja dan pendapatan/.test(WC.insight) &&
   /Pembanding: Oktober 2026/.test(WC.req) && !/slide ini memakai/.test(WC.req) && !/Rp0/.test(WC.req + WC.insight),
  'biaya pekerja bulan laporan kosong: dinyatakan belum tercatat, Oktober hanya pembanding (tanpa diagram, tanpa Rp0)');
const WL = run2(`(function(){ const b = new SlideBatch('pg', 'c'); drawCompareRows(b, { curLabel: 'Realisasi Nov 26', refLabel: 'Standar Marihat S3 per bulan', badLabel: 'Realisasi Nov 26 di bawah standar',
  rows: [{ label: 'BJR', cur: 20, ref: 30.7, goodUp: true }], caption: '' }); return JSON.stringify(b.req); })()`);
ok(/Realisasi Nov 26 di bawah standar/.test(WL) && !/"Realisasi Nov 26"/.test(WL), 'legenda grafik menjelaskan batang merah (di bawah standar), bukan hanya warna abu-abu/hijau');
const WB = run2(`[blockSlideNote({ cat: 'tua', age: 27, ach: 0.01 }), blockSlideNote({ cat: 'baik', ach: 0.75 })]`);
ok(WB[0] === 'Kandidat peremajaan (umur 27 th); cek luas tercatat' && WB[1] === 'Di bawah standar: pantau bulan depan', `tindak lanjut blok ditulis jelas: ${JSON.stringify(WB)}`);

const WR = run2(`(function(){ const d = { reportP: { y: 2026, m: 10 } };
  const r02 = RECO_CATALOG.find(r => r.code === 'R02').when(d, { detected: [{ text: 'PERLU DICEK: BJR di bawah standar Marihat untuk acuan umur tanaman pada November 2026 (5,85 kg vs standar Marihat 14,1 kg).' }] });
  RECO_CATALOG.push({ code: 'RX1', title: 'x', action: '', signals: '', topics: [], when: () => ({ evidence: 'Okt 26: 19.715 jjg vs Sep 26', priority: 'tinggi' }) },
                    { code: 'RX2', title: 'y', action: '', signals: '', topics: [], when: () => ({ evidence: 'Nov 26 turun vs Okt 26', priority: 'tinggi' }) });
  const codes = detectRecommendations(d, [], []).map(r => r.code); RECO_CATALOG.splice(-2, 2);
  return [r02.evidence, codes.indexOf('RX1') < 0 && codes.indexOf('RX2') >= 0]; })()`);
ok(WR[0] === 'BJR November 2026 5,85 kg, di bawah standar Marihat 14,1 kg' && WR[1] === true,
  `rekomendasi yang buktinya hanya bulan lalu (pembanding) dilewati; bukti bulan laporan tetap: ${WR[0]}`);

// Temuan: semua data yang belum lengkap jadi SATU baris; baris lain fokus pendapatan/biaya/produktivitas/risiko
const GF = run2(`buildFindingActionRows([
  { code: 'R18', title: 'Input panen, muat, dan jual setiap hari', evidence: 'Nov 26: 14.886 jjg (78%) belum tercatat terjual', priority: 'tinggi', basis_pages: [42] },
  { code: 'R07', title: 'Rencanakan peremajaan (replanting) bertahap', evidence: '26 blok (180,6 ha) berumur > 25 th', priority: 'tinggi', basis_pages: [36] },
  { code: 'R21', title: 'Input penjualan per blok di aplikasi', evidence: '8 blok penjualannya belum tercatat', priority: 'tinggi', basis_pages: [47] },
  { code: 'R04', title: 'Evaluasi program pemupukan', evidence: 'produktivitas 63% standar', priority: 'tinggi', basis_pages: [23] },
  { code: 'R23', title: 'Pastikan status pupuk lewat uji daun dan tanah', evidence: 'indikasi kurang pupuk', priority: 'tinggi', basis_pages: [41] },
  { code: 'R13', title: 'Kendalikan biaya pekerja per kg', evidence: 'porsi upah Nov 26 20% (Okt 26 16%)', priority: 'sedang', basis_pages: [17] },
  { code: 'R02', title: 'Tegakkan kriteria matang panen', evidence: 'BJR November 2026 20 kg vs 30 kg', priority: 'tinggi', basis_pages: [25] }],
  [{ finding: 'Biaya pekerja Nov 26 belum tercatat', evidence: 'Nov 26: biaya pekerja belum tercatat vs Okt 26 Rp17,7 juta', follow_up: 'Input biaya', pages: [16] }])`);
ok(GF.length === 4 && GF.filter(r => r.goal === 'data').length === 1 && GF[3].goal === 'data' && GF[3].title === 'Lengkapi pencatatan data setiap hari' &&
   /14\.886 jjg/.test(GF[3].evidence) && /8 blok/.test(GF[3].evidence) && !GF.some(r => r.code === 'R04') &&
   GF.slice(0, 3).map(r => r.goal).join() === 'risiko,produktivitas,biaya',
  `temuan data digabung jadi satu baris; lainnya beda tujuan: ${GF.map(r => `[${r.goal}] ${r.title}`).join(' | ')}`);
const GL = run2(`(function(){ const b = new SlideBatch('pg', 't'); drawFindingActions(b, [{ goal: 'pendapatan', title: 'Tegakkan kriteria matang panen', evidence: 'BJR', priority: 'tinggi', pages: [] }], () => null); return JSON.stringify(b.req); })()`);
ok(/TAMBAH PENDAPATAN/.test(GL), 'baris temuan diberi label tujuan bagi owner');
const GP = run2(`catalogForPrompt()`);
ok(/R12 \| Optimalkan harga jual TBS \| tujuan: Tambah pendapatan/.test(GP) && /R18 .*tujuan: Kelengkapan data/.test(GP), 'katalog di paket Claude memuat tujuan tiap kode');
const PX = run2(`(function(){ const pm = m => ({ y: 2026, m }), mk = (a, b) => [{ p: pm(9), label: 'Okt 26', value: a }, { p: pm(10), label: 'Nov 26', value: b }];
  return computePillars({ reportP: pm(10), produksiActual: true, produksi: mk(426, 392), bjr: mk(21.2, 21.4), yield: mk(1.09, 1.16), costUpkeep: mk(1080000, 0), revenueTotal: [] }).map(p => p.title); })()`);
ok(PX.join() === 'Panen,Produktivitas', `kartu pilar tanpa data bulan laporan dihilangkan: ${PX.join()}`);

console.log(process.exitCode ? '\nADA YANG GAGAL' : '\nSEMUA UJI LOLOS');
