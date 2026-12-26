/* ff-kiosk.js: one tablet on a table, many people (#kiosk/<form>.<key>, the private link made under Share).
     FF.kiosk.mount(host, slug, key, null, start, leave)   start() signs the account out, leave() goes to the front page
     FF.kiosk.on()                            the address this device must stay on, or "" (router.py keeps it there)
   Every person gets a fresh form. Nothing is kept in the browser between two people: no draft, no answers, no autofill.
   It starts again after each answer and after a quiet minute (settings.kiosk_idle), with a warning first. Leaving needs the
   code chosen at the start; the form's owner can also end the link from anywhere.
   A lost connection: a plain form's answer waits in this tablet's own storage, under its visit token, and is sent when the
   connection is back. The server takes each token once, so nothing is lost or doubled. A form with sessions, a payment, an
   answer limit or files can't promise that: the answers stay on the screen and the person presses the button again. */
(function () {
  'use strict';
  var FF = window.FF, esc = UI.esc, KEY = 'fillfox.kiosk';
  function read(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function write(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function hash(text) { return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (b) { return Array.from(new Uint8Array(b)).map(function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }); }
  function token() { return Array.from(crypto.getRandomValues(new Uint8Array(24))).map(function (x) { return 'abcdefghijklmnopqrstuvwxyz0123456789'[x % 36]; }).join(''); }
  function soon(p, ms) { return new Promise(function (ok, no) { var t = setTimeout(function () { var e = new Error('offline'); e.offline = true; no(e); }, ms); p.then(function (v) { clearTimeout(t); ok(v); }, function (e) { clearTimeout(t); no(e); }); }); }
  /* did the answer not get through (as opposed to the server saying no)? */
  function lost(e) { return !!(e && (e.offline || !e.expected)); }

  function mount(host, slug, key, none, start, leaveTo) {
    var hooks = { start: start, leave: leaveTo };
    var st = read(KEY), qk = 'fillfox.kioskq.' + slug, D = null, ctl = null, tok = '', proof = null, dead = false, quiet = 0, last = Date.now(), over = null, timers = [], sending = false, wrong = 0, lockUntil = 0, wake = null, doneAt = 0, ending = false;
    var running = !!(st && st.on && st.slug === slug && st.key === key);
    var frame = document.createElement('div'); frame.className = 'kk'; host.innerHTML = ''; host.appendChild(frame);
    function words() { return FF.T[D && D.form && D.form.settings.lang] || FF.T.en; }
    function every(ms, fn) { timers.push(setInterval(fn, ms)); }

    /* ---------------- before it starts: the code to leave */
    function setup() {
      frame.innerHTML = '<div class="kk-card"><h1>Use this device as a kiosk</h1><p>People fill in the form one after the other. It starts again after each answer, and after a quiet minute. Nobody sees an earlier answer.</p>' +
        '<ul><li>You are signed out of Fillfox on this device.</li><li>Leaving needs the code you choose now. If you forget it, end the kiosk link under Share on another device.</li><li>Fillfox can\'t block the device\'s own Home button. To do that too, turn on Guided Access (iPad) or App pinning (Android) first.</li>' +
        '<li>Without a connection, answers wait in this device\'s storage until they are sent.</li></ul>' +
        '<form data-go><label class="ui-field"><span>Code to leave (4 to 8 digits)</span><input type="password" name="pin" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" required autocomplete="off"></label>' +
        '<label class="ui-field"><span>The code again</span><input type="password" name="again" inputmode="numeric" maxlength="8" required autocomplete="off"></label><p class="ui-err" data-msg role="alert" hidden></p>' +
        '<div class="ui-row"><button class="ui-btn primary lg" type="submit">' + UI.icon('play') + 'Start the kiosk</button><button class="ui-btn ghost" type="button" data-nope>Not now</button></div></form></div>';
    }
    function begin(form) {
      var msg = form.querySelector('[data-msg]'), pin = form.pin.value;
      if (!/^\d{4,8}$/.test(pin) || pin !== form.again.value) { msg.hidden = false; msg.textContent = /^\d{4,8}$/.test(pin) ? 'The two codes are different.' : 'Use 4 to 8 digits.'; return; }
      var salt = token();
      try { if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {}); } catch (e) {}
      hash(salt + pin).then(function (h) {
        st = { on: true, slug: slug, key: key, salt: salt, pin: h };
        if (!write(KEY, st)) { msg.hidden = false; msg.textContent = 'This browser doesn\'t allow storage (a private window?). The kiosk needs it.'; return; }
        // nothing of earlier visits to this form on this device stays behind
        try { Object.keys(localStorage).forEach(function (k) { if (/^fillfox\.(d|done|tok)\./.test(k)) localStorage.removeItem(k); }); } catch (e) {}
        running = true;
        Promise.resolve(hooks.start()).then(run, run);
      });
    }

    /* ---------------- one person after the other */
    function run() {
      history.pushState(null, '', location.href);      // the first press of Back stays on this page (router.py catches the rest)
      if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (w) { wake = w; }, function () {});
      every(1000, tick); every(15000, flush); every(240000, function () { UI.apiQuiet('session_ping').catch(function () {}); });
      window.addEventListener('online', flush);
      flush(); fresh();
    }
    function fresh() {
      if (dead) return;
      if (ctl) { ctl.destroy(); ctl = null; }
      closeOver(); ending = false; doneAt = 0; tok = token(); quiet++; var mine = quiet;
      if (!D) frame.innerHTML = '<div class="ui-wrap"><div class="ui-skel ff-skel"></div></div>';
      soon(UI.apiQuiet('get_public_form', slug, false, null, key), 9000).then(function (r) {
        if (dead || mine !== quiet) return;
        if (r.closed) { D = null; stopped(r.message); return; }
        D = r; draw();
      }, function (e) {
        if (dead || mine !== quiet) return;
        if (D && lost(e)) return draw();         // offline: the form as it was last seen
        stopped(D ? e.message : 'No connection yet. This page tries again by itself.', true);
        timers.push(setTimeout(function () { if (mine === quiet) fresh(); }, 8000));
      });
    }
    function stopped(text, soft) {
      frame.innerHTML = '<div class="kk-card kk-end"><h1>' + esc(text) + '</h1>' + (soft ? '' : '<button type="button" class="ui-btn" data-again>' + UI.icon('refresh') + 'Try again</button>') + corner() + '</div>';
    }
    function corner() { return '<button type="button" class="kk-staff" data-staff aria-label="Staff: leave the kiosk">' + UI.icon('lock') + 'Staff</button>'; }
    function hard() { var s = D.form.settings; return !!(s.limit || D.form.blocks.some(function (b) { return b.type === 'session' || b.type === 'payment' || b.type === 'file'; })); }
    function draw() {
      frame.innerHTML = '<div data-form></div>' + corner() + '<div class="kk-bar" data-bar role="status" hidden></div>';
      proof = FF.proof(D.ticket, tok); var mine = tok, box = frame.querySelector('[data-form]');
      box.setAttribute('autocomplete', 'off');
      ctl = FF.render(box, D.form, {
        mode: 'live', kiosk: true, token: tok, places: D.places, notice: D.notice, params: {},
        privateUrl: function (code) { return FF.formUrl(code).replace('#f/', '#my/'); },
        upload: function (file, bid) { return UI.upload('upload_file', file, slug, mine, bid, key); },
        onProgress: function (n) { if (navigator.onLine) UI.apiQuiet('fill_progress', slug, mine, n, null, key).catch(function () {}); },
        onHold: function (answers) { return proof.then(function (n) { return UI.apiQuiet('hold_place', slug, mine, answers, { proof: n, kiosk: key }); }); },
        onSubmit: function (answers, meta) {
          var item = { token: mine, answers: answers, meta: Object.assign(meta, { kiosk: key }) };
          return proof.then(function (n) { item.meta.proof = n; return soon(navigator.onLine ? UI.apiQuiet('submit_response', slug, mine, answers, item.meta) : Promise.reject(Object.assign(new Error('offline'), { offline: true })), 15000); }).catch(function (e) {
            var res = e && e.result;
            if (res && res.already) return local(answers, false);      // it had arrived: only the reply was lost
            if (!lost(e)) throw e;
            var q = read(qk) || [];
            if (hard() || !write(qk, q.concat([item]))) throw new Error(FF.say(words(), 'offKeep'));
            return local(answers, true);
          });
        },
        onDone: function () { ending = true; doneAt = Date.now(); }
      });
      window.scrollTo(0, 0); last = Date.now();
    }
    function local(answers, queued) {
      var f = D.form, vis = FF.visible(f.blocks, answers);
      return { ending: FF.pickEnding(f.settings, 0, false, f.blocks, Object.keys(answers).reduce(function (o, k) { if (vis[k]) o[k] = answers[k]; return o; }, {})) || { title: words().thanks }, queued: queued, answers: answers };
    }

    /* ---------------- the queue: oldest first, each until the server has it */
    function flush() {
      var q = read(qk) || [];
      if (!q.length || sending || !navigator.onLine) return Promise.resolve(q.length);
      sending = true;
      var x = q[0], drop = function () { sending = false; write(qk, (read(qk) || []).filter(function (y) { return y.token !== x.token; })); if (!(read(qk) || []).length) write(qk, null); return flush(); };
      return soon(UI.apiQuiet('submit_response', slug, x.token, x.answers, x.meta), 20000).then(drop, function (e) {
        if (e && e.result && e.result.already) return drop();
        sending = false;
        if (!lost(e)) {   // the server said no (the form closed, too many at once): keep it for the staff, let the next ones try
          x.why = e.message; var all = read(qk) || [];
          write(qk, all.filter(function (y) { return y.token !== x.token; }).concat([x]));
        }
        return (read(qk) || []).length;
      });
    }

    /* ---------------- the clock */
    function touch(e) { if (over && over.kind === 'idle' && !(e.target.closest && e.target.closest('.kk'))) return; last = Date.now(); if (over && over.kind === 'idle') closeOver(); }
    function tick() {
      if (!ctl) return;
      var t = words(), bar = frame.querySelector('[data-bar]');
      if (over && over.kind === 'staff') { if (Date.now() - last > 60000) closeOver(); return; }
      if (ending) {
        var left = Math.ceil(((frame.querySelector('.ffr-end .ffr-qr') ? 30 : 10) * 1000 - (Date.now() - Math.max(doneAt, last))) / 1000);
        if (left <= 0) return fresh();
        if (bar) { bar.hidden = false; bar.innerHTML = '<span>' + esc(FF.say(t, 'nextIn', { n: left })) + '</span><button type="button" class="ui-btn primary" data-next>' + esc(FF.say(t, 'nextNow')) + '</button>'; }
        return;
      }
      if (!ctl.started()) return;
      var idle = (D.form.settings.kiosk_idle || 60) * 1000, gone = Date.now() - last;
      if (gone > idle + 10000) return fresh();
      if (gone > idle) {
        var n = Math.ceil((idle + 10000 - gone) / 1000);
        if (!over) show('idle', '<h2>' + esc(FF.say(t, 'idleQ')) + '</h2><p data-n></p><button type="button" class="ui-btn primary lg" data-stay>' + esc(FF.say(t, 'stay')) + '</button>');
        over.el.querySelector('[data-n]').textContent = FF.say(t, 'idleP', { n: n });
      }
    }
    function show(kind, html) {
      closeOver(); var el = document.createElement('div'); el.className = 'kk-over'; el.innerHTML = '<div class="kk-card" role="dialog" aria-modal="true" tabindex="-1">' + html + '</div>'; frame.appendChild(el); over = { kind: kind, el: el };
      var f = el.querySelector('input, button'); if (f) f.focus();
    }
    function closeOver() { if (over) { over.el.remove(); over = null; } }

    /* ---------------- staff */
    function staff() {
      show('staff', '<h2>Leave the kiosk</h2><form data-pin><label class="ui-field"><span>Code</span><input type="password" name="pin" inputmode="numeric" maxlength="8" autocomplete="off" required></label><p class="ui-err" data-msg role="alert" hidden></p><div class="ui-row"><button class="ui-btn primary" type="submit">Unlock</button><button type="button" class="ui-btn ghost" data-close>Back to the form</button></div></form>');
    }
    function unlock(form) {
      var msg = form.querySelector('[data-msg]'), say = function (x) { msg.hidden = false; msg.textContent = x; form.pin.value = ''; form.pin.focus(); };
      if (Date.now() < lockUntil) return say('Too many tries. Wait a minute.');
      hash(st.salt + form.pin.value).then(function (h) {
        if (h !== st.pin) { if (++wrong >= 5) { wrong = 0; lockUntil = Date.now() + 60000; } return say('That isn\'t the code.'); }
        wrong = 0; exit();
      });
    }
    function exit() {
      var q = read(qk) || [];
      if (ctl) { ctl.destroy(); ctl = null; } closeOver(); quiet++;
      frame.innerHTML = '<div class="kk-card"><h1>' + (q.length ? UI.plural(q.length, 'answer') + ' not sent yet' : 'Everything is sent') + '</h1>' +
        (q.length ? '<p>' + esc(q[0].why || 'They wait for a connection.') + ' Leaving now deletes them from this device, so send them or save them first.</p><div class="ui-row"><button type="button" class="ui-btn" data-send>' + UI.icon('refresh') + 'Send them now</button><button type="button" class="ui-btn" data-save>' + UI.icon('download') + 'Save them as a file</button></div>' : '') +
        '<div class="ui-row" style="margin-top:16px"><button type="button" class="ui-btn ' + (q.length ? 'danger' : 'primary') + '" data-leave>Leave the kiosk</button><button type="button" class="ui-btn ghost" data-back>Carry on</button></div></div>';
    }
    function leave() {
      write(KEY, null); write(qk, null); running = false;
      if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
      hooks.leave();
    }
    function saveFile() {
      var bl = D ? D.form.blocks.filter(FF.isInput) : [], q = read(qk) || [];
      FF.download('unsent-answers.json', JSON.stringify(q.map(function (x) { var o = {}; Object.keys(x.answers).forEach(function (k) { var b = bl.filter(function (y) { return y.id === k; })[0]; o[b ? b.label || b.key : k] = b ? FF.display(b, x.answers[k]) : x.answers[k]; }); return o; }), null, 2), 'application/json');
    }

    function click(e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-nope')) hooks.leave();
      if (b.hasAttribute('data-staff')) { if (running) staff(); else hooks.leave(); }
      if (b.hasAttribute('data-close')) { closeOver(); last = Date.now(); }
      if (b.hasAttribute('data-stay')) { closeOver(); last = Date.now(); }
      if (b.hasAttribute('data-next') || b.hasAttribute('data-again') || b.hasAttribute('data-back')) fresh();
      if (b.hasAttribute('data-send')) UI.busy(b, flush()).then(exit);
      if (b.hasAttribute('data-save')) saveFile();
      if (b.hasAttribute('data-leave')) leave();
    }
    function submit(e) {
      if (e.target.matches('[data-go]')) { e.preventDefault(); begin(e.target); }
      if (e.target.matches('[data-pin]')) { e.preventDefault(); unlock(e.target); }
    }
    frame.addEventListener('click', click); frame.addEventListener('submit', submit);
    ['pointerdown', 'keydown', 'input', 'wheel', 'touchmove'].forEach(function (k) { document.addEventListener(k, touch, { passive: true, capture: true }); });
    if (running) run(); else setup();
    return { destroy: function () {
      dead = true; timers.forEach(clearInterval); if (ctl) ctl.destroy(); if (wake) wake.release().catch(function () {});
      window.removeEventListener('online', flush);
      ['pointerdown', 'keydown', 'input', 'wheel', 'touchmove'].forEach(function (k) { document.removeEventListener(k, touch, { capture: true }); });
    } };
  }
  FF.kiosk = { mount: mount, on: function () { var s = read(KEY); return s && s.on ? '#kiosk/' + s.slug + '.' + s.key : ''; } };
})();
