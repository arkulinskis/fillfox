/* ff-paper.js: a photo of a paper form becomes a draft beside the picture (#paper).
     FF.paper.mount(host, save)     save(title, blocks, settings, button) makes the draft (Pages/Paper)
     FF.paper.parse(text)           the letters -> {title, lang, items}; tested without a photo
   The letters are read on this device (ff-ocr.js); the picture is never sent and never kept. The reader guesses, so everything
   it found can be changed here first, and what it isn't sure about is marked. A line that asks for a password, a card number
   and the like is left out. The result is always a draft: nothing is published. */
(function () {
  'use strict';
  var FF = window.FF, esc = UI.esc;
  var BOX = '(?:[\\[({] ?[\\]|1lIJjLiO0oQDdU3]{0,2} ?[\\])}]?|[□☐☑☒○◯❑❏▢■●◻⬜])(?=\\s)', LOOSE = '(?:[OI0]{1,2}\\]|[O0QDCU©®¢]{1,2}\\)?|[FL]?O|LJ|LI|L\\]|I\\]|\\|_\\||[Ll]_[jJ|])';
  var KNOWN = /\b(name|surname|address|city|town|province|postal|zip|code|email|phone|date|age|signature|comments?|allerg(y|ies)|school|grade|emergency|parent|guardian|birth|nom|pr[eé]nom|adresse|ville|courriel|t[eé]l[eé]phone|naissance|[aâ]ge|[eé]cole|urgence|commentaires?|tuteur|remarques?|personne|heures?|occupation|organi[sz]ation|company|entreprise)\b/i;
  var FR = /\b(nom|pr[eé]nom|adresse|ville|courriel|t[eé]l[eé]phone|naissance|votre|vos|vous|oui|non|avez|veuillez|cochez|activit[eé]s?|je|les|des|une|enfant|parents?|dates?|formulaire|inscription)\b/gi, EN = /\b(name|address|city|email|phone|birth|your|you|yes|no|have|please|check|activity|activities|i|the|of|a|child|form|registration|which|what)\b/gi;
  function tidy(s) { return s.replace(/␣/g, ' ').replace(/^[\s|'’`"~.,;:*•·»«\-–—_=]+/, '').replace(/[\s|'’`"~,;:\-–—_=«»]+$/, '').replace(/\s{2,}/g, ' ').trim(); }
  /* scraps from shadows and folds: hardly any real word in it */
  function junk(s) {
    var w = s.replace(/[^\p{L}\d\s'’-]/gu, ' ').trim().split(/\s+/).filter(Boolean), good = w.filter(function (x) { return /^['’\p{L}-]{3,}$/u.test(x) && /[aeiouyàâéèêëîïôùûü]/i.test(x) && !/(.)\1\1/.test(x) && (x === x.toLowerCase() || /^.[\p{Ll}'’-]+$/u.test(x) || w.length < 3); }).length;
    return !KNOWN.test(s) && good * 2 < w.length;
  }
  function letters(s) { return (s.match(/\p{L}/gu) || []).length; }

  function parse(text) {
    var fr = (text.match(FR) || []).length, en = (text.match(EN) || []).length, lang = fr > en ? 'fr' : 'en', items = [], title = '', last = null;
    var rows = String(text || '').split(/\r?\n/).map(function (l) { return l.replace(/(?:[_=~—–\-]\s?){3,}|(?:[.…·]\s?){4,}|…+|_{2,}/g, ' ␣ ').replace(/\s+/g, ' ').trim()
      .replace(/^\| (?=(?:agree|consent|authorize)\b)/, 'I ').replace(/^[^\p{L}\d\[({□☐☑☒○◯❑❏▢■●◻⬜©®¢|*␣]+/u, '').replace(/^(?:\d{1,2}[.)] ?|[2-9£ËaBEFGHJKMNPRSTVWXYZ|] )(?=\p{Lu}\p{Ll})/u, '').replace(/\[[a-zA-Z]?(?=\p{Lu}\p{Ll})/gu, '[] ').replace(/^(.*\[.*)$/u, function (l) { return l.replace(/ O(?=\p{Lu}\p{Ll})/gu, ' [] '); }).replace(/(?:^|\s)\| (?=(?:agree|consent|authorize|give)\b)/, ' I ')
      .replace(/^(.*(?:\[J?\]?|□|☐) .*|.*[?:] ?\(\p{L}+ \[.*)$/u, function (l) { return l.replace(/ \((?=\p{L}+(?: |$)(?!.*\)))/u, ' [] '); }); }).filter(Boolean);
    var loose = function (l) { return l && new RegExp('^' + LOOSE + ' (?=\\p{L}[\\p{L} ])', 'u').test(l) && !/␣|:/.test(l); };
    function push(label, o) {
      var req = /\*/.test(label); label = tidy(label.replace(/\*/g, '')).slice(0, 300); if (letters(label) < 2) return null;
      var it = Object.assign({ type: 'short', label: label, options: [], required: req, unsure: false, on: true, why: '' }, o);
      if (!o || !o.type) { var g = FF.guess(label + (/\?$/.test(label) ? '' : ' '), []); it.type = g ? g.type : 'short'; if (it.type === 'heading' || it.type === 'page' || it.type === 'text' || FF.hasOptions(it)) it.type = 'short'; }
      if (letters(label) / label.length < 0.6 || /[|\\{}<>~¢©®§]/.test(label)) it.unsure = true;
      items.push(it); last = it; return it;
    }
    function options(it, list) {
      list = list.map(tidy).filter(function (x) { return letters(x) || /\d/.test(x); }); if (!list.length) return;
      if (!FF.hasOptions(it) && it.type !== 'yesno') it.type = /all that apply|select all|check all|tout ce qui|toutes? les?|plusieurs/i.test(it.label) ? 'multi' : 'choice';
      it.options = it.options.concat(list).slice(0, 60);
      var low = it.options.map(function (x) { return x.toLowerCase(); });
      it.type = low.length === 2 && ((low[0] === 'yes' && low[1] === 'no') || (low[0] === 'oui' && low[1] === 'non')) ? 'yesno' : it.type === 'yesno' ? 'choice' : it.type;
    }
    rows.forEach(function (l, i) {
      if (letters(l) < 2) { if (/␣/.test(l) && last && last.type === 'short' && i && !/[:␣]/.test(rows[i - 1].replace(/[:␣\s]+$/, ''))) last.type = 'long'; return; }
      if (letters(l) > 1 && junk(l) && !new RegExp('^' + BOX, 'u').test(l) && !/[:?]/.test(l) && !loose(l)) return;
      // tick boxes: "Size: [ ] S [ ] M", or one per line; drawn boxes are often read as O, D or 0
      var re = new RegExp('(?:^|\\s)(?:' + BOX + '\\s*(?=[\\p{L}\\d|])|' + LOOSE + ' (?=\\p{L}[\\p{L} ]))', 'gu'), hits = new RegExp('(?:^|\\s)' + BOX, 'u').test(l) ? l.match(re) || [] : [];
      if (!hits.length) {
        var re2 = new RegExp('(?:^|\\s)' + LOOSE + ' (?=\\p{L}[\\p{L} ])', 'gu'), h2 = l.match(re2) || [];
        if (!/␣/.test(l) && (h2.length >= 2 || (h2.length === 1 && loose(l) && (loose(rows[i + 1]) || loose(rows[i - 1]) || (last && last.options.length))))) { re = re2; hits = h2; }
      }
      if (hits.length) {
        var parts = l.split(re), head = tidy(parts.shift() || '');
        if (letters(head) >= 2) { if (last && last.options.length && hits.length === 1 && !/[:?]$/.test(head)) options(last, [head].concat(parts)); else { push(head, { type: 'choice' }); if (last) options(last, parts); } return; }
        if (hits.length === 1 && parts[0] && (parts[0].split(' ').length > 6 || /j[’']autorise|i agree|i consent|j[’']accepte|je consens|i give permission/i.test(parts[0]))) { push(parts[0], { type: 'consent' }); return; }
        if (last && (last.options.length || last === items[items.length - 1])) { if (last.type === 'heading' || last.type === 'text') last.type = 'choice'; options(last, parts); return; }
        return;
      }
      if (/^(?:.{2,60}?)[:␣]\s*$|␣/.test(l) || (l.match(/:/g) || []).length > 1) {      // blanks to write on: one question per blank
        var pieces = l.split(/\s*(?::\s*␣+|␣+|:\s+(?=\p{L}[^:]*:)|:\s*$)(?:\s*␣)*\s*/u).filter(function (x) { return letters(x) >= 2; });
        pieces = pieces.filter(function (x, k) { return !k || KNOWN.test(x) || !junk(x); });
        pieces.forEach(function (p) { push(p); }); return;
      }
      if (/\?\s*(\([^)]*\))?\s*\*?$/.test(l) || /:$/.test(l)) { push(l); return; }
      if (/\b(j[’']autorise|j[’']accepte|je consens|i agree|i consent|i give permission|i authorize)\b/i.test(l)) { push(l, { type: 'consent' }); return; }
      if (!title && !items.length && l.split(' ').length <= 10) { title = tidy(l).slice(0, 160); return; }
      var colon = l.match(/^([^:]{2,60}):\s*(.+)$/); if (colon && KNOWN.test(colon[1])) { push(colon[1]); last.unsure = true; return; }
      if (l.split(' ').length > 6) { if (last && last.type === 'text' && items[items.length - 1] === last) last.label = (last.label + ' ' + tidy(l)).slice(0, 1200); else push(l, { type: 'text' }); return; }
      var cut = l.match(/^([^.]{3,40})\. (.+)$/); if (cut && KNOWN.test(cut[1]) && junk(cut[2])) { push(cut[1]); if (last) last.unsure = true; return; }
      if (KNOWN.test(l) || /\*$/.test(l)) { push(l, {}); return; }
      push(l, { type: 'heading', unsure: true });
    });
    items.forEach(function (it) { it.id = FF.uid(6); var bad = FF.sensitive([it.label].concat(it.options).join(' ')); if (bad) { it.on = false; it.why = bad; } });
    return { title: title, lang: lang, items: items };
  }
  function toBlocks(items) {
    var out = [];
    items.forEach(function (it) {
      if (!it.on || !it.label.trim() || FF.sensitive([it.label].concat(it.options).join(' '))) return;
      var b = FF.newBlock(it.type, it.label.trim(), out);
      if (FF.isInput(b)) b.required = !!it.required;
      if (FF.hasOptions(b)) { var o = it.options.filter(Boolean); if (o.length) b.options = o.map(function (x) { return { id: FF.uid(6), label: x.slice(0, 200) }; }); }
      if (it.type === 'consent') b.props.check = true;
      out.push(b);
    });
    return out;
  }

  var KINDS = ['short', 'long', 'email', 'phone', 'number', 'date', 'time', 'choice', 'multi', 'dropdown', 'yesno', 'signature', 'consent', 'file', 'heading', 'text'];
  function mount(host, save) {
    var pics = [], D = null, dead = false, busy = '', run = 0;
    function drop() { pics.forEach(function (p) { URL.revokeObjectURL(p); }); pics = []; }
    function row(it, i) {
      var opt = ['choice', 'multi', 'dropdown'].indexOf(it.type) >= 0, asked = it.type !== 'heading' && it.type !== 'text';
      return '<li class="pp-it' + (it.on ? '' : ' off') + (it.unsure && it.on ? ' unsure' : '') + '" data-i="' + i + '">' +
        (it.why ? '<p class="pp-why">' + UI.icon('shield') + 'Left out: it asks for ' + esc(it.why) + '. Fillfox forms can\'t.</p>' : it.unsure && it.on ? '<p class="pp-why">' + UI.icon('info') + 'Not sure: compare it with the picture.</p>' : '') +
        '<div class="pp-top"><textarea rows="1" data-p="label" maxlength="600" aria-label="Text of line ' + (i + 1) + '">' + esc(it.label) + '</textarea><button type="button" class="ui-btn ghost icon" data-x aria-label="' + (it.on ? 'Leave out' : 'Put back') + '">' + UI.icon(it.on ? 'x' : 'plus') + '</button></div>' +
        (it.on ? '<div class="ui-row"><select data-p="type" aria-label="Kind of line">' + KINDS.map(function (k) { return '<option value="' + k + '"' + (k === it.type ? ' selected' : '') + '>' + esc(FF.TYPES[k].label) + '</option>'; }).join('') + '</select>' + (asked ? '<label class="pp-req"><input type="checkbox" data-p="required"' + (it.required ? ' checked' : '') + '> Required</label>' : '') + '</div>' +
          (opt ? '<textarea class="pp-opts" rows="' + Math.min(8, Math.max(2, it.options.length)) + '" data-p="options" aria-label="Options, one per line" placeholder="Options, one per line">' + esc(it.options.join('\n')) + '</textarea>' : '') : '') + '</li>';
    }
    function draw() {
      if (!D) {
        host.innerHTML = '<div class="pp-start"><label class="pp-drop' + (busy ? ' busy' : '') + '">' + UI.icon('camera') + '<b>' + (busy || 'Take a photo or choose a file') + '</b><span>' + (busy ? 'The first time it loads the reader (about 8 MB).' : 'Pictures or a PDF, up to 4 pages. Flat, bright and straight works best.') + '</span><input type="file" accept="image/*,application/pdf" multiple' + (busy ? ' disabled' : '') + '></label>' +
          '<p class="muted small">The letters are read on this device. The picture isn\'t sent or kept. Printed forms work, handwriting mostly doesn\'t.</p></div>';
        return;
      }
      var n = D.items.filter(function (x) { return x.on && x.type !== 'heading' && x.type !== 'text'; }).length, un = D.items.filter(function (x) { return x.on && x.unsure; }).length;
      host.innerHTML = '<div class="pp"><div class="pp-pics">' + pics.map(function (p, i) { return '<img src="' + p + '" alt="Page ' + (i + 1) + ' of the paper form">'; }).join('') + '</div><div class="pp-draft">' +
        '<label class="ui-field"><span>Form title</span><input type="text" data-t="title" maxlength="160" value="' + esc(D.title) + '" placeholder="Untitled form"></label>' +
        '<label class="ui-field"><span>Language of buttons and messages</span><select data-t="lang">' + Object.keys(FF.LANGS).map(function (k) { return '<option value="' + k + '"' + (k === D.lang ? ' selected' : '') + '>' + FF.LANGS[k] + '</option>'; }).join('') + '</select></label>' +
        '<p role="status"><b data-n>' + UI.plural(n, 'question') + '</b> found' + (un ? ', ' + un + ' to check' : '') + '. The reader makes mistakes: compare each line with the picture.</p>' +
        '<ol class="pp-list">' + D.items.map(row).join('') + '</ol><button type="button" class="ed-linkbtn" data-add>' + UI.icon('plus') + 'Add a question it missed</button>' +
        '<div class="ui-row pp-go"><button type="button" class="ui-btn primary" data-make>' + UI.icon('arrow') + 'Make the draft</button><button type="button" class="ui-btn ghost" data-again>Another picture</button></div></div></div>';
      host.querySelectorAll('.pp-top textarea').forEach(grow);
    }
    function grow(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }
    function script(name) { return window.FFOcr ? Promise.resolve() : new Promise(function (ok, no) { var s = document.createElement('script'); s.src = '_/theme/' + name; s.onload = ok; s.onerror = function () { s.remove(); no(new Error('load')); }; document.head.appendChild(s); }); }
    async function read(files) {
      var mine = ++run; busy = 'Opening…'; draw();
      try {
        await script('ff-ocr.js');
        var blobs = [];
        for (var f of files) blobs = blobs.concat(/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name) ? await FF.doc.pictures(f, 4) : [f]);
        blobs = blobs.slice(0, 4); var text = [];
        for (var i = 0; i < blobs.length; i++) {
          var label = blobs.length > 1 ? ' page ' + (i + 1) + ' of ' + blobs.length : '';
          var got = await window.FFOcr.read(blobs[i], function (what, part) { var b = host.querySelector('.pp-drop b'); if (b && mine === run) b.textContent = what === 'load' ? 'Loading the reader…' : what === 'turn' ? 'Trying it the other way round…' : 'Reading' + label + '… ' + Math.round((part || 0) * 100) + '%'; });
          if (dead || mine !== run) return;
          text.push(got.text);
        }
        busy = ''; var r = parse(text.join('\n'));
        if (!r.items.length) { UI.toast('No questions found. Try a flatter, brighter photo, or type them under Paste questions.', 'error'); draw(); return; }
        drop(); pics = blobs.map(function (b) { return URL.createObjectURL(b); }); D = r; draw();
        var h = host.querySelector('[data-t=title]'); if (h) h.focus({ preventScroll: true });
      } catch (e) {
        busy = ''; if (dead || mine !== run) return; draw();
        UI.toast(e.message === 'photo' ? 'This device can\'t open that picture. Try a JPG or PNG.' : e.message === 'slow' ? 'This one takes too long to read. Try a sharper photo.' : 'The reader didn\'t load. Check your connection and try again.', 'error');
      }
    }
    function item(el) { var li = el.closest('[data-i]'); return li ? D.items[+li.getAttribute('data-i')] : null; }
    function change(e) {
      var el = e.target;
      if (el.type === 'file') { if (e.type === 'change' && el.files.length) read(Array.from(el.files)); return; }
      if (!D) return;
      var t = el.getAttribute('data-t'), p = el.getAttribute('data-p'), it = item(el);
      if (t) D[t] = el.value;
      if (!p || !it) return;
      if (p === 'required') it.required = el.checked;
      else if (p === 'options') it.options = el.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
      else { it[p] = el.value; if (p === 'label') grow(el); if (p === 'type' && e.type === 'change') draw(); }
      if (e.type === 'change' && it.unsure) { it.unsure = false; var li = el.closest('.pp-it'); if (li && li.isConnected) { li.classList.remove('unsure'); var w = li.querySelector('.pp-why'); if (w) w.remove(); } }
    }
    function click(e) {
      var b = e.target.closest('button'); if (!b || !D) return;
      if (b.hasAttribute('data-x')) { var it = item(b); if (!it.on && FF.sensitive([it.label].concat(it.options).join(' '))) { UI.toast('Change the text first: forms here can\'t ask for ' + it.why + '.', 'error'); return; } it.on = !it.on; it.why = ''; draw(); }
      if (b.hasAttribute('data-add')) { D.items.push({ id: FF.uid(6), type: 'short', label: '', options: [], required: false, unsure: false, on: true, why: '' }); draw(); host.querySelector('.pp-it:last-child textarea').focus(); }
      if (b.hasAttribute('data-again')) { drop(); D = null; draw(); }
      if (b.hasAttribute('data-make')) {
        var bl = toBlocks(D.items); if (!bl.length) { UI.toast('Keep at least one line.', 'error'); return; }
        b.disabled = true; save(D.title.trim() || 'Untitled form', bl, { lang: D.lang }); setTimeout(function () { b.disabled = false; }, 4000);
      }
    }
    function over(e) { if (D || busy) return; e.preventDefault(); if (e.type === 'drop' && e.dataTransfer.files.length) read(Array.from(e.dataTransfer.files)); }
    host.addEventListener('input', change); host.addEventListener('change', change); host.addEventListener('click', click); host.addEventListener('dragover', over); host.addEventListener('drop', over);
    draw();
    return { destroy: function () { dead = true; drop(); if (window.FFOcr) window.FFOcr.stop(); host.removeEventListener('input', change); host.removeEventListener('change', change); host.removeEventListener('click', click); host.removeEventListener('dragover', over); host.removeEventListener('drop', over); } };
  }
  FF.paper = { mount: mount, parse: parse, toBlocks: toBlocks };
})();
