/**
 * File 12: KelengkapanData.gs
 * Slide utama "Kelengkapan Pencatatan Kebun" (deck utama, sebelum Temuan dan Tindakan):
 *   - matriks jenis catatan × 6 bulan terakhir s.d. bulan laporan (tercatat / belum diinput),
 *   - hari input aplikasi per minggu (8 minggu terakhir) dari sheet "Weekly report" bila nama kebunnya cocok,
 *   - dampak data yang belum diinput terhadap angka di slide lain (yield, Marihat, alur janjang).
 * Sudut pandang penyedia layanan: ini bahan pendampingan pencatatan, bukan menyalahkan tim kebun.
 */

const COMPLETENESS_MONTHS = 6;
const COMPLETENESS_PARTIAL = 0.25;   // jumlah bulan ini < 25% median bulan sebelumnya = baru sebagian diinput
const WEEKLY_WEEKS = 8;
const WEEKLY_SHEET_NAMES = ['Weekly report', 'weekly report', 'Weekly Report'];
const WEEKLY_STOPWORDS = ['business', 'farm', 'estate', 'kebun', 'pt', 'kt', 'kps', 'cv', 'ud'];

/** Jarak edit (Levenshtein) dua kata pendek. */
function wordDistance(a, b) {
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

/** Kata penting nama kebun (tanpa "Business Farm Estate", "Kebun", "PT", ...). */
function kebunTokens(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/)
    .filter(w => w && WEEKLY_STOPWORDS.indexOf(w) < 0);
}

/**
 * Cocokkan nama sheet/judul kebun dengan nama di Weekly report. Semua kata nama kandidat harus ada (boleh salah ketik
 * ringan: 1 huruf untuk kata ≤ 5 huruf, 2 huruf untuk kata lebih panjang). Nama dengan kata cocok terbanyak dipilih;
 * bila dua nama sama kuat (mis. "Becquini" cocok ke Dumai dan Mahato), tidak dipilih apa pun.
 */
function matchWeeklyName(candidates, names) {
  const close = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && wordDistance(a, b) <= (Math.max(a.length, b.length) > 5 ? 2 : 1));
  const score = name => {
    const wt = kebunTokens(name);
    return Math.max.apply(null, [0].concat(candidates.map(c => {
      const ct = kebunTokens(c);
      return ct.length && ct.every(t => wt.some(w => close(t, w))) ? ct.length : 0;
    })));
  };
  const scored = names.map(n => ({ n, s: score(n) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
  if (!scored.length || (scored[1] && scored[1].s === scored[0].s)) return null;
  return scored[0].n;
}

function asDate(v) {
  if (v instanceof Date) return v;
  if (v && typeof v === 'object' && v.d) return new Date(v.d + 'T00:00:00');
  const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/) || null;
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const m2 = String(v || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m2 ? new Date(Number(m2[3]), Number(m2[2]) - 1, Number(m2[1])) : null;
}

/**
 * Baca sheet "Weekly report" (satu baris per kebun per minggu). Mengembalikan
 * {name, weeks:[{start, label, days, usersActive, usersReg, panen, muat, jual, rawat, partial}]} atau null.
 * reportP membatasi minggu sampai akhir bulan laporan.
 */
function readWeeklyInput(ss, candidates, reportP) {
  if (!ss || !ss.getSheetByName) return null;
  let sh = null;
  WEEKLY_SHEET_NAMES.some(n => { sh = ss.getSheetByName(n); return !!sh; });
  if (!sh) return null;
  const v = sh.getDataRange().getValues();
  const hr = v.findIndex(r => r.some(x => norm(x) === 'week_start') && r.some(x => norm(x) === 'nama_kebun'));
  if (hr < 0) return null;
  const col = n => v[hr].findIndex(x => norm(x) === n);
  const c = { start: col('week_start'), name: col('nama_kebun'), days: col('hari_aktif_input'), last: col('tgl_input_terakhir'),
    reg: col('user_terdaftar'), act: col('user_aktif'), panen: col('catatan_panen'), muat: col('catatan_muat'), jual: col('catatan_jual'), rawat: col('catatan_rawat') };
  if (c.start < 0 || c.name < 0 || c.days < 0) return null;
  const rows = v.slice(hr + 1).filter(r => r[c.name] && asDate(r[c.start]));
  const names = rows.map(r => String(r[c.name]).trim()).filter((n, i, a) => a.indexOf(n) === i);
  const name = matchWeeklyName(candidates.filter(Boolean), names);
  if (!name) return null;
  const num = x => { const n = typeof x === 'number' ? x : parseNum(x); return n === null || n === undefined || isNaN(n) ? 0 : n; };
  // Minggu belum penuh: akhir minggu melewati tanggal input terakhir SEMUA kebun pada minggu itu (data ditarik di tengah minggu)
  const lastByWeek = {};
  if (c.last >= 0) rows.forEach(r => { const k = asDate(r[c.start]).getTime(), d = asDate(r[c.last]);
    if (d && (!lastByWeek[k] || d > lastByWeek[k])) lastByWeek[k] = d; });
  const endOfReport = reportP ? new Date(reportP.y, reportP.m + 1, 0) : null;
  const weeks = rows.filter(r => String(r[c.name]).trim() === name).map(r => {
    const start = asDate(r[c.start]), end = new Date(start.getTime() + 6 * 864e5), lastAll = lastByWeek[start.getTime()];
    return { start, label: `${start.getDate()}/${start.getMonth() + 1}`, days: Math.min(7, num(r[c.days])),
      usersActive: c.act >= 0 ? num(r[c.act]) : null, usersReg: c.reg >= 0 ? num(r[c.reg]) : null,
      panen: c.panen >= 0 ? num(r[c.panen]) : null, muat: c.muat >= 0 ? num(r[c.muat]) : null,
      jual: c.jual >= 0 ? num(r[c.jual]) : null, rawat: c.rawat >= 0 ? num(r[c.rawat]) : null,
      partial: !!(lastAll && lastAll < end) };
  }).filter(w => !endOfReport || w.start <= endOfReport)
    .sort((a, b) => a.start - b.start).slice(-WEEKLY_WEEKS);
  return weeks.length ? { name, weeks } : null;
}

/** Jenis catatan yang dinilai: inti (selalu tampil) + opsional (tampil bila pernah diisi). */
function completenessKinds(d) {
  const has = s => (s || []).some(x => x.value > 0);
  const reasonAt = p => (d.flowReturnReason || []).some(x => mkey(x.p) === mkey(p) && parseReturnReasons(x.value).length > 0);
  const panenSer = (d.flowPanen && d.flowPanen.length) ? d.flowPanen : d.totalJjg;
  const K = [
    { key: 'panen', name: 'Janjang panen', ser: panenSer, core: true, qty: true },
    { key: 'muat', name: 'Janjang muat', ser: d.flowMuat, core: true, qty: true },
    { key: 'jual', name: 'Penjualan (tonase)', ser: d.tonase, core: true, qty: true },
    { key: 'luas', name: 'Luas panen', ser: d.luasPanen, core: true },
    { key: 'pendapatan', name: 'Pendapatan', ser: d.revenueIdr },
    { key: 'bpanen', name: 'Biaya panen', ser: d.costHarvest },
    { key: 'bmuat', name: 'Biaya muat', ser: d.costLoad },
    { key: 'brawat', name: 'Biaya perawatan', ser: d.costUpkeepRaw && d.costUpkeepRaw.length ? d.costUpkeepRaw : d.costUpkeep },
    { key: 'pulangan', name: 'Janjang pulangan', ser: d.flowReturn, extra: reasonAt }
  ];
  return K.filter(k => k.ser && k.ser.length && (k.core || has(k.ser) || (k.extra && (d.flowReturnReason || []).some(x => parseReturnReasons(x.value).length > 0))));
}

/**
 * Kelengkapan pencatatan: {months:[p], rows:[{key,name,core,cells:[bool], n, k, curOk}], cur, okCur, nCur,
 * missingCur:[name], weekly, avgDays, impacts:[teks], facts, insight}
 */
function buildDataCompleteness(d) {
  if (!d.reportP) return null;
  const kinds = completenessKinds(d);
  if (!kinds.length) return null;
  // Bulan: s.d. bulan laporan, maksimal 6 bulan, tidak sebelum bulan data pertama
  const firsts = kinds.map(k => k.ser[0] && k.ser[0].p).filter(Boolean);
  const first = firsts.reduce((a, p) => (!a || p.y * 12 + p.m < a.y * 12 + a.m ? p : a), null);
  const months = [];
  let p = d.reportP;
  while (months.length < COMPLETENESS_MONTHS && first && p.y * 12 + p.m >= first.y * 12 + first.m) { months.unshift(p); p = prevMonthOf(p); }
  if (!months.length) return null;
  // Sel: 'ok' (tercatat), 'part' (baru sebagian: jumlah < 25% median 3+ bulan tercatat sebelumnya), 'miss' (belum diinput)
  const rows = kinds.map(k => {
    const cells = months.map(m => {
      const v = valAt(k.ser, m);
      if (!((v !== null && v > 0) || (k.extra && k.extra(m)))) return 'miss';
      if (!k.qty) return 'ok';
      const before = k.ser.filter(x => x.value > 0 && x.p.y * 12 + x.p.m < m.y * 12 + m.m).map(x => x.value).sort((a, b) => a - b);
      const med = before.length >= 3 ? before[Math.floor(before.length / 2)] : null;
      return med && v < med * COMPLETENESS_PARTIAL ? 'part' : 'ok';
    });
    const n = cells.length, ok = cells.filter(c => c === 'ok').length, last = cells[n - 1];
    const v = valAt(k.ser, months[n - 1]), before = k.ser.filter(x => x.value > 0 && x.p.y * 12 + x.p.m < months[n - 1].y * 12 + months[n - 1].m).map(x => x.value).sort((a, b) => a - b);
    const partPct = last === 'part' ? (v / before[Math.floor(before.length / 2)]) * 100 : null;
    return { key: k.key, name: k.name, core: !!k.core, cells, n, k: ok, kAny: cells.filter(c => c !== 'miss').length, curOk: last === 'ok', curPart: last === 'part', partPct };
  });
  const cur = months[months.length - 1], mon = monthLong(cur), ms = BULAN_PENDEK[cur.m];
  const okCur = rows.filter(r => r.curOk).length, missingCur = rows.filter(r => !r.curOk && !r.curPart).map(r => r.name.toLowerCase());
  const neverCore = rows.filter(r => r.core && r.kAny === 0).map(r => r.name.toLowerCase());
  const partCur = rows.filter(r => r.curPart);

  // Dampak ke slide lain (hanya yang benar-benar terjadi)
  const impacts = [];
  const rowOf = key => rows.find(r => r.key === key);
  const M = d.marihat;
  const jr = rowOf('jual');
  if (rowOf('luas') && rowOf('luas').kAny === 0) impacts.push('Luas panen belum pernah diinput, sehingga yield per hektar dan pencapaian standar Marihat tidak dapat dihitung.');
  else if (M && M.stale && M.monthLabel) impacts.push(`Penjualan ${mon} belum lengkap, sehingga yield dan pencapaian Marihat memakai ${M.monthLabel}.`);
  else if (jr && jr.curPart) impacts.push(`Penjualan ${mon} baru ${fmt(jr.partPct, 0)}% dari biasanya, kemungkinan belum selesai diinput; yield dan pencapaian Marihat ${ms} terbaca rendah.`);
  else if (jr && !jr.curOk) impacts.push(`Penjualan ${mon} belum diinput, sehingga TBS terjual dan pendapatan ${ms} belum bisa dibaca.`);
  const fl = d.flow;
  if (rowOf('muat') && !rowOf('muat').curOk && !rowOf('muat').curPart && rowOf('muat').kAny > 0) impacts.push(`Muat ${mon} belum diinput, sehingga alur janjang memakai bulan terakhir yang lengkap.`);
  else if (rowOf('muat') && rowOf('muat').kAny === 0) impacts.push('Janjang muat belum pernah diinput, sehingga alur panen sampai terjual belum bisa ditelusuri.');
  if (impacts.length < 2 && rows.some(r => r.key.charAt(0) === 'b' && !r.curOk && r.kAny > 0)) {
    const costs = rows.filter(r => r.key.charAt(0) === 'b' && !r.curOk && r.kAny > 0).map(r => r.name.toLowerCase());
    impacts.push(`${costs.join(' dan ').replace(/^./, s => s.toUpperCase())} ${ms} belum diinput, sehingga total biaya bulan ini belum lengkap.`);
  }

  // Input mingguan (opsional)
  const W = d.weekly, full = W ? W.weeks.filter(w => !w.partial) : [];
  const avgDays = full.length ? full.reduce((a, w) => a + w.days, 0) / full.length : null;
  const lastFull = full[full.length - 1] || null;
  const jualWeeks = full.filter(w => w.jual !== null && w.jual > 0).length;
  const zeroWeeks = full.filter(w => w.days === 0).length;
  // Input berhenti: minggu penuh terakhir (berturut-turut sampai minggu terakhir) tanpa input sama sekali
  let stopIdx = full.length;
  while (stopIdx > 0 && full[stopIdx - 1].days === 0) stopIdx--;
  const stoppedSince = stopIdx < full.length && stopIdx > 0 ? full[stopIdx] : null;
  if (stoppedSince) impacts.unshift(`Tidak ada input aplikasi sejak minggu ${stoppedSince.label}, sehingga data ${mon} belum lengkap.`);

  const weeklyTxt = avgDays !== null
    ? `Input aplikasi rata-rata ${fmt(avgDays, 1)} hari per minggu selama ${full.length} minggu penuh terakhir${lastFull && lastFull.usersReg ? `; minggu ${lastFull.label} ada ${fmt(lastFull.usersActive, 0)} dari ${fmt(lastFull.usersReg, 0)} user aktif` : ''}.` : '';
  const insight = trimToSentence([
    `${okCur} dari ${rows.length} jenis catatan ${mon} sudah lengkap${partCur.length ? `; baru sebagian: ${partCur.map(r => r.name.toLowerCase()).join(', ')}` : ''}${missingCur.length ? `; belum diinput: ${missingCur.slice(0, 3).join(', ')}${missingCur.length > 3 ? `, dan ${missingCur.length - 3} lainnya` : ''}` : ''}.`,
    impacts[0] || '', weeklyTxt].filter(Boolean).join(' '), AI_LIMITS.MAIN_INSIGHT_MAX_CHARS);
  const facts = `KELENGKAPAN PENCATATAN ${months.map(m => BULAN_PENDEK[m.m] + ' ' + String(m.y).slice(2)).join(', ')} (tercatat = nilai > 0 di sheet; 0/kosong = belum diinput):\n` +
    rows.map(r => `- ${r.name}: ${r.k}/${r.n} bulan tercatat lengkap${r.kAny > r.k ? `, ${r.kAny - r.k} bulan baru sebagian` : ''}${r.curOk ? '' : r.curPart ? `; ${ms} BARU SEBAGIAN (${fmt(r.partPct, 0)}% dari median bulan sebelumnya)` : `; ${ms} BELUM DIINPUT`}${r.kAny === 0 ? ' (belum pernah diisi)' : ''}`).join('\n') +
    (impacts.length ? `\n- Dampak ke slide lain: ${impacts.join(' ')}` : '') +
    (W ? `\n- Input mingguan aplikasi (sheet Weekly report, nama "${W.name}"): ${W.weeks.map(w => `${w.label} ${fmt(w.days, 0)} hari${w.partial ? ' (minggu berjalan)' : ''}`).join('; ')}. ${weeklyTxt}` +
      (full.length && full[0].jual !== null ? ` Minggu dengan catatan jual: ${jualWeeks} dari ${full.length}.` : '') + (zeroWeeks ? ` Minggu tanpa input: ${zeroWeeks}.` : '')
      : '\n- Data input mingguan tidak tersedia untuk kebun ini (nama kebun tidak ditemukan di sheet Weekly report); JANGAN membahas frekuensi input harian.');
  return { months, rows, cur, okCur, nCur: rows.length, missingCur, partCur, neverCore, stoppedSince, weekly: W, full, avgDays, lastFull, jualWeeks, zeroWeeks,
    impacts, insight, facts };
}

/** Matriks kelengkapan (atas) + hari input per minggu (bawah) di area konten slide utama. */
function drawDataCompleteness(b, s) {
  const C = DECK_CONFIG.COLOR, A = DECK_CONFIG.LAYOUT.CONTENT, W = DECK_CONFIG.WEIGHT, T = DECK_CONFIG.TYPE;
  const hasWeek = !!(s.weekly && s.weekly.weeks.length);
  const capLines = s.impacts.slice(0, 2);
  const capH = capLines.length ? capLines.reduce((a, t) => a + estLines(t, T.CAPTION, A.width) * T.CAPTION * 1.3, 0) + 4 : 0;
  const weekH = hasWeek ? 96 : 0;
  const gridAvail = A.height - capH - weekH - (hasWeek ? 10 : 0) - 10;
  const headH = 26, rowH = Math.max(14, Math.min(22, (gridAvail - headH) / s.rows.length));
  const labelW = 112, countW = 44, nM = s.months.length;
  const cellW = (A.width - labelW - countW) / nM;
  const x0 = A.left, y0 = A.top;

  // Sorotan kolom bulan laporan (digambar lebih dulu agar label dan kotak di atasnya)
  b.card(x0 + labelW + cellW * (nM - 1) + 1, y0 + 10, cellW - 2, headH - 10 + rowH * s.rows.length + 2, { fill: C.TINT, border: C.BORDER });
  // Kepala: label bulan + legenda
  b.text('JENIS CATATAN', x0, y0, labelW, 12, { size: T.CAPTION, weight: W.HEAVY, color: C.GREEN, align: 'START', valign: 'TOP', nowrap: true });
  s.months.forEach((m, i) => b.label(`${BULAN_PENDEK[m.m]} ${String(m.y).slice(2)}`, x0 + labelW + cellW * (i + 0.5), y0 + 12, cellW,
    { size: T.CAPTION, weight: i === nM - 1 ? W.HEAVY : W.STRONG, color: i === nM - 1 ? C.INK : C.MUTED, height: 12 }));
  b.label('Terisi', x0 + A.width - countW / 2, y0 + 12, countW, { size: T.CAPTION, weight: W.HEAVY, color: C.INK, height: 12 });
  // legenda kecil kanan atas
  const lgY = y0 + 1, lg = [['tercatat', C.CHART_MID, 46], ['sebagian', C.WARNING, 48], ['belum diinput', C.DIVIDER, 64]];
  let lx = x0 + A.width - lg.reduce((a, x) => a + x[2] + 12, 0);
  lg.forEach(([t, col, w]) => { b.rect(lx, lgY + 2, 8, 8, col, 'ROUND_RECTANGLE'); b.text(t, lx + 11, lgY, w, 12, { size: 7.9, color: C.MUTED, align: 'START', valign: 'TOP', nowrap: true }); lx += w + 12; });

  s.rows.forEach((r, j) => {
    const y = y0 + headH + rowH * j;
    if (j > 0) b.line(x0, y, x0 + A.width, y, C.DIVIDER, 0.5);
    b.text(r.name, x0, y, labelW, rowH, { size: T.CAPTION + 0.5, weight: r.core ? W.STRONG : W.BODY, color: C.INK, align: 'START', valign: 'MIDDLE', nowrap: true });
    const sq = Math.min(rowH - 6, 12);
    r.cells.forEach((st, i) => {
      const cx = x0 + labelW + cellW * (i + 0.5);
      b.rect(cx - sq / 2, y + (rowH - sq) / 2, sq, sq, st === 'ok' ? C.CHART_MID : st === 'part' ? C.WARNING : C.DIVIDER, 'ROUND_RECTANGLE');
    });
    const col = r.k === r.n ? C.GREEN : r.kAny === 0 ? C.DANGER : C.WARNING;
    b.label(`${r.k}/${r.n}`, x0 + A.width - countW / 2, y + (rowH - 13) / 2, countW, { size: T.CAPTION + 0.5, weight: W.HEAVY, color: col, height: 13 });
  });
  let y = y0 + headH + rowH * s.rows.length + 8;

  // Hari input per minggu
  if (hasWeek) {
    const wk = s.weekly.weeks, nW = wk.length;
    const avgTxt = s.avgDays !== null ? ` · rata-rata ${fmt(s.avgDays, 1)} hari/minggu` : '';
    const usrTxt = s.lastFull && s.lastFull.usersReg ? ` · user aktif ${fmt(s.lastFull.usersActive, 0)} dari ${fmt(s.lastFull.usersReg, 0)}` : '';
    b.text(`HARI INPUT APLIKASI PER MINGGU${avgTxt}${usrTxt}`, x0, y, A.width, 12, { size: T.CAPTION, weight: W.HEAVY, color: C.GREEN, align: 'START', valign: 'TOP', nowrap: true });
    const top = y + 26, ph = weekH - 26 - 26, yb = top + ph, gw = A.width / nW, bw = Math.min(30, gw * 0.55);
    b.line(x0, yb, x0 + A.width, yb, C.MUTED, 0.75);
    b.line(x0, top, x0 + A.width, top, C.DIVIDER, 0.5, true);
    b.text('7 hari', x0 + A.width - 40, top - 11, 40, 10, { size: 7.9, color: C.MUTED, align: 'END', valign: 'TOP', nowrap: true });
    wk.forEach((w, i) => {
      const cx = x0 + gw * (i + 0.5), h = ph * w.days / 7;
      const color = w.partial ? C.NEUTRAL : w.days >= 5 ? C.GREEN : w.days >= 3 ? C.WARNING : C.DANGER;
      if (h > 0) b.rect(cx - bw / 2, yb - h, bw, h, color);
      b.label(w.partial ? `${fmt(w.days, 0)}*` : fmt(w.days, 0), cx, yb - h - 13, gw, { size: T.CAPTION, weight: W.HEAVY, color: w.days === 0 ? C.DANGER : C.INK, height: 12 });
      b.label(w.label, cx, yb + 2, gw, { size: 7.9, color: C.MUTED, height: 11 });
      if (w.jual !== null) b.label(w.jual > 0 ? 'jual ✓' : 'jual –', cx, yb + 13, gw, { size: 7.9, weight: W.STRONG, color: w.jual > 0 ? C.GREEN : C.DANGER, height: 11 });
    });
    y = yb + 28;
  }
  // Dampak ke slide lain
  capLines.forEach(t => {
    const h = estLines(t, T.CAPTION, A.width) * T.CAPTION * 1.3;
    b.text(t, x0, y, A.width, h, { size: T.CAPTION, weight: W.HEAVY, color: C.DANGER, align: 'START', valign: 'TOP', lineSpacing: 115 });
    y += h + 2;
  });
  const partial = hasWeek && s.weekly.weeks.some(w => w.partial);
  if (partial && y + 10 <= A.top + A.height) b.text('* minggu berjalan, belum penuh', x0 + A.width - 160, A.top + A.height - 10, 160, 10, { size: 7.9, color: C.MUTED, align: 'END', valign: 'TOP', nowrap: true });
}

/** Judul slide kelengkapan pencatatan (≤ 45 karakter). */
function completenessHeadlines(s) {
  if (!s) return null;
  const ms = BULAN_PENDEK[s.cur.m];
  const lowCore = s.rows.filter(r => r.core && !r.curOk && !r.curPart).map(r => r.name.toLowerCase());
  const out = [];
  if (s.stoppedSince) out.push(`Tidak ada input aplikasi sejak ${s.stoppedSince.label}`);
  if (s.okCur === s.nCur) out.push(`Semua ${s.nCur} jenis catatan ${ms} sudah lengkap`);
  if (s.neverCore.length) out.push(`${s.neverCore[0].replace(/^./, c => c.toUpperCase())} belum pernah diinput`);
  const pc = s.partCur.find(r => r.core);
  if (pc) out.push(`${pc.name.replace(/ \(.*\)$/, '')} ${ms} baru ${fmt(pc.partPct, 0)}% dari biasanya`);
  if (lowCore.length) out.push(`${lowCore[0].replace(/^./, c => c.toUpperCase())} ${ms} belum diinput`);
  out.push(`${s.okCur} dari ${s.nCur} jenis catatan ${ms} sudah lengkap`, `Pencatatan ${ms}: ${s.okCur} dari ${s.nCur} lengkap`);
  return out;
}
