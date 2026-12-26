/* ff-desk.js: the owner's side of sessions, approvals and personal links (server_code/Places.py, Reviews.py, Links.py).
     FF.desk.places(host, D, reload)       Results -> Places: every session with its people, waiting list and checks
     FF.desk.approvals(host, D, reload)    Results -> Approvals: what waits, what was decided, by whom
     FF.desk.members(host, formId, slug)   Share, and Results -> Members: one link per person, who has answered
     FF.desk.trials(host, D, reload)       Results -> Drop-off: before and after a change (server_code/Trials.py)
     FF.desk.answer(host, formId, answerId, reload)   beside one answer: proof, history, document, private page
   D = get_results(form_id). Each returns {destroy}. */
(function () {
  'use strict';
  var FF = window.FF, esc = UI.esc;
  function on(host, map) { Object.keys(map).forEach(function (k) { host.addEventListener(k, map[k]); }); return { destroy: function () { Object.keys(map).forEach(function (k) { host.removeEventListener(k, map[k]); }); } }; }
  function myUrl(code) { return FF.formUrl(code).replace('#f/', '#my/'); }
  function tsv(name, rows) { FF.download(name, '﻿' + rows.map(function (r) { return r.map(function (c) { c = String(c == null ? '' : c); if (/^[=+\-@]/.test(c)) c = "'" + c; return /[",\n;]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }).join('\r\n'), 'text/csv;charset=utf-8'); }
  var STATUS = { booked: 'Has a place', hold: 'Paying now', waiting: 'Waiting', check: 'Needs your check' };

  function places(host, D, reload) {
    var ro = D.role === 'viewer', id = D.form.id, S = D.sessions || [];
    function draw() {
      host.innerHTML = S.length ? S.map(function (s, i) {
        var pct = s.places ? Math.min(100, Math.round(100 * s.taken / s.places)) : 100, wait = 0;
        return '<section class="pl' + (s.taken >= s.places ? ' full' : '') + '"><header><div><h3>' + esc(s.label || 'Session') + '</h3><p>' + esc([FF.sessionWhen(s, navigator.language), s.place].filter(Boolean).join(' · ') || 'No date yet') + '</p></div>' +
          '<p class="pl-n"><b>' + s.taken + '</b> of ' + s.places + ' places' + (s.waiting ? '<br>' + s.waiting + ' waiting' : '') + '</p></header><div class="pl-bar" aria-hidden="true"><i style="width:' + pct + '%"></i></div>' +
          (s.people.length ? '<ul class="pl-ppl">' + s.people.map(function (p) {
            if (p.status === 'waiting') wait++;
            return '<li class="' + p.status + '"><span class="pl-who"><b>' + esc(p.name || (p.response ? 'No name given' : p.status === 'hold' ? 'Someone' : 'Answer deleted')) + '</b>' + (p.n > 1 ? ' <span>' + p.n + ' people</span>' : '') + '</span>' +
              '<span class="pl-st">' + esc(p.status === 'waiting' ? wait + '. on the waiting list' : p.status === 'hold' ? 'Paying, held until ' + new Date(p.until).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : STATUS[p.status]) +
              (p.moved && p.status === 'booked' ? ', moved up ' + esc(UI.ago(p.moved)) + (p.email || p.page ? ': tell them' : '') : '') + (p.over ? ', one over the limit' : '') + (p.paid ? ', paid' : '') + '</span>' +
              (ro ? '' : '<span class="pl-acts">' + (p.email ? '<a class="ui-btn sm ghost" href="mailto:' + esc(encodeURIComponent(p.email).replace('%40', '@')) + (p.page ? '?body=' + encodeURIComponent(myUrl(p.page)) : '') + '" aria-label="Write to ' + esc(p.name) + ' with your own mail program">' + UI.icon('mail') + '</a>' : '') +
                (p.page ? '<button type="button" class="ui-btn sm ghost" data-link="' + esc(p.page) + '" aria-label="Copy the private page link of ' + esc(p.name) + '">' + UI.icon('link') + '</button>' : '') +
                (p.status === 'waiting' || p.status === 'check' ? '<button type="button" class="ui-btn sm" data-set="book" data-id="' + p.id + '">Give a place</button>' : '') +
                '<button type="button" class="ui-btn sm ghost" data-set="cancel" data-id="' + p.id + '" aria-label="Free the place of ' + esc(p.name) + '">' + UI.icon('x') + '</button></span>') + '</li>';
          }).join('') + '</ul>' : '<p class="muted small">Nobody yet.</p>') + (s.people.length ? '<button type="button" class="ed-linkbtn" data-csv="' + i + '">' + UI.icon('download') + 'Attendance list (CSV)</button>' : '') + '</section>';
      }).join('') + '<p class="muted small">When a place opens, the next person moves up the moment anybody opens the form, a private page or these results. Fillfox sends no message: their private page shows it, and you can write to them from here.</p>'
        : '<div class="ui-empty">' + UI.icon('date') + '<h2>No sessions yet</h2><p>Add “Sessions with places” to the form.</p></div>';
    }
    draw();
    return on(host, { click: function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-link')) FF.copy(myUrl(b.getAttribute('data-link')), 'Link copied');
      if (b.hasAttribute('data-csv')) { var s = S[+b.getAttribute('data-csv')]; tsv('places.csv', [['Session', 'Name', 'Email', 'People', 'Status', 'Paid', 'Here']].concat(s.people.map(function (p) { return [FF.sessionText(s), p.name, p.email, p.n, STATUS[p.status], p.paid ? 'yes' : '', '']; }))); }
      if (b.hasAttribute('data-set')) {
        var what = b.getAttribute('data-set'), go = function () { UI.busy(b, UI.api('set_place', id, b.getAttribute('data-id'), what)).then(function (r) { S = r.sessions; draw(); if (reload) reload(false); }, function (x) { UI.toast(x.message, 'error'); }); };
        if (what === 'book') go(); else UI.confirm({ title: 'Free this place?', text: 'The next person on the waiting list gets it. The answer itself stays.', ok: 'Free it', danger: true }).then(function (yes) { if (yes) go(); });
      }
    } });
  }

  function approvals(host, D, reload) {
    var list = D.reviews || [], t = FF.T.en, o = { lang: 'en', files: D.file_base, btn: 'ui-btn sm', answers: 'Answers', step: true }, ro = D.role === 'viewer';
    var open = list.filter(function (x) { return x.review === 'waiting' || x.review === 'more'; }), done = list.filter(function (x) { return open.indexOf(x) < 0; }).reverse();
    var refs = {}; D.responses.forEach(function (r) { refs[r.id] = r.ref; }); list.forEach(function (x) { x.ref = refs[x.id]; });
    host.innerHTML = '<h3 class="rv-h">Waiting <span>' + open.length + '</span></h3>' + (open.length ? open.map(function (x) { return FF.review.card(x, D.form, t, Object.assign({}, o, { waiting: !ro })); }).join('') : '<p class="rv-none">Nothing waits for a decision.</p>') +
      (done.length ? '<h3 class="rv-h">Decided</h3>' + done.slice(0, 200).map(function (x) { return FF.review.card(x, D.form, t, Object.assign({ reopen: !ro }, o)); }).join('') : '') +
      '<p class="muted small">The applicant reads the outcome, the step and your note on their private page, never your name. Fillfox sends them no message.</p>';
    return { destroy: FF.review.wire(host, function (rid, what, note, seen) { return UI.api('team_decide', D.form.id, rid, what, note, seen); }, function () { reload(true); }) };
  }

  function members(host, formId, slug) {
    var L = null, dead = false;
    function url(m) { return FF.formUrl(slug, 'm=' + m.code); }
    function state(m) { return m.answered ? 'Answered ' + UI.ago(m.answered) : m.ended ? 'Ended' : m.opened ? 'Opened ' + UI.ago(m.opened) : 'Not opened'; }
    function draw() {
      var live = L.filter(function (m) { return !m.ended; }), left = live.filter(function (m) { return !m.answered; });
      host.innerHTML = '<form class="mb-add" data-add><label class="ed-field"><span>First names, one per line</span><textarea name="names" rows="3" placeholder="Zoe&#10;Max&#10;Amina"></textarea></label><button class="ui-btn sm" type="submit">' + UI.icon('plus') + 'Make their links</button></form>' +
        (L.length ? '<p class="mb-sum"><b>' + (live.length - left.length) + ' of ' + live.length + '</b> have answered.' + (left.length ? ' We haven\'t heard from ' + esc(left.slice(0, 8).map(function (m) { return m.name; }).join(', ')) + (left.length > 8 ? ' and ' + (left.length - 8) + ' more' : '') + ' yet.' : ' That\'s everyone.') + '</p>' +
          (left.length ? '<div class="ui-row"><button type="button" class="ui-btn sm" data-all>' + UI.icon('copy') + 'Copy names and links</button></div>' : '') +
          '<ul class="mb-list">' + L.map(function (m) {
            return '<li class="' + (m.answered ? 'yes' : m.ended ? 'end' : '') + '"><b>' + esc(m.name) + '</b><span>' + esc(state(m)) + '</span><span class="pl-acts">' + (m.answered || m.ended ? '' : '<button type="button" class="ui-btn sm" data-copy1="' + m.id + '">' + UI.icon('copy') + 'Copy link</button>') +
              (m.answered ? '' : '<button type="button" class="ui-btn sm ghost" data-end="' + m.id + '">' + (m.ended ? 'Turn on again' : 'End') + '</button>') + '<button type="button" class="ui-btn sm ghost" data-del="' + m.id + '" aria-label="Remove ' + esc(m.name) + ' from the list">' + UI.icon('trash') + '</button></span></li>';
          }).join('') + '</ul>' : '') + '<p class="muted small">Send each link yourself, to that person only: whoever has it can answer in their name. A link shows one first name, works for one answer and never shows who else is on the list.</p>';
    }
    function set(r) { if (!dead) { L = r.links || r.members; draw(); } }
    function find(b, a) { return L.filter(function (m) { return m.id === b.getAttribute(a); })[0]; }
    UI.apiQuiet('get_links', formId, 'member').then(set, function (e) { if (!dead) host.innerHTML = '<p class="muted">' + esc(e.message) + '</p>'; });
    var h = on(host, {
      click: function (e) {
        var b = e.target.closest('button'); if (!b || !L) return;
        if (b.hasAttribute('data-copy1')) FF.copy(url(find(b, 'data-copy1')), 'Link copied');
        if (b.hasAttribute('data-all')) FF.copy(L.filter(function (m) { return !m.ended && !m.answered; }).map(function (m) { return m.name + '\t' + url(m); }).join('\n'), 'Copied: paste it into a spreadsheet');
        if (b.hasAttribute('data-end')) { var m = find(b, 'data-end'); UI.busy(b, UI.api('end_link', formId, m.id, !m.ended)).then(set); }
        if (b.hasAttribute('data-del')) UI.busy(b, UI.api('delete_link', formId, b.getAttribute('data-del'))).then(set);
      },
      submit: function (e) {
        if (!e.target.matches('[data-add]')) return; e.preventDefault(); e.stopPropagation();
        UI.busy(e.target.querySelector('button'), UI.api('add_members', formId, e.target.names.value.split(/[\r\n,;]+/))).then(function (r) { set(r); UI.toast(UI.plural(r.added, 'link') + ' made', 'ok'); });
      },
      input: function (e) { e.stopPropagation(); }, change: function (e) { e.stopPropagation(); }
    });
    return { destroy: function () { dead = true; h.destroy(); } };
  }

  function answer(host, formId, rid, reload) {
    var A = null, dead = false;
    function load() {
      UI.apiQuiet('get_answer_extra', formId, rid).then(function (r) {
        if (dead) return; A = r;
        var t = FF.T.en, p = r.proof, out = '';
        if (r.member) out += '<p><b>Personal link:</b> ' + esc(r.member) + '</p>';
        if (r.review) out += '<h3>' + esc(FF.say(t, 'r' + r.review)) + (r.review === 'waiting' && r.step ? ' (' + esc(r.step) + ')' : '') + '</h3>' + FF.mine.history(r.log, t, 'en', true);
        if (p) out += '<details><summary>What this person was told (version ' + p.v + ')</summary>' + (p.purpose ? '<p>' + esc(p.purpose) + '</p>' : '') + (p.consents.length ? '<ul>' + p.consents.map(function (c) { return '<li>Agreed: ' + esc(c) + '</li>'; }).join('') + '</ul>' : '') +
          '<p class="muted small">' + (p.ticked ? 'They ticked that they read it' : 'It was shown on the form') + ', ' + esc(FF.mine.day(p.at, 'en', true)) + '. Wording in use since ' + esc(FF.mine.day(p.since, 'en')) + '.' + (p.days ? ' Promised: deleted after ' + p.days + ' days.' : '') + '</p></details>';
        if (r.delete_on) out += '<p class="muted small">Deleted from ' + esc(FF.mine.day(r.delete_on, 'en')) + ' on, the next time somebody opens this form or Fillfox.</p>';
        out += '<div class="ui-row">' + (r.doc ? '<button type="button" class="ui-btn sm" data-doc>' + UI.icon('download') + 'Filled document (PDF)</button>' : '') + (r.code ? '<button type="button" class="ui-btn sm ghost" data-link>' + UI.icon('link') + 'Copy their private page link</button>' : '') + '</div>';
        host.innerHTML = out;
      }, function () { host.innerHTML = ''; });
    }
    load();
    var h = on(host, { click: function (e) {
      if (e.target.closest('[data-link]')) FF.copy(myUrl(A.code), 'Link copied');
      var d = e.target.closest('[data-doc]'); if (d) UI.busy(d, UI.api('answer_document', formId, rid).then(function (r) { return FF.doc.download(r.doc); })).catch(function (x) { UI.toast(x.message, 'error'); });
    } });
    return { destroy: function () { dead = true; h.destroy(); } };
  }
  /* Results -> Drop-off: the changes being measured. Nothing here changes the form. */
  function trials(host, D, reload) {
    var L = D.trials || [], ro = D.role === 'viewer';
    function draw() {
      host.innerHTML = !L.length ? '' : '<h2 class="rs-coach-h">' + UI.icon('chart') + 'Did the change help?</h2><ul class="tr-list">' + L.map(function (t) {
        return '<li><div class="tr-h"><b>' + esc(t.title) + '</b>' + (ro ? '' : '<button type="button" class="ui-btn sm ghost" data-drop="' + esc(t.id) + '" aria-label="Stop measuring ' + esc(t.title) + '">' + UI.icon('x') + '</button>') + '</div>' +
          (t.state === 'planned' ? '<p class="muted small">Waiting for your change. The measuring starts when you save it in the editor. Nothing changes by itself.</p>' :
            '<div class="tr-bars"><span>Before</span><i><b style="width:' + t.wb + '%"></b></i><em>' + t.wb + '% · ' + esc(t.before) + '</em><span>After</span><i class="a"><b style="width:' + t.wa + '%"></b></i><em>' + t.wa + '% · ' + esc(t.after) + '</em></div><p class="small">' + esc(t.say) + '</p>') + '</li>';
      }).join('') + '</ul><p class="muted small">Before and after compares different people in different weeks, so other things can play a part too.</p>';
    }
    draw();
    return on(host, { click: function (e) { var b = e.target.closest('[data-drop]'); if (b) UI.busy(b, UI.api('drop_trial', D.form.id, b.getAttribute('data-drop'))).then(function (r) { L = r.trials; draw(); }); } });
  }
  FF.desk = { trials: trials, places: places, approvals: approvals, members: members, answer: answer };
})();
