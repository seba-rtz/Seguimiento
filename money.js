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
   Tipos (cat): gasto = fijos | libres | ahorro | inversion (la bolsa) pagado desde acc · ingreso = nomina (se reparte) | extra (a ahorro) |
   devolucion (vuelve a la bolsa b) · mover (de un sitio a otro) · reasignar (de una bolsa a otra, sin mover dinero) · ajuste (cuadrar un sitio).
   Antiguos: retirada (= mover t→e) y deposito (= mover e→t) se siguen leyendo. */
(function (root) {
  'use strict';
  var CATS = [
    { id: 'fijos', name: 'Gastos fijos', short: 'Fijos', kind: 'gasto', color: '#ff9f43' },
    { id: 'libres', name: 'Libres de culpa', short: 'Libres', kind: 'gasto', color: '#ff6fa8' },
    { id: 'ahorro', name: 'Ahorro', short: 'Ahorro', kind: 'gasto', color: '#34c759' },
    { id: 'inversion', name: 'Inversión', short: 'Inversión', kind: 'gasto', color: '#a56bff' },
    { id: 'nomina', name: 'Nómina', short: 'Nómina', kind: 'ingreso', color: '#4a9bff' },
    { id: 'extra', name: 'Propina u otro ingreso', short: 'Otro ingreso', kind: 'ingreso', color: '#2ec4b6' },
    { id: 'devolucion', name: 'Devolución', short: 'Devolución', kind: 'ingreso', color: '#2ec4b6' },
    { id: 'mover', name: 'Mover dinero', short: 'Mover', kind: 'mover', color: '#8d8d96' },
    { id: 'reasignar', name: 'Mover entre bolsas', short: 'Entre bolsas', kind: 'mover', color: '#8d8d96' },
    { id: 'retirada', name: 'Sacar efectivo', short: 'Sacar efectivo', kind: 'mover', color: '#8d8d96' },
    { id: 'deposito', name: 'Ingresar efectivo', short: 'Ingresar efectivo', kind: 'mover', color: '#8d8d96' },
    { id: 'ajuste', name: 'Ajuste de saldo', short: 'Ajuste', kind: 'ajuste', color: '#8d8d96' }
  ];
  var SITES = [{ id: 't', name: 'Tarjeta', color: '#4a9bff' }, { id: 'e', name: 'Efectivo', color: '#f5c518' },
    { id: 'ah', name: 'Apartado Ahorro', color: '#34c759' }, { id: 'iv', name: 'Apartado Inversión', color: '#a56bff' }];
  var BAGS = ['fijos', 'libres', 'ahorro', 'inversion'];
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
      subs: c.subs || SUBS
    };
  }
  function splitOk(sp) {
    var n = ['fijos', 'libres', 'inversion', 'ahorro'], s = 0;
    for (var i = 0; i < n.length; i++) { var v = +sp[n[i]]; if (!(v >= 0 && v <= 100)) return false; s += v; }
    return Math.abs(s - 100) < 0.001;
  }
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
    var bag = { fijos: I.f || 0, libres: I.l || 0, inversion: (I.iv || 0) + (I.i || 0), ahorro: 0 }, invTot = 0;
    // v55 (pedido por el usuario): el ahorro empieza siendo lo del Apartado Ahorro; lo que sobra en tarjeta y efectivo va a libres
    var left = site.t + site.e - bag.fijos - bag.libres - (I.i || 0);
    if (left > 0) bag.libres += left;
    bag.ahorro = site.ah + Math.min(0, left);
    // v53: al empezar, lo que la bolsa Ahorro tiene fuera de su apartado (dinero de tarjeta o efectivo sin reservar) se da por cuadrado:
    // no se avisa de «pasar al apartado» por eso, solo por lo que cambie después
    var base = { ah: bag.ahorro - site.ah, iv: bag.inversion - site.iv - (I.i || 0) };
    var p = periodOf(cf.start, day), hist = [], cur = newStats(p, bag.fijos, bag.libres);
    cur.ahIni = bag.ahorro; cur.ivIni = bag.inversion;
    function newStats(per, f0, l0) {
      return { start: per.start, end: per.end, fIni: f0, lIni: l0, nom: 0, extra: 0, asigF: 0, asigL: 0, asigI: 0, asigA: 0,
        gF: 0, gL: 0, gI: 0, gA: 0, outA: 0, adj: 0, subs: {}, n: 0 };
    }
    var G = { fijos: 'gF', libres: 'gL', inversion: 'gI', ahorro: 'gA' };
    function close() {
      cur.fFin = bag.fijos; cur.lFin = bag.libres; cur.toSave = bag.fijos + bag.libres; // lo que pasa al ahorro (negativo: lo que resta)
      bag.ahorro += cur.toSave; bag.fijos = 0; bag.libres = 0;
      hist.push(cur);
      p = nextPeriod(p, day);
      cur = newStats(p, 0, 0);
      cur.ahIni = bag.ahorro; cur.ivIni = bag.inversion; // v53: acumulado de meses anteriores (sin contar el mes nuevo)
    }
    var limit = td && td > cf.start ? td : cf.start;
    sorted(M.mov).forEach(function (m) {
      if (m.date < cf.start) return;
      while (m.date > cur.end) close();
      var c = Math.round(m.c || 0), acc = siteOk(m.acc) ? m.acc : 't';
      cur.n++;
      switch (m.cat) {
        case 'nomina':
          var sh = share(c, m.sp && splitOk(m.sp) ? m.sp : cf.split);
          site[acc] += c; bag.fijos += sh.fijos; bag.libres += sh.libres; bag.inversion += sh.inversion; bag.ahorro += sh.ahorro;
          cur.nom += c; cur.asigF += sh.fijos; cur.asigL += sh.libres; cur.asigI += sh.inversion; cur.asigA += sh.ahorro; break;
        case 'extra': site[acc] += c; bag.ahorro += c; cur.extra += c; break;
        case 'devolucion': // no es un ingreso: devuelve el dinero a la bolsa del gasto
          var db = bagOk(m.b) ? m.b : 'libres';
          site[acc] += c; bag[db] += c; cur[G[db]] -= c; if (db === 'inversion') invTot -= c; break;
        case 'fijos': case 'libres': case 'ahorro': case 'inversion':
          site[acc] -= c; bag[m.cat] -= c; cur[G[m.cat]] += c; if (m.cat === 'inversion') invTot += c; break;
        case 'mover': case 'retirada': case 'deposito':
          var en = moveEnds(m); site[en[0]] -= c; site[en[1]] += c; break;
        case 'reasignar':
          if (bagOk(m.de) && bagOk(m.a)) { bag[m.de] -= c; bag[m.a] += c; if (m.de === 'ahorro') cur.outA += c; if (m.a === 'ahorro') cur.outA -= c; } break;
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
    while (limit > cur.end) close();
    var total = site.t + site.e + site.ah + site.iv;
    return {
      cfg: cf, period: { start: cur.start, end: cur.end }, cur: cur, hist: hist,
      site: site, bag: bag, t: site.t, e: site.e, total: total,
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
  function adjustFor(S, real, realE) {
    if (typeof real !== 'object' || real === null) real = { t: real, e: realE }; // forma antigua (t, e)
    var out = [];
    SITES.forEach(function (x) { var v = real[x.id]; if (v != null && !isNaN(v) && v !== S.site[x.id]) out.push({ acc: x.id, c: v - S.site[x.id] }); });
    return out;
  }

  root.Money = {
    CATS: CATS, SITES: SITES, BAGS: BAGS, siteOk: siteOk, bagOk: bagOk, moveEnds: moveEnds, SPLIT: SPLIT, SUBS: SUBS, cat: cat, periodOf: periodOf, nextPeriod: nextPeriod, prevPeriod: prevPeriod,
    toCents: toCents, eur: eur, plain: plain, blank: blank, cfgOf: cfgOf, splitOk: splitOk, share: share,
    calc: calc, statsFor: statsFor, movIn: movIn, adjustFor: adjustFor
  };
  if (typeof module !== 'undefined') module.exports = root.Money;
})(typeof self !== 'undefined' ? self : this);
