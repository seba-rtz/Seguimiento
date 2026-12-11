// SEGUIMIENTO-WIDGET v38 · Widgets de Seguimiento para Scriptable (solo lectura): Parámetro «tareas», «semana» u «objetivos»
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
    return { D: D, stale: false };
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
  if (['tareas', 'semana', 'objetivos'].indexOf(kind) < 0) kind = fam === 'small' ? 'objetivos' : fam === 'medium' ? 'semana' : config.runsInApp ? 'todo' : 'tareas'; // sin parámetro: grande = tareas, mediano = semana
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
    const BG = '000000', B = Core.blocks ? Core.blocks(D, today) : null;
    w.backgroundColor = new Color('#000000');
    const CW = (sw >= 428 ? 384 : W) - 24, LARGE = fam === 'large';
    const FS = LARGE ? 16 : 14, LH = Math.round(FS * 1.3);
    const ord = Core.blockOrder ? Core.blockOrder(D) : SC.map(function (x) { return x.id; });
    const cur = B && B.cur, cb = cur ? cur : null;
    // cabecera
    const head = w.addStack(); head.centerAlignContent();
    txt(head, cb ? 'Ahora · Bloque ' + (ord.indexOf(cb.k) + 1) + ' de ' + ord.length : 'Hoy', 13, GREY, true);
    head.addSpacer();
    txt(head, (res.stale ? 'sin conexión · ' : '') + DIAS[Core.weekday(pd)].slice(0, 3) + ' ' + pd.getDate(), 13, GREY, true);
    w.addSpacer(2);
    const tl = w.addStack(); tl.bottomAlignContent();
    let title = cb ? cb.name : 'Todo hecho por hoy';
    if (!cb && B && B.list.some(function (b) { return b.pend.length; })) title = 'Bloques saltados';
    if (B && !B.list.length) title = 'Sin tareas hoy';
    txt(tl, title, LARGE ? 24 : 20, TXT, true);
    if (cb) { tl.addSpacer(7); const st = txt(tl, cb.done + ' de ' + cb.total, 16, GREY, true); }
    // barra de bloques
    if (B) {
      w.addSpacer(8);
      const bar = w.addStack(); bar.spacing = 4;
      const sgW = Math.floor((CW - 4 * (ord.length - 1)) / ord.length);
      ord.forEach(function (k) {
        const b = B.list.filter(function (x) { return x.k === k; })[0], sc = Core.scopeById(k);
        const tr = bar.addStack(); tr.size = new Size(sgW, 5); tr.cornerRadius = 2.5; tr.backgroundColor = new Color('#3a3a3c');
        if (cb && cb.k === k) { tr.borderColor = new Color(sc.color); tr.borderWidth = 1.5; }
        const f = b && b.total ? b.done / b.total : 0;
        if (f > 0) { const fi = tr.addStack(); fi.size = new Size(Math.max(5, Math.round(sgW * f)), 5); fi.cornerRadius = 2.5; fi.backgroundColor = new Color(sc.color); }
        tr.addSpacer();
      });
    }
    w.addSpacer(10);
    // tareas: fijadas, las del bloque y sus atrasadas
    const late = cb && Core.overdue ? Core.overdue(D).filter(function (x) { return x.t.scope === cb.k && !x.t.top; }) : [];
    const rows = (B ? B.top : []).map(function (x) { return { x: x }; }).concat((cb ? cb.pend : []).map(function (x) { return { x: x }; })).concat(late.map(function (x) { return { x: x, late: true }; }));
    const split = function (s, wdt) {
      const max = Math.max(8, Math.floor(wdt / (FS * 0.5))), ws = String(s).split(' ');
      let a = '';
      while (ws.length && (a ? a.length + 1 + ws[0].length : ws[0].length) <= max) a += (a ? ' ' : '') + ws.shift();
      if (!a) return [String(s)];
      return ws.length ? [a, ws.join(' ')] : [a];
    };
    const MAXL = LARGE ? 4 : 3, GAP = 8;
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
    if (!n) { txt(w, B && B.list.length ? 'Nada pendiente en este bloque' : 'No hay tareas para hoy.', 14, GREY); used += LH; }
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

  if (kind === 'tareas') foco();
  else if (kind === 'semana') semana();
  else if (kind === 'objetivos') objetivos();
  else { tareas(); semana(); objetivos(); }
  return w;
}

const widget = await main();
if (config.runsInApp) await widget.presentLarge(); // al ejecutarlo con ▶ se ve el grande (todo junto)
Script.setWidget(widget);
Script.complete();
