// SEGUIMIENTO-SIRI v4 · Hablar con la app desde Siri (atajo «Tarea» + Scriptable).
// El atajo pregunta «¿Qué quieres hacer?», pasa lo dictado a este script y Siri lee la respuesta.
// Entiende: tareas nuevas, gastos, hábitos, completar una tarea y «qué tengo hoy/mañana».
// Escribe en Supabase con la misma comprobación que la app (solo si nadie ha cambiado los datos entre medias).
const SiriSeg = (function () {
  'use strict';
  var BASE = 'https://seba-rtz.github.io/Seguimiento/';
  var SB = 'https://brclicidivpxqmzfxwsb.supabase.co';
  var KEY = 'sb_publishable_javfWi55UYm9z1f8pEYZMg_KSKgIlsa';

  /* ---------- Texto ---------- */
  // Minúsculas y sin tildes, con la MISMA longitud que el original (así se pueden recortar trozos de los dos a la vez).
  function norm(s) {
    var o = '';
    for (var i = 0; i < s.length; i++) {
      var c = s[i].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      o += c.length === 1 ? c : (c[0] || ' ');
    }
    return o;
  }
  function Txt(orig) {
    var o = String(orig || '').normalize('NFC').replace(/\s+/g, ' ').trim();
    this.o = ' ' + o + ' ';
    this.s = norm(this.o);
  }
  // Busca la expresión en el texto normalizado; si la encuentra, la borra (de los dos) y devuelve el resultado.
  Txt.prototype.take = function (re) {
    var m = re.exec(this.s);
    if (!m) return null;
    var a = m.index, b = a + m[0].length, sp = new Array(b - a + 1).join(' ');
    this.s = this.s.slice(0, a) + sp + this.s.slice(b);
    this.o = this.o.slice(0, a) + sp + this.o.slice(b);
    return m;
  };
  Txt.prototype.has = function (re) { return re.test(this.s); };
  Txt.prototype.rest = function () {
    var r = this.o.replace(/[.,;:¿?¡!]+/g, ' ').replace(/\s+/g, ' ').trim();
    // palabras de enlace sueltas al principio o al final («para», «de», «en»…)
    var w = '(?:de|del|en|para|el|la|los|las|a|al|que|y|con|por|un|una|unos|unas)';
    var re1 = new RegExp('^(?:' + w + '\\s+)+', 'i'), re2 = new RegExp('(?:\\s+' + w + ')+$', 'i');
    for (var i = 0; i < 3; i++) r = r.replace(re1, '').replace(re2, '').trim();
    if (/^(?:de|del|en|para|el|la|los|las|a|al|que|y|con|por|un|una)$/i.test(r)) r = '';
    return r;
  };
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function esc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function words(s) { return norm(s).split(/[^a-z0-9ñ]+/).filter(function (w) { return w.length > 2; }); }

  var NUM = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
    trece: 13, catorce: 14, quince: 15, veinte: 20, treinta: 30 };
  var NUMW = 'una|un|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|veinte|treinta';
  function num(x) { return /^\d+$/.test(x) ? +x : (NUM[x] || NaN); }
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var DIAS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
  var DIAS_TXT = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

  /* ---------- Fechas y horas ---------- */
  // Devuelve AAAA-MM-DD o null. También mira «todos los días» / «cada lunes» (repetición).
  function takeDate(T, C, td) {
    var m, out = { date: null, rec: null };
    if ((m = T.take(/\b(?:todos los dias|cada dia|a diario|diariamente)\b/))) { out.rec = { type: 'daily' }; out.date = td; }
    else if ((m = T.take(/\b(?:todos los|cada) (lunes|martes|miercoles|jueves|viernes|sabados?|domingos?)\b/))) {
      var k = DIAS.indexOf(m[1].replace(/s$/, '').replace(/^sabado$|^domingo$/, function (x) { return x; }));
      if (k < 0) k = DIAS.indexOf(m[1].replace(/os$/, 'o'));
      out.rec = { type: 'weekly', days: [k] };
      out.date = nextDow(C, td, k, true);
    }
    if (out.date) return out;
    if (T.take(/\bpasado manana\b/)) out.date = C.addDays(td, 2);
    else if (T.take(/\b(?:manana)\b/)) out.date = C.addDays(td, 1);
    else if (T.take(/\b(?:hoy|esta tarde|esta noche|esta manana|esta mañana)\b/)) out.date = td;
    else if ((m = T.take(/\bayer\b/))) out.date = C.addDays(td, -1);
    else if ((m = T.take(new RegExp('\\b(?:dentro de|en) (\\d+|' + NUMW + ') (dias?|semanas?)\\b')))) {
      var n = num(m[1]); if (n > 0) out.date = C.addDays(td, /^semana/.test(m[2]) ? 7 * n : n);
    }
    else if (T.take(/\b(?:la semana que viene|la proxima semana|la semana proxima)\b/)) out.date = C.addDays(C.mondayOf(td), 7);
    else if ((m = T.take(/\b(?:el |este |esta )?(?:proximo |este )?(lunes|martes|miercoles|jueves|viernes|sabado|domingo)(?: que viene| proximo)?\b/))) {
      out.date = nextDow(C, td, DIAS.indexOf(m[1]), false);
    }
    else if ((m = T.take(new RegExp('\\b(?:el )?(?:dia )?(\\d{1,2})(?: de (' + MESES.join('|') + '))?(?: de (\\d{4}))?\\b(?! ?(?:euros?|€|minutos|horas|dias|semanas))')))) {
      var d = +m[1], mo = m[2] ? MESES.indexOf(m[2]) : -1, t = C.parse(td), y = m[3] ? +m[3] : t.getFullYear();
      if (d >= 1 && d <= 31) {
        if (mo < 0) { mo = t.getMonth(); if (d < t.getDate()) mo++; }
        else if (!m[3] && (mo < t.getMonth() || (mo === t.getMonth() && d < t.getDate()))) y++;
        var x = new Date(y, mo, Math.min(d, C.dim(y + Math.floor(mo / 12), (mo % 12) + 1)));
        out.date = C.fmt(x);
      }
    }
    return out;
  }
  // Próximo día de la semana k (lunes = 0). Si hoy es ese día: hoy (incluyeHoy) o dentro de 7.
  function nextDow(C, td, k, incluyeHoy) {
    var w = C.weekday(C.parse(td)), n = (k - w + 7) % 7;
    if (n === 0 && !incluyeHoy) n = 7;
    return C.addDays(td, n);
  }
  function hm(h, mi) { return (h < 10 ? '0' : '') + h + ':' + (mi < 10 ? '0' : '') + mi; }
  // Convierte hora + minutos + franja («de la tarde»…) en HH:MM. Sin franja, de 1 a 7 se entiende por la tarde.
  function toHM(hx, mx, per, rel) {
    var h = num(hx), mi = 0;
    if (isNaN(h) || h > 24) return null;
    if (mx) {
      if (/^\d{2}$/.test(mx) && !rel) mi = +mx;
      else if (rel === 'y') mi = mx === 'media' ? 30 : mx === 'cuarto' ? 15 : num(mx);
      else if (rel === 'menos') { mi = 60 - (mx === 'cuarto' ? 15 : num(mx)); h = h - 1; if (h < 0) h = 23; }
    }
    if (isNaN(mi) || mi > 59) return null;
    if (per === 'tarde' || per === 'noche') { if (h < 12) h += 12; if (per === 'noche' && h === 24) h = 0; }
    else if (per === 'madrugada' || per === 'manana') { if (h === 12) h = per === 'madrugada' ? 0 : 12; }
    else if (h >= 1 && h <= 7) h += 12;
    if (h === 24) h = 0;
    return hm(h, mi);
  }
  var HORA = '(\\d{1,2}|' + NUMW + ')(?:[:.h](\\d{2})| (y|menos) (media|cuarto|\\d{1,2}|' + NUMW + '))?(?: (?:horas|h))?';
  var PER = '(?: (?:de|por) la (manana|tarde|noche|madrugada)| en punto)?';
  function takeTime(T) {
    var m;
    if ((m = T.take(new RegExp('\\b(?:de|desde) (?:las? )?' + HORA + PER + ' (?:a|hasta) (?:las? )?' + HORA + PER + '\\b')))) {
      var p2 = m[10] || m[5];
      var a = toHM(m[1], m[2] || m[4], m[5] || p2, m[2] ? '' : m[3]), b = toHM(m[6], m[7] || m[9], p2, m[7] ? '' : m[8]);
      if (a && b && b < a && +b.slice(0, 2) < 12) b = hm(+b.slice(0, 2) + 12, +b.slice(3));
      if (a) return { time: a, end: b && b > a ? b : null };
    }
    if ((m = T.take(new RegExp('\\ba (?:las?|la) ' + HORA + PER + '\\b')))) {
      var t = toHM(m[1], m[2] || m[4], m[5], m[2] ? '' : m[3]);
      if (t) return { time: t, end: null };
    }
    if ((m = T.take(/\b(?:a )?mediodia\b/))) return { time: '14:00', end: null };
    return { time: null, end: null };
  }
  function dayTxt(C, d, td) {
    if (!d) return '';
    if (d === td) return 'hoy';
    if (d === C.addDays(td, 1)) return 'mañana';
    if (d === C.addDays(td, -1)) return 'ayer';
    if (d === C.addDays(td, 2)) return 'pasado mañana';
    var x = C.parse(d), n = C.diffDays(td, d);
    if (n > 0 && n < 7) return 'el ' + DIAS_TXT[C.weekday(x)];
    return 'el ' + DIAS_TXT[C.weekday(x)] + ' ' + x.getDate() + ' de ' + MESES[x.getMonth()];
  }

  /* ---------- Ámbitos ---------- */
  function scopeRe(name) {
    var n = esc(norm(name)).replace(/s$/, '');
    return n + 's?';
  }
  // Busca un ámbito. Primero «en Formación» / «ámbito Formación»; si no, el nombre suelto (salvo «Tareas», que se confunde con «tarea»).
  function takeScope(T, C) {
    var L = C.SCOPES, i, m;
    for (i = 0; i < L.length; i++) {
      if ((m = T.take(new RegExp('\\b(?:en|de|para|del?)? ?(?:el |la )?(?:ambito|area|categoria)(?: de)? ' + scopeRe(L[i].name) + '\\b')))) return L[i];
    }
    for (i = 0; i < L.length; i++) {
      if ((m = T.take(new RegExp('\\b(?:en|para) (?:el |la )?' + scopeRe(L[i].name) + '\\b')))) return L[i];
    }
    for (i = 0; i < L.length; i++) {
      if (/^tareas?$/.test(norm(L[i].name))) continue;
      if ((m = T.take(new RegExp('\\b(?:de |del )?' + scopeRe(L[i].name) + '\\b')))) return L[i];
    }
    return null;
  }
  function scopeNames(C) {
    var n = C.SCOPES.map(function (s) { return s.name; });
    return n.length > 1 ? n.slice(0, -1).join(', ') + ' o ' + n[n.length - 1] : n.join('');
  }

  /* ---------- Gastos ---------- */
  var GASTO_KW = {
    'Supermercado': 'super|supermercado|mercadona|lidl|carrefour|alcampo|aldi|eroski|consum|hipercor|la compra|compra',
    'Gasolina': 'gasolina|gasoil|gasoleo|diesel|repostar|repostaje|gasolinera',
    'Transporte': 'bus|autobus|tren|metro|taxi|uber|cabify|bolt|billete|bonobus|parking|aparcamiento|peaje|renfe|alsa',
    'Salud': 'farmacia|medico|dentista|medicinas?|medicamentos?|fisio|fisioterapeuta|optica',
    'Peluquería': 'peluqueria|peluquero|barberia|barbero|corte de pelo',
    'Comida fuera': 'restaurante|bar|cena|comida|almuerzo|desayuno|cafe|cafes|cerveza|cervezas|copas?|pizza|hamburguesa|burger|kebab|mcdonalds|telepizza|glovo|just eat|uber eats|tapas|bocadillo',
    'Ocio': 'cine|concierto|entradas?|fiesta|discoteca|videojuegos?|juegos?|viaje|museo|bolera|escape room',
    'Suscripciones': 'netflix|spotify|hbo|disney|prime video|amazon prime|suscripcion|icloud|youtube|chatgpt|claude|gimnasio|gym',
    'Compras personales': 'ropa|zapatillas|zapatos|amazon|regalo|libro|libros|zara|primark|shein|camiseta|pantalon'
  };
  function takeGastoSub(T, cf) {
    var subs = cf.subs || {}, all = [];
    ['fijos', 'libres'].forEach(function (b) { (subs[b] || []).forEach(function (n) { all.push({ b: b, n: n }); }); });
    var i, m;
    // 1) el nombre de una subcategoría tal cual
    for (i = 0; i < all.length; i++) if ((m = T.take(new RegExp('\\b(?:en |de )?(?:el |la |los |las )?' + esc(norm(all[i].n)) + '\\b')))) return all[i];
    // 2) palabras típicas (sin borrarlas: quedan como descripción)
    for (i = 0; i < all.length; i++) {
      var kw = GASTO_KW[all[i].n];
      if (kw && T.has(new RegExp('\\b(?:' + kw + ')\\b'))) return all[i];
    }
    return null;
  }
  function takeAmount(T) {
    var m = T.take(new RegExp('\\b(\\d{1,3}(?:\\.\\d{3})+|\\d+)(?:[.,](\\d{1,2}))? ?(?:euros?|€|eur|pavos)?(?: (?:con|y) (\\d{1,2}|' + NUMW + ')(?: (?:centimos?|cents?))?)?(?: ?(?:euros?|€|eur))?(?=\\s|$)'));
    if (!m) {
      m = T.take(new RegExp('\\b(' + NUMW + ') (?:euros?|€|pavos)(?: (?:con|y) (\\d{1,2}|' + NUMW + '))?'));
      if (!m) return NaN;
      return num(m[1]) * 100 + (m[2] ? num(m[2]) : 0);
    }
    var e = +m[1].replace(/\./g, ''), c = 0;
    if (m[2]) c = m[2].length === 1 ? +m[2] * 10 : +m[2];
    else if (m[3]) c = num(m[3]);
    if (isNaN(c) || c > 99) c = 0;
    return e * 100 + c;
  }

  /* ---------- Tareas para consultar / completar ---------- */
  function pending(C, D, d, td) {
    var L = C.tasksOn(D, d).filter(function (x) { return !C.getState(x.t, d); });
    L = C.sortItems(L);
    L.sort(function (a, b) { return (a.t.time || '99') < (b.t.time || '99') ? -1 : (a.t.time || '99') > (b.t.time || '99') ? 1 : 0; });
    return L;
  }
  function overdue(C, D, td) {
    var out = [];
    D.tasks.forEach(function (t) {
      if (t.deleted || !t.date) return;
      if (!t.rec) { if (t.date < td && !t.state) out.push({ t: t, d: t.date }); return; }
      var ms = C.missed(t, td); if (ms.length) out.push({ t: t, d: ms[0] });
    });
    return out;
  }
  function listTxt(L) {
    var it = L.slice(0, 8).map(function (x) { return x.t.title + (x.t.time ? ' a las ' + x.t.time : ''); });
    var s = it.length > 1 ? it.slice(0, -1).join(', ') + ' y ' + it[it.length - 1] : it[0];
    if (L.length > 8) s += ', y ' + (L.length - 8) + ' más';
    return s;
  }

  /* ---------- Entender la frase ---------- */
  // Devuelve { error } o { kind, apply(D) -> mensaje para Siri, read: true si no cambia nada }.
  function understand(text, D, C, MY, td) {
    C.applyPrefs(D);
    var T = new Txt(text);
    if (!T.s.trim()) return { error: 'No he oído nada. Vuelve a intentarlo.' };

    // 1) Consultar: «qué tengo hoy», «qué me queda mañana», «tareas del viernes»
    if (T.has(/\b(?:que tengo|que me queda|que hay|que toca|mis tareas|tareas (?:de|del|para) (?:hoy|manana|pasado|el|este|esta|lunes|martes|miercoles|jueves|viernes|sabado|domingo)|agenda|que tareas|cuantas tareas)\b/) && !T.has(/\b(?:apunta|anade|crea)\b/)) {
      var dq = takeDate(T, C, td).date || td;
      return { kind: 'consulta', read: true, apply: function (D2) {
        var L = pending(C, D2, dq, td), dt = dayTxt(C, dq, td), od = dq === td ? overdue(C, D2, td) : [];
        var s = L.length ? cap(dt) + ' te ' + (L.length === 1 ? 'queda 1 tarea: ' : 'quedan ' + L.length + ' tareas: ') + listTxt(L) + '.' :
          (dq === td ? 'No te queda nada para hoy.' : 'No tienes nada para ' + dt + '.');
        if (od.length) s += ' Además tienes ' + (od.length === 1 ? '1 atrasada: ' : od.length + ' atrasadas: ') + listTxt(od) + '.';
        return s;
      } };
    }

    // 2) Hábitos: «marca el hábito de Salud», «desmarca Formación de ayer»
    if (T.has(/\b(?:habitos?|registro|he cumplido|cumplido)\b/) || T.has(/^\s*(?:des)?marca(?:r)?\b(?! (?:como )?(?:hecha|hecho|completada))/)) {
      var off = !!T.take(/\b(?:desmarca(?:r)?|quita(?:r)?|borra(?:r)?|no he cumplido)\b/);
      T.take(/\b(?:marca(?:r)?|he cumplido|cumplido|apunta)\b/);
      var dh = takeDate(T, C, td).date || td, sh = takeScope(T, C);
      if (!sh) return { error: 'No sé qué hábito marcar. Dime el ámbito: ' + scopeNames(C) + '.' };
      if (dh > td) return { error: 'No se puede marcar un día que aún no ha llegado.' };
      return { kind: 'habito', apply: function (D2) {
        D2.log[dh] = D2.log[dh] || {};
        if (off) delete D2.log[dh][sh.id]; else D2.log[dh][sh.id] = true;
        if (!Object.keys(D2.log[dh]).length) delete D2.log[dh];
        if (off) return 'Quitado el hábito de ' + sh.name + ' de ' + dayTxt(C, dh, td) + '.';
        var r = C.streak(D2, sh.id, td);
        return 'Marcado ' + sh.name + ' ' + dayTxt(C, dh, td) + '.' + (r > 1 ? ' Llevas ' + r + ' días seguidos.' : '');
      } };
    }

    // 3) Gastos: «gasto de 12 euros en el súper», «he pagado 3,50 en efectivo en el bus»
    if (T.has(/^\s*(?:apunta(?:me)? |anade |nuevo |un )?(?:un )?(?:gasto|gastos|gaste|he gastado|me he gastado|pague|he pagado|me ha costado)\b/)) {
      T.take(/^\s*(?:apunta(?:me)? |anade |nuevo |un )?(?:un )?(?:gastos?|gaste|he gastado|me he gastado|pague|he pagado|me ha costado)\b(?: de)?/);
      var M = D.money, cf = MY.cfgOf(M);
      if (!cf || !cf.start) return { error: 'El Gestor aún no está configurado. Hazlo primero en la app.' };
      var c = takeAmount(T);
      if (!(c > 0)) return { error: 'No he entendido el importe. Prueba: «gasto de 12 con 50 en el súper».' };
      var acc = T.take(/\b(?:en|con) (?:efectivo|metalico|dinero en mano)\b|\ben mano\b/) ? 'e' : 't';
      T.take(/\b(?:con|en|por) (?:la )?(?:tarjeta|bizum|el movil|apple pay)\b/);
      var dg = takeDate(T, C, td).date || td;
      var bag = T.take(/\b(?:de |en |a |como )?(?:los |la |las )?(?:gastos? )?fijos?\b/) ? 'fijos' : T.take(/\b(?:de |en |a |como )?(?:los |la |las )?(?:gastos? )?(?:libres?(?: de culpa)?|caprichos?)\b/) ? 'libres' : null;
      var sub = takeGastoSub(T, cf);
      if (sub && !bag) bag = sub.b;
      if (sub && sub.b !== bag) sub = null;
      bag = bag || 'libres';
      if (dg < cf.start) return { error: 'El Gestor empieza el ' + C.parse(cf.start).getDate() + ' de ' + MESES[C.parse(cf.start).getMonth()] + '. No se pueden apuntar gastos de antes.' };
      if (dg > td) return { error: 'No se puede apuntar un gasto con fecha futura.' };
      var txt = cap(T.rest()).slice(0, 80);
      return { kind: 'gasto', apply: function (D2) {
        D2.money = D2.money || { cfg: null, mov: [] };
        D2.money.mov = D2.money.mov || [];
        var m = { id: C.uid(), at: Date.now(), date: dg, cat: bag, c: c, txt: txt, acc: acc };
        if (sub) m.sub = sub.n;
        D2.money.mov.push(m);
        var s = 'Apuntado: ' + MY.eur(c) + (sub ? ' en ' + sub.n : '') + ', de ' + (bag === 'fijos' ? 'fijos' : 'libres') + (acc === 'e' ? ', en efectivo' : '') + (dg !== td ? ', ' + dayTxt(C, dg, td) : '') + '.';
        try { var S = MY.calc(D2.money, td); if (S) s += ' Te quedan ' + MY.eur(S.fijos + S.libres) + ' para gastar.'; } catch (e) {}
        return s;
      } };
    }

    // 4) Completar: «completa estudiar macro», «he hecho la colada»
    if (T.has(/^\s*(?:completa(?:r|da)?|termina(?:r|da)?|he terminado|ya he terminado|he hecho|ya he hecho|hecha|hecho|marca(?:r)? (?:como )?hecha|tacha(?:r)?)\b/)) {
      T.take(/^\s*(?:completa(?:r|da)?|termina(?:r|da)?|he terminado|ya he terminado|he hecho|ya he hecho|hecha|hecho|marca(?:r)? (?:como )?hecha|tacha(?:r)?)\b(?: (?:la|el) tarea(?: de)?)?/);
      T.take(/\b(?:como hecha|de hoy)\b/);
      var q = words(T.rest());
      if (!q.length) return { error: 'Dime qué tarea quieres completar.' };
      return { kind: 'completar', apply: function (D2) {
        var cands = pending(C, D2, td, td).concat(overdue(C, D2, td)), best = [], bs = 0;
        cands.forEach(function (x) {
          var tw = words(x.t.title), sc = 0;
          q.forEach(function (w) { if (tw.some(function (y) { return y === w || (w.length > 4 && (y.indexOf(w) === 0 || w.indexOf(y) === 0)); })) sc++; });
          sc = sc / Math.max(q.length, 1);
          if (sc > bs) { bs = sc; best = [x]; } else if (sc === bs && sc > 0 && best.every(function (b) { return b.t !== x.t; })) best.push(x);
        });
        if (!best.length || bs < 0.5) throw new Error('No encuentro ninguna tarea pendiente de hoy que se llame así.');
        if (best.length > 1) throw new Error('Hay varias parecidas: ' + listTxt(best) + '. Dime cuál.');
        var x = best[0];
        C.setState(x.t, x.d, 'done');
        var rest = pending(C, D2, td, td).length;
        return 'Hecho: ' + x.t.title + '.' + (rest ? ' Te ' + (rest === 1 ? 'queda 1' : 'quedan ' + rest) + ' para hoy.' : ' ¡Ya no te queda nada para hoy!');
      } };
    }

    // 5) Tarea nueva (por defecto)
    T.take(/^\s*(?:(?:oye |vale )?(?:apunta(?:me)?|anade|añade|agrega|crea|pon(?:me)?|nueva|recuerdame|recordar|tengo que|hay que)(?: una?)?(?: nueva)?(?: tarea)?(?: (?:de|para|que))?|(?:una )?(?:nueva )?tarea(?: de| para| que)?)\b/);
    var pr = 0, pm;
    if ((pm = T.take(/\b(?:con )?prioridad (alta|media|baja|maxima|minima)\b/))) pr = { alta: 3, maxima: 3, media: 2, baja: 1, minima: 1 }[pm[1]];
    else if (T.take(/\b(?:es )?(?:urgente|muy importante|importante)\b/)) pr = 3;
    var tm = takeTime(T), dt0 = takeDate(T, C, td), sc0 = takeScope(T, C), subId = null;
    T.take(/\b(?:por la|de la) (?:manana|tarde|noche)\b/);
    if (sc0) {
      var subs = (D.meta.subs || []).filter(function (x) { return x.scope === sc0.id; });
      for (var i = 0; i < subs.length; i++) {
        var nn = esc(norm(subs[i].name));
        if (T.take(new RegExp('\\b(?:en|de la subcategoria|subcategoria) ' + nn + '\\b'))) { subId = subs[i].id; break; }
        if (T.has(new RegExp('\\b' + nn + '\\b'))) { subId = subs[i].id; break; }
      }
    }
    var title = cap(T.rest()).slice(0, 200);
    if (!title) return { error: 'No he entendido la tarea. Prueba: «apunta estudiar macro mañana a las 5 en Formación».' };
    if (!sc0) return { error: 'Me falta el ámbito de «' + title + '». Vuelve a decirlo añadiendo en ' + scopeNames(C) + '.' };
    var date = dt0.date, rec = dt0.rec;
    if (tm.time && !date) date = td;
    if (date && date < td && !rec) return { error: 'Esa fecha ya ha pasado. Dime otro día.' };
    return { kind: 'tarea', apply: function (D2) {
      var t = { id: C.uid(), created: Date.now(), title: title, scope: sc0.id, sub: subId, priority: pr, date: date || null, time: tm.time, end: tm.end, rec: rec };
      D2.tasks.push(t);
      var s = 'Apuntada «' + title + '» en ' + sc0.name;
      if (rec) s += rec.type === 'daily' ? ', todos los días' : ', todos los ' + DIAS_TXT[rec.days[0]] + (rec.days[0] < 5 ? '' : '');
      else if (date) s += ', ' + dayTxt(C, date, td);
      else s += ', sin fecha, en Ideas › Activas';
      if (tm.time) s += ' a las ' + tm.time + (tm.end ? ' hasta las ' + tm.end : '');
      if (pr === 3) s += ', prioridad alta';
      return s + '.';
    } };
  }

  /* ---------- Supabase ---------- */
  async function login() {
    var email = Keychain.contains('seg.email') ? Keychain.get('seg.email') : null;
    var pass = Keychain.contains('seg.pass') ? Keychain.get('seg.pass') : null;
    if (!email || !pass) throw new Error('Primero abre el widget de Tareas en Scriptable e inicia sesión una vez.');
    var r = new Request(SB + '/auth/v1/token?grant_type=password');
    r.method = 'POST';
    r.headers = { apikey: KEY, 'Content-Type': 'application/json' };
    r.body = JSON.stringify({ email: email, password: pass });
    var j = await r.loadJSON();
    if (!j || !j.access_token) throw new Error('No he podido entrar en tu cuenta. Abre el widget en Scriptable y vuelve a iniciar sesión.');
    return { tok: j.access_token, uid: j.user && j.user.id };
  }
  async function readRow(s) {
    var r = new Request(SB + '/rest/v1/datos?select=contenido,actualizado&limit=1');
    r.headers = { apikey: KEY, Authorization: 'Bearer ' + s.tok };
    var rows = await r.loadJSON();
    if (r.response.statusCode !== 200 || !Array.isArray(rows) || !rows[0]) throw new Error('No he podido leer tus datos.');
    return rows[0];
  }
  async function writeRow(s, base, D) {
    var r = new Request(SB + '/rest/v1/datos?user_id=eq.' + s.uid + '&actualizado=eq.' + encodeURIComponent(base));
    r.method = 'PATCH';
    r.headers = { apikey: KEY, Authorization: 'Bearer ' + s.tok, 'Content-Type': 'application/json', Prefer: 'return=representation' };
    r.body = JSON.stringify({ contenido: D, actualizado: new Date().toISOString() });
    var j = await r.loadJSON();
    if (r.response.statusCode >= 300) throw new Error('No he podido guardar (error ' + r.response.statusCode + ').');
    return Array.isArray(j) && j.length > 0; // false: alguien cambió los datos entre medias → se repite
  }
  async function loadLib(name) {
    var fm = FileManager.local(), p = fm.joinPath(fm.documentsDirectory(), 'seguimiento-' + name);
    try {
      var t = await new Request(BASE + name + '?t=' + Date.now()).loadString();
      if (t && t.length > 200) fm.writeString(p, t);
    } catch (e) {}
    if (!fm.fileExists(p)) throw new Error('Sin conexión.');
    return fm.readString(p);
  }

  async function run() {
    var text = args.shortcutParameter || (args.plainTexts && args.plainTexts[0]) || '';
    if (Array.isArray(text)) text = text.join(' ');
    // v3: el atajo copia lo dictado al portapapeles (la lista «Text Input» de Scriptable no guarda la variable).
    // Se lee y se vacía, para que un uso posterior no repita lo mismo.
    if (!String(text || '').trim() && typeof Pasteboard !== 'undefined') {
      try { text = Pasteboard.pasteString() || ''; if (text) Pasteboard.copyString(''); } catch (e) { text = ''; }
    }
    var out;
    try {
      var C = new Function(await loadLib('core.js') + '\nreturn globalThis.Core;')();
      var MY = new Function(await loadLib('money.js') + '\nreturn globalThis.Money;').call(globalThis);
      var s = await login();
      for (var i = 0; i < 4; i++) {
        var row = await readRow(s), D = row.contenido;
        if (!C.validate(D)) throw new Error('Tus datos no se pueden leer. Abre la app.');
        C.normalize(D);
        var td = C.today(), u = understand(String(text), D, C, MY, td);
        if (u.error) { out = u.error; break; }
        out = u.apply(D);
        if (u.read) break;
        if (await writeRow(s, row.actualizado, D)) break;
        out = null;
      }
      if (out == null) out = 'Los datos estaban cambiando y no he podido guardar. Vuelve a intentarlo.';
    } catch (e) {
      out = (e && e.message) || 'Algo ha fallado.';
      if (/network|offline|internet|conexi/i.test(out)) out = 'No hay conexión a internet. Inténtalo luego.';
    }
    Script.setShortcutOutput(out);
    if (config.runsInApp) { var a = new Alert(); a.title = 'Tareas'; a.message = out; a.addAction('Vale'); await a.present(); }
    Script.complete();
    return out;
  }

  return { understand: understand, norm: norm, run: run };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = SiriSeg;
else if (typeof Script !== 'undefined') return SiriSeg.run();
