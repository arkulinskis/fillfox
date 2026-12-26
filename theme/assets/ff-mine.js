/* ff-mine.js: the two pages opened by a private link.
     FF.mine.mount(host, code)     #my/<code>: what somebody sent, their place, the decision, their document (server_code/Mine.py)
     FF.review.mount(host, code)   #review/<code>: an approver's queue for one step (server_code/Reviews.py)
     FF.review.card(item, form, t, opts)   one answer waiting for a decision (Results -> Approvals uses it too)
   Both speak the form's language (FF.T + ff-words.js). */
(function () {
  'use strict';
  var FF = window.FF, esc = UI.esc;
  function guessLang() { var l = String(navigator.language || 'en').slice(0, 2); return FF.T[l] ? l : 'en'; }
  function day(iso, lang, time) { return iso ? new Date(iso).toLocaleString(lang || 'en', time ? { dateStyle: 'long', timeStyle: 'short' } : { dateStyle: 'long' }) : ''; }
  function shell(host, lang, accent, inner, foot) {
    accent = /^#[0-9a-f]{6}$/i.test(accent || '') ? accent : '#0a0a0a';
    var dark = FF.contrast(accent, '#ffffff') > 9 || FF.contrast(accent, '#0b0b0b') < 1.6;
    host.innerHTML = '<div class="ffr classic f-plex my' + (dark ? ' dark-accent' : '') + '" lang="' + esc(lang) + '" style="--a:' + accent + ';--ai:' + FF.inkOn(accent) + '"><div class="ffr-cover band" aria-hidden="true"></div><div class="ffr-in">' + inner +
      '<footer class="ffr-foot">' + (foot === false ? '' : '<a class="brand" href="#landing"><img src="_/theme/icon.svg" alt="">' + esc(FF.T[lang].made) + '</a>') + '<span>' + esc(FF.T[lang].noPw) + '</span></footer></div></div>';
  }
  function gone(host) {
    var l = guessLang(), t = FF.T[l];
    shell(host, l, '', '<div class="ffr-end"><div class="tick ffr-lock">' + UI.icon('lock') + '</div><h1>' + esc(FF.say(t, 'goneT')) + '</h1><p>' + esc(FF.say(t, 'goneP')) + '</p></div>');
  }
  function rows(blocks, answers, t, lang, fileBase) {
    return '<dl class="my-dl">' + blocks.filter(function (b) { return FF.isInput(b) && b.type !== 'hidden' && !FF.isEmpty(answers[b.id]); }).map(function (b) {
      var v = answers[b.id], out = esc(FF.display(b, v, t));
      if (b.type === 'signature') out = v.kind === 'draw' && /^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(v.data || '') ? '<img src="' + v.data + '" alt="">' : esc(v.name || '') + ' <small>(' + esc(FF.say(t, 'typedName')) + ')</small>';
      if (b.type === 'session') { var o = (b.options || []).filter(function (x) { return x.id === v; })[0]; if (o) out = esc([o.label, FF.sessionWhen(o, lang), o.place].filter(Boolean).join(' · ')); }
      if (b.type === 'file' && fileBase) out = v.map(function (f) { return '<a href="' + esc(fileBase + '?key=' + encodeURIComponent(f.key)) + '" target="_blank" rel="noopener">' + esc(f.name) + '</a>'; }).join('<br>');
      return '<div><dt>' + esc(FF.pipe(b.label || b.key, blocks, answers, null, t)) + '</dt><dd>' + out + '</dd></div>';
    }).join('') + '</dl>';
  }
  function history(log, t, lang, names) {
    var word = { accepted: 'raccepted', declined: 'rdeclined', more: 'rmore', reply: 'rreply', reopened: 'rreopened', passed: 'rpassed' };
    return !log || !log.length ? '' : '<ol class="my-log">' + log.map(function (e) {
      return '<li class="' + esc(e.what) + '"><b>' + esc(FF.say(t, word[e.what] || e.what)) + '</b> <span>' + esc([e.step, names && e.by ? e.by + (e.how === 'link' ? ' (private link)' : '') : '', day(e.at, lang, true)].filter(Boolean).join(' · ')) + '</span>' + (e.note ? '<p>' + esc(e.note) + '</p>' : '') + '</li>';
    }).join('') + '</ol>';
  }

  function mountMine(host, code) {
    var P = null, t = null, dead = false, asking = null;
    function draw() {
      var say = function (k, v) { return esc(FF.say(t, k, v)); }, l = P.lang, sec = function (title, body, cls) { return '<section class="my-sec ' + (cls || '') + '"><h2>' + title + '</h2>' + body + '</section>'; };
      var html = '<header class="ffr-head"><p class="my-tag">' + say('priv') + '</p><h1 tabindex="-1">' + esc(P.title) + '</h1><p class="meta">' + esc(t.sentOn + ' ' + day(P.sent, l, true) + ' · ' + t.ref + ' ' + P.ref) + '</p></header>';
      P.seats.forEach(function (x) {
        var good = x.status === 'booked', when = [FF.sessionWhen(x, l), x.place].filter(Boolean).join(' · ');
        html += sec(esc(x.label || x.q), '<p class="ffr-state ' + (good ? 'good' : 'wait') + '" role="status">' + UI.icon(good ? 'check' : x.status === 'cancelled' ? 'x' : 'clock') + '<b>' + say(x.moved ? 'moved' : x.status) + '</b></p>' +
          (when ? '<p>' + esc(when) + '</p>' : '') + (x.status === 'waiting' && x.ahead ? '<p>' + say('ahead', { n: x.ahead }) + '</p>' : '') +
          (good && P.pay ? '<p><a class="ffr-btn" href="' + esc(P.pay.url) + '" target="_blank" rel="noopener">' + UI.icon('external') + say('payNow') + ' ' + esc(P.pay.amount || '') + '</a></p>' : '') +
          (x.status === 'cancelled' || x.past ? '' : asking === x.id ? '<div class="my-ask" role="alertdialog" aria-label="' + say('cancelQ') + '"><p>' + say('cancelQ') + '</p><div class="ffr-end-acts"><button type="button" class="ffr-btn" data-yes="' + x.id + '">' + say('cancelYes') + '</button><button type="button" class="ffr-btn ghost" data-no>' + say('keepIt') + '</button></div></div>'
            : '<div class="ffr-end-acts">' + (good && x.date ? '<button type="button" class="ffr-btn ghost" data-cal="' + x.id + '">' + UI.icon('date') + esc(t.cal) + '</button>' : '') + '<button type="button" class="ffr-btn ghost" data-cancel="' + x.id + '">' + say('cancel') + '</button></div>'));
      });
      if (P.review) {
        var rv = P.review;
        html += sec(say('r' + rv.status), history(rv.log, t, l) + (rv.status === 'more' ? '<form data-reply><label class="ffr-lab" for="my-reply">' + say('replyLab') + '</label><textarea id="my-reply" name="text" rows="3" maxlength="2000" required></textarea><button class="ffr-btn" type="submit">' + say('sendIt') + '</button></form>' : ''), 'rv-' + rv.status);
      }
      if (P.doc) html += sec(say('docT'), P.doc === 'yes' ? '<p><button type="button" class="ffr-btn" data-doc>' + UI.icon('download') + say('docBtn') + '</button></p><p class="ffr-hint">' + say('docNote') + '</p>' : '<p>' + say('docLater') + '</p>');
      html += sec(say('yourAns'), rows(P.blocks, P.answers, t, l) + '<p><button type="button" class="ffr-btn ghost" data-print>' + UI.icon('download') + esc(t.print) + '</button></p>');
      if (P.agreed) {
        var a = P.agreed;
        html += sec(say('agreedT'), (a.purpose ? '<p>' + FF.richText(a.purpose) + '</p>' : '') + (a.consents.length ? '<ul>' + a.consents.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>' : '') +
          '<p class="ffr-hint">' + say(a.ticked ? 'ticked' : 'shown', { d: day(a.at, l, true) }) + ' ' + say('version', { v: a.v, d: day(a.since, l) }) + '.</p>');
      }
      html += '<section class="my-sec my-keep"><p>' + say('privP') + '</p>' + FF.linkBox(FF.formUrl(code).replace('#f/', '#my/'), P.title, t, FF.say(t, 'priv')).replace(/<a class="ffr-btn ghost" href="[^"]*#my\/.*?<\/a>/, '') +
        (P.delete_on ? '<p class="ffr-hint">' + say('del', { d: day(P.delete_on, l) }) + '</p>' : '') + (P.contact ? '<p class="ffr-hint">' + say('contact', { c: P.contact }) + '</p>' : '') + '</section>';
      shell(host, l, P.accent, html, P.badge);
    }
    function set(r) { if (dead) return; P = r.page; t = FF.T[P.lang] || FF.T.en; document.title = P.title + ' · ' + FF.say(t, 'priv'); draw(); }
    function fail(e) { if (dead) return; if (e && e.message === 'gone') return gone(host); if (!P) shell(host, guessLang(), '', '<div class="ffr-end"><h1>' + esc((e && e.message) || 'Error') + '</h1></div>'); else UI.toast(t.fail, 'error'); }
    host.innerHTML = '<div class="ui-wrap"><div class="ui-skel ff-skel"></div></div>';
    UI.apiQuiet('get_mine', code).then(set, fail);
    function click(e) {
      if (!P || FF.linkClick(e, t)) return;
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-cancel')) { asking = b.getAttribute('data-cancel'); draw(); host.querySelector('[data-no]').focus(); }
      else if (b.hasAttribute('data-no')) { asking = null; draw(); }
      else if (b.hasAttribute('data-yes')) { asking = null; UI.busy(b, UI.apiQuiet('cancel_place', code, b.getAttribute('data-yes'))).then(set, fail); }
      else if (b.hasAttribute('data-cal')) { var s = P.seats.filter(function (x) { return x.id === b.getAttribute('data-cal'); })[0]; FF.calendar({ title: P.title + ': ' + s.label, date: s.date, time: s.time, minutes: s.minutes, place: s.place }); }
      else if (b.hasAttribute('data-doc')) UI.busy(b, UI.apiQuiet('my_document', code).then(function (r) { return FF.doc.download(r.doc); })).catch(function (x) { UI.toast((x && x.message !== 'gone' && x.message) || t.fail, 'error'); });
      else if (b.hasAttribute('data-print')) FF.printAnswer({ title: P.title, accent: P.accent, lang: P.lang, foot: P.badge ? t.made : '', sub: t.sentOn + ' ' + day(P.sent, P.lang, true) + ' · ' + t.ref + ' ' + P.ref,
        rows: P.blocks.filter(function (x) { return FF.isInput(x) && x.type !== 'hidden' && !FF.isEmpty(P.answers[x.id]); }).map(function (x) { var v = P.answers[x.id]; return [FF.pipe(x.label || x.key, P.blocks, P.answers, null, t), x.type === 'signature' && v.kind === 'type' ? v.name : FF.display(x, v, t), x.type === 'signature' && v.kind === 'draw' ? v.data : '']; }) });
    }
    function submit(e) { if (!e.target.matches('[data-reply]')) return; e.preventDefault(); UI.busy(e.target.querySelector('button'), UI.apiQuiet('answer_review', code, e.target.text.value)).then(set, fail); }
    host.addEventListener('click', click); host.addEventListener('submit', submit);
    return { destroy: function () { dead = true; host.removeEventListener('click', click); host.removeEventListener('submit', submit); } };
  }

  /* ---------------- approvals */
  function card(x, form, t, o) {
    var first = form.blocks.filter(function (b) { return b.type === 'short' && x.answers[b.id]; })[0], open = o.waiting;
    return '<article class="rv-card ' + esc(x.review) + '" data-rid="' + esc(x.id) + '" data-seen="' + (x.log || []).length + '"><header><h3>' + esc(first ? x.answers[first.id] : t.ref + ' ' + (x.ref || '')) + '</h3><span class="rv-tag">' + esc([o.step ? x.step_name : '', FF.say(t, 'r' + x.review)].filter(Boolean).join(' · ')) + '</span><small>' + esc(day(x.submitted, o.lang, true)) + '</small></header>' +
      '<details' + (open ? ' open' : '') + '><summary>' + esc(FF.say(t, 'yourAns') && (o.answers || t.answers)) + '</summary>' + rows(form.blocks, x.answers, t, o.lang, o.files) + '</details>' + history(x.log, t, o.lang, true) +
      (!open ? (o.reopen ? '<div class="ffr-end-acts"><button type="button" class="ui-btn sm" data-dec="reopen">' + UI.icon('refresh') + 'Open it again</button></div>' : '') : '<label class="rv-note"><span>' + esc(FF.say(t, 'noteLab')) + '</span><textarea rows="2" maxlength="1000"></textarea></label><div class="ffr-end-acts">' +
        '<button type="button" class="' + o.btn + ' primary" data-dec="accept">' + UI.icon('check') + esc(FF.say(t, 'accept')) + '</button><button type="button" class="' + o.btn + ' ghost" data-dec="more">' + UI.icon('info') + esc(FF.say(t, 'more')) + '</button><button type="button" class="' + o.btn + ' ghost" data-dec="decline">' + UI.icon('x') + esc(FF.say(t, 'decline')) + '</button></div>') + '</article>';
  }
  /* wires the buttons of every card in host: send(responseId, what, note, seen) -> Promise */
  function wire(host, send, after) {
    function click(e) {
      var b = e.target.closest('[data-dec]'); if (!b) return;
      var c = b.closest('.rv-card'), note = c.querySelector('textarea'), what = b.getAttribute('data-dec');
      if (what === 'more' && !note.value.trim()) { note.focus(); note.setAttribute('aria-invalid', 'true'); return; }
      UI.busy(b, send(c.getAttribute('data-rid'), what, note ? note.value : '', +c.getAttribute('data-seen'))).then(after, function (x) { UI.toast(x.message, 'error'); after(); });
    }
    host.addEventListener('click', click);
    return function () { host.removeEventListener('click', click); };
  }
  function mountReview(host, code) {
    var dead = false;
    function load() {
      return UI.apiQuiet('get_review', code).then(function (R) {
        if (dead) return;
        var l = R.form.settings.lang || guessLang(), t = FF.T[l] || FF.T.en, o = { lang: l, files: R.file_base, btn: 'ffr-btn', answers: t.answers };
        document.title = R.form.title + ' · ' + R.step;
        shell(host, l, R.form.settings.accent, '<header class="ffr-head"><p class="my-tag">' + esc(R.step) + '</p><h1 tabindex="-1">' + esc(R.form.title) + '</h1><p class="desc">' + esc(FF.say(t, 'rvWho', { n: R.who })) + ' ' + esc(FF.say(t, R.last ? 'rvLast' : 'rvNext')) + '</p></header>' +
          '<h2 class="rv-h">' + esc(FF.say(t, 'rvT')) + ' <span>' + R.waiting.length + '</span></h2>' + (R.waiting.length ? R.waiting.map(function (x) { return card(x, R.form, t, Object.assign({ waiting: true }, o)); }).join('') : '<p class="rv-none">' + esc(FF.say(t, 'rvNone')) + '</p>') +
          (R.done.length ? '<h2 class="rv-h">' + esc(FF.say(t, 'rvDone')) + '</h2>' + R.done.map(function (x) { return card(x, R.form, t, o); }).join('') : ''));
      }, function (e) { if (!dead) shell(host, guessLang(), '', '<div class="ffr-end"><div class="tick ffr-lock">' + UI.icon('lock') + '</div><h1>' + esc(e.message) + '</h1></div>'); });
    }
    host.innerHTML = '<div class="ui-wrap"><div class="ui-skel ff-skel"></div></div>'; load();
    var off = wire(host, function (rid, what, note, seen) { return UI.apiQuiet('review_decide', code, rid, what, note, seen); }, load);
    return { destroy: function () { dead = true; off(); } };
  }
  FF.mine = { mount: mountMine, history: history, rows: rows, day: day };
  FF.review = { mount: mountReview, card: card, wire: wire };
})();
