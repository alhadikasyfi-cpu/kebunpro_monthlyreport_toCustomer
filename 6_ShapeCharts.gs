/**
 * File 6: ShapeCharts.gs
 * Grafik, tabel dan kartu rekomendasi digambar dengan shape Google Slides lewat
 * layanan lanjutan "Google Slides API" (1 batchUpdate per slide, jauh lebih cepat dari SlidesApp).
 *
 * WAJIB: Editor Apps Script > Services (+) > Google Slides API > Add (identifier: Slides).
 *
 * Gaya mengikuti design system SawitPRO CBR: Plus Jakarta Sans, seri aktual hijau (#007200),
 * acuan/standar hijau muda, puncak/outlier oranye (warning), nilai negatif merah (danger),
 * kisi abu (divider), kartu tint bersudut membulat dengan garis border 1px, tabel header hijau.
 */

const CH = { PAD_LEFT: 38, PAD_TOP: 26, PAD_RIGHT: 6, PAD_BOTTOM: 42, FONT_SIZE: 8.4, BAR_RATIO: 0.62 };   // label grafik min. 15px

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return { red: parseInt(h.substr(0, 2), 16) / 255, green: parseInt(h.substr(2, 2), 16) / 255, blue: parseInt(h.substr(4, 2), 16) / 255 };
}
function PT(v) { return { magnitude: v, unit: 'PT' }; }
function solid(hex) { return { solidFill: { color: { rgbColor: hexToRgb(hex) } } }; }

/* ------------------------------------------------------------------------- */
/* Pembangun request batch                                                   */
/* ------------------------------------------------------------------------- */

function SlideBatch(pageId, prefix) {
  this.page = pageId;
  this.prefix = String(prefix).replace(/[^A-Za-z0-9_]/g, '_');
  this.n = 0;
  this.req = [];
  this.groupIds = [];
}

SlideBatch.prototype.id = function () { return `${this.prefix}_${Utilities.getUuid().slice(0, 6)}_${this.n++}`; };

SlideBatch.prototype.props = function (l, t, w, h, sy) {
  return {
    pageObjectId: this.page,
    size: { width: PT(Math.max(w, 0.01)), height: PT(Math.max(h, 0.01)) },
    transform: { scaleX: 1, scaleY: sy || 1, translateX: l, translateY: t, shearX: 0, shearY: 0, unit: 'PT' }
  };
};

SlideBatch.prototype.rect = function (l, t, w, h, color, kind, noGroup) {
  if (!(w > 0) || !(h > 0)) return null;
  const id = this.id();
  this.req.push({ createShape: { objectId: id, shapeType: kind || 'RECTANGLE', elementProperties: this.props(l, t, w, h) } });
  this.req.push({ updateShapeProperties: { objectId: id,
    shapeProperties: { shapeBackgroundFill: solid(color), outline: { propertyState: 'NOT_RENDERED' } },
    fields: 'shapeBackgroundFill.solidFill.color,outline.propertyState' } });
  if (!noGroup) this.groupIds.push(id);
  return id;
};

/** Kartu CBR: sudut membulat, isi tint, garis border 1px (opts.fill / opts.border bisa diganti). */
SlideBatch.prototype.card = function (l, t, w, h, opts) {
  const o = opts || {}, C = DECK_CONFIG.COLOR;
  if (!(w > 0) || !(h > 0)) return null;
  const id = this.id();
  this.req.push({ createShape: { objectId: id, shapeType: o.shape || 'ROUND_RECTANGLE', elementProperties: this.props(l, t, w, h) } });
  const outline = o.border === null ? { propertyState: 'NOT_RENDERED' }
    : { outlineFill: solid(o.border || C.BORDER), weight: PT(0.75), propertyState: 'RENDERED' };
  this.req.push({ updateShapeProperties: { objectId: id,
    shapeProperties: { shapeBackgroundFill: solid(o.fill || C.TINT), outline },
    fields: 'shapeBackgroundFill.solidFill.color,outline' } });
  if (o.group) this.groupIds.push(id);
  return id;
};

SlideBatch.prototype.dot = function (cx, cy, d, color) { return this.rect(cx - d / 2, cy - d / 2, d, d, color, 'ELLIPSE'); };

/** Kotak teks. o: {size, color, bold, font, weight, align START|CENTER|END, valign TOP|MIDDLE|BOTTOM, lineSpacing} */
SlideBatch.prototype.text = function (str, l, t, w, h, o) {
  o = o || {};
  const id = this.id();
  const txt = String(str === null || str === undefined || str === '' ? ' ' : str);
  // Kompensasi jarak dalam kotak teks Google Slides (7,2pt kiri-kanan, 3,6pt atas-bawah)
  // Kotak diperbesar ke semua sisi sebesar jarak dalamnya, sehingga AREA TEKS = (l, t, w, h) rancangan.
  const I = DECK_CONFIG.TEXT_INSET;
  this.req.push({ createShape: { objectId: id, shapeType: 'TEXT_BOX', elementProperties: this.props(l - I.X, t - I.Y, w + 2 * I.X, h + 2 * I.Y) } });
  this.texts = this.texts || [];
  this.texts.push({ id, txt, x: l, y: t, w, h, size: o.size || CH.FONT_SIZE, heavy: (o.weight || 0) >= 700 || !!o.bold, ls: (o.lineSpacing || 100) / 100, nowrap: !!o.nowrap });
  this.req.push({ insertText: { objectId: id, text: txt } });
  const W = DECK_CONFIG.WEIGHT;
  const style = { fontSize: PT(o.size || CH.FONT_SIZE), foregroundColor: { opaqueColor: { rgbColor: hexToRgb(o.color || DECK_CONFIG.COLOR.INK) } },
    weightedFontFamily: { fontFamily: o.font || DECK_CONFIG.FONT.BODY, weight: o.weight || (o.bold ? W.TITLE : W.BODY) } };
  const fields = 'fontSize,foregroundColor,weightedFontFamily';
  this.req.push({ updateTextStyle: { objectId: id, textRange: { type: 'ALL' }, style, fields } });
  this.req.push({ updateParagraphStyle: { objectId: id, textRange: { type: 'ALL' },
    style: { alignment: o.align || 'CENTER', lineSpacing: o.lineSpacing || 100, spaceAbove: PT(0), spaceBelow: PT(0) },
    fields: 'alignment,lineSpacing,spaceAbove,spaceBelow' } });
  this.req.push({ updateShapeProperties: { objectId: id, shapeProperties: { contentAlignment: o.valign || 'MIDDLE' }, fields: 'contentAlignment' } });
  if (!o.noGroup) this.groupIds.push(id);
  return id;
};

/**
 * Satu kotak teks dengan beberapa gaya (mis. angka KPI besar + satuan kecil di garis dasar yang sama).
 * segs: [{text, size, weight, color}]; o: {align, valign, noGroup}
 */
SlideBatch.prototype.richText = function (segs, l, t, w, h, o) {
  o = o || {};
  const first = segs[0];
  const id = this.text(segs.map(x => x.text).join(''), l, t, w, h,
    Object.assign({}, o, { size: first.size, weight: first.weight, color: first.color }));
  // catat lebar gabungan untuk pemeriksaan "Text fit"
  const rec = this.texts[this.texts.length - 1];
  rec.mixedW = segs.reduce((a, sg) => a + estWidth(sg.text, sg.size, sg.weight >= 700), 0);
  rec.size = Math.max.apply(null, segs.map(sg => sg.size));
  let pos = 0;
  segs.forEach(sg => {
    const len = sg.text.length;
    if (len && pos > 0) this.req.push({ updateTextStyle: { objectId: id, textRange: { type: 'FIXED_RANGE', startIndex: pos, endIndex: pos + len },
      style: { fontSize: PT(sg.size), foregroundColor: { opaqueColor: { rgbColor: hexToRgb(sg.color) } },
        weightedFontFamily: { fontFamily: DECK_CONFIG.FONT.BODY, weight: sg.weight } },
      fields: 'fontSize,foregroundColor,weightedFontFamily' } });
    pos += len;
  });
  return id;
};

/** Label berpusat di cx (atau rata kanan/kiri terhadap cx). */
SlideBatch.prototype.label = function (str, cx, top, w, o) {
  o = o || {};
  const width = w || 50;
  const left = o.align === 'END' ? cx - width : (o.align === 'START' ? cx : cx - width / 2);
  return this.text(str, left, top, width, o.height || 14, o);
};

SlideBatch.prototype.line = function (x1, y1, x2, y2, color, weight, dashed) {
  const id = this.id();
  const l = Math.min(x1, x2), w = Math.abs(x2 - x1), h = Math.abs(y2 - y1);
  const rising = (x2 - x1) * (y2 - y1) < 0;   // naik ke kanan -> balik sumbu Y
  const top = rising ? Math.max(y1, y2) : Math.min(y1, y2);
  this.req.push({ createLine: { objectId: id, lineCategory: 'STRAIGHT', elementProperties: this.props(l, top, w, h, rising ? -1 : 1) } });
  const lp = { lineFill: solid(color), weight: PT(weight || 0.75) };
  let fields = 'lineFill.solidFill.color,weight';
  if (dashed) { lp.dashStyle = 'DASH'; fields += ',dashStyle'; }
  this.req.push({ updateLineProperties: { objectId: id, lineProperties: lp, fields } });
  this.groupIds.push(id);
  return id;
};

/**
 * Tabel bergaya DataTable SawitPRO. data[0] = header.
 * o: {colWidths: [rasio], fontSize, headerSize, rowHeight}
 */
SlideBatch.prototype.table = function (l, t, w, data, o) {
  o = o || {};
  const C = DECK_CONFIG.COLOR, T = DECK_CONFIG.TYPE;
  const rows = data.length, cols = data[0].length;
  const rowH = o.rowHeight || 25;   // 18px × 1,35 + padding 12px atas-bawah
  const id = this.id();
  this.req.push({ createTable: { objectId: id, rows, columns: cols, elementProperties: {
    pageObjectId: this.page, size: { width: PT(w), height: PT(rowH * rows) },
    transform: { scaleX: 1, scaleY: 1, translateX: l, translateY: t, unit: 'PT' } } } });
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const loc = { rowIndex: r, columnIndex: c };
      const txt = String(data[r][c] === '' || data[r][c] === null || data[r][c] === undefined ? '-' : data[r][c]);
      this.req.push({ insertText: { objectId: id, cellLocation: loc, text: txt } });
      this.tableLinks = this.tableLinks || [];
      const lk = c === 0 && r > 0 && o.rowLinks && o.rowLinks[r - 1];
      if (lk && lk.pageId) this.tableLinks.push({ id, loc, txt, lk });
      // kolom angka rata kanan (sp-num), termasuk header-nya
      if ((o.numCols || []).indexOf(c) >= 0) this.req.push({ updateParagraphStyle: { objectId: id, cellLocation: loc, textRange: { type: 'ALL' },
        style: { alignment: 'END' }, fields: 'alignment' } });
      // DataTable CBR: header ExtraBold putih di hijau; kolom pertama SemiBold ink; kolom lain Medium muted
      const W = DECK_CONFIG.WEIGHT;
      const weight = r === 0 ? W.HEAVY : (c === 0 ? W.STRONG : W.BODY);
      // ▲ hijau / ▼ merah (sp-up / sp-down)
      const delta = r > 0 && /^[▲▼]/.test(txt) ? (txt[0] === '▲' ? C.GREEN : C.DANGER) : null;
      const color = r === 0 ? C.ON_GREEN : (c === 0 ? C.INK : delta || (o.cellColor && o.cellColor(r, c, txt)) || C.MUTED);
      this.req.push({ updateTextStyle: { objectId: id, cellLocation: loc, textRange: { type: 'ALL' },
        style: { weightedFontFamily: { fontFamily: DECK_CONFIG.FONT.BODY, weight },  // ukuran: table-head / body CBR
          fontSize: PT(r === 0 ? (o.headerSize || T.TABLE_HEADER) : (o.fontSize || T.TABLE_CELL)),
          foregroundColor: { opaqueColor: { rgbColor: hexToRgb(color) } } },
        fields: 'weightedFontFamily,fontSize,foregroundColor' } });
      // header dua baris: baris kedua = keterangan kecil 14px SemiBold ("Agu 26" / "pembanding")
      const nl = txt.indexOf('\n');
      if (r === 0 && nl > 0) this.req.push({ updateTextStyle: { objectId: id, cellLocation: loc, textRange: { type: 'FIXED_RANGE', startIndex: nl + 1, endIndex: txt.length },
        style: { fontSize: PT(T.TABLE_SMALL), weightedFontFamily: { fontFamily: DECK_CONFIG.FONT.BODY, weight: W.STRONG } }, fields: 'fontSize,weightedFontFamily' } });
      if (delta) this.req.push({ updateTextStyle: { objectId: id, cellLocation: loc, textRange: { type: 'ALL' },
        style: { weightedFontFamily: { fontFamily: DECK_CONFIG.FONT.BODY, weight: W.TITLE } }, fields: 'weightedFontFamily' } });
    }
    this.req.push({ updateTableCellProperties: { objectId: id,
      tableRange: { location: { rowIndex: r, columnIndex: 0 }, rowSpan: 1, columnSpan: cols },
      tableCellProperties: { tableCellBackgroundFill: solid(r === 0 ? C.GREEN : (r % 2 === 1 ? C.TINT : C.SURFACE)), contentAlignment: 'MIDDLE' },
      fields: 'tableCellBackgroundFill.solidFill.color,contentAlignment' } });
  }
  this.req.push({ updateTableBorderProperties: { objectId: id,
    tableRange: { location: { rowIndex: 0, columnIndex: 0 }, rowSpan: rows, columnSpan: cols },
    borderPosition: 'ALL', tableBorderProperties: { tableBorderFill: solid(C.BORDER), weight: PT(0.75) },
    fields: 'tableBorderFill.solidFill.color,weight' } });
  if (o.colWidths) {
    const sum = o.colWidths.reduce((a, b) => a + b, 0);
    o.colWidths.forEach((cw, i) => this.req.push({ updateTableColumnProperties: { objectId: id, columnIndices: [i],
      tableColumnProperties: { columnWidth: PT(w * cw / sum) }, fields: 'columnWidth' } }));
  }
  this.req.push({ updateTableRowProperties: { objectId: id, rowIndices: [...Array(rows).keys()].slice(o.headerHeight ? 1 : 0),
    tableRowProperties: { minRowHeight: PT(rowH) }, fields: 'minRowHeight' } });
  if (o.headerHeight) this.req.push({ updateTableRowProperties: { objectId: id, rowIndices: [0],
    tableRowProperties: { minRowHeight: PT(o.headerHeight) }, fields: 'minRowHeight' } });
  // tautan internal di sel kolom pertama (mis. "→ hlm 14"): teks tautan hijau tebal
  (this.tableLinks || []).filter(x => x.id === id).forEach(x => {
    const from = Math.max(0, x.txt.indexOf(x.lk.label || ''));
    this.req.push({ updateTextStyle: { objectId: id, cellLocation: x.loc,
      textRange: x.lk.label ? { type: 'FIXED_RANGE', startIndex: from, endIndex: from + x.lk.label.length } : { type: 'ALL' },
      style: { link: { pageObjectId: x.lk.pageId }, foregroundColor: { opaqueColor: { rgbColor: hexToRgb(C.GREEN) } }, underline: false,
        weightedFontFamily: { fontFamily: DECK_CONFIG.FONT.BODY, weight: DECK_CONFIG.WEIGHT.HEAVY } },
      fields: 'link,foregroundColor,underline,weightedFontFamily' } });
  });
  return id;
};

SlideBatch.prototype.flush = function (presId) {
  if (this.groupIds.length > 1) {
    this.req.push({ groupObjects: { groupObjectId: this.id(), childrenObjectIds: this.groupIds } });
  }
  for (let i = 0; i < this.req.length; i += 400) {
    Slides.Presentations.batchUpdate({ requests: this.req.slice(i, i + 400) }, presId);
  }
};

/* ------------------------------------------------------------------------- */
/* Skala & kerangka                                                          */
/* ------------------------------------------------------------------------- */

/** Skala sumbu "bagus" (kelipatan 1/2/2.5/5 × 10^k) termasuk nilai negatif. */
function niceScale(minVal, maxVal) {
  const lo = Math.min(0, minVal), hi = Math.max(0, maxVal);
  const span = (hi - lo || 1) * 1.12;
  const raw = span / 5;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw);
  const min = lo < 0 ? Math.floor((lo * 1.12) / step) * step : 0;
  const max = Math.ceil((hi * 1.12 || step) / step) * step;
  const ticks = [];
  for (let v = min; v <= max + step / 2; v += step) ticks.push(Number(v.toFixed(6)));
  return { min, max, ticks };
}

function chFrame(b, series, scale, axisFmt) {
  const A = DECK_CONFIG.LAYOUT.CONTENT, C = DECK_CONFIG.COLOR;
  const x0 = A.left + CH.PAD_LEFT, y0 = A.top + CH.PAD_TOP;
  const pw = A.width - CH.PAD_LEFT - CH.PAD_RIGHT;
  const ph = A.height - CH.PAD_TOP - CH.PAD_BOTTOM;
  const yb = y0 + ph;
  const step = pw / series.length;
  const yOf = v => yb - ph * ((v - scale.min) / (scale.max - scale.min));

  scale.ticks.forEach(t => {
    const y = yOf(t);
    if (t !== 0) b.line(x0, y, x0 + pw, y, C.DIVIDER, 0.75);
    b.label(axisFmt(t), x0 - 2, y - 7, 46, { align: 'END' });
  });
  b.line(x0, yOf(0), x0 + pw, yOf(0), C.MUTED, 0.75);

  series.forEach((s, i) => b.label(BULAN_PENDEK[s.p.m], x0 + step * (i + 0.5), yb + 2, Math.max(step, 26)));
  let start = 0;
  for (let i = 1; i <= series.length; i++) {
    if (i === series.length || series[i].p.y !== series[start].p.y) {
      b.label(String(series[start].p.y), x0 + step * ((start + i) / 2), yb + 17, 60, { weight: DECK_CONFIG.WEIGHT.HEAVY, color: C.GREEN });
      if (i < series.length) b.line(x0 + step * i, yb + 4, x0 + step * i, yb + 34, C.BORDER, 0.75);
      start = i;
    }
  }
  return { x0, y0, pw, ph, yb, step, yOf };
}

function chLegend(b, items) {
  const A = DECK_CONFIG.LAYOUT.CONTENT;
  let x = A.left + CH.PAD_LEFT + 6;
  const y = A.top + 7;
  items.forEach(it => {
    if (it.type === 'bar') b.rect(x, y - 4, 10, 8, it.color);
    else b.line(x, y, x + 16, y, it.color, 2, it.dashed);
    const w = it.name.length * 4.8 + 18;
    b.label(it.name, x + 20, y - 7, w, { align: 'START', color: DECK_CONFIG.COLOR.MUTED });
    x += 20 + w + 8;
  });
}

function scaled(series, div) { return series.map(s => (s && s.value !== null && s.value !== undefined ? s.value / div : null)); }
function finite(arr) { return arr.filter(v => v !== null && isFinite(v)); }

/* ------------------------------------------------------------------------- */
/* Grafik                                                                    */
/* ------------------------------------------------------------------------- */

/**
 * Bar chart bulanan: tertinggi oranye, negatif merah.
 * o: {scale, labelFmt, axisFmt, extraLines:[{series, color, dashed}], legend}
 */
function drawBarChart(b, series, o) {
  o = o || {};
  const C = DECK_CONFIG.COLOR, div = o.scale || 1;
  const vals = scaled(series, div);
  const extra = (o.extraLines || []).map(l => scaled(l.series, div));
  const all = finite(vals.concat.apply(vals, extra));
  if (!all.length) return;
  const scale = niceScale(Math.min.apply(null, all), Math.max.apply(null, all));
  const f = chFrame(b, series, scale, o.axisFmt || (v => fmt(v, 0)));
  const maxV = Math.max.apply(null, finite(vals));
  const bw = f.step * CH.BAR_RATIO, y0 = f.yOf(0), lf = o.labelFmt || (x => fmt(x, 2));

  vals.forEach((v, i) => {
    const cx = f.x0 + f.step * (i + 0.5);
    if (v === null) { b.label('n/a', cx, y0 - 16, 40, { color: C.MUTED }); return; }
    const y = f.yOf(v);
    const color = v < 0 ? C.DANGER : (v === maxV ? C.WARNING : C.GREEN);   // negatif merah, puncak oranye
    b.rect(cx - bw / 2, Math.min(y, y0), bw, Math.abs(y0 - y), color);
    b.label(lf(v), cx, v < 0 ? y + 1 : y - 15, Math.max(f.step + 8, 36), { bold: true });
  });
  (o.extraLines || []).forEach((l, k) => drawPolyline(b, f, extra[k], l.color, l.dashed, l.labelFmt || null));
  if (o.legend) chLegend(b, o.legend);
}

/** Line chart bulanan. lines: [{series, color, dashed, labels}] */
function drawLineChart(b, lines, o) {
  o = o || {};
  const div = o.scale || 1;
  const data = lines.map(l => scaled(l.series, div));
  const all = finite([].concat.apply([], data));
  if (!all.length) return;
  const scale = niceScale(Math.min.apply(null, all), Math.max.apply(null, all));
  const f = chFrame(b, lines[0].series, scale, o.axisFmt || (v => fmt(v, 0)));
  lines.forEach((l, k) => drawPolyline(b, f, data[k], l.color, l.dashed, l.labels ? (o.labelFmt || (x => fmt(x, 1))) : null));
  if (o.legend) chLegend(b, o.legend);
}

function drawPolyline(b, f, vals, color, dashed, labelFmt) {
  const pts = vals.map((v, i) => (v === null ? null : { x: f.x0 + f.step * (i + 0.5), y: f.yOf(v), v }));
  for (let i = 1; i < pts.length; i++) {
    if (pts[i - 1] && pts[i]) b.line(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y, color, 2, dashed);
  }
  pts.forEach((p, i) => {
    if (!p) return;
    // titik tanpa tetangga (mis. data 1 bulan) tetap terlihat, termasuk seri acuan putus-putus
    const isolated = !pts[i - 1] && !pts[i + 1];
    if (labelFmt || isolated) b.dot(p.x, p.y, labelFmt ? 6 : 5, color);
    if (labelFmt) b.label(labelFmt(p.v), p.x, p.y - 19, Math.max(f.step + 8, 36), { bold: true });
  });
}

/** Bar horizontal (komposisi upkeep), terbesar oranye di atas. items: [{name, value, pct}] */
function drawHBarChart(b, items, o) {
  o = o || {};
  const A = DECK_CONFIG.LAYOUT.CONTENT, C = DECK_CONFIG.COLOR, div = o.scale || 1;
  const rows = items.slice(0, 10);
  if (!rows.length) return;
  const labelW = 120, x0 = A.left + labelW, pw = A.width - labelW - 95;
  const rowH = Math.min(40, (A.height - 20) / rows.length);
  const maxV = Math.max.apply(null, rows.map(r => r.value / div));
  rows.forEach((r, i) => {
    const v = r.value / div, y = A.top + 12 + i * rowH, w = maxV > 0 ? pw * v / maxV : 0;
    b.label(r.name, x0 - 6, y, labelW - 6, { align: 'END', height: rowH * 0.7, size: 8.4 });
    b.rect(x0, y + rowH * 0.1, w, rowH * 0.5, i === 0 ? C.WARNING : C.GREEN);
    b.label(`${(o.labelFmt || (x => fmt(x, 2)))(v)} (${fmt(r.pct, 0)}%)`, x0 + w + 4, y, 90, { align: 'START', bold: true, height: rowH * 0.7 });
  });
  b.line(x0, A.top + 8, x0, A.top + 12 + rows.length * rowH, C.MUTED, 0.75);
}

/* ------------------------------------------------------------------------- */
/* Tabel & kartu kesimpulan                                                  */
/* ------------------------------------------------------------------------- */

function drawTable(b, headers, rows, o) {
  if (!rows || !rows.length) return;
  const A = DECK_CONFIG.LAYOUT.CONTENT;
  const fit = fitTable(headers, rows.slice(0, DECK_CONFIG.MAX_TABLE_ROWS), o, A.width, A.height);   // baris & huruf dipaskan agar tidak melewati footer
  b.table(A.left, A.top, A.width, [headers].concat(fit.rows), fit.o);
}

/**
 * Tabel harus muat di atas footer: perkirakan tinggi tiap baris dari teks yang terlipat di kolomnya, perkecil huruf
 * sampai TABLE_CELL_MIN, lalu kurangi baris (o.keepLast = baris terakhir, mis. kesimpulan, tetap tampil).
 * -> {rows, o} (o dengan fontSize/rowHeight hasil penyesuaian)
 */
function fitTable(headers, rows, o, width, height) {
  o = Object.assign({}, o || {});
  const T = DECK_CONFIG.TYPE, PADX = 10, PADY = 8;
  const cw = o.colWidths || headers.map(() => 1), sum = cw.reduce((a, x) => a + x, 0);
  const colW = cw.map(x => Math.max(10, (width * x) / sum - PADX));
  const hs = o.headerSize || T.TABLE_HEADER, base = o.rowHeight || 25;
  const cellH = (txt, i, fs, heavy) => String(txt === null || txt === undefined ? '' : txt).split('\n')
    .reduce((a, part, k) => a + estLines(part, k && heavy ? T.TABLE_SMALL : fs, colW[i], heavy) * (k && heavy ? T.TABLE_SMALL : fs) * 1.25, 0) + PADY;
  const headH = Math.max(o.headerHeight || base, Math.max.apply(null, headers.map((h, i) => cellH(h, i, hs, true))));
  const rowH = (r, fs) => Math.max(base * fs / (o.fontSize || T.TABLE_CELL), Math.max.apply(null, r.map((c, i) => cellH(c, i, fs, false))));
  const total = (list, fs) => headH + list.reduce((a, r) => a + rowH(r, fs), 0);
  let fs = o.fontSize || T.TABLE_CELL, list = rows.slice();
  while (total(list, fs) > height && fs > T.TABLE_CELL_MIN) fs = Math.max(T.TABLE_CELL_MIN, fs - 0.5);
  const cut = list.length;
  while (total(list, fs) > height && list.length > 1) list.splice(o.keepLast && list.length > 1 ? list.length - 2 : list.length - 1, 1);
  if (list.length < cut) RUN_WARNINGS.push(`Tabel "${String(headers[0]).split('\n')[0]}" dipotong menjadi ${list.length} baris agar muat di slide.`);
  o.fontSize = fs;
  o.rowHeight = Math.min(base, Math.max(18, base * fs / T.TABLE_CELL));
  o.headerHeight = headH;
  return { rows: list, o };
}

/**
 * Slide gabungan TEMUAN DAN TINDAKAN (lebar penuh, maks. 4 baris). Setiap baris = satu kartu:
 *   nomor | TEMUAN (judul temuan tebal + data/bukti) | → | TINDAKAN (judul tebal + detail + solusi SawitPRO) | prioritas, waktu, tombol bukti.
 * Tinggi baris mengikuti isi; huruf diperkecil bertahap, lalu detail tindakan dipotong ke kalimat pertama bila tidak muat.
 * rows: [{finding, evidence, title, detail, priority, timeline, pages, product}]
 */
function drawFindingActions(b, rows, linkOf) {
  const C = DECK_CONFIG.COLOR, L = DECK_CONFIG.LAYOUT, T = DECK_CONFIG.TYPE, W = DECK_CONFIG.WEIGHT;
  const list = (rows || []).slice(0, 4);
  if (!list.length) return;
  const totalW = L.RIGHT - L.MARGIN, d = 22, headH = 14;
  let P = 9, gap = 6.75;
  const metaW = 104, arrowW = 18;
  const restW = totalW - 2 * P - d - 8 - arrowW - metaW - 8;
  const findW = restW * 0.44, actW = restW - findW;
  const xNum = L.MARGIN + P, xFind = xNum + d + 8, xArrow = xFind + findW, xAct = xArrow + arrowW, xMeta = xAct + actW + 8;
  const prodText = a => {
    const ps = (Array.isArray(a.product) ? a.product : (a.product ? [a.product] : [])).filter(p => p && p.name).slice(0, 2);
    return ps.length ? `Solusi SawitPRO: ${ps.map(p => p.name).join(', ')}` : '';
  };
  // label tujuan bagi owner di atas temuan (tambah pendapatan, tekan biaya, naikkan produktivitas, kelola risiko, kelengkapan data)
  const goalText = a => (a.goal && typeof RECO_GOALS !== 'undefined' && RECO_GOALS[a.goal] ? RECO_GOALS[a.goal].toUpperCase() : '');
  const firstSentence = t => { const m = String(t || '').match(/^.*?[.!?](\s|$)/); return m ? m[0].trim() : String(t || ''); };
  let fs = T.BODY, ts = T.CARD_TITLE - 1.5, detailMode = 0;   // 0 detail utuh, 1 kalimat pertama, 2 tanpa detail (detail tetap di catatan presenter)
  const parts = a => {
    const det = detailMode === 2 ? '' : detailMode === 1 ? firstSentence(a.detail) : a.detail;
    const gH = goalText(a) ? T.CAPTION * 1.3 + 2 : 0;
    const fH = a.finding ? estLines(a.finding, ts, findW, true) * ts * 1.25 : 0;
    const eH = a.evidence ? estLines(a.evidence, fs, findW) * fs * 1.3 : 0;
    const tH = estLines(a.title, ts, actW, true) * ts * 1.25;
    const dH = det ? estLines(det, fs, actW) * fs * 1.3 : 0;
    const pT = prodText(a), pH = pT ? estLines(pT, T.CAPTION, actW, true) * T.CAPTION * 1.3 : 0;
    const left = gH + fH + (fH && eH ? 3 : 0) + eH, right = tH + (dH ? 3 + dH : 0) + (pH ? 3 + pH : 0);
    return { det, gH, fH, eH, tH, dH, pT, pH, h: 2 * P + Math.max(left, right, d + 24) };
  };
  const need = () => list.reduce((x, a) => x + parts(a).h, 0);
  let avail = L.BOTTOM - L.BODY_TOP - headH - gap * (list.length - 1);
  while (need() > avail && (fs > T.TABLE_CELL_MIN || detailMode < 2 || P > 6 || ts > T.TABLE_CELL_MIN + 1)) {
    if (fs > T.TABLE_CELL_MIN + 0.4) { fs -= 0.5; ts = Math.max(T.BODY, ts - 0.5); }
    else if (detailMode < 2) detailMode++;
    else if (P > 6) { P = 6; gap = 4.5; avail = L.BOTTOM - L.BODY_TOP - headH - gap * (list.length - 1); }
    else ts = Math.max(T.TABLE_CELL_MIN + 1, ts - 0.5);
  }
  if (need() > avail + 1) RUN_WARNINGS.push('Slide Temuan dan Tindakan terlalu penuh; persingkat temuan atau detail tindakan.');
  const extra = Math.max(0, Math.min(10, (avail - need()) / list.length - 1));

  // Kepala kolom
  const hy = L.BODY_TOP;
  const head = (t, x, w) => b.text(t, x, hy, w, headH - 2, { size: T.EYEBROW, weight: W.HEAVY, color: C.GREEN, align: 'START', valign: 'TOP', nowrap: true, noGroup: true });
  head('TEMUAN', xFind, findW); head('TINDAKAN', xAct, actW); head('PRIORITAS', xMeta, metaW);

  let top = L.BODY_TOP + headH;
  list.forEach((a, i) => {
    const pr = parts(a), h = pr.h + extra;
    b.card(L.MARGIN, top, totalW, h);
    const cy = top + h / 2;
    b.rect(xNum, top + P, d, d, a.priority === 'tinggi' ? C.DANGER : C.GREEN, 'ELLIPSE', true);
    b.text(String(i + 1), xNum + d / 2 - 14, top + P, 28, d, { weight: W.HEAVY, size: T.BODY, color: C.ON_GREEN, noGroup: true, nowrap: true });
    // Temuan
    let y = top + P;
    if (pr.gH) { b.text(goalText(a), xFind, y, findW - 6, pr.gH, { size: T.CAPTION, weight: W.HEAVY, color: a.goal === 'data' ? C.MUTED : C.GREEN, align: 'START', valign: 'TOP', nowrap: true, noGroup: true }); y += pr.gH; }
    if (a.finding) { b.text(a.finding, xFind, y, findW - 6, pr.fH, { size: ts, weight: W.HEAVY, color: C.INK, align: 'START', valign: 'TOP', lineSpacing: 115, noGroup: true }); y += pr.fH + 3; }
    if (a.evidence) b.text(a.evidence, xFind, y, findW - 6, pr.eH + 1, { size: fs, color: C.MUTED, align: 'START', valign: 'TOP', lineSpacing: 120, noGroup: true });
    // Panah penghubung
    b.text('→', xArrow, cy - 9, arrowW, 18, { size: T.CARD_TITLE, weight: W.HEAVY, color: C.GREEN, noGroup: true, nowrap: true });
    // Tindakan
    y = top + P;
    b.text(a.title, xAct, y, actW, pr.tH, { size: ts, weight: W.HEAVY, color: C.INK, align: 'START', valign: 'TOP', lineSpacing: 115, noGroup: true });
    y += pr.tH;
    if (pr.det) { b.text(pr.det, xAct, y + 3, actW, pr.dH + 1, { size: fs, color: C.MUTED, align: 'START', valign: 'TOP', lineSpacing: 120, noGroup: true }); y += 3 + pr.dH; }
    if (pr.pT) b.text(pr.pT, xAct, y + 3, actW, pr.pH + 1, { size: T.CAPTION, weight: W.HEAVY, color: C.GREEN, align: 'START', valign: 'TOP', lineSpacing: 115, noGroup: true });
    // Prioritas, waktu, tombol bukti
    b.rect(xMeta, top + P + 4, 6, 6, a.priority === 'tinggi' ? C.DANGER : C.WARNING, 'ELLIPSE', true);
    b.text(a.priority === 'tinggi' ? 'Prioritas tinggi' : 'Prioritas sedang', xMeta + 10, top + P, metaW - 10, 14, { size: T.CAPTION, weight: W.HEAVY, color: C.INK, align: 'START', valign: 'MIDDLE', noGroup: true, nowrap: true });
    if (a.timeline) b.text(a.timeline, xMeta, top + P + 15, metaW - 4, 12, { size: T.CAPTION, weight: W.STRONG, color: C.MUTED, align: 'START', valign: 'TOP', noGroup: true, nowrap: true });
    const pg = (a.pages || []).filter(Boolean)[0], lk = pg && linkOf ? linkOf(pg) : null;
    if (lk) { const bw = Math.min(metaW - 4, estWidth(lk.label, T.CAPTION, true) + 16); b.button(lk.label, xMeta, top + h - P - 16, bw, 16, lk.pageId, { size: T.CAPTION }); }
    else if (pg) b.text(`Dasar: slide ${pg}`, xMeta, top + h - P - 12, metaW - 4, 12, { size: T.CAPTION, color: C.MUTED, align: 'START', valign: 'TOP', noGroup: true, nowrap: true });
    top += h + gap;
  });
}

/* Bulan dari teks "YYYY-MM" / "MM/YYYY" (dipakai tabel mandor) */
/** "2026-11" | "11/2026" -> {y, m} */
function parseYm(s) {
  const t = String(s || '').trim();
  let m = t.match(/^(\d{4})-(\d{1,2})/);
  if (m) return { y: Number(m[1]), m: Number(m[2]) - 1 };
  m = t.match(/^(\d{1,2})[\/\-](\d{4})$/);
  if (m) return { y: Number(m[2]), m: Number(m[1]) - 1 };
  return null;
}

/* ------------------------------------------------------------------------- */
/* Mandor: bar berkelompok per mandor × 3 bulan                              */
/* ------------------------------------------------------------------------- */

/**
 * m: {periods:[{label, partial}], rows:[{name, vals:[{rate, days}|null]}]}
 * Bar = JJG/hari, label atas = nilai, label bawah = jumlah hari kerja.
 * Bulan lebih lama hijau muda -> bulan terakhir hijau tua; bulan berjalan abu-abu.
 */
function drawMandorChart(b, m) {
  const C = DECK_CONFIG.COLOR, A = DECK_CONFIG.LAYOUT.CONTENT;
  const rows = m.rows.slice(0, 6), nP = m.periods.length;
  const rates = finite([].concat.apply([], rows.map(r => r.vals.map(v => (v ? v.rate : null)))));
  if (!rates.length) return;
  const scale = niceScale(0, Math.max.apply(null, rates));
  const x0 = A.left + CH.PAD_LEFT, y0 = A.top + CH.PAD_TOP + 6;
  const pw = A.width - CH.PAD_LEFT - CH.PAD_RIGHT, ph = A.height - CH.PAD_TOP - 6 - 50, yb = y0 + ph;
  const yOf = v => yb - ph * (v / scale.max);

  scale.ticks.forEach(t => {
    if (t > 0) b.line(x0, yOf(t), x0 + pw, yOf(t), C.DIVIDER, 0.75);
    b.label(fmt(t, 0), x0 - 2, yOf(t) - 7, 46, { align: 'END' });
  });
  b.line(x0, yb, x0 + pw, yb, C.MUTED, 0.75);

  const shades = [C.CHART_LIGHT, C.CHART_MID, C.GREEN];
  const fullIdx = m.periods.map((p, i) => (p.partial ? null : i)).filter(i => i !== null);
  const colorOf = i => (m.periods[i].partial ? C.NEUTRAL : shades[shades.length - (fullIdx.length - fullIdx.indexOf(i))] || shades[0]);
  const gw = pw / rows.length, bw = Math.min(46, (gw * 0.78) / nP);
  rows.forEach((r, g) => {
    const gx = x0 + gw * g + (gw - bw * nP) / 2;
    r.vals.forEach((v, i) => {
      const cx = gx + bw * (i + 0.5);
      if (!v || v.rate === null) { b.label('-', cx, yb - 16, bw + 10, { color: C.MUTED }); return; }
      const y = yOf(v.rate);
      b.rect(cx - bw * 0.45, y, bw * 0.9, yb - y, colorOf(i));
      b.label(fmt(v.rate, 0), cx, y - 15, bw + 14, { bold: true });
      b.label(`${fmt(v.days, 0)} hr`, cx, yb + 2, bw + 14, { size: 8.4, color: C.MUTED });
    });
    b.label(r.name, x0 + gw * (g + 0.5), yb + 18, gw - 4, { weight: DECK_CONFIG.WEIGHT.STRONG, color: C.INK, height: 26 });
  });
  chLegend(b, m.periods.map((p, i) => ({ name: p.partial ? `${p.label} (berjalan)` : p.label, type: 'bar', color: colorOf(i) })));
}

/* ------------------------------------------------------------------------- */
/* Alur janjang: corong Dipanen -> Dimuat -> Masuk trip -> Terjual           */
/* ------------------------------------------------------------------------- */

function drawFlowFunnel(b, F) {
  const A = DECK_CONFIG.LAYOUT.CONTENT, C = DECK_CONFIG.COLOR;
  const n = F.stages.length;
  const labelW = 92, valueW = 100, x0 = A.left + labelW, pw = A.width - labelW - valueW;
  const rowH = Math.min(52, (A.height - 10) / (n * 1.55));
  const gapH = rowH * 0.55;
  const max = Math.max.apply(null, F.stages.map(s => s.total)) || 1;
  let y = A.top + 8;
  F.stages.forEach((st, i) => {
    const w = Math.max(2, pw * st.total / max);
    const left = x0 + (pw - w) / 2;
    b.label(st.name, x0 - 6, y, labelW - 6, { align: 'END', height: rowH, size: 10.1, weight: DECK_CONFIG.WEIGHT.STRONG, color: C.INK });
    b.card(left, y + rowH * 0.12, w, rowH * 0.76, { fill: i === 0 ? C.GREEN : C.CHART_MID, border: null, group: true });
    // angka tahap; untuk tahap Terjual ditambah baris kecil "x penjualan belum diinput" tepat di bawahnya (satu baris, tidak terlipat)
    b.label(fmt(st.total, 0), x0 + pw + 4, y + (st.note ? -6 : 0), valueW, { align: 'START', height: rowH, size: 10.1, weight: DECK_CONFIG.WEIGHT.HEAVY });
    if (st.note) b.text(st.note, x0 + pw + 4, y + rowH / 2 + 2, valueW, 12, { align: 'START', valign: 'TOP', size: 8.4, color: C.WARNING, weight: DECK_CONFIG.WEIGHT.HEAVY, nowrap: true });
    y += rowH;
    const step = F.steps[i];
    if (step) {
      const isWorst = F.worst && F.worst.from === step.from && step.gap > 0;
      const txt = step.gap > 0
        ? `▼ ${fmt(step.gap, 0)} jjg (${fmt(step.pct, 1)}%)${step.rp ? ` ≈ ${fmtRpRange(step.rpLow, step.rp)}` : ''}`
        : step.gap < 0 ? `▲ +${fmt(-step.gap, 0)} jjg (lebih besar dari tahap sebelumnya)` : '= seimbang';
      b.label(txt, x0 + pw / 2, y, pw, { height: gapH, size: 8.4, weight: DECK_CONFIG.WEIGHT.HEAVY, color: isWorst ? C.DANGER : (step.gap > 0 ? C.INK : C.MUTED) });
      if (isWorst) b.rect(x0 + pw / 2 - pw * 0.42, y + gapH - 2, pw * 0.84, 1.5, C.WARNING);
      y += gapH;
    }
  });
  // Corong bulanan: selisih bulan ini belum tentu masalah (bisa tercatat terjual bulan depan); yang dipantau = panen lama yang belum tercatat
  if (F.gapJjg !== undefined) {   // selisih BULAN ITU saja (panen − terjual di bulan yang sama)
    const bad = F.gapPct !== null && F.gapPct >= DECK_CONFIG.THRESHOLDS.FLOW_LOSS_PCT;
    const t = F.gapJjg > 0 ? `Panen ${monthShort(F.p)} belum tercatat terjual: ${fmt(F.gapJjg, 0)} jjg (${fmt(F.gapPct, 0)}%)${F.gapRp ? ` ≈ ${fmtRpShort(F.gapRp)}` : ''} (umumnya belum diinput).`
      : `Panen ${monthShort(F.p)} seluruhnya tercatat terjual.`;
    b.text(t, A.left, Math.min(y + 4, A.top + A.height - 16), A.width, 16, { align: 'START', valign: 'TOP', size: 8.4, color: bad ? C.DANGER : C.MUTED, weight: DECK_CONFIG.WEIGHT.HEAVY });
  }
}

/* ------------------------------------------------------------------------- */
/* Kinerja Bulan Ini: empat pilar KPI (Panen, Penjualan & Pendapatan,        */
/* Perawatan, Produktivitas)                                                 */
/* ------------------------------------------------------------------------- */

/**
 * Empat kartu sejajar, satu per pilar. Semua kartu memakai GRID yang sama agar rapi dibaca menyamping:
 * label pilar (hijau) → label KPI utama → angka besar + satuan → pembanding → garis → label KPI pendukung → angka → pembanding.
 * Ukuran angka seragam di satu baris (mengikuti angka terpanjang); warna pembanding: hijau = baik, merah = perlu perhatian.
 * pillars: [{title, main:{name, value, unit, note, tone}, sub}]
 */
function drawPillarCards(b, pillars, top0, reserveBottom) {
  const C = DECK_CONFIG.COLOR, L = DECK_CONFIG.LAYOUT, T = DECK_CONFIG.TYPE, W = DECK_CONFIG.WEIGHT;
  const list = (pillars || []).slice(0, 4);
  if (!list.length) return;
  const n = list.length, gap = L.CARD_GAP, P = 12;
  const cols = Math.max(n, 2);   // satu kartu tidak melebar penuh: lebar = setengah area
  const w = (L.RIGHT - L.MARGIN - gap * (cols - 1)) / cols, inner = w - 2 * P;
  const start = top0 || L.BODY_TOP, cardH = L.BOTTOM - start - (reserveBottom || 0);   // ruang bawah untuk tombol lampiran
  const noteColor = k => (k.tone === 'good' ? C.GREEN : k.tone === 'bad' ? C.DANGER : C.MUTED);
  // Ukuran angka seragam per baris: terbesar yang muat untuk SEMUA kartu
  const fitSize = (ks, sizes) => sizes.find(s => ks.every(k => estWidth(k.value, s, true) + (k.unit ? estWidth(' ' + k.unit, T.KPI_UNIT, true) : 0) <= inner)) || sizes[sizes.length - 1];
  const mains = list.map(p => p.main), subs = list.map(p => p.sub).filter(Boolean);
  let bigV = fitSize(mains, [T.KPI_VALUE, T.KPI_COMPACT, T.METRIC]);
  const subV = subs.length ? fitSize(subs, [T.METRIC, T.CARD_TITLE, T.BODY]) : T.METRIC;
  const labH = T.KPI_LABEL * 1.35, eyeH = T.EYEBROW * 1.35;
  // Tinggi catatan seragam (baris terbanyak); huruf catatan diperkecil bila kartu tidak cukup tinggi
  let fs = T.BODY, mainNoteH, subNoteH, subNotes = true;
  const layout = () => {
    mainNoteH = Math.max.apply(null, mains.map(k => estLines(k.note, fs, inner))) * fs * 1.3;
    subNoteH = subs.length && subNotes ? Math.max.apply(null, subs.map(k => estLines(k.note, fs, inner))) * fs * 1.3 : 0;
    return P + eyeH + 10 + labH + 2 + bigV * 1.1 + 4 + mainNoteH + (subs.length ? 18 + labH + 2 + subV * 1.15 + 3 + subNoteH : 0) + P;
  };
  // Kartu terlalu penuh: perkecil huruf catatan, lalu angka utama, lalu sembunyikan catatan KPI pendukung
  while (layout() > cardH && (fs > T.CAPTION || bigV > T.METRIC || subNotes)) {
    if (fs > T.CAPTION) fs = Math.max(T.CAPTION, fs - 0.5); else if (bigV > T.METRIC) bigV = bigV > T.KPI_COMPACT ? T.KPI_COMPACT : T.METRIC; else subNotes = false;
  }
  if (layout() > cardH) RUN_WARNINGS.push('Kartu Kinerja Bulan Ini terlalu penuh; persingkat paragraf pembuka.');
  const label = (txt, x, y) => {
    const t = String(txt || '').toUpperCase();
    const sz = estWidth(t, T.KPI_LABEL, true) <= inner ? T.KPI_LABEL : Math.max(6.8, T.KPI_LABEL * inner / estWidth(t, T.KPI_LABEL, true));
    b.text(t, x, y, inner, labH, { size: sz, weight: W.TITLE, color: C.MUTED, align: 'START', valign: 'BOTTOM', noGroup: true, nowrap: true });
  };
  const value = (k, x, y, size, color) => {
    const segs = [{ text: String(k.value), size, weight: W.HEAVY, color }];
    if (k.unit) segs.push({ text: ' ' + k.unit, size: T.KPI_UNIT, weight: W.STRONG, color: C.MUTED });
    b.richText(segs, x, y, inner, size * 1.1, { align: 'START', valign: 'BOTTOM', noGroup: true, nowrap: true });
  };
  const note = (k, x, y, h) => b.text(k.note || ' ', x, y, inner, h, { size: fs, weight: W.STRONG, color: noteColor(k), align: 'START', valign: 'TOP', lineSpacing: 115, noGroup: true });
  list.forEach((pl, i) => {
    const x = L.MARGIN + i * (w + gap) + P;
    b.card(x - P, start, w, cardH);
    let y = start + P;
    b.text(String(pl.title).toUpperCase(), x, y, inner, eyeH, { size: T.EYEBROW, weight: W.HEAVY, color: C.GREEN, align: 'START', valign: 'TOP', noGroup: true, nowrap: true });
    y += eyeH + 10;
    label(pl.main.name, x, y); y += labH + 2;
    value(pl.main, x, y, bigV, pl.main.value === '-' || pl.main.value === '–' ? C.MUTED : C.GREEN); y += bigV * 1.1 + 4;
    note(pl.main, x, y, mainNoteH); y += mainNoteH;
    if (!subs.length) return;
    if (!pl.sub) return;
    b.line(x, y + 9, x + inner, y + 9, C.BORDER, 0.75);
    y += 18;
    label(pl.sub.name, x, y); y += labH + 2;
    value(pl.sub, x, y, subV, C.INK); y += subV * 1.15 + 3;
    if (subNotes) note(pl.sub, x, y, subNoteH);
  });
}

/* ------------------------------------------------------------------------- */
/* Slide utama: Uang Masuk, Keluar, dan Sisa                                  */
/* ------------------------------------------------------------------------- */

/**
 * Atas: laba kotor 6 bulan terakhir (batang; rugi merah, bulan laporan hijau tua).
 * Tengah: pendapatan bulan laporan = biaya pekerja + laba kotor (satu batang 100%).
 * Bawah: komposisi biaya pekerja (panen / muat / perawatan) satu batang 100% + legenda Rp dan porsi.
 */
function drawMoneySlide(b, cs, laba) {
  const C = DECK_CONFIG.COLOR, A = DECK_CONFIG.LAYOUT.CONTENT, T = DECK_CONFIG.TYPE, W = DECK_CONFIG.WEIGHT;
  const head = (txt, y) => b.text(txt, A.left, y, A.width, 14, { size: T.BODY, weight: W.HEAVY, color: C.INK, align: 'START', valign: 'TOP', noGroup: true, nowrap: true });
  let y = A.top;
  // 1. Laba kotor 6 bulan
  if (laba && laba.length >= 2) {
    head('Laba kotor per bulan (Rp juta)', y);
    const top = y + 18, h = 92, n = laba.length, step = A.width / n, bw = Math.min(46, step * 0.6);
    const vals = laba.map(x => x.value / 1e6), max = Math.max(0, Math.max.apply(null, vals)), min = Math.min(0, Math.min.apply(null, vals));
    const span = (max - min) || 1, y0 = top + 14 + (h - 28) * (max / span);
    b.line(A.left, y0, A.left + A.width, y0, C.DIVIDER, 0.75);
    laba.forEach((x, i) => {
      const v = vals[i], cx = A.left + step * (i + 0.5), bh = Math.max(1.5, (h - 28) * Math.abs(v) / span);
      const last = i === n - 1, color = v < 0 ? C.DANGER : last ? C.GREEN : C.CHART_LIGHT;
      b.rect(cx - bw / 2, v >= 0 ? y0 - bh : y0, bw, bh, color);
      b.label(fmt(v, Math.abs(v) < 10 ? 1 : 0), cx, v >= 0 ? y0 - bh - 13 : y0 + bh + 1, step, { size: T.CAPTION, weight: W.HEAVY, color: v < 0 ? C.DANGER : C.INK });
      b.label(x.label, cx, top + h - 2, step, { size: T.CAPTION, color: last ? C.INK : C.MUTED, weight: last ? W.HEAVY : W.BODY });
    });
    y = top + h + 18;
  }
  if (!cs) return;
  const mon = monthLong(cs.p);
  // 2. Pendapatan = biaya pekerja + laba kotor
  const bar = (segs, yy) => {
    let x = A.left;
    const tot = segs.reduce((a, s) => a + Math.max(0, s.v), 0) || 1;
    segs.forEach(s => {
      const wd = A.width * Math.max(0, s.v) / tot;
      if (wd <= 0) return;
      b.rect(x, yy, wd, 20, s.color);
      const lab = `${fmt((s.v / tot) * 100, 0)}%`;
      if (estWidth(lab, T.CAPTION, true) + 6 <= wd) b.label(lab, x + wd / 2, yy + 3, wd, { size: T.CAPTION, weight: W.HEAVY, color: s.dark ? C.INK : C.ON_GREEN, height: 14 });
      x += wd;
    });
    // Legenda SELALU lengkap: setiap warna batang punya keterangan; bila tidak muat satu baris, pindah ke baris berikutnya
    let lx = A.left, ly = yy + 24;
    segs.forEach(s => {
      const lab = `${s.name} ${s.missing ? 'belum diinput' : `${fmtRpShort(s.v)} (${fmt((s.v / tot) * 100, 0)}%)`}`;
      const lw = estWidth(lab, T.CAPTION, true) + 12;
      if (lx > A.left && lx + 11 + lw > A.left + A.width) { lx = A.left; ly += 14; }
      b.rect(lx, ly + 3, 8, 8, s.missing ? C.NEUTRAL : s.color);
      b.label(lab, lx + 11, ly, lw, { align: 'START', color: s.missing ? C.DANGER : C.INK, size: T.CAPTION, weight: W.STRONG });
      lx += 11 + lw + 10;
    });
    return ly - (yy + 24);   // tinggi tambahan bila legenda dua baris
  };
  // Bulan laporan belum punya biaya pekerja: nyatakan terus terang; bulan sebelumnya hanya pembanding (tanpa diagram)
  if (cs.stale) {
    const rl = monthLong(cs.reportP);
    b.text(`Pada ${rl} belum ada data biaya pekerja${cs.revRep === null ? ' dan pendapatan' : ''}, sehingga laba kotor belum dapat dihitung.`,
      A.left, y, A.width, 34, { size: T.BODY, weight: W.STRONG, color: C.DANGER, align: 'START', valign: 'TOP', lineSpacing: 120, noGroup: true });
    y += 44;
    const parts = cs.rows.filter(r => r.kind === 'part' && r.cur);
    head(`Pembanding: ${mon}`, y);
    const lines = [`Biaya pekerja tercatat ${fmtRpShort(cs.total)}${parts.length ? ` (${parts.map(r => `${r.name.toLowerCase()} ${fmtRpShort(r.cur)}`).join(', ')})` : ''}.`,
      cs.revenue ? `Pendapatan ${fmtRpShort(cs.revenue)}.` : `Pendapatan ${mon} juga belum tercatat.`];
    b.text(lines.join(' '), A.left, y + 18, A.width, 34, { size: T.BODY, color: C.INK, align: 'START', valign: 'TOP', lineSpacing: 120, noGroup: true });
    y += 18 + 44;
    b.text('Biaya pekerja = upah panen, muat, dan perawatan; belum termasuk pupuk dan bahan.', A.left, y, A.width, 14, { size: T.CAPTION, color: C.MUTED, align: 'START', valign: 'TOP', noGroup: true });
    return;
  }
  if (cs.revenue && cs.profit !== null && cs.revenue > 0) {
    head(`Pendapatan ${mon}: ${fmtRpShort(cs.revenue)}`, y);
    y += 18 + 44 + bar([{ name: 'Biaya pekerja', v: cs.total, color: C.WARNING }, { name: cs.profit >= 0 ? 'Laba kotor' : 'Rugi', v: Math.max(0, cs.profit), color: cs.profit >= 0 ? C.GREEN : C.DANGER }], y + 18);
  } else {
    b.text(`Pendapatan ${mon} belum tercatat, sehingga laba kotor belum dapat dihitung.`, A.left, y, A.width, 14, { size: T.BODY, weight: W.STRONG, color: C.DANGER, align: 'START', valign: 'TOP', noGroup: true, nowrap: true });
    y += 24;
  }
  // 3. Komposisi biaya pekerja
  const parts = cs.rows.filter(r => r.kind === 'part');
  if (!parts.length) return;
  head(`Biaya pekerja ${mon}: ${fmtRpShort(cs.total)}`, y);
  y += 18 + 44 + bar(parts.map(r => ({ name: r.name, v: r.missing ? 0 : r.cur, color: r.color, dark: r.color === C.YELLOW || r.color === C.NEUTRAL, missing: r.missing })), y + 18);
  if (cs.caption && y < A.top + A.height - 10) b.text(cs.caption, A.left, y, A.width, A.top + A.height - y, { size: T.CAPTION, color: C.MUTED, align: 'START', valign: 'TOP', lineSpacing: 120, noGroup: true });
}

/* ------------------------------------------------------------------------- */
/* Slide utama: Blok Prioritas                                                */
/* ------------------------------------------------------------------------- */

/** Ringkasan blok (2 angka) lalu 6 blok prioritas: batang capaian janjang/ha vs standar (garis 100%) + tindak lanjut. */
function drawBlockPriority(b, P) {
  const C = DECK_CONFIG.COLOR, A = DECK_CONFIG.LAYOUT.CONTENT, T = DECK_CONFIG.TYPE, W = DECK_CONFIG.WEIGHT;
  const lowLim = DECK_CONFIG.THRESHOLDS.BLOCK_LOW_ACH;
  // 1. Dua angka kunci
  const kp = [{ v: `${fmt(P.lowPct, 0)}%`, t: `luas blok di bawah ${fmt(lowLim * 100, 0)}% standar janjang` },
              P.gapRpTotal ? { v: fmtRpShort(P.gapRpTotal), t: `potensi belum tercapai per tahun${P.shortData ? ' (indikatif)' : ''}` } : null].filter(Boolean);
  const kw = (A.width - 10 * (kp.length - 1)) / kp.length;
  kp.forEach((k, i) => {
    const x = A.left + i * (kw + 10);
    b.card(x, A.top, kw, 46);
    b.text(k.v, x + 10, A.top + 5, kw - 20, 22, { size: T.METRIC, weight: W.HEAVY, color: C.DANGER, align: 'START', valign: 'MIDDLE', noGroup: true, nowrap: true });
    b.text(k.t, x + 10, A.top + 28, kw - 20, 13, { size: T.CAPTION, weight: W.STRONG, color: C.MUTED, align: 'START', valign: 'TOP', noGroup: true, nowrap: true });
  });
  // 2. Blok prioritas
  const rows = blockFocusRows(P), top = A.top + 58;
  b.text(P.priority.length ? 'Blok prioritas: janjang/ha/tahun dibanding standar umurnya' : 'Blok dengan capaian terendah (semua di atas standar)', A.left, top, A.width, 14, { size: T.BODY, weight: W.HEAVY, color: C.INK, align: 'START', valign: 'TOP', noGroup: true, nowrap: true });
  const labW = 84, noteW = 168, pctW = 36, barX = A.left + labW, barW = A.width - labW - noteW - pctW;
  const rowH = Math.min(36, (A.top + A.height - top - 44) / Math.max(1, rows.length)), y0 = top + 32, maxA = 1.2;
  const x100 = barX + barW * (1 / maxA);
  b.line(x100, y0 - 4, x100, y0 + rowH * rows.length - 4, C.MUTED, 0.75, true);
  b.label('standar', x100, y0 + rowH * rows.length - 2, 50, { size: T.CAPTION - 0.5, color: C.MUTED });
  // Judul kolom kanan: capaian (% dari standar) dan tindak lanjut blok
  b.text('Capaian', barX + barW + 4, y0 - 12, pctW + 10, 10, { size: T.CAPTION - 0.5, weight: W.HEAVY, color: C.MUTED, align: 'START', valign: 'TOP', noGroup: true, nowrap: true });
  b.text('Tindak lanjut', barX + barW + pctW + 8, y0 - 12, noteW - 8, 10, { size: T.CAPTION - 0.5, weight: W.HEAVY, color: C.MUTED, align: 'START', valign: 'TOP', noGroup: true, nowrap: true });
  rows.forEach((r, i) => {
    const y = y0 + i * rowH;
    b.text(`Blok ${r.name}`, A.left, y, labW - 6, 14, { size: T.BODY, weight: W.HEAVY, color: C.INK, align: 'START', valign: 'TOP', noGroup: true, nowrap: true });
    b.text(`${fmt(r.ha, 1)} ha · ${r.age} th`, A.left, y + 14, labW - 6, 12, { size: T.CAPTION, color: C.MUTED, align: 'START', valign: 'TOP', noGroup: true, nowrap: true });
    const w = Math.max(2, barW * Math.min(maxA, r.ach) / maxA);
    b.rect(barX, y + 5, w, 14, r.ach < lowLim ? C.DANGER : C.WARNING);
    b.text(`${fmt(r.ach * 100, 0)}%`, barX + barW + 4, y + 3, pctW, 16, { size: T.BODY, weight: W.HEAVY, color: r.ach < lowLim ? C.DANGER : C.INK, align: 'START', valign: 'MIDDLE', noGroup: true, nowrap: true });
    b.text(blockSlideNote(r), barX + barW + pctW + 8, y, noteW - 8, Math.max(16, rowH - 6), { size: T.CAPTION, weight: W.STRONG, color: C.INK, align: 'START', valign: 'MIDDLE', lineSpacing: 110, noGroup: true });
  });
}

/* ------------------------------------------------------------------------- */
/* Slide utama: Alur Janjang dan Produktivitas Tim                            */
/* ------------------------------------------------------------------------- */

/**
 * Atas : alur janjang bulan laporan (kotak per tahap, panah dengan % terhadap tahap sebelumnya, angka bulan lalu abu-abu)
 *        + satu kalimat selisih panen − terjual BULAN ITU vs bulan lalu (= angka judul slide, bukan kumulatif) dan penjelasan singkat.
 * Bawah: kartu produktivitas tim Panen / Muat / Rawat: rata-rata bulan laporan vs bulan lalu + rincian per mandor.
 */
function drawRecordTeam(b, rt) {
  const C = DECK_CONFIG.COLOR, A = DECK_CONFIG.LAYOUT.CONTENT, L = DECK_CONFIG.LAYOUT, T = DECK_CONFIG.TYPE, W = DECK_CONFIG.WEIGHT;
  const txt = (s, x, y, w, h, o) => b.text(s, x, y, w, h, Object.assign({ align: 'START', valign: 'TOP', noGroup: true, nowrap: true }, o));
  const head = (s, y, right) => {
    txt(s, A.left, y, A.width, 14, { size: T.BODY, weight: W.HEAVY, color: C.INK });
    if (right) txt(right, A.left, y + 1, A.width, 12, { size: T.CAPTION - 0.5, color: C.MUTED, align: 'END' });
  };
  const pctColor = v => (v >= 95 ? C.GREEN : v >= 80 ? C.WARNING : C.DANGER);
  const fit = (s, size, w, heavy) => { let t = String(s); while (t.length > 3 && estWidth(t, size, heavy) > w) t = t.slice(0, -2) + '…'; return t; };
  let y = A.top;
  const F = rt.flow;
  if (F) {
    head(`Alur janjang ${monthLong(F.p)}`, y, F.prevP ? `angka abu-abu = ${monthShort(F.prevP)}` : '');
    y += 22;
    const n = F.stages.length, arrowW = n > 3 ? 40 : 52, boxW = (A.width - arrowW * (n - 1)) / n, boxH = 58;
    F.stages.forEach((st, i) => {
      const x = A.left + i * (boxW + arrowW);
      b.card(x, y, boxW, boxH);
      txt(st.name.toUpperCase(), x + 8, y + 7, boxW - 16, 11, { size: T.KPI_LABEL, weight: W.HEAVY, color: C.MUTED });
      txt(fmt(st.cur, 0), x + 8, y + 20, boxW - 16, 20, { size: n > 3 ? T.METRIC : T.METRIC + 2, weight: W.HEAVY, color: C.INK });
      const pl = st.prev !== null && st.prev !== undefined ? `${monthShort(F.prevP)}: ${fmt(st.prev, 0)}` : 'janjang';
      txt(estWidth(pl, T.CAPTION - 0.5, false) <= boxW - 16 ? pl : `${BULAN_PENDEK[F.prevP.m]} ${fmt(st.prev, 0)}`, x + 8, y + 42, boxW - 16, 11,
        { size: T.CAPTION - 0.5, color: C.MUTED });
      if (i) {
        const ax = x - arrowW + 6, aw = arrowW - 12, color = pctColor(Math.min(st.pct, 100));
        txt(st.pct !== null ? `${fmt(st.pct, 0)}%` : '-', ax - 4, y + 12, aw + 8, 13, { size: T.BODY, weight: W.HEAVY, color, align: 'CENTER' });
        b.rect(ax, y + 29, aw, 10, C.NEUTRAL, 'RIGHT_ARROW', true);
      }
    });
    y += boxH + 8;
    // Selisih BULAN ITU SAJA (panen − terjual di bulan yang sama; sama dengan judul) vs bulan sebelumnya. Tanpa sisa/kumulatif.
    const mon = monthShort(F.p), bad = F.gapPct !== null && F.gapPct >= DECK_CONFIG.THRESHOLDS.FLOW_LOSS_PCT;
    const pvTxt = F.prevP && F.prevGap !== null ? ` · ${monthShort(F.prevP)}: ${F.prevGap > 0 ? `${fmt(F.prevGap, 0)} jjg (${fmt(F.prevGapPct, 0)}%)` : 'seluruh panen terjual'}` : '';
    const l1 = (F.gap > 0 ? `Panen ${mon} belum tercatat terjual: ${fmt(F.gap, 0)} jjg (${fmt(F.gapPct, 0)}% dari dipanen)${F.gapRp ? ` ≈ ${fmtRpShort(F.gapRp)}` : ''}`
      : F.gap < 0 ? `Panen ${mon} seluruhnya tercatat terjual; terjual ${fmt(-F.gap, 0)} jjg lebih banyak dari dipanen (panen bulan sebelumnya ikut terjual)`
      : `Panen ${mon} seluruhnya tercatat terjual`) + pvTxt + '. Dihitung per bulan: panen − terjual di bulan yang sama.';
    const l2 = [rt.p && mkey(rt.p) !== mkey(F.p) ? `Muat dan penjualan ${monthShort(rt.p)} belum diinput, alur memakai ${mon}.` : '',
      F.muatOver ? 'Dimuat > dipanen: restan bulan lalu ikut dimuat, atau sebagian panen belum diinput.' : '',
      F.noWeight ? `${fmt(F.noWeight, 0)} janjang terjual belum diinput data penjualannya (berat).` : '',
      !F.muatOver && !F.noWeight && bad ? 'Pastikan muat dan penjualan diinput setiap hari agar alur tercatat lengkap.' : ''].filter(Boolean).join(' ');
    const h1 = estLines(l1, T.CAPTION + 0.5, A.width) * (T.CAPTION + 0.5) * 1.3;
    b.text(l1, A.left, y, A.width, h1, { size: T.CAPTION + 0.5, weight: W.HEAVY, color: bad ? C.DANGER : C.GREEN, align: 'START', valign: 'TOP', noGroup: true, lineSpacing: 115 });
    y += h1 + 2;
    // Janjang pulangan bulan ini (kolom pulangan dipakai): jumlah, % dari dimuat, alasan terbanyak
    const R = F.ret;
    if (R && R.jjg > 0) {
      const l3 = `Pulangan ${mon}: ${fmt(R.jjg, 0)} jjg${R.rate !== null ? ` (${fmt(R.rate, 1)}% dari dimuat)` : ''}${R.rp ? ` ≈ ${fmtRpShort(R.rp)}` : ''}` +
        (R.top ? (R.top.key === 'tanpa' ? `; ${fmt(R.top.pct, 0)}% belum diisi alasannya` : `; terbanyak ${R.top.name.toLowerCase()} ${fmt(R.top.pct, 0)}%`) : '');
      const h3 = estLines(l3, T.CAPTION, A.width) * T.CAPTION * 1.3;
      b.text(l3, A.left, y, A.width, h3, { size: T.CAPTION, weight: W.STRONG, color: R.high ? C.WARNING : C.INK, align: 'START', valign: 'TOP', noGroup: true, lineSpacing: 115 });
      y += h3 + 1;
    }
    if (l2) { const h2 = estLines(l2, T.CAPTION, A.width) * T.CAPTION * 1.3;
      b.text(l2, A.left, y, A.width, h2, { size: T.CAPTION, color: C.MUTED, align: 'START', valign: 'TOP', noGroup: true, lineSpacing: 115 }); y += h2; }
    y += L.SECTION_GAP;
  }
  if (rt.tiles.length) {
    const t0 = rt.tiles[0];
    head(`Produktivitas tim ${t0.period.label}`, y, t0.prevPeriod ? `pembanding = ${t0.prevPeriod.label}` : '');
    y += 20;
    const n = rt.tiles.length, gap = L.CARD_GAP, w = (A.width - gap * (n - 1)) / n, h = A.top + A.height - y, P = 9, inner = w - 2 * P;
    const rowH = 23, fitRows = Math.floor((h - 70) / rowH);
    rt.tiles.forEach((t, i) => {
      const x = A.left + i * (w + gap);
      b.card(x, y, w, h);
      let yy = y + P;
      txt(t.title.toUpperCase(), x + P, yy, inner, 11, { size: T.KPI_LABEL, weight: W.HEAVY, color: C.GREEN });
      txt(`${t.n} mandor`, x + P, yy, inner, 11, { size: T.CAPTION - 0.5, color: C.MUTED, align: 'END' });
      yy += 14;
      const val = fmt(t.cur, 0), unit = ' ' + t.unit;
      const vs = estWidth(val, T.METRIC + 4, true) + estWidth(unit, T.CAPTION, true) <= inner ? T.METRIC + 4 : T.METRIC;
      b.richText([{ text: val, size: vs, weight: W.HEAVY, color: C.INK }, { text: unit, size: T.CAPTION, weight: W.STRONG, color: C.MUTED }],
        x + P, yy, inner, vs * 1.15, { align: 'START', valign: 'BOTTOM', noGroup: true, nowrap: true });
      yy += vs * 1.15 + 2;
      let note = 'belum ada pembanding', nc = C.MUTED;
      if (t.ref && t.key === 'rawat') { note = `${t.prevPeriod.label}: ${fmt(t.ref, 0)} hari kerja`; nc = C.MUTED; }
      else if (t.ref) { const ch = (t.cur / t.ref - 1) * 100;
        note = Math.round(Math.abs(ch)) === 0 ? `sama dengan ${t.prevPeriod.label} (${fmt(t.ref, 0)})` : `${ch >= 0 ? '▲' : '▼'} ${fmt(Math.abs(ch), 0)}% vs ${t.prevPeriod.label} (${fmt(t.ref, 0)})`;
        nc = Math.round(Math.abs(ch)) === 0 ? C.MUTED : ch >= 0 ? C.GREEN : C.WARNING; }
      txt(note, x + P, yy, inner, 11, { size: T.CAPTION - 0.3, weight: W.STRONG, color: nc });
      yy += 15;
      b.line(x + P, yy, x + w - P, yy, C.BORDER, 0.75);
      yy += 5;
      // baris "+N mandor lain" ikut dihitung agar tidak keluar dari kartu
      const shown = t.list.slice(0, Math.max(1, t.list.length > fitRows ? Math.floor((h - 70 - 11) / rowH) : fitRows));
      shown.forEach(r => {
        const vw = estWidth(r.value, T.CAPTION, true) + 2;
        txt(fit(r.name, T.CAPTION, inner - vw - 4, true), x + P, yy, inner - vw - 4, 11, { size: T.CAPTION, weight: W.STRONG, color: C.INK });
        txt(r.value, x + P, yy, inner, 11, { size: T.CAPTION, weight: W.HEAVY, color: C.INK, align: 'END' });
        txt(fit(r.sub, T.CAPTION - 1, inner, false), x + P, yy + 11, inner, 10, { size: T.CAPTION - 1, color: C.MUTED });
        yy += rowH;
      });
      if (t.list.length > shown.length) txt(`+${t.list.length - shown.length} mandor lain di lampiran`, x + P, yy, inner, 10, { size: T.CAPTION - 1, color: C.MUTED });
    });
  } else if (rt.inputs.length) {
    head('Kelengkapan input', y);
    y += 20;
    rt.inputs.forEach(r => { txt(`${r.label}: ${fmt(r.cur, 0)}%${r.ref !== null && r.ref !== undefined ? ` (${monthShort(rt.q)} ${fmt(r.ref, 0)}%)` : ''}`, A.left, y, A.width, 13,
      { size: T.BODY, weight: W.STRONG, color: pctColor(r.cur) }); y += 18; });
  }
}

/* ------------------------------------------------------------------------- */
/* Kartu KPI Introduction (3–6 kartu)                                        */
/* ------------------------------------------------------------------------- */

function drawKpiCards(b, kpis, top0) {
  // KpiCard CBR: LABEL 15px Bold di atas → angka 56px + satuan 20px SemiBold satu baris → catatan 18px.
  // sp-kpi-grid mengisi sisa tinggi slide sampai footer; isi kartu di tengah vertikal; kartu satu baris sama tinggi.
  const C = DECK_CONFIG.COLOR, L = DECK_CONFIG.LAYOUT, T = DECK_CONFIG.TYPE, W = DECK_CONFIG.WEIGHT;
  const n = kpis.length, cols = n === 4 ? 4 : Math.min(3, n), rows = Math.ceil(n / cols);
  const totalW = L.RIGHT - L.MARGIN, gap = L.CARD_GAP, P = L.CARD_PAD;
  const w = (totalW - gap * (cols - 1)) / cols, inner = w - 2 * P;
  const sizeOf = k => {
    const room = inner - (k.unit ? estWidth(k.unit, T.KPI_UNIT, true) + 5.6 : 0);
    if (estWidth(k.value, T.KPI_VALUE, true) <= room) return T.KPI_VALUE;
    if (estWidth(k.value, T.KPI_COMPACT, true) <= room) return T.KPI_COMPACT;
    RUN_WARNINGS.push(`Nilai KPI "${k.value}" terlalu panjang; pindahkan skala ke satuan (mis. "4,6" + "ribu ton").`);
    return T.KPI_COMPACT;
  };
  const contentH = k => T.KPI_LABEL * 1.3 + 4.5 + sizeOf(k) * 1.05 + 4.5 + estLines(k.note, T.BODY, inner) * T.BODY * 1.45;
  const start = top0 || L.BODY_TOP;
  const cardH = (L.BOTTOM - start - gap * (rows - 1)) / rows;            // grid mengisi sampai footer
  if (Math.max.apply(null, kpis.map(contentH)) + 2 * P > cardH) RUN_WARNINGS.push('Kartu KPI: isi lebih tinggi dari ruang; persingkat paragraf pembuka atau catatan KPI.');
  kpis.forEach((k, i) => {
    const r = Math.floor(i / cols);
    const left = L.MARGIN + (i % cols) * (w + gap), top = start + r * (cardH + gap);
    b.card(left, top, w, cardH);
    const ch = contentH(k);
    let y = top + (cardH - ch) / 2;                                        // isi di tengah vertikal
    b.text(String(k.name || '').toUpperCase(), left + P, y, inner, T.KPI_LABEL * 1.3, { size: T.KPI_LABEL, weight: W.TITLE, color: C.MUTED, align: 'START', valign: 'TOP', noGroup: true });
    y += T.KPI_LABEL * 1.3 + 4.5;
    const vs = sizeOf(k);
    const segs = [{ text: String(k.value), size: vs, weight: W.HEAVY, color: C.GREEN }];
    if (k.unit) segs.push({ text: ' ' + k.unit, size: T.KPI_UNIT, weight: W.STRONG, color: C.MUTED });
    b.richText(segs, left + P, y, inner, vs * 1.05, { align: 'START', valign: 'BOTTOM', noGroup: true, nowrap: true });
    y += vs * 1.05 + 4.5;
    // Baris pembanding (target / standar / bulan lalu / batas wajar): tebal; hijau = baik, merah = perlu perhatian
    const noteColor = k.tone === 'good' ? C.GREEN : k.tone === 'bad' ? C.DANGER : C.INK;
    b.text(k.note || ' ', left + P, y, inner, estLines(k.note, T.BODY, inner) * T.BODY * 1.45, { size: T.BODY, weight: W.STRONG, color: noteColor, align: 'START', valign: 'TOP', lineSpacing: 135, noGroup: true });
  });
}

/* ------------------------------------------------------------------------- */
/* Daftar isi: kartu agenda bernomor (2 kolom)                               */
/* ------------------------------------------------------------------------- */

/** items: [{title, desc, pages: 'Slide 4–8'}] */
/**
 * Daftar Isi = AgendaItem CBR dalam sp-toc: dua kolom (1–5 kiri, 6–10 kanan); baris MEREGANG mengisi slide
 * sampai footer (tidak ada area kosong di bawah). Lingkaran nomor 52px, judul 21px, deskripsi 17px satu baris,
 * pill kuning sama lebar (min. 112px) dan tidak pernah terlipat; nomor & pill di tengah vertikal.
 */
function drawToc(b, items) {
  const C = DECK_CONFIG.COLOR, L = DECK_CONFIG.LAYOUT, T = DECK_CONFIG.TYPE, W = DECK_CONFIG.WEIGHT;
  const n = items.length, cols = n > 5 ? 2 : 1, rows = Math.ceil(n / cols);
  const totalW = L.RIGHT - L.MARGIN, gapX = L.CARD_GAP, gapY = L.TOC_ROW_GAP;
  const padX = 11.25, gapIn = 9;                                         // padding 12px 20px, jarak 16px
  const w = (totalW - gapX * (cols - 1)) / cols;
  const d = 27, pillH = 8.4 * 1.2 + 9;                                   // lingkaran 48px; pill 15px + padding 8px
  const pillW = Math.max(63, Math.max.apply(null, items.map(it => estWidth(it.pages, T.PILL, true))) + 2 * 9 + 4);
  const textW = w - padX - d - gapIn - gapIn - pillW - padX;
  const titleH = it => estLines(it.title, T.TOC_TITLE, textW, true) * T.TOC_TITLE * 1.3;
  const descH = it => estLines(it.desc, T.TOC_DESC, textW) * T.TOC_DESC * 1.4;
  const top0 = L.BODY_TOP;
  const rowH = (L.BOTTOM - top0 - (rows - 1) * gapY) / rows;               // baris meregang sampai footer
  const need = Math.max.apply(null, items.map(it => Math.max(d, titleH(it) + 2.25 + descH(it)))) + 2 * 6.75;
  if (need > rowH) RUN_WARNINGS.push('Daftar isi: isi baris lebih tinggi dari ruang yang tersedia; persingkat deskripsi bagian.');
  items.forEach((it, i) => {
    const col = cols === 2 ? Math.floor(i / rows) : 0, row = cols === 2 ? i % rows : i;
    const left = L.MARGIN + col * (w + gapX), top = top0 + row * (rowH + gapY), cy = top + rowH / 2;
    b.card(left, top, w, rowH);
    b.rect(left + padX, cy - d / 2, d, d, C.GREEN, 'ELLIPSE', true);
    b.text(String(i + 1), left + padX + d / 2 - 22, cy - d / 2, 44, d, { weight: W.HEAVY, size: T.AGENDA_NUM, color: C.ON_GREEN, noGroup: true, nowrap: true });
    const tx = left + padX + d + gapIn, tH = titleH(it), dH = descH(it), bh = tH + 2.25 + dH;
    b.text(it.title, tx, cy - bh / 2, textW, tH, { weight: W.HEAVY, size: T.TOC_TITLE, color: C.INK, align: 'START', valign: 'TOP', lineSpacing: 115, noGroup: true });
    b.text(it.desc, tx, cy - bh / 2 + tH + 2.25, textW, dH, { size: T.TOC_DESC, color: C.MUTED, align: 'START', valign: 'TOP', lineSpacing: 125, noGroup: true });
    const px = left + w - padX - pillW;
    b.card(px, cy - pillH / 2, pillW, pillH, { fill: C.YELLOW, border: null });
    b.text(it.pages, px - 10, cy - pillH / 2, pillW + 20, pillH, { weight: W.HEAVY, size: T.PILL, color: C.INK, noGroup: true, nowrap: true });
  });
}

/* ------------------------------------------------------------------------- */
/* Bar bertumpuk bulanan (komposisi biaya, janjang terjual berberat/tanpa)    */
/* ------------------------------------------------------------------------- */

/**
 * parts: [{name, series, color}] ditumpuk dari bawah; label total di atas batang.
 * o: {scale, labelFmt, axisFmt}
 */
function drawStackedBarChart(b, parts, o) {
  o = o || {};
  const C = DECK_CONFIG.COLOR, div = o.scale || 1;
  const base = parts[0].series;
  const vals = parts.map(pt => base.map(x => { const v = valAt(pt.series, x.p); return v === null || v === undefined ? 0 : v / div; }));
  const totals = base.map((_, i) => vals.reduce((a, arr) => a + Math.max(0, arr[i]), 0));
  if (!totals.some(v => v > 0)) return;
  const scale = niceScale(0, Math.max.apply(null, totals));
  const f = chFrame(b, base, scale, o.axisFmt || (v => fmt(v, 0)));
  const bw = f.step * CH.BAR_RATIO;
  base.forEach((x, i) => {
    const cx = f.x0 + f.step * (i + 0.5);
    let acc = 0;
    parts.forEach((pt, k) => {
      const v = Math.max(0, vals[k][i]);
      if (!v) return;
      const yTop = f.yOf(acc + v), yBot = f.yOf(acc);
      b.rect(cx - bw / 2, yTop, bw, yBot - yTop, pt.color);
      acc += v;
    });
    if (totals[i] > 0) b.label((o.labelFmt || (v => fmt(v, 0)))(totals[i]), cx, f.yOf(totals[i]) - 15, Math.max(f.step + 8, 36), { weight: DECK_CONFIG.WEIGHT.HEAVY });
  });
  chLegend(b, parts.map(pt => ({ name: pt.name, type: 'bar', color: pt.color })));
}

/* ------------------------------------------------------------------------- */
/* Grafik ringkasan slide utama: realisasi vs pembanding (dibaca 30 detik)    */
/* ------------------------------------------------------------------------- */

/**
 * Satu baris per indikator: batang pembanding (abu) di atas, batang bulan laporan (hijau = baik, merah = perlu
 * perhatian) di bawah, nilai di ujung batang, dan selisih % di kolom kanan. Skala tiap baris sendiri-sendiri,
 * jadi satuan berbeda boleh dalam satu grafik.
 * s: {curLabel, refLabel, rows:[{label, unit, cur, ref, f, goodUp (true|false|null)}], caption}
 */
function drawCompareRows(b, s) {
  const C = DECK_CONFIG.COLOR, A = DECK_CONFIG.LAYOUT.CONTENT, T = DECK_CONFIG.TYPE, W = DECK_CONFIG.WEIGHT;
  const rows = (s.rows || []).filter(r => r.cur !== null && r.cur !== undefined).slice(0, 4);
  if (!rows.length) return;
  // Warna batang realisasi per baris: merah bila lebih buruk dari pembanding, hijau bila tidak
  const colorOf = r => {
    const hasRef = r.ref !== null && r.ref !== undefined;
    const delta = hasRef && r.ref ? ((r.cur - r.ref) / Math.abs(r.ref)) * 100 : null;
    const good = delta === null || r.goodUp === null || r.goodUp === undefined || Math.abs(delta) < 1 ? null : (delta > 0) === r.goodUp;
    return r.cur < 0 || good === false ? C.DANGER : C.GREEN;
  };
  // Legenda: SETIAP warna yang tampil punya keterangan (hijau, merah, abu-abu)
  const legY = A.top + 2, used = rows.map(colorOf);
  const leg = [used.indexOf(C.GREEN) >= 0 ? [C.GREEN, s.goodLabel && used.indexOf(C.DANGER) >= 0 ? s.goodLabel : s.curLabel, C.INK, W.STRONG] : null,
    used.indexOf(C.DANGER) >= 0 ? [C.DANGER, s.badLabel || 'Lebih buruk dari pembanding', C.DANGER, W.STRONG] : null,
    rows.some(r => r.ref !== null && r.ref !== undefined) ? [C.NEUTRAL, s.refLabel, C.MUTED, W.BODY] : null].filter(Boolean);
  let lx = A.left, ly = legY;
  leg.forEach(([col, lab, tc, wt]) => {
    const lw = estWidth(lab, T.CAPTION, wt === W.STRONG) + 16;
    if (lx > A.left && lx + 14 + lw > A.left + A.width) { lx = A.left; ly += 14; }   // tidak muat: baris berikutnya
    b.rect(lx, ly + 3, 10, 8, col);
    b.label(lab, lx + 14, ly, Math.min(lw, A.left + A.width - lx - 14), { align: 'START', color: tc, weight: wt });
    lx += 14 + lw + 6;
  });

  const capH = s.caption ? estLines(s.caption, T.CAPTION, A.width) * T.CAPTION * 1.4 + 6 : 0;
  const top = ly + 20, avail = A.top + A.height - capH - top;
  const rowH = Math.min(72, avail / rows.length);
  const labelW = 128, deltaW = 62, valW = 70;
  const x0 = A.left + labelW, barMax = A.width - labelW - deltaW - valW;
  rows.forEach((r, i) => {
    const y = top + i * rowH;
    if (i) b.line(A.left, y, A.left + A.width, y, C.DIVIDER, 0.75);
    // Label indikator (2 baris: nama tebal + satuan)
    b.text(r.label, A.left, y + rowH / 2 - 15, labelW - 8, 15, { size: T.BODY, weight: W.STRONG, color: C.INK, align: 'START', valign: 'BOTTOM', noGroup: true, nowrap: true });
    b.text(r.unit || ' ', A.left, y + rowH / 2 + 1, labelW - 8, 12, { size: T.CAPTION, color: C.MUTED, align: 'START', valign: 'TOP', noGroup: true, nowrap: true });
    const hasRef = r.ref !== null && r.ref !== undefined;
    const max = Math.max(Math.abs(r.cur), hasRef ? Math.abs(r.ref) : 0) || 1;
    const delta = hasRef && r.ref ? ((r.cur - r.ref) / Math.abs(r.ref)) * 100 : null;
    const good = delta === null || r.goodUp === null || r.goodUp === undefined || Math.abs(delta) < 1 ? null : (delta > 0) === r.goodUp;
    const curColor = r.cur < 0 ? C.DANGER : good === false ? C.DANGER : C.GREEN;
    const f = r.f || (v => fmt(v, 0));
    const refY = y + rowH / 2 - 13, curY = y + rowH / 2 + 1;
    if (hasRef) {
      const w = Math.max(2, barMax * Math.abs(r.ref) / max);
      b.rect(x0, refY, w, 10, C.NEUTRAL);
      b.label(f(r.ref), x0 + w + 4, refY - 2, valW, { align: 'START', color: C.MUTED });
    }
    const wc = Math.max(2, barMax * Math.abs(r.cur) / max);
    b.rect(x0, curY, wc, 13, curColor);
    b.label(f(r.cur), x0 + wc + 4, curY - 0.5, valW, { align: 'START', weight: W.HEAVY, color: curColor });
    // Selisih % (warna mengikuti arti baik/buruk, selalu disertai tanda panah)
    // Kenaikan dari pembanding yang sangat kecil (> 5 kali) ditulis "17×", bukan persen ribuan
    const dTxt = delta === null ? '–' : delta > 400 && r.ref > 0 ? `▲ ${fmt(r.cur / r.ref, 0)}×` : `${delta >= 0 ? '▲' : '▼'} ${fmt(Math.abs(delta), 0)}%`;
    b.text(dTxt, A.left + A.width - deltaW, y + rowH / 2 - 8, deltaW, 16, { size: T.BODY, weight: W.HEAVY,
      color: good === null ? C.INK : good ? C.GREEN : C.DANGER, align: 'END', valign: 'MIDDLE', noGroup: true, nowrap: true });
  });
  if (s.caption) b.text(s.caption, A.left, A.top + A.height - capH + 4, A.width, capH - 4, { size: T.CAPTION, color: C.MUTED, align: 'START', valign: 'TOP', lineSpacing: 125, noGroup: true });
}

/* ------------------------------------------------------------------------- */
/* Tombol tautan antar-slide (bisa diklik di mode presentasi & editor)        */
/* ------------------------------------------------------------------------- */

/**
 * Tombol pill: satu shape bersudut bulat berisi teks, dengan tautan ke slide lain (pageObjectId).
 * o.variant: 'primary' (hijau, teks putih) | 'secondary' (tint, garis border, teks hijau)
 */
SlideBatch.prototype.button = function (label, l, t, w, h, pageId, o) {
  o = o || {};
  const C = DECK_CONFIG.COLOR, W = DECK_CONFIG.WEIGHT;
  const primary = o.variant !== 'secondary';
  const id = this.id();
  this.req.push({ createShape: { objectId: id, shapeType: 'ROUND_RECTANGLE', elementProperties: this.props(l, t, w, h) } });
  const props = { shapeBackgroundFill: solid(primary ? C.GREEN : C.TINT), contentAlignment: 'MIDDLE',
    outline: primary ? { propertyState: 'NOT_RENDERED' } : { outlineFill: solid(C.BORDER), weight: PT(0.75), propertyState: 'RENDERED' } };
  let fields = 'shapeBackgroundFill.solidFill.color,contentAlignment,outline';
  if (pageId) { props.link = { pageObjectId: pageId }; fields += ',link'; }
  this.req.push({ updateShapeProperties: { objectId: id, shapeProperties: props, fields } });
  this.req.push({ insertText: { objectId: id, text: label } });
  this.req.push({ updateTextStyle: { objectId: id, textRange: { type: 'ALL' },
    style: { fontSize: PT(o.size || DECK_CONFIG.TYPE.PILL), foregroundColor: { opaqueColor: { rgbColor: hexToRgb(primary ? C.ON_GREEN : C.GREEN) } },
      weightedFontFamily: { fontFamily: DECK_CONFIG.FONT.BODY, weight: W.HEAVY } },
    fields: 'fontSize,foregroundColor,weightedFontFamily' } });
  this.req.push({ updateParagraphStyle: { objectId: id, textRange: { type: 'ALL' }, style: { alignment: o.align || 'CENTER' }, fields: 'alignment' } });
  this.texts = this.texts || [];
  this.texts.push({ id, txt: label, x: l, y: t, w: w - 14.4, h: h, size: o.size || DECK_CONFIG.TYPE.PILL, heavy: true, ls: 1, nowrap: true });
  return id;
};

/** Lebar tombol yang cukup untuk teksnya (+ padding & jarak dalam). */
function buttonWidth(label, size) { return estWidth(label, size || DECK_CONFIG.TYPE.PILL, true) + 22; }

/**
 * Slide ringkasan: label "DETAIL DI LAMPIRAN" + tombol ke setiap slide lampiran, di bawah kartu INSIGHT.
 * items: [{label, pageId}]; top: y mulai (di bawah kartu insight)
 */
function drawDetailButtons(b, items, top) {
  const C = DECK_CONFIG.COLOR, L = DECK_CONFIG.LAYOUT, T = DECK_CONFIG.TYPE, I = L.INSIGHT;
  if (!items.length) return;
  b.text('DETAIL DI LAMPIRAN', I.left, top, I.width, T.EYEBROW * 1.3, { size: T.EYEBROW, weight: DECK_CONFIG.WEIGHT.HEAVY, color: C.GREEN, align: 'START', valign: 'TOP', noGroup: true });
  let y = top + T.EYEBROW * 1.3 + 5;
  const h = 19, gap = 5.6;
  const rowsAvail = Math.max(1, Math.floor((L.BOTTOM - y + gap) / (h + gap)));
  const cols = items.length > rowsAvail ? 2 : 1;
  const w = (I.width - (cols - 1) * 5.6) / cols;
  items.forEach((it, i) => {
    const col = cols === 2 ? i % 2 : 0, row = cols === 2 ? Math.floor(i / 2) : i;
    const label = cols === 2 ? it.short : it.label;
    // label tetap satu baris: huruf diperkecil bila perlu (min. 7 pt)
    const size = Math.max(7, Math.min(T.PILL, T.PILL * (w - 16) / estWidth(label, T.PILL, true)));
    b.button(label, I.left + col * (w + 5.6), y + row * (h + gap), w, h, it.pageId, { variant: 'secondary', align: 'START', size });
  });
  const rowsUsed = cols === 2 ? Math.ceil(items.length / 2) : items.length;
  if (y + rowsUsed * (h + gap) - gap > L.BOTTOM + 1) RUN_WARNINGS.push('Tombol lampiran melebihi batas bawah slide; persingkat insight ringkasan.');
}

/** Slide lampiran: tombol kembali ke slide ringkasan & ke Daftar Lampiran (baris footer, tengah-kanan). */
function drawBackButtons(b, back, index) {
  const L = DECK_CONFIG.LAYOUT, T = DECK_CONFIG.TYPE;
  let x = L.RIGHT - 40;   // sisakan ruang untuk nomor halaman
  const y = L.FOOTER_TOP - 3, h = 16;
  [index, back].filter(Boolean).forEach(it => {
    const w = buttonWidth(it.label, T.CAPTION);
    x -= w + 6;
    b.button(it.label, x, y, w, h, it.pageId, { variant: it.primary ? 'primary' : 'secondary', size: T.CAPTION });
  });
}

/**
 * Daftar Lampiran: dua kolom; per tema satu label kecil, lalu baris tautan "A3  Luas panen ...... hlm 14".
 * groups: [{title, items:[{code, title, page, pageId}]}]
 * - Tombol kode selebar kode terpanjang (mis. "A22"), jadi kode dua digit tidak pernah terlipat.
 * - Tema tidak pernah dipotong di tengah; pembagian kolom dipilih yang paling seimbang.
 * - Tinggi baris menyesuaikan jumlah lampiran agar kolom tidak melewati footer (min. 15pt).
 */
function drawAppendixIndex(b, groups) {
  const C = DECK_CONFIG.COLOR, L = DECK_CONFIG.LAYOUT, T = DECK_CONFIG.TYPE, W = DECK_CONFIG.WEIGHT;
  const gs = groups.filter(g => g.items.length);
  if (!gs.length) return;
  const headH = 17, avail = L.BOTTOM - L.BODY_TOP;
  const colHeight = (arr, lh) => arr.reduce((a, g) => a + headH + g.items.length * lh, 0);

  // 1. Pembagian kolom paling seimbang tanpa memisah tema
  let best = { k: gs.length, h: Infinity };
  for (let k = 1; k <= gs.length; k++) {
    const h = Math.max(colHeight(gs.slice(0, k), 19), colHeight(gs.slice(k), 19));
    if (h < best.h) best = { k, h };
  }
  const cols = [gs.slice(0, best.k), gs.slice(best.k)];

  // 2. Tinggi baris: 19pt, diperkecil bila kolom terpanjang melewati footer (min. 15pt)
  const fitLine = cols.map(col => {
    const n = col.reduce((a, g) => a + g.items.length, 0);
    return n ? (avail - col.length * headH) / n : 19;
  });
  const lineH = Math.max(15, Math.min(19, Math.min.apply(null, fitLine)));
  if (Math.max(colHeight(cols[0], lineH), colHeight(cols[1], lineH)) > avail + 1) RUN_WARNINGS.push('Daftar lampiran terlalu panjang; sebagian baris melewati batas bawah.');

  // 3. Lebar tombol kode mengikuti kode terpanjang
  const codes = [].concat.apply([], gs.map(g => g.items.map(it => String(it.code))));
  const longest = codes.reduce((a, c) => (c.length > a.length ? c : a), '');
  const codeW = Math.max(30, buttonWidth(longest, T.CAPTION));
  const colW = (L.RIGHT - L.MARGIN - L.CARD_GAP) / 2, pageW = 44;

  cols.forEach((col, ci) => {
    const left = L.MARGIN + ci * (colW + L.CARD_GAP);
    let y = L.BODY_TOP;
    col.forEach(g => {
      const gId = b.text(g.title.toUpperCase(), left, y + 4, colW, T.EYEBROW * 1.3, { size: T.EYEBROW, weight: W.HEAVY, color: C.GREEN, align: 'START', valign: 'TOP', noGroup: true });
      // judul bagian dapat diklik ke slide ringkasan bagian itu
      if (g.pageId) b.req.push({ updateTextStyle: { objectId: gId, textRange: { type: 'ALL' }, style: { link: { pageObjectId: g.pageId }, underline: false, foregroundColor: { opaqueColor: { rgbColor: hexToRgb(C.GREEN) } } }, fields: 'link,underline,foregroundColor' } });
      y += headH;
      g.items.forEach(x => {
        b.card(left, y + 1, colW, lineH - 3, { fill: C.TINT, border: null });
        b.button(String(x.code), left + 4, y + 3, codeW, lineH - 7, x.pageId, { size: T.CAPTION });
        const tx = left + 4 + codeW + 8;
        const tId = b.text(x.title, tx, y + 1, colW - (tx - left) - pageW - 8, lineH - 3, { size: T.BODY, weight: W.STRONG, color: C.INK, align: 'START', valign: 'MIDDLE', noGroup: true, nowrap: true });
        b.req.push({ updateTextStyle: { objectId: tId, textRange: { type: 'ALL' }, style: { link: { pageObjectId: x.pageId }, underline: false, foregroundColor: { opaqueColor: { rgbColor: hexToRgb(C.INK) } } }, fields: 'link,underline,foregroundColor' } });
        b.text(`hlm ${x.page}`, left + colW - pageW - 6, y + 1, pageW, lineH - 3, { size: T.CAPTION, color: C.MUTED, align: 'END', valign: 'MIDDLE', noGroup: true, nowrap: true });
        y += lineH;
      });
    });
  });
}

/* ------------------------------------------------------------------------- */
/* Agenda & Tujuan Pertemuan (slide 2)                                        */
/* ------------------------------------------------------------------------- */

/**
 * Kiri: kartu agenda bernomor (judul, deskripsi satu baris, durasi; judul dapat diklik ke slide terkait).
 * Kanan: kartu "Hasil yang dituju" (kuning lembut) berisi keputusan yang harus dihasilkan pertemuan + durasi total.
 * items: [{title, desc, minutes, pageId}]; outcomes: [string]
 */
function drawAgenda(b, items, outcomes) {
  const C = DECK_CONFIG.COLOR, L = DECK_CONFIG.LAYOUT, T = DECK_CONFIG.TYPE, W = DECK_CONFIG.WEIGHT;
  const A = L.CONTENT, I = L.INSIGHT;
  const list = (items || []).slice(0, 6);
  if (!list.length) return;
  const gap = L.ROW_GAP, top0 = L.BODY_TOP, avail = L.BOTTOM - top0;
  const rowH = Math.min(62, (avail - gap * (list.length - 1)) / list.length);
  const P = 11.25, d = 27, minW = 44;
  const textX = P + d + 9, textW = A.width - textX - minW - P;
  list.forEach((it, i) => {
    const top = top0 + i * (rowH + gap), cy = top + rowH / 2, left = A.left;
    b.card(left, top, A.width, rowH);
    b.rect(left + P, cy - d / 2, d, d, C.GREEN, 'ELLIPSE', true);
    b.text(String(i + 1), left + P + d / 2 - 16, cy - d / 2, 32, d, { weight: W.HEAVY, size: T.TOC_TITLE, color: C.ON_GREEN, noGroup: true, nowrap: true });
    const tH = T.CARD_TITLE * 1.25;
    // Deskripsi satu baris: huruf diperkecil bila perlu, lalu dipotong dengan "…" bila tetap tidak muat
    let dSize = T.BODY, desc = it.desc || '';
    while (desc && dSize > T.CAPTION && estWidth(desc, dSize) > textW) dSize -= 0.5;
    if (desc && estWidth(desc, dSize) > textW) desc = desc.slice(0, Math.max(10, Math.floor(textW / (dSize * DECK_CONFIG.CHAR_W.BODY)) - 1)).replace(/\s+\S*$/, '') + '…';
    const dLines = desc ? 1 : 0, dH = dLines * dSize * 1.35;
    const bh = tH + (dH ? 2 + dH : 0);
    if (estWidth(it.title, T.CARD_TITLE, true) > textW) RUN_WARNINGS.push(`Agenda "${it.title}" terlalu panjang untuk satu baris.`);
    if (bh + 10 > rowH) RUN_WARNINGS.push(`Deskripsi agenda "${it.title}" terlalu panjang; persingkat menjadi satu baris.`);
    const tId = b.text(it.title, left + textX, cy - bh / 2, textW, tH, { weight: W.HEAVY, size: T.CARD_TITLE, color: C.INK, align: 'START', valign: 'TOP', noGroup: true, nowrap: true });
    if (it.pageId) b.req.push({ updateTextStyle: { objectId: tId, textRange: { type: 'ALL' },
      style: { link: { pageObjectId: it.pageId }, underline: false, foregroundColor: { opaqueColor: { rgbColor: hexToRgb(C.INK) } } },
      fields: 'link,underline,foregroundColor' } });
    if (desc) b.text(desc, left + textX, cy - bh / 2 + tH + 2, textW, dH, { size: dSize, color: C.MUTED, align: 'START', valign: 'TOP', lineSpacing: 120, noGroup: true, nowrap: true });
    if (it.minutes) b.text(`${it.minutes} mnt`, left + A.width - P - minW, cy - 8, minW, 16, { size: T.CAPTION, weight: W.HEAVY, color: C.INK, align: 'END', valign: 'MIDDLE', noGroup: true, nowrap: true });
  });

  // Hasil yang dituju: keputusan yang harus disepakati di akhir pertemuan
  const oc = (outcomes || []).filter(Boolean).slice(0, 4);
  if (!oc.length) return;
  const total = list.reduce((a, it) => a + (Number(it.minutes) || 0), 0);
  const numW = 14, innerW = I.width - 2 * I.padX - numW;
  const labelH = T.EYEBROW * 1.3 + 6.75, itemGap = 6.75, totalH = total ? 9 + T.CAPTION * 1.4 : 0;
  // Ukuran huruf diperkecil bertahap sampai semua hasil yang dituju muat di kartu
  let fs = T.BODY, lines, need;
  const measure = () => { lines = oc.map(o => estLines(o, fs, innerW)); need = I.padTop + labelH + lines.reduce((a, n) => a + n * fs * 1.45, 0) + itemGap * (oc.length - 1) + totalH + I.padBottom; };
  measure();
  while (need > avail && fs > T.CAPTION) { fs -= 0.5; measure(); }
  if (need > avail) RUN_WARNINGS.push('Kartu "Hasil yang dituju" terlalu panjang; persingkat hasil yang dituju.');
  b.card(I.left, top0, I.width, Math.min(avail, need), { fill: C.YELLOW_TINT || '#fff8d6', border: C.YELLOW });
  b.text('HASIL YANG DITUJU', I.left + I.padX, top0 + I.padTop, I.width - 2 * I.padX, T.EYEBROW * 1.3, { size: T.EYEBROW, weight: W.HEAVY, color: C.GREEN, align: 'START', valign: 'TOP', noGroup: true });
  let y = top0 + I.padTop + labelH;
  oc.forEach((o, i) => {
    const h = lines[i] * fs * 1.45;
    b.text(`${i + 1}.`, I.left + I.padX, y, numW, fs * 1.45, { size: fs, weight: W.HEAVY, color: C.INK, align: 'START', valign: 'TOP', noGroup: true, nowrap: true });
    b.text(o, I.left + I.padX + numW, y, innerW, h, { size: fs, color: C.INK, align: 'START', valign: 'TOP', lineSpacing: 135, noGroup: true });
    y += h + itemGap;
  });
  if (total) b.text(`Durasi total ${total} menit`, I.left + I.padX, y - itemGap + 9, I.width - 2 * I.padX, T.CAPTION * 1.4, { size: T.CAPTION, weight: W.STRONG, color: C.MUTED, align: 'START', valign: 'TOP', noGroup: true, nowrap: true });
}
