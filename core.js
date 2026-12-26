/* Lógica de la app: ámbitos, fechas, recurrencia y almacenamiento. Sin interfaz. */
(function (root) {
  'use strict';

  // v48: los ámbitos son personalizables (D.meta.scopes). Si no hay, se usan estos (los de siempre).
  var DEF_SCOPES = [
    { id: 'salud', name: 'Salud', color: '#34c759' },
    { id: 'formacion', name: 'Formación', color: '#4a9bff' },
    { id: 'proyectos', name: 'Proyectos', color: '#ff4d4d' },
    { id: 'tareas', name: 'Tareas', color: '#f5c518' },
    { id: 'descanso', name: 'Descanso', color: '#a56bff' }
  ];
  var SCOPES = DEF_SCOPES.map(function (s) { return { id: s.id, name: s.name, color: s.color }; });
  var MAX_SCOPES = 7;
  // Colores para elegir (ámbitos y color de la app)
  var PALETTE = ['#34c759', '#4a9bff', '#ff4d4d', '#f5c518', '#a56bff', '#ff7a21', '#2ec4b6', '#ff6fa8', '#a9805a', '#8d8d96'];
  // Plantillas de ámbitos para quien empieza (la primera es la de siempre)
  var TEMPLATES = [
    { id: 'estudiante', name: 'Estudiante', scopes: DEF_SCOPES },
    { id: 'trabajo', name: 'Trabajo', scopes: [['Trabajo', '#4a9bff'], ['Salud', '#34c759'], ['Proyectos', '#ff4d4d'], ['Casa', '#f5c518'], ['Ocio', '#a56bff']] },
    { id: 'personal', name: 'Personal', scopes: [['Salud', '#34c759'], ['Hogar', '#f5c518'], ['Familia', '#ff6fa8'], ['Aprender', '#4a9bff'], ['Ocio', '#a56bff']] },
    { id: 'simple', name: 'Sencillo', scopes: [['Personal', '#4a9bff'], ['Trabajo', '#ff7a21']] }
  ];
  function templateScopes(tid) {
    var t = TEMPLATES.filter(function (x) { return x.id === tid; })[0] || TEMPLATES[0];
    return t.scopes.map(function (s) { return Array.isArray(s) ? { id: 's' + uid(), name: s[0], color: s[1] } : { id: s.id, name: s.name, color: s.color }; });
  }
  function validScopes(L) {
    return Array.isArray(L) && L.length > 0 && L.every(function (s) { return s && /^[\w-]{1,40}$/.test(s.id) && typeof s.name === 'string' && /^#[0-9a-f]{6}$/i.test(s.color || ''); });
  }
  // Pone en SCOPES los ámbitos de estos datos (se cambia el contenido, no la lista, para que todos la vean al día).
  function applyPrefs(data) {
    var L = data && data.meta && validScopes(data.meta.scopes) ? data.meta.scopes : DEF_SCOPES;
    SCOPES.length = 0;
    // El nombre lo escribe cada persona: se quitan los signos que podrían romper la pantalla
    L.slice(0, MAX_SCOPES).forEach(function (s) { SCOPES.push({ id: s.id, name: String(s.name).replace(/[<>&"]/g, '').slice(0, 24) || 'Sin nombre', color: s.color }); });
  }
  var GOAL_STATES = [
    { id: 'pendiente', name: 'Pendiente' },
    { id: 'en_curso', name: 'En curso' },
    { id: 'cumplido', name: 'Cumplido' }
  ];
  var KEY = 'seguimiento.v1';

  function scopeIndex(id) { for (var i = 0; i < SCOPES.length; i++) if (SCOPES[i].id === id) return i; return -1; }
  var NO_SCOPE = { id: '', name: 'Sin ámbito', color: '#8d8d96' };
  function scopeById(id) { return SCOPES[scopeIndex(id)] || NO_SCOPE; }

  /* ---------- Fechas (texto AAAA-MM-DD, hora local) ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmt(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function today() { return fmt(new Date()); }
  function addDays(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return fmt(d); }
  function diffDays(a, b) {
    var x = parse(a), y = parse(b);
    return Math.round((Date.UTC(y.getFullYear(), y.getMonth(), y.getDate()) -
      Date.UTC(x.getFullYear(), x.getMonth(), x.getDate())) / 864e5);
  }
  function weekday(d) { return (d.getDay() + 6) % 7; } // lunes = 0
  function dim(y, m1) { return new Date(y, m1, 0).getDate(); }
  function mondayOf(s) { return addDays(s, -weekday(parse(s))); }
  function quarterOf(s) { var d = parse(s); return d.getFullYear() + '-Q' + (Math.floor(d.getMonth() / 3) + 1); }
  function shiftQuarter(q, n) {
    var y = +q.slice(0, 4), k = +q.slice(6) - 1 + n;
    y += Math.floor(k / 4); k = ((k % 4) + 4) % 4;
    return y + '-Q' + (k + 1);
  }

  /* ---------- Trimestres y objetivos con fechas ---------- */
  function quarterStart(q) { return q.slice(0, 4) + '-' + pad((+q.slice(6) - 1) * 3 + 1) + '-01'; }
  function quarterEnd(q) { return addDays(quarterStart(shiftQuarter(q, 1)), -1); }
  // Objetivos antiguos (solo con trimestre): su inicio y su fin son los del trimestre.
  function goalStart(g) { return g.start || (g.quarter ? quarterStart(g.quarter) : ''); }
  function goalEnd(g) { return g.end != null ? g.end : (g.quarter ? quarterEnd(g.quarter) : ''); }
  // Cumplimiento por ámbito en un trimestre: días marcados entre días transcurridos.
  // Cuenta desde el primer día con registro (si cae dentro del trimestre) hasta hoy o el fin del trimestre.
  // v45: el registro cuenta desde el 1 dic 2026 (lo anterior no cuenta). v48: cada persona elige su fecha (D.meta.regStart).
  var REG_START = '2026-12-23'; // v81: el usuario cuenta desde el 23 dic 2026 (antes, 9 dic)
  function regStart(data) { var r = data && data.meta && data.meta.regStart; return /^\d{4}-\d{2}-\d{2}$/.test(r || '') && r !== '2026-12-01' && r !== '2026-12-09' ? r : REG_START; } // las dos fechas de inicio antiguas pasan a la nueva sin tocar los datos
  /* v69 (pedido por el usuario): el «Cumplimiento del trimestre» va por trimestres de 3 meses que empiezan el día del inicio del registro
     (p. ej. 9 dic → 8 mar, 9 mar → 8 jun…), no por trimestres del calendario. k = número de trimestre (0 = el primero). */
  function addMonths(s, n) { var d = parse(s), y = d.getFullYear(), m = d.getMonth() + n, dd = d.getDate(); var t = new Date(y, m, 1); return fmt(new Date(t.getFullYear(), t.getMonth(), Math.min(dd, dim(t.getFullYear(), t.getMonth() + 1)))); }
  function triStart(data, k) { return addMonths(regStart(data), 3 * k); }
  function triEnd(data, k) { return addDays(triStart(data, k + 1), -1); }
  function triOf(data, s) { var k = 0; while (k > -400 && triStart(data, k) > s) k--; while (k < 400 && triStart(data, k + 1) <= s) k++; return k; }
  function triStats(data, k, td) {
    var qs = triStart(data, k), qe = triEnd(data, k), from = qs, to = td < qe ? td : qe;
    var res = { k: k, qs: qs, qe: qe, from: from, to: to, days: 0, scopes: {} };
    SCOPES.forEach(function (s) { res.scopes[s.id] = 0; });
    if (from > to) return res;
    res.days = diffDays(from, to) + 1;
    for (var i = 0; i < res.days; i++) {
      var day = data.log[addDays(from, i)];
      if (day) SCOPES.forEach(function (s) { if (day[s.id]) res.scopes[s.id]++; });
    }
    return res;
  }
  function quarterStats(data, q, td) {
    var qs = quarterStart(q), qe = quarterEnd(q), fm = regStart(data);
    var from = fm > qs ? fm : qs, to = td < qe ? td : qe;
    var res = { q: q, qs: qs, qe: qe, from: from, to: to, days: 0, scopes: {} };
    SCOPES.forEach(function (s) { res.scopes[s.id] = 0; });
    if (!fm || from > to) return res;
    res.days = diffDays(from, to) + 1;
    for (var i = 0; i < res.days; i++) {
      var day = data.log[addDays(from, i)];
      if (day) SCOPES.forEach(function (s) { if (day[s.id]) res.scopes[s.id]++; });
    }
    return res;
  }

  /* ---------- Recurrencia ---------- */
  // Una repetida puede tener ocurrencias movidas solo esa vez: t.mv = { fecha original: fecha nueva }.
  function movedIn(t, d) { if (t.mv) for (var k in t.mv) if (t.mv[k] === d) return k; return null; }
  function occursOn(t, d) {
    if (!t.date) return false;
    if (t.rec && t.mv) {
      if (movedIn(t, d)) return true;
      if (t.mv[d]) return false;
    }
    return baseOn(t, d);
  }
  function baseOn(t, d) {
    if (!t.rec) return t.date === d;
    if (d < t.date) return false;
    if (t.ex && t.ex.indexOf(d) >= 0) return false;
    var r = t.rec, s = parse(t.date), x = parse(d);
    var clampDay = Math.min(s.getDate(), dim(x.getFullYear(), x.getMonth() + 1));
    switch (r.type) {
      case 'daily': return true;
      case 'weekly':
        var days = (r.days && r.days.length) ? r.days : [weekday(s)];
        return days.indexOf(weekday(x)) >= 0;
      case 'monthly': return x.getDate() === clampDay;
      case 'yearly': return x.getMonth() === s.getMonth() && x.getDate() === clampDay;
      case 'every':
        var n = Math.max(1, +r.n || 1);
        if (r.unit === 'd') return diffDays(t.date, d) % n === 0;
        if (r.unit === 'w') {
          // v47: «cada N semanas» con días concretos (p. ej. cada 2 semanas, lunes y jueves)
          if (r.days && r.days.length) return diffDays(mondayOf(t.date), mondayOf(d)) % (7 * n) === 0 && r.days.indexOf(weekday(x)) >= 0;
          return diffDays(t.date, d) % (7 * n) === 0;
        }
        var md = (x.getFullYear() - s.getFullYear()) * 12 + (x.getMonth() - s.getMonth());
        return md % n === 0 && x.getDate() === clampDay;
    }
    return false;
  }

  // Fecha original (la de la serie) de la ocurrencia que hoy se ve en el día d, o null si ese día no hay.
  function origOf(t, d) {
    var k = movedIn(t, d);
    if (k) return k;
    return t.rec && baseOn(t, d) && !(t.mv && t.mv[d]) ? d : null;
  }
  // Mover solo esta vez la ocurrencia del día `from` al día `to`. Si ya hay otra de la serie, empuja las siguientes
  // un día cada una hasta encontrar un día libre. Devuelve { moves: [{from, to}] } o { blocked: texto }.
  function planMove(t, from, to) {
    var moves = [{ from: from, to: to }], d = to, n = 0;
    if (!t.rec || from === to || origOf(t, from) == null) return { blocked: 'No se puede mover esta tarea.' };
    while (d !== from && occursOn(t, d) && n++ < 400) {
      if (getState(t, d)) return { blocked: 'Ese día ya hay una hecha o descartada. Elige otro día.' };
      var nx = addDays(d, 1);
      moves.push({ from: d, to: nx }); d = nx;
    }
    return { moves: moves };
  }
  function applyMoves(t, moves) {
    var os = moves.map(function (m) { return origOf(t, m.from); });
    if (os.indexOf(null) >= 0) return false;
    t.mv = t.mv || {};
    moves.forEach(function (m, i) { if (m.to === os[i]) delete t.mv[os[i]]; else t.mv[os[i]] = m.to; });
    if (!Object.keys(t.mv).length) delete t.mv;
    return true;
  }
  // Quitar solo la ocurrencia que se ve en el día d (también si venía movida).
  function removeOcc(t, d) {
    var o = origOf(t, d);
    if (o == null) return;
    if (t.mv) { delete t.mv[o]; if (!Object.keys(t.mv).length) delete t.mv; }
    t.ex = t.ex || [];
    if (t.ex.indexOf(o) < 0) t.ex.push(o);
  }
  // Veces de una repetida que pasaron sin hacerse ni descartarse (sin límite de días, hasta 10 años atrás).
  function missed(t, td) {
    var out = [];
    if (!t.rec || !t.date) return out;
    var from = t.date, lim = addDays(td, -3650);
    if (from < lim) from = lim;
    for (var d = from; d < td; d = addDays(d, 1)) if (occursOn(t, d) && !getState(t, d)) out.push(d);
    return out;
  }

  // Zonas del día (D.meta.zones): franjas por ámbito o «sueño», con sus días (lunes = 0).
  // { id, k: ámbito o 'sueno', s: 'HH:MM', e: 'HH:MM', days: [0..6] }. Si e <= s, pasa de medianoche.
  function hmToMin(x) { var p = String(x || '0:0').split(':'); return +p[0] * 60 + (+p[1] || 0); }
  function zonesOn(D, d) {
    var own = D.meta && D.meta.zday && D.meta.zday[d]; // v84: día con su propia línea, [{ k, s, e }] en minutos
    if (Array.isArray(own)) return own.map(function (z) { return { z: z, s: z.s, e: z.e }; });
    var out = [], wd = weekday(parse(d)), pw = (wd + 6) % 7;
    ((D.meta && D.meta.zones) || []).forEach(function (z) {
      var s = hmToMin(z.s), e = hmToMin(z.e), days = z.days || [];
      if (s === e) return;
      if (days.indexOf(wd) >= 0) out.push({ z: z, s: s, e: e > s ? e : 1440 });
      if (e < s && e > 0 && days.indexOf(pw) >= 0) out.push({ z: z, s: 0, e: e });
    });
    return out.sort(function (a, b) { return a.s - b.s; });
  }
  function zoneNow(D, now) {
    now = now || new Date();
    var m = now.getHours() * 60 + now.getMinutes(), hit = null;
    zonesOn(D, fmt(now)).forEach(function (x) { if (x.s <= m && m < x.e) hit = x; });
    return hit;
  }

  /* v81: hora y duración de una tarea un día concreto. t.time/t.end como siempre; t.dur = minutos si no tiene hora.
     Las repetidas pueden tener otra hora solo un día: t.hr = { día: 'HH:MM-HH:MM' } ('-' = ese día, sin hora). */
  function hhmm(m) { return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
  function hourOf(t, d) {
    var v = t.rec && t.hr && d ? t.hr[d] : '', s, e;
    if (v === '-') return null;
    if (v) { s = hmToMin(v.split('-')[0]); e = hmToMin(v.split('-')[1]); }
    else { if (!t.time) return null; s = hmToMin(t.time); e = t.end ? hmToMin(t.end) : s + (t.dur || 30); }
    if (e <= s) e = s + 30;
    if (e >= 1439) e = 1440;
    return { s: s, l: Math.max(15, e - s) };
  }
  function durOf(t, d) { var h = hourOf(t, d) || (t.time ? hourOf({ time: t.time, end: t.end, dur: t.dur }) : null); return h ? h.l : t.dur || 30; }
  function setHour(t, d, s, l) {
    var e = s == null ? null : hhmm(Math.min(s + l, 1439));
    if (t.rec && d) {
      var base = t.time ? hourOf({ time: t.time, end: t.end, dur: t.dur }) : null, same = s == null ? !base : !!base && base.s === s && base.l === l;
      t.hr = t.hr || {};
      if (same) delete t.hr[d]; else t.hr[d] = s == null ? '-' : hhmm(s) + '-' + e;
      var lim = addDays(today(), -60); Object.keys(t.hr).forEach(function (k) { if (k < lim) delete t.hr[k]; });
      if (!Object.keys(t.hr).length) delete t.hr;
      return;
    }
    t.dur = l; t.time = s == null ? null : hhmm(s); t.end = e;
  }

  function getState(t, d) {
    if (t.rec) return (t.states && t.states[d]) || null;
    return t.state || null;
  }
  function setState(t, d, s) {
    if (t.rec) {
      t.states = t.states || {};
      if (s) t.states[d] = s; else delete t.states[d];
    } else {
      t.state = s || null;
    }
  }

  function nextOccurrence(t, from, limit) {
    if (!t.date) return null;
    if (!t.rec) return t.date >= from ? t.date : null;
    var d = from < t.date ? t.date : from;
    // Las repeticiones «cada X meses/semanas» pueden estar a más de 400 días: se busca hasta el intervalo completo (máx. 10 años).
    if (!limit) {
      limit = 400;
      if (t.rec.type === 'every') {
        var n = Math.max(1, +t.rec.n || 1);
        limit = Math.min(3700, Math.max(400, (t.rec.unit === 'm' ? n * 31 : t.rec.unit === 'w' ? n * 7 : n) + 31));
      }
    }
    for (var i = 0; i < limit; i++, d = addDays(d, 1)) {
      if (occursOn(t, d) && !getState(t, d)) return d;
    }
    return null;
  }

  // Orden normal: (la fecha la fija cada vista) -> fijadas arriba (v53) -> ámbito (en el orden de los ámbitos) -> prioridad -> creación.
  function cmp(a, b) {
    var ta = a.t.top ? 0 : 1, tb = b.t.top ? 0 : 1; // v53: «Fijar arriba» va antes que todo
    if (ta !== tb) return ta - tb;
    var sa = scopeIndex(a.t.scope), sb = scopeIndex(b.t.scope);
    if (sa !== sb) return (sa < 0 ? 99 : sa) - (sb < 0 ? 99 : sb);
    var pa = a.t.priority || 0, pb = b.t.priority || 0;
    if (pa !== pb) return pb - pa;
    var oa = a.t.created || 0, ob = b.t.created || 0;
    if (oa !== ob) return oa - ob;
    return String(a.t.title).localeCompare(String(b.t.title), 'es');
  }
  function sortItems(items) { return items.sort(cmp); } // items: [{t, d}]

  /* v52: orden a mano como una capa POR ENCIMA del orden normal.
     Solo la tarea que arrastras guarda dónde la dejaste: en qué lista ('d:AAAA-MM-DD' = ese día; 'buzon' = sin fecha),
     detrás de qué tarea ('' = la primera; '>' = la última) y cuándo. Todo lo demás (y lo nuevo) sigue siempre el orden normal,
     y los demás días no se ven afectados. Se guarda en t.pin = { lista: [idDeArriba, momento] }. */
  function ctxOf(x) { var d = x.d === undefined ? x.t.date : x.d; return d ? 'd:' + d : 'buzon'; }
  function layerOne(grp, k) {
    var pinned = [], res = [];
    grp.forEach(function (x) { (x.t.pin && x.t.pin[k] ? pinned : res).push(x); });
    if (!pinned.length) return grp;
    pinned.sort(function (a, b) { return a.t.pin[k][1] - b.t.pin[k][1]; }); // las movidas después mandan si van al mismo sitio
    var last = pinned.filter(function (x) { return x.t.pin[k][0] === '>'; }), left = pinned.filter(function (x) { return x.t.pin[k][0] !== '>'; }), moved = true;
    while (left.length && moved) {
      moved = false;
      left = left.filter(function (x) {
        var a = x.t.pin[k][0], at = -1;
        if (a === '') at = -1; else { for (var j = 0; j < res.length; j++) if (res[j].t.id === a) at = j; if (at < 0) return true; }
        res.splice(at + 1, 0, x); moved = true; return false;
      });
    }
    // Si la de arriba ya no está en la lista (borrada, cambiada de día…), vuelve a su sitio normal
    left.forEach(function (x) {
      var i = grp.indexOf(x), at = res.length;
      for (var j = 0; j < res.length; j++) if (grp.indexOf(res[j]) > i) { at = j; break; }
      res.splice(at, 0, x);
    });
    return res.concat(last);
  }
  // items ya en orden normal; cada lista (día) se coloca aparte y vuelve a sus mismos huecos
  function layer(items) {
    var parts = {}, keys = [], out = items.slice();
    items.forEach(function (x, i) { var k = ctxOf(x); if (!parts[k]) { parts[k] = []; keys.push(k); } parts[k].push(i); });
    keys.forEach(function (k) {
      var idx = parts[k], res = layerOne(idx.map(function (i) { return items[i]; }), k);
      idx.forEach(function (i, j) { out[i] = res[j]; });
    });
    return out;
  }
  function ctxItems(data, k) {
    if (k === 'buzon') return sortItems(data.tasks.filter(function (t) { return !t.deleted && !t.date; }).map(function (t) { return { t: t, d: null }; }));
    return tasksOn(data, k.slice(2));
  }
  // Guarda que la tarea se ha soltado en la lista k justo debajo de «above» (id o ''). Las que iban pegadas
  // debajo de ella se quedan donde estaban (pasan a ir debajo de la que tenía encima).
  function pinTask(data, t, k, above) {
    above = above || '';
    var lst = layer(ctxItems(data, k)), pos = lst.map(function (x) { return x.t; }).indexOf(t), prev = pos > 0 ? lst[pos - 1].t.id : '';
    data.tasks.forEach(function (s) { if (s !== t && s.pin && s.pin[k] && s.pin[k][0] === t.id) s.pin[k][0] = prev; });
    if (t.pin) delete t.pin[k];
    // Si sin recordarlo ya quedaría justo ahí, no se guarda nada
    lst = layer(ctxItems(data, k)); pos = lst.map(function (x) { return x.t; }).indexOf(t);
    if ((above === '>' ? pos !== lst.length - 1 : (pos > 0 ? lst[pos - 1].t.id : '') !== above)) { t.pin = t.pin || {}; t.pin[k] = [above, Date.now()]; }
    if (t.pin && !Object.keys(t.pin).length) delete t.pin;
  }
  // La tarea vuelve al orden normal en todas sus listas (al cambiarle el día, el ámbito o la prioridad)
  function unpin(data, t) {
    var ks = Object.keys(t.pin || {}), own = ctxOf({ t: t });
    if (ks.indexOf(own) < 0) ks.push(own);
    ks.forEach(function (k) {
      var lst = layer(ctxItems(data, k)), pos = lst.map(function (x) { return x.t; }).indexOf(t);
      if (pos < 0) return;
      var prev = pos > 0 ? lst[pos - 1].t.id : '';
      data.tasks.forEach(function (s) { if (s !== t && s.pin && s.pin[k] && s.pin[k][0] === t.id) s.pin[k][0] = prev; });
    });
    delete t.pin;
  }

  function tasksOn(data, d) {
    var out = [];
    data.tasks.forEach(function (t) { if (!t.deleted && occursOn(t, d)) out.push({ t: t, d: d }); });
    return sortItems(out);
  }

  /* v62: cómo se ve una lista (Agrupar y ordenar) y la lista de Hoy, compartido por la app y el widget:
     así el widget siempre enseña lo mismo y en el mismo orden que la pantalla Hoy. */
  var VS_DEF = { hoy: { g: 'none', o: 'auto' }, proximos: { g: 'fecha', o: 'auto' }, todo: { g: 'fecha', o: 'auto' }, buzon: { g: 'none', o: 'auto' }, ambito: { g: 'estado', o: 'auto' } };
  function listView(data, k) {
    var all = (data.meta && data.meta.vs) || {}, v = all[k] || {}, d = VS_DEF[k] || { g: 'none', o: 'auto' };
    return { g: v.g || d.g, o: (data.meta && data.meta.ordV47 && v.o) || d.o, hd: !!v.hd };
  }
  function sortWith(o) {
    return function (a, b) {
      var r = 0;
      if (o === 'prioridad') r = (b.t.priority || 0) - (a.t.priority || 0);
      else if (o === 'hora') {
        var da = a.d || '9999', db = b.d || '9999';
        r = da < db ? -1 : da > db ? 1 : 0;
        if (!r) { var ta = a.t.time || '99', tb = b.t.time || '99'; r = ta < tb ? -1 : ta > tb ? 1 : 0; }
      } else if (o === 'titulo') r = String(a.t.title).localeCompare(String(b.t.title), 'es', { sensitivity: 'base' });
      else if (o === 'creacion') r = (b.t.created || 0) - (a.t.created || 0);
      return r || cmp(a, b);
    };
  }
  // Atrasadas: tareas sin repetir con fecha pasada y, de las repetidas, solo la primera vez que pasó sin hacerse (con cuántos días lleva)
  function overdue(data, td) {
    td = td || today();
    var items = [];
    data.tasks.forEach(function (t) {
      if (t.deleted) return;
      if (t.rec) { if (occursOn(t, td)) return; var ms = missed(t, td); // v81: si hoy vuelve a tocar, la de ayer ya no cuenta como atrasada
        if (ms.length) items.push({ t: t, d: ms[0], n: ms.length }); }
      else if (t.date && t.date < td && !getState(t)) items.push({ t: t, d: t.date });
    });
    return sortItems(items).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
  }
  var PRIO_NAME = { 3: 'Prioridad alta', 2: 'Prioridad media', 1: 'Prioridad baja', 0: 'Sin prioridad' };
  // Ordena y agrupa una lista como la pinta la app: { groups: [{ key, kind, val, title, c, items }], fin: hechas/descartadas, v }
  function listGroups(data, k, items) {
    var v = listView(data, k), st = function (x) { return getState(x.t, x.d || x.t.date); };
    if (v.hd) items = items.filter(function (x) { return !st(x); });
    items = layer(items.slice().sort(sortWith(v.o)));
    var fin = items.filter(st);
    items = items.filter(function (x) { return !st(x); });
    var groups = [], by = {};
    function put(key, kind, val, title, x, c) { if (!by[key]) { by[key] = { key: key, kind: kind, val: val, title: title, c: c, items: [] }; groups.push(by[key]); } by[key].items.push(x); }
    if (v.g === 'ambito') {
      SCOPES.forEach(function (s) { items.forEach(function (x) { if (x.t.scope === s.id) put(s.id, 'ambito', s.id, s.name, x, s.color); }); });
      items.forEach(function (x) { if (!SCOPES.some(function (s) { return s.id === x.t.scope; })) put('?', 'ambito', '?', 'Otros', x); });
    } else if (v.g === 'prioridad') {
      [3, 2, 1, 0].forEach(function (pr) { items.forEach(function (x) { if ((x.t.priority || 0) === pr) put('p' + pr, 'prioridad', pr, PRIO_NAME[pr], x); }); });
    } else if (v.g === 'fecha') {
      var keys = [];
      items.forEach(function (x) { var kk = x.d || ''; if (keys.indexOf(kk) < 0) keys.push(kk); });
      keys.sort(function (a, b) { if (!a) return 1; if (!b) return -1; return a < b ? -1 : 1; });
      keys.forEach(function (kk) { items.forEach(function (x) { if ((x.d || '') === kk) put('d' + kk, 'fecha', kk, '', x); }); });
    } else if (items.length) groups.push({ key: 'all', kind: 'none', val: '', title: '', items: items });
    return { groups: groups, fin: fin, v: v };
  }
  // Lo que enseña la pantalla Hoy de un día: atrasadas (solo si es hoy), las del día agrupadas y ordenadas, y las hechas
  function hoyList(data, d) {
    var td = today(); d = d || td;
    var items = tasksOn(data, d), lg = listGroups(data, 'hoy', items);
    return { day: d, items: items, overdue: d === td ? overdue(data, td) : [], groups: lg.groups, fin: lg.fin, v: lg.v,
      pending: items.filter(function (x) { return !getState(x.t, x.d); }).length };
  }

  /* v64: Bloques del día, sin horas (pedido por el usuario el 9 dic: su horario cambia cada 2 semanas).
     Cada ámbito es un bloque y van en un orden fijo (D.meta.blk.order; por defecto Formación → Salud → Proyectos → Tareas → Descanso).
     El bloque actual es el primero que tiene tareas pendientes hoy y no se ha saltado. Solo para ese día, el usuario puede elegir otro
     bloque o saltar uno (D.meta.blk.day = { d, cur, skip: [] }). Las fijadas no cuentan en ningún bloque (van aparte, arriba).
     Solo calcula: no escribe datos. Lo usan la tarjeta de Hoy de la app y el widget. */
  var BLK_DEF = ['formacion', 'salud', 'proyectos', 'tareas', 'descanso'];
  function blockOrder(data) {
    var o = data.meta && data.meta.blk && Array.isArray(data.meta.blk.order) ? data.meta.blk.order : BLK_DEF;
    var ids = SCOPES.map(function (s) { return s.id; });
    var out = o.filter(function (k, i) { return ids.indexOf(k) >= 0 && o.indexOf(k) === i; });
    ids.forEach(function (k) { if (out.indexOf(k) < 0) out.push(k); });
    return out;
  }
  function blocks(data, d) {
    d = d || today();
    var lv = listView(data, 'hoy'), all = layer(tasksOn(data, d).sort(sortWith(lv.o)));
    var items = all.filter(function (x) { return !x.t.top; });
    var bd = data.meta && data.meta.blk && data.meta.blk.day, day = bd && bd.d === d ? bd : null;
    var skip = day && Array.isArray(day.skip) ? day.skip : [];
    var list = blockOrder(data).map(function (k) {
      var sc = scopeById(k), its = items.filter(function (x) { return x.t.scope === k; });
      var pend = its.filter(function (x) { return !getState(x.t, x.d); });
      return { k: k, name: sc.name, color: sc.color, total: its.length, done: its.length - pend.length, pend: pend, skip: skip.indexOf(k) >= 0 };
    }).filter(function (b) { return b.total > 0; });
    var cur = null;
    if (day && day.cur) cur = list.filter(function (b) { return b.k === day.cur && b.pend.length; })[0] || null;
    if (!cur) cur = list.filter(function (b) { return b.pend.length && !b.skip; })[0] || null;
    var next = null;
    if (cur) next = list.slice(list.indexOf(cur) + 1).filter(function (b) { return b.pend.length && !b.skip; })[0] || null;
    return { list: list, cur: cur, next: next, top: all.filter(function (x) { return x.t.top && !getState(x.t, x.d); }) };
  }

  /* ---------- Datos ---------- */
  function emptyData() { return { v: 1, tasks: [], log: {}, goals: [], meta: {} }; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function validate(d) {
    return !!d && typeof d === 'object' && Array.isArray(d.tasks) && Array.isArray(d.goals) && !!d.log && typeof d.log === 'object';
  }
  // Repara en el sitio lo que no tenga la forma esperada (sin tocar lo que ya está bien). Devuelve los mismos datos.
  var RX_DAY = /^\d{4}-\d{2}-\d{2}$/, RX_HM = /^\d{2}:\d{2}$/;
  function str(o, k, max) { if (o[k] != null && typeof o[k] !== 'string') o[k] = String(o[k]); if (max && o[k] && o[k].length > max) o[k] = o[k].slice(0, max); }
  function normalize(d) {
    if (!d.meta || typeof d.meta !== 'object' || Array.isArray(d.meta)) d.meta = {};
    var ok = function (x) { return x && typeof x === 'object' && !Array.isArray(x); };
    d.tasks = d.tasks.filter(ok); d.goals = d.goals.filter(ok);
    if (d.ideas != null) d.ideas = Array.isArray(d.ideas) ? d.ideas.filter(ok) : [];
    // v60: ideas con estado (por revisar / futuro / descartada); las antiguas (ideas de objetivo) pasan a «por revisar»
    (d.ideas || []).forEach(function (x) {
      if (x.st !== 'rev' && x.st !== 'fut' && x.st !== 'desc') x.st = 'rev';
      if (x.at != null && !RX_DAY.test(x.at)) delete x.at;
      if (x.st === 'fut') { if (x.until == null || (x.until !== '' && !RX_DAY.test(String(x.until)))) x.until = ''; } else { delete x.until; delete x.h; }
    });
    delete d.meta.subs; // v83: sin subcategorías (el usuario no las usaba); las tareas se quedan en su categoría
    d.tasks.concat(d.goals, d.ideas || []).forEach(function (t) {
      delete t.sub;
      if (t.id == null) t.id = uid();
      str(t, 'id'); str(t, 'title', 500); str(t, 'scope'); str(t, 'notes', 100000);
      if (t.title == null) t.title = '';
    });
    var old = addDays(today(), -60); // lo movido a mano en días de hace más de 2 meses ya no hace falta
    d.tasks.forEach(function (t) {
      if (t.date != null && !RX_DAY.test(t.date)) t.date = null;
      if (t.time != null && !RX_HM.test(t.time)) t.time = null;
      if (t.end != null && !RX_HM.test(t.end)) t.end = null;
      if (t.priority != null) t.priority = Math.max(0, Math.min(3, +t.priority || 0));
      if (t.top != null && t.top !== true) delete t.top; // v53: fijada arriba
      if (t.rec != null && !(t.rec && typeof t.rec === 'object' && typeof t.rec.type === 'string')) t.rec = null;
      if (t.rec && t.rec.days != null && !Array.isArray(t.rec.days)) delete t.rec.days;
      if (t.ex != null && !Array.isArray(t.ex)) t.ex = [];
      if (t.dur != null) { t.dur = Math.round(+t.dur); if (!(t.dur > 0 && t.dur <= 1440)) delete t.dur; }
      ['states', 'mv', 'cl', 'hr'].forEach(function (k) { if (t[k] != null && !ok(t[k])) delete t[k]; });
      if (t.rem != null && !Array.isArray(t.rem)) delete t.rem;
      delete t.order; // v52: el orden a mano antiguo (un número para todos los días) se sustituye por t.pin
      if (t.pin != null) {
        if (!ok(t.pin)) delete t.pin;
        else {
          Object.keys(t.pin).forEach(function (k) {
            var v = t.pin[k];
            if (!/^(d:\d{4}-\d{2}-\d{2}|buzon)$/.test(k) || !Array.isArray(v) || typeof v[0] !== 'string' || typeof v[1] !== 'number' || (k !== 'buzon' && k.slice(2) < old)) delete t.pin[k];
          });
          if (!Object.keys(t.pin).length) delete t.pin;
        }
      }
    });
    return d;
  }
  // Si lo guardado está dañado, se conserva aparte antes de empezar de cero (para no perderlo al guardar encima).
  function rescue(storage, raw) { try { if (raw) storage.setItem(KEY + '.corrupta', raw); } catch (e) { /* sin espacio: no se puede hacer más */ } }
  function load(storage) {
    var raw = null;
    try {
      raw = storage.getItem(KEY);
      if (!raw) return emptyData();
      var d = JSON.parse(raw);
      if (!validate(d)) { rescue(storage, raw); return emptyData(); }
      return normalize(d);
    } catch (e) { rescue(storage, raw); return emptyData(); }
  }
  // Devuelve false si no se pudo guardar (por ejemplo, almacenamiento lleno), en vez de fallar en silencio.
  function save(storage, data) {
    try { storage.setItem(KEY, JSON.stringify(data)); return true; } catch (e) { return false; }
  }

  // Racha: días seguidos con el ámbito cumplido hasta hoy. Si hoy aún no está marcado no se rompe: cuenta hasta ayer.
  function streak(data, id, td) {
    var d = td, n = 0;
    if (!(data.log[d] && data.log[d][id])) d = addDays(td, -1);
    var rs = regStart(data);
    while (d >= rs && data.log[d] && data.log[d][id] && n < 5000) { n++; d = addDays(d, -1); }
    return n;
  }

  root.Core = {
    SCOPES: SCOPES, DEF_SCOPES: DEF_SCOPES, MAX_SCOPES: MAX_SCOPES, PALETTE: PALETTE, TEMPLATES: TEMPLATES, templateScopes: templateScopes,
    applyPrefs: applyPrefs, normalize: normalize, layer: layer, listView: listView, sortWith: sortWith, overdue: overdue, listGroups: listGroups, hoyList: hoyList, blocks: blocks, blockOrder: blockOrder, BLK_DEF: BLK_DEF, PRIO_NAME: PRIO_NAME, pinTask: pinTask, unpin: unpin, ctxOf: ctxOf, regStart: regStart, scopeIndex: scopeIndex, GOAL_STATES: GOAL_STATES, KEY: KEY,
    scopeById: scopeById, pad: pad, fmt: fmt, parse: parse, today: today, addDays: addDays,
    diffDays: diffDays, weekday: weekday, dim: dim, mondayOf: mondayOf, quarterOf: quarterOf,
    shiftQuarter: shiftQuarter, quarterStart: quarterStart, quarterEnd: quarterEnd, goalStart: goalStart, goalEnd: goalEnd,
    quarterStats: quarterStats, triStart: triStart, triEnd: triEnd, triOf: triOf, triStats: triStats, occursOn: occursOn, getState: getState, setState: setState,
    origOf: origOf, planMove: planMove, applyMoves: applyMoves, removeOcc: removeOcc, missed: missed, nextOccurrence: nextOccurrence, sortItems: sortItems, cmp: cmp, tasksOn: tasksOn, emptyData: emptyData,
    uid: uid, validate: validate, load: load, save: save, streak: streak, zonesOn: zonesOn, zoneNow: zoneNow, hourOf: hourOf, durOf: durOf, setHour: setHour
  };
  if (typeof module !== 'undefined') module.exports = root.Core;
})(typeof window !== 'undefined' ? window : globalThis);
