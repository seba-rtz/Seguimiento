/* Gestor: cálculos del dinero (sin pantalla). Lo usa app.js y se puede probar aparte.
   v51 (Gestor 2.0): separa DÓNDE está el dinero (4 sitios) de PARA QUÉ es (4 bolsas). Siempre: total de sitios = total de bolsas.
   - Sitios: t Tarjeta · e Efectivo · ah Apartado Ahorro · iv Apartado Inversión.
   - Bolsas: fijos y libres (del mes; al cerrar, lo que sobra o falta pasa a la bolsa ahorro) · ahorro e inversion (se acumulan).
   Datos: D.money = {
     cfg: { start, day, split: { fijos, libres, inversion, ahorro } (%), subs: { fijos: [...], libres: [...] },
            init: { t, e, ah, iv (céntimos en cada sitio al empezar), f, l (de eso, ya para fijos / libres), i (antiguo: inversión pendiente) } },
     mov: [{ id, date, at, cat, c (céntimos > 0; en «ajuste» con signo), acc (sitio), sub, txt, sp (reparto de una nómina),
             b (bolsa de una devolución), de / a (sitios en «mover», bolsas en «reasignar»), to (bolsa de un ajuste) }]
   }
   Tipos (cat): gasto = fijos | libres | ahorro | inversion (la bolsa) pagado desde acc · ingreso = nomina (se reparte; nx = 1: cobrada antes de tiempo, cuenta en el mes siguiente) | extra (a ahorro) |
   devolucion (vuelve a la bolsa b; ref = gasto del que te devuelven) · mover (de un sitio a otro) · reasignar (de una bolsa a otra, sin mover dinero) · ajuste (cuadrar un sitio).
   Antiguos: retirada (= mover t→e) y deposito (= mover e→t) se siguen leyendo. */
(function (root) {
  'use strict';
  var CATS = [
    { id: 'fijos', name: 'Gastos fijos', short: 'Fijos', kind: 'gasto', color: '#4a9bff' },
    { id: 'libres', name: 'Libres', short: 'Libres', kind: 'gasto', color: '#f5b93a' },
    { id: 'ahorro', name: 'Ahorro', short: 'Ahorro', kind: 'gasto', color: '#3ecf8e' },
    { id: 'inversion', name: 'Inversión', short: 'Inversión', kind: 'gasto', color: '#b184ff' },
    { id: 'nomina', name: 'Nómina', short: 'Nómina', kind: 'ingreso', color: '#3ecf8e' },
    { id: 'extra', name: 'Propina u otro ingreso', short: 'Otro ingreso', kind: 'ingreso', color: '#2ec4b6' },
    { id: 'devolucion', name: 'Devolución', short: 'Devolución', kind: 'ingreso', color: '#2ec4b6' },
    { id: 'mover', name: 'Mover dinero', short: 'Mover', kind: 'mover', color: '#8d8d96' },
    { id: 'reasignar', name: 'Mover entre bolsas', short: 'Entre bolsas', kind: 'mover', color: '#8d8d96' },
    { id: 'retirada', name: 'Sacar efectivo', short: 'Sacar efectivo', kind: 'mover', color: '#8d8d96' },
    { id: 'deposito', name: 'Ingresar efectivo', short: 'Ingresar efectivo', kind: 'mover', color: '#8d8d96' },
    { id: 'ajuste', name: 'Ajuste de saldo', short: 'Ajuste', kind: 'ajuste', color: '#8d8d96' }
  ];
  var SITES = [{ id: 't', name: 'Tarjeta', color: '#4a9bff' }, { id: 'e', name: 'Efectivo', color: '#f5b93a' },
    { id: 'ah', name: 'Apartado Ahorro', color: '#3ecf8e' }, { id: 'iv', name: 'Apartado Inversión', color: '#b184ff' }];
  var BAGS = ['fijos', 'libres', 'ahorro', 'inversion'];
  var APB = { ah: 'ahorro', iv: 'inversion' }; // cada apartado y su bolsa
  function siteOk(x) { return x === 't' || x === 'e' || x === 'ah' || x === 'iv'; }
  function bagOk(x) { return BAGS.indexOf(x) >= 0; }
  // Sitios que mueve un «mover» (los antiguos retirada/deposito incluidos)
  function moveEnds(m) {
    if (m.cat === 'retirada') return ['t', 'e'];
    if (m.cat === 'deposito') return ['e', 't'];
    return [siteOk(m.de) ? m.de : 't', siteOk(m.a) ? m.a : 'e'];
  }
  var SPLIT = { fijos: 50, libres: 20, inversion: 20, ahorro: 10 };
  var SUBS = {
    fijos: ['Supermercado', 'Gasolina', 'Transporte', 'Salud', 'Peluquería', 'Otros fijos'],
    libres: ['Comida fuera', 'Ocio', 'Suscripciones', 'Compras personales', 'Otros libres']
  };
  function cat(id) { for (var i = 0; i < CATS.length; i++) if (CATS[i].id === id) return CATS[i]; return CATS[CATS.length - 1]; }

  // Fechas: las mismas funciones de core.js (se carga antes)
  var C = root.Core || require('./core.js'), pad = C.pad, fmt = C.fmt, parse = C.parse, addDays = C.addDays;

  // Periodo que contiene el día d (del día «day» de un mes al día anterior del mes siguiente).
  function periodOf(d, day) {
    day = day || 5;
    var x = parse(d), y = x.getFullYear(), m = x.getMonth();
    if (x.getDate() < day) m--;
    var s = new Date(y, m, day), e = new Date(y, m + 1, day - 1);
    return { start: fmt(s), end: fmt(e) };
  }
  function nextPeriod(p, day) { return periodOf(addDays(p.end, 1), day); }
  /* v4 (pedido por el usuario): el mes no se cierra por fecha, sino cuando llega la nómina. El día de cobro solo dice de qué mes es cada una.
     Devuelve los días en que empieza un mes nuevo. Si una nómina llega en varios pagos, solo el primero cierra; con nx (cobrada unos días antes) también cierra. */
  function cuts(mov, cf) {
    var done = periodOf(cf.start, cf.day).start, out = [];
    sorted(mov).forEach(function (x) {
      if (x.cat !== 'nomina' || x.date < cf.start) return; var p = periodOf(x.date, cf.day), k = x.nx ? addDays(p.end, 1) : p.start;
      if (k > done) { done = k; out.push({ d: x.date, k: k }); }
    });
    return out;
  }
  function prevPeriod(p, day) { return periodOf(addDays(p.start, -1), day); }

  // Céntimos <-> texto
  function toCents(v) {
    if (typeof v === 'number') return Math.round(v * 100);
    var s = String(v == null ? '' : v).trim().replace(/\s|€/g, '');
    if (!s) return NaN;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    if (!/^-?\d*\.?\d*$/.test(s) || s === '.' || s === '-') return NaN;
    return Math.round(parseFloat(s) * 100);
  }
  function eur(c, sign) {
    c = Math.round(c || 0);
    var neg = c < 0, a = Math.abs(c), ent = Math.floor(a / 100), dec = pad(a % 100);
    var s = String(ent).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (neg ? '−' : sign && c > 0 ? '+' : '') + s + ',' + dec + ' €';
  }
  function plain(c) { var a = Math.abs(Math.round(c || 0)); return (c < 0 ? '-' : '') + Math.floor(a / 100) + ',' + pad(a % 100); }

  function blank() { return { cfg: null, mov: [] }; }
  function cfgOf(M) {
    var c = M && M.cfg;
    if (!c) return null;
    return {
      start: c.start, day: c.day || 5,
      split: c.split || SPLIT,
      init: c.init || { t: 0, e: 0, ah: 0, iv: 0, f: 0, l: 0, i: 0 },
      subs: c.subs || SUBS,
      sobra: Array.isArray(c.sobra) ? c.sobra : []
    };
  }
  function splitOk(sp) {
    var n = ['fijos', 'libres', 'inversion', 'ahorro'], s = 0;
    for (var i = 0; i < n.length; i++) { var v = +sp[n[i]]; if (!(v >= 0 && v <= 100)) return false; s += v; }
    return Math.abs(s - 100) < 0.001;
  }
  // v2: a dónde va lo que sobra de fijos y libres al cerrar: 'ahorro' (por defecto) | 'inversion' | 'mes' (se queda para gastar).
  // cfg.sobra = [{ from, to }]: cada cambio vale desde el mes en que se hizo; los meses cerrados no se tocan.
  function sobraAt(cf, d) { var to = 'ahorro'; (cf.sobra || []).forEach(function (x) { if (x.from <= d) to = x.to; }); return to; }
  // Reparto de una nómina en céntimos (el ahorro se lleva el redondeo).
  function share(c, sp) {
    var f = Math.round(c * sp.fijos / 100), l = Math.round(c * sp.libres / 100), i = Math.round(c * sp.inversion / 100);
    return { fijos: f, libres: l, inversion: i, ahorro: c - f - l - i };
  }
  function sorted(mov) {
    return (mov || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.at || 0) - (b.at || 0); });
  }

  // Estado completo hasta «td» (incluido): sitios, bolsas, presupuestos del periodo actual e historial de periodos.
  function calc(M, td) {
    var cf = cfgOf(M);
    if (!cf || !cf.start) return null;
    var day = cf.day, I = cf.init;
    var site = { t: I.t || 0, e: I.e || 0, ah: I.ah || 0, iv: I.iv || 0 };
    var bag = { fijos: I.f || 0, libres: I.l || 0, inversion: (I.iv || 0) + (I.i || 0), ahorro: 0 }, invTot = 0, hold = [];
    // v55 (pedido por el usuario): el ahorro empieza siendo lo del Apartado Ahorro; lo que sobra en tarjeta y efectivo va a libres
    var left = site.t + site.e - bag.fijos - bag.libres - (I.i || 0);
    if (left > 0) bag.libres += left;
    bag.ahorro = site.ah + Math.min(0, left);
    // v53: al empezar, lo que la bolsa Ahorro tiene fuera de su apartado (dinero de tarjeta o efectivo sin reservar) se da por cuadrado:
    // no se avisa de «pasar al apartado» por eso, solo por lo que cambie después
    var base = { ah: bag.ahorro - site.ah, iv: bag.inversion - site.iv - (I.i || 0) };
    var p = periodOf(cf.start, day), CT = cuts(M.mov, cf), ci = 0, hist = [], cur = newStats(p, bag.fijos, bag.libres);
    cur.ahIni = bag.ahorro; cur.ivIni = bag.inversion;
    function newStats(per, f0, l0) {
      return { start: per.start, end: per.end, fIni: f0, lIni: l0, nom: 0, extra: 0, asigF: 0, asigL: 0, asigI: 0, asigA: 0,
        gF: 0, gL: 0, gI: 0, gA: 0, outA: 0, outI: 0, nvI: 0, adj: 0, subs: {}, n: 0 };
    }
    var G = { fijos: 'gF', libres: 'gL', inversion: 'gI', ahorro: 'gA' };
    function pass(x, y, c) { bag[x] -= c; bag[y] += c; if (x === 'ahorro') cur.outA += c; if (y === 'ahorro') cur.outA -= c; if (x === 'inversion') cur.outI += c; if (y === 'inversion') cur.outI -= c; }
    // Reparte una nómina en las bolsas del mes en curso
    function assign(x) {
      var c = Math.round(x.c || 0), sh = share(c, x.sp && splitOk(x.sp) ? x.sp : cf.split);
      bag.fijos += sh.fijos; bag.libres += sh.libres; bag.inversion += sh.inversion; bag.ahorro += sh.ahorro;
      cur.nom += c; cur.asigF += sh.fijos; cur.asigL += sh.libres; cur.asigI += sh.inversion; cur.asigA += sh.ahorro;
    }
    function close(ct) { // ct = la nómina que abre el mes nuevo
      cur.end = addDays(ct.d, -1);
      cur.fFin = bag.fijos; cur.lFin = bag.libres; cur.toSave = bag.fijos + bag.libres; // lo que sobra (o falta, en negativo)
      cur.to = sobraAt(cf, cur.end);
      var f0 = 0, l0 = 0;
      if (cur.to === 'mes') { f0 = bag.fijos; l0 = bag.libres; }
      else { bag[cur.to === 'inversion' && cur.toSave > 0 ? 'inversion' : 'ahorro'] += cur.toSave; bag.fijos = 0; bag.libres = 0; } // si falta dinero, lo pone siempre el ahorro
      hist.push(cur);
      p = { start: ct.d, end: periodOf(ct.k, day).end };
      cur = newStats(p, f0, l0);
      cur.ahIni = bag.ahorro; cur.ivIni = bag.inversion; // v53: acumulado de meses anteriores (sin contar el mes nuevo)
      var hh = hold; hold = []; hh.forEach(assign); // nóminas cobradas antes de tiempo, para este mes
    }
    // v5: lag = dinero de una bolsa que en el banco sigue en la cuenta (visto al comprobar). El apartado enseña lo que hay de verdad
    var LG = M.cfg.lag || {}, lag = { ah: LG.ah || 0, iv: LG.iv || 0 };
    var limit = td && td > cf.start ? td : cf.start;
    sorted(M.mov).forEach(function (m) {
      if (m.date < cf.start) return;
      while (ci < CT.length && m.date >= CT[ci].d) close(CT[ci++]);
      var c = Math.round(m.c || 0), acc = siteOk(m.acc) ? m.acc : 't';
      cur.n++;
      switch (m.cat) {
        case 'nomina':
          site[acc] += c; assign(m); break; // si es la primera de su mes, ya ha cerrado el anterior (cuts)
        case 'extra': site[acc] += c; bag[bagOk(m.b) ? m.b : 'ahorro'] += c; // v5: lo que le dan en efectivo queda en Libres
          cur.extra += c; break;
        case 'devolucion': // no es un ingreso: devuelve el dinero a la bolsa del gasto
          var db = bagOk(m.b) ? m.b : 'libres';
          site[acc] += c; bag[db] += c;
          if (m.rec) { invTot -= c; cur.outI -= c; break; } // v2: vendes una inversión: vuelve a estar por invertir
          if (m.nv) { cur.nvI -= c; break; }
          cur[G[db]] -= c; if (db === 'inversion') invTot -= c;
          if (m.ref && m.sub && (db === 'fijos' || db === 'libres')) cur.subs[db + '|' + m.sub] = (cur.subs[db + '|' + m.sub] || 0) - c; // v2: también baja en «En qué se va»
          break;
        case 'fijos': case 'libres': case 'ahorro': case 'inversion':
          site[acc] -= c; bag[m.cat] -= c;
          if (m.cat === 'inversion' && m.nv) { cur.nvI += c; break; } // v2: gastado con dinero de la inversión, no invertido
          cur[G[m.cat]] += c; if (m.cat === 'inversion') invTot += c; break;
        case 'mover': case 'retirada': case 'deposito':
          var en = moveEnds(m);
          // Traspasos de la v1 que pasaban de lo pendiente: ese dinero ya está donde está, no se toca
          if (!m.bk && !m.auto) ['ah', 'iv'].forEach(function (z) {
            var pd = bag[APB[z]] - site[z] - base[z];
            if (en[1] === z) base[z] -= Math.max(0, c - Math.max(0, pd)); else if (en[0] === z) base[z] += Math.max(0, c - Math.max(0, -pd));
          });
          site[en[0]] -= c; site[en[1]] += c;
          if (LG.at && (m.at || 0) > LG.at && lag[en[1]] != null) lag[en[1]] = Math.max(0, lag[en[1]] - (c - (m.bc || 0))); // guardar a mano salda primero lo pendiente
          if (m.bc && bagOk(m.bd) && bagOk(m.ba)) pass(m.bd, m.ba, m.bc); break; // v2: guardar o sacar de un apartado cambia también la bolsa
        case 'reasignar':
          if (bagOk(m.de) && bagOk(m.a)) { pass(m.de, m.a, c); } break;
        case 'ajuste':
          site[acc] += c; cur.adj += c;
          var to = bagOk(m.to) ? m.to : 'ahorro'; bag[to] += c;
          // v53: al cuadrar la tarjeta o el efectivo, ese dinero ya está donde está: no se pide pasarlo a un apartado
          if (acc === 't' || acc === 'e') { if (to === 'ahorro') base.ah += c; else if (to === 'inversion') base.iv += c; }
          break;
      }
      if ((m.cat === 'fijos' || m.cat === 'libres') && m.sub) {
        var k = m.cat + '|' + m.sub; cur.subs[k] = (cur.subs[k] || 0) + c;
      }
    });
    var due = addDays(p.end, 1), late = limit > cur.end; if (late) cur.end = limit; // la nómina se retrasa: el mes sigue abierto
    // v2: los apartados van solos. Lo que toca al ahorro y a la inversión pasa de la tarjeta (o vuelve a ella): el efectivo es siempre para gastar.
    // Primero lo que vuelve a la tarjeta y después lo que sale de ella
    [-1, 1].forEach(function (dir) {
      ['ah', 'iv'].forEach(function (z) {
        var x = Math.max(0, bag[APB[z]] - base[z] - lag[z]) - site[z]; if (x * dir <= 0) return;
        x = x > 0 ? Math.min(x, Math.max(0, site.t)) : -Math.min(-x, Math.max(0, site[z]));
        site.t -= x; site[z] += x;
      });
    });
    var held = hold.reduce(function (x, y) { return x + Math.round(y.c || 0); }, 0);
    var total = site.t + site.e + site.ah + site.iv;
    return {
      cfg: cf, period: { start: cur.start, end: cur.end }, due: due, late: late, lag: { ah: Math.max(0, bag.ahorro - site.ah - base.ah), iv: Math.max(0, bag.inversion - site.iv - base.iv) }, cur: cur, hist: hist,
      site: site, bag: bag, hold: held, sobra: sobraAt(cf, cur.end), t: site.t, e: site.e, total: total,
      fijos: bag.fijos, libres: bag.libres, inversion: bag.inversion, ahorro: bag.ahorro, invTot: invTot,
      // Lo que la bolsa tiene de más (o de menos) respecto a su apartado: se avisa para mover el dinero de verdad
      pendAh: bag.ahorro - site.ah - base.ah, pendIv: bag.inversion - site.iv - base.iv
    };
  }
  // Estadísticas de un periodo concreto (el actual o uno del historial)
  function statsFor(S, start) {
    if (!S) return null;
    if (S.cur.start === start) return S.cur;
    for (var i = 0; i < S.hist.length; i++) if (S.hist[i].start === start) return S.hist[i];
    return null;
  }
  // Movimientos de un periodo, del más reciente al más antiguo
  function movIn(M, a, b) {
    return sorted(M.mov).filter(function (m) { return m.date >= a && m.date <= b; }).reverse();
  }
  // Para cuadrar con el banco: movimientos de ajuste que hacen falta para llegar a los saldos reales
  // real = { t, e, ah, iv } con lo que hay de verdad (null = no se cuadra ese sitio)
  // Deja escrito cuánto falta por pasar para que cada apartado enseñe lo que hay de verdad. real = { ah, iv } (los que se conozcan)
  function pin(M, real, td, at) {
    var S = calc(M, td), g = { at: at, ah: S.lag.ah, iv: S.lag.iv };
    if (real.ah != null) g.ah = Math.max(0, S.pendAh + S.site.ah - real.ah); if (real.iv != null) g.iv = Math.max(0, S.pendIv + S.site.iv - real.iv);
    if (g.ah || g.iv || M.cfg.lag) M.cfg.lag = g;
  }
  function adjustFor(S, real, realE) {
    if (typeof real !== 'object' || real === null) real = { t: real, e: realE }; // forma antigua (t, e)
    var out = [];
    SITES.forEach(function (x) { var v = real[x.id]; if (v != null && !isNaN(v) && v !== S.site[x.id]) out.push({ acc: x.id, c: v - S.site[x.id] }); });
    return out;
  }

  /* v2 (25 dic). Reglas para no tener que apuntar movimientos aparte. td = hoy. */
  function linked(M, id) { return M.mov.filter(function (x) { return x.auto && x.g === id; }); }
  // Mover a o desde un apartado (m aún fuera de M.mov). Primero salda lo que estuviera pendiente entre la bolsa y su apartado;
  // lo que pase de ahí cambia de bolsa: guardar sale de Libres, y sacar va a «dest» (Libres si no se dice).
  function settle(M, m, td, dest) {
    delete m.bd; delete m.ba; delete m.bc; m.bk = 1;
    var S = calc(M, td), x = APB[m.de], y = APB[m.a], pend, n; if (!S || (!x && !y)) return;
    if (x && y) { m.bd = x; m.ba = y; m.bc = m.c; return; }
    pend = m.a === 'ah' || m.de === 'ah' ? S.pendAh : S.pendIv;
    n = m.c - Math.max(0, y ? pend : -pend); if (n <= 0) return;
    m.bd = y ? 'libres' : x; m.ba = y || (dest === 'fijos' ? 'fijos' : 'libres'); m.bc = n;
  }
  // El efectivo que falte para un gasto se cuenta como sacado del cajero (auto: 1, g: su id)
  function link(M, m, td) {
    M.mov = M.mov.filter(function (x) { return !(x.auto && x.g === m.id); });
    var S = calc(M, td), k = cat(m.cat).kind; if (!S || S.e >= 0) return;
    if ((k === 'gasto' && m.acc === 'e') || (m.cat === 'mover' && m.de === 'e')) M.mov.push({ id: C.uid(), at: (m.at || 0) - 1, date: m.date, cat: 'mover', c: -S.e, de: 't', a: 'e', txt: 'Del cajero', auto: 1, g: m.id });
  }
  // Tras editar o borrar algo antiguo: el efectivo que falte se cuenta como sacado del cajero con el último gasto en efectivo
  function heal(M, td) {
    var S = calc(M, td); if (!S || S.e >= 0) return;
    var g = movIn(M, S.cfg.start, td).filter(function (x) { return x.acc === 'e' && cat(x.cat).kind === 'gasto'; })[0]; if (!g) return;
    var old = linked(M, g.id).filter(function (x) { return x.a === 'e'; })[0];
    if (old) old.c += -S.e; else M.mov.push({ id: C.uid(), at: (g.at || 0) - 1, date: g.date, cat: 'mover', c: -S.e, de: 't', a: 'e', txt: 'Del cajero', auto: 1, g: g.id });
  }
  // Retirada de verdad: sustituye a lo que se dio por sacado en los 7 días anteriores, para no contarlo dos veces
  function takeCash(M, c, date) {
    movIn(M, addDays(date, -7), date).forEach(function (x) {
      if (!x.auto || x.a !== 'e' || c <= 0) return;
      var n = Math.min(c, x.c); c -= n; x.c -= n;
    });
    M.mov = M.mov.filter(function (x) { return !(x.auto && x.c <= 0); });
  }

  root.Money = {
    sobraAt: sobraAt, settle: settle, link: link, linked: linked, heal: heal, takeCash: takeCash,
    CATS: CATS, SITES: SITES, BAGS: BAGS, siteOk: siteOk, bagOk: bagOk, moveEnds: moveEnds, SPLIT: SPLIT, SUBS: SUBS, cat: cat, periodOf: periodOf, nextPeriod: nextPeriod, prevPeriod: prevPeriod,
    toCents: toCents, eur: eur, plain: plain, blank: blank, cfgOf: cfgOf, splitOk: splitOk, share: share,
    calc: calc, statsFor: statsFor, movIn: movIn, adjustFor: adjustFor, pin: pin
  };
  if (typeof module !== 'undefined') module.exports = root.Money;
})(typeof self !== 'undefined' ? self : this);
