// SEGUIMIENTO-WIDGET v20 · Widgets de Seguimiento para Scriptable (solo lectura): Parámetro «tareas», «semana» u «objetivos»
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
    a.message = 'Escribe el correo y la contraseña de tu app de seguimiento. Se guardan solo en el llavero de este iPhone.';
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

  /* Tareas de hoy */
  function tareas() {
    const items = Core.tasksOn(D, today);
    // Con hora primero (por hora) y después las que no tienen hora (prioridad y ámbito, como en la app)
    // v20: con el orden a mano de la app (lo movido se queda donde lo dejaste; lo demás, por ámbito y prioridad)
    const pending = (Core.layer ? Core.layer(items) : items).filter(function (x) { return !Core.getState(x.t, x.d); })
      .sort(function (p, q) { const a = p.t.time || '99:99', b = q.t.time || '99:99'; return a < b ? -1 : a > b ? 1 : 0; });
    const done = items.filter(function (x) { return Core.getState(x.t, x.d) === 'done'; });
    // En el widget de Tareas (solo tareas) las hechas no salen: abajo se dice cuántas van (como el desplegable «Completadas» de la app)
    const list = big ? pending : pending.concat(done);
    const head = w.addStack();
    head.centerAlignContent();
    txt(head, 'Hoy', big ? 17 : 16, TXT, true);
    head.addSpacer(6);
    txt(head, big ? DIAS[Core.weekday(pd)].slice(0, 3) + ' ' + pd.getDate() + ' ' + MES[pd.getMonth()] : DIAS[Core.weekday(pd)] + ' ' + pd.getDate() + ' ' + MES[pd.getMonth()], 12, GREY);
    head.addSpacer();
    txt(head, res.stale ? 'sin conexión' : (pending.length === 1 ? '1 pendiente' : pending.length + ' pendientes'), 12, res.stale ? GREY : ORANGE);
    if (zn && kind === 'tareas') {
      const zc = Core.scopeById(zn.z.k).color, e = zn.e >= 1440 ? 'medianoche' : 'las ' + Core.pad(Math.floor(zn.e / 60)) + ':' + Core.pad(zn.e % 60);
      w.addSpacer(2);
      txt(w, Core.scopeById(zn.z.k).name + ' · hasta ' + e, 11, new Color(mix(zc, 0.55, 'ffffff')));
    }
    w.addSpacer(big ? 8 : 6);
    const MAX = big ? (fam === 'large' ? 12 : 4) : 5, FS = big ? 15 : 13; // grande solo con tareas: hasta 12
    const more = list.length > MAX ? list.length - MAX + 1 : 0;
    const shown = more ? list.slice(0, MAX - 1) : list;
    shown.forEach(function (x) {
      const t = x.t, isDone = Core.getState(t, x.d) === 'done', sc = Core.scopeById(t.scope);
      const r = w.addStack();
      r.centerAlignContent();
      r.spacing = 8;
      const bar = r.addStack();
      bar.size = new Size(big ? 4 : 3, big ? 18 : 16);
      bar.cornerRadius = 2;
      bar.backgroundColor = new Color(sc.color, isDone ? 0.4 : 1);
      const tt = txt(r, (isDone ? '✓ ' : '') + t.title, FS, TXT);
      if (isDone) tt.textOpacity = 0.45;
      r.addSpacer();
      if (t.time) { const hb = r.addStack(); hb.size = new Size(big ? 42 : 66, 16); hb.addSpacer(); txt(hb, t.end && !big ? t.time + '–' + t.end : t.time, big ? 12 : 11, GREY); }
      if (!big) { const d = r.addStack(); d.size = new Size(24, 14); d.addSpacer(); txt(d, '•'.repeat(t.priority || 0), 11, GREY); }
      w.addSpacer(big ? 7 : 4);
    });
    if (more) txt(w, '+' + more + ' más', 12, GREY);
    if (!list.length) txt(w, items.length ? 'No te quedan tareas pendientes hoy.' : 'No hay tareas para hoy.', FS, GREY);
    w.addSpacer();
    if (big && done.length) txt(w, '✓ ' + (done.length === 1 ? '1 completada' : done.length + ' completadas'), 12, GREY);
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

  if (kind === 'tareas') tareas();
  else if (kind === 'semana') semana();
  else if (kind === 'objetivos') objetivos();
  else { tareas(); semana(); objetivos(); }
  return w;
}

const widget = await main();
if (config.runsInApp) await widget.presentLarge(); // al ejecutarlo con ▶ se ve el grande (todo junto)
Script.setWidget(widget);
Script.complete();
