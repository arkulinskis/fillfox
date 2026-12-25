/* ff-path.js: the form as a folded paper path (window.FF.path). One fold per question. A question with a rule leaves the
   path on its own raised strip; where people stop, the paper is cut narrower and the offcut lies beside it; little
   walkers are people, and they drop off exactly at those cuts. An origami fox waits at the end.
     FF.path.model(form, D)      -> model. form = {blocks, settings}; D = get_results() data, or null (structure only)
     FF.path.mount(el, model, {onEdit(id) or editForm: form id, pick, label})  -> {destroy, select(i)}
   Everything the scene says is also in the page: a button per question under the paper, and the panel below it.
   The still picture (SVG) uses the same measurements, so it is right without WebGL, in print and with reduced motion.
   Used by Components/PathView (landing, Results -> Drop-off) and the editor's Path tab. Never on the public form. */
(function () {
  'use strict';
  var FF = window.FF = window.FF || {}, esc = UI.esc;
  var L = 1.5, W = 1.8, UP = 0.5;               // fold length, full width, ridge height
  var EYE = [0.24, 0.78, 1], FOV = 30;          // where we look from (direction) and the lens

  function pct(n, d) { return d ? Math.round(100 * n / d) : 0; }

  FF.path = {};
  FF.path.model = function (form, D) {
    var blocks = form.blocks || [], pageRule = null, nodes = [], fu = D && D.funnel, starts = fu ? fu.starts || 0 : 0, before = starts, byStep = {};
    (fu ? fu.steps : []).forEach(function (s) { byStep[s.id] = s.reached; });
    var seenBy = {};
    if (D && (D.responses || []).length) D.responses.forEach(function (r) { var v = FF.visible(blocks, r.answers); Object.keys(v).forEach(function (k) { seenBy[k] = (seenBy[k] || 0) + 1; }); });
    blocks.forEach(function (b) {
      if (b.type === 'page') { pageRule = b.logic && b.logic.rules && b.logic.rules.length ? b : null; return; }
      if (!FF.isAsked(b)) return;
      var own = b.logic && b.logic.rules && b.logic.rules.length ? b : null, rules = [pageRule, own].filter(Boolean).map(function (x) { return FF.ruleText(x, blocks); });
      var n = { id: b.id, label: b.label || b.key || 'Untitled question', type: FF.TYPES[b.type].label, required: !!b.required, rule: rules.join(' and '), at: null, lost: 0, share: 0.45 };
      if (fu) {
        n.at = byStep[b.id] == null ? before : byStep[b.id]; n.lost = Math.max(0, before - n.at); before = n.at;
        if (rules.length && D.responses.length) { n.seen = seenBy[b.id] || 0; n.share = Math.min(0.85, Math.max(0.15, n.seen / D.responses.length)); }
      }
      nodes.push(n);
    });
    nodes.forEach(function (n, i) { n.num = (i < 9 ? '0' : '') + (i + 1); });
    var m = { nodes: nodes, data: !!(fu && starts), starts: starts, complete: fu ? fu.complete : 0, endLost: fu ? Math.max(0, before - fu.complete) : 0, worst: -1 }, top = 0;
    if (m.data) nodes.forEach(function (n, i) { if (n.lost > top) { top = n.lost; m.worst = i; } });
    return m;
  };

  /* ---------------- the paper, as plain numbers: used by both the still picture and the 3D scene */
  function shape(m, from, to) {
    var quads = [], cuts = [], roads = [], n = to - from, far = -W / 2;
    function width(count) { return m.data ? W * Math.max(0.1, count / m.starts) : W * 0.8; }
    var w = width(from ? m.nodes[from - 1].at : m.starts), x = 0;
    function y(k) { return (k % 2 ? UP : 0); }
    function quad(node, a, b) { quads.push({ node: node, a: a, b: b }); }     // a, b = {x, y, z0 (far edge), z1 (near edge)}
    for (var i = from; i < to; i++) {
      var nd = m.nodes[i], k = i - from, w1 = width(nd.at == null ? 1 : nd.at);
      if (!nd.rule) {
        quad(i, { x: x, y: y(k), z0: far, z1: far + w }, { x: x + L, y: y(k + 1), z0: far, z1: far + w1 });
        roads.push({ i: i, a: { x: x, y: y(k) }, b: { x: x + L, y: y(k + 1) }, w0: w, w1: w1 });
      } else {
        // the part of the people who see this question take the raised strip; everyone else walks straight past
        var s = Math.min(w, w1) * nd.share, sideUp = 0.62, out = -0.5, p = [{ x: x, y: y(k), o: 0 }, { x: x + L * .28, y: Math.max(y(k), y(k + 1)) * .6 + sideUp, o: out }, { x: x + L * .72, y: Math.max(y(k), y(k + 1)) * .6 + sideUp, o: out }, { x: x + L, y: y(k + 1), o: 0 }];
        for (var j = 0; j < 3; j++) quad(i, { x: p[j].x, y: p[j].y, z0: far + p[j].o, z1: far + p[j].o + s }, { x: p[j + 1].x, y: p[j + 1].y, z0: far + p[j + 1].o, z1: far + p[j + 1].o + s });
        quad(-1, { x: x, y: y(k), z0: far + s, z1: far + w }, { x: x + L, y: y(k + 1), z0: far + s, z1: far + w1 });
        roads.push({ i: i, a: { x: x, y: y(k) }, b: { x: x + L, y: y(k + 1) }, w0: w, w1: w1, side: p, s: s });
      }
      if (w - w1 > 0.07) cuts.push({ node: i, x: x, len: L, w: w - w1 });
      w = w1; x += L;
    }
    return { quads: quads, cuts: cuts, roads: roads, len: x, n: n, first: from === 0, last: to === m.nodes.length, endY: y(n), endW: w, far: far };
  }

  /* ---------------- the same lens for SVG, buttons and three.js */
  function lens(sh, w, h) {
    var x0 = sh.first ? -0.55 : -0.1, x1 = sh.len + (sh.last ? 2.1 : 0.1), c = [(x0 + x1) / 2, 0.25, 0.12], len = Math.hypot(EYE[0], EYE[1], EYE[2]), d = EYE.map(function (v) { return v / len; });
    var r = [d[2], 0, -d[0]], rl = Math.hypot(r[0], r[2]); r = [r[0] / rl, 0, r[2] / rl];
    var u = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]], f = 1 / Math.tan(FOV * Math.PI / 360), asp = w / h, dist = 6;
    function proj(p) {
      var q = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], z = dist - (q[0] * d[0] + q[1] * d[1] + q[2] * d[2]);
      return [(1 + f * (q[0] * r[0] + q[2] * r[2]) / z / asp) / 2 * w, (1 - f * (q[0] * u[0] + q[1] * u[1] + q[2] * u[2]) / z) / 2 * h];
    }
    var pts = []; [x0, x1].forEach(function (x) { [-1.0, 1.75].forEach(function (z) { pts.push([x, 0, z]); }); pts.push([x, 0.75, -.9]); });
    if (sh.last) pts.push([sh.len + 1.2, 1.55, 0]);
    for (var it = 0; it < 14; it++) {              // move back until it fits, then put it in the middle
      var s = pts.map(proj), xs = s.map(function (q) { return q[0]; }), ys = s.map(function (q) { return q[1]; }), a0 = Math.min.apply(0, xs), a1 = Math.max.apply(0, xs), b0 = Math.min.apply(0, ys), b1 = Math.max.apply(0, ys);
      var perPx = 2 * dist / f / h, dx = ((a0 + a1) / 2 - w / 2) * perPx, dy = (h * .485 - (b0 + b1) / 2) * perPx;
      c = c.map(function (v, i) { return v + r[i] * dx + u[i] * dy; });
      dist = Math.max(4, Math.min(60, dist * Math.max((a1 - a0) / (w * .97), (b1 - b0) / (h * .93))));
    }
    return { proj: proj, eye: d.map(function (v, i) { return c[i] + v * dist; }), at: c };
  }

  function still(sh, ln, w, h, m, sel) {
    var P = function (p) { return p.map(function (v) { return ln.proj(v).map(function (n) { return n.toFixed(1); }).join(','); }).join(' '); };
    var top = function (q) { return P([[q.a.x, q.a.y, q.a.z0], [q.b.x, q.b.y, q.b.z0], [q.b.x, q.b.y, q.b.z1], [q.a.x, q.a.y, q.a.z1]]); };
    var out = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="100%" aria-hidden="true" focusable="false">';
    sh.quads.forEach(function (q) { out += '<polygon class="sh" points="' + P([[q.a.x + .12, 0, q.a.z0 - .1], [q.b.x + .12, 0, q.b.z0 - .1], [q.b.x + .12, 0, q.b.z1 + .06], [q.a.x + .12, 0, q.a.z1 + .06]]) + '"/>'; });
    sh.cuts.forEach(function (c) { out += '<polygon class="cut' + (c.node === m.worst ? ' worst' : '') + '" points="' + P([[c.x + .1, 0, 1.12], [c.x + c.len - .1, 0, 1.12], [c.x + c.len - .1, 0, 1.12 + c.w]]) + '"/>'; });
    sh.quads.slice().sort(function (a, b) { return a.a.z1 - b.a.z1; }).forEach(function (q) { out += '<polygon class="pp ' + (q.b.y > q.a.y ? 'up' : 'dn') + (q.node >= 0 && q.node === sel ? ' on' : '') + '" points="' + top(q) + '"/>'; });
    if (sh.last) {
      var o = ln.proj([sh.len + 1.15, .02, -.1]), t = ln.proj([sh.len + 1.15, 1.35, -.1]), k = (o[1] - t[1]) / 48;
      out += '<g transform="translate(' + (o[0] - 32 * k).toFixed(1) + ' ' + (o[1] - 55 * k).toFixed(1) + ') scale(' + k.toFixed(3) + ')"><path d="M12 11 25 25H39L52 11V37L32 54 12 37Z" class="fox"/><path d="M24 43H40L32 54Z" fill="#fff"/><path d="M21 32h5v5h-5zM38 32h5v5h-5z" fill="#0a0a0a"/></g>';
    }
    return out + '</svg>';
  }

  /* ---------------- three.js */
  function build(ctx, sh, m, getSel, getLens) {
    var T = ctx.THREE, S = ctx.scene, group = new T.Group(), mats = {}, all = [], R = ctx.renderer;
    S.add(group);
    R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
    var hemi = new T.HemisphereLight(0xffffff, 0xc9c6bf, 1.25), sun = new T.DirectionalLight(0xfff4e6, 2.3), rim = new T.DirectionalLight(0xdfe8ff, 0.5);
    sun.position.set(sh.len / 2 - 5, 8.5, 4.5); sun.target.position.set(sh.len / 2, 0, 0); rim.position.set(sh.len, 3, -6);
    sun.castShadow = true; sun.shadow.mapSize.set(ctx.small ? 1024 : 2048, ctx.small ? 1024 : 2048); sun.shadow.radius = 5; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    var c = sun.shadow.camera, half = sh.len / 2 + 2.6; c.left = -half; c.right = half; c.top = 5; c.bottom = -5; c.near = 1; c.far = 24; c.updateProjectionMatrix();
    S.add(hemi, sun, sun.target, rim);
    var floor = new T.Mesh(new T.PlaneGeometry(sh.len + 14, 14), new T.ShadowMaterial({ opacity: 0.2 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(sh.len / 2, -0.012, 0); floor.receiveShadow = true; group.add(floor);

    function paper(tone) { var mt = new T.MeshStandardMaterial({ color: tone, roughness: 0.92, metalness: 0, vertexColors: true, side: T.DoubleSide }); all.push(mt); return mt; }
    /* one thin sheet between two edges, darker in the valley folds, with a real thickness */
    function sheet(q, mat, th) {
      var a = q.a, b = q.b, t = th || 0.034, p = [], col = [], idx = [], shade = function (y) { return 0.86 + 0.14 * Math.min(1, y / UP); };
      function face(v, k) { var o = p.length / 3; v.forEach(function (e, i) { p.push(e[0], e[1], e[2]); var s = k[i]; col.push(s, s, s); }); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
      var A0 = [a.x, a.y, a.z0], A1 = [a.x, a.y, a.z1], B0 = [b.x, b.y, b.z0], B1 = [b.x, b.y, b.z1], dn = function (v) { return [v[0], v[1] - t, v[2]]; }, sa = shade(a.y), sb = shade(b.y);
      face([A0, A1, B1, B0], [sa, sa, sb, sb]); face([dn(A0), dn(B0), dn(B1), dn(A1)], [sa, sb, sb, sa].map(function (s) { return s * .8; }));
      [[A1, dn(A1), dn(B1), B1], [B0, dn(B0), dn(A0), A0], [B1, dn(B1), dn(B0), B0], [A0, dn(A0), dn(A1), A1]].forEach(function (f) { face(f, [.72, .72, .72, .72]); });
      var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
      var me = new T.Mesh(g, mat); me.castShadow = me.receiveShadow = true; group.add(me); return me;
    }
    var plain = paper(0xffffff);
    sh.quads.forEach(function (q) {
      if (q.node < 0) { sheet(q, plain); return; }
      var mt = mats[q.node] = mats[q.node] || paper(0xffffff), me = sheet(q, mt); me.userData.node = q.node; ctx.pickables.push(me);
    });
    /* the number, printed on the fold */
    sh.roads.forEach(function (r) {
      var cv = document.createElement('canvas'); cv.width = 160; cv.height = 96; var g = cv.getContext('2d');
      g.font = '600 74px "IBM Plex Mono", ui-monospace, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#0a0a0a'; g.fillText(m.nodes[r.i].num, 80, 52);
      var tx = new T.CanvasTexture(cv); tx.anisotropy = 4; tx.colorSpace = T.SRGBColorSpace;
      var A = r.side ? r.side[1] : r.a, B = r.side ? r.side[2] : r.b, wd = r.side ? r.s : Math.min(r.w0, r.w1), size = Math.min(0.62, wd * 0.95), mid = [(A.x + B.x) / 2, (A.y + B.y) / 2, sh.far + (r.side ? r.side[1].o : 0) + wd / 2];
      var pl = new T.Mesh(new T.PlaneGeometry(size, size * .6), new T.MeshBasicMaterial({ map: tx, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }));
      pl.rotation.order = 'ZXY'; pl.rotation.x = -Math.PI / 2; pl.rotation.z = Math.atan2(B.y - A.y, B.x - A.x); pl.position.set(mid[0], mid[1] + 0.012, mid[2]); group.add(pl);
    });
    /* offcuts: the paper of the people who left, on the floor beside the question that lost them */
    var cutMat = paper(0xd9d6cf), hot = paper(0xff4f1f);
    sh.cuts.forEach(function (k, i) {
      var g = new T.Shape(); g.moveTo(-k.len / 2 + .1, 0); g.lineTo(k.len / 2 - .1, 0); g.lineTo(k.len / 2 - .1, -k.w); g.closePath();
      var ge = new T.ExtrudeGeometry(g, { depth: 0.03, bevelEnabled: false }), cnt = ge.attributes.position.count; ge.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(cnt * 3).fill(1), 3));
      var me = new T.Mesh(ge, k.node === m.worst ? hot : cutMat); me.rotation.x = -Math.PI / 2; me.rotation.z = (i % 2 ? -1 : 1) * 0.05; me.position.set(k.x + k.len / 2, 0.004, 1.12); me.castShadow = me.receiveShadow = true;
      me.userData.node = k.node; ctx.pickables.push(me); group.add(me);
    });
    /* the fox: the app's icon, folded */
    var fox = null;
    if (sh.last) {
      fox = new T.Group();
      var fold = function (pts, tri, color) {   // [x, y, depth] in the icon's 64 units
        var p = []; tri.forEach(function (t) { t.forEach(function (i) { p.push((pts[i][0] - 32) / 34, (54 - pts[i][1]) / 34, pts[i][2] / 34); }); });
        var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.computeVertexNormals();
        var me = new T.Mesh(g, new T.MeshStandardMaterial({ color: color, roughness: .85, flatShading: true, side: T.DoubleSide })); me.castShadow = true; fox.add(me); return me;
      };
      var P = [[12, 11, 0], [25, 25, 5], [39, 25, 5], [52, 11, 0], [52, 37, -5], [32, 54, 9], [12, 37, -5], [32, 36, 9], [32, 25, 6], [24, 43.4, 8.2], [40, 43.4, 8.2], [32, 44, 14], [32, 24, -12], [32, 50, -10]];
      fold(P, [[0, 6, 1], [1, 6, 7], [1, 7, 8], [8, 7, 2], [2, 7, 4], [2, 4, 3], [6, 9, 7], [7, 10, 4], [6, 5, 9], [10, 5, 4]], 0xff4f1f);
      fold(P, [[0, 1, 12], [1, 2, 12], [2, 3, 12], [0, 12, 6], [3, 4, 12], [6, 12, 13], [12, 4, 13], [6, 13, 5], [13, 4, 5]], 0xd93c10);
      fold(P, [[9, 5, 11], [11, 5, 10], [9, 11, 7], [7, 11, 10]], 0xffffff);
      [[23, 33], [41, 33]].forEach(function (e) { var b = new T.Mesh(new T.BoxGeometry(.13, .13, .05), new T.MeshStandardMaterial({ color: 0x0a0a0a, roughness: .5 })); b.position.set((e[0] - 32) / 34, (54 - e[1]) / 34, .16); fox.add(b); });
      fox.position.set(sh.len + 1.12, 0.02, -.12); fox.rotation.y = -0.12; fox.rotation.x = -.06; group.add(fox);
    }
    /* walkers: people. Each keeps one line across the paper and falls where the paper no longer reaches that line. */
    var N = ctx.small ? 16 : 30, ball = new T.SphereGeometry(0.062, 14, 10), men = new T.InstancedMesh(ball, new T.MeshStandardMaterial({ roughness: .55 }), N), o = new T.Object3D(), who = [], ink = new T.Color(0x141414), red = new T.Color(0xff4f1f);
    men.castShadow = true; men.frustumCulled = false; group.add(men);
    var w0 = sh.roads.length ? sh.roads[0].w0 : W;
    for (var i = 0; i < N; i++) { who.push({ lane: (0.05 + 0.9 * ((i * 0.618) % 1)) * w0, u: (i / N) * (sh.n + 1.3), v: 0.36 + 0.16 * ((i * 0.37) % 1), fall: -1 }); men.setColorAt(i, ink); }
    function place(p, i, dt) {
      var r = sh.roads[Math.floor(p.u)], x, y, z, k = 1;
      if (p.fall >= 0) {
        p.fall += dt; var f = p.fall; x = p.x + f * .25; z = p.z + Math.min(f, .5) * 1.0; y = Math.max(0.065, p.y + 1.1 * f - 4.9 * f * f); k = f > 1.5 ? Math.max(0, 1 - (f - 1.5) * 2) : 1;
        if (f > 2.05) { p.fall = -1; p.u = 0; men.setColorAt(i, ink); men.instanceColor.needsUpdate = true; k = 0; }
      } else {
        p.u += dt * p.v; if (p.u >= sh.n + 1.3 - (sh.last ? .55 : 1.3)) { p.u = 0; k = 0; }
        r = sh.roads[Math.floor(p.u)];
        var t = p.u - Math.floor(p.u);
        if (r) {
          var wd = r.w0 + (r.w1 - r.w0) * t; x = r.a.x + (r.b.x - r.a.x) * t; y = r.a.y + (r.b.y - r.a.y) * t; z = sh.far + p.lane;
          if (r.side && p.lane < r.s) { var s = r.side, j = t < .28 ? 0 : t < .72 ? 1 : 2, q = (t - [0, .28, .72][j]) / [.28, .44, .28][j]; y = s[j].y + (s[j + 1].y - s[j].y) * q; z += s[j].o + (s[j + 1].o - s[j].o) * q; }
          y += 0.062; if (p.lane > wd) { p.fall = 0; p.x = x; p.y = y; p.z = z; men.setColorAt(i, red); men.instanceColor.needsUpdate = true; }
        } else { x = sh.len + t * .9; y = Math.max(0.065, sh.endY + .062 - t * 1.2); z = sh.far + p.lane; k = Math.max(0, 1 - t * 1.6); }
        y += Math.abs(Math.sin((p.u + i) * 9)) * .035;
      }
      o.position.set(x, y, z); o.scale.setScalar(k); o.updateMatrix(); men.setMatrixAt(i, o.matrix);
    }
    function tint() {
      var dark = getComputedStyle(document.documentElement).colorScheme === 'dark' || document.documentElement.getAttribute('data-theme') === 'dark', sel = getSel(), base = new T.Color(dark ? 0xdcdad4 : 0xffffff), on = new T.Color(dark ? 0xffb199 : 0xffd2c4);
      plain.color.copy(base); Object.keys(mats).forEach(function (k) { mats[k].color.copy(+k === sel ? on : base); });
      cutMat.color.set(dark ? 0x7c7a75 : 0xd2cfc7); floor.material.opacity = dark ? 0.55 : 0.2; hemi.intensity = dark ? 1.0 : 1.35;
    }
    tint();
    return {
      tint: tint,
      frame: function (t, dt) {
        if (ctx.still) dt = 0;
        who.forEach(function (p, i) { place(p, i, dt); }); men.instanceMatrix.needsUpdate = true;
        if (fox) { fox.position.y = 0.02; fox.rotation.z = Math.sin(t * 1.1) * .035; fox.rotation.y = -.12 + Math.sin(t * .6) * .1; }
      },
      resize: function () { var ln = getLens(); ctx.camera.fov = FOV; ctx.camera.position.fromArray(ln.eye); ctx.camera.lookAt(ln.at[0], ln.at[1], ln.at[2]); ctx.camera.updateProjectionMatrix(); }
    };
  }

  /* ---------------- the piece of page */
  FF.path.mount = function (el, m, opts) {
    opts = opts || {};
    if (opts.editForm) opts.onEdit = function (id) { FF.path.goto = id; location.hash = '#edit/' + encodeURIComponent(opts.editForm); };
    var sel = opts.pick != null ? opts.pick : m.worst >= 0 ? m.worst : 0, from = 0, stage = null, api = null, ln = null, sh = null, dead = false, size = '';
    el.classList.add('fp');
    if (!m.nodes.length) { el.innerHTML = '<p class="fp-none">' + esc(opts.none || 'Add a question and its fold appears here.') + '</p>'; return { destroy: function () {}, select: function () {} }; }
    el.innerHTML = '<div class="fp-scene nd-stage" data-scene><div class="nd-still" data-still></div><div class="fp-tags" data-tags role="group" aria-label="' + esc(opts.label || 'Questions along the path') + '"></div></div>' +
      '<div class="fp-move" data-move-row hidden><button type="button" class="ui-btn sm" data-prev>' + UI.icon('back') + 'Earlier</button><span data-range></span><button type="button" class="ui-btn sm" data-next>Later' + UI.icon('arrow') + '</button></div>' +
      '<div class="fp-detail" data-detail aria-live="polite"></div>';
    var scene = el.querySelector('[data-scene]'), tags = el.querySelector('[data-tags]'), stillBox = el.querySelector('[data-still]');
    function per() { var w = scene.clientWidth; return w < 520 ? 4 : w < 860 ? 6 : 8; }
    function detail() {
      var n = m.nodes[sel], bits = [n.type + (n.required ? ' · required' : '')], stop = '';
      if (m.data) stop = n.lost ? '<b class="' + (sel === m.worst ? 'hot' : '') + '">' + n.lost + ' of ' + m.starts + ' stopped here</b> (' + pct(n.lost, m.starts) + '%). ' + n.at + ' carried on.' : '<b>Nobody stopped here.</b> ' + n.at + ' carried on.';
      if (n.rule) bits.push('Shown only when ' + n.rule + (n.seen != null ? ' (' + n.seen + ' people saw it)' : ''));
      el.querySelector('[data-detail]').innerHTML = '<div><h3><span class="fp-n">' + n.num + '</span>' + esc(n.label) + '</h3><p>' + (stop ? stop + '<br>' : '') + '<span class="muted">' + esc(bits.join('. ')) + '</span></p></div>' +
        (opts.onEdit ? '<button type="button" class="ui-btn sm" data-edit>' + UI.icon('edit') + 'Edit this question</button>' : '');
    }
    function layout() {
      var w = scene.clientWidth, h = scene.clientHeight; if (!w || !h) return;
      ln = lens(sh, w, h); stillBox.innerHTML = still(sh, ln, w, h, m, sel);
      sh.roads.forEach(function (r, i) {
        var b = tags.children[i], cut = sh.cuts.filter(function (c) { return c.node === r.i; })[0], p = ln.proj([r.a.x + L / 2, 0, cut ? 1.42 + cut.w : 1.4]); b.style.left = p[0].toFixed(1) + 'px'; b.style.top = Math.min(p[1], h - 36).toFixed(1) + 'px';
      });
    }
    function scenery() {
      var k = Math.min(per(), m.nodes.length); from = Math.max(0, Math.min(from, m.nodes.length - k)); size = scene.clientWidth + 'x' + k;
      sh = shape(m, from, from + k);
      tags.innerHTML = sh.roads.map(function (r) {
        var n = m.nodes[r.i];
        return '<button type="button" data-i="' + r.i + '" aria-pressed="' + (r.i === sel) + '" class="' + (r.i === m.worst ? 'worst' : '') + '" title="' + esc(n.label) + '" aria-label="' + esc('Question ' + n.num + ': ' + n.label) + '">' + n.num + (m.data ? '<small>' + pct(n.at, m.starts) + '%</small>' : n.rule ? UI.icon('branch') : '') + '</button>';
      }).join('');
      var row = el.querySelector('[data-move-row]'); row.hidden = k >= m.nodes.length;
      el.querySelector('[data-range]').textContent = 'Questions ' + (from + 1) + ' to ' + (from + k) + ' of ' + m.nodes.length;
      el.querySelector('[data-prev]').disabled = from === 0; el.querySelector('[data-next]').disabled = from + k >= m.nodes.length;
      layout();
      if (stage) { stage.dispose(); stage = null; scene.classList.remove('nd-on'); }
      whenReady(function () {
        if (dead || stage) return;
        stage = ND.stage(scene, { fov: FOV, build: function (ctx) { api = build(ctx, sh, m, function () { return sel; }, function () { return ln; }); api.pick = function (ob) { if (ob.userData.node != null) select(ob.userData.node); }; return api; } });
      });
    }
    function whenReady(fn) { if (window.ND) fn(); else window.addEventListener('load', fn, { once: true }); }   // nd-stage.js is deferred
    function select(i) {
      sel = i;
      if (i < from || i >= from + sh.n) { from = i - Math.floor(sh.n / 2); scenery(); }
      else { Array.prototype.forEach.call(tags.children, function (b) { b.setAttribute('aria-pressed', String(+b.getAttribute('data-i') === i)); }); layout(); if (api) { api.tint(); if (stage) stage.redraw(); } }
      detail();
    }
    function click(e) {
      var b = e.target.closest('[data-i]'); if (b) { select(+b.getAttribute('data-i')); return; }
      if (e.target.closest('[data-prev]')) { from -= per(); scenery(); return; }
      if (e.target.closest('[data-next]')) { from += per(); scenery(); return; }
      if (e.target.closest('[data-edit]')) opts.onEdit(m.nodes[sel].id);
    }
    el.addEventListener('click', click);
    from = Math.max(0, sel - 3); scenery(); detail();
    var ro = new ResizeObserver(function () { var k = Math.min(per(), m.nodes.length); if (scene.clientWidth && size !== scene.clientWidth + 'x' + k) { if (size.split('x')[1] !== String(k)) scenery(); else { size = scene.clientWidth + 'x' + k; layout(); } } });
    ro.observe(scene);
    var retint = function () { if (api) { api.tint(); if (stage) stage.redraw(); } }, mo = new MutationObserver(retint), mq = matchMedia('(prefers-color-scheme: dark)');
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); mq.addEventListener('change', retint);
    return { select: select, destroy: function () { dead = true; ro.disconnect(); mo.disconnect(); mq.removeEventListener('change', retint); el.removeEventListener('click', click); if (stage) stage.dispose(); el.innerHTML = ''; } };
  };

  /* A made-up form for visitors (the landing page says it is an example). */
  FF.path.example = function () {
    var N = function (id, type, label, more) { return Object.assign({ id: id, type: type, label: label, key: id, props: {} }, more || {}); };
    var blocks = [N('name', 'short', 'Your name', { required: true }), N('come', 'yesno', 'Will you come on Saturday?', { required: true }),
      N('diet', 'choice', 'Anything you can\'t eat?', { options: [], logic: { match: 'all', rules: [{ q: 'come', op: 'eq', v: 'yes' }] } }), N('guests', 'number', 'How many guests?'),
      N('phone', 'phone', 'Phone number', { required: true }), N('song', 'short', 'One song you want to hear')];
    var rs = []; for (var i = 0; i < 20; i++) rs.push({ answers: { come: i % 5 < 3 ? 'yes' : 'no' } });
    return FF.path.model({ blocks: blocks, settings: {} }, { responses: rs, funnel: { views: 164, starts: 140, complete: 84, steps: [['name', 136], ['come', 131], ['diet', 126], ['guests', 121], ['phone', 88], ['song', 84]].map(function (s) { return { id: s[0], reached: s[1] }; }) } });
  };
})();
