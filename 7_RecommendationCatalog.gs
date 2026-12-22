/**
 * File 7: RecommendationCatalog.gs
 * Katalog rekomendasi standar perkebunan kelapa sawit (sama untuk semua kebun).
 *
 * Cara kerja:
 *  1. Script membaca data kebun dan menandai kode rekomendasi yang TERINDIKASI (fungsi `when`), lengkap dengan buktinya.
 *  2. Gemini menerima seluruh katalog + indikasi itu, menganalisis data lebih lanjut, lalu MEMILIH 3–4 kode
 *     yang paling berdampak untuk kebun ini dan menulis detail spesifiknya (blok, bulan, angka, target waktu).
 *  3. Judul kartu diambil dari katalog (bahasanya seragam untuk semua customer); detail dari Gemini.
 *  4. Jika Gemini gagal, kode yang terindikasi dipakai langsung sebagai rekomendasi.
 *
 * Tim agronomi bisa menambah/mengubah item di sini tanpa menyentuh kode lain.
 * Field: code, title (judul kartu), action (inti tindakan standar), signals (kapan relevan, untuk Gemini),
 *        topics (id slide terkait), when(d, ctx) -> null | {evidence, priority}
 *
 * FOKUS: bukti setiap rekomendasi diambil dari BULAN LAPORAN dibanding BULAN SEBELUMNYA (momSignal, focusKeys).
 * Bulan yang lebih lama bisa belum rapi pencatatannya, jadi tidak dipakai sebagai dasar rekomendasi.
 */

/*
 * TUJUAN BAGI OWNER per rekomendasi. Slide Temuan: paling banyak SATU baris kelengkapan data (semua data yang belum
 * lengkap digabung), baris lain fokus pada tambah pendapatan, tekan biaya, naikkan produktivitas, dan kelola risiko.
 */
const RECO_GOALS = { pendapatan: 'Tambah pendapatan', biaya: 'Tekan biaya', produktivitas: 'Naikkan produktivitas', risiko: 'Kelola risiko', data: 'Kelengkapan data' };
const RECO_GOAL_OF = {
  R01: 'produktivitas', R02: 'pendapatan', R03: 'pendapatan', R04: 'produktivitas', R05: 'produktivitas', R06: 'risiko', R07: 'risiko',
  R08: 'produktivitas', R09: 'risiko', R10: 'produktivitas', R11: 'biaya', R12: 'pendapatan', R13: 'biaya', R14: 'data', R15: 'risiko',
  R16: 'produktivitas', R17: 'produktivitas', R18: 'data', R19: 'data', R20: 'data', R21: 'data', R22: 'produktivitas', R23: 'produktivitas',
  R24: 'biaya', R25: 'biaya', R26: 'data', R27: 'pendapatan', R28: 'data'
};
/** Tujuan satu baris temuan: dari kode katalog, selain itu dari kata-katanya (data belum tercatat/diinput = kelengkapan data). */
function findingGoal(r) {
  if (r && RECO_GOALS[r.goal]) return r.goal;
  // muat "belum tercatat" umumnya data muat belum diinput: masuk kelengkapan data, bukan kapasitas muat
  if (r && r.code === 'R09' && /belum tercatat|dimuat 0\b/i.test(String(r.evidence || ''))) return 'data';
  if (r && RECO_GOAL_OF[r.code]) return RECO_GOAL_OF[r.code];
  const t = r ? [r.finding, r.evidence, r.title].join(' ') : '';
  if (/belum (tercatat|diinput|terinput|lengkap|diisi)|pencatatan|\binput\b|Rp0\b|tidak ada data|lengkapi data|catatan data|ketidaksesuaian|tidak konsisten/i.test(t)) return 'data';
  if (/biaya|upah|pengeluaran/i.test(t)) return 'biaya';
  if (/harga|pendapatan|BJR|brondolan|matang|pulangan/i.test(t)) return 'pendapatan';
  if (/hama|penyakit|replanting|peremajaan|restan|jalan|umur/i.test(t)) return 'risiko';
  return 'produktivitas';
}

const RECO_CATALOG = [
  { code: 'R01', title: 'Perketat rotasi panen',
    action: 'Jaga rotasi panen 7–10 hari per ancak agar janjang matang tidak tertinggal di pokok; jadwalkan ancak lewat RKH agar rotasinya bisa dipantau.',
    signals: 'JJG/ha bulan laporan turun dibanding bulan lalu; blok jarang dipanen.',
    topics: ['jjg', 'produksi'],
    when: d => { const P = d.blockProd;
      if (P && P.rotasiRows.length >= 3) return { evidence: `${P.rotasiRows.length} blok berproduktivitas rendah karena jarang dipanen, mis. ${P.rotasiRows.slice(0, 3).map(r => `${r.name} ${r.harvestMonths}/${P.nMonths} bln`).join(', ')}`, priority: 'tinggi' };
      // janjang terjual bulan laporan belum selesai diinput (tonase jauh melebihi janjang × BJR): JJG/ha tampak turun, bukan temuan rotasi
      const B = typeof yieldBasis === 'function' ? yieldBasis(d) : null;
      if (B && B.mismatch) return null;
      const g = momSignal(d, d.jjgHa); return g.trend === 'turun'
      ? { evidence: `JJG/ha ${g.text} (${fmt(g.cur, 1)} vs ${fmt(g.prev, 1)})`, priority: 'tinggi' } : null; } },

  { code: 'R02', title: 'Tegakkan kriteria matang panen',
    action: 'Panen hanya janjang matang (brondolan lepas sesuai standar) dan periksa mutu buah di TPH.',
    signals: 'BJR bulan laporan di bawah acuan umur tanaman atau turun dibanding bulan lalu.',
    topics: ['bjr', 'yield'],
    when: (d, ctx) => {
      const below = (ctx.detected || []).find(x => /acuan umur/.test(x.text));
      if (below) {
        // ringkas: jumlah bulan di bawah standar + bulan terburuk (tanpa memotong kalimat di tengah)
        const m = [...below.text.matchAll(/([A-Z][a-z]+ \d{4}) \(([\d.,]+) kg vs standar Marihat ([\d.,]+) kg\)/g)];
        const worst = m.sort((a, b2) => parseNum(a[2]) / parseNum(a[3]) - parseNum(b2[2]) / parseNum(b2[3]))[0];
        return { evidence: m.length === 1 ? `BJR ${worst[1]} ${worst[2]} kg, di bawah standar Marihat ${worst[3]} kg`
          : m.length ? `BJR di bawah standar Marihat pada ${m.length} bulan; terendah ${worst[1]}: ${worst[2]} kg vs ${worst[3]} kg`
          : 'BJR di bawah standar Marihat untuk umur tanamannya', priority: 'tinggi' };
      }
      const g = momSignal(d, d.bjr.length ? d.bjr : d.bjrImplied); return g.trend === 'turun'
      ? { evidence: `BJR ${g.text} (${fmt(g.cur, 1)} vs ${fmt(g.prev, 1)} kg)`, priority: 'tinggi' } : null; } },

  { code: 'R03', title: 'Kutip brondolan sampai bersih',
    action: 'Wajibkan pengutipan brondolan di piringan dan TPH; brondolan tertinggal langsung mengurangi tonase.',
    signals: 'Yield bulan laporan turun dibanding bulan lalu sementara JJG/ha relatif stabil; BJR rendah.',
    topics: ['yield', 'bjr'],
    when: d => { const y = momSignal(d, d.yield), j = momSignal(d, d.jjgHa); return y.trend === 'turun' && ['stabil', 'naik'].indexOf(j.trend) >= 0
      ? { evidence: `yield ${y.text} padahal JJG/ha ${j.trend}`, priority: 'sedang' } : null; } },

  { code: 'R04', title: 'Evaluasi program pemupukan',
    action: 'Tinjau dosis, jenis, dan waktu aplikasi pupuk per blok; aplikasikan saat tanah lembap dan sesuai rekomendasi analisis daun/tanah.',
    signals: 'Produktivitas bulan laporan jauh di bawah standar Marihat untuk umurnya; yield turun dibanding bulan lalu; pemupukan lama tidak tercatat.',
    topics: ['yield', 'upkeep', 'umur'],
    when: d => { const y = momSignal(d, d.yield); const fert = upkeepItems(d).find(x => /fert|pupuk|pemupukan/i.test(x.name));
      const M = d.marihat, UF = d.upkeepAnalysis && d.upkeepAnalysis.fert;
      // Catatan upkeep per bulan: tidak ada / sudah lama tidak ada pemupukan
      if (UF && UF.of >= 6 && (UF.months === 0 || UF.monthsSince >= 6)) return { evidence: UF.months === 0
        ? `tidak ada biaya pemupukan dalam ${UF.of} bulan catatan upkeep` : `pemupukan terakhir ${monthLong(UF.last)}, ${UF.monthsSince} bulan sebelum bulan laporan (acuan 2–3 kali/tahun)`,
        priority: M && M.reliable && M.achTon < 0.7 ? 'tinggi' : 'sedang' };
      if (M && M.reliable && M.achTon < 0.7) return { evidence: `produktivitas ${monthLong(M.month)} ${fmt(M.realTonHa, 2)} t/ha, baru ${fmtPct(M.achTon * 100, 0)} dari standar Marihat ${M.cls} per bulan (${fmt(M.potMon.ton, 2)})${fert ? `; biaya pupuk ${fmtPct(fert.pct, 0)} upkeep` : ''}`, priority: M.achTon < 0.5 ? 'tinggi' : 'sedang' };
      return y.trend === 'turun'
        ? { evidence: `yield ${y.text}${fert ? `; biaya pupuk ${fmtRp(fert.value)} (${fmtPct(fert.pct, 0)} upkeep)` : ''}`, priority: 'sedang' } : null; } },

  { code: 'R05', title: 'Rawat piringan, pasar pikul, dan gawangan',
    action: 'Kendalikan gulma di piringan dan pasar pikul agar panen dan pengutipan brondolan lancar.',
    signals: 'Biaya pemeliharaan (slashing/weeding) kecil atau tidak tercatat; produktivitas pemanen rendah.',
    topics: ['upkeep', 'mandorpanen'],
    // bulan laporan & bulan lalu saja (tanpa bulan tidak wajar); keduanya harus ada catatan upkeep
    when: d => { const U = d.upkeepAnalysis; if (!U || !U.cur || !U.prev || U.curAbsurd || U.prevAbsurd) return null;
      const tot = focusSeries(d, U.totalSeries).reduce((a, x) => a + (x.value || 0), 0), g = U.catSeries.find(c => c.key === 'gulma');
      const gs = g ? focusSeries(d, g.series).reduce((a, x) => a + (x.value || 0), 0) : 0;
      return tot && gs / tot < 0.05 ? { evidence: `pengendalian gulma hanya ${fmt(gs / tot * 100, 0)}% biaya perawatan ${monthShort(U.prev.p)}–${monthShort(U.cur.p)} (${fmtRp(gs)})`, priority: 'sedang' } : null; } },

  { code: 'R06', title: 'Perkuat pengendalian hama dan penyakit',
    action: 'Lakukan sensus hama (ulat api, tikus) dan deteksi dini Ganoderma; tindak sesuai ambang ekonomi.',
    signals: 'Biaya pestisida menjadi porsi terbesar atau meningkat; yield turun di blok tertentu.',
    topics: ['upkeep'],
    when: d => { const top = upkeepItems(d)[0]; return top && /pest|hama|insek|fungi|tikus|rodent|ulat|ganoderma/i.test(top.name)
      ? { evidence: `${top.name} porsi upkeep terbesar (${fmtPct(top.pct, 0)})`, priority: 'sedang' } : null; } },

  { code: 'R07', title: 'Rencanakan peremajaan (replanting) bertahap',
    action: 'Susun jadwal replanting blok lewat umur ekonomis secara bertahap agar produksi kebun tidak turun drastis.',
    signals: 'Ada blok berumur > ambang REPLANT_AGE; porsi luas blok tua besar.',
    topics: ['umur', 'replanting', 'umuryield'],
    when: d => { const B = d.blocks; return B && B.replant.length
      ? { evidence: `${B.replant.length} blok (${fmt(B.replant.reduce((s, b) => s + b.ha, 0), 1)} ha) berumur > ${DECK_CONFIG.THRESHOLDS.REPLANT_AGE} th`, priority: 'tinggi' } : null; } },

  { code: 'R08', title: 'Sisip pokok mati dan kosong',
    action: 'Sensus pokok per blok dan lakukan penyisipan pada titik kosong untuk menjaga kerapatan tanam.',
    signals: 'JJG/ha rendah di blok yang belum tua; data jumlah pokok tersedia.',
    topics: ['jjg'],
    when: () => null },

  { code: 'R09', title: 'Seimbangkan kapasitas muat dengan panen',
    action: 'Pastikan armada dan tenaga muat cukup agar TBS terangkut di hari yang sama dan tidak restan.',
    signals: 'JJG dimuat jauh lebih kecil dari JJG dipanen; hari kerja muat sedikit.',
    topics: ['mandormuat', 'mandorpanen'],
    when: (d, ctx) => {
      // hanya bila ada janjang yang tertahan > 1 bulan (selisih satu bulan saja bisa karena waktu muat/jual)
      const F = d.flow, c = F && F.cur, held = c && c.gapPct > DECK_CONFIG.THRESHOLDS.FLOW_LOSS_PCT;
      const st = held && c.steps.find(x => x.from === 'Dipanen' && x.loss);
      if (st) return { evidence: `${monthShort(c.p)}: ${fmt(st.gap, 0)} jjg (${fmt(st.pct, 0)}%) dipanen belum tercatat dimuat${st.rp ? ` ≈ ${fmtRp(st.rp)}` : ''}; bila data muat sudah lengkap, berarti kapasitas muat kurang`, priority: 'sedang' };
      // hanya temuan restan bertanda tertahan (muat < panen), bukan "dimuat melebihi dipanen"
      const a = (ctx.detected || []).find(x => /restan/.test(x.text) && !/melebihi|penjualannya belum tercatat/.test(x.text)); return a ? { evidence: a.text.replace(/^PERLU DICEK:\s*/, ''), priority: 'sedang' } : null; } },

  { code: 'R10', title: 'Samakan produktivitas antar-pemanen',
    action: 'Tetapkan target JJG/hari berbasis capaian terbaik, tinjau pembagian ancak, dan beri insentif premi.',
    signals: 'Selisih JJG/hari antar-mandor panen besar; produktivitas mandor turun.',
    topics: ['mandorpanen'],
    when: d => { const m = d.mandorPanen; if (!m || m.rows.length < 2) return null;
      const li = m.periods.map((p, i) => (p.partial ? null : i)).filter(i => i !== null).pop() || 0;
      const r = m.rows.map(x => x.vals[li] && x.vals[li].rate).filter(Boolean);
      return r.length > 1 && Math.max(...r) > Math.min(...r) * 1.3
        ? { evidence: `selisih JJG/hari ${m.periods[li].label}: ${fmt(Math.max(...r), 0)} vs ${fmt(Math.min(...r), 0)} (${fmt(Math.max(...r) / Math.min(...r), 1)}×)`, priority: 'sedang' } : null; } },

  { code: 'R11', title: 'Kendalikan dan jadwalkan pengeluaran',
    action: 'Setujui pengeluaran besar lebih dulu dan tempatkan di bulan dengan pendapatan tinggi.',
    signals: 'Margin per ha bulan laporan/bulan lalu negatif atau turun dibanding bulan lalu.',
    topics: ['margin', 'biayaha'],
    when: d => { const m = seriesStats(d.margin), g = momSignal(d, d.margin);
      if (!m) return null;
      // Hanya bulan laporan & bulan lalu. Rugi yang hilang bila lonjakan biaya (kemungkinan salah input) disisihkan -> bukan rugi nyata (R25)
      const neg = m.negatives.filter(x => inFocus(d, x.p) && !lossFromUpkeepSpike(d, x.p));
      return neg.length || g.trend === 'turun'
        ? { evidence: neg.length ? `margin negatif pada ${neg.map(x => monthLong(x.p)).join(', ')}` : `margin per ha ${g.text}`, priority: neg.length ? 'tinggi' : 'sedang' } : null; } },

  { code: 'R12', title: 'Optimalkan harga jual TBS',
    action: 'Bandingkan harga dengan penetapan dinas/PKS lain, jaga mutu TBS agar potongan grading kecil, pertimbangkan kontrak.',
    signals: 'Harga jual bulan laporan turun dibanding bulan lalu.',
    topics: ['biayakg'],
    when: d => { const g = momSignal(d, d.hargaJual.length ? d.hargaJual : d.revKg); return g.trend === 'turun'
      ? { evidence: `harga jual ${g.text} (Rp${fmt(g.cur, 0)} vs Rp${fmt(g.prev, 0)}/kg)`, priority: 'sedang' } : null; } },

  { code: 'R13', title: 'Kendalikan biaya pekerja per kg',
    action: 'Tinjau tarif, output per hari kerja, dan komposisi biaya panen/muat/perawatan agar biaya pekerja tetap sebanding dengan harga jual.',
    signals: 'Porsi biaya pekerja terhadap harga jual bulan laporan naik dibanding bulan lalu.',
    topics: ['efisiensi', 'biayakg'],
    // hanya bila bulan laporan memang di atas bulan lalu / biasanya (tren naik tetapi bulan laporan turun = kontradiktif)
    when: d => { const g = momSignal(d, d.upahRatio);
      if (g.trend !== 'naik') return null;
      return { evidence: `porsi upah terhadap harga jual ${monthShort(g.p)} ${fmt(g.cur, 0)}% (${monthShort(g.q)} ${fmt(g.prev, 0)}%)`, priority: 'sedang' }; } },

  { code: 'R14', title: 'Lengkapi dan rapikan pencatatan data',
    action: 'Lengkapi data yang kosong dan samakan sumber angka antar-tabel; tetapkan admin yang menginput data setiap hari, bukan menumpuk di akhir bulan.',
    signals: 'Tabel tidak konsisten atau anomali yang belum terjelaskan (data yang memang tidak dipakai kebun tidak dihitung).',
    topics: ['anomali'],
    when: d => { const inc = describeRelations(d).split('\n').filter(l => /ANOMALI DATA|TIDAK KONSISTEN/.test(l)).length;
      return inc ? { evidence: `${inc} ketidaksesuaian antar-tabel`, priority: 'sedang' } : null; } },

  { code: 'R15', title: 'Perbaiki jalan dan jembatan panen',
    action: 'Prioritaskan perbaikan akses di blok dengan angkutan terhambat untuk mencegah restan.',
    signals: 'Restan/muat tertinggal; produktivitas muat turun.',
    topics: ['mandormuat'],
    when: () => null },

  { code: 'R16', title: 'Lakukan penunasan sesuai standar',
    action: 'Tunas pelepah sesuai umur tanaman agar janjang mudah dipanen dan brondolan tidak tersangkut.',
    signals: 'BJR/yield fluktuatif; banyak blok tua dengan pokok tinggi.',
    topics: ['bjr', 'umur'],
    when: () => null },

  { code: 'R18', title: 'Input panen, muat, dan jual setiap hari',
    action: 'Input janjang panen, muat, dan penjualan di KebunPRO setiap hari (paling lambat H+1) oleh mandor dan admin; cocokkan jumlahnya tiap akhir minggu. Bila setelah input lengkap masih ada selisih, baru telusuri janjang yang tertinggal di TPH.',
    signals: 'Janjang dipanen belum tercatat dimuat/terjual di atas ambang; selisih menumpuk tiap bulan (umumnya karena data belum diinput).',
    topics: ['alurjjg', 'restan', 'mandormuat'],
    when: d => { const F = d.flow; if (!F) return null;
      // hanya bulan laporan (panen − terjual bulan itu) dibanding bulan sebelumnya; tidak ada angka kumulatif
      const c = F.cur, p = F.prev;
      if (c && c.gapJjg > 0 && c.gapPct > DECK_CONFIG.THRESHOLDS.FLOW_LOSS_PCT) return { evidence: `${monthShort(c.p)}: ${fmt(c.gapJjg, 0)} jjg (${fmt(c.gapPct, 0)}%) panen bulan itu belum tercatat terjual${c.gapRp ? ` ≈ ${fmtRp(c.gapRp)}` : ''}` +
        (p ? ` vs ${monthShort(p.p)} ${fmt(Math.max(0, p.gapPct || 0), 0)}%` : '') + (c.worst ? `; selisih terbesar di ${c.worst.from} → ${c.worst.to}` : ''), priority: 'tinggi' };
      return null; } },

  { code: 'R19', title: 'Samakan pencatatan panen dan muat',
    action: 'Pastikan setiap janjang dicatat saat panen di TPH; janjang dimuat yang melebihi panen menandakan pencatatan panen kurang atau restan yang tidak tercatat.',
    signals: 'Janjang dimuat/terjual lebih besar dari janjang dipanen; jjg dipanen berbeda dengan total janjang di tabel produksi.',
    topics: ['alurjjg', 'anomali'],
    when: d => { const F = d.flow; if (!F) return null;
      // bulan laporan saja (terjual > dipanen di satu bulan umumnya restan bulan lalu, wajar)
      const ex = F.cur && F.cur.steps.find(x => x.excess);
      if (ex) return { evidence: `janjang ${ex.to.toLowerCase()} melebihi ${ex.from.toLowerCase()} ${fmt(-ex.gap, 0)} jjg (${fmt(-ex.pct, 1)}%)`, priority: 'sedang' };
      return F.panenVsTotal > 2 ? { evidence: `jjg dipanen berbeda ${fmt(F.panenVsTotal, 0)}% dari total janjang tabel produksi`, priority: 'sedang' } : null; } },

  { code: 'R20', title: 'Input data penjualan setiap trip',
    action: 'Input berat dari tiket timbang PKS/agen untuk setiap trip di hari yang sama; admin mengecek tiap minggu trip yang belum ada data penjualannya.',
    signals: 'Ada janjang yang sudah keluar kebun tetapi data penjualannya (berat) belum diinput dalam porsi berarti.',
    topics: ['tanpaberat', 'bjr'],
    // bulan laporan saja, dibanding bulan lalu
    when: d => { const N = d.noWeight; if (!N || !d.reportP) return null;
      const c = N.monthly.find(x => mkey(x.p) === mkey(d.reportP)), v = N.monthly.find(x => mkey(x.p) === mkey(prevMonthOf(d.reportP)));
      return c && c.share !== null && c.share > DECK_CONFIG.THRESHOLDS.NOWEIGHT_PCT
      ? { evidence: `${monthShort(c.p)}: data penjualan ${fmt(c.share, 0)}% janjang belum diinput (${fmt(c.nw, 0)} jjg${c.rp ? ` ≈ ${fmtRp(c.rp)}` : ''})${v && v.share !== null ? `; ${monthShort(v.p)} ${fmt(v.share, 0)}%` : ''}`, priority: c.share > 20 ? 'tinggi' : 'sedang' } : null; } },

  { code: 'R21', title: 'Input penjualan per blok di aplikasi',
    action: 'Catat blok asal pada setiap trip penjualan di aplikasi, sehingga hasil dan pendapatan setiap blok terbaca; admin mengecek tiap minggu blok yang dipanen tetapi penjualannya belum tercatat.',
    signals: 'Blok yang sama berulang kali dipanen tetapi penjualannya belum diinput ke aplikasi.',
    topics: ['blokunsale', 'alurjjg'],
    when: d => { const U = d.unsale; return U && U.chronic.length
      ? { evidence: `${U.chronic.length} blok${U.chronic.some(b => b.ha) ? ` (${fmt(U.chronic.reduce((a, b) => a + b.ha, 0), 1)} ha)` : ''} penjualannya belum tercatat ≥ ${DECK_CONFIG.THRESHOLDS.UNSALE_MONTHS} bulan, mis. ${U.chronic.slice(0, 3).map(b => b.name).join(', ')}`, priority: 'tinggi' } : null; } },

  { code: 'R22', title: 'Lakukan uji tanah per jenis tanah',
    action: 'Ambil contoh tanah per blok atau kelompok blok sejenis, analisis pH, C-organik, N, P, K, Mg, dan KTK, lalu catat jenis tanah di data blok KebunPRO.',
    signals: 'Jenis tanah blok belum tercatat; dosis pupuk belum disesuaikan dengan tanah; produktivitas di bawah standar Marihat.',
    topics: ['tanah', 'pupuk', 'marihat'],
    when: d => { const S = d.soil; if (!S || !S.unknownHa) return null;
      return { evidence: `jenis tanah belum tercatat untuk ${S.unknownCount} blok (${fmt(S.unknownHa, 1)} ha, ${fmt(S.unknownPct, 0)}% luas)`,
               priority: S.unknownPct >= 50 || (d.marihat && d.marihat.reliable && d.marihat.achTon < 0.7) ? 'tinggi' : 'sedang' }; } },

  { code: 'R23', title: 'Pastikan status pupuk lewat uji daun dan tanah',
    action: 'Pohon terindikasi kurang atau kelebihan pupuk; ambil contoh daun (pelepah ke-17) dan tanah per kelompok blok sejenis untuk memastikan hara yang kurang atau berlebih sebelum mengubah dosis pupuk.',
    signals: 'STATUS PEMUPUKAN di paket = indikasi kurang pupuk atau indikasi kelebihan pupuk (hasil jauh di bawah standar Marihat, BJR rendah, dosis aktual menyimpang, atau pemupukan tidak tercatat).',
    topics: ['pupuk', 'marihat', 'bjr'],
    when: d => { const F = d.fertStatus; if (!F) return null;
      const blk = F.priorityBlocks && F.priorityBlocks.length ? `; mulai dari blok ${F.priorityBlocks.slice(0, 3).join(', ')}` : '';
      if (F.verdict === 'kurang' || F.verdict === 'berlebih') return { evidence: `${F.label.toLowerCase()}: ${F.reason}${blk}`, priority: 'tinggi' };
      if (F.verdict === 'belum') return { evidence: 'status pupuk belum dapat dinilai dari data kebun', priority: 'sedang' };
      return null; } },

  { code: 'R24', title: 'Sesuaikan pupuk dengan tanah dan umur',
    action: 'Terapkan dosis NPK per kelompok blok sesuai umur tanaman dan jenis tanah (rekomendasi umum di lampiran), konfirmasi dengan uji tanah/daun, lalu siapkan pengadaan pupuk sesuai kebutuhan setahun.',
    signals: 'Dosis NPK aktual di bawah atau di atas acuan; atau jenis tanah sudah tercatat dan rekomendasi NPK per kelompok blok sudah dihitung script.',
    topics: ['pupuk', 'tanah'],
    when: d => { const S = d.soil, N = d.npk; if (!N) return null;
      if (N.kurangHa) return { evidence: `dosis NPK ${fmt(N.actual, 1)} kg/pohon/tahun di bawah acuan untuk ${fmt(N.kurangHa, 1)} ha; risiko produksi turun`, priority: 'tinggi' };
      if (N.lebihHa) return { evidence: `dosis NPK ${fmt(N.actual, 1)} kg/pohon/tahun di atas acuan untuk ${fmt(N.lebihHa, 1)} ha${N.lebihRp ? ` (≈ ${fmtRp(N.lebihRp)}/tahun terbuang)` : ''}`, priority: 'tinggi' };
      return null; } },   // tanpa dosis aktual yang menyimpang, cukup R23 (uji daun & tanah) agar pesan tidak bertumpuk

  { code: 'R25', title: 'Cocokkan biaya perawatan yang melonjak',
    action: 'Cocokkan pekerjaan perawatan yang biayanya melonjak dengan bukti kerja (hari kerja, luas, bahan) dan perbaiki bila salah input sebelum dibayar atau dilaporkan.',
    signals: 'Biaya satu pekerjaan atau total upkeep satu bulan berlipat dari biasanya; total upkeep berbeda antar-tabel.',
    topics: ['upkeepakt', 'upkeep'],
    when: d => { const U = d.upkeepAnalysis; if (!U) return null;
      // hanya bulan laporan & bulan lalu (lonjakan bulan lama tidak dijadikan rekomendasi)
      const foc = v => inFocus(d, v.p), s = U.spikes.filter(foc)[0], ms = U.monthSpikes.filter(foc)[0], x = U.crossMismatch.filter(foc)[0];
      const inRep = s && U.cur && mkey(s.p) === mkey(U.cur.p);
      if (s) return { evidence: `${s.name} ${monthLong(s.p)} ${fmtRp(s.cost)}, ${s.ratio > 100 ? 'lebih dari 100×' : `${fmt(s.ratio, 0)}×`} median bulan lain (${fmtRp(s.median)})${U.spikes.filter(foc).length > 1 ? `; ${U.spikes.filter(foc).length - 1} lonjakan lain` : ''}`, priority: inRep || s.cost > 1e8 ? 'tinggi' : 'sedang' };
      if (ms) return { evidence: `total upkeep ${monthLong(ms.p)} ${fmtRp(ms.total)}${ms.perHa ? ` (${fmtRp(ms.perHa)}/ha)` : ''}`, priority: 'tinggi' };
      if (x) return { evidence: `total upkeep ${monthShort(x.p)} ${fmtRp(x.upkeep)} vs biaya perawatan di tabel biaya ${fmtRp(x.biaya)}`, priority: 'sedang' };
      return null; } },

  { code: 'R26', title: 'Tuntaskan RKH untuk menjaga rotasi panen',
    action: 'Tuntaskan RKH yang dibuat (tandai selesai di aplikasi) dan bandingkan dengan panen aktual, agar rotasi 7–10 hari per ancak terpantau dan ancak yang terlewat langsung terlihat.',
    signals: 'RKH dipakai di aplikasi tetapi banyak yang belum selesai, sehingga sebagian ancak kemungkinan terlewat dan rotasi panen memanjang.',
    topics: ['blokprod', 'jjg', 'produksi'],
    // Hanya bila RKH dipakai di aplikasi (rencana manual di luar aplikasi tidak dinilai) dan bulan laporan banyak yang belum selesai
    when: d => { const R = d.rkh, c = R && R.cur;
      if (!c || c.done === null || c.done >= DECK_CONFIG.THRESHOLDS.RKH_MIN_DONE) return null;
      return { evidence: `RKH ${monthShort(c.p)} selesai ${fmt(c.completed, 0)} dari ${fmt(c.created, 0)} (${fmt(c.done * 100, 0)}%)`, priority: c.done < 0.5 ? 'tinggi' : 'sedang' }; } },

  { code: 'R27', title: 'Kurangi janjang pulangan lewat sortasi TPH',
    action: 'Sortasi buah di TPH sebelum dimuat sesuai kriteria pembeli (matang, tidak busuk, tandan normal), dan bahas alasan pulangan terbanyak bersama mandor panen setiap minggu.',
    signals: 'Janjang yang dikembalikan pembeli di atas batas perhatian dari janjang yang dimuat.',
    topics: ['pulangan', 'pulanganalasan'],
    // Hanya bila kolom pulangan diisi di aplikasi; alasan "tanpa alasan" saja ditangani R28
    when: d => { const R = d.returns, c = R && R.cur, lim = DECK_CONFIG.THRESHOLDS.RETURN_PCT;
      if (!c || c.rate === null || c.rate <= lim || !R.topCause) return null;
      return { evidence: `pulangan ${monthShort(c.p)} ${fmt(c.rate, 1)}% dari dimuat (${fmt(c.jjg, 0)} jjg${c.rp ? ` ≈ ${fmtRp(c.rp)}` : ''}); terbanyak ${R.topCause.name.toLowerCase()} ${fmt(R.topCause.pct, 0)}%`,
        priority: c.rate > 2 * lim ? 'tinggi' : 'sedang' }; } },

  { code: 'R28', title: 'Isi alasan janjang pulangan di aplikasi',
    action: 'Catat setiap janjang pulangan beserta alasannya (mentah, busuk, kecil, jangkos) di hari yang sama, agar penyebab pulangan dan tindak lanjutnya bisa ditentukan.',
    signals: 'Sebagian besar janjang pulangan belum diisi alasannya di aplikasi.',
    topics: ['pulanganalasan', 'pulangan'],
    when: d => { const R = d.returns, c = R && R.cur;
      if (!c || c.jjg < 20 || R.noReasonPct < DECK_CONFIG.THRESHOLDS.RETURN_NOREASON_PCT) return null;
      return { evidence: `${fmt(R.noReasonPct, 0)}% dari ${fmt(c.jjg, 0)} janjang pulangan ${monthShort(c.p)} belum diisi alasannya`, priority: 'sedang' }; } },

  { code: 'R17', title: 'Pertahankan praktik yang sudah baik',
    action: 'Dokumentasikan praktik panen dan perawatan yang membuat kinerja naik agar tetap dijalankan.',
    signals: 'Yield bulan laporan naik dibanding bulan lalu; margin positif.',
    topics: ['yield', 'produksi', 'margin'],
    // tidak dipakai bila hasil masih jauh di bawah standar (kontradiktif dengan temuan lain)
    when: d => { const g = momSignal(d, d.yield); if (d.marihat && d.marihat.achTon < 0.7) return null; return g.trend === 'naik' ? { evidence: `yield ${g.text}`, priority: 'sedang' } : null; } }
];

const RECO_CODES = RECO_CATALOG.map(r => r.code).concat(['LAINNYA']);

function recoByCode(code) { return RECO_CATALOG.find(r => r.code === code) || null; }

/** Kode yang terindikasi oleh data kebun ini: [{code, title, evidence, priority, pages}] */
function detectRecommendations(d, topics, detected) {
  const pageOf = id => { const t = topics.find(x => x.id === id); return t ? t.page : null; };
  const out = [];
  RECO_CATALOG.forEach(r => {
    let hit = null;
    try { hit = r.when(d, { detected }); } catch (e) { Logger.log(`Trigger ${r.code} gagal: ${e.message}`); }
    // bukti yang menyebut bulan tetapi TIDAK menyebut bulan laporan = temuan bulan lalu/lama (hanya pembanding) -> dilewati
    if (hit && d.reportP && typeof monthsInText === 'function') {
      const ms = monthsInText(hit.evidence);
      if (ms.length && !ms.some(p => mkey(p) === mkey(d.reportP))) hit = null;
    }
    if (hit) out.push({ code: r.code, title: r.title, evidence: hit.evidence, priority: hit.priority, pages: r.topics.map(pageOf).filter(Boolean) });
  });
  const rank = p => (p === 'tinggi' ? 0 : 1);
  return out.sort((a, b) => rank(a.priority) - rank(b.priority));
}

/** Katalog sebagai teks untuk prompt. */
function catalogForPrompt() {
  return RECO_CATALOG.map(r => `${r.code} | ${r.title} | tujuan: ${RECO_GOALS[RECO_GOAL_OF[r.code]] || '-'} | tindakan standar: ${r.action} | relevan bila: ${r.signals}`).join('\n') +
    '\nLAINNYA | (judul sendiri) | hanya bila tidak ada kode yang cocok dan didukung kuat oleh data';
}

/** Rekomendasi cadangan (tanpa Gemini) dari kode yang terindikasi. */
/** Potong bukti per klausa ("; ") agar tidak tersisa potongan seperti "; biaya." atau "mulai dari blok.". */
function trimEvidenceClauses(text, maxChars) {
  const parts = String(text || '').replace(/\s+/g, ' ').trim().split(/;\s*/);
  let out = parts[0];
  for (let i = 1; i < parts.length; i++) { const next = out + '; ' + parts[i]; if (next.length > maxChars) break; out = next; }
  return out.length <= maxChars ? out : trimToSentence(out, maxChars);
}

function fallbackActionsFromCatalog(candidates) {
  // semua kandidat (urut prioritas); pemilihan 4 baris + penggabungan data dilakukan buildFindingActionRows (file 5)
  return candidates.slice(0, 10).map(c => {
    const r = recoByCode(c.code);
    return { code: c.code, title: r.title, evidence: trimEvidenceClauses(c.evidence, 100), detail: trimToSentence(r.action, AI_LIMITS.ACTION_DETAIL),
             priority: c.priority, timeline: c.priority === 'tinggi' ? '1–3 bulan' : '3–12 bulan', impact: '', basis_pages: c.pages };
  });
}
