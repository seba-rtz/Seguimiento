/* Entreno · app propia (antes, Salud › Entrenamiento en Tareas). Fechas, hoja y cuenta en base.js; nube en sync.js.
   Datos: { gym: { rut, mov, movd?, plan?, ses, cur } } o { gym: null } si aún no ha empezado. */
(function () {
  'use strict';
  var C = Core, B = Base, $ = B.$, esc = B.esc, byId = B.byId, longDate = B.longDate, dayWordAbs = B.dayWordAbs, DIAS = B.DIAS, MESES = B.MESES, openSheet = B.openSheet, closeSheet = B.closeSheet, toast = B.toast;
  var D = null, ui = { tab: 'ent', gopen: {}, mes: C.today().slice(0, 7) }, wakeLock = null;
  function save() { B.save(); }
  var top = { t: '', s: '' };
  function setTop(t, s) { top.t = t; top.s = s || ''; }
  function mmss(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + C.pad(s % 60); }
  function fmtDur(m) { m = Math.max(0, Math.round(m)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60 ? m % 60 + ' min' : ''); }
  var GTPL = [
    ['pecho', 'Pecho', [
      ['pinc', 'Press inclinado', 3, '6-10', '1', 150, 28, 2, [10, 10, 8]],
      ['pplano', 'Press plano', 3, '8-10', '1', 150, 24, 2, [10, 12, 10]],
      ['elat', 'Elevaciones laterales', 3, '12-15', '0', 120, 5, 1, [12, 13, 10]],
      ['pfran', 'Press francés mancuerna', 2, '10-12', '1', 120, 5, 1, [12, 10]],
      ['extri', 'Extensión tríceps cuerda', 2, '8-10', '0', 120, 10, 1, [10, 9]],
      ['rueda', 'Rueda abdominal', 2, '8-10', '0', 120, null, 1, [12]]]],
    ['espalda', 'Espalda', [
      ['remo', 'Remo barra prono', 3, '8-10', '1', 150, 20, 2, [10, 10, 10]],
      ['jalon', 'Jalón al pecho amplio', 3, '8-10', '0', 150, 30, 2, [10, 10, 10]],
      ['face', 'Face pull', 2, '10-12', '0', 120, 14, 1, [12, 12]],
      ['curl', 'Curl bíceps alterno', 2, '16-18', '1', 120, 8, 1, [16, 16]],
      ['martillo', 'Curl martillo', 2, '10-12', '1', 120, 7, 1, []],
      ['pallof', 'Press pallof', 2, '12-15', '0', 120, null, 1, []]]],
    ['pierna', 'Pierna', [
      ['sent', 'Sentadilla', 3, '6-8', '1', 150, 25, 2, [8, 8, 5]],
      ['pmr', 'Peso muerto rumano', 3, '8-10', '1', 150, 20, 2, [12, 12, 10]],
      ['hip', 'Hip thrust', 3, '10-12', '1', 150, 20, 2, [12, 12, 6]],
      ['sumo', 'Sentadilla sumo isquios', 3, '12-14', '0', 150, 15, 1, [12, null, 7]],
      ['crunch', 'Crunch en polea', 2, '10-12', '0', 120, 15, 1, [10, 7]]]]
  ];
  var GTPL_D = { pecho: '2026-11-11', espalda: '2026-11-11', pierna: '2026-11-03' }; // fecha de lo apuntado en Notion
  var GMOV = ['Acostarse hacia atrás + rodilla al pecho', 'Quitar arco + puente de glúteo', 'Gato-vaca', 'Cobra + postura del niño', 'Y-T-W', '90-90 de cadera',
    'Zancada profunda', 'Estiramiento de isquios', 'Abrirme de piernas', 'Bear walk', 'Monkey walk lateral', 'Gorilla walk', 'Lizard crawl'];
  var GREST = [45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300];
  function GY() {
    var g = D.gym;
    if (!g || typeof g !== 'object' || Array.isArray(g)) return null;
    if (!Array.isArray(g.rut)) g.rut = [];
    if (!Array.isArray(g.mov)) g.mov = [];
    if (!Array.isArray(g.ses)) g.ses = [];
    g.rut.forEach(function (r) { if (!Array.isArray(r.ex)) r.ex = []; r.ex.forEach(function (e) { if (!Array.isArray(e.last)) e.last = []; if (!(e.sets >= 1)) e.sets = 3; if (!(e.rest > 0)) e.rest = 90; if (!(e.step > 0)) e.step = 1; }); });
    if (g.cur && (typeof g.cur !== 'object' || !Array.isArray(g.cur.ex))) g.cur = null;
    return g;
  }
  function gymTemplate() {
    var g = { rut: [], mov: GMOV.slice(), ses: [], cur: null };
    GTPL.forEach(function (r) {
      var rr = { id: r[0], n: r[1], ex: r[2].map(function (e) { return { id: e[0], n: e[1], sets: e[2], r: e[3], rir: e[4], rest: e[5], kg: e[6], step: e[7], last: e[8].slice() }; }) };
      g.rut.push(rr);
      g.ses.push({ id: C.uid(), rut: rr.id, n: rr.n, d: GTPL_D[rr.id], st: 0, en: 0, mov: false, src: 'notion',
        ex: rr.ex.filter(function (e) { return e.last.length; }).map(function (e) { return { id: e.id, n: e.n, kg: e.kg, reps: e.last.filter(function (x) { return x != null; }) }; }) });
    });
    return g;
  }
  function rutById(id) { var g = GY(); return g ? byId(g.rut, id) : null; }
  function gExFind(id) { var g = GY(), r = null; (g ? g.rut : []).forEach(function (x) { var e = byId(x.ex, id); if (e && !r) r = { r: x, e: e }; }); return r; }
  function kgTxt(k) { return k == null ? '' : String(Math.round(k * 100) / 100).replace('.', ','); }
  function mmss(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + C.pad(s % 60); }
  function gCurEx(id, mk) {
    var cur = GY().cur, s = byId(cur.ex, id);
    if (!s && mk) { var f = gExFind(id); s = { id: id, kg: f ? f.e.kg : null, reps: [], ok: false }; cur.ex.push(s); }
    return s;
  }
  function gNext() {
    var g = GY(); if (!g || !g.rut.length) return null;
    var real = g.ses.filter(function (s) { return !s.src; }), last = real[real.length - 1] || g.ses[g.ses.length - 1];
    var i = last ? g.rut.map(function (r) { return r.id; }).indexOf(last.rut) : -1;
    return g.rut[(i + 1) % g.rut.length];
  }
  // v73: plan de la semana (5 entrenos). Por defecto, con las rutinas Pecho, Espalda y Pierna: Pecho, Espalda, Pierna, Pecho, Espalda;
  // con otras rutinas, se repiten en su orden hasta 5. Lo hecho = entrenos de esta semana (lunes a domingo), en orden.
  function gWeek(g, td) {
    var ids = g.rut.map(function (r) { return r.id; }), plan = [];
    if (Array.isArray(g.plan) && g.plan.length) plan = g.plan.map(rutById).filter(Boolean);
    if (!plan.length && g.rut.length) for (var i = 0; i < 5; i++) plan.push(g.rut[i % g.rut.length]);
    var mon = C.mondayOf(td), done = g.ses.filter(function (s) { return !s.src && s.d >= mon && s.d <= td && ids.indexOf(s.rut) >= 0; })
      .sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : (a.st || 0) - (b.st || 0); });
    var next = done.length < plan.length ? plan[done.length] : gNext();
    return { plan: plan, done: done, next: next };
  }
  function gLastOf(rid) { var g = GY(), L = g.ses.filter(function (s) { return s.rut === rid; }); return L[L.length - 1] || null; }
  // Historial de un ejercicio: [{ d, kg, reps }] de más antiguo a más nuevo
  function gHist(eid) {
    var out = [];
    GY().ses.slice().sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : a.st - b.st; }).forEach(function (s) {
      s.ex.forEach(function (x) { if (x.id === eid && x.reps && x.reps.length) out.push({ d: s.d, kg: x.kg, reps: x.reps, src: s.src }); });
    });
    return out;
  }
  function gDelta(a, b) { // a = ahora, b = antes
    if (a == null || b == null) return '';
    var d = Math.round((a - b) * 100) / 100;
    return d === 0 ? '=' : (d > 0 ? '+' : '−') + kgTxt(Math.abs(d)) + ' kg';
  }
  function gDeltaCls(t) { return t === '=' ? 'eq' : t.charAt(0) === '+' ? 'up' : t ? 'dn' : ''; }
  var gEl = 0; // reloj del descanso

  function wake(on) {
    try {
      if (on && !wakeLock && navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').then(function (w) { wakeLock = w; w.addEventListener('release', function () { wakeLock = null; }); }, function () {});
      if (!on && wakeLock) { wakeLock.release(); wakeLock = null; }
    } catch (e) {}
  }
  function viewGymRun(g) {
    var cur = g.cur, r = rutById(cur.rut);
    setTop(r.n, 'En marcha · <span data-gel>' + fmtDur((Date.now() - cur.st) / 60000) + '</span>');
    var h = gRestBar(cur);
    r.ex.forEach(function (e) {
      var s = byId(cur.ex, e.id) || { kg: e.kg, reps: [], ok: false }, n = Math.max(e.sets, s.reps.length);
      var info = (e.r ? e.r : '') + (e.rir !== '' && e.rir != null ? (e.r ? ' · ' : '') + 'RIR ' + esc(e.rir) : '');
      if (s.ok && !ui.gopen[e.id]) {
        var dn = s.reps.filter(function (x) { return x != null; });
        h += '<button class="card gyex done" data-a="gexopen" data-id="' + e.id + '"><span class="gyck">✓</span><span class="gyexn"><b>' + esc(e.n) + '</b><small>' + (s.kg != null ? kgTxt(s.kg) + ' kg · ' : '') + (dn.length ? dn.join(' · ') : 'sin series') + '</small></span></button>';
        return;
      }
      var dl = e.kg != null && s.kg != null ? gDelta(s.kg, e.kg) : '';
      // v76 (pedido por el usuario): el peso va a la derecha del nombre, a su altura; al tocarlo sale una fila de pesos alrededor (como las reps).
      // Sin − / + ni «=»: la diferencia con la vez anterior solo sale debajo de las series si has cambiado el peso.
      h += '<div class="card gyex"><div class="gyexh"><span class="gyexn"><b>' + esc(e.n) + '</b><small>' + info + '</small></span>' +
        (s.kg != null ? '<button class="gykgp" data-a="gkgset" data-id="' + e.id + '" aria-label="Cambiar peso"><b>' + kgTxt(s.kg) + '</b><small>kg</small></button>' : '') +
        '<button class="gyok' + (s.ok ? ' on' : '') + '" data-a="gexok" data-id="' + e.id + '" aria-label="Ejercicio completado">✓</button></div>';
      h += '<div class="gysets">';
      for (var i = 0; i < n; i++) {
        var v = s.reps[i], pv = e.last[i];
        h += '<button class="gyset' + (v != null ? ' ok' : '') + '" data-a="gset" data-id="' + e.id + '" data-v="' + i + '"><b>' + (v != null ? v : '–') + '</b><small>ant. ' + (pv != null ? pv : '–') + '</small></button>';
      }
      h += '</div>' + (dl && gDeltaCls(dl) !== 'eq' ? '<div class="gydl gyd ' + gDeltaCls(dl) + '">' + dl + ' respecto a la vez anterior</div>' : '') + '</div>';
    });
    h += '<button class="btn block gytest" data-a="gsndopen">Sonido del descanso: ' + gSndName() + '</button><button class="btn primary block gyfin" data-a="gfin">Terminar entreno</button><button class="btn block gydisc" data-a="gdiscard">Descartar entreno</button>';
    return h;
  }
  function gProg(eid) {
    var f = gExFind(eid), H = gHist(eid), e = f ? f.e : null;
    var name = e ? e.n : (H[0] && H[0].n) || 'Ejercicio';
    var h = '<h2>' + esc(name) + '</h2>';
    if (!H.length) { openSheet(h + '<div class="empty">Aún no hay registros de este ejercicio.</div><div class="actions"><button class="btn block" data-a="close">Cerrar</button></div>', 'tall'); return; }
    var wkg = H.some(function (x) { return x.kg != null; });
    var val = function (x) { return wkg ? (x.kg || 0) : Math.max.apply(null, x.reps); };
    var first = H[0], last = H[H.length - 1], prev = H[H.length - 2];
    var tiles = [];
    if (wkg) {
      var mx = H.reduce(function (a, x) { return x.kg != null && (a == null || x.kg > a.kg || (x.kg === a.kg && Math.max.apply(null, x.reps) > Math.max.apply(null, a.reps))) ? x : a; }, null);
      var rm = 0; H.forEach(function (x) { x.reps.forEach(function (r) { if (x.kg != null) rm = Math.max(rm, x.kg * (1 + r / 30)); }); });
      tiles.push(['Peso máximo', kgTxt(mx.kg) + ' kg × ' + Math.max.apply(null, mx.reps), dayWordAbs(mx.d)]);
      tiles.push(['Máximo estimado', '≈ ' + kgTxt(Math.round(rm)) + ' kg', 'a 1 repetición']);
      tiles.push(['Desde el principio', gDelta(last.kg, first.kg), 'desde ' + dayWordAbs(first.d)]);
      tiles.push(['Con la anterior', prev ? gDelta(last.kg, prev.kg) : '—', prev ? dayWordAbs(prev.d) : 'solo hay un registro']);
    } else {
      var br = 0; H.forEach(function (x) { br = Math.max(br, Math.max.apply(null, x.reps)); });
      tiles.push(['Mejor serie', br + ' reps', '']);
      tiles.push(['Registros', String(H.length), 'desde ' + dayWordAbs(first.d)]);
    }
    h += '<div class="gytiles">' + tiles.map(function (t) { return '<div><small>' + t[0] + '</small><b class="' + (/kg$/.test(t[1]) && /^[+−=]/.test(t[1]) ? gDeltaCls(t[1]) : t[1] === '=' ? 'eq' : '') + '">' + t[1] + '</b>' + (t[2] ? '<span>' + esc(t[2]) + '</span>' : '') + '</div>'; }).join('') + '</div>';
    if (H.length > 1) {
      var vs = H.map(val), lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs); if (hi === lo) { hi += 1; lo -= 1; }
      var W = 300, Hh = 110, pts = vs.map(function (v, i) { return [12 + i * (W - 24) / (vs.length - 1), 10 + (1 - (v - lo) / (hi - lo)) * (Hh - 20)]; });
      h += '<div class="gychart"><svg viewBox="0 0 ' + W + ' ' + Hh + '" preserveAspectRatio="none"><polyline points="' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '"/>' +
        pts.map(function (p) { return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3.5"/>'; }).join('') + '</svg>' +
        '<div class="gyax"><span>' + (wkg ? kgTxt(Math.max.apply(null, vs)) + ' kg' : Math.max.apply(null, vs) + ' reps') + '</span><span>' + (wkg ? kgTxt(Math.min.apply(null, vs)) + ' kg' : Math.min.apply(null, vs) + ' reps') + '</span></div></div>';
    }
    h += '<div class="lbl">Historial</div><div class="gyhist">' + H.slice().reverse().map(function (x) {
      return '<div><span>' + esc(dayWordAbs(x.d)) + (x.src ? ' <small>(Notion)</small>' : '') + '</span><b>' + (x.kg != null ? kgTxt(x.kg) + ' kg' : '') + '</b><span>' + x.reps.join(' · ') + '</span></div>';
    }).join('') + '</div><div class="actions"><button class="btn block" data-a="close">Cerrar</button></div>';
    openSheet(h, 'tall');
  }
  function gSes(id) {
    var s = byId(GY().ses, id); if (!s) return;
    openSheet('<h2>' + esc(s.n) + '</h2><div class="note" style="margin:-6px 0 10px">' + esc(longDate(s.d)) + (s.en && s.st ? ' · ' + fmtDur((s.en - s.st) / 60000) : '') + (s.mov ? ' · movilidad ✓' : '') + '</div><div class="gyhist">' +
      s.ex.map(function (x) { return '<div><span>' + esc(x.n) + '</span><b>' + (x.kg != null ? kgTxt(x.kg) + ' kg' : '') + '</b><span>' + x.reps.join(' · ') + '</span></div>'; }).join('') +
      '</div><div class="actions"><button class="btn danger block" data-a="gsesdel" data-id="' + s.id + '">Borrar este entreno</button><button class="btn block" data-a="close">Cerrar</button></div>', 'tall');
  }
  /* ---------- Editar rutinas, ejercicios y movilidad ---------- */
  function gRestBar(cur) {
    var rs = cur.rest;
    if (!rs) return '<div id="gyrest" class="hidden"></div>';
    var left = (rs.end - Date.now()) / 1000;
    if (left <= 0) return '<div id="gyrest" class="gyrest go"><b>¡Siguiente serie!</b><button class="gyrb" data-a="grestskip" aria-label="Cerrar">✕</button></div>';
    var p = Math.max(0, Math.min(1, 1 - left / rs.len));
    return '<div id="gyrest" class="gyrest"><span class="gyrl">Descanso</span><b data-grt>' + mmss(left) + '</b><button class="gyrb" data-a="grestm30">−30 s</button><button class="gyrb" data-a="grest30">+30 s</button><button class="gyrb" data-a="grestskip">Saltar</button>' +
      '<i class="gybar"><i data-grp style="width:' + (p * 100).toFixed(1) + '%"></i></i></div>';
  }
  // Pitido al terminar el descanso (v79). Se usa un reproductor de audio (como un vídeo o una canción), no «sonido de fondo»:
  // así el iPhone lo deja sonar aunque esté en modo silencio. El reproductor se «desbloquea» con el primer toque.
  // v2: el sonido lo elige el usuario (D.gym.snd) entre grabaciones reales (carpeta s/, de la Versilian Community Sample Library, dominio público CC0).
  // Se cargan enteras y se guardan en la caché, así suenan sin conexión.
  var SNDS = [['marimba', 'Marimba', 'Madera cálida, sube dos veces'], ['campana', 'Campana', 'Dos toques, tin-ton'], ['cuenco', 'Campanilla de mano', 'Nepalí, dos toques que se apagan'],
    ['kalimba', 'Kalimba', 'Láminas pulsadas con los dedos'], ['madera', 'Tambor de madera', 'Golpes secos'], ['arpa', 'Arpa', 'Cuerdas, suave'], ['silbato', 'Silbato', 'Uno de verdad, con bolita']];
  var sndU = {}; // sonido -> dirección local ya cargada
  function gSnd() { var k = D.gym && D.gym.snd; return SNDS.some(function (x) { return x[0] === k; }) ? k : 'marimba'; }
  function gSndName() { var k = gSnd(); return SNDS.filter(function (x) { return x[0] === k; })[0][1]; }
  function gLoad(k) {
    if (sndU[k]) return Promise.resolve(sndU[k]);
    return fetch('s/' + k + '.wav').then(function (r) { if (!r.ok) throw new Error('sonido'); return r.blob(); }).then(function (b) { return sndU[k] = URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); });
  }
  function openSnd() {
    SNDS.forEach(function (x) { gLoad(x[0]).catch(function () {}); });
    var c = gSnd();
    openSheet(B.head('Sonido del descanso') + '<div class="note" style="margin:0 0 10px">Toca uno para oírlo. Se queda puesto el último que toques.</div><div class="card">' + SNDS.map(function (x) {
      return '<button class="li" data-a="gsnd" data-v="' + x[0] + '" aria-pressed="' + (x[0] === c) + '"><span>' + x[1] + '<small>' + x[2] + '</small></span>' + (x[0] === c ? '<em class="sndok">✓</em>' : '') + '</button>';
    }).join('') + '</div>');
  }
  function gAud() {
    var k = gSnd(), u = sndU[k];
    if (!u) { gLoad(k).catch(function () {}); return gAud.a && gAud.k ? gAud.a : null; }
    if (!gAud.a) { try { var a = new Audio(u); a.preload = 'auto'; a.setAttribute('playsinline', ''); gAud.a = a; gAud.k = k; } catch (e) { gAud.a = null; } }
    else if (gAud.k !== k) { gAud.a.src = u; gAud.k = k; } // mismo reproductor: sigue desbloqueado
    return gAud.a;
  }
  function gUnlock() { // en un toque: deja el reproductor listo para sonar luego sin toque
    try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) {}
    var a = gAud(); if (!a || gAud.ok || gAud.busy) return;
    gAud.busy = true; a.muted = true;
    try {
      var pr = a.play();
      var done = function () { gAud.busy = false; a.muted = false; if (gAud.want) return; a.pause(); a.currentTime = 0; };
      if (pr && pr.then) pr.then(function () { gAud.ok = true; done(); }, function () { gAud.busy = false; a.muted = false; }); else { gAud.ok = true; done(); }
    } catch (e) { gAud.busy = false; a.muted = false; }
  }
  function gBeep() {
    var a = gAud();
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    if (a) { try { gAud.want = true; a.onended = function () { gAud.want = false; }; a.muted = false; a.volume = 1; a.currentTime = 0; var pr = a.play(); if (pr && pr.catch) pr.catch(function (e) { if (!e || e.name !== 'AbortError') gBeepWA(); }); } catch (e) { gBeepWA(); } } else gBeepWA();
  }
  function gBeepWA() { // reserva: sonido sintetizado
    try {
      var A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      var ac = gBeepWA.ac || (gBeepWA.ac = new A()); if (ac.state !== 'running' && ac.resume) ac.resume();
      [[0, 784], [0.18, 988], [0.36, 1175]].forEach(function (z) { // toque suave
        var t = ac.currentTime + 0.05 + z[0], o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = z[1]; o.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7); o.start(t); o.stop(t + 0.75);
      });
    } catch (e) {}
  }
  setTimeout(function () { gAud(); }, 1500); // el elegido, listo desde el principio
  function gSched() { gUnlock(); ui.gsched = 0; }
  document.addEventListener('touchend', function () { if (D.gym && D.gym.cur) gUnlock(); }, { passive: true });
  document.addEventListener('click', function () { if (D.gym && D.gym.cur) gUnlock(); }, true);
  setInterval(function () {
    if (document.visibilityState !== 'visible') return;
    var g = D.gym, cur = g && g.cur; if (!cur) return;
    if (ui.tab !== 'ent') { var rs0 = cur.rest; if (rs0 && rs0.end <= Date.now() && ui.gbeep !== rs0.end) { ui.gbeep = rs0.end; if (ui.gsched !== rs0.end && Date.now() - rs0.end < 3000) gBeep(); toast('Descanso terminado: ¡siguiente serie!'); } return; }
    [].forEach.call(document.querySelectorAll('[data-gel]'), function (e) { e.textContent = fmtDur((Date.now() - cur.st) / 60000); });
    var rs = cur.rest; if (!rs) return;
    var left = (rs.end - Date.now()) / 1000;
    if (left <= 0) {
      if (ui.gbeep !== rs.end) { ui.gbeep = rs.end; if (left > -3 && ui.gsched !== rs.end) gBeep(); else if (left > -3) { try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) {} } var b = $('gyrest'); if (b) b.outerHTML = gRestBar(cur); }
      return;
    }
    var t = document.querySelector('[data-grt]'), p = document.querySelector('[data-grp]');
    if (!t) { var b2 = $('gyrest'); if (b2) b2.outerHTML = gRestBar(cur); return; }
    t.textContent = mmss(left); if (p) p.style.width = ((1 - left / rs.len) * 100).toFixed(1) + '%';
  }, 250);
  function gRepaintRest() { var b = $('gyrest'), cur = GY() && GY().cur; if (b && cur) b.outerHTML = gRestBar(cur); }

  // v78: descanso según el tipo de ejercicio. Multiarticulares 2:30; analíticos (curl, elevaciones, extensiones…) 2:00.
  function gMulti(n) {
    n = String(n || '');
    if (/curl|elevaci|franc[eé]s|extensi|tr[ií]ceps|face ?pull|pallof|crunch|rueda|abdominal|apertur|cruce|contractor|femoral|cu[aá]driceps|gemel|p[aá]jaro|encogim|pullover|lateral|patada|aductor|abductor/i.test(n)) return false;
    return /press|sentadilla|peso muerto|remo|jal[oó]n|dominad|fondos|thrust|prensa|zancad|b[uú]lgara|pull.?up|chin|militar|banca|good ?morning|buenos d[ií]as/i.test(n);
  }
  function gRestOf(n) { return gMulti(n) ? 150 : 120; }
  function gStart(rid) {
    var g = GY(), r = rutById(rid); if (!g || !r) return;
    if (g.cur) { alert('Ya tienes un entreno en marcha.'); return; }
    gUnlock();
    if (!g.rest2) { g.rut.forEach(function (x) { x.ex.forEach(function (e) { e.rest = gRestOf(e.n); }); }); g.rest2 = 1; }
    g.cur = { id: C.uid(), rut: r.id, d: C.today(), st: Date.now(), mov: g.movd === C.today(), ex: r.ex.map(function (e) { return { id: e.id, kg: e.kg, reps: [], ok: false }; }), rest: null };
    ui.gopen = {}; save(); render(); $('main').scrollTop = 0;
  }
  function gMovSheet() {
    var g = GY(), cur = g.cur;
    openSheet(B.head('Movilidad', '<button class="tks" data-a="gmoved">Editar</button>') + '<ul class="gymovl">' + g.mov.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ul>' +
      (g.mov.length ? '' : '<div class="note">Tu lista está vacía. Pulsa «Editar» para escribirla.</div>') +
      '<div class="actions"><button class="btn primary block" data-a="gmovok">' + (g.movd === C.today() ? 'Quitar la marca' : 'Hecho') + '</button><button class="btn block" data-a="close">Cerrar</button></div>', 'tall');
  }
  function gPicker() {
    var p = ui.gp, f = gExFind(p.ex); if (!f) return;
    var s = gCurEx(p.ex), cur = s && s.reps[p.i], prev = f.e.last[p.i];
    var h = '<h2>' + esc(f.e.n) + ' · serie ' + (p.i + 1) + '</h2><div class="note" style="margin:-6px 0 12px">' + (prev != null ? 'La vez anterior: ' + prev + ' reps' : 'Sin dato de la vez anterior') + (f.e.r ? ' · objetivo ' + esc(f.e.r) : '') + '</div><div class="gypick">' +
      '<button class="gyarr" data-a="gshift" data-v="-5" aria-label="Menos">‹</button>';
    for (var n = p.from; n < p.from + 10; n++) h += '<button class="gyn' + (n === prev ? ' prev' : '') + (n === cur ? ' on' : '') + '" data-a="gpick" data-v="' + n + '">' + n + '</button>';
    h += '<button class="gyarr" data-a="gshift" data-v="5" aria-label="Más">›</button></div>' +
      '<div class="actions">' + (cur != null ? '<button class="btn danger block" data-a="gunset">Quitar esta serie</button>' : '') + '<button class="btn block" data-a="close">Cancelar</button></div>';
    openSheet(h);
  }
  // v76: selector de peso como el de las reps: 10 pesos de 0,5 en 0,5 alrededor del actual, ‹ › para pasar de 5 en 5 kg y «Otro peso» para escribirlo
  function gKgPicker() {
    var w = ui.gw, f = gExFind(w.ex); if (!f) return;
    var s = gCurEx(w.ex), cur = s ? s.kg : f.e.kg, prev = f.e.kg;
    var h = '<div class="tkh"><button class="tkx tkc" data-a="close" aria-label="Cerrar">✕</button><b>' + esc(f.e.n) + '</b><span style="width:34px"></span></div>' +
      '<div class="note" style="margin:-4px 2px 12px">' + (prev != null ? 'La vez anterior: ' + kgTxt(prev) + ' kg' : 'Sin dato de la vez anterior') + '</div><div class="gypick">' +
      '<button class="gyarr" data-a="gwshift" data-v="-5" aria-label="Menos">‹</button>';
    for (var k = 0; k < 10; k++) {
      var val = Math.round((w.from + k * 0.5) * 100) / 100, d = prev != null ? Math.round((val - prev) * 100) / 100 : null;
      h += '<button class="gyn gykn' + (val === prev ? ' prev' : '') + (val === cur ? ' on' : '') + '" data-a="gwpick" data-v="' + val + '">' + kgTxt(val) + '</button>';
    }
    h += '<button class="gyarr" data-a="gwshift" data-v="5" aria-label="Más">›</button></div>' +
      '<div class="lbl">Otro peso (kg)</div><div class="qadd" style="margin:0"><input id="gy-kg" inputmode="decimal" placeholder="Por ejemplo 44,5" autocomplete="off"><button class="qaddb" data-a="gkgsave" aria-label="Guardar">✓</button></div>';
    openSheet(h);
  }
  function gOpenPicker(eid, i) {
    var f = gExFind(eid); if (!f) return;
    var s = gCurEx(eid), base = (s && s.reps[i] != null) ? s.reps[i] : f.e.last[i] != null ? f.e.last[i] : (s && s.reps[i - 1] != null) ? s.reps[i - 1] : parseInt(f.e.r, 10) || 10;
    ui.gp = { ex: eid, i: i, from: Math.max(1, base - 4) };
    gUnlock(); gPicker();
  }
  function gSetReps(n) {
    var p = ui.gp, f = gExFind(p.ex), cur = GY().cur; if (!f || !cur) return;
    var s = gCurEx(p.ex, true), was = s.reps[p.i] != null;
    while (s.reps.length < p.i) s.reps.push(null);
    s.reps[p.i] = n;
    var need = Math.max(f.e.sets, s.reps.length), all = true;
    for (var i = 0; i < need; i++) if (s.reps[i] == null) all = false;
    if (all) s.ok = true;
    if (!was) { cur.rest = { end: Date.now() + f.e.rest * 1000, len: f.e.rest }; ui.gbeep = 0; gSched(); }
    if (all) delete ui.gopen[p.ex];
    closeSheet(); save(); render();
  }
  function gFinish() {
    var g = GY(), cur = g.cur, r = rutById(cur.rut), n = 0;
    cur.ex.forEach(function (s) { s.reps.forEach(function (x) { if (x != null) n++; }); });
    if (!n) { if (confirm('No has marcado ninguna serie. ¿Salir sin guardar este entreno?')) { g.cur = null; save(); render(); } return; }
    var marks = [], chg = [], sx = [];
    r.ex.forEach(function (e) {
      var s = byId(cur.ex, e.id); if (!s) return;
      var reps = s.reps.filter(function (x) { return x != null; });
      if (!reps.length) return;
      var H = gHist(e.id), best = Math.max.apply(null, reps);
      if (s.kg != null) {
        var mx = -1, atMx = 0; H.forEach(function (x) { if (x.kg != null && x.kg > mx) { mx = x.kg; atMx = 0; } if (x.kg === mx) atMx = Math.max(atMx, Math.max.apply(null, x.reps)); });
        if (H.length && s.kg > mx) marks.push(esc(e.n) + ': nuevo peso máximo, ' + kgTxt(s.kg) + ' kg');
        else if (H.length && s.kg === mx && best > atMx) marks.push(esc(e.n) + ': más reps con ' + kgTxt(s.kg) + ' kg (' + best + ')');
        var d = gDelta(s.kg, e.kg); if (d && d !== '=') chg.push(esc(e.n) + ' <span class="gyd ' + gDeltaCls(d) + '">' + d + '</span>');
        e.kg = s.kg;
      } else if (H.length) {
        var mr = 0; H.forEach(function (x) { mr = Math.max(mr, Math.max.apply(null, x.reps)); });
        if (best > mr) marks.push(esc(e.n) + ': récord de reps (' + best + ')');
      }
      e.last = reps.slice();
      sx.push({ id: e.id, n: e.n, kg: s.kg, reps: reps });
    });
    var en = Date.now();
    g.ses.push({ id: cur.id, rut: r.id, n: r.n, d: cur.d, st: cur.st, en: en, mov: !!cur.mov, ex: sx });
    g.cur = null; save(); render();
    openSheet('<h2>Entreno guardado</h2><div class="gysum"><div><b>' + fmtDur((en - cur.st) / 60000) + '</b><small>duración</small></div><div><b>' + n + '</b><small>series</small></div><div><b>' + (cur.mov ? '✓' : '–') + '</b><small>movilidad</small></div></div>' +
      (marks.length ? '<div class="lbl">Nuevas marcas</div><ul class="gymovl">' + marks.map(function (m) { return '<li>' + m + '</li>'; }).join('') + '</ul>' : '') +
      (chg.length ? '<div class="lbl">Pesos cambiados</div><ul class="gymovl">' + chg.map(function (m) { return '<li>' + m + '</li>'; }).join('') + '</ul>' : '') +
      '<div class="actions"><button class="btn primary block" data-a="close">Listo</button></div>');
  }
  function gRutEd(rid) {
    var r = rutById(rid); if (!r) return;
    ui.gred = rid;
    openSheet('<h2>Rutina</h2><div class="lbl">Nombre</div><input id="gy-rn" maxlength="40" value="' + esc(r.n) + '">' +
      '<div class="lbl">Ejercicios</div><div class="gylist">' + r.ex.map(function (e, i) {
        return '<div class="gyrow"><button class="gyrowm" data-a="gexed" data-id="' + e.id + '"><b>' + esc(e.n) + '</b><small>' + e.sets + ' × ' + esc(e.r || '—') + ' · ' + mmss(e.rest) + (e.kg != null ? ' · ' + kgTxt(e.kg) + ' kg' : ' · sin peso') + '</small></button>' +
          '<button class="gymv" data-a="gexmv" data-id="' + e.id + '" data-v="-1"' + (i ? '' : ' disabled') + ' aria-label="Subir">↑</button><button class="gymv" data-a="gexmv" data-id="' + e.id + '" data-v="1"' + (i < r.ex.length - 1 ? '' : ' disabled') + ' aria-label="Bajar">↓</button></div>';
      }).join('') + '<button class="gyrow" data-a="gexadd"><span><b>＋ Añadir ejercicio</b></span></button></div>' +
      '<div class="actions"><button class="btn primary block" data-a="grutsave">Hecho</button><button class="btn danger block" data-a="grutdel">Eliminar rutina</button></div>', 'tall');
  }
  function gRutName() { var r = rutById(ui.gred), i = $('gy-rn'); if (r && i && i.value.trim()) r.n = i.value.trim().slice(0, 40); }
  function gExEd(eid) {
    var f = gExFind(eid), e = f ? f.e : { n: '', sets: 3, r: '8-10', rir: '1', rest: 120, kg: 10, step: 1 };
    ui.gee = eid || null;
    var sel = function (id, L, v, lab) { return '<select id="' + id + '">' + L.map(function (x) { return '<option value="' + x + '"' + (x === v ? ' selected' : '') + '>' + lab(x) + '</option>'; }).join('') + '</select>'; };
    openSheet('<h2>' + (eid ? 'Ejercicio' : 'Nuevo ejercicio') + '</h2><div class="lbl">Nombre</div><input id="gy-en" maxlength="50" value="' + esc(e.n) + '" placeholder="Press militar">' +
      '<div class="gy2"><div><div class="lbl">Series</div>' + sel('gy-es', [1, 2, 3, 4, 5, 6], e.sets, String) + '</div><div><div class="lbl">Reps (objetivo)</div><input id="gy-er" maxlength="12" value="' + esc(e.r || '') + '" placeholder="8-10"></div></div>' +
      '<div class="gy2"><div><div class="lbl">RIR</div><input id="gy-ei" maxlength="6" value="' + esc(e.rir == null ? '' : e.rir) + '" placeholder="1"></div><div><div class="lbl">Descanso</div>' + sel('gy-et', GREST.indexOf(e.rest) < 0 ? GREST.concat([e.rest]).sort(function (a, b) { return a - b; }) : GREST, e.rest, mmss) + '</div></div>' +
      '<div class="gy2"><div><div class="lbl">Peso (kg; vacío = sin peso)</div><input id="gy-ek" inputmode="decimal" value="' + kgTxt(e.kg) + '" placeholder="sin peso"></div><div class="hidden"><div class="lbl">Al tocar − / +</div>' + sel('gy-ep', [0.5, 1, 1.25, 2, 2.5, 5], e.step, function (x) { return kgTxt(x) + ' kg'; }) + '</div></div>' +
      '<div class="actions"><button class="btn primary block" data-a="gexsave">Guardar</button>' + (eid ? '<button class="btn danger block" data-a="gexdel">Eliminar ejercicio</button>' : '') + '<button class="btn block" data-a="gexback">Cancelar</button></div>', 'tall');
  }
  function gNum(s) { s = String(s || '').trim().replace(',', '.'); if (!s) return null; var n = parseFloat(s); return isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN; }
  function gExSave() {
    var r = rutById(ui.gred); if (!r) return;
    var n = $('gy-en').value.trim().slice(0, 50), kg = gNum($('gy-ek').value);
    if (!n) { alert('Ponle un nombre al ejercicio.'); return; }
    if (kg !== kg) { alert('El peso tiene que ser un número (por ejemplo 22,5) o quedar vacío.'); return; }
    var e = ui.gee ? byId(r.ex, ui.gee) : null;
    if (!e) { e = { id: C.uid(), last: [] }; r.ex.push(e); }
    e.n = n; e.sets = +$('gy-es').value || 3; e.r = $('gy-er').value.trim().slice(0, 12); e.rir = $('gy-ei').value.trim().slice(0, 6);
    e.rest = +$('gy-et').value || 90; e.kg = kg; e.step = +$('gy-ep').value || 1;
    var cur = GY().cur; if (cur && cur.rut === r.id) { var s = byId(cur.ex, e.id); if (!s) cur.ex.push({ id: e.id, kg: e.kg, reps: [], ok: false }); else if (!s.reps.some(function (x) { return x != null; })) s.kg = e.kg; }
    save(); render(); gRutEd(r.id);
  }

  function gymAct(a, el) {
    var g = GY(), id = el.dataset.id, v = el.dataset.v, cur = g && g.cur, s, f;
    switch (a) {
      case 'gtpl': D.gym = gymTemplate(); save(); render(); break;
      case 'gblank': D.gym = { rut: [{ id: C.uid(), n: 'Rutina 1', ex: [] }], mov: [], ses: [], cur: null }; save(); ui.tab = 'rut'; render(); break;
      case 'gstart': ui.tab = 'ent'; gStart(id); break;
      case 'gmov': gMovSheet(); break;
      case 'gmovok': // v69: la movilidad se marca fuera del entreno (g.movd = día en que se hizo); si hay un entreno en marcha, cuenta en él
        if (g.movd === C.today()) delete g.movd; else g.movd = C.today();
        if (cur) cur.mov = g.movd === C.today();
        save(); closeSheet(); render(); break;
      case 'gkg':
        f = gExFind(id); if (!f || !cur) break; s = gCurEx(id, true);
        s.kg = Math.max(0, Math.round(((s.kg || 0) + (+v) * (f.e.step || 1)) * 100) / 100); save(); render(); break;
      case 'gkgset': {
        f = gExFind(id); s = cur && gCurEx(id); if (!f || !cur) break; ui.gk = id;
        var b0 = s && s.kg != null ? s.kg : f.e.kg || 0;
        ui.gw = { ex: id, from: Math.max(0, Math.round(b0 * 2) / 2 - 2) }; gUnlock(); gKgPicker(); break;
      }
      case 'gwshift': ui.gw.from = Math.max(0, ui.gw.from + (+v)); gKgPicker(); break;
      case 'gwpick': gCurEx(ui.gw.ex, true).kg = +v; closeSheet(); save(); render(); break;
      case 'gkgsave':
        var k = gNum($('gy-kg').value); if (k == null || k !== k) { alert('Escribe un número, por ejemplo 22,5.'); break; }
        gCurEx(ui.gk, true).kg = k; closeSheet(); save(); render(); break;
      case 'gset': gOpenPicker(id, +v); break;
      case 'gshift': ui.gp.from = Math.max(1, ui.gp.from + (+v)); gPicker(); break;
      case 'gpick': gSetReps(+v); break;
      case 'gunset':
        s = gCurEx(ui.gp.ex); if (s) { s.reps[ui.gp.i] = null; while (s.reps.length && s.reps[s.reps.length - 1] == null) s.reps.pop(); s.ok = false; }
        closeSheet(); save(); render(); break;
      case 'gexok': s = gCurEx(id, true); s.ok = !s.ok; delete ui.gopen[id]; save(); render(); break;
      case 'gexopen': ui.gopen[id] = 1; render(); break;
      case 'grest30': if (cur && cur.rest) { gUnlock(); cur.rest.end += 30000; cur.rest.len += 30; gSched(); save(); gRepaintRest(); } break;
      case 'grestm30': if (cur && cur.rest) { gUnlock(); cur.rest.end = Math.max(Date.now(), cur.rest.end - 30000); gSched(); save(); gRepaintRest(); } break;
      case 'gsndopen': openSnd(); break;
      case 'gsnd': if (D.gym) { D.gym.snd = v; save(); } if (sndU[v]) gBeep(); else gLoad(v).then(gBeep, function () { B.toast('No se ha podido cargar. Comprueba la conexión.'); }); openSnd(); break;
      case 'grestskip': if (cur) { cur.rest = null; gSched(); save(); gRepaintRest(); } break;
      case 'gfin': if (cur) gFinish(); break;
      case 'gdiscard': if (cur && confirm('¿Descartar este entreno? No se guardará nada de lo marcado hoy.')) { g.cur = null; save(); render(); } break;
      case 'gprog': gProg(id); break;
      case 'gses': gSes(id); break;
      case 'gsesdel': if (confirm('¿Borrar este entreno del historial?')) { g.ses = g.ses.filter(function (x) { return x.id !== id; }); save(); closeSheet(); render(); } break;
      case 'gred': gRutEd(id); break;
      case 'gradd': var nr = { id: C.uid(), n: 'Rutina ' + (g.rut.length + 1), ex: [] }; g.rut.push(nr); save(); render(); gRutEd(nr.id); break;
      case 'grutsave': gRutName(); save(); closeSheet(); render(); break;
      case 'grutdel':
        if (cur && cur.rut === ui.gred) { alert('Esta rutina está en marcha. Termina o descarta el entreno antes de eliminarla.'); break; }
        if (confirm('¿Eliminar esta rutina? Su historial se conserva.')) { g.rut = g.rut.filter(function (x) { return x.id !== ui.gred; }); save(); closeSheet(); render(); } break;
      case 'gexed': gRutName(); gExEd(id); break;
      case 'gexadd': gRutName(); gExEd(null); break;
      case 'gexback': gRutEd(ui.gred); break;
      case 'gexsave': gExSave(); break;
      case 'gexdel':
        var rr = rutById(ui.gred); if (rr && confirm('¿Eliminar este ejercicio de la rutina? Su historial se conserva.')) { rr.ex = rr.ex.filter(function (x) { return x.id !== ui.gee; }); save(); render(); gRutEd(rr.id); } break;
      case 'gexmv':
        gRutName(); var r2 = rutById(ui.gred), i = r2 ? r2.ex.map(function (x) { return x.id; }).indexOf(id) : -1, j = i + (+v);
        if (i >= 0 && j >= 0 && j < r2.ex.length) { var tmp = r2.ex[i]; r2.ex[i] = r2.ex[j]; r2.ex[j] = tmp; save(); render(); } gRutEd(ui.gred); break;
      default: return false;
    }
    return true;
  }

  function viewEntrenar() {
    var g = GY(), td = C.today();
    if (!g) {
      setTop('Entreno', '');
      return '<div class="intro"><b>Tus rutinas</b><p>Cada ejercicio empieza con el peso de la última vez. Marca las series con dos toques y te avisa cuando acaba el descanso.</p><button class="btn primary block" data-a="gtpl">Cargar mis rutinas (Pecho, Espalda, Pierna)</button><button class="btn block" data-a="gblank">Empezar en blanco</button></div>';
    }
    if (g.cur && rutById(g.cur.rut)) return viewGymRun(g);
    var W = gWeek(g, td), nx = W.next, n = W.done.length, movOk = g.movd === td;
    // La semana va de lunes a domingo: cada lunes vuelve a 0 y empieza por el primer entreno del plan
    setTop('Entreno', 'Esta semana ' + n + ' de ' + W.plan.length);
    var h = '';
    if (nx) h += '<div class="hero"><span>' + (n >= W.plan.length ? 'Semana completa · el siguiente' : 'Te toca') + '</span><b class="nm' + (nx.n.length > 8 ? ' lg' : '') + '">' + esc(nx.n) + '</b><div class="cells">' + W.plan.map(function (r, i) {
      var d = W.done[i]; return '<div class="' + (d ? 'd' : i === n ? 'n' : '') + '"><span>' + esc(d ? d.n : r.n) + '</span><span>' + (d ? DIAS[C.weekday(C.parse(d.d))].slice(0, 3) : '') + '</span></div>'; }).join('') + '</div>' +
      '<button class="btn primary block go" data-a="gstart" data-id="' + esc(nx.id) + '">Empezar ' + esc(nx.n) + '</button></div>';
    h += '<div class="sec">Antes de empezar</div><div class="card"><button class="li" data-a="gmov"><span>Movilidad<small>' + (movOk ? 'Hecha hoy' : g.mov.length + ' ejercicios') + '</small></span><b class="' + (movOk ? 'pos' : '') + '">' + (movOk ? '✓' : '›') + '</b></button></div>';
    var ot = g.rut.filter(function (r) { return !nx || r.id !== nx.id; });
    if (ot.length) h += '<div class="sec">Hacer otra rutina</div><div class="chips">' + ot.map(function (r) { return '<button class="chip" data-a="gstart" data-id="' + esc(r.id) + '">' + esc(r.n) + '</button>'; }).join('') + '</div>';
    return h;
  }
  function viewRutinas() {
    var g = GY(); if (!g) return viewEntrenar();
    setTop('Rutinas', 'Ejercicios, series, pesos y descansos');
    return g.rut.map(function (r) {
      return '<button class="sec fold" data-a="gred" data-id="' + esc(r.id) + '">' + esc(r.n) + '<em>Editar</em></button><div class="card">' + (r.ex.length ? r.ex.map(function (e) {
        return '<button class="li" data-a="gexed1" data-id="' + esc(e.id) + '"><span>' + esc(e.n) + '<small>' + e.sets + ' series · ' + esc(e.r || '—') + ' reps · ' + mmss(e.rest) + '</small></span><b>' + (e.kg != null ? kgTxt(e.kg) + ' kg' : '') + '</b></button>'; }).join('') : '<div class="note">Sin ejercicios todavía.</div>') + '</div>';
    }).join('') + '<div class="sec">Movilidad</div><div class="card"><button class="li" data-a="gmoved"><span>Editar movilidad<small>' + g.mov.length + ' ejercicios · añadir, quitar, cambiar y ordenar</small></span><em>›</em></button></div><button class="btn block" data-a="gradd">Añadir rutina</button>';
  }
  // Calendario del mes: días entrenados con su rutina y, a la derecha, cuántos entrenos lleva cada semana (lunes a domingo)
  function calMonth(g) {
    var y = +ui.mes.slice(0, 4), m = +ui.mes.slice(5) - 1, td = C.today(), by = {}, plan = gWeek(g, td).plan.length || 5, tot = 0, first = td, h = '';
    g.ses.forEach(function (s) { if (s.src) return; (by[s.d] = by[s.d] || []).push(s); if (s.d < first) first = s.d; });
    var a = C.fmt(new Date(y, m, 1)), z = C.fmt(new Date(y, m + 1, 0));
    for (var w = C.mondayOf(a); w <= z; w = C.addDays(w, 7)) {
      var c = 0;
      for (var i = 0; i < 7; i++) {
        var k = C.addDays(w, i), L = by[k], num = +k.slice(8); if (L) c += L.length;
        if (k < a || k > z) { h += '<i></i>'; continue; }
        if (L) { tot += L.length; h += '<button class="d' + (k === td ? ' h' : '') + '" data-a="gday" data-v="' + k + '" aria-label="' + esc(longDate(k) + ': ' + L.map(function (s) { return s.n; }).join(', ')) + '">' + num + '<small>' + esc(L[0].n.slice(0, 3)) + (L.length > 1 ? '+' : '') + '</small></button>'; }
        else h += '<span class="' + (k > td ? 'f' : '') + (k === td ? ' h' : '') + '">' + num + '</span>';
      }
      h += '<b>' + (w <= td && C.addDays(w, 6) >= first ? c + '/' + plan : '') + '</b>';
    }
    return '<div class="mth"><button data-a="gmes" data-v="-1" aria-label="Mes anterior"' + (ui.mes <= first.slice(0, 7) ? ' disabled' : '') + '>‹</button><b>' + MESES[m] + (y !== +td.slice(0, 4) ? ' ' + y : '') + ' · ' + (tot === 1 ? '1 entreno' : tot + ' entrenos') + '</b><button data-a="gmes" data-v="1" aria-label="Mes siguiente"' + (ui.mes >= td.slice(0, 7) ? ' disabled' : '') + '>›</button></div>' +
      '<div class="card cal">' + 'LMXJVSD'.split('').map(function (x) { return '<em>' + x + '</em>'; }).join('') + '<em>Sem.</em>' + h + '</div>';
  }
  function viewRegistro() {
    var g = GY(); if (!g) return viewEntrenar();
    setTop('Registro', 'Días entrenados y progreso');
    var real = g.ses.filter(function (s) { return !s.src; }).sort(function (a, b) { return a.d < b.d ? 1 : a.d > b.d ? -1 : (b.st || 0) - (a.st || 0); });
    var h = calMonth(g) + '<div class="sec">Últimos entrenos</div>';
    if (!real.length) h += '<div class="note">Aún no has terminado ningún entreno.</div>';
    else h += '<div class="card">' + real.slice(0, ui.all ? 60 : 3).map(function (s) {
      var n = 0; s.ex.forEach(function (x) { n += x.reps.length; });
      return '<button class="li" data-a="gses" data-id="' + esc(s.id) + '"><span>' + esc(s.n) + '<small>' + esc(longDate(s.d)) + ' · ' + n + ' series' + (s.en && s.st ? ' · ' + fmtDur((s.en - s.st) / 60000) : '') + '</small></span><em>›</em></button>'; }).join('') +
      (real.length > 3 ? '<button class="li" data-a="gall"><span>' + (ui.all ? 'Ver menos' : 'Ver todos') + '</span></button>' : '') + '</div>';
    g.rut.forEach(function (r) {
      if (!r.ex.length) return;
      h += '<div class="sec">Progreso · ' + esc(r.n) + '</div><div class="card">' + r.ex.map(function (e) {
        var H = gHist(e.id), dl = e.kg != null && H[0] ? gDelta(e.kg, H[0].kg) : '';
        return '<button class="li" data-a="gprog" data-id="' + esc(e.id) + '"><span>' + esc(e.n) + '<small>' + (e.kg != null ? kgTxt(e.kg) + ' kg' : 'Sin peso') + (e.last.length ? ' · ' + e.last.map(function (x) { return x == null ? '–' : x; }).join(' · ') : '') + '</small></span>' + (dl && dl !== '=' ? '<b class="gyd ' + gDeltaCls(dl) + '">' + dl + '</b>' : '') + '<em>›</em></button>'; }).join('') + '</div>';
    });
    return h;
  }
  /* Movilidad: lista para leer y lista para editar (añadir, quitar, renombrar y ordenar) */
  function movEdit(L) {
    ui.mv = L || GY().mov.slice();
    var p = document.querySelector('.panel'), y = p ? p.scrollTop : 0;
    openSheet(B.head('Editar movilidad', '<button class="tks" data-a="gmovsave">Guardar</button>') + ui.mv.map(function (m, i) {
      return '<div class="me"><input id="mv-' + i + '" value="' + esc(m) + '" maxlength="80" aria-label="Ejercicio ' + (i + 1) + '"><button data-a="gmvup" data-v="' + i + '" aria-label="Subir"' + (i ? '' : ' disabled') + '>↑</button><button data-a="gmvdel" data-v="' + i + '" aria-label="Quitar">✕</button></div>'; }).join('') +
      '<div class="me new"><input id="mv-n" maxlength="80" placeholder="Añadir ejercicio" enterkeyhint="done" aria-label="Añadir ejercicio"><button data-a="gmvadd" aria-label="Añadir">+</button></div>', 'tall');
    if (L) document.querySelector('.panel').scrollTop = y;
  }
  function movRead() { return ui.mv.map(function (m, i) { var e = $('mv-' + i); return e && e.value.trim() ? e.value.trim() : m; }); }
  function movAct(a, v) {
    var L = movRead(), n = $('mv-n').value.trim(), t;
    if (a === 'gmvup' && v > 0) { t = L[v]; L[v] = L[v - 1]; L[v - 1] = t; }
    if (a === 'gmvdel') L.splice(v, 1);
    if (n && a !== 'gmvup' && a !== 'gmvdel') L.push(n);
    if (a === 'gmovsave') { GY().mov = L.slice(0, 60); save(); closeSheet(); render(); toast('Movilidad guardada'); return; }
    var keep = a === 'gmvadd' ? '' : n; movEdit(L); $('mv-n').value = keep;
    if (a === 'gmvadd') { var p = document.querySelector('.panel'); p.scrollTop = p.scrollHeight; $('mv-n').focus(); }
  }
  var IC = { ent: '<path d="M3 12h18M6 7v10M9 5v14M15 5v14M18 7v10"/>', rut: '<path d="M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1"/>', reg: '<path d="M4 6h16v14H4zM4 10h16M9 3v4M15 3v4"/>' };
  var TABS = [['ent', 'Entrenar', viewEntrenar], ['rut', 'Rutinas', viewRutinas], ['reg', 'Registro', viewRegistro]];
  function render() {
    var lg = B.needLogin(), h;
    if (lg) { setTop('Entreno', ''); h = B.loginView(); } else h = TABS.filter(function (t) { return t[0] === ui.tab; })[0][2]();
    var run = !lg && !!(D.gym && D.gym.cur);
    $('main').innerHTML = '<header><div><h1>' + esc(top.t) + '</h1><small>' + top.s + '</small></div>' + (lg ? '' : '<button class="gear" data-a="gear" aria-label="Ajustes">' + GEAR + '</button>') + '</header>' + h;
    $('nav').classList.toggle('hidden', lg);
    $('nav').innerHTML = '<div>' + TABS.map(function (t) { return '<button class="' + (t[0] === ui.tab ? 'on' : '') + '" data-a="tab" data-v="' + t[0] + '"><svg viewBox="0 0 24 24">' + IC[t[0]] + '</svg>' + (t[0] === 'ent' && run ? 'En marcha' : t[1]) + '</button>'; }).join('') + '</div>';
    wake(run);
  }
  function act(a, el) {
    var v = el.dataset.v, id = el.dataset.id, g = GY();
    if (B.act(a)) return;
    switch (a) {
      case 'tab': ui.tab = v; if (v === 'reg') ui.mes = C.today().slice(0, 7); render(); $('main').scrollTop = 0; return;
      case 'gmes': var d = C.parse(ui.mes + '-01'); d.setMonth(d.getMonth() + (+v)); ui.mes = C.fmt(d).slice(0, 7); render(); return;
      case 'gall': ui.all = !ui.all; render(); return;
      case 'gday': var L = g.ses.filter(function (s) { return !s.src && s.d === v; });
        if (L.length === 1) gSes(L[0].id); else openSheet(B.head(esc(longDate(v))) + '<div class="card">' + L.map(function (s) { return '<button class="li" data-a="gses" data-id="' + esc(s.id) + '"><span>' + esc(s.n) + '</span><em>›</em></button>'; }).join('') + '</div>'); return;
      case 'gmoved': movEdit(); return;
      case 'gmvup': case 'gmvdel': case 'gmvadd': case 'gmovsave': movAct(a, +v); return;
      case 'gexed1': var f = gExFind(id); if (f) { ui.gred = f.r.id; gExEd(id); } return;
    }
    gymAct(a, el);
  }
  var GEAR = '<svg viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>';
  document.addEventListener('click', function (e) { var b = e.target.closest('[data-a]'); if (b) act(b.dataset.a, b); });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return; var i = e.target.id;
    if (i === 'gy-kg') act('gkgsave', e.target); else if (i === 'mv-n') { e.preventDefault(); act('gmvadd', e.target); } else if (i === 'lg-p') act('lgin', e.target);
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) wake(!!(D.gym && D.gym.cur)); });
  B.start({
    id: 'entreno', name: 'Entreno', ver: 2, settings: function () { return D.gym ? '<div class="lbl">Descanso</div><div class="card"><button class="li" data-a="gsndopen"><span>Sonido al terminar<small>' + gSndName() + '</small></span><em>›</em></button></div>' : ''; },
    empty: function () { return { gym: null }; },
    valid: function (d) { return !!(d && 'gym' in d && (d.gym === null || (typeof d.gym === 'object' && Array.isArray(d.gym.rut) && Array.isArray(d.gym.ses)))); },
    has: function (d) { return !!(d && d.gym); },
    take: function (o) { return { gym: o.gym && Array.isArray(o.gym.rut) && Array.isArray(o.gym.ses) ? o.gym : null }; },
    get: function () { return D; }, set: function (d) { D = d; }, render: render
  });
})();
