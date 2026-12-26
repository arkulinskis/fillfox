/* ff-fill.js: small helpers of the public form that need no library and add nothing to its first paint.
     FF.proof(ticket, token)          -> Promise {t, sig, n}: the quiet sum that keeps bots out (server_code/Guard.py),
                                        solved in a background worker while the person types
     FF.later.can()                   can this browser lock a draft? (needs a secure page)
     FF.later.lock(data)              -> Promise {blob, key}: AES-GCM; the key never goes to the server
     FF.later.open(blob, key)         -> Promise data
     FF.printAnswer({title, sub, rows: [[label, text, image]], foot})   print or save as PDF, on a clean sheet
     FF.calendar(event)               downloads an .ics file: {title, date, time, minutes, place} */
(function () {
  'use strict';
  var FF = window.FF = window.FF || {};

  /* SHA-256 of sig + ":" + token + ":" + n. The first 64 bytes (sig) never change, so they are worked out once. */
  function solver() {
    var K = [], H0 = [], i, j, n = 2, done = {};
    for (i = 0; i < 64; n++) {
      if (!done[n]) {
        for (j = n * n; j < 312; j += n) done[j] = 1;
        if (i < 8) H0[i] = (Math.pow(n, 0.5) * 4294967296) | 0;
        K[i++] = (Math.pow(n, 1 / 3) * 4294967296) | 0;
      }
    }
    var w = new Int32Array(64);
    function block(h, words) {
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], q = h[7], i, x, y, t1, t2;
      for (i = 0; i < 64; i++) {
        if (i < 16) w[i] = words[i];
        else {
          x = w[i - 15]; y = w[i - 2];
          w[i] = (w[i - 16] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + w[i - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10)) | 0;
        }
        t1 = (q + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + (e & f ^ ~e & g) + K[i] + w[i]) | 0;
        t2 = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & b ^ a & c ^ b & c)) | 0;
        q = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      return [h[0] + a | 0, h[1] + b | 0, h[2] + c | 0, h[3] + d | 0, h[4] + e | 0, h[5] + f | 0, h[6] + g | 0, h[7] + q | 0];
    }
    function words(s, total) {   // one 64-byte block; total = the message length when this is the last block
      var out = new Int32Array(16);
      for (var i = 0; i < s.length; i++) out[i >> 2] |= s.charCodeAt(i) << (24 - (i % 4) * 8);
      if (total != null) { out[s.length >> 2] |= 0x80 << (24 - (s.length % 4) * 8); out[15] = total * 8; }
      return out;
    }
    return { tries: function (sig, token, bits, from, count) {
      var mid = block(H0, words(sig)), tail = ':' + token + ':';
      for (var n = from; n < from + count; n++) {
        var s = tail + n;
        if (Math.clz32(block(mid, words(s, 64 + s.length))[0]) >= bits) return n;
      }
      return -1;
    } };
  }
  FF.proof = function (ticket, token) {
    var sig = ticket.sig, bits = ticket.bits, out = function (n) { return { t: ticket.t, sig: sig, n: n }; };
    function here(ok) {   // no worker: small slices, so typing never stutters
      var s = solver(), at = 0;
      (function go() { var n = s.tries(sig, token, bits, at, 1500); if (n >= 0) return ok(out(n)); at += 1500; setTimeout(go, 0); })();
    }
    return new Promise(function (ok) {
      try {
        var src = 'var s=(' + solver + ')();onmessage=function(e){var d=e.data;postMessage(s.tries(d[0],d[1],d[2],0,1e9))}';
        var url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), wk = new Worker(url);
        var end = function () { wk.terminate(); URL.revokeObjectURL(url); };
        wk.onmessage = function (e) { end(); ok(out(e.data)); };
        wk.onerror = function (e) { e.preventDefault(); end(); here(ok); };
        wk.postMessage([sig, token, bits]);
      } catch (e) { here(ok); }
    });
  };

  /* ---------------- finish later */
  function b64(bytes) { var s = ''; bytes = new Uint8Array(bytes); for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s); }
  function raw(text) { return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), function (c) { return c.charCodeAt(0); }); }
  FF.later = {
    can: function () { return !!(window.crypto && crypto.subtle && window.TextEncoder); },
    lock: function (data) {
      var key = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
      return crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']).then(function (k) {
        return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, new TextEncoder().encode(JSON.stringify(data)));
      }).then(function (c) { return { blob: b64(iv) + '.' + b64(c), key: b64(key).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }; });
    },
    open: function (blob, key) {
      var p = blob.split('.');
      return crypto.subtle.importKey('raw', raw(key), 'AES-GCM', false, ['decrypt']).then(function (k) {
        return crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw(p[0]) }, k, raw(p[1]));
      }).then(function (d) { return JSON.parse(new TextDecoder().decode(d)); });
    }
  };

  /* ---------------- a private link: copy, share, QR code, the person's own mail program (nothing is sent by us) */
  FF.linkBox = function (url, title, t, label, remind) {
    var esc = UI.esc, b = function (act, icon, text, main) { return '<button type="button" class="ffr-btn' + (main ? '' : ' ghost') + '" data-lk="' + act + '">' + UI.icon(icon) + esc(text) + '</button>'; };
    return '<div class="ffr-link" data-url="' + esc(url) + '" data-title="' + esc(title || '') + '"><input type="text" readonly value="' + esc(url) + '" aria-label="' + esc(label) + '"><div class="ffr-link-acts">' +
      b('copy', 'copy', t.copy, true) + (navigator.share ? b('share', 'share', FF.say(t, 'share')) : '') + b('qr', 'qr', FF.say(t, 'qr')) +
      '<a class="ffr-btn ghost" href="mailto:?subject=' + encodeURIComponent(title || '') + '&amp;body=' + encodeURIComponent(url) + '">' + UI.icon('mail') + esc(t.mail) + '</a>' +
      (remind ? b('remind', 'date', FF.say(t, 'remind')) : '') + (!remind && url.indexOf('#my/') > 0 ? '<a class="ffr-btn ghost" href="' + esc(url) + '">' + UI.icon('arrow') + esc(FF.say(t, 'open')) + '</a>' : '') +
      '</div><span class="ffr-qr" hidden></span><p class="ffr-hint">' + esc(FF.say(t, 'noMail')) + '</p></div>';
  };
  /* Handles a click inside a linkBox: true when it was one. */
  FF.linkClick = function (e, t) {
    var b = e.target.closest && e.target.closest('[data-lk]'); if (!b) return false;
    e.preventDefault();
    var box = b.closest('.ffr-link'), url = box.getAttribute('data-url'), title = box.getAttribute('data-title'), act = b.getAttribute('data-lk');
    if (act === 'copy') FF.copy(url, t.copied);
    if (act === 'share') navigator.share({ title: title, url: url }).catch(function () {});
    if (act === 'qr') { var q = box.querySelector('.ffr-qr'); q.hidden = !q.hidden; if (!q.innerHTML) FF.qr(q, url); }
    if (act === 'remind') {
      var d = new Date(Date.now() + 3 * 864e5), p = function (n) { return (n < 10 ? '0' : '') + n; };
      FF.calendar({ title: title, date: d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()), time: '09:00', minutes: 15, url: url });
    }
    return true;
  };
  FF.qr = function (el, text) {
    function go() { var qr = window.qrcode(0, 'M'); qr.addData(text); qr.make(); el.innerHTML = qr.createImgTag(5, 8, 'QR code'); }
    if (window.qrcode) return go();
    var sc = document.createElement('script'); sc.src = '_/theme/qrcode.min.js'; sc.onload = go; document.head.appendChild(sc);
  };
  FF.qrs = function (root) { Array.prototype.forEach.call(root.querySelectorAll('[data-qr]'), function (el) { if (el.getAttribute('data-qr') && !el.innerHTML) FF.qr(el, el.getAttribute('data-qr')); }); };

  /* ---------------- one answer on paper */
  FF.printAnswer = function (o) {
    var esc = UI.esc, old = document.getElementById('ff-print'); if (old) old.remove();
    var fr = document.createElement('iframe');
    fr.id = 'ff-print'; fr.title = 'Print'; fr.setAttribute('aria-hidden', 'true');
    fr.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
    fr.onload = function () {
      var w = fr.contentWindow; if (!w || !w.document.querySelector('h1')) return;
      setTimeout(function () { w.focus(); w.print(); }, 60);
    };
    fr.srcdoc = '<!doctype html><html lang="' + esc(o.lang || 'en') + '"><head><meta charset="utf-8"><title>' + esc(o.title) + '</title><style>' +
      '@page{margin:18mm}*{box-sizing:border-box}body{font:11pt/1.5 "IBM Plex Sans",system-ui,"Segoe UI",sans-serif;color:#0a0a0a;margin:0}' +
      'header{border-bottom:3px solid ' + (/^#[0-9a-f]{6}$/i.test(o.accent || '') ? o.accent : '#0a0a0a') + ';padding-bottom:12pt;margin-bottom:8pt}h1{font-size:20pt;line-height:1.15;margin:0 0 4pt;letter-spacing:-.02em}' +
      'header p{margin:0;color:#444;font-size:10pt}dl{margin:0}div.r{display:grid;grid-template-columns:2fr 3fr;gap:14pt;padding:8pt 0;border-bottom:1px solid #ddd;break-inside:avoid}' +
      'dt{color:#444}dd{margin:0;font-weight:600;white-space:pre-wrap;overflow-wrap:anywhere}img{max-width:220px;max-height:80px}footer{margin-top:16pt;color:#555;font-size:9pt}</style></head><body>' +
      '<header><h1>' + esc(o.title) + '</h1><p>' + esc(o.sub || '') + '</p></header><dl>' + o.rows.map(function (r) {
        return '<div class="r"><dt>' + esc(r[0]) + '</dt><dd>' + (r[2] && /^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(r[2]) ? '<img src="' + r[2] + '" alt="">' : esc(r[1])) + '</dd></div>';
      }).join('') + '</dl><footer>' + esc(o.foot || '') + '</footer></body></html>';
    document.body.appendChild(fr);
  };

  /* ---------------- add to calendar (local time, as the organiser typed it) */
  FF.calendar = function (ev) {
    function safe(s) { return String(s || '').replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n'); }
    function stamp(d) { function p(n) { return (n < 10 ? '0' : '') + n; } return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + 'T' + p(d.getHours()) + p(d.getMinutes()) + '00'; }
    var day = ev.date.split('-').map(Number), t = (ev.time || '').split(':').map(Number), when;
    if (ev.time) {
      var a = new Date(day[0], day[1] - 1, day[2], t[0], t[1]);
      when = ['DTSTART:' + stamp(a), 'DTEND:' + stamp(new Date(a.getTime() + (ev.minutes || 60) * 60000))];
    } else when = ['DTSTART;VALUE=DATE:' + stamp(new Date(day[0], day[1] - 1, day[2])).slice(0, 8), 'DTEND;VALUE=DATE:' + stamp(new Date(day[0], day[1] - 1, day[2] + 1)).slice(0, 8)];
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Fillfox//Form//EN', 'BEGIN:VEVENT', 'UID:' + FF.uid(20) + '@fillfox',
      'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d+/g, '')].concat(when, ['SUMMARY:' + safe(ev.title)], ev.place ? ['LOCATION:' + safe(ev.place)] : [], ev.url ? ['DESCRIPTION:' + safe(ev.url), 'URL:' + ev.url] : [], ['END:VEVENT', 'END:VCALENDAR']);
    FF.download('event.ics', lines.join('\r\n') + '\r\n', 'text/calendar;charset=utf-8');
  };
})();
