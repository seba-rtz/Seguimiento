// SEGUIMIENTO-WIDGET v12 · Widgets de Seguimiento para Scriptable (solo lectura): Parámetro «tareas», «semana» u «objetivos»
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
  // Fondo del color de la zona del día en la que estás ahora (el sueño, sin color)
  const zn = Core.zoneNow ? Core.zoneNow(D) : null;
  if (zn && zn.z.k !== 'sueno') {
    const hx = Core.scopeById(zn.z.k).color, k = 0.3;
    const ch = function (i) { const a = parseInt('121214'.substr(i, 2), 16), b = parseInt(hx.substr(1 + i, 2), 16); return ('0' + Math.round(a + (b - a) * k).toString(16)).slice(-2); };
    w.backgroundColor = new Color('#' + ch(0) + ch(2) + ch(4));
  }

  const sw = Device.screenSize().width;
  const W = sw >= 428 ? 364 : sw >= 414 ? 360 : sw >= 390 ? 338 : 321;
  // Qué widget es: el «Parámetro» del widget (tareas, semana u objetivos) o, si está vacío, según el tamaño.
  const fam = config.widgetFamily || 'large';
  let kind = String(args.widgetParameter || '').trim().toLowerCase();
  if (['tareas', 'semana', 'objetivos'].indexOf(kind) < 0) kind = fam === 'small' ? 'objetivos' : fam === 'medium' ? 'tareas' : 'todo';
  w.setPadding(fam === 'large' ? 14 : 12, 12, 12, 12);
  const DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const today = Core.today(), pd = Core.parse(today);
  const big = kind !== 'todo';

  /* Tareas de hoy */
  function tareas() {
    const items = Core.tasksOn(D, today);
    const pending = items.filter(function (x) { return !Core.getState(x.t, x.d); });
    const done = items.filter(function (x) { return Core.getState(x.t, x.d) === 'done'; });
    const list = pending.concat(done);
    const head = w.addStack();
    head.centerAlignContent();
    txt(head, 'Hoy', big ? 17 : 16, TXT, true);
    head.addSpacer(6);
    txt(head, big ? DIAS[Core.weekday(pd)].slice(0, 3) + ' ' + pd.getDate() + ' ' + MES[pd.getMonth()] : DIAS[Core.weekday(pd)] + ' ' + pd.getDate() + ' ' + MES[pd.getMonth()], 12, GREY);
    head.addSpacer();
    txt(head, res.stale ? 'sin conexión' : (pending.length === 1 ? '1 pendiente' : pending.length + ' pendientes'), 12, res.stale ? GREY : ORANGE);
    w.addSpacer(big ? 8 : 6);
    const MAX = big ? 4 : 5, FS = big ? 15 : 13;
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
      if (t.time) txt(r, t.end && !big ? t.time + '–' + t.end : t.time, big ? 12 : 11, GREY);
      if (!big) { const d = r.addStack(); d.size = new Size(24, 14); d.addSpacer(); txt(d, '•'.repeat(t.priority || 0), 11, GREY); }
      w.addSpacer(big ? 7 : 4);
    });
    if (more) txt(w, '+' + more + ' más', 12, GREY);
    if (!list.length) txt(w, 'No hay tareas para hoy.', FS, GREY);
    w.addSpacer();
  }

  /* Registro de cumplimiento de la semana, con la racha a la derecha */
  function semana() {
    const monday = Core.mondayOf(today);
    const LW = big ? 76 : 78, RW = 28, RH = big ? 18 : 21, SP = big ? 4 : 3;
    const cw = Math.floor((W - 24 - LW - RW - 24) / 7);
    const gridRow = function (label, lcol, cells, total, tcol) {
      const r = w.addStack();
      r.centerAlignContent();
      r.spacing = 3;
      const l = r.addStack();
      l.size = new Size(LW, RH);
      l.centerAlignContent();
      txt(l, label, 13, lcol);
      l.addSpacer();
      cells.forEach(function (c) {
        const s = r.addStack();
        s.size = new Size(cw, RH);
        s.centerAlignContent();
        if (c.fill) { s.backgroundColor = c.fill; s.cornerRadius = 4; }
        if (c.border) { s.borderColor = ORANGE; s.borderWidth = 1.5; s.cornerRadius = 4; }
        if (c.t) { s.addSpacer(); txt(s, c.t, 11, c.tc); s.addSpacer(); }
      });
      const q = r.addStack();
      q.size = new Size(RW, RH);
      q.centerAlignContent();
      q.addSpacer();
      txt(q, total, 15, tcol || GREY, true);
    };
    if (big) w.addSpacer();
    const letters = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
    gridRow('', GREY, letters.map(function (l, i) { return { t: l, tc: Core.addDays(monday, i) === today ? ORANGE : GREY }; }), big ? '🔥' : '');
    w.addSpacer(SP);
    Core.SCOPES.forEach(function (s, k) {
      const cells = [];
      for (let i = 0; i < 7; i++) {
        const day = Core.addDays(monday, i), on = !!(D.log[day] && D.log[day][s.id]);
        cells.push({ fill: on ? new Color(s.color) : OFF, border: day === today });
      }
      const rk = Core.streak(D, s.id, today);
      gridRow(s.name, new Color(s.color), cells, String(rk), rk ? new Color(s.color) : GREY);
      if (!big || k < Core.SCOPES.length - 1) w.addSpacer(SP);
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
    let rows = ['salud', 'formacion', 'proyectos'].map(function (id) {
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
