// SEGUIMIENTO-WIDGET v41 · Widgets de Seguimiento para Scriptable (solo lectura). Mediano: el Día por bloques. Parámetro: «dia», «tareas», «semana» u «objetivos»
const BASE = 'https://seba-rtz.github.io/Seguimiento/';
const SB = 'https://brclicidivpxqmzfxwsb.supabase.co';
const KEY = 'sb_publishable_javfWi55UYm9z1f8pEYZMg_KSKgIlsa';
const fm = FileManager.local();
const dir = fm.documentsDirectory();
const cp = function (n) { return fm.joinPath(dir, 'seguimiento-' + n); };

async function textCached(name, url) {
  try {
    const t = await new Request(url).loadString();
    if (t && t.length > 200) { fm.writeString(cp(name), t); return t; }
  } catch (e) {}
  return fm.fileExists(cp(name)) ? fm.readString(cp(name)) : null;
}

async function getData(Core) {
  let email = Keychain.contains('seg.email') ? Keychain.get('seg.email') : null;
  let pass = Keychain.contains('seg.pass') ? Keychain.get('seg.pass') : null;
  if (!email || !pass) {
    if (!config.runsInApp) return { error: 'Abre el script en Scriptable e inicia sesión una vez.' };
    const a = new Alert();
    a.title = 'Iniciar sesión';
    a.message = 'Escribe el correo y la contraseña de tu app Tareas. Se guardan solo en el llavero de este iPhone.';
    a.addTextField('Correo', '');
    a.addSecureTextField('Contraseña', '');
    a.addAction('Entrar');
    a.addCancelAction('Cancelar');
    const r = await a.presentAlert();
    if (r === -1) return { error: 'No has iniciado sesión.' };
    email = a.textFieldValue(0).trim();
    pass = a.textFieldValue(1);
  }
  try {
    const tr = new Request(SB + '/auth/v1/token?grant_type=password');
    tr.method = 'POST';
    tr.headers = { apikey: KEY, 'Content-Type': 'application/json' };
    tr.body = JSON.stringify({ email: email, password: pass });
    const tj = await tr.loadJSON();
    if (tr.response.statusCode === 400) {
      Keychain.remove('seg.email'); Keychain.remove('seg.pass');
      return { error: 'Correo o contraseña incorrectos. Vuelve a abrir el script para probar otra vez.' };
    }
    if (!tj || !tj.access_token) throw new Error('login');
    Keychain.set('seg.email', email); Keychain.set('seg.pass', pass);
    const dr = new Request(SB + '/rest/v1/datos?select=contenido&limit=1');
    dr.headers = { apikey: KEY, Authorization: 'Bearer ' + tj.access_token };
    const rows = await dr.loadJSON();
    // Si el servidor responde con un error, se usa la copia guardada en vez de sustituirla por datos vacíos.
    if (dr.response.statusCode !== 200 || !Array.isArray(rows)) throw new Error('datos');
    if (rows[0] && !Core.validate(rows[0].contenido)) throw new Error('datos');
    const D = rows[0] ? rows[0].contenido : Core.emptyData();
    fm.writeString(cp('data.json'), JSON.stringify({ D: D, at: Date.now() }));
    return { D: D, stale: false, token: tj.access_token };
  } catch (e) {
    if (fm.fileExists(cp('data.json'))) {
      const c = JSON.parse(fm.readString(cp('data.json')));
      return { D: c.D, stale: true };
    }
    return { error: 'Sin conexión y sin datos guardados.' };
  }
}

async function main() {
  const coreSrc = await textCached('core.js', BASE + 'core.js?t=' + Date.now());
  const w = new ListWidget();
  w.backgroundColor = new Color('#121214');
  w.url = 'shortcuts://run-shortcut?name=Abrir%20Seguimiento'; // el atajo abre la app web instalada (webapp://)
  w.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000);
  const GREY = new Color('#8d8d93'), ORANGE = new Color('#ff7a21'), TXT = new Color('#f2f2f2'), OFF = new Color('#2a2a2e');
  const txt = function (parent, s, size, color, bold) {
    const t = parent.addText(String(s));
    t.font = bold ? Font.semiboldSystemFont(size) : Font.systemFont(size);
    t.textColor = color || TXT;
    t.lineLimit = 1;
    return t;
  };
  if (!coreSrc) { txt(w, 'No se pudo cargar la app. Comprueba la conexión.', 13, TXT); return w; }
  const Core = new Function(coreSrc + '\nreturn (typeof window !== "undefined" && window.Core) || globalThis.Core;')();
  const res = await getData(Core);
  if (res.error) { txt(w, res.error, 13, TXT); return w; }
  const D = res.D;
  // v19: datos reparados y ámbitos propios de la persona (antes el widget usaba siempre los 5 de siempre)
  if (Core.normalize) Core.normalize(D);
  if (Core.applyPrefs) Core.applyPrefs(D);
  const SC = Core.SCOPES.slice(0, 5); // en la semana caben 5 filas
  // Zona del día en la que estás ahora (el sueño no cuenta). Solo se usa en el widget de Tareas.
  const zn0 = Core.zoneNow ? Core.zoneNow(D) : null;
  const zn = zn0 && zn0.z.k !== 'sueno' ? zn0 : null;
  const mix = function (hx, k, base) { base = base || '121214'; let o = '#'; for (let i = 0; i < 6; i += 2) { const a = parseInt(base.substr(i, 2), 16), b = parseInt(hx.substr(1 + i, 2), 16); o += ('0' + Math.round(a + (b - a) * k).toString(16)).slice(-2); } return o; };

  const sw = Device.screenSize().width;
  const W = sw >= 428 ? 364 : sw >= 414 ? 360 : sw >= 390 ? 338 : 321;
  // Qué widget es: el «Parámetro» del widget (tareas, semana u objetivos) o, si está vacío, según el tamaño.
  const fam = config.widgetFamily || 'large';
  let kind = String(args.widgetParameter || '').trim().toLowerCase();
  // v40: el mediano es siempre el Día (salvo que el parámetro diga «semana» u «objetivos»); con ▶ en Scriptable también se ve el Día
  if (['dia', 'tareas', 'semana', 'objetivos'].indexOf(kind) < 0) kind = fam === 'small' ? 'objetivos' : fam === 'medium' || config.runsInApp ? 'dia' : 'tareas';
  if (kind === 'tareas' && fam === 'medium') kind = 'dia';
  w.setPadding(fam === 'large' ? 14 : 12, 12, 12, 12);
  if (false) { // v38: el widget de Tareas ya no lleva el tono de la zona (fondo negro)
    const zc = Core.scopeById(zn.z.k).color, gr = new LinearGradient();
    gr.colors = [new Color(mix(zc, 0.3)), new Color('#121214')];
    gr.locations = [0, 0.55];
    gr.startPoint = new Point(0, 0); gr.endPoint = new Point(0, 1);
    w.backgroundGradient = gr;
  }
  const DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const today = Core.today(), pd = Core.parse(today);
  const big = kind !== 'todo';

  /* Tareas de hoy. v22: misma lista, mismo orden y mismos filtros que la pantalla Hoy de la app (Core.hoyList, en core.js):
     Atrasadas arriba, luego las de hoy con su forma de agrupar y ordenar («Agrupar y ordenar»), lo movido a mano y lo fijado arriba. Sin puntos de prioridad (v23).
     Como el widget descarga core.js cada vez, si cambia cómo se ve Hoy en la app, el widget cambia igual. */
  function tareas() {
    const RED = new Color('#ff6b6b');
    let HL;
    if (Core.hoyList) HL = Core.hoyList(D, today);
    else { // core.js antiguo (copia guardada): como antes
      const it = Core.tasksOn(D, today), pend = Core.layer(it).filter(function (x) { return !Core.getState(x.t, x.d); });
      HL = { items: it, overdue: [], groups: pend.length ? [{ kind: 'none', title: '', items: pend }] : [], fin: it.filter(function (x) { return Core.getState(x.t, x.d); }), v: { hd: false }, pending: pend.length };
    }
    const done = HL.fin.filter(function (x) { return Core.getState(x.t, x.d) === 'done'; });
    // Filas: secciones (Atrasadas, grupos) y tareas, en el orden de la app
    const rows = [];
    if (HL.overdue.length) {
      rows.push({ h: 'Atrasadas', c: RED });
      HL.overdue.forEach(function (x) { rows.push({ x: x, late: true }); });
      if (HL.groups.length && HL.groups[0].kind === 'none') rows.push({ h: 'Hoy', c: GREY });
    }
    HL.groups.forEach(function (g) {
      if (g.title) rows.push({ h: g.title, c: g.c ? new Color(g.c) : GREY, n: g.items.length });
      g.items.forEach(function (x) { rows.push({ x: x }); });
    });
    if (!big) done.forEach(function (x) { rows.push({ x: x, done: true }); });
    const head = w.addStack();
    head.centerAlignContent();
    txt(head, 'Hoy', big ? 17 : 16, TXT, true);
    head.addSpacer(6);
    txt(head, big ? DIAS[Core.weekday(pd)].slice(0, 3) + ' ' + pd.getDate() + ' ' + MES[pd.getMonth()] : DIAS[Core.weekday(pd)] + ' ' + pd.getDate() + ' ' + MES[pd.getMonth()], 12, GREY);
    head.addSpacer();
    txt(head, res.stale ? 'sin conexión' : (HL.pending === 1 ? '1 pendiente' : HL.pending + ' pendientes'), 12, res.stale ? GREY : ORANGE);
    if (zn && kind === 'tareas') {
      const zc = Core.scopeById(zn.z.k).color, e = zn.e >= 1440 ? 'medianoche' : 'las ' + Core.pad(Math.floor(zn.e / 60)) + ':' + Core.pad(zn.e % 60);
      w.addSpacer(2);
      txt(w, Core.scopeById(zn.z.k).name + ' · hasta ' + e, 11, new Color(mix(zc, 0.55, 'ffffff')));
    }
    w.addSpacer(big ? 8 : 6);
    const MAX = big ? (fam === 'large' ? 12 : 4) : 5, FS = big ? 15 : 13; // filas que caben (las cabeceras de sección cuentan)
    let shown = rows;
    if (rows.length > MAX) { shown = rows.slice(0, MAX - 1); while (shown.length && shown[shown.length - 1].h) shown.pop(); }
    const more = rows.slice(shown.length).filter(function (r) { return r.x; }).length;
    shown.forEach(function (r0) {
      if (r0.h) { // cabecera de sección (Atrasadas, ámbito, prioridad…)
        const hs = w.addStack();
        hs.centerAlignContent(); hs.spacing = 5;
        if (r0.n != null && r0.c !== GREY) { const dot = hs.addStack(); dot.size = new Size(7, 7); dot.cornerRadius = 3.5; dot.backgroundColor = r0.c; }
        txt(hs, r0.h.toUpperCase(), 10, r0.n != null && r0.c !== GREY ? GREY : r0.c, true);
        if (r0.n != null) txt(hs, String(r0.n), 10, GREY);
        w.addSpacer(big ? 4 : 3);
        return;
      }
      const x = r0.x, t = x.t, isDone = !!r0.done, sc = Core.scopeById(t.scope);
      const r = w.addStack();
      r.centerAlignContent();
      r.spacing = 8;
      const bar = r.addStack();
      bar.size = new Size(big ? 4 : 3, big ? 18 : 16);
      bar.cornerRadius = 2;
      bar.backgroundColor = new Color(sc.color, isDone ? 0.4 : 1);
      // v23: sin puntos de prioridad (descuadraban las filas; pedido por el usuario)
      const tt = txt(r, (isDone ? '✓ ' : '') + (t.top ? '📌 ' : '') + t.title, FS, r0.late ? RED : TXT);
      if (isDone) tt.textOpacity = 0.45;
      r.addSpacer();
      if (r0.late) { const hb = r.addStack(); hb.addSpacer(); txt(hb, x.n > 1 ? x.n + ' días' : DIAS[Core.weekday(Core.parse(x.d))].slice(0, 3) + ' ' + Core.parse(x.d).getDate(), big ? 12 : 11, RED); }
      else if (t.time) { const hb = r.addStack(); hb.size = new Size(big ? 42 : 66, 16); hb.addSpacer(); txt(hb, t.end && !big ? t.time + '–' + t.end : t.time, big ? 12 : 11, GREY); }
      w.addSpacer(big ? 7 : 4);
    });
    if (more) txt(w, '+' + more + ' más', 12, GREY);
    if (!rows.length) txt(w, HL.items.length ? 'No te quedan tareas pendientes hoy.' : 'No hay tareas para hoy.', FS, GREY);
    w.addSpacer();
    // Las hechas no salen en el widget de Tareas: abajo se dice cuántas van (como el desplegable «Completadas»), salvo que en la app las ocultes
    if (big && done.length && !HL.v.hd) txt(w, '✓ ' + (done.length === 1 ? '1 completada' : done.length + ' completadas'), 12, GREY);
  }

  /* v25 (9 dic, con la app v64): widget de Tareas por BLOQUES del día, sin horas (Core.blocks, en core.js; el mismo cálculo que la tarjeta de Hoy).
     Cabecera «Hoy» + fecha larga; título = bloque actual (el primero, en el orden de Ajustes › Bloques del día, con tareas pendientes y no saltado);
     barra = tareas hechas del bloque / total; debajo, apagado, «2 de 5 hechas · luego Salud». Arriba, en una cajita gris, las FIJADAS (de cualquier
     ámbito; p. ej. la rutina de mañana). Debajo, las pendientes del bloque. Fila: barra del color del ámbito, título completo (hasta 2 líneas, 16 pt)
     y la hora al final. Sin atrasadas ni «+N más» (salen las que caben). Bloques terminados o saltados: lo dice en el título.
     Si la copia guardada de core.js es antigua (sin Core.blocks), funciona como la v24 (zona del momento). */
  /* v38 (rediseño v73, versión «F» elegida por el usuario el 10 dic): igual que la tarjeta de Hoy de la app.
     Arriba «Ahora · Bloque i de n» y la fecha; el bloque en grande con «hechas de total»; la barra de los bloques (el actual con borde);
     las tareas (fijadas, del bloque y atrasadas del bloque en rojo) con su círculo; abajo la semana entera: casillas con ✓ en lo hecho,
     lo no hecho apagado, los días que faltan solo con borde, hoy con borde naranja, la fila del bloque actual resaltada en su color
     y la racha a la derecha. Sin letras ni marcas al principio de las filas. Fondo negro. */
  function foco() {
    const BG = '000000';
    w.backgroundColor = new Color('#000000');
    const CW = (sw >= 428 ? 384 : W) - 24, LARGE = fam === 'large';
    const FS = LARGE ? 16 : 14, LH = Math.round(FS * 1.3);
    const cb = null; // v39 (16 dic, con la app v80): sin bloques. Fijadas arriba; luego atrasadas y las de hoy, por fecha y dentro de cada fecha por prioridad
    const st = function (x) { return Core.getState(x.t, x.d); };
    const byDP = function (a, b) {
      const da = a.d || '9999', db = b.d || '9999'; if (da !== db) return da < db ? -1 : 1;
      const pa = a.t.priority || 0, pb = b.t.priority || 0; if (pa !== pb) return pb - pa;
      const ta = a.t.time || '99', tb = b.t.time || '99'; if (ta !== tb) return ta < tb ? -1 : 1;
      return Core.cmp ? Core.cmp(a, b) : 0;
    };
    const tod = Core.tasksOn(D, today), pend = tod.filter(function (x) { return !st(x); });
    const lateAll = Core.overdue ? Core.overdue(D) : [];
    const tops = pend.filter(function (x) { return x.t.top; }).concat(lateAll.filter(function (x) { return x.t.top; })).sort(byDP);
    const rest = lateAll.filter(function (x) { return !x.t.top; }).map(function (x) { return { x: x, late: true }; })
      .concat(pend.filter(function (x) { return !x.t.top; }).map(function (x) { return { x: x }; }))
      .sort(function (a, b) { return byDP(a.x, b.x); });
    const rows = tops.map(function (x) { return { x: x, late: x.d < today }; }).concat(rest);
    // cabecera
    const head = w.addStack(); head.bottomAlignContent();
    txt(head, 'Hoy', LARGE ? 20 : 17, TXT, true);
    head.addSpacer(7);
    txt(head, rows.length ? rows.length + (rows.length === 1 ? ' pendiente' : ' pendientes') : 'todo hecho', 13, GREY, true);
    head.addSpacer();
    txt(head, (res.stale ? 'sin conexión · ' : '') + DIAS[Core.weekday(pd)].slice(0, 3) + ' ' + pd.getDate(), 13, GREY, true);
    w.addSpacer(10);
    const split = function (s, wdt) {
      const max = Math.max(8, Math.floor(wdt / (FS * 0.5))), ws = String(s).split(' ');
      let a = '';
      while (ws.length && (a ? a.length + 1 + ws[0].length : ws[0].length) <= max) a += (a ? ' ' : '') + ws.shift();
      if (!a) return [String(s)];
      return ws.length ? [a, ws.join(' ')] : [a];
    };
    const MAXL = LARGE ? 5 : 3, GAP = 8;
    let linesLeft = MAXL, used = 0, n = 0;
    rows.forEach(function (r0) {
      const t = r0.x.t, sc = Core.scopeById(t.scope), right = r0.late ? (r0.x.d ? Core.diffDays(r0.x.d, today) === 1 ? 'ayer' : 'atrasada' : 'atrasada') : (t.time || '');
      const rw = CW - 26 - (right ? 56 : 0), L = split(t.title, rw);
      if (L.length > linesLeft) { if (linesLeft >= 1 && L.length === 2 && n === 0) L.length = 1; else return; }
      if (L.length > linesLeft) return;
      if (n) { w.addSpacer(GAP); used += GAP; }
      const r = w.addStack(); r.topAlignContent(); r.spacing = 9; r.size = new Size(CW, 0);
      const cs = r.addStack(); cs.layoutVertically(); cs.addSpacer(Math.round((LH - 17) / 2));
      const ck = cs.addStack(); ck.size = new Size(17, 17); ck.cornerRadius = 8.5; ck.borderWidth = 2; ck.borderColor = new Color(r0.late ? '#ff453a' : sc.color);
      const tb = r.addStack(); tb.layoutVertically();
      L.forEach(function (ln) { const tt = tb.addText(ln); tt.font = Font.systemFont(FS); tt.textColor = TXT; tt.lineLimit = 1; });
      r.addSpacer();
      if (right) { const hs = r.addStack(); hs.layoutVertically(); hs.addSpacer(Math.round((LH - 16) / 2)); const ht = hs.addText(right); ht.font = Font.systemFont(13); ht.textColor = r0.late ? new Color('#ff453a') : GREY; ht.lineLimit = 1; }
      linesLeft -= L.length; used += L.length * LH; n++;
    });
    if (!n) { txt(w, tod.length ? 'No te queda nada pendiente hoy.' : 'No hay tareas para hoy.', 14, GREY); used += LH; }
    if (!LARGE) { w.addSpacer(); return; }
    w.addSpacer(Math.max(0, MAXL * LH + (MAXL - 1) * GAP - used)); // las tareas ocupan siempre el mismo alto
    w.addSpacer();
    // la semana entera
    const monday = Core.mondayOf(today), RW = CW, RK = 24, SP = 5, cw = Math.floor((RW - 12 - RK - 7 * SP) / 7), CH = 17;
    const hd = w.addStack(); hd.size = new Size(RW, 0); hd.addSpacer(6);
    const hg = hd.addStack(); hg.spacing = SP;
    ['L', 'M', 'X', 'J', 'V', 'S', 'D'].forEach(function (l, i) {
      const c = hg.addStack(); c.size = new Size(cw, 14); c.addSpacer();
      const t = c.addText(l); t.font = Font.semiboldSystemFont(11); t.textColor = Core.addDays(monday, i) === today ? ORANGE : GREY; c.addSpacer();
    });
    hd.addSpacer();
    w.addSpacer(3);
    SC.forEach(function (sc, k) {
      const r = w.addStack(); r.centerAlignContent(); r.size = new Size(RW, CH + 6); r.setPadding(3, 6, 3, 6); r.cornerRadius = 9;
      if (cb && cb.k === sc.id) r.backgroundColor = new Color(mix(sc.color, 0.24, BG));
      const g = r.addStack(); g.centerAlignContent(); g.spacing = SP;
      for (let i = 0; i < 7; i++) {
        const day = Core.addDays(monday, i), fut = day > today, on = !fut && !!(D.log[day] && D.log[day][sc.id]), c = g.addStack();
        c.size = new Size(cw, CH); c.cornerRadius = 5; c.centerAlignContent();
        if (fut) { c.borderColor = new Color('#2c2c2e'); c.borderWidth = 1; }
        else c.backgroundColor = on ? new Color(sc.color) : new Color(mix(sc.color, 0.14, BG));
        if (day === today) { c.borderColor = ORANGE; c.borderWidth = 1.5; }
        if (on) { c.addSpacer(); const t = c.addText('✓'); t.font = Font.boldSystemFont(10); t.textColor = new Color('#000000'); c.addSpacer(); }
      }
      r.addSpacer();
      const rk = Core.streak(D, sc.id, today); txt(r, String(rk), 13, new Color(sc.color, rk ? 1 : 0.6), true);
      if (k < SC.length - 1) w.addSpacer(1);
    });
  }

  /* Registro de cumplimiento de la semana, con la racha a la derecha */
  function semana() {
    const monday = Core.mondayOf(today);
    const LW = big ? 76 : 78, RW = big ? 32 : 28, RH = big ? 20 : 21, SP = big ? 3 : 3;
    const cw = Math.floor((W - 24 - LW - RW - 24) / 7);
    // v16: la fila ocupa todo el ancho que dé el iPhone: nombre a la izquierda, casillas en el centro y racha a la derecha,
    // con huecos flexibles entre medias (así no se sale por la derecha aunque el widget mida distinto).
    const CW = big ? 28 : cw;
    const gridRow = function (label, lcol, cells, total, tcol) {
      const r = w.addStack();
      r.centerAlignContent();
      const l = r.addStack();
      l.size = new Size(LW, RH);
      l.centerAlignContent();
      txt(l, label, 13, lcol);
      l.addSpacer();
      r.addSpacer();
      const g = r.addStack();
      g.centerAlignContent();
      g.spacing = 3;
      cells.forEach(function (c) {
        const s = g.addStack();
        s.size = new Size(CW, RH);
        s.centerAlignContent();
        if (c.fill) { s.backgroundColor = c.fill; s.cornerRadius = 4; }
        if (c.border) { s.borderColor = ORANGE; s.borderWidth = 1.5; s.cornerRadius = 4; }
        if (c.t) { s.addSpacer(); txt(s, c.t, 11, c.tc); s.addSpacer(); }
      });
      r.addSpacer();
      const q = r.addStack();
      q.size = new Size(RW, RH);
      q.centerAlignContent();
      q.addSpacer();
      txt(q, total, big ? 14 : 15, tcol || GREY, true);
      q.addSpacer(); // número de racha centrado en su columna
    };
    if (big) w.addSpacer();
    const letters = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
    gridRow('', GREY, letters.map(function (l, i) { return { t: l, tc: Core.addDays(monday, i) === today ? ORANGE : GREY }; }), big ? '🔥' : '');
    w.addSpacer(SP);
    SC.forEach(function (s, k) {
      const cells = [];
      for (let i = 0; i < 7; i++) {
        const day = Core.addDays(monday, i), on = !!(D.log[day] && D.log[day][s.id]);
        cells.push({ fill: on ? new Color(s.color) : OFF, border: day === today });
      }
      const rk = Core.streak(D, s.id, today);
      gridRow(s.name, new Color(s.color), cells, String(rk), rk ? new Color(s.color) : GREY);
      if (!big || k < SC.length - 1) w.addSpacer(SP);
    });
    w.addSpacer();
  }

  /* Objetivos activos: el de fecha límite más cercana de cada uno de los tres primeros ámbitos */
  function objetivos() {
    txt(w, big ? 'Objetivos' : 'Próximos objetivos', 11, GREY);
    w.addSpacer(big ? 6 : 4);
    const gEnd = Core.goalEnd;
    let n = 0;
    const byEnd = function (a, b) { const ea = gEnd(a) || '9999-99-99', eb = gEnd(b) || '9999-99-99'; return ea < eb ? -1 : ea > eb ? 1 : 0; };
    let rows = SC.slice(0, 3).map(function (s) { return s.id; }).map(function (id) {
      return { sc: Core.scopeById(id), g: D.goals.filter(function (g) { return g.scope === id && g.status !== 'cumplido'; }).sort(byEnd)[0] };
    });
    if (big) rows = rows.filter(function (x) { return x.g; }).sort(function (p, q) { return byEnd(p.g, q.g); }); // el más cercano primero
    rows.forEach(function (x) {
      const sc = x.sc, g = x.g;
      let label = '', col = GREY;
      if (g) {
        const e = gEnd(g);
        if (e) {
          const d = Core.diffDays(today, e);
          label = d < 0 ? 'Venció' : d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : d + ' días';
          col = d <= 7 ? ORANGE : GREY;
        } else label = g.status === 'en_curso' ? 'En curso' : 'Pendiente';
      }
      n++;
      if (big) {
        // Pequeño: título en una línea y los días debajo
        const r = w.addStack();
        r.centerAlignContent();
        r.spacing = 6;
        const bar = r.addStack();
        bar.size = new Size(3, 14);
        bar.cornerRadius = 2;
        bar.backgroundColor = new Color(sc.color);
        txt(r, g.title, 13, TXT);
        const r2 = w.addStack();
        r2.addSpacer(9);
        txt(r2, label, 12, col);
        w.addSpacer(7);
        return;
      }
      const r = w.addStack();
      r.centerAlignContent();
      r.spacing = 7;
      const bar = r.addStack();
      bar.size = new Size(3, 16);
      bar.cornerRadius = 2;
      bar.backgroundColor = new Color(sc.color);
      txt(r, g ? g.title : 'Sin objetivos activos', 13, g ? TXT : GREY);
      r.addSpacer();
      if (g) txt(r, label, 11, col);
      w.addSpacer(4);
    });
    if (big && !n) txt(w, 'Sin objetivos activos', 13, GREY);
    if (big) w.addSpacer();
  }

  /* v40 (23 dic, elegido por el usuario: opción «A1»): el Día de la app en el widget mediano. Solo el horario a todo el ancho, unas 4 horas
     alrededor de la hora actual, con la línea naranja, las guías y los bloques; sin «por colocar» ni nada más. Se dibuja como una imagen. */
  async function dia() {
    const DW = sw >= 428 ? 384 : W, DH = Math.round(DW * 0.4685), HH = 44, L0 = 60, R0 = DW - 14;
    const hx = function (m) { m = (m + 1440) % 1440; return Math.floor(m / 60) % 24 + ':' + Core.pad(m % 60); };
    const now = new Date(), nm = now.getHours() * 60 + now.getMinutes();
    // v41: 4 horas siempre en los mismos sitios, con el mismo margen arriba y abajo; la de ahora es la segunda. Cruza la medianoche sin cortes.
    const h0 = Math.floor(nm / 60) - 1, top = h0 * 60 - (DH - 3 * HH) / 2 / HH * 60, Y = function (m) { return (m - top) / 60 * HH; };
    const hourOf = Core.hourOf || function (t) { if (!t.time) return null; const f = function (x) { const p = x.split(':'); return +p[0] * 60 + +p[1]; }, a = f(t.time), b = t.end ? f(t.end) : a + 30; return { s: a, l: Math.max(15, b - a) }; };
    const evs = [];
    const days = [-1, 0, 1].filter(function (k) { return k === 0 || (k < 0 ? top < 0 : top + DH / HH * 60 > 1440); }); // ayer o mañana, solo si se ven
    days.forEach(function (k) {
      Core.tasksOn(D, Core.addDays(today, k)).forEach(function (x) { const h = hourOf(x.t, x.d); if (h) evs.push({ t: x.t, s: h.s + k * 1440, e: h.s + h.l + k * 1440, st: Core.getState(x.t, x.d), c: Core.scopeById(x.t.scope).color }); });
    });
    (await eventos()).forEach(function (g) {
      if (g.allDay) return;
      const d0 = Core.parse(today).getTime(), a = Math.round((new Date(g.start).getTime() - d0) / 60000), b = Math.round((new Date(g.end).getTime() - d0) / 60000);
      if (b > a) evs.push({ g: g, s: a, e: b, c: gcol(g) });
    });
    // lo que coincide, en columnas: calendario a la izquierda y tareas a la derecha (igual que la app)
    evs.sort(function (a, b) { return a.s - b.s || (a.g ? 0 : 1) - (b.g ? 0 : 1) || b.e - a.e; });
    const lanes = function (L) { const en = []; L.forEach(function (v) { let c = 0; while (c < en.length && en[c] > v.s) c++; en[c] = v.e; v.k = c; }); return en.length; };
    let cl = [], end = 0;
    const flush = function () { const a = cl.filter(function (v) { return v.g; }), b = cl.filter(function (v) { return !v.g; }), na = lanes(a), nb = lanes(b); b.forEach(function (v) { v.k += na; }); cl.forEach(function (v) { v.n = na + nb; }); cl = []; };
    evs.forEach(function (v) { if (cl.length && v.s >= end) flush(); end = cl.length ? Math.max(end, v.e) : v.e; cl.push(v); });
    flush();
    const x = new DrawContext(); x.size = new Size(DW, DH); x.opaque = true; x.respectScreenScale = true;
    const box = function (a, b, c, d, r, col) { r = Math.max(0, Math.min(r, c / 2, d / 2)); const p = new Path(); p.addRoundedRect(new Rect(a, b, c, d), r, r); x.addPath(p); x.setFillColor(new Color(col)); x.fillPath(); };
    // recorta el texto con «…» según un ancho aproximado de cada letra
    const gaps = []; let lastW = 0; // sitios con letras: la línea naranja se los salta
    const cut = function (s, size, wd) { let u = 0; lastW = wd; s = String(s); for (let i = 0; i < s.length; i++) { u += size * (/[iljtfrI1.,:;'!|() ]/.test(s[i]) ? 0.34 : /[mwMW@]/.test(s[i]) ? 0.88 : /[A-ZÁÉÍÓÚÑ0-9]/.test(s[i]) ? 0.68 : 0.57); if (u > wd) return s.slice(0, Math.max(1, i - 1)).trim() + '…'; } lastW = u; return s; };
    const put = function (s, a, b, wd, size, col, bold, al) { x.setFont(bold ? Font.semiboldSystemFont(size) : Font.systemFont(size)); x.setTextColor(new Color(col)); if (al === 'c') x.setTextAlignedCenter(); else if (al === 'r') x.setTextAlignedRight(); else x.setTextAlignedLeft(); x.drawTextInRect(cut(s, size, wd + (al ? 20 : 0)), new Rect(a, b, wd, size * 1.4)); if (a >= L0) { const u = Math.min(wd, lastW); gaps.push([al === 'r' ? a + wd - u : a, al === 'r' ? a + wd : a + u, b, b + size * 1.25]); } };
    x.setFillColor(new Color('#000000')); x.fillRect(new Rect(0, 0, DW, DH));
    for (let h = h0; h < h0 + 4; h++) {
      const y = Y(h * 60);
      x.setFillColor(new Color('#2b2b30')); x.fillRect(new Rect(54, y, R0 - 54, 1));
      if (Math.abs(y - Y(nm)) > 16) put((h + 24) % 24 + ':00', 6, y - 7, 40, 11, '#98989f', false, 'r');
    }
    days.forEach(function (k) { (Core.zonesOn ? Core.zonesOn(D, Core.addDays(today, k)) : []).forEach(function (z) {
      if (z.z.k === 'sueno') return;
      const a = Math.max(-4, Y(z.s + k * 1440) + 1), b = Math.min(DH + 4, Y(z.e + k * 1440) - 1); if (b > a) box(51, a, 3, b - a, 1.5, mix(Core.scopeById(z.z.k).color, 0.75, '000000'));
    }); });
    evs.forEach(function (v) {
      const y0 = Y(v.s), y1 = Y(v.e) - 2; if (y1 < 4 || y0 > DH - 4) return;
      const bw = (R0 - L0) / v.n, bx = L0 + bw * v.k, w0 = bw - (v.n > 1 ? 3 : 0), h = Math.max(13, y1 - y0);
      const cur = !v.g && !v.st && v.s <= nm && v.e > nm, pastG = v.g && v.e <= nm;
      const n = parseInt(v.c.slice(1), 16), lum = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
      const bg = v.g ? '#232328' : v.st ? '#17171a' : cur ? v.c : mix(v.c, 0.34, '0c0c0e'), fg = v.g ? (pastG ? '#7c7c84' : '#d0d0d6') : v.st ? '#8d8d93' : cur ? (lum > 105 ? '#0b0b0d' : '#ffffff') : '#f4f4f6';
      box(bx, y0, w0, h, Math.min(8, h / 2), bg);
      if (v.g) box(bx, y0 + 4, 3, Math.max(4, h - 8), 1.5, mix(v.c, pastG ? 0.5 : 0.85, '000000'));
      const vis0 = Math.max(y0, 3), vh = Math.min(y0 + h, DH) - vis0, tx = bx + 10, tw = w0 - 18, nmT = (v.st === 'done' ? '✓ ' : v.st ? '✕ ' : '') + (v.g ? v.g.title : v.t.title);
      if (vh < 12) return;
      const big2 = v.n === 1 ? 15 : 13;
      if (vh >= 36) { put(nmT, tx, vis0 + 3, tw, big2, fg, true); put(hx(v.s) + ' – ' + hx(v.e), tx, vis0 + 4 + big2 * 1.25, tw, 11, v.g || v.st ? '#98989f' : cur ? fg : '#cfcfd4', false); }
      else { const f = vh < 17 ? 10 : 13, hr = v.n === 1 && vh >= 17 ? 40 : 0; put(nmT, tx, vis0 + (vh - f * 1.25) / 2, tw - hr, f, fg, true); if (hr) put(hx(v.s), bx + w0 - 50, vis0 + (vh - 14) / 2, 42, 11, v.g || v.st ? '#98989f' : cur ? fg : '#cfcfd4', false, 'r'); }
    });
    const yn = Y(nm);
    x.setFillColor(ORANGE); let xs = 50; gaps.filter(function (q) { return yn > q[2] - 1 && yn < q[3] + 1; }).sort(function (a, b) { return a[0] - b[0]; }).forEach(function (q) { if (q[0] - 4 > xs) x.fillRect(new Rect(xs, yn - 1, q[0] - 4 - xs, 2)); xs = Math.max(xs, q[1] + 4); }); if (xs < R0) x.fillRect(new Rect(xs, yn - 1, R0 - xs, 2)); box(10, yn - 9, 42, 18, 9, '#ff7a21'); put(hx(nm), 10, yn - 7, 42, 11, '#1a0a00', true, 'c');
    if (res.stale) put('sin conexión', DW - 100, DH - 18, 88, 10, '#98989f', false, 'r');
    w.setPadding(0, 0, 0, 0); w.backgroundColor = new Color('#000000'); w.backgroundImage = x.getImage();
  }
  // Eventos de Google Calendar: los mismos que en la app (función «calendario»); si falla, los últimos guardados
  async function eventos() {
    const f = cp('gcal.json'), m = D.meta || {}; let L = [];
    try {
      if (!res.token) throw new Error('sin sesión');
      const q = new Request(SB + '/functions/v1/calendario'); q.method = 'POST'; q.timeoutInterval = 12;
      q.headers = { apikey: KEY, Authorization: 'Bearer ' + res.token, 'Content-Type': 'application/json' };
      q.body = JSON.stringify({ from: Core.parse(Core.addDays(today, -1)).toISOString(), to: Core.parse(Core.addDays(today, 2)).toISOString(), uni: m.uniUrl || '', urls: m.gUrls || '' });
      const j = await q.loadJSON();
      if (q.response.statusCode !== 200 || !j || !Array.isArray(j.events)) throw new Error('calendario');
      L = j.events; fm.writeString(f, JSON.stringify({ d: today, L: L }));
    } catch (e) { try { const c = JSON.parse(fm.readString(f)); L = c.L || []; } catch (e2) { L = []; } }
    return L;
  }
  function gcol(g) {
    const nz = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }, c = D.meta && D.meta.gColors && D.meta.gColors[g.calName], n = nz(g.calName);
    if (c) return c;
    for (let i = 0; i < Core.SCOPES.length; i++) { let s = nz(Core.SCOPES[i].name).trim(); if (s.length > 4) s = s.replace(/s$/, ''); if (s.length >= 3 && n.indexOf(s) >= 0) return Core.SCOPES[i].color; }
    const F = [['trabajo', '#ff7b7b'], ['obligaci', '#dcd75a'], ['universidad', '#4f9dff'], ['horario', '#4f9dff']];
    for (let i = 0; i < F.length; i++) if (n.indexOf(F[i][0]) >= 0) return F[i][1];
    return ['#6f7c99', '#c46fa8', '#3fa7b5', '#a9805a', '#8c9f4f', '#d0796a'][(g.cal || 0) % 6];
  }

  if (kind === 'dia') await dia();
  else if (kind === 'tareas') foco();
  else if (kind === 'semana') semana();
  else if (kind === 'objetivos') objetivos();
  else { tareas(); semana(); objetivos(); }
  return w;
}

const widget = await main();
if (config.runsInApp) await widget.presentMedium(); // al ejecutarlo con ▶ se ve el mediano (el Día)
Script.setWidget(widget);
Script.complete();
