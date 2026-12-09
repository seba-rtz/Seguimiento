// SEGUIMIENTO-WIDGET v37 · Widgets de Seguimiento para Scriptable (solo lectura): Parámetro «tareas», «semana» u «objetivos»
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
  const GREY = new Color('#9a9aa0'), ORANGE = new Color('#ff9f43'), TXT = new Color('#f2f2f2'), OFF = new Color('#2a2a2e');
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
  if (zn && kind === 'tareas') { // tono suave del color de la zona arriba que se funde con el negro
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
  function foco() {
    let fij = [], list = [], Z = null, empty = ''; // Z: { title, color, k (0–1 de la barra), sub, soft }
    if (Core.blocks) {
      const B = Core.blocks(D, today);
      fij = B.top;
      if (B.cur) {
        list = B.cur.pend;
        Z = { title: B.cur.name, color: B.cur.color, k: B.cur.total ? B.cur.done / B.cur.total : 0,
          sub: B.cur.done + ' de ' + B.cur.total + (B.cur.total === 1 ? ' hecha' : ' hechas') + (B.next ? ' · luego ' + B.next.name : ''), soft: false };
      } else if (B.list.length) {
        const sk = B.list.filter(function (b) { return b.pend.length; });
        Z = sk.length ? { title: 'Bloques saltados', color: '#8d8d96', k: 0, sub: 'Quedan: ' + sk.map(function (b) { return b.name; }).join(', '), soft: true }
          : { title: 'Todo hecho por hoy', color: '#34c759', k: 1, sub: B.list.length === 1 ? '1 bloque terminado' : B.list.length + ' bloques terminados', soft: false };
      } else empty = 'No hay tareas para hoy.';
    } else { // core.js antiguo: como la v24 (zona del momento)
      const HL = Core.hoyList ? Core.hoyList(D, today) : null;
      let pend = [];
      if (HL) HL.groups.forEach(function (g) { pend = pend.concat(g.items); });
      else pend = Core.layer(Core.tasksOn(D, today)).filter(function (x) { return !Core.getState(x.t, x.d); });
      fij = pend.filter(function (x) { return x.t.top; });
      const rest = pend.filter(function (x) { return !x.t.top; });
      const now = new Date(), mNow = now.getHours() * 60 + now.getMinutes();
      const hm = function (m) { return m >= 1440 ? 'medianoche' : 'las ' + Core.pad(Math.floor(m / 60)) + ':' + Core.pad(m % 60); };
      const ofScope = function (k) { return rest.filter(function (x) { return x.t.scope === k; }); };
      let z = null;
      if (zn && ofScope(zn.z.k).length) z = { k: zn.z.k, s: zn.s, e: zn.e, now: true };
      if (!z && Core.zonesOn) Core.zonesOn(D, today).forEach(function (x) { if (!z && x.z.k !== 'sueno' && x.s > mNow && ofScope(x.z.k).length) z = { k: x.z.k, s: x.s, e: x.e, now: false }; });
      if (z) {
        const sc = Core.scopeById(z.k);
        list = ofScope(z.k);
        Z = { title: (z.now ? '' : 'Luego: ') + sc.name, color: sc.color, k: z.now ? Math.max(0, Math.min(1, (mNow - z.s) / Math.max(1, z.e - z.s))) : 0,
          sub: z.now ? 'hasta ' + hm(z.e) : 'desde ' + hm(z.s) + ' hasta ' + hm(z.e), soft: !z.now };
      } else { list = rest; if (!pend.length) empty = 'No te quedan tareas pendientes hoy.'; }
    }
    if (Z) { // el tono de arriba, del color del bloque
      const gr = new LinearGradient();
      gr.colors = [new Color(mix(Z.color, Z.soft ? 0.18 : 0.3)), new Color('#121214')];
      gr.locations = [0, 0.55]; gr.startPoint = new Point(0, 0); gr.endPoint = new Point(0, 1);
      w.backgroundGradient = gr;
    }
    const CW = W - 24; // ancho útil (relleno de 12 a cada lado)
    const H = fam === 'large' ? Math.round(W * 1.05) : Math.round(W * 0.47);
    const FS = fam === 'large' ? 17 : 14, LH = Math.round(FS * 1.3);
    // v26: en el grande, la semana con rachas va abajo en pequeño (un solo widget con todo); se reserva su alto
    const GRID = fam === 'large', GRH = 17, GRS = 0, GRIDH = GRID ? 5 * GRH + 4 * GRS + 10 : 0; // v32: semana de alto fijo (filas de 17 con casillas de 13)

    // Cabecera: Hoy · miércoles 9 de diciembre
    const head = w.addStack();
    head.centerAlignContent();
    txt(head, 'Hoy', 17, TXT, true);
    head.addSpacer(6);
    const MESL = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    txt(head, DIAS[Core.weekday(pd)] + ' ' + pd.getDate() + ' de ' + MESL[pd.getMonth()], 12, GREY);
    head.addSpacer();
    if (res.stale) txt(head, 'sin conexión', 11, GREY);
    let used = 24;

    // Bloque: título, barra (tareas hechas) y línea apagada
    if (Z) {
      const zc = Z.color;
      w.addSpacer(fam === 'large' ? 8 : 4);
      txt(w, Z.title, fam === 'large' ? 22 : 18, TXT, true);
      w.addSpacer(5);
      const track = w.addStack();
      track.size = new Size(CW, 3); track.cornerRadius = 1.5; track.backgroundColor = new Color(mix(zc, 0.22));
      if (Z.k > 0) { const fill = track.addStack(); fill.size = new Size(Math.max(3, Math.round(CW * Math.min(1, Z.k))), 3); fill.cornerRadius = 1.5; fill.backgroundColor = new Color(zc); }
      track.addSpacer();
      if (fam !== 'large') { w.addSpacer(4); txt(w, Z.sub, 11, new Color(mix(zc, 0.35, '6a6a70'))); } // v30 (opción H): en el grande sin la línea «N de M hechas»
      used += fam === 'large' ? 44 : 52;
    }
    w.addSpacer(fam === 'large' ? 12 : 7);
    used += fam === 'large' ? 12 : 7;

    // Altura aproximada de una fila (para enseñar solo las que caben, sin cortar)
    const tw = function (x) { return CW - 4 - 8 - (x.t.time ? 50 : 0); };
    // v31: en el iPhone el texto de una pila horizontal no pasa solo a la 2.ª línea (sale cortado con «…»), así que se parte a mano por palabras
    const split = function (s, wdt) {
      const max = Math.max(8, Math.floor(wdt / (FS * 0.5))), ws = String(s).split(' ');
      let a = '';
      while (ws.length && (a ? a.length + 1 + ws[0].length : ws[0].length) <= max) a += (a ? ' ' : '') + ws.shift();
      if (!a) return [String(s)];
      return ws.length ? [a, ws.join(' ')] : [a];
    };
    const lines = function (x, wdt) { return split(x.t.title, wdt).length; };
    const rowH = function (x, inBox) { return lines(x, tw(x) - 8 - (inBox ? 20 : 0)) * LH + 9; };
    const row = function (parent, x, rw) {
      const t = x.t, sc = Core.scopeById(t.scope), r = parent.addStack();
      r.topAlignContent(); r.spacing = 8; r.size = new Size(rw, 0);
      const bs = r.addStack(); bs.layoutVertically(); bs.addSpacer(Math.round((LH - 18) / 2));
      const bar = bs.addStack(); bar.size = new Size(4, 18); bar.cornerRadius = 2; bar.backgroundColor = new Color(sc.color);
      const tb = r.addStack(); tb.layoutVertically();
      split(t.title, rw - 20 - (t.time ? 50 : 0)).forEach(function (ln) { const tt = tb.addText(ln); tt.font = Font.systemFont(FS); tt.textColor = TXT; tt.lineLimit = 1; });
      r.addSpacer();
      if (t.time) {
        const hs = r.addStack(); hs.layoutVertically(); hs.addSpacer(Math.round((LH - 15) / 2));
        const ht = hs.addText(t.time); ht.font = Font.systemFont(12); ht.textColor = GREY; ht.lineLimit = 1;
      }
    };
    const budget = H - used - 8 - GRIDH;
    let left = budget;
    // v33 (pedido por el usuario): en el grande, el bloque de tareas mide SIEMPRE 5 líneas (5 tareas de una línea, o 4 si una ocupa dos),
    // así la semana y el margen de abajo quedan iguales en todos los casos
    // v36 (pedido por el usuario): sitio para 5 tareas aunque una ocupe 2 líneas (6 líneas en total); la semana se hace más baja
    const TB = 6 * LH + 4 * 9;
    let linesLeft = 6, blockUsed = 0;
    const fShow = [];
    if (GRID) fij.forEach(function (x) { const l = lines(x, tw(x) - 28); if (l + (fShow.length ? 0 : 1) <= linesLeft) { fShow.push(x); linesLeft -= l + (fShow.length === 1 ? 1 : 0); } });
    else fij.forEach(function (x) { const h = rowH(x, true); if (left - h - 21 >= 0) { fShow.push(x); left -= h; } });
    if (fShow.length) {
      left -= 21;
      const box = w.addStack();
      box.layoutVertically(); box.size = new Size(CW, 0);
      box.backgroundColor = new Color('#ffffff', 0.08); box.cornerRadius = 12; box.setPadding(8, 10, 1, 10);
      fShow.forEach(function (x) { row(box, x, CW - 20); box.addSpacer(7); blockUsed += lines(x, tw(x) - 28) * LH + 7; });
      w.addSpacer(12); left -= 12; blockUsed += 21;
    }
    let n = 0;
    let stop = false;
    if (GRID) {
      list.forEach(function (x) { if (stop || n >= 5) return; const l = lines(x, tw(x) - 8); if (l <= linesLeft) { linesLeft -= l; if (n) { w.addSpacer(9); blockUsed += 9; } row(w, x, CW); blockUsed += l * LH; n++; } else stop = true; });
      if (fShow.length || n) w.addSpacer(Math.max(0, TB - blockUsed)); // relleno para que el bloque mida siempre lo mismo
    } else list.forEach(function (x) { if (stop) return; const h = rowH(x, false); if (h <= left) { left -= h; row(w, x, CW); w.addSpacer(9); n++; } else stop = true; });
    if (!fShow.length && !n && empty) txt(w, empty, 14, GREY);
    w.addSpacer();
    if (GRID) { // v27: la semana crece para ocupar el hueco que dejan las tareas (filas de 13 a 26 pt)
      // v32: ya no crece con el hueco (la v30–v31 se pasaba de alto y el iPhone cortaba arriba y abajo); casillas bajas y alargadas
      // v33: la semana ocupa el hueco que queda debajo del bloque fijo de tareas (mismo tamaño siempre)
      const GH = Math.max(GRH, Math.min(30, Math.floor((H - used - 8 - TB - 14 + 6) / 5))), CH = GH - 5; // v34: margen de abajo ×1,5 (pedido por el usuario)
      // v28 (opción A4 elegida por el usuario): sin nombres; las casillas vacías llevan un tono suave del color de su ámbito,
      // las hechas el color entero, hoy con borde naranja, y la racha a la derecha en su color (el 0 más apagado)
      // v29: fila centrada; v30: más holgura (el iPhone apretaba el número de racha hasta dejarlo en una rayita)
      // v35 (pedido por el usuario con una captura): en su iPhone 15 Plus (iOS 26) el widget grande mide ~384 pt de ancho, no 364
      // (medido en sus capturas: ancho útil ~360). La cuadrícula empieza donde las tareas y acaba a 34 pt del borde útil;
      // el número de racha va pegado a la derecha (a 7 pt), entre la cuadrícula y el borde.
      const CWR = (sw >= 428 ? 384 : W) - 24;
      const monday = Core.mondayOf(today), CWd = Math.floor((CWR - 12 - 22 - 10 - 12 - 6 * 4) / 7); // v36: empieza donde acaba la rayita de color; v37: mismo margen (24 pt) a la izquierda, entre casillas y número, y del número al borde
      SC.forEach(function (sc, k) {
        const r = w.addStack(); r.centerAlignContent(); r.size = new Size(0, GH); r.addSpacer(12);
        const g = r.addStack(); g.centerAlignContent(); g.spacing = 4;
        for (let i = 0; i < 7; i++) {
          const day = Core.addDays(monday, i), on = !!(D.log[day] && D.log[day][sc.id]), c = g.addStack();
          c.size = new Size(CWd, CH); c.cornerRadius = 4; c.backgroundColor = on ? new Color(sc.color) : new Color(sc.color, 0.16);
          if (day === today) { c.borderColor = ORANGE; c.borderWidth = 1.2; }
        }
        r.addSpacer();
        const rk = Core.streak(D, sc.id, today); txt(r, String(rk), 15, new Color(sc.color, rk ? 1 : 0.6), true); // tamaño fijo, sin encoger
        r.addSpacer(12);
        if (k < SC.length - 1) w.addSpacer(GRS);
      });
    }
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
