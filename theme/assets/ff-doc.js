/* ff-doc.js: one answer on the owner's own PDF (a waiver, a certificate), filled in on this device.
     FF.doc.download(doc)            fill and save. doc = Documents.for_filling: {url, name, title, lang, blocks, answers, extra, map}
     FF.doc.fill(doc)                -> Promise Uint8Array
     FF.doc.textOf(file)             -> Promise text of the PDF (for the safety check before an upload)
     FF.doc.place(host, doc, S, save)   the editor: which answer goes where. S = {blocks}; save(map)
   Two ways in: the PDF's own form fields (map.fields), or places on the page (map.marks: x, y, w as parts of the page).
   The filled document is a new file made of flat pages: no fields, no scripts. pdf-lib + fontkit (MIT), IBM Plex Sans (OFL,
   so accents print) and pdf.js (Apache 2.0, only to show the pages) come from this app's own files, loaded when needed. */
(function () {
  'use strict';
  var FF = window.FF, esc = UI.esc, got = {};
  function asset(name) { return new URL('_/theme/' + name, location.href.split('#')[0]).href; }
  function script(name) { return got[name] = got[name] || new Promise(function (ok, no) { var s = document.createElement('script'); s.src = asset(name); s.onload = ok; s.onerror = function () { delete got[name]; no(new Error('The PDF tools didn\'t load. Check your connection.')); }; document.head.appendChild(s); }); }
  function bytes(url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error('The document didn\'t load.'); return r.arrayBuffer(); }); }
  function lib() { return Promise.all([script('pdf-lib.min.js'), script('pdf-fontkit.min.js')]); }
  function viewer() {
    return got.viewer = got.viewer || import(asset('pdfjs.min.js')).then(function (m) { m.GlobalWorkerOptions.workerSrc = asset('pdfjs-worker.min.js'); return m; }).catch(function (e) { delete got.viewer; throw e; });
  }
  function open(data) { return viewer().then(function (m) { return m.getDocument({ data: data, isEvalSupported: false, enableXfa: false }).promise; }); }

  /* what an answer looks like on paper: {text, small, image, tick} */
  function printed(doc, q) {
    var t = FF.T[doc.lang] || FF.T.en, day = function (iso) { return iso ? new Date(iso).toLocaleDateString(doc.lang || 'en', { day: 'numeric', month: 'long', year: 'numeric' }) : ''; };
    if (q === '_sent' || q === '_decided') return { text: day((doc.extra || {})[q]) };
    if (q === '_ref') return { text: (doc.extra || {})._ref || '' };
    var b = doc.blocks.filter(function (x) { return x.id === q; })[0], v = b && doc.answers[q];
    if (!b || FF.isEmpty(v)) return { text: '' };
    if (b.type === 'signature') return v.kind === 'draw' ? { text: '', image: v.data } : { text: v.name, small: FF.say(t, 'typedName') };
    if (b.type === 'consent') return { text: 'X', tick: true };
    if (b.type === 'date') return { text: day(v + 'T12:00:00') };
    if (b.type === 'session') { var o = b.options.filter(function (x) { return x.id === v; })[0] || {}; return { text: [o.label, FF.sessionWhen(o, doc.lang), o.place].filter(Boolean).join(', ') }; }
    return { text: FF.display(b, v, t), tick: v === 'yes' };
  }
  function clean(s, font) {   // letters the font doesn't have (an emoji) are left out instead of printed as boxes
    return Array.from(String(s || '')).filter(function (c) { return c === '\n' || font.getCharacterSet().indexOf(c.codePointAt(0)) >= 0; }).join('');
  }
  function lines(text, font, size, width) {
    var out = [];
    text.split('\n').forEach(function (par) {
      var line = '';
      par.split(' ').forEach(function (word) {
        var next = line ? line + ' ' + word : word;
        if (line && font.widthOfTextAtSize(next, size) > width) { out.push(line); line = word; } else line = next;
      });
      out.push(line);
    });
    return out;
  }
  async function fill(doc) {
    var data = await Promise.all([bytes(doc.url), lib(), bytes(asset('plex-sans.ttf'))]), P = window.PDFLib;
    var pdf = await P.PDFDocument.load(data[0], { updateMetadata: false });
    pdf.registerFontkit(window.fontkit);
    var font = await pdf.embedFont(data[2], { subset: false }), map = doc.map || {}, names = Object.keys(map.fields || {});
    if (names.length) {
      var form = pdf.getForm();
      names.forEach(function (name) {
        var f = form.getFieldMaybe(name), p = printed(doc, map.fields[name]), text = clean(p.text, font);
        if (!f) return;
        try {
          if (f instanceof P.PDFTextField) { if (f.getMaxLength() && text.length > f.getMaxLength()) text = text.slice(0, f.getMaxLength()); f.setText(text);
            var r = f.acroField.getWidgets()[0].getRectangle(), size = f.isMultiline() ? 10 : Math.max(6, Math.min(12, r.height * 0.52, 12 * (r.width - 6) / Math.max(1, font.widthOfTextAtSize(text, 12))));
            if (!f.acroField.getDefaultAppearance()) f.acroField.setDefaultAppearance('/Helv 10 Tf 0 g');
            f.setFontSize(size); f.updateAppearances(font); }
          else if (f instanceof P.PDFCheckBox) { if (p.tick) f.check(); else f.uncheck(); }
          else if (f.getOptions) { var hit = f.getOptions().filter(function (o) { return o.trim().toLowerCase() === text.trim().toLowerCase(); })[0]; if (hit) f.select(hit); }
        } catch (e) { console.warn('field ' + name + ': ' + e.message); }
      });
      try { form.updateFieldAppearances(font); form.flatten({ updateFieldAppearances: false }); } catch (e) { console.warn('flatten: ' + e.message); }
    }
    var pages = pdf.getPages();
    for (var i = 0; i < (map.marks || []).length; i++) {
      var m = map.marks[i], page = pages[m.page], p = printed(doc, m.q); if (!page) continue;
      var box = page.getCropBox(), turn = ((page.getRotation().angle % 360) + 360) % 360, side = turn === 90 || turn === 270, W = side ? box.height : box.width, H = side ? box.width : box.height;
      var at = function (x, y) {   // from what people see (x right, y down) to the page's own corner
        if (turn === 90) return { x: box.x + y, y: box.y + x };
        if (turn === 180) return { x: box.x + W - x, y: box.y + y };
        if (turn === 270) return { x: box.x + H - y, y: box.y + W - x };
        return { x: box.x + x, y: box.y + H - y };
      };
      var x = m.x * W, y = m.y * H, w = m.w * W, rot = P.degrees(turn);
      if (p.image) {
        var img = await pdf.embedPng(p.image), h = w * img.height / img.width, spot = at(x, y + h);
        page.drawImage(img, { x: spot.x, y: spot.y, width: w, height: h, rotate: rot }); continue;
      }
      lines(clean(p.text, font), font, m.size, w).forEach(function (line, k) { var s = at(x, y + m.size * (0.95 + 1.25 * k)); page.drawText(line, { x: s.x, y: s.y, size: m.size, font: font, rotate: rot }); });
      if (p.small) { var s2 = at(x, y + m.size * 0.95 + 9); page.drawText('(' + clean(p.small, font) + ')', { x: s2.x, y: s2.y, size: 7, font: font, rotate: rot }); }
    }
    var out = await P.PDFDocument.create();
    (await out.copyPages(await P.PDFDocument.load(await pdf.save()), pages.map(function (_, k) { return k; }))).forEach(function (p) { out.addPage(p); });
    out.setTitle(doc.title || doc.name || 'Document'); out.setProducer('Fillfox');
    return out.save();
  }
  function download(doc) {
    return fill(doc).then(function (raw) { FF.download(String(doc.name || 'document.pdf').replace(/\.pdf$/i, '') + '-' + ((doc.extra || {})._ref || 'filled') + '.pdf', raw, 'application/pdf'); });
  }
  function textOf(file) {
    return file.arrayBuffer().then(open).then(async function (pdf) {
      var out = '';
      for (var i = 1; i <= Math.min(pdf.numPages, 30); i++) {
        var page = await pdf.getPage(i), c = await page.getTextContent();
        out += c.items.map(function (x) { return x.str; }).join(' ') + '\n';
        (await page.getAnnotations()).forEach(function (a) { out += [a.fieldName, a.alternativeText].filter(Boolean).join(' ') + '\n'; });
      }
      pdf.destroy(); return out;
    });
  }

  /* a PDF's pages as pictures (a paper form that was scanned: ff-paper.js reads them on this device) */
  function pictures(file, max) {
    return file.arrayBuffer().then(open).then(async function (pdf) {
      var out = [];
      for (var i = 1; i <= Math.min(pdf.numPages, max || 4); i++) {
        var page = await pdf.getPage(i), v0 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: 1700 / v0.width }), cv = document.createElement('canvas');
        cv.width = vp.width; cv.height = vp.height; await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
        out.push(await new Promise(function (ok) { cv.toBlob(ok, 'image/png'); }));
      }
      pdf.destroy(); return out;
    });
  }

  /* ---------------- the editor: answers onto the page */
  var EXTRA = [['_sent', 'Date the answer was sent'], ['_ref', 'Reference number'], ['_decided', 'Date it was accepted']];
  function place(host, doc, S, save) {
    var map = JSON.parse(JSON.stringify(doc.map || {})), sel = null, dead = false, fields = [];
    map.fields = map.fields || {}; map.marks = map.marks || [];
    var qs = S.blocks.filter(function (b) { return FF.isAsked(b) || b.type === 'calc'; }).filter(function (b) { return b.type !== 'file' && b.type !== 'payment'; }).map(function (b) { return [b.id, b.label || b.key]; }).concat(EXTRA);
    var name = function (q) { var x = qs.filter(function (y) { return y[0] === q; })[0]; return x ? x[1] : 'Deleted question'; };
    var pick = function (attrs, value, none) { return '<select ' + attrs + '><option value="">' + none + '</option>' + qs.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === value ? ' selected' : '') + '>' + esc(x[1].slice(0, 70)) + '</option>'; }).join('') + '</select>'; };
    host.innerHTML = '<p class="muted">Opening the PDF…</p>';
    function tell() { save(map); }
    function drawMarks() {
      host.querySelectorAll('.dc-page').forEach(function (pg) {
        var k = +pg.getAttribute('data-p'), layer = pg.querySelector('.dc-marks'), scale = pg.clientWidth / (+pg.getAttribute('data-w') || 1);
        layer.innerHTML = map.marks.map(function (m, i) {
          return m.page !== k ? '' : '<button type="button" class="dc-mark' + (sel === i ? ' on' : '') + '" data-m="' + i + '" style="left:' + m.x * 100 + '%;top:' + m.y * 100 + '%;width:' + m.w * 100 + '%;font-size:' + Math.max(7, m.size * scale) + 'px" aria-label="' + esc(name(m.q)) + '. Arrow keys move it, Delete removes it.">' + esc(name(m.q)) + '</button>';
        }).join('');
      });
      var side = host.querySelector('.dc-sel'), m = map.marks[sel];
      side.innerHTML = m ? '<label class="ed-field"><span>Answer</span>' + pick('data-ms="q"', m.q, 'Choose…') + '</label><div class="dc-two"><label class="ed-field"><span>Text size</span><input type="number" min="6" max="48" data-ms="size" value="' + m.size + '"></label>' +
        '<label class="ed-field"><span>Width in %</span><input type="number" min="3" max="100" data-ms="w" value="' + Math.round(m.w * 100) + '"></label></div><button type="button" class="ui-btn sm danger" data-md>' + UI.icon('trash') + 'Remove from the page</button>'
        : '<p class="muted small">Click a spot on the page to put an answer there. Drag it, or use the arrow keys, to move it.</p>';
    }
    (async function () {
      var pdf = await open(await bytes(doc.url)); if (dead) return;
      var n = Math.min(pdf.numPages, 20), seen = {};
      host.innerHTML = '<div class="dc"><div class="dc-pages"></div><div class="dc-side"><div class="dc-sel"></div><div class="dc-fields"></div></div></div>';
      var pages = host.querySelector('.dc-pages');
      for (var i = 0; i < n; i++) {
        var page = await pdf.getPage(i + 1), v0 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: 1400 / v0.width }), el = document.createElement('div'), cv = document.createElement('canvas');
        el.className = 'dc-page'; el.setAttribute('data-p', i); el.setAttribute('data-w', v0.width);
        cv.width = vp.width; cv.height = vp.height; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Page ' + (i + 1) + ' of ' + n);
        el.appendChild(cv); el.insertAdjacentHTML('beforeend', '<div class="dc-marks"></div>'); pages.appendChild(el);
        await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise; if (dead) return;
        (await page.getAnnotations()).forEach(function (a) { if (a.subtype === 'Widget' && a.fieldName && ['Tx', 'Btn', 'Ch'].indexOf(a.fieldType) >= 0 && !a.pushButton && !seen[a.fieldName]) { seen[a.fieldName] = 1; fields.push(a.fieldName); } });
      }
      if (fields.length) {
        host.querySelector('.dc-fields').innerHTML = '<h4>This PDF has ' + UI.plural(fields.length, 'form field') + '</h4><p class="muted small">Pick the answer that goes into each one.</p>' +
          fields.slice(0, 120).map(function (f) { return '<label class="ed-field"><span>' + esc(f) + '</span>' + pick('data-mf="' + esc(f) + '"', map.fields[f], 'Leave empty') + '</label>'; }).join('');
      }
      drawMarks();
    })().catch(function (e) { if (!dead) host.innerHTML = '<p class="ui-err">' + esc(e.message || 'This PDF can\'t be shown.') + '</p>'; });

    var drag = null, moved = false;
    function clamp(m) { m.x = Math.max(0, Math.min(1 - 0.02, m.x)); m.y = Math.max(0, Math.min(0.99, m.y)); m.w = Math.max(0.03, Math.min(1 - m.x, m.w)); }
    function down(e) { var b = e.target.closest('.dc-mark'); if (!b) return; var i = +b.getAttribute('data-m'), r = b.closest('.dc-page').getBoundingClientRect(); drag = { i: i, r: r, dx: e.clientX - r.left - map.marks[i].x * r.width, dy: e.clientY - r.top - map.marks[i].y * r.height }; moved = false; }
    function move(e) { if (!drag) return; e.preventDefault(); var m = map.marks[drag.i]; m.x = (e.clientX - drag.r.left - drag.dx) / drag.r.width; m.y = (e.clientY - drag.r.top - drag.dy) / drag.r.height; clamp(m); moved = true; var el = host.querySelector('[data-m="' + drag.i + '"]'); if (el) { el.style.left = m.x * 100 + '%'; el.style.top = m.y * 100 + '%'; } }
    function up() { if (drag && moved) { sel = drag.i; drawMarks(); tell(); } drag = null; }
    function click(e) {
      if (e.target.closest('[data-md]')) { map.marks.splice(sel, 1); sel = null; drawMarks(); tell(); return; }
      var b = e.target.closest('.dc-mark');
      if (b) { sel = +b.getAttribute('data-m'); drawMarks(); var again = host.querySelector('[data-m="' + sel + '"]'); if (again) again.focus({ preventScroll: true }); return; }
      var pg = e.target.closest('.dc-page'); if (!pg || moved) { moved = false; return; }
      var r = pg.getBoundingClientRect(), used = map.marks.map(function (m) { return m.q; }), q = (qs.filter(function (x) { return used.indexOf(x[0]) < 0; })[0] || qs[0])[0];
      var m = { id: FF.uid(6), q: q, page: +pg.getAttribute('data-p'), x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, w: 0.35, size: 11 };
      clamp(m); map.marks.push(m); sel = map.marks.length - 1; drawMarks(); tell(); var s = host.querySelector('[data-ms=q]'); if (s) s.focus({ preventScroll: true });
    }
    function input(e) {
      var a = e.target.getAttribute('data-ms'), f = e.target.getAttribute('data-mf'); if (e.type !== 'change' || (a == null && f == null)) return;
      e.stopPropagation();
      if (f != null) { if (e.target.value) map.fields[f] = e.target.value; else delete map.fields[f]; tell(); return; }
      var m = map.marks[sel]; if (!m) return;
      if (a === 'q') { if (e.target.value) m.q = e.target.value; } else m[a] = a === 'w' ? (+e.target.value || 35) / 100 : Math.max(6, Math.min(48, +e.target.value || 11));
      clamp(m); drawMarks(); tell();
    }
    function key(e) {
      var b = e.target.closest('.dc-mark'); if (!b) return;
      var i = +b.getAttribute('data-m'), m = map.marks[i], st = e.shiftKey ? 0.02 : 0.004, d = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); map.marks.splice(i, 1); sel = null; drawMarks(); tell(); return; }
      if (!d) return;
      e.preventDefault(); m.x += d[0]; m.y += d[1]; clamp(m); sel = i; drawMarks(); tell(); var again = host.querySelector('[data-m="' + i + '"]'); if (again) again.focus({ preventScroll: true });
    }
    host.addEventListener('pointerdown', down); window.addEventListener('pointermove', move, { passive: false }); window.addEventListener('pointerup', up);
    host.addEventListener('click', click); host.addEventListener('change', input); host.addEventListener('keydown', key);
    return { map: function () { return map; }, destroy: function () { dead = true; window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); } };
  }
  FF.doc = { fill: fill, download: download, textOf: textOf, pictures: pictures, place: place };
})();
