/* For screenshots of member pages (APP_MAKER/new-dawn/nd.py check): sign up a new account, copy the meetup example,
   publish it and send it one answer without the browser check, so its Spam folder has something in it.
   Resolves to window.SEED = {name: '#address'}. */
(async function () {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, what, ms) {
    const end = Date.now() + (ms || 30000);
    while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch (e) {} await sleep(150); }
    throw new Error('timed out waiting for: ' + what);
  }
  const $ = (s) => document.querySelector(s), $$ = (s) => Array.from(document.querySelectorAll(s));
  function type(input, value) {
    input.focus(); input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  try {
    window.UI_READY = false; location.hash = '#auth/signup';
    await until(() => window.UI_READY && $$('.au-card input').length >= 3, 'sign-up');
    await sleep(400);
    const i = $$('.au-card input[type=text], .au-card input[type=email], .au-card input[type=password]');
    type(i[0], 'Sam Rivera'); type(i[1], 'shots' + Date.now() + Math.round(Math.random() * 999) + '@example.com'); type(i[2], 'Ff-' + Math.random().toString(36).slice(2) + '-Kq7');
    const tick = $('.au-card input[type=checkbox]'); if (tick && !tick.checked) tick.click();
    $$('.anvil-role-btn-block button').find((b) => /Create account/.test(b.textContent)).click();
    await until(() => location.hash.indexOf('#forms') === 0 && window.UI_READY, 'signed in', 60000);
    let ex = [];   // on a new server the very first page is still writing the examples
    for (let n = 0; n < 40 && ex.length < 6; n++) { ex = (await UI.api('my_forms')).examples; if (ex.length < 6) await sleep(500); }
    await sleep(1500);
    const by = (slug) => ex.find((f) => f.slug === slug).id;
    const mine = (await UI.api('duplicate_form', by('demomeetup'))).id;
    await UI.api('set_status', mine, 'live');
    const f = await UI.api('get_form_edit', mine), q = (k) => f.blocks.find((b) => b.key === k), a = {};
    a[q('name').id] = 'Best SEO service'; a[q('email').id] = 'offers@example.com'; a[q('night').id] = q('night').options[0].id;
    await UI.api('submit_response', f.slug, FF.uid(24), a, { ms: 9000 });
    const cafe = '#results/' + by('democafe'), own = '#edit/' + mine;
    // round 2: a course with places, approvals, member links and a kiosk link
    const clay = by('democlay'), c = (await UI.api('duplicate_form', clay)).id;
    await UI.api('set_status', c, 'live'); await UI.api('add_members', c, ['Zoe', 'Max', 'Amina']); await UI.api('add_approver', c, 'teach', 'Kim');
    await UI.api('set_kiosk', c, true);
    const g = await UI.api('get_form_edit', c), b = (k) => g.blocks.find((x) => x.key === k), tok = FF.uid(24), pub = await UI.api('get_public_form', g.slug);
    const sent = await UI.api('submit_response', g.slug, tok, { [b('name').id]: 'Noor Example', [b('email').id]: 'noor@example.com', [b('group').id]: b('group').options[0].id },
      { ms: 9000, proof: await FF.proof(pub.ticket, tok), notice: pub.notice ? pub.notice.v : 0 });
    const course = '#edit/' + c, demo = '#results/' + clay;
    const more = { places: demo + '/places', approvals: demo + '/approvals', members: '#results/' + c + '/members', build2: course, after: course + '/after', privacy: course + '/settings',
      share: course + '/share', paper: '#paper', mine: '#my/' + sent.code };
    return window.SEED = Object.assign(more, { forms: '#forms', results: cafe, dropoff: cafe + '/dropoff', compare: cafe + '/compare', answers: cafe + '/answers', edit: own, path: own + '/path', settings: own + '/settings',
      spam: '#results/' + mine + '/spam', locked: '#results/' + mine + '/compare', profile: '#profile', live: '#f/' + f.slug });
  } catch (e) {
    return { error: String(e && e.message || e) };
  }
})();
