/* Dinero · app propia (antes, la sección Dinero de Tareas). Cálculos en money.js; fechas, hoja y cuenta en base.js; nube en sync.js.
   Datos: { money: { cfg, mov }, compras: [...] } */
(function () {
  'use strict';
  var C = Core, B = Base, $ = B.$, esc = B.esc, byId = B.byId, longDate = B.longDate, shortDate = B.shortDate, dayWordAbs = B.dayWordAbs, openSheet = B.openSheet, closeSheet = B.closeSheet, toast = B.toast;
  var D = null, ui = { tab: 'mes', seg: 'mov' };
  // Al guardar algo nuevo, el «Deshacer» del aviso anterior deja de valer (volvería a un estado viejo)
  function save() { var t = $('toast'); t.classList.remove('on'); t.innerHTML = ''; B.save(); }
  var top = { t: '', s: '' };
  function setTop(t, s) { top.t = t; top.s = s || ''; }
  var MY = window.Money;
  // v51 Gestor 2.0: 4 sitios (dónde está el dinero) y 4 bolsas (para qué es). Ver money.js.
  var ACC = {}; MY.SITES.forEach(function (x) { ACC[x.id] = { n: x.name, c: x.color }; });
  var BAGN = { fijos: 'Fijos', libres: 'Libres', ahorro: 'Ahorro', inversion: 'Inversión' };
  var KINDS = { gasto: ['fijos', 'libres', 'ahorro', 'inversion'], ingreso: ['nomina', 'extra', 'devolucion'], mover: ['mover', 'reasignar'] };
  function siteN(x) { return (ACC[x] || ACC.t).n; }
  var mf = null; // movimiento que se está editando
  function MD() {
    if (!D.money || typeof D.money !== 'object') D.money = MY.blank();
    if (!Array.isArray(D.money.mov)) D.money.mov = [];
    return D.money;
  }
  function eur(c, s) { return MY.eur(c, s); }
  function payDay() { var cf = D.money && D.money.cfg; return (cf && cf.day) || 5; }
  function nextStart(day) { day = day || payDay(); var td = C.today(); return +td.slice(8) === day ? td : C.addDays(MY.periodOf(td, day).end, 1); }
  function perName(p) { return shortDate(p.start) + ' – ' + shortDate(p.end); }
  function mSubs(cat) { var cf = MY.cfgOf(MD()); return ((cf && cf.subs) || MY.SUBS)[cat] || []; }
  function movAmount(m, back) {
    var k = MY.cat(m.cat).kind;
    if (back) return '<span class="mamt"><s>' + eur(-m.c) + '</s>' + eur(back - m.c) + '</span>';
    if (k === 'ingreso') return '<span class="mamt in">' + eur(m.c, true) + '</span>';
    if (k === 'mover') return '<span class="mamt tr">⇄ ' + eur(m.c) + '</span>';
    if (k === 'ajuste') return '<span class="mamt ' + (m.c >= 0 ? 'in' : '') + '">' + eur(m.c, true) + '</span>';
    return '<span class="mamt">' + eur(-m.c) + '</span>';
  }
  function movRow(m, back) { // back: lo que te han devuelto de ese gasto
    var ct = MY.cat(m.cat), meta = [];
    if (m.sub && (m.txt || ct.kind !== 'gasto')) meta.push(m.sub);
    if (ct.kind === 'mover') {
      if (m.cat === 'reasignar') meta.push((BAGN[m.de] || '') + ' → ' + (BAGN[m.a] || ''), 'entre bolsas');
      else { var en = MY.moveEnds(m); meta.push(siteN(en[0]) + ' → ' + siteN(en[1])); }
    } else meta.push(siteN(m.acc));
    if (back) meta.push('te devolvieron ' + eur(back));
    if (m.ret) meta.push('retenido');
    if (owed(m)) meta.push('te deben ' + eur(owed(m)));
    MY.linked(MD(), m.id).forEach(function (x) { meta.push(linkTxt(x)); });
    if (m.nx) meta.push('empieza mes');
    if (m.bc) meta.push(eur(m.bc) + ' de ' + BAGN[m.bd] + ' a ' + BAGN[m.ba]);
    if (m.cat === 'ajuste') meta.push('cargado a ' + (BAGN[m.to] || 'Ahorro').toLowerCase());
    else if (m.cat === 'devolucion') meta.unshift('Devolución a ' + (BAGN[m.b] || 'Libres de culpa').toLowerCase());
    else if (ct.kind !== 'mover' && (!m.sub || ct.kind !== 'gasto')) meta.unshift(ct.short);
    return '<div class="mov" style="--c:' + ct.color + '" data-a="moedit" data-id="' + esc(m.id) + '"><span class="bar"></span><div class="body"><div class="t">' +
      esc(m.txt || (ct.kind === 'gasto' && m.sub) || (m.cat === 'ahorro' ? 'Gasto del ahorro' : m.nv ? 'Gasto de la inversión' : ct.name)) + '</div><div class="m">' + esc(meta.join(' · ')) + '</div></div>' + movAmount(m, back) + '</div>';
  }
  // v53: la barra avisa con color: amarilla desde el 70 % gastado y roja desde el 90 % (o si te pasas)
  var LVL_Y = 70, LVL_R = 90;
  function lvlColor(pUsed, base) { return pUsed >= LVL_R ? '#ff5d5d' : pUsed >= LVL_Y ? '#f5c518' : base; }
  function budRow(name, color, left, total, spent, extra) {
    var over = left < 0, p = total > 0 ? Math.min(100, Math.round(100 * spent / total)) : (spent > 0 ? 100 : 0);
    return '<div class="bud" style="--c:' + color + '"><div class="bh"><i></i><span>' + name + '</span><b class="' + (over ? 'neg' : '') + '">' + eur(left) + '</b></div>' +
      '<div class="qbar"><b style="width:' + p + '%;background:' + (over ? '#ff5d5d' : lvlColor(p, color)) + '"></b></div>' +
      '<small>' + (over ? 'Te has pasado ' + eur(-left) + ' · ' : '') + 'Gastado ' + eur(spent) + ' de ' + eur(total) + (extra ? ' · ' + extra : '') + '</small></div>';
  }
  // v2: el total de una bolsa es lo que queda más lo gastado (así cuenta también lo que entra o sale de otras bolsas)
  function budBag(name, b, left, spent) { spent = Math.max(0, spent); return budRow(name, MY.cat(b).color, left, left + spent, spent); }
  // v53: Ahorro en «Puedes gastar»: la barra empieza llena y en verde, y baja (amarilla y luego roja) según sacas dinero de él este mes
  function saveRow(S, cur) {
    var taken = Math.max(0, cur.gA + (cur.outA || 0)), total = S.ahorro + taken, left = S.ahorro;
    var pUsed = total > 0 ? Math.min(100, Math.round(100 * taken / total)) : (taken > 0 ? 100 : 0), pLeft = total > 0 ? Math.max(0, 100 - pUsed) : 0;
    return '<div class="bud" style="--c:' + MY.cat('ahorro').color + '"><div class="bh"><i></i><span>Ahorro</span><b class="' + (left < 0 ? 'neg' : '') + '">' + eur(left) + '</b></div>' +
      '<div class="qbar"><b style="width:' + pLeft + '%;background:' + (left < 0 ? '#ff5d5d' : lvlColor(pUsed, MY.cat('ahorro').color)) + '"></b></div>' +
      '<small>' + (taken ? 'Sacado este mes ' + eur(taken) + ' de ' + eur(total) : 'Sin tocar este mes') + '</small></div>';
  }
  function SOBRA_T(to, c, cur) { // qué pasa con lo que sobra al cerrar
    var w = to === 'mes' ? 'para gastar' : to === 'inversion' && c >= 0 ? 'a inversión' : 'al ahorro';
    return cur ? 'Si cerrara hoy, ' + w : to === 'mes' ? 'Quedó para el mes siguiente' : c < 0 ? 'Lo puso el ahorro al cerrar' : 'Pasó ' + w + ' al cerrar';
  }
  // Lo que ha pasado a cada apartado este mes: su parte de la nómina más lo que sobró (o faltó) del anterior
  function monthMoves(S) {
    var p = S.hist[S.hist.length - 1], n = p && p.to !== 'mes' ? p.toSave : 0, iv = p && p.to === 'inversion' && n > 0;
    return { ah: S.cur.asigA + (iv ? 0 : n), iv: S.cur.asigI + (iv ? n : 0), sobra: n, iv0: iv };
  }
  function openNomina() { // al apuntar la nómina: cómo ha quedado repartida
    var S = MY.calc(MD(), C.today()), c = S.cur, v = monthMoves(S), li = function (n, x, t) { return '<div class="li"><span>' + n + (t ? '<small>' + t + '</small>' : '') + '</span><b>' + eur(x) + '</b></div>'; };
    var so = function (y) { return y ? eur(Math.abs(v.sobra)) + (v.sobra < 0 ? ' menos, por lo que faltó del mes anterior' : ' sobraron del mes anterior') : ''; };
    var b = [[v.ah, 'Ahorro'], [v.iv, 'Inversión']].filter(function (x) { return x[0]; }).map(function (x) { return x[0] > 0 ? 'pasa ' + eur(x[0]) + ' de la tarjeta a ' + x[1] : 'pasa ' + eur(-x[0]) + ' de ' + x[1] + ' a la tarjeta'; });
    openSheet('<div class="tkh"><button class="tkx" data-a="close" aria-label="Cerrar">✕</button></div><h2 class="flq">Nómina repartida</h2><div class="card">' + li('Gastos fijos', c.asigF) + li('Gastos libres', c.asigL) + li('Inversión', v.iv, so(v.iv0 && v.sobra)) + li('Ahorro', v.ah, so(!v.iv0 && v.sobra)) + '</div>' +
      (b.length ? '<div class="note">En la app ya está hecho. En tu banco, ' + b.join(' y ') + '.</div>' : '') + '<button class="btn primary" data-a="close">Entendido</button><button class="flmore" data-a="flundo">Deshacer</button>', 'form2');
  }
  // Resumen de un periodo (ingresos, gastos, reparto de la nómina y lo que pasó al ahorro)
  function perSummary(st, isCur, S) {
    var lines = [['Ingresos', st.nom + st.extra, 'in'], ['Gastos fijos', -st.gF], ['Libres', -st.gL], ['Invertido', -st.gI], ['Pagado con el ahorro', -st.gA], ['Gastado de la inversión', -(st.nvI || 0)]];
    if (st.adj) lines.push(['Ajustes', st.adj, st.adj > 0 ? 'in' : '']);
    var h = '<div class="card msum">' + lines.filter(function (x, i) { return i < 3 || x[1]; }).map(function (x) {
      return '<div class="mvrow"><span>' + x[0] + '</span><span class="' + (x[2] || '') + '">' + eur(x[1], x[2] === 'in') + '</span></div>';
    }).join('');
    if (st.nom) h += '<div class="note" style="margin:4px 0 0">Nómina ' + eur(st.nom) + ': ' + eur(st.asigF) + ' a fijos, ' + eur(st.asigL) + ' a libres, ' + eur(st.asigI) + ' a inversión y ' + eur(st.asigA) + ' al ahorro.</div>';
    var ts = isCur ? S.fijos + S.libres : st.toSave;
    return h + '<div class="mvrow mclose"><span>' + SOBRA_T(isCur ? S.sobra : st.to, ts, isCur) + '</span><span class="' + (ts < 0 ? 'neg' : 'pos') + '">' + eur(ts, true) + '</span></div></div>';
  }
  // Gasto por subcategoría de un periodo
  function perSubs(st) {
    var keys = Object.keys(st.subs), noSub = st.gF + st.gL - keys.reduce(function (a, k) { return a + st.subs[k]; }, 0);
    var rows = keys.map(function (k) { var p = k.split('|'); return { n: p[1], cat: p[0], c: st.subs[k] }; });
    if (noSub > 0) rows.push({ n: 'Sin subcategoría', cat: '', c: noSub });
    rows = rows.filter(function (x) { return x.c > 0; }).sort(function (a, b) { return b.c - a.c; });
    var all = st.gF + st.gL;
    if (!rows.length || all <= 0) return '';
    return '<div class="card">' + rows.map(function (r) {
      var p = Math.round(100 * r.c / all), col = r.cat ? MY.cat(r.cat).color : '#8d8d96';
      return '<div class="frow" style="--c:' + col + '"><div class="ft"><i></i><span>' + esc(r.n) + '</span><b>' + eur(r.c) + '</b></div>' +
        '<div class="fl2"><span class="qbar"><b style="width:' + Math.max(p, 2) + '%"></b></span><small>' + p + ' %' + (r.cat ? ' · ' + MY.cat(r.cat).short : '') + '</small></div></div>';
    }).join('') + '</div>';
  }
  // Una devolución no sale suelta si su gasto está en la misma lista: se ve en el propio gasto
  function hiddenBack(m, P) { var r = m.auto ? byId(MD().mov, m.g) : m.ref && m.cat === 'devolucion' && byId(MD().mov, m.ref); return !!(r && r.date >= P.start && r.date <= P.end); }
  // Movimientos de un periodo, agrupados por día
  function perMoves(M, P, empty) {
    var td = C.today(), list = MY.movIn(M, P.start, P.end), h = '', lastD = '';
    if (!list.length) return '<div class="empty">' + empty + '</div>';
    list.forEach(function (m) {
      if (hiddenBack(m, P)) return;
      if (m.date !== lastD) { h += '<div class="mday">' + (m.date === td ? 'Hoy' : m.date === C.addDays(td, -1) ? 'Ayer' : longDate(m.date)) + '</div>'; lastD = m.date; }
      h += movRow(m, MY.cat(m.cat).kind === 'gasto' ? backSum(m.id, P) : 0);
    });
    return h;
  }
  // Atajos: los gastos que más repites (mismo concepto, bolsa y sitio), para apuntarlos con un toque
  function quicks(M) {
    var n = {}, last = {};
    M.mov.forEach(function (m) {
      if (MY.cat(m.cat).kind !== 'gasto' || !m.txt) return;
      var k = m.txt + '|' + m.cat + '|' + (m.acc || 't') + '|' + (m.sub || '');
      n[k] = (n[k] || 0) + 1; if (!last[k] || m.date > last[k]) last[k] = m.date;
    });
    return Object.keys(n).filter(function (k) { return n[k] >= 2; })
      .sort(function (a, b) { return n[b] - n[a] || (last[b] > last[a] ? 1 : -1); }).slice(0, 6)
      .map(function (k) { var p = k.split('|'); return { txt: p[0], cat: p[1], acc: p[2], sub: p[3] }; });
  }
  var CP_DIAS = 14;
  function CPL() { return Array.isArray(D.compras) ? D.compras : []; }
  function cpReady(x) { return C.addDays(x.d, CP_DIAS); }
  function cpSplit() {
    var td = C.today(), L = CPL(), esp = L.filter(function (x) { return x.st === 'esp'; });
    return { ya: esp.filter(function (x) { return cpReady(x) <= td; }), mad: esp.filter(function (x) { return cpReady(x) > td; }).sort(function (a, b) { return a.d < b.d ? -1 : 1; }),
      comp: L.filter(function (x) { return x.st === 'comp'; }), desc: L.filter(function (x) { return x.st === 'desc'; }) };
  }
  function cpEdit(id) {
    var x = byId(CPL(), id); if (!x) return;
    var td = C.today(), wait = x.st === 'esp' && cpReady(x) > td;
    openSheet('<div class="tkh"><button class="tkx tkc" data-a="close" aria-label="Cancelar">✕</button><b>Compra en espera</b><button class="tks" data-a="xcsave" data-id="' + esc(x.id) + '">Guardar</button></div><div class="note" style="margin:0 2px 6px">' + (x.st === 'esp' ? (wait ? 'Madurando · se puede decidir el ' + esc(shortDate(cpReady(x))) : 'Lista para decidir') : x.st === 'comp' ? 'Comprada' : 'No comprada') + '</div>' +
      '<input id="xc-en" placeholder="Nombre" value="' + esc(x.n) + '" autocomplete="off">' +
      '<div class="lbl">Precio</div><input id="xc-ec" value="' + (x.c != null ? MY.plain(x.c) : '') + '" inputmode="decimal" autocomplete="off" placeholder="Opcional">' +
      '<div class="lbl">Nota (por qué lo quieres, enlace…)</div><textarea id="xc-et" class="gyta" style="min-height:70px">' + esc(x.nota || '') + '</textarea>' +
      '<div class="actions">' +
      (x.st === 'esp' && wait ? '<button class="btn" data-a="xcno" data-id="' + esc(x.id) + '">No lo compro</button>' : '') +
      (x.st !== 'esp' ? '<button class="btn" data-a="xcwait" data-id="' + esc(x.id) + '">Volver a esperar</button>' : '') +
      '<button class="btn danger" data-a="xcdel" data-id="' + esc(x.id) + '">Eliminar</button></div>');
  }
  function compAct(a, el) {
    var id = el.dataset.id, x = id ? byId(CPL(), id) : null, td = C.today(), before;
    switch (a) {
      case 'xcadd':
        var n = $('xc-n').value.trim(), cv = $('xc-c').value.trim(), c = cv ? MY.toCents(cv) : null;
        if (!n) { $('xc-n').focus(); break; }
        if (cv && (isNaN(c) || c < 0)) { $('xc-c').focus(); toast('Escribe el precio como 25 o 25,90'); break; }
        if (!Array.isArray(D.compras)) D.compras = [];
        D.compras.push({ id: C.uid(), n: n.slice(0, 80), c: cv ? c : null, d: td, st: 'esp' });
        save(); closeSheet(); render(); toast('Apuntado. Podrás decidir el ' + shortDate(C.addDays(td, CP_DIAS))); break;
      case 'xcbuy':
        if (!x) break; x.st = 'comp'; x.at = td; save(); render();
        if (MY.cfgOf(MD()) && confirm('¿Apuntar el gasto en Dinero ahora?')) openFlow({ k: 'gasto', txt: x.n, c: x.c || 0 });
        break;
      case 'xcno': if (!x) break; before = JSON.stringify(x); x.st = 'desc'; x.at = td; save(); closeSheet(); render();
        toast(x.c ? 'Te ahorras ' + eur(x.c) : 'Descartada', function () { var i = CPL().indexOf(x); if (i >= 0) { D.compras[i] = JSON.parse(before); save(); render(); } }); break;
      case 'xcwait': if (!x) break; x.st = 'esp'; x.d = td; delete x.at; save(); closeSheet(); render(); toast('Otros ' + CP_DIAS + ' días'); break;
      case 'xcedit': cpEdit(id); break;
      case 'xcsave':
        if (!x) break; var en = $('xc-en').value.trim(), ec = $('xc-ec').value.trim(), cc = ec ? MY.toCents(ec) : null;
        if (!en) { $('xc-en').focus(); break; }
        if (ec && (isNaN(cc) || cc < 0)) { $('xc-ec').focus(); break; }
        x.n = en.slice(0, 80); x.c = ec ? cc : null; var nt = $('xc-et').value.trim().slice(0, 1000); if (nt) x.nota = nt; else delete x.nota;
        save(); closeSheet(); render(); break;
      case 'xcdel': if (!x || !confirm('¿Eliminar «' + x.n + '»?')) break; D.compras = CPL().filter(function (y) { return y !== x; }); save(); closeSheet(); render(); break;
      default: return false;
    }
    return true;
  }
  function openHistP(start) {
    var M = MD(), S = MY.calc(M, C.today()), st = MY.statsFor(S, start); if (!st) return;
    ui.gHist = start;
    openSheet('<div class="tkh"><button class="tkx" data-a="close" aria-label="Cerrar">✕</button><b>' + perName(st) + '</b><span class="tkx0"></span></div>' +
      perSummary(st, false, S) + perSubs(st) + '<div class="sec">Movimientos</div>' + perMoves(M, st, 'No hubo movimientos este mes.'), 'tall form2');
  }

  /* ---------- v2 (25 dic, pedido por el usuario): apuntar respondiendo preguntas de un toque ----------
     fl = { k: gasto | ingreso | mover, c, acc (t | e), cat, sub, in (nomina | devuelve | extra), ref (gasto que te devuelven), mv, date, txt }.
     Solo se pregunta lo que falta; lo contestado sale arriba y se toca para cambiarlo. El formulario completo (openMov) queda para editar y para lo poco habitual. */
  var fl = null, flUndo = null;
  var FL_IN = { nomina: ['Nómina', 'Se reparte sola en tus bolsas'], devuelve: ['Me devuelven dinero', 'Bizum o efectivo de algo que pagaste tú'], extra: ['Otro ingreso', 'Propina, regalo… va a tu ahorro'] };
  // Transferencias: [nombre, explicación, de, a, grupo]. Ahorro e inversión van cada uno en su grupo.
  var FL_MV = {
    saca: ['Sacar efectivo', 'Del cajero', 't', 'e'], mete: ['Ingresar efectivo', 'A la tarjeta', 'e', 't'],
    ahorro: ['Guardar en ahorro', 'Además de la nómina', 't', 'ah', 'ah'], usa: ['Sacar del ahorro', 'Para poder gastarlo', 'ah', 't', 'ah'],
    aparta: ['Apartar para invertir', 'Además de la nómina', 't', 'iv', 'iv'], invierte: ['Invertir', 'Compras un fondo, acciones…', '', '', 'iv'],
    vende: ['He vendido una inversión', 'Vuelve al apartado', '', '', 'iv'], usaiv: ['Sacar de la inversión', 'Para poder gastarlo', 'iv', 't', 'iv'] };
  var FL_BAG = { fijos: ['Gastos fijos', 'Tu bolsa Fijos'], libres: ['Gastos libres', 'Tu bolsa Libres'], ahorro: ['Con el ahorro'], inversion: ['Con la inversión'] };
  function flOp(k, v, t, s, on) { return '<button class="flo' + (on ? ' on' : '') + '" data-a="fl" data-k="' + k + '" data-v="' + esc(v) + '"><span>' + esc(t) + (s ? '<small>' + esc(s) + '</small>' : '') + '</span></button>'; }
  function openFlow(preset) {
    if (!MY.cfgOf(MD())) { openMset(); return; }
    fl = { date: C.today(), txt: '' };
    if (preset) for (var k in preset) fl[k] = preset[k];
    drawFlow();
  }
  // Lo que ya te han devuelto de un gasto (en P, si se da un periodo)
  function backs(id, P) { return MD().mov.filter(function (m) { return m.ref === id && m.cat === 'devolucion' && (!P || (m.date >= P.start && m.date <= P.end)); }); }
  function backSum(id, P) { return backs(id, P).reduce(function (a, m) { return a + m.c; }, 0); }
  function flGot() {
    var g = [], r = fl.ref && byId(MD().mov, fl.ref);
    if (fl.k) g.push(['k', fl.k === 'gasto' ? 'Gasto' : fl.k === 'ingreso' ? (fl.in ? FL_IN[fl.in][0] : 'Ingreso') : fl.mv ? FL_MV[fl.mv][0] : fl.grp ? BAGN[fl.grp === 'ah' ? 'ahorro' : 'inversion'] : 'Transferencia']);
    if (r) g.push(['ref', r.txt || r.sub || 'Gasto']);
    if (fl.c) g.push(['c', eur(fl.c)]);
    if (fl.acc && fl.in !== 'devuelve') g.push(['acc', siteN(fl.acc)]);
    if (fl.cat) g.push(['cat', FL_BAG[fl.cat][0]]);
    return g.length ? '<div class="flg">' + g.map(function (x) { return '<button data-a="flx" data-v="' + x[0] + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>' : '';
  }
  function drawFlow() {
    var T = '<div class="tkh"><button class="tkx" data-a="close" aria-label="Cerrar">✕</button></div>' + flGot(), q = function (t, h) { openSheet(T + '<h2 class="flq">' + t + '</h2>' + h, 'form2'); };
    var cf = MY.cfgOf(MD());
    function amount(t, pre) {
      q(t, (pre || '') + '<div class="mamtin ' + fl.k + '"><input id="fl-c" inputmode="decimal" placeholder="0,00" autocomplete="off" aria-label="Importe" value="' + (fl.c0 ? MY.plain(fl.c0) : '') + '"><span>€</span></div>' +
        '<div class="note bad" id="fl-m"></div>' +
        (fl.more ? '<input id="fl-t" placeholder="Concepto (opcional)" maxlength="80" autocomplete="off" value="' + esc(fl.txt) + '"><input type="date" id="fl-d" aria-label="Fecha" style="margin-top:10px" value="' + esc(fl.date) + '" min="' + esc(cf.start) + '" max="' + C.today() + '">' :
          '<button class="flmore" data-a="flmore">' + (fl.txt ? esc(fl.txt) + ' · ' : '') + (fl.date === C.today() ? 'Hoy' : esc(shortDate(fl.date))) + ' · cambiar fecha o concepto</button>') +
        (fl.k === 'gasto' ? '<button class="flowe' + (fl.owe ? ' on' : '') + '" data-a="flowe" role="checkbox" aria-checked="' + !!fl.owe + '"><i>' + (fl.owe ? '✓' : '') + '</i>Me tienen que devolver una parte</button>' : '') + '<button class="btn primary" data-a="flc">Seguir</button>');
      $('fl-c').focus();
    }
    if (!fl.k) { fl = null; openCap(); return; }
    if (fl.k === 'gasto') {
      if (!fl.c) return amount('¿Cuánto?');
      if (!fl.acc) return q('¿Con qué has pagado?', flOp('acc', 't', 'Tarjeta') + flOp('acc', 'e', 'Efectivo'));
      if (!fl.cat) return q('¿Qué tipo de gasto?', ['fijos', 'libres'].map(function (b) { return flOp('cat', b, FL_BAG[b][0], mSubs(b).slice(0, 3).join(', ') + (mSubs(b).length > 3 ? '…' : '')); }).join('') + '<div class="flgr" style="margin-top:10px">' + flOp('cat', 'ahorro', 'Con el ahorro') + flOp('cat', 'inversion', 'Con la inversión') + '</div>');
      if (fl.sub == null && (fl.cat === 'fijos' || fl.cat === 'libres')) return q('¿En qué?', '<div class="flgr">' + mSubs(fl.cat).map(function (s) { return flOp('sub', s, s); }).join('') + '</div><button class="flmore" data-a="flnew">＋ Otra subcategoría</button><button class="flmore" data-a="fl" data-k="sub" data-v="">Sin subcategoría</button>');
    } else if (fl.k === 'ingreso') {
      if (!fl.in) return q('¿De dónde viene?', Object.keys(FL_IN).map(function (k) { return flOp('in', k, FL_IN[k][0], FL_IN[k][1]); }).join(''));
      if (fl.in === 'devuelve') {
        if (!fl.ref) {
          var L = MY.movIn(MD(), cf.start, C.today()).filter(function (m) { return MY.cat(m.cat).kind === 'gasto' && m.c > backSum(m.id); }).slice(0, 30);
          return q('¿De qué gasto?', L.length ? '<div class="card">' + L.map(function (m) { return '<button class="li" data-a="fl" data-k="ref" data-v="' + esc(m.id) + '"><span>' + esc(m.txt || m.sub || MY.cat(m.cat).name) + '<small>' + esc(m.date === C.today() ? 'Hoy' : dayWordAbs(m.date)) + ' · ' + siteN(m.acc) + '</small></span><b>' + eur(m.c - backSum(m.id)) + '</b></button>'; }).join('') + '</div>' : '<div class="empty">No hay ningún gasto apuntado.</div>');
        }
        if (!fl.c) { var r = byId(MD().mov, fl.ref), rest = r.c - backSum(r.id), half = Math.round(rest / 2);
          fl.acc = fl.acc || 't';
          return amount('¿Cuánto te devuelven?', '<div class="seg">' + [['t', 'Bizum'], ['e', 'Efectivo']].map(function (o) { return '<button class="' + (fl.acc === o[0] ? 'on' : '') + '" data-a="flhow" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>' + (owed(r) && owed(r) !== half && owed(r) !== rest ? flOp('c', owed(r), 'Lo que te deben', eur(owed(r))) + '<div style="height:10px"></div>' : '') + '<div class="flgr">' + flOp('c', half, 'La mitad', eur(half)) + flOp('c', rest, 'Todo', eur(rest)) + '</div>'); }
      }
      if (!fl.c) return amount('¿Cuánto?');
      if (fl.in === 'nomina' && fl.nx == null && C.diffDays(fl.date, MY.periodOf(fl.date, cf.day).end) < 7) { // cobrada unos días antes de empezar el mes
        return q('¿Para qué mes es?', flOp('nx', '1', 'El mes nuevo', 'Cierra el mes y empieza otro') + flOp('nx', '0', 'Este mes', 'Un pago más; no cierra nada'));
      }
      if (fl.in === 'extra' && !fl.acc) return q('¿Dónde ha entrado?', flOp('acc', 't', 'Tarjeta') + flOp('acc', 'e', 'Efectivo'));
    } else {
      if (!fl.mv) return q('¿Qué has hecho?', Object.keys(FL_MV).filter(function (k) { return (FL_MV[k][4] || '') === (fl.grp || ''); }).map(function (k) { return flOp('mv', k, FL_MV[k][0], FL_MV[k][1]); }).join('') +
        (fl.grp ? '' : flOp('grp', 'ah', 'Ahorro', 'Guardar o sacar') + flOp('grp', 'iv', 'Inversión', 'Apartar, invertir, vender o sacar') + '<button class="flmore" data-a="flfull">Mover entre bolsas</button>'));
      if (!fl.c) return amount('¿Cuánto?');
      if ((fl.mv === 'usa' || fl.mv === 'usaiv') && !fl.to) return q('¿Para qué lo vas a usar?', flOp('to', 'fijos', 'Gastos fijos') + flOp('to', 'libres', 'Gastos libres'));
    }
    flSave();
  }
  function flRead() { var t = $('fl-t'), d = $('fl-d'); if (t) fl.txt = t.value.trim(); if (d) fl.date = d.value; }
  function flAmount() {
    flRead();
    var c = MY.toCents($('fl-c').value), msg = $('fl-m'), cf = MY.cfgOf(MD()), r = fl.ref && byId(MD().mov, fl.ref);
    msg.textContent = !(c > 0) ? 'Escribe el importe (por ejemplo 12,50).' : c > 100000000 ? 'Ese importe es demasiado grande.' : !fl.date ? 'Elige la fecha.' : fl.date < cf.start ? 'La fecha es anterior al inicio de Dinero (' + shortDate(cf.start) + ').' :
      fl.date > C.today() ? 'La fecha no puede ser futura.' : r && c > r.c - backSum(r.id) ? 'De ese gasto solo quedan ' + eur(r.c - backSum(r.id)) + '.' : fl.mv === 'usa' && c > MY.calc(MD(), C.today()).site.ah ? 'En tu Apartado Ahorro hay ' + eur(MY.calc(MD(), C.today()).site.ah) + '.' :
      (fl.mv === 'ahorro' || fl.mv === 'aparta') && c > Math.max(0, MY.calc(MD(), C.today()).fijos + MY.calc(MD(), C.today()).libres) ? 'Para gastar te quedan ' + eur(MY.calc(MD(), C.today()).fijos + MY.calc(MD(), C.today()).libres) + '.' :
      fl.mv === 'usaiv' && c > MY.calc(MD(), C.today()).site.iv ? 'En tu Apartado Inversión hay ' + eur(MY.calc(MD(), C.today()).site.iv) + '.' : '';
    if (msg.textContent) return;
    fl.c = c; delete fl.c0; drawFlow();
  }
  function flSave() {
    var M = MD(), cf = MY.cfgOf(M), td = C.today(), before = JSON.stringify(M.mov), msg = 'Apuntado: ' + eur(fl.c), m = { id: C.uid(), at: Date.now(), date: fl.date, c: fl.c, txt: fl.txt.slice(0, 80) }, r, S;
    if (fl.k === 'gasto') {
      m.cat = fl.cat; m.acc = fl.acc; if (fl.sub) m.sub = fl.sub; if (fl.cat === 'inversion') m.nv = 1;
      if (BAGN[m.cat] && FL_BAG[m.cat][1]) ui.gLastCat = m.cat; ui.gLastAcc = m.acc;
    } else if (fl.k === 'ingreso') {
      m.acc = fl.acc || 't'; m.cat = fl.in === 'devuelve' ? 'devolucion' : fl.in;
      if (m.cat === 'extra' && m.acc === 'e') m.b = 'libres'; // el efectivo es siempre para gastar
      if (m.cat === 'nomina') { m.sp = JSON.parse(JSON.stringify(cf.split)); if (fl.nx === '1') m.nx = 1; }
      if (fl.in === 'devuelve') { r = byId(M.mov, fl.ref); m.ref = r.id; m.b = r.cat; if (r.sub) m.sub = r.sub; if (r.nv) m.nv = 1; m.txt = m.txt || 'Devuelto de ' + (r.txt || r.sub || 'un gasto'); }
    } else if (fl.mv === 'invierte') { m.cat = 'inversion'; m.acc = 't'; m.txt = m.txt || 'Invertido'; }
    else if (fl.mv === 'vende') { m.cat = 'devolucion'; m.b = 'inversion'; m.acc = 'iv'; m.rec = 1; m.txt = m.txt || 'Inversión vendida'; }
    else {
      if (fl.mv === 'saca') MY.takeCash(M, fl.c, fl.date);
      m.cat = 'mover'; m.de = FL_MV[fl.mv][2]; m.a = FL_MV[fl.mv][3]; m.txt = m.txt || FL_MV[fl.mv][0];
      MY.settle(M, m, td, fl.to);
      if (m.bc) msg += ' · ' + eur(m.bc) + ' pasan de ' + BAGN[m.bd] + ' a ' + BAGN[m.ba];
    }
    M.mov.push(m); MY.link(M, m, td); MY.heal(M, td);
    var L = MY.linked(M, m.id); if (L.length) msg += ' · ' + L.map(linkTxt).join(' y ');
    if (r) msg = (r.txt || r.sub || 'Ese gasto') + ': al final te cuesta ' + eur(r.c - backSum(r.id));
    S = MY.calc(M, td);
    if (MY.bagOk(m.cat) && S.bag[m.cat] < 0) msg += ' · ' + BAGN[m.cat] + ' queda en ' + eur(S.bag[m.cat]);
    var nom = m.cat === 'nomina' && m.date >= S.period.start;
    var owe = fl.owe && fl.k === 'gasto';
    save(); closeSheet(); fl = null; render();
    flUndo = function () { MD().mov = JSON.parse(before); save(); closeSheet(); render(); };
    if (nom) openNomina(); else { toast(msg, flUndo); if (owe) openDebt(m.id); }
  }
  function linkTxt(x) { return eur(x.c) + ' del cajero'; }
  function flowAct(a, el) {
    var v = el.dataset.v, k = el.dataset.k;
    if (a === 'flundo') { if (flUndo) flUndo(); flUndo = null; return true; }
    if (a.slice(0, 2) !== 'fl' || !fl) return false;
    if (a === 'fl') { if ($('fl-c')) flRead(); fl[k] = k === 'c' ? +v : v; drawFlow(); }
    else if (a === 'flc') flAmount();
    else if (a === 'flhow') { flRead(); fl.c0 = MY.toCents($('fl-c').value) || 0; fl.acc = v; drawFlow(); }
    else if (a === 'flowe') { flRead(); fl.c0 = MY.toCents($('fl-c').value) || 0; fl.owe = !fl.owe; drawFlow(); }
    else if (a === 'flmore') { fl.c0 = MY.toCents($('fl-c').value) || 0; fl.more = 1; drawFlow(); }
    else if (a === 'flnew') { var n = subEdit('add', fl.cat); if (n) { fl.sub = n; drawFlow(); } }
    else if (a === 'flfull') openMov(null, { kind: 'mover', cat: 'reasignar', de: 'libres', a: 'fijos' });
    else if (a === 'flx') { // volver a una respuesta
      if (v === 'k' || fl.mv === 'x') fl = { date: fl.date, txt: fl.txt };
      else if (v === 'c') { fl.c0 = fl.c; delete fl.c; }
      else { delete fl[v]; delete fl.nx; if (v === 'cat') delete fl.sub; if (v === 'ref') delete fl.c; }
      drawFlow();
    }
    return true;
  }

  /* ---------- v3 (26 dic): te deben ----------
     gasto.debt = céntimos que te tienen que devolver; gasto.who = quién (opcional). Lo pendiente se calcula restando lo ya devuelto.
     El gasto cuenta entero hasta que te pagan: el dinero ya ha salido de tu cuenta. */
  function owed(m) { return MY.cat(m.cat).kind === 'gasto' && m.debt ? Math.max(0, Math.min(m.debt, m.c) - backSum(m.id)) : 0; }
  function movName(m) { return m.txt || m.sub || (m.cat === 'ahorro' ? 'Gasto del ahorro' : m.nv ? 'Gasto de la inversión' : MY.cat(m.cat).name); }
  function debts() { return MD().mov.filter(owed).sort(function (a, b) { return a.date < b.date ? -1 : 1; }); }
  function openDebts() {
    openSheet(CLOSE + '<h2 class="flq">Te deben ' + eur(debts().reduce(function (a, m) { return a + owed(m); }, 0)) + '</h2>' + debts().map(function (m) {
      return '<div class="card dbt"><button class="li" data-a="dbedit" data-id="' + esc(m.id) + '"><span>' + esc(m.who || movName(m)) + '<small>' + (m.who ? esc(movName(m)) + ' · ' : '') + esc(shortDate(m.date)) + '</small></span><b>' + eur(owed(m)) + '</b></button><button class="btn" data-a="dbpaid" data-id="' + esc(m.id) + '">Me lo ha devuelto</button></div>';
    }).join(''), 'form2');
  }
  var CLOSE = '<div class="tkh"><button class="tkx" data-a="close" aria-label="Cerrar">✕</button></div>', dbId = null;
  function openDebt(id) {
    var m = byId(MD().mov, id), rest = m.c - backSum(id), half = Math.round(rest / 2); dbId = id;
    openSheet(CLOSE + '<h2 class="flq">¿Cuánto te deben?</h2><div class="note" style="margin:-8px 2px 12px">' + esc(movName(m)) + ' · ' + eur(rest) + '</div><div class="flgr"><button class="flo" data-a="dbset" data-v="' + half + '"><span>La mitad<small>' + eur(half) + '</small></span></button><button class="flo" data-a="dbset" data-v="' + rest + '"><span>Todo<small>' + eur(rest) + '</small></span></button></div>' +
      '<div class="mamtin ingreso"><input id="db-c" inputmode="decimal" placeholder="0,00" autocomplete="off" aria-label="Importe" value="' + (owed(m) ? MY.plain(owed(m)) : '') + '"><span>€</span></div><input id="db-w" placeholder="Quién (opcional)" maxlength="30" autocomplete="off" value="' + esc(m.who || '') + '"><div class="note bad" id="db-m"></div>' +
      '<button class="btn primary" data-a="dbset">Guardar</button>' + (m.debt ? '<button class="flmore" data-a="dbset" data-v="0">Ya no me lo debe</button>' : ''), 'form2');
  }
  function setDebt(v) {
    var m = byId(MD().mov, dbId), c = v == null || v === '' ? MY.toCents($('db-c').value) : +v, bk = backSum(dbId); if (!m) return;
    if (!(c >= 0) || (c === 0 && v !== '0')) { $('db-m').textContent = 'Escribe el importe (por ejemplo 12,50).'; return; }
    if (c > m.c - bk) { $('db-m').textContent = 'De ese gasto solo quedan ' + eur(m.c - bk) + '.'; return; }
    var w = $('db-w').value.trim(); if (c) { m.debt = c + bk; if (w) m.who = w; else delete m.who; } else { delete m.debt; delete m.who; }
    save(); closeSheet(); render(); toast(c ? 'Te deben ' + eur(c) : 'Quitado de lo que te deben');
  }

  /* ---------- v3 (26 dic): captura del banco ----------
     Cap.readAll (cap.js) lee la imagen dentro del iPhone y la borra. Aquí solo llegan renglones de texto, en «cap», que tampoco se guarda:
     desaparece al cerrar. Lo único que se apunta es lo que el usuario deja marcado.
     cap = { rows, bals (saldos leídos), pend (hay pantalla de retenciones), sel (respuestas del cuadre), gone (retenciones que ya no salen) }
     fila = { k: gasto | devuelve | nomina | extra | saca | no, c, date, txt, cat, sub, ref, weak, on, st: '' | 'dup' | 'maybe', m: movimiento parecido, doubt, debt, who, nx } */
  var cap = null;
  var CAP_K = { gasto: 'Gasto', devuelve: 'Me devuelven', nomina: 'Nómina', extra: 'Otro ingreso', saca: 'Cajero', no: 'No apuntar' };
  var CAP_W = { 'Supermercado': 'mercadona|lidl|carrefour|dia|aldi|supermercado|consum|coviran|eroski|alcampo|hiperdino', 'Gasolina': 'repsol|cepsa|moeve|bp|plenoil|ballenoil|petroprix|galp|shell|gasolinera|e\\.? ?s\\.?', 'Transporte': 'taxi|uber|cabify|bolt|renfe|alsa|parking|telpark|elparking|easypark|parclick|bus|surbus', 'Salud': 'farmacia|clinica|dental|gimnasio|gym|optica', 'Peluquería': 'peluqueria|barber|barberia', 'Comida fuera': 'bar|cafe|cafeteria|restaurante|kebab|burger|mcdonald|telepizza|pizzeria|glovo|just eat|taberna|tapas', 'Ocio': 'cine|cinesa|steam|playstation|ticketmaster', 'Suscripciones': 'netflix|hbomax|wuolah|chatgpt|openai|claude|anthropic|youtube premium|spotify|apple\\.com|icloud|hbo|disney|amazon prime|youtube', 'Compras personales': 'zara|amazon|decathlon|primark|bershka|pull|h&m|shein|aliexpress|mediamarkt' };
  /* ---------- Fotos del banco (v5): un formulario y un solo botón ----------
     cap.form = { ap, re, mo, all: fotos elegidas; none: no hay retenciones; cash: efectivo escrito }. Las fotos solo están en memoria. */
  var SLOTS = [['ap', 'Apartados', 'Ahorro e inversión'], ['re', 'Retenciones', 'Con el saldo disponible arriba'], ['mo', 'Movimientos', '']];
  function openCap(more) {
    if (!MY.cfgOf(MD())) { openMset(); return; }
    if (!more || !cap) cap = { rows: null };
    cap.form = cap.form || { ap: [], re: [], mo: [], all: [], none: 0, cash: '' };
    drawForm();
  }
  function drawForm() {
    var F = cap.form, n = F.ap.length + F.re.length + F.mo.length + F.all.length, more = !!cap.rows, ck = MD().cfg.chk, to = ck && ck.d > MD().cfg.start ? ck.d : MD().cfg.start;
    openSheet((more ? CPB : CLOSE) + '<h2 class="flq">' + (more ? 'Añadir fotos' : 'Fotos del banco') + '</h2>' + (n ? '' : '<button class="btn primary kqall" data-a="kqslot" data-v="all">Elegir todas las fotos</button><div class="lbl">O una a una</div>') + '<div class="card kqf">' + SLOTS.map(function (s) {
      var k = F[s[0]].length, no = s[0] === 're' && F.none, ok = k || no;
      return '<div class="li"><button class="kqs" data-a="kqslot" data-v="' + s[0] + '"><i class="' + (ok ? 'y' : '') + '">' + (ok ? '✓' : '+') + '</i><span>' + s[1] + '<small>' + (no ? 'No tengo' : k ? (k === 1 ? '1 foto' : k + ' fotos') : s[0] === 'mo' ? 'Varias: del más nuevo al ' + esc(shortDate(to)) : s[2]) + '</small></span></button>' +
        (k ? '<button class="chip" data-a="kqclr" data-v="' + s[0] + '">Quitar</button>' : s[0] === 're' ? '<button class="chip' + (F.none ? ' on' : '') + '" data-a="kqnone">No tengo</button>' : '') + '</div>';
    }).join('') + (more ? '' : '<label class="li kqe"><span>Efectivo<small>Opcional. Lo que llevas encima</small></span><input id="fm-c" inputmode="decimal" placeholder="0,00" autocomplete="off" aria-label="Efectivo" value="' + esc(F.cash) + '"></label>') + '</div>' +
      (F.all.length ? '<div class="note">Además, ' + (F.all.length === 1 ? '1 foto' : F.all.length + ' fotos') + ' sin clasificar: sé de qué es cada una.</div>' : '') + '<div class="note bad" id="cp-m"></div>' + (n ? '<button class="btn primary" data-a="kqread">Actualizar todo</button>' : '') +
      (more || n ? '' : '<div class="lbl">Apuntar a mano</div><div class="chips fl kqm"><button class="chip" data-a="kqman" data-v="gasto">Gasto</button><button class="chip" data-a="kqman" data-v="ingreso">Ingreso</button><button class="chip" data-a="kqman" data-v="mover">Transferencia</button></div>') + (navigator.clipboard && navigator.clipboard.read ? '<button class="flmore" data-a="kqpaste">Pegar una foto copiada</button>' : '') +
      '<div class="note">Se leen dentro de tu iPhone. No se envían ni se guardan.</div>', 'form2');
  }
  function formKeep() { var e = $('fm-c'); if (e && cap && cap.form) cap.form.cash = e.value.trim(); }
  function capPick(L) { // fotos elegidas para un hueco
    if (!cap || !cap.form) openCap(); var s = cap.slot || 'all'; formKeep(); cap.form[s] = s === 'mo' || s === 'all' ? cap.form[s].concat(L) : L; if (s === 're') cap.form.none = 0; cap.photos = true; if (s === 'all') capForm(); else drawForm(); // todas de una vez: se leen sin pulsar nada más
  }
  function capForm() { // «Actualizar todo»
    formKeep(); var F = cap.form, c = F.cash ? MY.toCents(F.cash) : null; if (F.cash && !(c >= 0)) { capErr('Escribe el efectivo así: 45,50'); return; }
    if (c != null) cap.cash = c; capRead(F.ap.concat(F.re, F.mo, F.all));
  }
  function capErr(t) { var e = $('cp-m'); if (e) e.textContent = t; }
  function capPaste() {
    navigator.clipboard.read().then(function (L) {
      var it = null, ty = ''; L.forEach(function (i) { i.types.forEach(function (t) { if (!it && /^image\//.test(t)) { it = i; ty = t; } }); });
      if (!it) { capErr('No hay ninguna imagen copiada.'); return; }
      return it.getType(ty).then(function (b) { (cap.slot = cap.form && cap.form.mo.length + cap.form.ap.length + cap.form.re.length ? 'mo' : 'all', capPick([b])); });
    }).catch(function () { capErr('No se ha podido pegar. Prueba con «Elegir de Fotos».'); });
  }
  var capRun = 0;
  function capRead(blobs) {
    var run = ++capRun, more = !!cap.rows, me = cap, fail = function (t) { openCap(true); capErr(t); };
    if (blobs.length > 20) { fail('Elige 20 fotos como mucho cada vez.'); return; }
    openSheet((more ? CPB : CLOSE) + '<h2 class="flq">Leyendo…</h2><div class="kqw"><i></i><span id="cp-t" aria-live="polite">Abriendo…</span></div>', 'form2');
    Cap.readAll(blobs, C.today(), function (t) { var e = $('cp-t'); if (e && run === capRun) e.textContent = t; }).then(function (res) {
      if (cap !== me || run !== capRun) return; // se cerró mientras leía
      var no = res.filter(function (x) { return !x.rows.length && !x.bals.length; }).length;
      if (no === res.length) { fail('No he encontrado importes. Prueba con las fotos enteras, sin recortar los lados.'); return; }
      if (!more) { cap.rows = []; cap.bals = []; cap.gen = {}; cap.gaps = []; cap.sel = {}; cap.gone = {}; cap.n = 0; }
      cap.none = cap.none || cap.form.none; cap.form = null; cap.bad = no; capAdd(res); // las fotos ya no hacen falta
      cap.auto = !more; if (capTodo().length) { cap.seq = true; capNext(); } else capDone(); // pregunta solo lo que no puede saber
    }).catch(function (e) {
      if (cap !== me || run !== capRun) return;
      fail(e.message === 'red' || e instanceof TypeError ? 'La primera vez hace falta conexión para descargar el lector.' : e.message === 'larga' ? 'Una captura es demasiado larga. Hazla de una sola pantalla.' : e.message === 'imagen' ? 'Uno de los archivos no es una imagen que pueda leer.' : 'No se ha podido leer. Prueba otra vez.');
    });
  }

  /* ---------- Varias capturas a la vez ----------
     Una captura puede traer movimientos, retenciones («pendiente de pago») o saldos (tarjeta y apartados). Se juntan todas y se cuadra una sola vez. */
  function capSame(a, b) { // el mismo renglón visto en dos capturas
    var x = capKey(a.t0), y = capKey(b.t0);
    return a.c === b.c && (a.nod || b.nod || a.date === b.date) && (x === y || !x || !y);
  }
  function capJoin(A, B, n) { // A = lo ya leído, B = la captura nueva (de arriba abajo), n = número de captura
    // dos capturas de la misma lista se solapan: el trozo seguido más largo que comparten es lo mismo
    var best = 0, ia = 0, ib = 0;
    A.forEach(function (a, i) { B.forEach(function (b, j) { var k = 0; while (A[i + k] && B[j + k] && A[i + k].shot === a.shot && capSame(A[i + k], B[j + k])) k++; if (k > best) { best = k; ia = i; ib = j; } }); });
    var sure = best >= 2, out = [], last = A.length ? A[A.length - 1].date : '';
    B.forEach(function (b, j) {
      if (sure && j >= ib && j < ib + best) { var a = A[ia + j - ib]; if (a.nod && !b.nod) { a.date = b.date; a.nod = false; } return; }
      if (b.nod && !b.pend) { // sin fecha a la vista: la del trozo compartido o la de la captura anterior
        if (sure && j >= ib + best && (!B[j - 1] || j === ib + best || B[j - 1].carry)) { b.date = A[ia + best - 1].date; b.carry = 1; b.nod = !!A[ia + best - 1].nod; }
        else if (!sure && last) { var nx = B.slice(j).filter(function (x) { return !x.nod; })[0]; if (nx && nx.date <= last) b.date = last; }
      }
      var tw = A.filter(function (a) { return !a.twin && capSame(a, b); })[0];
      if (tw && (tw.pend || b.pend)) { if (tw.nod) { tw.date = b.date; tw.nod = b.nod; } return; }
      if (tw) { b.st = 'maybe'; b.tw = tw; b.on = false; }
      b.shot = n; out.push(b);
    });
    return out;
  }
  function capSite(b) { // qué es cada saldo: lo que dijiste otra vez o, si no, por su nombre
    var n = Cap.norm(b.name).replace(/[*\d.]+/g, ' ').replace(/\s+/g, ' ').trim(), kn = MD().cfg.bn || {}; n = n.replace(/\b(apartado|hucha|espacio|objetivo)\b/g, ' ').replace(/\s+/g, ' ').trim() || n; b.key = n; // «Ahorro» y «Apartado Ahorro» son lo mismo
    if (kn[n]) return kn[n];
    if (/retenid|pendiente|gastad|limite|credito|gastos|ingresos/.test(n)) return 'no';
    if (/\b(ahorros?|colchon)\b/.test(n)) return 'ah';
    if (/\b(inver\w*|fondos?|cartera|etf|acciones)\b/.test(n)) return 'iv';
    if (/\btotal\b|posicion global|patrimonio/.test(n)) return 'no';
    if (/\bdisponible\b|\bcuenta\b/.test(n)) return 't';
    return '';
  }
  /* ---------- Entender el banco (v4) ----------
     Pantallas generales → cap.gen: disp (saldo disponible), act (saldo actual), apt (total en apartados), held (retenido).
     Nunca son movimientos: es lo que TIENE que haber, y tiene que cumplirse act = disp + apt + held.
     Movimientos con su saldo (bal): se ordenan en cadena, sin repetir, y se ve si falta alguno en medio. */
  function genOf(n) { return /saldo (actual|contable)/.test(n) ? 'act' : /^\W*(\w{1,3} )?retencion(es)?\b/.test(n) ? 'held' : /total en tus|^\W*(\w{1,3} )?apartados$/.test(n) ? 'apt' : ''; }
  function capAdd(res) { // res = lo que devuelve Cap.readAll
    var G = cap.gen, old = [];
    res.forEach(function (x) {
      cap.n++; if (x.kind === 'pend' && !x.more) cap.pend = true;
      var bk = x.rows.filter(function (r) { return r.bal != null; }), rest = x.rows.filter(function (r) { return r.bal == null; });
      bk.forEach(function (r) {
        var o = capRow(r), tw = cap.rows.filter(function (y) { return y.bal === o.bal && (y.c === o.c || y.doubt || o.doubt); })[0];
        if (!tw) { o.shot = cap.n; cap.rows.push(o); return; }
        // el mismo movimiento en otra captura: se queda con lo mejor de cada una
        if (!o.s0) tw.s0 = false; if (tw.soft && !o.soft) { tw.date = o.date; tw.soft = false; tw.nod = o.nod; }
        if (tw.doubt && !o.doubt) { tw.c = o.c; tw.k = o.k; tw.doubt = false; }
        if (tw.cut && !o.cut) ['txt', 't0', 'cat', 'sub', 'k', 'bz', 'con', 'ask', 'cut'].forEach(function (f) { tw[f] = o[f]; });
        else if (!tw.cat && o.cat && !tw.seen) { tw.cat = o.cat; tw.sub = o.sub; }
      });
      if (rest.length) cap.rows = cap.rows.concat(capJoin(cap.rows.filter(function (r) { return r.bal == null; }), rest.map(capRow), cap.n));
      x.bals.forEach(function (b) {
        b.site = capSite(b); var g = genOf(b.key);
        if (g && !b.said) { if (!G[g] || G[g].doubt) G[g] = { c: b.c, doubt: b.doubt }; return; }
        var o = cap.bals.filter(function (y) { return y.key === b.key; })[0];
        if (o && (o.c === b.c || b.doubt)) return; if (o && o.doubt) { o.c = b.c; o.doubt = false; return; }
        if (o) { o.c = b.c; o.doubt = true; return; } // dos cifras distintas para lo mismo: se pregunta
        cap.bals.push(b);
      });
    });
    cap.bals = cap.bals.filter(function (b) { return !b.calc; }); var ORD = { t: 0, ah: 1, iv: 2 };
    // la cuenta puede salir con varios nombres («Saldo disponible», «Cuenta»): no se suman
    capSort();
    if (cap.none && !G.held) { G.held = { c: 0 }; cap.pend = true; }
    if ((!G.act || G.act.est) && cap.top && !cap.gaps.length && !cap.top.s0) G.act = { c: cap.top.bal, est: 1 }; // el saldo tras el movimiento más nuevo es el saldo actual
    var T = cap.bals.filter(function (b) { return b.site === 't'; }), d;
    if (T.length > 1) { d = T.filter(function (b) { return /disponible/.test(b.key); })[0]; T.forEach(function (b) { if (b === (d || T[0])) return; if (b.c === (d || T[0]).c || d) b.site = 'no'; else b.site = ''; }); }
    // unas cifras confirman a las otras
    d = cap.bals.filter(function (b) { return b.site === 't'; })[0];
    var sum = function (z) { return cap.bals.filter(function (b) { return b.site === z; }).reduce(function (a, b) { return a + b.c; }, 0); }, has = cap.bals.some(function (b) { return b.site === 'ah' || b.site === 'iv'; }), ap = G.apt ? G.apt.c : has ? sum('ah') + sum('iv') : null;
    if (G.apt && has && G.apt.c === sum('ah') + sum('iv')) cap.bals.forEach(function (b) { if (b.site === 'ah' || b.site === 'iv') b.doubt = false; });
    var hr = cap.rows.filter(function (r) { return r.pend && r.c; }).reduce(function (a, r) { return a + r.c; }, 0), hd = G.held ? G.held.c : cap.pend ? hr : null;
    if (G.act && ap != null && hd == null && !d) { capMatch(cap.rows); hd = retained(capCopy()).reduce(function (x, m) { return x + m.c; }, 0); }
    if (G.act && ap != null && hd != null) {
      var calc = G.act.c - ap - hd;
      if (!d && calc >= 0) cap.bals.unshift({ name: 'Saldo disponible', key: 'saldo disponible', c: calc, site: 't', doubt: !!G.act.doubt, calc: 1 });
      else if (d && d.c === calc) { d.doubt = false; G.ok = 1; }
    }
    cap.bals.sort(function (a, b) { var x = ORD[a.site], y = ORD[b.site]; return (x == null ? 3 : x) - (y == null ? 3 : y); });
    capMatch(cap.rows);
  }
  function capSort() { // del más nuevo al más antiguo, siguiendo los saldos
    var R = cap.rows, B = R.filter(function (r) { return r.bal != null; }), inc = function (r) { return r.k === 'devuelve' || r.k === 'nomina' || r.k === 'extra' || (r.k === 'no' && r.in); }; cap.gaps = []; if (!B.length) return;
    R.forEach(function (r) { if (typeof r.ref === 'string' && r.ref[0] === '#') r.ref = R[+r.ref.slice(1)]; });
    var before = function (r) { return r.bal - (r.in ? r.c : -r.c); }, prev = [], next = B.map(function (r) { return -1; });
    B.forEach(function (r, i) { var q = -1; B.forEach(function (y, j) { if (j !== i && y.bal === before(r) && prev[j] == null && (q < 0 || y.shot === r.shot && B[q].shot !== r.shot)) q = j; }); if (q >= 0) { next[i] = q; prev[q] = i; r.doubt = false; } });
    var segs = [], used = {}; B.forEach(function (r, i) { if (prev[i] != null) return; var s = [], j = i; while (j >= 0 && !used[j]) { used[j] = 1; s.push(B[j]); j = next[j]; } segs.push(s); });
    B.forEach(function (r, i) { if (!used[i]) segs.push([r]); });
    var top = function (s) { var h = s.filter(function (r) { return !r.soft; })[0] || s[0]; return h.date; };
    segs.sort(function (a, b) { return top(a) < top(b) ? 1 : top(a) > top(b) ? -1 : a[0].shot - b[0].shot; });
    var O = [], up = ''; segs.forEach(function (s, i) { if (i) { var l = segs[i - 1][segs[i - 1].length - 1]; cap.gaps.push({ a: l, b: s[0], c: before(l) - s[0].bal }); } O = O.concat(s); });
    // fecha de los que solo tenían la de la cabecera fija: nunca más nueva que la del movimiento de encima
    O.forEach(function (r, i) {
      if (r.soft) { var lo = O.slice(i).filter(function (x) { return !x.soft; })[0], was = r.date; if (up && r.date > up) r.date = up; if (lo && r.date < lo.date) r.date = lo.date; r.nod = !(up && was >= up) && !(lo && lo.date === r.date); if (!r.nod) r.soft = false; }
      up = r.date;
    });
    cap.top = O[0]; cap.rows = R.filter(function (r) { return r.bal == null; }).concat(O);
    cap.rows.forEach(function (r) { if (r.ref && typeof r.ref === 'object') r.ref = '#' + cap.rows.indexOf(r.ref); });
  }
  // Varias pagas del banco pueden estar apuntadas como una sola nómina
  function capPay(R, M, used) {
    var P = R.filter(function (r) { return r.k === 'nomina' && !r.st && r.c; }); if (P.length < 2 || P.length > 8) return;
    M.forEach(function (m) {
      if (m.cat !== 'nomina' || used[m.id]) return; var L = P.filter(function (r) { return !r.st && Math.abs(C.diffDays(m.date, r.date)) <= 5; });
      for (var b = 1; b < (1 << L.length); b++) { var s = L.filter(function (r, i) { return b >> i & 1; }); if (s.length > 1 && s.reduce(function (a, r) { return a + r.c; }, 0) === m.c) { used[m.id] = 1; s.forEach(function (r) { r.st = 'dup'; r.m = m.id; r.on = false; }); return; } }
    });
  }
  var SITE_N = { t: 'Saldo disponible', ah: 'Ahorro', iv: 'Inversión', no: 'No contarlo' }; // el efectivo no sale en el banco: se cuenta aparte (cap.cash)
  function capReal() { // lo que dice el banco en cada sitio. Si falta un apartado que otras veces sí salía, ese sitio no se toca
    var out = {}, kn = MD().cfg.bn || {}, miss = '';
    cap.bals.forEach(function (b) { if (SITE_N[b.site] && b.site !== 'no') out[b.site] = (out[b.site] || 0) + b.c; });
    ['ah', 'iv'].forEach(function (z) { if (out[z] == null) return; Object.keys(kn).forEach(function (k) { if (kn[k] === z && !cap.bals.some(function (b) { return b.key === k; })) { delete out[z]; miss = k; } }); });
    return { real: out, miss: miss };
  }
  function capFresh() { var c = MY.cfgOf(MD()), I = c.init; return !MD().mov.length && !Object.keys(I).some(function (k) { return I[k]; }); }
  function capInit(M) { // recién empezado de cero: lo que había el primer día sale del saldo anterior al movimiento más antiguo
    var st = M.cfg.start, L = cap.rows.filter(function (r) { return r.bal != null && r.date >= st; }), o = L[L.length - 1]; if (!o) return;
    var X = o.bal - (o.in ? o.c : -o.c), R = capReal().real, S, k; if (!(X > 0)) return;
    var I = M.cfg.init = { t: X, e: 0, ah: 0, iv: 0, f: 0, l: 0, i: 0 };
    ['ah', 'iv'].forEach(function (z) { if (R[z] == null) return; S = MY.calc(M, C.today()); k = Math.max(0, Math.min(I.t, R[z] - S.site[z])); I[z] += k; I.t -= k; });
  }
  function capSquare(pl, F) { return ['t', 'ah', 'iv'].every(function (z) { return pl.real[z] == null || pl.real[z] === F.site[z]; }) && !pl.lost && !pl.note; }
  function capCopy() { var M = JSON.parse(JSON.stringify(MD())); capApply(M, true); return M; }
  /* Qué falta para que la app y el banco digan lo mismo, contando ya lo que se va a apuntar. */
  function capPlan() {
    var S = MY.calc(capCopy(), C.today()), q = capReal(), R = q.real, P = [], dt = R.t == null ? null : R.t - S.site.t, sel = cap.sel;
    var it = function (k, z, c, def, yes, no, t, s) { var id = k + z; P.push({ id: id, k: k, z: z, c: c, sel: sel[id] || def, yes: yes, no: no, t: t, s: s }); };
    // el saldo del banco puede no haber descontado aún lo retenido: se nota porque es justo lo que sobra en total
    // lo que el banco retiene y todavía no está apuntado explica parte de la diferencia
    var hm = cap.gen.held ? cap.gen.held.c - retained(capCopy()).reduce(function (a, m) { return a + m.c; }, 0) : 0, lost = 0; if (hm > 0 && dt < 0) { lost = Math.min(hm, -dt); dt += lost; }
    var held = retained(capCopy()).reduce(function (a, m) { return a + m.c; }, 0), note = '', de = cap.cash == null ? 0 : cap.cash - S.site.e;
    var bk = dt == null ? 0 : ['ah', 'iv'].reduce(function (a, z) { return a + (R[z] == null ? 0 : R[z] - S.site[z]); }, dt);
    if (held && (bk === held || bk + de === held)) { note = 'Tu banco aún no ha descontado lo retenido. Por eso su saldo es ' + eur(held) + ' mayor.'; dt -= held; }
    var use = { ah: 0, iv: 0 }, rs = dt == null ? null : ['ah', 'iv'].reduce(function (a, z) { return a + (R[z] == null ? 0 : R[z] - S.site[z]); }, dt);
    ['ah', 'iv'].forEach(function (z) {
      if (R[z] == null) return; var d = R[z] - S.site[z], g, x, u; if (!d) return;
      if (d > 0 && S.lag[z] && rs !== d) { u = Math.min(d, S.lag[z]); use[z] = u; d -= u; if (dt != null) dt += u; if (!d) return; } // ya ha pasado lo que estaba pendiente
      g = d > 0 ? 1 : -1;
      x = rs === d ? 0 : Math.abs(d); // si el total cambia justo en eso, son intereses o cambios de valor; si no, es dinero movido entre la cuenta y el apartado
      if (x) {
        if (dt != null) dt += g * x; d -= g * x;
        if (g > 0) it('mv', z, x, 'si', 'Lo he guardado yo', 'No tocar', 'Has guardado ' + eur(x) + ' más en ' + SITE_N[z], 'Sale de Libres');
        else it('lg', z, x, 'si', 'Aún no los he pasado', 'Los he sacado', 'Pendiente de pasar a ' + SITE_N[z] + ': ' + eur(x), 'Sigue reservado, en tu saldo disponible');
      }
      if (d) it('aj', z, d, 'si', 'Ajustar', 'Dejarlo', SITE_N[z] + ': ' + (d > 0 ? 'sobran ' : 'faltan ') + eur(Math.abs(d)), 'Por ejemplo, intereses o cambios de valor');
    });
    // efectivo contado: lo que falta en la tarjeta y sobra en la mano (o al revés) es un cajero o un ingreso; el resto, gastos sin apuntar
    if (de) {
      var g = de > 0 ? 1 : -1, x = dt == null ? 0 : Math.min(Math.abs(de), Math.max(0, -g * dt));
      if (x) { dt += g * x; de -= g * x; it('mv', 'e', g * x, 'si', g > 0 ? 'Lo saqué del cajero' : 'Lo ingresé en el banco', 'No tocar', g > 0 ? 'Tienes ' + eur(x) + ' más en efectivo y menos en el banco' : 'Tienes ' + eur(x) + ' menos en efectivo y más en el banco', 'Solo cambia de sitio, no es un gasto'); }
    }
    if (dt) {
      // solo se ajusta solo si las capturas llegan hasta algo que ya estaba apuntado; si no, lo normal es que falten movimientos por leer
      var cover = !cap.gaps.length && !(cap.gen.act && cap.top && cap.top.bal !== cap.gen.act.c) && cap.rows.some(function (r) { return capFresh() || (r.st === 'dup' && r.m) || (r.bal != null && /^Anterior/.test(r.why || '')); });
      it('aj', 't', dt, cover || cap.cash != null ? 'si' : 'no', 'Ajustar', 'Dejarlo', 'Saldo disponible: ' + (dt > 0 ? 'sobran ' : 'faltan ') + eur(Math.abs(dt)), cover || cap.cash != null ? 'No sale en las capturas. Se ajusta en Libres' : 'Mejor añade capturas de movimientos más antiguas, hasta llegar a uno ya apuntado');
    }
    return { P: P, use: use, real: R, S: S, start: capFresh() ? S.cfg.init.t + S.cfg.init.ah + S.cfg.init.iv : null, note: note, miss: q.miss, lost: lost };
  }
  function capFix(M, plan) { // escribe el cuadre
    var td = C.today(), now = Date.now() + 100, n = 0, L0 = MY.calc(M, td).lag, lg = { ah: L0.ah - plan.use.ah, iv: L0.iv - plan.use.iv }, ch = plan.use.ah || plan.use.iv;
    if (ch) M.cfg.lag = { at: 0, ah: Math.max(0, lg.ah), iv: Math.max(0, lg.iv) };
    plan.P.slice().sort(function (x, y) { var w = { lg: 0, aj: 1, mv: 2 }; return w[x.k] - w[y.k]; }).forEach(function (p, i) { // primero lo que cambia el total
      if (p.k === 'lg') { ch = 1; if (p.sel === 'si') { lg[p.z] += p.c; M.cfg.lag = { at: 0, ah: Math.max(0, lg.ah), iv: Math.max(0, lg.iv) }; return; } p = { k: 'mv', z: p.z, c: -p.c, sel: 'si' }; }
      if (p.sel !== 'si') return; var m = { id: C.uid(), at: now + i, date: td, c: p.k === 'mv' ? Math.abs(p.c) : p.c }; n++;
      if (p.k === 'mv') { m.cat = 'mover'; m.de = p.c > 0 ? 't' : p.z; m.a = p.c > 0 ? p.z : 't'; if (p.z === 'e') { m.bk = 1; m.txt = p.c > 0 ? 'Sacar efectivo' : 'Ingresar efectivo'; } else { m.txt = p.c > 0 ? 'Guardar en ' + SITE_N[p.z] : 'Sacar de ' + SITE_N[p.z]; MY.settle(M, m, td); } }
      else { m.cat = 'ajuste'; m.acc = p.z; m.to = p.z === 'ah' ? 'ahorro' : p.z === 'iv' ? 'inversion' : 'libres'; m.txt = 'Ajuste para cuadrar con el banco'; }
      M.mov.push(m);
    });
    if (ch || n) MY.pin(M, plan.real, td, now + 50);
    return n + (ch ? 1 : 0);
  }
  /* Retenciones: gasto con ret: 1. Ya cuenta como gastado; al cobrarse de verdad se le quita la marca (y se corrige el importe si cambia). */
  function retained(M) { return M.mov.filter(function (m) { return m.ret; }); }
  function capGone() { return cap.pend ? retained(MD()).filter(function (m) { return !cap.rows.some(function (r) { return r.m === m.id; }); }) : []; }
  function goneSel(m) { return cap.gone[m.id] || (cap.top && !cap.gaps.length ? 'no' : 'ok'); } // con todos los movimientos a la vista y sin su cobro: el banco la ha soltado
  function openRets() {
    var L = retained(MD()); if (!L.length) { closeSheet(); return; }
    openSheet(CLOSE + '<h2 class="flq">Retenido ' + eur(L.reduce(function (a, m) { return a + m.c; }, 0)) + '</h2><div class="note" style="margin:-8px 2px 12px">Tu banco lo tiene reservado. Ya cuenta como gastado.</div>' + L.map(function (m) {
      return '<div class="card dbt"><div class="li"><span>' + esc(movName(m)) + '<small>' + esc(shortDate(m.date)) + '</small></span><b>' + eur(m.c) + '</b></div><div class="row"><button class="btn" data-a="kqretok" data-v="' + esc(m.id) + '">Ya cobrado</button><button class="btn" data-a="kqretno" data-v="' + esc(m.id) + '">No me lo cobran</button></div></div>';
    }).join(''), 'form2');
  }
  function retSet(id, paid) {
    var M = MD(), before = JSON.stringify(M.mov), m = byId(M.mov, id); if (!m) return;
    if (paid) delete m.ret; else { M.mov = M.mov.filter(function (x) { return x.id !== id && x.ref !== id && !(x.auto && x.g === id); }); MY.heal(M, C.today()); }
    save(); render(); openRets(); toast(paid ? 'Cobrado' : 'Retención quitada', function () { MD().mov = JSON.parse(before); save(); render(); closeSheet(); });
  }
  function capTodo() { // renglones y saldos que necesitan una respuesta
    var R = cap.rows, L = []; R.forEach(function (r, i) { if (capNeed(R, r)) L.push(i); }); return L.sort(function (a, b) { return (R[a].k === 'devuelve') - (R[b].k === 'devuelve') || a - b; });
  }
  function capBalTodo() { return cap.bals.filter(function (b) { return !b.site || (b.doubt && b.site !== 'no'); }).length; }
  function chip2(on, a, v, t, k) { return '<button class="chip' + (on ? ' on' : '') + '" data-a="' + a + '" data-v="' + esc(v) + '"' + (k ? ' data-k="' + esc(k) + '"' : '') + '>' + t + '</button>'; }
  function drawBal() { // un saldo: qué es y cuánto
    var b = cap.bals[cap.bi];
    openSheet(CPB + '<h2 class="flq">¿Qué es «' + esc(b.name) + '»?</h2><div class="lbl">Cantidad</div><input id="bl-c" inputmode="decimal" autocomplete="off" value="' + MY.plain(b.c) + '"><div class="note bad" id="bl-m"></div>' +
      Object.keys(SITE_N).map(function (k) { return '<button class="flo' + (b.site === k ? ' on' : '') + '" data-a="kqsite" data-v="' + k + '"><span>' + (k === 'ah' || k === 'iv' ? 'Apartado ' : '') + SITE_N[k] + '</span></button>'; }).join('') + '<div class="note">Lo recordará para la próxima.</div>', 'form2');
  }

  function hasW(w, t) { return new RegExp('(^|[^a-z0-9])(' + w + ')($|[^a-z0-9])').test(t); }
  function capRow(r) {
    var t = Cap.norm(r.name + ' ' + r.sub + ' ' + (r.bcat || '')), o = { c: r.c, date: r.date || C.today(), nod: !r.date, txt: /^[^a-z]+$/.test(r.name) ? r.name.toLowerCase().replace(/(^|\s)(\p{L})/gu, function (m) { return m.toUpperCase(); }) : r.name, doubt: r.doubt || r.c == null, on: true, st: '', k: 'gasto', cat: '', sub: null };
    if (r.bal != null) { o.bal = r.bal; o.in = r.inc; o.soft = r.soft; o.s0 = !!r.soft; o.nod = !r.date || !!r.soft; o.cut = r.cut; }
    var bz = /^bizum/i.test(r.name) && r.sub.match(/^\s*(recibido|enviado|compra)\s*:?\s*(.*)$/i);
    if (bz) { o.bz = 1; o.con = /^sin concepto/i.test(bz[2]) ? '' : bz[2]; o.txt = /compra/i.test(bz[1]) ? 'Compra por Bizum' : o.con ? 'Bizum: ' + o.con : 'Bizum ' + bz[1].toLowerCase(); }
    if (/\bmoda\b/.test(Cap.norm(r.bcat || ''))) o.md = 1;
    if (/^help\./i.test(o.txt)) o.txt = o.txt.replace(/^help\./i, '').replace(/^\w/, function (c) { return c.toUpperCase(); });
    if (/^abono de nomina/.test(Cap.norm(r.name))) o.txt = 'Nómina';
    o.t0 = o.txt; if (o.date > C.today()) o.date = C.today();
    if (hasW('traspaso|traspasos|apartado|hucha|entre tus cuentas|entre mis cuentas', t)) { o.k = 'no'; o.on = false; o.why = 'Traspaso tuyo: la app ya lo cuenta'; }
    else if (!r.inc && hasW('cajero|retirada|reintegro|disposicion de efectivo|sacar dinero', t)) o.k = 'saca';
    else if (r.inc) { o.k = hasW('nomina|salario', t) ? 'nomina' : 'devuelve'; if (o.k === 'devuelve' && !o.bz && hasW('transferencia|ingreso en efectivo', t)) o.ask = 1; if (o.k === 'nomina') o.nx = nomEarly(o.date) ? 1 : 0; }
    if (r.pend && o.k === 'gasto') o.pend = 1;
    if (o.k === 'gasto') capGuess(o, t, Cap.norm(r.bcat));
    return o;
  }
  function nomEarly(d) { return C.diffDays(d, MY.periodOf(d, MY.cfgOf(MD()).day).end) < 7; }
  // En qué: lo que elegiste la última vez con ese comercio o, si no, por palabras conocidas
  function capKey(t) { return Cap.norm(t).split(/[^a-z0-9ñ]+/).filter(function (w) { return w.length > 3 && !/^(compra|tarjeta|pago|bizum|recibo|para|transferencia|abono|recibido|enviado|concepto|sector|help|apartado)$/.test(w); })[0] || ''; }
  // La categoría que pone el propio banco → tu subcategoría
  var CAP_B = [['supermercado|alimentacion', 'Supermercado'], ['gasolina|carburante|gasolineras?|combustible', 'Gasolina'], ['farmacias?|herbolarios|salud|medic|dentista|gimnasio|deporte', 'Salud'], ['peluquerias?|belleza|estetica', 'Peluquería'], ['restaurantes?|cafeterias?|cafet|bares|comida', 'Comida fuera'], ['servicios digitales|suscripciones|streaming', 'Suscripciones'], ['parking|peajes?|transporte|taxi|autobus|aparcamiento', 'Transporte'], ['ocio|cine|espectaculos|viajes|loterias', 'Ocio'], ['moda|complementos|compras|electronica|hogar|regalos|libreria', 'Compras personales']];
  function capSub(o, s) { ['fijos', 'libres'].forEach(function (b) { if (!o.cat && mSubs(b).indexOf(s) >= 0) { o.cat = b; o.sub = s; } }); return !!o.cat; }
  function capGuess(o, t, bc) {
    var key = capKey(o.txt), L = MD().mov, i, m;
    if (key) for (i = L.length - 1; i >= 0; i--) { m = L[i]; if ((m.cat === 'fijos' || m.cat === 'libres') && m.sub && capKey(m.txt || '') === key) { o.cat = m.cat; o.sub = m.sub; return; } }
    if (o.pend && /automovil/.test(t)) { capSub(o, o.c && o.c < 1000 ? 'Transporte' : 'Gasolina'); return; } // retención: aún no dice el comercio
    if (!/otros gastos/.test(bc || '')) for (i = 0; bc && i < CAP_B.length; i++) if (hasW(CAP_B[i][0], bc) && capSub(o, CAP_B[i][1])) return;
    for (var s in CAP_W) if (hasW(CAP_W[s], t) && capSub(o, s)) return;
    for (i = 0; i < CAP_B.length; i++) if (hasW(CAP_B[i][0], bc || t) && capSub(o, CAP_B[i][1])) return;
  }
  /* Qué está ya apuntado: mismo importe (el que cobró el banco, no lo que quedó tras una devolución) y fecha cercana. Cada movimiento sirve para un solo renglón,
     así dos cafés iguales no se confunden con uno. Hasta 1 día de diferencia = ya está; de 2 a 5, o si se apuntó en efectivo = se pregunta. */
  function capMatch(R) {
    var M = MD().mov, used = {}, P = [];
    R.forEach(function (r) { if (r.m) used[r.m] = 1; });
    R.forEach(function (r, i) {
      if (!r.c || r.k === 'no' || r.st || r.m || r.seen) return; r.seen = 1;
      M.forEach(function (m) {
        if (m.auto || used[m.id]) return;
        if (m.c !== r.c) { // una retención que se cobra por otro importe (gasolineras, hoteles)
          var dr = C.diffDays(m.date, r.date); if (m.ret && r.k === 'gasto' && !r.pend && capKey(r.t0) && capKey(r.t0) === capKey(m.txt || '') && dr >= -1 && dr <= 15) P.push({ r: r, m: m, s: 12 + Math.abs(dr) / 9, upd: 1 });
          return;
        }
        var k = MY.cat(m.cat).kind, inc = r.k === 'devuelve' || r.k === 'nomina' || r.k === 'extra';
        if (r.k === 'gasto' ? k !== 'gasto' : r.k === 'saca' ? !(m.cat === 'mover' && m.de === 't' && m.a === 'e') : !(inc && (m.cat === 'nomina' || m.cat === 'extra' || m.cat === 'devolucion'))) return;
        var d = Math.abs(C.diffDays(m.date, r.date)), same = capKey(r.txt) && capKey(r.txt) === capKey(m.txt || ''); if (d > (r.nod || (m.ret && same) ? 15 : 5)) return;
        P.push({ r: r, m: m, s: d * 10 + (m.acc === 'e' ? 25 : 0) - (same ? 15 : 0), sure: m.acc !== 'e' && ((m.ret || r.pend) && same || !r.nod && (d <= 1 || (same && d <= 4))) });
      });
    });
    // un importe que solo sale una vez en la captura y una en la app es el mismo, aunque el banco lo feche unos días después
    P.forEach(function (p) {
      if (p.sure || p.upd || p.m.acc === 'e') return; var one = function (f) { return P.filter(f).length === 1; };
      if (one(function (q) { return q.r === p.r; }) && one(function (q) { return q.m === p.m; }) && (p.m.ret || p.r.pend || p.r.c % 50 || (p.r.k === 'gasto' ? p.r.cat && p.r.cat === p.m.cat && p.r.sub === (p.m.sub || null) : p.r.k === 'nomina' && p.m.cat === 'nomina'))) p.sure = true;
    });
    P.sort(function (a, b) { return a.s - b.s; }).forEach(function (p) {
      if (p.r.st || used[p.m.id]) return; used[p.m.id] = 1;
      p.r.m = p.m.id;
      if (p.upd) { p.r.st = 'upd'; p.r.cat = p.m.cat; p.r.sub = p.m.sub || null; return; }
      p.r.st = p.sure ? 'dup' : 'maybe'; p.r.on = false;
    });
    capPay(R, M, used);
    var st = MY.cfgOf(MD()).start; R.forEach(function (r) { if (r.date < st && r.k !== 'no' && !r.m) { r.k = 'no'; r.on = false; r.st = ''; r.why = 'Anterior a cuando empezaste en Dinero'; } });
    R.forEach(function (r, i) { if (r.k === 'devuelve' && !r.st && !r.ref && !r.fr && !r.ask) capRefund(R, r, i); });
  }
  // De qué gasto es una devolución. Clara: es justo lo que te deben, o el mismo comercio. Con dudas (cerca y por una parte normal): se propone y se pregunta.
  function refs(R, r) { // gastos posibles: los apuntados y los de esta misma captura
    var L = MD().mov.filter(function (m) { return MY.cat(m.cat).kind === 'gasto' && m.c > backSum(m.id) && m.date <= C.addDays(r.date, 1); }).map(function (m) { return { id: m.id, n: movName(m), s: m.sub || '', md: hasW('zara|bershka|primark|pull|stradivarius|h&m|shein|decathlon|zalando', Cap.norm(m.txt || '')), who: m.who, c: m.c - backSum(m.id), date: m.date, o: owed(m) }; });
    R.forEach(function (x, i) { if (x !== r && x.k === 'gasto' && x.on && x.c && x.date <= C.addDays(r.date, 1)) L.push({ id: '#' + i, i: i, n: x.txt || x.sub || 'Gasto', s: x.sub || '', md: x.md, c: x.c, date: x.date, o: x.debt || 0, cap: 1 }); });
    return L.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
  }
  var CON_W = { 'Comida fuera': 'kebab|cena|comida|almuerzo|desayuno|pizza|burger|hamburguesa|tapas|cerveza|cervezas|copas|cafe|sushi|telepizza|glovo', 'Compras personales': 'camiseta|ropa|pantalon|zapatillas|zapatos|chaqueta|sudadera|regalo|pedido|amazon', 'Gasolina': 'gasolina|gasoil|coche', 'Supermercado': 'compra|mercadona|super|lidl', 'Ocio': 'cine|entrada|entradas|concierto|fiesta', 'Transporte': 'taxi|uber|parking|bus|tren', 'Suscripciones': 'netflix|hbo|spotify|apple|icloud' };
  function capRefund(R, r, i) {
    var L = refs(R, r).filter(function (x) { return x.c >= r.c; }), key = capKey(r.txt), hit;
    var bz = r.bz || /bizum/i.test(r.txt), con = Cap.norm(r.con || ''); r.fr = 0; r.ref = ''; r.weak = 0;
    hit = L.filter(function (x) { return x.o === r.c; }); if (hit.length === 1) { r.ref = hit[0].id; return; }
    hit = key && !bz ? L.filter(function (x) { return capKey(x.n) === key; }) : []; if (hit.length) { r.ref = (hit.filter(function (x) { return x.c === r.c; })[0] || hit[0]).id; return; }
    if (con) { // el concepto del Bizum dice de qué es: por el nombre del gasto o por su categoría
      var cs = con.split(/[^a-z0-9ñ]+/).filter(function (w) { return w.length > 3; }), sub = '';
      for (var s in CON_W) if (!sub && hasW(CON_W[s], con)) sub = s;
      hit = L.filter(function (x) { var n = Cap.norm(x.n + ' ' + (x.s || '')); return C.diffDays(x.date, r.date) <= 31 && cs.some(function (w) { return n.indexOf(w) >= 0; }); });
      if (!hit.length && sub) hit = L.filter(function (x) { return x.s === sub && C.diffDays(x.date, r.date) <= 15; });
      var md = hasW('camiseta|ropa|pantalon|zapatillas|zapatos|chaqueta|sudadera', con) ? hit.filter(function (x) { return x.md; }) : []; if (md.length === 1) hit = md;
      if (hit.length) { r.ref = hit[0].id; return; }
    }
    if (!bz) { r.fr = 1; return; } // un comercio que devuelve algo que no está apuntado
    hit = L.map(function (x) { var d = C.diffDays(x.date, r.date), p = x.c / r.c, near = Math.abs(p - Math.round(p)) < 0.03 && p < 9; return { x: x, s: d * 2 + (x.c === r.c ? -6 : /Comida fuera|Ocio/.test(x.s) ? -3 : 9) + (near ? 0 : 5) }; }).filter(function (h) { return h.s < 4; }).sort(function (a, b) { return a.s - b.s; })[0];
    if (hit) r.ref = hit.x.id; else r.fr = 1;
  }
  function capNeed(R, r) { // lo que falta por decir de un renglón
    if (r.st === 'maybe') return r.tw ? '¿Es el mismo que en otra captura? Toca para decirlo' : '¿Ya lo tenías apuntado? Toca para decirlo';
    if (!r.on) return '';
    if (!r.c) return 'No se lee bien: escribe el importe';
    if (r.doubt) return 'Comprueba el importe';
    if (r.k === 'gasto' && !r.cat) return 'Toca para decir en qué';
    if (r.ask) return '¿Qué es este ingreso? Toca para decirlo';
    if (r.k === 'devuelve' && !r.fr) { var x = r.ref && refs(R, r).filter(function (y) { return y.id === r.ref; })[0]; if (!x) return '¿De qué es? Toca para decirlo'; if (r.weak) return '¿Es de ' + x.n + ', ' + eur(x.c) + '? Toca para decirlo'; }
    return '';
  }
  function capDesc(R, r) {
    if (r.st === 'dup' && !r.m) return 'Repetido en otra captura';
    if (r.st === 'upd') { var u = byId(MD().mov, r.m); return 'Cobrado: antes retenido ' + (u ? eur(u.c) : ''); }
    if (r.st === 'dup') { var m = byId(MD().mov, r.m); return 'Ya está: ' + (m ? movName(m) + ', ' + shortDate(m.date) : 'apuntado'); }
    if (r.k === 'no') return r.why || 'No se apunta';
    if (r.k === 'gasto') return (r.pend ? 'Retenido · ' : '') + (FL_BAG[r.cat] && !FL_BAG[r.cat][1] ? FL_BAG[r.cat][0] : r.sub || (r.cat ? FL_BAG[r.cat][0] : '')) + (r.debt ? ' · te deben ' + eur(r.debt) : '');
    if (r.k === 'devuelve') { var x = refs(R, r).filter(function (y) { return y.id === r.ref; })[0]; return x ? 'Devolución de ' + x.n : r.fr ? 'Vuelve a Libres' : 'Devolución de un gasto'; }
    if (r.k === 'nomina') return r.nx ? 'Nómina del mes nuevo: cierra este' : 'Nómina de este mes';
    return r.k === 'saca' ? 'Sacar efectivo' : 'Otro ingreso, al ahorro';
  }
  function drawCap() { // resumen: cómo queda, un botón, y debajo el detalle
    var R = cap.rows, todo = capTodo().length, f = todo + capBalTodo(), nw = R.filter(function (r) { return r.on; }).length, gone = capGone(), pl = capPlan(), M2 = capCopy(), Gn = cap.gen, F, h = '', bad = '', fix = '';
    capFix(M2, pl); F = MY.calc(M2, C.today());
    var rt = retained(M2).reduce(function (x, m) { return x + m.c; }, 0), ok = !f && capSquare(pl, F) && !cap.gaps.length;
    var ln = function (n, v, app, w, i) { var t = w || (app == null ? '' : app === v ? 'Cuadra ✓' : 'La app dice ' + eur(app)); return (i == null ? '<div class="li">' : '<button class="li" data-a="kqbal" data-v="' + i + '">') + '<span>' + esc(n) + '<small' + (w || (app != null && app !== v) ? ' class="wn"' : '') + '>' + esc(t) + '</small></span><b>' + eur(v) + '</b>' + (i == null ? '</div>' : '</button>'); };
    var rows = cap.bals.map(function (b, i) { var z = b.site; return z === 'no' ? '' : ln(z === 't' ? 'Saldo disponible' : z ? 'Apartado ' + b.name.replace(/^apartado\s+/i, '') : b.name, b.c, z && pl.real[z] === b.c ? F.site[z] : null, !z ? '¿Qué es? Toca para decirlo' : b.doubt ? 'Comprueba el importe' : pl.real[z] != null && pl.real[z] !== b.c ? (pl.real[z] === F.site[z] ? 'Cuadra con los demás ✓' : 'No cuadra') : pl.real[z] == null ? 'Falta otro apartado' : '', i); }).join('') +
      (Gn.held && (Gn.held.c || rt) ? ln('Retenido', Gn.held.c, rt) : '') + (Gn.act && !Gn.act.est ? ln('Saldo actual', Gn.act.c, F.site.t + F.site.ah + F.site.iv + rt) : '') + (cap.cash == null ? '' : ln('Efectivo', cap.cash, null, cap.cash === F.site.e ? 'Cuadra ✓' : 'Al guardar te pregunto por la diferencia'));
    if (pl.note) bad += pl.note + '|';
    if (pl.miss) bad += 'Falta el apartado «' + pl.miss + '»: no toco ese saldo hasta verlo.|';
    if (pl.lost > 0) bad += 'Hay ' + eur(pl.lost) + ' retenidos sin apuntar. Añade la foto de Retenciones.|';
    cap.gaps.forEach(function (g) { bad += (g.a.date === g.b.date ? 'El ' + shortDate(g.a.date) : 'Entre el ' + shortDate(g.b.date) + ' y el ' + shortDate(g.a.date)) + ' faltan movimientos' + (g.c ? ' (suman ' + eur(g.c, true) + ')' : '') + '. Añade la foto de esos días.|'; });
    if (Gn.act && cap.top && cap.top.bal !== Gn.act.c && !cap.gaps.length) bad += 'Faltan los movimientos más recientes, desde el ' + shortDate(cap.top.date) + '. Añade esa foto.|';
    if (cap.bad) bad += 'En ' + (cap.bad === 1 ? 'una foto' : cap.bad + ' fotos') + ' no he encontrado nada.|';
    if (!f) fix = pl.P.map(function (p) { return '<div class="card kqp"><b>' + esc(p.t) + '</b><small>' + esc(p.s) + '</small><div class="chips fl">' + chip2(p.sel === 'si', 'kqsel', 'si', p.yes, p.id) + chip2(p.sel !== 'si', 'kqsel', 'no', p.no, p.id) + '</div></div>'; }).join('') +
      gone.map(function (m) { return '<div class="card kqp"><b>' + esc(movName(m)) + ', ' + eur(m.c) + '</b><small>Estaba retenido y ya no sale en tu banco</small><div class="chips fl">' + chip2(goneSel(m) === 'no', 'kqgone', 'no', 'No me lo cobran', m.id) + chip2(goneSel(m) === 'ok', 'kqgone', 'ok', 'Ya cobrado', m.id) + '</div></div>'; }).join('');
    h = (rows ? '<div class="card kqb">' + rows + '</div>' : '') + bad.split('|').filter(Boolean).map(function (t) { return '<div class="note bad">' + esc(t) + '</div>'; }).join('') +
      (f ? (todo ? '<button class="btn primary" data-a="kqnext">Completar ' + todo + '</button>' : '<button class="btn primary" disabled>Falta ' + f + ' por decir arriba</button>') : '<button class="btn primary" data-a="kqgo">' + (nw ? 'Guardar ' + nw + (nw === 1 ? ' movimiento' : ' movimientos') : ok && !fix ? 'Listo' : 'Guardar') + '</button>') + '<button class="btn" data-a="kqmore">Añadir más fotos</button>' +
      (fix ? '<div class="lbl">Lo que he entendido</div>' + fix : '') + (pl.start != null && cap.top ? '<div class="note">Empiezas el ' + esc(shortDate(MD().cfg.start)) + ' con ' + eur(pl.start) + ' en el banco: es el saldo de antes del primer movimiento.</div>' : '');
    openSheet(CLOSE + '<h2 class="flq">' + (!f && !cap.bals.length ? (nw ? nw + (nw === 1 ? ' movimiento nuevo' : ' movimientos nuevos') : 'Todo está apuntado') : ok ? (nw ? 'Todo cuadra ✓' : 'Todo está al día ✓') : f ? 'Falta poco' : 'Casi cuadra') + '</h2>' + h + (R.length ? '<div class="lbl">Movimientos</div><div class="card kql">' : '<div class="card kql" hidden>') + R.map(function (r, i) {
      var nd = capNeed(R, r), inc = r.k === 'devuelve' || r.k === 'nomina' || r.k === 'extra';
      return '<div class="li' + (r.on || nd ? '' : ' off') + '"><button class="kqk' + (r.on ? ' y' : '') + '" data-a="kqon" data-v="' + i + '" role="checkbox" aria-checked="' + !!r.on + '" aria-label="Apuntar ' + esc(r.txt || 'movimiento') + '"><i>' + (r.on ? '✓' : '') + '</i></button><button class="kqr" data-a="kqedit" data-v="' + i + '"><span>' + esc(r.txt || 'Sin nombre') + '<small' + (nd ? ' class="wn"' : '') + '>' + esc(nd || capDesc(R, r)) + '</small></span><b class="' + (inc ? 'pos' : '') + '">' + (r.c ? (inc ? '+' : r.k === 'gasto' ? '−' : '') + eur(r.c) : '—') + '<small>' + esc(shortDate(r.date)) + (r.nod ? ' ?' : '') + '</small></b></button></div>';
    }).join('') + '</div>' + (R.length ? '<div class="note">Toca cualquier línea para cambiarla.' + (cap.photos ? ' Borra las capturas de tu app Fotos cuando acabes, y también de Eliminado.' : '') + '</div>' : ''), 'form2');
  }
  var ce = -1;
  function capDone() { // todo leído y cuadrado al céntimo: no hace falta confirmar. Si algo no encaja, se enseña el resumen
    if (!cap.auto) { drawCap(); return; } cap.auto = false;
    var pl = capPlan(), M2 = capCopy(), good; capFix(M2, pl); good = !capBalTodo() && pl.real.t != null && !pl.miss && !cap.bad && !cap.gaps.length && !(cap.gen.act && cap.top && cap.top.bal !== cap.gen.act.c) && cap.rows.every(function (r) { return !r.on || r.pend || r.bal != null; }) && !pl.P.some(function (p) { return p.k === 'aj'; }) && capSquare(pl, MY.calc(M2, C.today()));
    if (good) capSave(); else drawCap();
  }
  function capNext() { // siguiente renglón por completar; al acabar, vuelve a la lista
    var L = capTodo(); if (!L.length) { cap.seq = false; capDone(); return; }
    ce = L[0]; var r = cap.rows[ce];
    if (r.k === 'gasto' && r.c && !r.doubt && !r.st && !r.cat) drawCapCat(L.length); else if (r.k === 'devuelve' && r.c && !r.doubt && !r.st && !r.ask) drawCapRef(L.length); else drawCapEdit();
  }
  function drawCapRef(n) { // de qué es un ingreso: el más probable, arriba
    var R = cap.rows, r = R[ce], L = refs(R, r).filter(function (x) { return x.c >= r.c; }), p = L.filter(function (x) { return x.id === r.ref; })[0]; if (p) L = [p].concat(L.filter(function (x) { return x !== p; }));
    openSheet(CPB + '<h2 class="flq">' + esc(r.txt || 'Ingreso') + '</h2><div class="note" style="margin:-8px 2px 10px">+' + eur(r.c) + ' · ' + esc(shortDate(r.date)) + ' · quedan ' + n + '</div><div class="lbl">¿De qué gasto te lo devuelven?</div><div class="card">' + L.slice(0, 6).map(function (x, i) {
      return '<button class="li' + (p && !i ? ' kqsel' : '') + '" data-a="kqref" data-v="' + esc(x.id) + '"><span>' + esc(x.n) + '<small>' + (p && !i ? 'Lo más probable · ' : '') + esc(shortDate(x.date)) + '</small></span><b>' + eur(x.c) + '</b></button>'; }).join('') + '</div><button class="flo" data-a="kqfree"><span>De ninguno<small>Vuelve a Libres, para gastar</small></span></button><button class="flmore" data-a="kqfull">Es otra cosa</button>', 'form2');
  }
  function drawCapCat(n) { // solo en qué: un toque y pasa al siguiente
    var r = cap.rows[ce], same = cap.rows.filter(function (x) { return x !== r && capAlike(x, r); }).length;
    openSheet(CPB + '<h2 class="flq">' + esc(r.txt || 'Sin nombre') + '</h2><div class="note" style="margin:-8px 2px 4px">' + eur(r.c) + ' · ' + esc(shortDate(r.date)) + (same ? ' · y ' + same + ' más de aquí' : '') + ' · quedan ' + n + '</div>' + ['fijos', 'libres'].map(function (b) { return '<div class="lbl">' + FL_BAG[b][0] + '</div><div class="chips fl">' + mSubs(b).map(function (s) { return '<button class="chip" data-a="kqcat" data-k="' + b + '" data-v="' + esc(s) + '">' + esc(s) + '</button>'; }).join('') + '</div>'; }).join('') +
      '<div class="lbl">Otra cosa</div><div class="chips fl"><button class="chip" data-a="kqcat" data-k="libres" data-v="">No sé, a Libres</button><button class="chip" data-a="kqfull">Más opciones</button></div>' + (n > 1 ? '<button class="flmore" data-a="kqrest">Todo lo que queda, a Libres</button>' : ''), 'form2');
  }
  function capAlike(x, r) { return x.k === 'gasto' && !x.cat && !x.st && capKey(x.t0) && capKey(x.t0) === capKey(r.t0); }
  function drawCapEdit() {
    var R = cap.rows, r = R[ce], h, m;
    if (r.st === 'maybe') {
      m = r.tw ? { txt: r.tw.txt, c: r.tw.c, date: r.tw.date, cat: 'libres' } : byId(MD().mov, r.m);
      return openSheet(CPB + '<h2 class="flq">¿Es el mismo?</h2><div class="card"><div class="li"><span>' + esc(r.txt || 'En la captura') + '<small>En la captura · ' + esc(shortDate(r.date)) + '</small></span><b>' + eur(r.c) + '</b></div><div class="li"><span>' + esc(movName(m)) + '<small>' + (r.tw ? 'En otra captura' : 'Lo que tienes apuntado') + ' · ' + esc(shortDate(m.date)) + (m.acc === 'e' ? ' · en efectivo' : '') + '</small></span><b>' + eur(m.c) + '</b></div></div>' +
        '<button class="flo" data-a="kqsame"><span>Es el mismo<small>No se apunta otra vez</small></span></button><button class="flo" data-a="kqother"><span>Es otro<small>Se apunta como nuevo</small></span></button>', 'form2');
    }
    h = '<div class="row"><div style="flex:1"><div class="lbl">Importe</div><input id="ce-c" inputmode="decimal" placeholder="0,00" autocomplete="off" value="' + (r.c ? MY.plain(r.c) : '') + '"></div><div style="flex:1.2"><div class="lbl">Fecha</div><input type="date" id="ce-d" value="' + esc(r.date) + '" min="' + esc(MY.cfgOf(MD()).start) + '" max="' + C.today() + '"></div></div>' +
      '<div class="lbl">Nombre</div><input id="ce-t" maxlength="60" autocomplete="off" value="' + esc(r.txt) + '"><div class="note bad" id="ce-m"></div><div class="lbl">Qué es</div><div class="chips fl">' + Object.keys(CAP_K).map(function (k) { return '<button class="chip' + (r.k === k ? ' on' : '') + '" data-a="kqk" data-v="' + k + '">' + CAP_K[k] + '</button>'; }).join('') + '</div>';
    if (r.k === 'gasto') {
      h += ['fijos', 'libres'].map(function (b) { return '<div class="lbl">' + FL_BAG[b][0] + '</div><div class="chips fl">' + mSubs(b).map(function (s) { return '<button class="chip' + (r.cat === b && r.sub === s ? ' on' : '') + '" data-a="kqsub" data-k="' + b + '" data-v="' + esc(s) + '">' + esc(s) + '</button>'; }).join('') + '</div>'; }).join('') +
        '<div class="lbl">O con dinero apartado</div><div class="chips fl">' + ['ahorro', 'inversion'].map(function (b) { return '<button class="chip' + (r.cat === b ? ' on' : '') + '" data-a="kqsub" data-k="' + b + '" data-v="">' + FL_BAG[b][0] + '</button>'; }).join('') + '</div>' +
        '<div class="row"><div style="flex:1"><div class="lbl">Te deben (opcional)</div><input id="ce-o" inputmode="decimal" placeholder="0,00" autocomplete="off" value="' + (r.debt ? MY.plain(r.debt) : '') + '"></div><div style="flex:1.2"><div class="lbl">Quién</div><input id="ce-w" maxlength="30" autocomplete="off" value="' + esc(r.who || '') + '"></div></div>';
    } else if (r.k === 'devuelve') {
      h += '<div class="lbl">De qué gasto</div><button class="flo' + (r.fr ? ' on' : '') + '" data-a="kqfree"><span>De ninguno<small>Vuelve a Libres, para gastar</small></span></button><div class="card">' + (refs(R, r).slice(0, 25).map(function (x) { return '<button class="li' + (r.ref === x.id ? ' kqsel' : '') + '" data-a="kqref" data-v="' + esc(x.id) + '"><span>' + esc(x.n) + '<small>' + (x.cap ? 'En esta captura · ' : '') + esc(shortDate(x.date)) + (x.o ? ' · te deben ' + eur(x.o) + (x.who ? ', ' + esc(x.who) : '') : '') + '</small></span><b>' + eur(x.c) + '</b></button>'; }).join('') || '<div class="empty">No hay ningún gasto anterior.</div>') + '</div>';
    } else if (r.k === 'nomina') h += '<div class="lbl">Para qué mes</div><div class="chips fl"><button class="chip' + (r.nx ? '' : ' on') + '" data-a="kqnx" data-v="">Este mes</button><button class="chip' + (r.nx ? ' on' : '') + '" data-a="kqnx" data-v="1">El mes nuevo</button></div>';
    openSheet(CPB + '<h2 class="flq">' + esc(r.txt || 'Movimiento') + '</h2>' + h + '<button class="btn primary" data-a="kqok">Listo</button>', 'form2');
  }
  var CPB = '<div class="tkh"><button class="tkx" data-a="kqback" aria-label="Volver">‹</button></div>';
  function ceRead(strict) { // lo escrito en la ficha; con strict, avisa de lo que no vale
    var r = cap.rows[ce], c = MY.toCents($('ce-c').value), d = $('ce-d').value, o = $('ce-o'), msg = '';
    r.txt = $('ce-t').value.trim(); if (d) { if (d !== r.date) r.soft = false; r.date = d; r.nod = false; }
    if (c > 0) r.c = c; else msg = 'Escribe el importe (por ejemplo 12,50).';
    if (o && r.k === 'gasto') { var v = o.value.trim() ? MY.toCents(o.value) : 0; if (!(v >= 0) || v > r.c) msg = msg || 'Lo que te deben no puede ser más que el gasto.'; else r.debt = v; r.who = $('ce-w').value.trim(); }
    if (d < MY.cfgOf(MD()).start || d > C.today()) msg = msg || 'Esa fecha no vale: elige entre el inicio de Dinero y hoy.';
    if (strict && msg) { $('ce-m').textContent = msg; return false; }
    if (!msg) r.doubt = false;
    return true;
  }
  function capAct(a, el) {
    var v = el.dataset.v, R = cap && cap.rows, r = R && R[ce];
    if (a === 'kqrets') openRets(); else if (a === 'kqretok' || a === 'kqretno') retSet(v, a === 'kqretok');
    else if (a === 'kqopen') openCap(); else if (a === 'kqpaste') capPaste(); else if (a === 'kqslot') { formKeep(); cap.slot = v; $('capf').value = ''; $('capf').click(); }
    else if (a === 'kqman') { cap = null; openFlow({ k: v }); }
    else if (a === 'kqclr') { formKeep(); cap.form[v] = []; drawForm(); }
    else if (a === 'kqnone') { formKeep(); cap.form.none = cap.form.none ? 0 : 1; drawForm(); }
    else if (a === 'kqread') capForm();
    else if (!R) return a.slice(0, 2) === 'kq';
    else if (a === 'kqmore') openCap(true);
    else if (a === 'kqrest') { R.forEach(function (x) { if (x.on && x.k === 'gasto' && !x.cat && !x.st) { x.cat = 'libres'; x.sub = null; } }); capNext(); }
    else if (a === 'kqnext') { cap.seq = true; capNext(); }
    else if (a === 'kqfull') drawCapEdit();
    else if (a === 'kqcat') { cap.rows.forEach(function (x) { if (x !== r && capAlike(x, r)) { x.cat = el.dataset.k; x.sub = v || null; } }); r.cat = el.dataset.k; r.sub = v || null; cap.rows.forEach(function (x, i) { if (x.k === 'devuelve' && x.on && !x.ask && !x.said) capRefund(cap.rows, x, i); }); capNext(); }
    else if (a === 'kqbal') { cap.bi = +v; drawBal(); }
    else if (a === 'kqsite') { var bb = cap.bals[cap.bi], bc = MY.toCents($('bl-c').value); if (!(bc >= 0)) { $('bl-m').textContent = 'Escribe el importe (por ejemplo 12,50).'; return true; } bb.c = bc; bb.doubt = false; if (v === 't') cap.bals.forEach(function (x) { if (x !== bb && x.site === 't') x.site = 'no'; }); bb.site = v; bb.said = 1; drawCap(); }
    else if (a === 'kqsel') { cap.sel[el.dataset.k] = v; drawCap(); }
    else if (a === 'kqgone') { cap.gone[el.dataset.k] = v; drawCap(); }
    else if (a === 'kqon') { r = R[+v]; if (r.st === 'maybe') { ce = +v; cap.seq = false; drawCapEdit(); return true; } r.on = !r.on; if (r.on) { if (r.st === 'dup') { r.st = ''; delete r.m; } if (r.k === 'no') { r.k = 'gasto'; ce = +v; drawCapEdit(); return true; } if (r.k === 'devuelve' && !r.ref) capRefund(R, r, +v); } drawCap(); }
    else if (a === 'kqedit') { ce = +v; r = R[ce]; cap.seq = false; if (r.st === 'dup') { r.st = 'maybe'; } drawCapEdit(); }
    else if (a === 'kqback') { capRun++; cap.seq = false; cap.auto = false; cap.form = null; drawCap(); }
    else if (a === 'kqsame') { r.st = 'dup'; r.on = false; capGo(); }
    else if (a === 'kqother') { r.st = ''; delete r.m; delete r.tw; r.on = true; if (r.k === 'devuelve' && !r.ref) capRefund(R, r, ce); if (cap.seq) capNext(); else if (capNeed(R, r)) drawCapEdit(); else drawCap(); }
    else if (a === 'kqk') { ceRead(); r.k = v; r.ask = 0; r.on = v !== 'no'; r.why = ''; if (v === 'nomina') r.nx = nomEarly(r.date) ? 1 : 0; if (v === 'devuelve') capRefund(R, r, ce); if (r.st === 'upd') { r.st = ''; delete r.m; } if (v === 'no') capGo(); else drawCapEdit(); }
    else if (a === 'kqsub') { if (!ceRead(true)) return true; r.cat = el.dataset.k; r.sub = v; capGo(); }
    else if (a === 'kqfree') { if ($('ce-c') && !ceRead(true)) return true; r.ref = ''; r.weak = 0; r.fr = 1; r.said = 1; capGo(); }
    else if (a === 'kqref') { if ($('ce-c') && !ceRead(true)) return true; r.said = 1; r.ref = v; r.weak = 0; r.fr = 0; var x = refs(R, r).filter(function (y) { return y.id === v; })[0]; if (x && r.c > x.c) { drawCapEdit(); $('ce-m').textContent = 'De ese gasto solo quedan ' + eur(x.c) + '. Si te han dado de más, elige «Otro ingreso».'; r.ref = ''; return true; } capGo(); }
    else if (a === 'kqnx') { ceRead(); r.nx = v ? 1 : 0; drawCapEdit(); }
    else if (a === 'kqok') { if (ceRead(true)) capGo(); }
    else if (a === 'kqgo') capSave();
    else return false;
    return true;
  }
  function capGo() { if (cap.seq) capNext(); else drawCap(); }
  function capSave() {
    var M = MD(), R = cap.rows, before = JSON.stringify(M), over = '';
    if (capTodo().length || capBalTodo()) return;
    // varias devoluciones del mismo gasto no pueden sumar más que el gasto
    var sum = {}; R.forEach(function (r) { if (r.on && r.k === 'devuelve') sum[r.ref] = (sum[r.ref] || 0) + r.c; });
    R.forEach(function (r) { if (r.on && r.k === 'devuelve') { var x = refs(R, r).filter(function (y) { return y.id === r.ref; })[0]; if (x && sum[r.ref] > x.c) { r.weak = 1; over = x.n; } } });
    if (over) { drawCap(); toast('Lo devuelto de ' + over + ' suma más que el gasto'); return; }
    var pl = capPlan(), n = capApply(M), bn = M.cfg.bn || {}, cash = cap.cash, F, ok;
    capFix(M, pl);
    cap.bals.forEach(function (b) { if (b.key && (b.said || b.site === 'ah' || b.site === 'iv')) bn[b.key] = b.site; }); if (Object.keys(bn).length) M.cfg.bn = bn;
    MY.heal(M, C.today()); F = MY.calc(M, C.today());
    ok = capSquare(pl, F); if (Object.keys(pl.real).length) M.cfg.chk = { d: C.today(), ok: ok ? 1 : 0 };
    cap = null;
    save(); closeSheet(); render();
    if (cash != null && cash !== F.site.e) { openFix('e', cash, 'Tu banco ya está al día'); return; } // el efectivo, aparte: solo queda decir de dónde viene la diferencia
    toast((n ? (n === 1 ? '1 movimiento apuntado' : n + ' movimientos apuntados') + '. ' : '') + (ok && Object.keys(pl.real).length ? 'Todo cuadra ✓' : 'Guardado'), function () { var K = MD(), O = JSON.parse(before); K.mov = O.mov; K.cfg = O.cfg; save(); render(); });
  }
  // Escribe en M lo leído. Con sim (solo para calcular cómo quedaría) lo que aún no tiene respuesta cuenta como un gasto o ingreso normal.
  function capApply(M, sim) {
    var R = cap.rows, n = 0, now = Date.now(), ids = {}, fresh = capFresh();
    R.forEach(function (r) { // retenciones que ya se han cobrado
      if (!r.m || r.pend) return; var m = byId(M.mov, r.m); if (!m || !m.ret || r.st === 'maybe') return;
      if (r.st === 'upd' && !r.on) return;
      delete m.ret; if (m.rg && r.txt) { m.txt = r.txt.slice(0, 80); delete m.rg; } if (r.st === 'upd') { m.c = r.c; m.date = r.date; m.cat = r.cat; if (r.sub) m.sub = r.sub; else delete m.sub; n++; }
    });
    capGone().forEach(function (g) { var m = byId(M.mov, g.id), w = goneSel(g); if (w === 'ok') delete m.ret; else if (w === 'no') M.mov = M.mov.filter(function (x) { return x.id !== g.id && x.ref !== g.id && !(x.auto && x.g === g.id); }); });
    function put(r, i, o) { o.id = C.uid(); o.at = now + (R.length - i); o.date = r.date; o.c = r.c; if (o.txt == null) o.txt = r.txt === r.t0 && /bizum/i.test(r.txt) ? (o.cat === 'extra' || o.cat === 'devolucion' ? 'Bizum recibido' : /compra/i.test(r.txt) ? r.txt : 'Bizum enviado') : r.txt.slice(0, 80); M.mov.push(o); n++; return o; }
    R.forEach(function (r, i) {
      if (!r.on || r.st === 'upd' || !r.c) return; var o;
      if (r.k === 'devuelve' && !r.ref) { put(r, i, { cat: 'devolucion', b: 'libres', acc: 't' }); return; }
      if (r.k === 'gasto') { o = { cat: r.cat || 'libres', acc: 't' }; if (r.pend) { o.ret = 1; if (/^(sector|restaurantes|comercio|otros|pago)/i.test(r.txt)) o.rg = 1; } if (r.sub) o.sub = r.sub; if (r.cat === 'inversion') o.nv = 1; if (r.debt) { o.debt = r.debt; if (r.who) o.who = r.who; } ids['#' + i] = put(r, i, o).id; }
      else if (r.k === 'saca') { MY.takeCash(M, r.c, r.date); put(r, i, { cat: 'mover', de: 't', a: 'e', bk: 1, txt: 'Sacar efectivo' }); }
      else if (r.k === 'nomina') { o = { cat: 'nomina', acc: 't', sp: JSON.parse(JSON.stringify(MY.cfgOf(M).split)) }; if (r.nx) o.nx = 1; put(r, i, o); }
      else if (r.k === 'extra') put(r, i, { cat: 'extra', acc: 't' });
    });
    R.forEach(function (r, i) {
      if (!r.on || r.k !== 'devuelve' || !r.c || !r.ref) return;
      var g = byId(M.mov, ids[r.ref] || r.ref), o; if (!g) return; o = { cat: 'devolucion', acc: 't', ref: g.id, b: g.cat, txt: 'Devuelto de ' + movName(g) }; // sin el nombre de quien paga
      if (g.sub) o.sub = g.sub; if (g.nv) o.nv = 1; put(r, i, o);
    });
    if (fresh) capInit(M);
    return n;
  }

  // Formulario de movimiento completo: Gasto · Ingreso · Mover
  function openMov(id, preset) {
    var M = MD(), m = id ? byId(M.mov, id) : null;
    if (!MY.cfgOf(M)) { openMset(); return; }
    if (m) {
      var k = MY.cat(m.cat).kind, en = k === 'mover' && m.cat !== 'reasignar' ? MY.moveEnds(m) : null;
      mf = { id: m.id, kind: k, cat: m.cat === 'retirada' || m.cat === 'deposito' ? 'mover' : m.cat, sub: m.sub || '', acc: m.acc || 't', date: m.date, txt: m.txt || '',
        c: MY.plain(Math.abs(m.c)), to: m.to, raw: m.c, b: m.b || 'libres', de: en ? en[0] : m.de, a: en ? en[1] : m.a };
    } else {
      mf = { id: null, kind: 'gasto', cat: ui.gLastCat || 'libres', sub: '', acc: ui.gLastAcc || 't', date: C.today(), txt: '', c: '', b: 'libres', de: 't', a: 'ah' };
      if (preset) for (var key in preset) mf[key] = preset[key];
    }
    drawMov();
    if (!m) setTimeout(function () { var el = $('mo-c'); if (el) el.focus(); }, 250);
  }
  function moRead() {
    if (!mf) return;
    var a = $('mo-c'), b = $('mo-txt'), d = $('mo-date');
    if (a) mf.c = a.value; if (b) mf.txt = b.value; if (d) mf.date = d.value;
  }
  function moChips(act, list, sel, names, colors) {
    return '<div class="chips">' + list.map(function (id) {
      return '<button class="chip sc ' + (sel === id ? 'on' : '') + '" style="--c:' + colors(id) + '" data-a="' + act + '" data-v="' + id + '"><span class="sw"></span>' + names(id) + '</button>'; }).join('') + '</div>';
  }
  function siteChips(act, sel) { return moChips(act, MY.SITES.map(function (x) { return x.id; }), sel, siteN, function (x) { return ACC[x].c; }); }
  function bagChips(act, sel) { return moChips(act, MY.BAGS, sel, function (x) { return BAGN[x]; }, function (x) { return MY.cat(x).color; }); }
  function drawMov() {
    var isNew = !mf.id, td = C.today(), cf = MY.cfgOf(MD());
    var h = '<div class="tkh"><button class="tkx tkc" data-a="close" aria-label="Cancelar">✕</button><b>' + (isNew ? 'Nuevo movimiento' : 'Movimiento') + '</b>' +
      (mf.kind === 'ajuste' ? '<span class="tkx0"></span>' : '<button class="tks" data-a="mosave">' + (isNew ? 'Añadir' : 'Guardar') + '</button>') + '</div>';
    if (mf.kind === 'ajuste') {
      h += '<div class="card" style="background:var(--card2)"><b>' + eur(mf.raw, true) + '</b> en ' + siteN(mf.acc).toLowerCase() +
        '<div class="note">Ajuste hecho con «Cuadrar con el banco» el ' + esc(longDate(mf.date)) + '. Si te equivocaste, bórralo y vuelve a cuadrar.</div></div>' +
        '<div class="actions"><button class="btn danger" data-a="model">Borrar ajuste</button><button class="btn" data-a="close">Cerrar</button></div>';
      openSheet(h, 'form2'); return;
    }
    h += '<div class="seg mkind">' + [['gasto', 'Gasto'], ['ingreso', 'Ingreso'], ['mover', 'Mover']].map(function (o) {
      return '<button class="' + (mf.kind === o[0] ? 'on' : '') + '" data-a="mokind" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>';
    h += '<div class="mamtin ' + (mf.kind === 'mover' ? 'traspaso' : mf.kind) + '"><span>' + (mf.kind === 'gasto' ? '−' : mf.kind === 'ingreso' ? '+' : '⇄') + '</span><input id="mo-c" inputmode="decimal" placeholder="0,00" value="' + esc(mf.c) + '" autocomplete="off"><span>€</span></div>';
    h += '<input id="mo-txt" placeholder="' + (mf.kind === 'mover' ? 'Nota (opcional)' : 'Concepto (p. ej. Mercadona)') + '" value="' + esc(mf.txt) + '" autocomplete="off" enterkeyhint="done">';
    if (mf.kind === 'gasto') {
      h += '<div class="lbl">De qué bolsa</div>' + bagChips('mocat', mf.cat);
      if (mf.cat === 'fijos' || mf.cat === 'libres') {
        h += '<div class="lbl">Subcategoría (opcional)</div><div class="chips fl">' + mSubs(mf.cat).map(function (s) {
          return '<button class="chip ' + (mf.sub === s ? 'on' : '') + '" data-a="mosub" data-v="' + esc(s) + '">' + esc(s) + '</button>'; }).join('') +
          '<button class="chip dimc" data-a="mosubnew">＋ Otra</button></div>';
      }
      if (mf.cat === 'ahorro') h += '<div class="note">Un gasto o imprevisto que pagas con el ahorro (no toca fijos ni libres).</div>';
      if (mf.cat === 'inversion') h += '<div class="note">Dinero que inviertes de verdad (un fondo, acciones…): baja la bolsa Inversión y suma al total invertido.</div>';
      h += '<div class="lbl">Con qué pagas</div>' + siteChips('moacc', mf.acc);
    } else if (mf.kind === 'ingreso') {
      h += '<div class="lbl">Qué es</div>' + moChips('mocat', KINDS.ingreso, mf.cat, function (x) { return MY.cat(x).name; }, function (x) { return MY.cat(x).color; });
      if (mf.cat === 'nomina') h += '<div class="note" id="mo-prev"></div>';
      if (mf.cat === 'extra') h += '<div class="note">En efectivo queda en Libres, para gastar. En tarjeta va a la bolsa Ahorro.</div>';
      if (mf.cat === 'devolucion') h += '<div class="lbl">A qué bolsa vuelve</div>' + bagChips('mob', mf.b) + '<div class="note">Una compra devuelta o lo que te pagan otros de algo que pagaste tú: no es un ingreso, vuelve a la bolsa del gasto.</div>';
      h += '<div class="lbl">Dónde entra</div>' + siteChips('moacc', mf.acc);
    } else {
      h += '<div class="seg sm">' + [['mover', 'Dinero de un sitio a otro'], ['reasignar', 'Entre bolsas']].map(function (o) {
        return '<button class="' + (mf.cat === o[0] ? 'on' : '') + '" data-a="mocat" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>';
      if (mf.cat === 'reasignar') {
        if (!MY.bagOk(mf.de)) mf.de = 'ahorro'; if (!MY.bagOk(mf.a) || mf.a === mf.de) mf.a = mf.de === 'libres' ? 'fijos' : 'libres';
        h += '<div class="lbl">De la bolsa</div>' + bagChips('mode', mf.de) + '<div class="lbl">A la bolsa</div>' + bagChips('moa', mf.a) +
          '<div class="note">No se mueve dinero del banco: cambias para qué es. Útil para un imprevisto o si te has pasado en una bolsa.</div>';
      } else {
        if (!MY.siteOk(mf.de)) mf.de = 't'; if (!MY.siteOk(mf.a) || mf.a === mf.de) mf.a = mf.de === 't' ? 'e' : 't';
        h += '<div class="lbl">De</div>' + siteChips('mode', mf.de) + '<div class="lbl">A</div>' + siteChips('moa', mf.a) +
          '<div class="note">Cajero, ingresar efectivo, pasar dinero a un apartado o sacarlo: el total no cambia.</div>';
      }
    }
    h += '<div class="lbl">Fecha</div><input type="date" id="mo-date" value="' + esc(mf.date) + '" min="' + esc(cf.start) + '" max="' + td + '">';
    h += '<div class="note" id="mo-msg" style="color:#ff6b6b"></div>';
    if (!isNew && mf.kind === 'gasto') {
      var om = byId(MD().mov, mf.id), bk = backs(mf.id);
      if (bk.length) h += '<div class="lbl">Te han devuelto</div><div class="card">' + bk.map(function (x) { return '<div class="li"><span>' + esc(dayWordAbs(x.date)) + '</span><b class="pos">' + eur(x.c, true) + '</b><button class="rnd" data-a="mobackdel" data-id="' + esc(x.id) + '" aria-label="Quitar">✕</button></div>'; }).join('') + '</div>';
      if (om && om.c > backSum(om.id)) h += '<button class="btn" data-a="moback">Me han devuelto una parte</button><button class="btn" data-a="mo-owe">' + (owed(om) ? 'Te deben ' + eur(owed(om)) + (om.who ? ' · ' + esc(om.who) : '') : 'Me deben una parte') + '</button>';
    }
    if (!isNew) h += '<div class="actions"><button class="btn danger" data-a="model">Borrar movimiento</button></div>';
    openSheet(h, 'form2');
    moPreview();
  }
  function moPreview() {
    var el = $('mo-prev'); if (!el || !mf) return;
    var c = MY.toCents($('mo-c').value), cf = MY.cfgOf(MD()), old = mf.id && byId(MD().mov, mf.id);
    var sp = old && old.sp && old.cat === 'nomina' ? old.sp : cf.split;
    if (!(c > 0)) { el.textContent = 'Se reparte: ' + sp.fijos + ' % fijos, ' + sp.libres + ' % libres, ' + sp.inversion + ' % inversión y ' + sp.ahorro + ' % ahorro.'; return; }
    var s = MY.share(c, sp);
    el.textContent = 'Se reparte: ' + eur(s.fijos) + ' a fijos, ' + eur(s.libres) + ' a libres, ' + eur(s.inversion) + ' a inversión y ' + eur(s.ahorro) + ' al ahorro.';
  }
  function saveMov() {
    moRead();
    var M = MD(), cf = MY.cfgOf(M), c = MY.toCents(mf.c), msg = $('mo-msg');
    if (!(c > 0)) { msg.textContent = 'Escribe el importe (por ejemplo 12,50).'; return; }
    if (c > 100000000) { msg.textContent = 'Ese importe es demasiado grande.'; return; }
    if (!mf.date) { msg.textContent = 'Elige la fecha.'; return; }
    if (mf.date < cf.start) { msg.textContent = 'La fecha es anterior al inicio de Dinero (' + shortDate(cf.start) + ').'; return; }
    if (mf.date > C.today()) { msg.textContent = 'La fecha no puede ser futura.'; return; }
    if (mf.id && mf.kind === 'gasto' && c < backSum(mf.id)) { msg.textContent = 'Ya te han devuelto ' + eur(backSum(mf.id)) + ' de este gasto.'; return; }
    if (mf.kind === 'mover' && mf.de === mf.a) { msg.textContent = 'Elige un origen y un destino distintos.'; return; }
    var m = mf.id ? byId(M.mov, mf.id) : null;
    if (!m) { m = { id: C.uid(), at: Date.now() }; M.mov.push(m); }
    var wasNom = m.cat === 'nomina', rs = m.sub, had = !mf.id || !!m.bk || MY.linked(M, m.id).length > 0, same = m.cat === mf.cat;
    if (mf.cat !== 'inversion' && mf.cat !== 'devolucion') delete m.nv; if (!same) { delete m.rec; delete m.nx; }
    if (mf.kind !== 'gasto') M.mov.forEach(function (x) { if (x.ref === m.id) delete x.ref; });
    if (mf.cat !== 'devolucion') delete m.ref; if (mf.kind !== 'gasto') { delete m.debt; delete m.who; }
    ['sub', 'sp', 'b', 'de', 'a', 'acc'].forEach(function (k) { if (k !== 'sp' || mf.cat !== 'nomina') delete m[k]; });
    m.date = mf.date; m.cat = mf.cat; m.c = c; m.txt = String(mf.txt || '').trim().slice(0, 80);
    if (mf.kind === 'mover') { m.de = mf.de; m.a = mf.a; } else m.acc = mf.acc;
    if ((mf.cat === 'fijos' || mf.cat === 'libres') && mf.sub) m.sub = mf.sub;
    if (mf.cat === 'extra' && mf.acc === 'e') m.b = 'libres';
    if (mf.cat === 'devolucion') { m.b = mf.b; if (m.ref && rs) m.sub = rs; }
    M.mov.forEach(function (x) { if (x.ref === m.id && x.cat === 'devolucion') { x.b = m.cat; if (m.sub) x.sub = m.sub; else delete x.sub; if (m.nv) x.nv = 1; else delete x.nv; } }); // sus devoluciones van a la misma bolsa
    var bd0 = m.ba;
    M.mov = M.mov.filter(function (x) { return x !== m; }); // apartados y bolsas a la vez, sin contar este
    if (m.cat !== 'mover' || had) { delete m.bd; delete m.ba; delete m.bc; delete m.bk; }
    if (m.cat === 'mover' && had) MY.settle(M, m, C.today(), bd0);
    M.mov.push(m); MY.link(M, m, C.today()); MY.heal(M, C.today());
    if (mf.cat === 'nomina') { if (!wasNom || !m.sp) m.sp = JSON.parse(JSON.stringify(cf.split)); }
    if (mf.kind === 'gasto') ui.gLastCat = mf.cat;
    if (mf.kind !== 'mover') ui.gLastAcc = m.acc;
    save(); closeSheet(); mf = null; render();
  }
  // «Tapar con Ahorro»: una bolsa del mes en negativo se completa con la bolsa Ahorro
  function coverBag(b) {
    var M = MD(), S = MY.calc(M, C.today()); if (!S || !(S.bag[b] < 0)) return;
    M.mov.push({ id: C.uid(), at: Date.now(), date: C.today(), cat: 'reasignar', c: -S.bag[b], de: 'ahorro', a: b, txt: 'Tapar ' + BAGN[b].toLowerCase() + ' con ahorro' });
    save(); render();
  }

  // Cuadrar con el banco: escribe lo que tienes de verdad y la app crea el ajuste
  /* Empezar de cero: todo a 0,00 desde el inicio del mes en curso. Se quedan el reparto, las subcategorías, el día de cobro y lo que sobra.
     Lo de antes se guarda SOLO en este iPhone, por si se quiere recuperar. */
  function moZero(yes) {
    if (!yes) { openSheet(CLOSE + '<h2 class="flq">¿Empezar de cero?</h2><div class="card kqh"><div><b>Se pone a 0,00</b>Movimientos, saldo disponible, efectivo, ahorro, inversión, retenido y lo que te deben.</div><div><b>Se queda igual</b>El reparto de la nómina, las subcategorías, el día de cobro y las compras en espera.</div></div><div class="note">Empiezas el ' + esc(shortDate(MY.periodOf(C.today(), payDay()).start)) + '. Podrás recuperar lo de ahora en Ajustes.</div><button class="btn primary" data-a="mozero">Poner todo a cero</button><button class="btn" data-a="close">Cancelar</button>', 'form2'); return; }
    var M = MD(), c = M.cfg || {}, z = MY.blank(); try { localStorage.setItem('dinero.antes', JSON.stringify({ d: C.today(), money: M })); } catch (e) {}
    z.cfg = { start: MY.periodOf(C.today(), payDay()).start, day: c.day || 5, split: c.split || JSON.parse(JSON.stringify(MY.SPLIT || MY.cfgOf({ cfg: {} }).split)), init: { t: 0, e: 0, ah: 0, iv: 0, f: 0, l: 0, i: 0 }, subs: c.subs || JSON.parse(JSON.stringify(MY.SUBS)), sobra: c.sobra || [] };
    D.money = z; ui.tab = 'mes'; save(); closeSheet(); render(); toast('Todo a cero. Pulsa + y elige tus capturas', moUnzero);
  }
  function moOld() { try { return JSON.parse(localStorage.getItem('dinero.antes') || 'null'); } catch (e) { return null; } }
  function moUnzero() { var o = moOld(); if (!o || !o.money || !Array.isArray(o.money.mov)) return; D.money = o.money; localStorage.removeItem('dinero.antes'); save(); closeSheet(); render(); toast('Recuperado lo de antes'); }
  /* ---------- Corregir una cantidad (v5) ----------
     Una sola casilla por sitio. Si no coincide, se dice cuánto sobra o falta y él elige de dónde viene, o lo ignora.
     Efectivo: es siempre para gastar (bolsa Libres). Solo cambia por gastos en efectivo, dinero que le dan o le devuelven, y el cajero. */
  var fx = null, FIX_N = { t: 'Saldo disponible', e: 'Efectivo', ah: 'Apartado Ahorro', iv: 'Apartado Inversión' };
  function openFix(z, v, msg) {
    var S = MY.calc(MD(), C.today()); if (!S) return openMset(); z = FIX_N[z] ? z : 'e'; fx = { z: z, has: S.site[z] };
    if (v != null) { fixGo(v, msg); return; }
    openSheet(CLOSE + '<h2 class="flq">' + FIX_N[z] + '</h2><div class="note" style="margin:-8px 2px 12px">La app dice ' + eur(fx.has) + '</div><div class="lbl">¿Cuánto tienes?</div><div class="mamtin"><input id="fx-c" inputmode="decimal" placeholder="0,00" autocomplete="off" aria-label="Cantidad"><span>€</span></div><div class="note bad" id="fx-m"></div><button class="btn primary" data-a="fxgo">Listo</button>', 'form2');
    $('fx-c').focus();
  }
  function fixGo(v, msg) {
    if (v == null) { v = MY.toCents($('fx-c').value); if (!(v >= 0)) { $('fx-m').textContent = 'Escribe la cantidad (por ejemplo 45,50).'; return; } }
    var S = MY.calc(MD(), C.today()), z = fx.z, d = v - S.site[z], L = z === 'ah' || z === 'iv' ? S.lag[z] : 0; fx.v = v;
    if (d > 0 && L > 0 && d <= L) { fx.d = d; fixDo('ya'); return; } // era lo que faltaba por pasar
    if (!d) { fx = null; closeSheet(); toast(FIX_N[z] + ': cuadra ✓'); return; }
    fx.d = d; var c = eur(Math.abs(d)), o = function (k, t, s) { return '<button class="flo" data-a="fxdo" data-v="' + k + '"><span>' + t + '<small>' + s + '</small></span></button>'; }, ck = MD().cfg.chk, bank = ck && ck.ok && ck.d === C.today(), h;
    if (z === 'e') h = d > 0 ? o('dado', 'Me lo han dado', 'Propina, regalo, una venta… Queda para gastar') + o('dev', 'Me lo han devuelto', 'De un gasto que pagué yo') + (bank ? '' : o('caj', 'Lo saqué del cajero', 'Baja tu saldo disponible')) + o('aj', 'No sé de dónde', 'Se corrige y queda para gastar')
      : o('gas', 'Lo he gastado', 'Eliges en qué, con un toque') + (bank ? '' : o('ing', 'Lo ingresé en el banco', 'Sube tu saldo disponible')) + o('aj', 'No lo sé', 'Se corrige y se resta de Libres');
    else if (z === 't') h = o('aj', 'Corregir', d > 0 ? 'Queda para gastar, en Libres' : 'Se resta de Libres') + '<button class="flo" data-a="kqopen"><span>Mirarlo con fotos del banco<small>Así sé qué movimientos faltan</small></span></button>';
    else h = d > 0 ? (d > S.site.t ? '' : o('gua', 'Lo he guardado yo', 'Sale de Libres')) + o('aj', z === 'iv' ? 'Ha subido de valor' : 'Son intereses', 'Dinero nuevo') : o('lag', 'Aún no lo he pasado', 'Sigue reservado; el dinero está en tu saldo disponible') + o('sac', 'Lo he sacado para gastar', 'Pasa a Libres') + (z === 'iv' ? o('aj', 'Ha bajado de valor', 'Se resta de Inversión') : '');
    openSheet(CLOSE + '<h2 class="flq">Te ' + (d > 0 ? 'sobran ' : 'faltan ') + c + '</h2><div class="note" style="margin:-8px 2px 12px">' + (msg ? esc(msg) + '. ' : '') + FIX_N[z] + ': tienes ' + eur(v) + ' y la app dice ' + eur(S.site[z]) + '.</div>' + h + '<button class="flmore" data-a="close">Ignorar, no cambiar nada</button>', 'form2');
  }
  function setLag(M, z, v, at) { var S = MY.calc(M, C.today()), g = { at: at || Date.now(), ah: S.lag.ah, iv: S.lag.iv }; g[z] = Math.max(0, v); M.cfg.lag = g; }
  function fixDo(k, a, b) {
    var M = MD(), bf = JSON.stringify(M), td = C.today(), z = fx.z, d = fx.d, c = Math.abs(d), S = MY.calc(M, td), m = { id: C.uid(), at: Date.now(), date: td, c: c };
    if (k === 'gas' && !a) { // en qué
      openSheet(CLOSE + '<h2 class="flq">¿En qué?</h2><div class="note" style="margin:-8px 2px 4px">' + eur(c) + ' en efectivo</div>' + ['fijos', 'libres'].map(function (x) { return '<div class="lbl">' + FL_BAG[x][0] + '</div><div class="chips fl">' + mSubs(x).map(function (s) { return '<button class="chip" data-a="fxdo" data-v="gas" data-k="' + x + '" data-s="' + esc(s) + '">' + esc(s) + '</button>'; }).join('') + '</div>'; }).join('') + '<div class="lbl">Otra cosa</div><div class="chips fl"><button class="chip" data-a="fxdo" data-v="gas" data-k="libres" data-s="">No sé, a Libres</button></div>', 'form2'); return;
    }
    if (k === 'dev' && !a) { // de qué gasto
      var L = MY.movIn(M, M.cfg.start, td).filter(function (x) { return MY.cat(x.cat).kind === 'gasto' && x.c - backSum(x.id) >= c; }).sort(function (x, y) { return (owed(y) > 0) - (owed(x) > 0); }).slice(0, 25);
      openSheet(CLOSE + '<h2 class="flq">¿De qué gasto?</h2><div class="card">' + (L.map(function (x) { return '<button class="li" data-a="fxdo" data-v="dev" data-k="' + esc(x.id) + '"><span>' + esc(movName(x)) + '<small>' + esc(shortDate(x.date)) + (owed(x) ? ' · te deben ' + eur(owed(x)) + (x.who ? ', ' + esc(x.who) : '') : '') + '</small></span><b>' + eur(x.c - backSum(x.id)) + '</b></button>'; }).join('') || '<div class="empty">No hay ningún gasto tan grande.</div>') + '</div>', 'form2'); return;
    }
    if (k === 'ya') setLag(M, z, S.lag[z] - d);
    else if (k === 'lag') setLag(M, z, S.lag[z] + c);
    else {
      if (k === 'dado') { m.cat = 'extra'; m.acc = 'e'; m.b = 'libres'; m.txt = 'Me lo han dado'; }
      else if (k === 'dev') { var g = byId(M.mov, a); m.cat = 'devolucion'; m.acc = 'e'; m.ref = g.id; m.b = g.cat; m.txt = 'Devuelto de ' + movName(g); if (g.sub) m.sub = g.sub; if (g.nv) m.nv = 1; }
      else if (k === 'gas') { m.cat = a; m.acc = 'e'; if (b) m.sub = b; }
      else if (k === 'aj') { m.cat = 'ajuste'; m.c = d; m.acc = z; m.to = z === 'ah' ? 'ahorro' : z === 'iv' ? 'inversion' : 'libres'; m.txt = z === 'e' ? 'Efectivo corregido' : 'Corrección de ' + FIX_N[z].toLowerCase(); }
      else { m.cat = 'mover'; m.de = k === 'caj' || k === 'gua' ? 't' : z; m.a = k === 'caj' ? 'e' : k === 'gua' ? z : 't'; m.txt = { caj: 'Sacar efectivo', ing: 'Ingresar efectivo', gua: 'Guardar en ' + SITE_N[z], sac: 'Sacar de ' + SITE_N[z] }[k]; if (z === 'e') m.bk = 1; else MY.settle(M, m, td); }
      M.mov.push(m); MY.heal(M, td);
    }
    var pn = { ah: S.site.ah, iv: S.site.iv }; if (pn[z] != null) pn[z] = fx.v; MY.pin(M, pn, td, Date.now() + 1); // los demás apartados no se mueven
    save(); fx = null; closeSheet(); render(); S = MY.calc(MD(), td);
    toast(k === 'ya' ? 'Pasado a ' + SITE_N[z] + ' ✓' : k === 'lag' ? 'Pendiente de pasar a ' + SITE_N[z] : FIX_N[z] + ': ' + eur(S.site[z]) + ' ✓', function () { var K = MD(), O = JSON.parse(bf); K.mov = O.mov; K.cfg = O.cfg; save(); render(); });
  }

  // Ajustes de Dinero: punto de partida, reparto y subcategorías
  function openMset() {
    var M = MD(), cf = MY.cfgOf(M), first = !cf;
    cf = cf || { start: nextStart(), split: MY.SPLIT, init: { t: 0, e: 0, ah: 0, iv: 0, f: 0, l: 0, i: 0 }, subs: MY.SUBS };
    var used = M.mov.length > 0, sp = cf.split, I = cf.init;
    var inp = function (id, v, ph) { return '<input id="' + id + '" inputmode="decimal" value="' + (v ? MY.plain(v) : '') + '" placeholder="' + (ph || '0,00') + '">'; };
    var day = cf.day || 5;
    var h = '<h2>' + (first ? 'Punto de partida' : 'Ajustes de Dinero') + '</h2>' +
      '<div class="row"><div style="flex:1"><div class="lbl">Día de cobro</div><select id="ms-day"' + (used ? ' disabled' : '') + '>' +
      Array.apply(null, Array(28)).map(function (x, i) { return '<option value="' + (i + 1) + '"' + (i + 1 === day ? ' selected' : '') + '>Día ' + (i + 1) + '</option>'; }).join('') + '</select></div>' +
      '<div style="flex:1.3"><div class="lbl">Empiezas el</div><input type="date" id="ms-start" value="' + esc(cf.start) + '"' + (used ? ' disabled' : '') + '></div></div>' +
      '<div class="note" id="ms-daynote">' + (used ? 'No se puede cambiar porque ya hay movimientos.' : 'Cada mes va del día que cobras al día anterior del mes siguiente (del ' + day + ' al ' + (day === 1 ? 'último día del mes' : day - 1) + ').') + '</div>' +
      '<div class="lbl">Lo que tienes al empezar</div><div class="row"><div style="flex:1"><div class="lbl" style="margin-top:0">Tarjeta</div>' + inp('ms-t', I.t) + '</div>' +
      '<div style="flex:1"><div class="lbl" style="margin-top:0">Efectivo</div>' + inp('ms-e', I.e) + '</div></div>' +
      '<div class="row"><div style="flex:1"><div class="lbl" style="margin-top:0">Apartado Ahorro</div>' + inp('ms-ah', I.ah) + '</div>' +
      '<div style="flex:1"><div class="lbl" style="margin-top:0">Apartado Inversión</div>' + inp('ms-iv', I.iv) + '</div></div>' +
      '<div class="note">Pon lo que tenías ANTES de apuntar la nómina; después apunta la nómina con ＋ para que se reparta. Lo del Apartado Inversión es tu bolsa Inversión.</div>' +
      '<details class="mdet"' + (I.f || I.l || I.i ? ' open' : '') + '><summary>¿Parte de la tarjeta o el efectivo ya es para este mes?</summary>' +
      '<div class="row"><div style="flex:1"><div class="lbl">Para fijos</div>' + inp('ms-f', I.f) + '</div><div style="flex:1"><div class="lbl">Para libres</div>' + inp('ms-l', I.l) + '</div><div style="flex:1"><div class="lbl">Más inversión</div>' + inp('ms-i', I.i) + '</div></div>' +
      '<div class="note">Lo que no pongas en fijos o inversión va a libres. Tu ahorro acumulado empieza siendo lo del Apartado Ahorro.</div></details>' +
      '<div class="note" id="ms-sum" style="color:var(--text)"></div>' +
      '<div class="lbl">Reparto de la nómina (%)</div><div class="row msplit">' + [['fijos', 'Fijos'], ['libres', 'Libres'], ['inversion', 'Inversión'], ['ahorro', 'Ahorro']].map(function (o) {
        return '<div style="flex:1"><div class="lbl" style="margin-top:0">' + o[1] + '</div><input id="ms-' + o[0] + '" inputmode="decimal" value="' + sp[o[0]] + '"></div>'; }).join('') + '</div>' +
      '<div class="note" id="ms-ssum"></div>' +
      '<div class="lbl">Lo que sobra de gastos al cerrar el mes</div><select id="ms-sobra">' + [['ahorro', 'Va al ahorro'], ['inversion', 'Va a inversión'], ['mes', 'Se queda para gastar el mes siguiente']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === MY.sobraAt(cf, '9999') ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
      '<div class="note">Vale desde el mes en curso. Si te pasas, la diferencia la pone el ahorro. Lo de inversión sigue siempre en inversión.</div>';
    if (!first) {
      h += '<div class="lbl">Subcategorías</div>' + ['fijos', 'libres'].map(function (k) {
        return '<div class="note" style="margin:6px 0 4px">' + MY.cat(k).name + '</div><div class="chips fl">' + (cf.subs[k] || []).map(function (s, i) {
          return '<button class="chip" data-a="mosubdel" data-v="' + k + '" data-id="' + i + '">' + esc(s) + ' ✕</button>'; }).join('') +
          '<button class="chip dimc" data-a="mosubadd" data-v="' + k + '">＋ Añadir</button></div>'; }).join('');
    }
    h += '<div class="note" id="ms-msg" style="color:#ff6b6b"></div><div class="actions"><button class="btn primary" data-a="mosetgo">' + (first ? 'Empezar' : 'Guardar') + '</button><button class="btn" data-a="close">Cancelar</button>' +
      (!first ? '<button class="btn danger" data-a="moreset">Borrar todo Dinero</button>' : '') + '</div>';
    openSheet(h, 'tall');
    msPreview();
  }
  function msVal(id) { var el = $(id); if (!el) return 0; var v = el.value.trim(); return v ? MY.toCents(v) : 0; }
  function msPreview() {
    var el = $('ms-sum'); if (!el) return;
    var t = msVal('ms-t'), e = msVal('ms-e'), ah = msVal('ms-ah'), iv = msVal('ms-iv'), f = msVal('ms-f'), l = msVal('ms-l'), i = msVal('ms-i');
    if ([t, e, ah, iv, f, l, i].some(isNaN)) el.textContent = 'Revisa los importes (por ejemplo 1.073,05).';
    else { var lf = t + e - f - l - i; el.textContent = 'Total ' + eur(t + e + ah + iv) + ' · Fijos ' + eur(f) + ' · Libres ' + eur(l + Math.max(0, lf)) + ' · Ahorro ' + eur(ah + Math.min(0, lf)) + ' · Inversión ' + eur(iv + i); }
    var s = 0; ['fijos', 'libres', 'inversion', 'ahorro'].forEach(function (k) { s += parseFloat(String($('ms-' + k).value).replace(',', '.')) || 0; });
    var ss = $('ms-ssum'); ss.textContent = 'Suma ' + (Math.round(s * 100) / 100) + ' %' + (Math.abs(s - 100) < 0.001 ? ' ✓' : ' (tiene que sumar 100)') + '. Vale para las nóminas nuevas; las ya apuntadas conservan su reparto.';
    ss.style.color = Math.abs(s - 100) < 0.001 ? '' : '#ff6b6b';
  }
  function saveMset() {
    var M = MD(), old = M.cfg || {}, msg = $('ms-msg');
    var init = { t: msVal('ms-t'), e: msVal('ms-e'), ah: msVal('ms-ah'), iv: msVal('ms-iv'), f: msVal('ms-f'), l: msVal('ms-l'), i: msVal('ms-i') };
    if (Object.keys(init).some(function (k) { return isNaN(init[k]); })) { msg.textContent = 'Revisa los importes.'; return; }
    if (init.f < 0 || init.l < 0 || init.i < 0 || init.ah < 0 || init.iv < 0) { msg.textContent = 'Los apartados y lo reservado no pueden ser negativos.'; return; }
    var sp = {}; ['fijos', 'libres', 'inversion', 'ahorro'].forEach(function (k) { sp[k] = Math.round((parseFloat(String($('ms-' + k).value).replace(',', '.')) || 0) * 100) / 100; });
    if (!MY.splitOk(sp)) { msg.textContent = 'El reparto tiene que sumar 100 %.'; return; }
    var start = $('ms-start').value || old.start;
    if (!start) { msg.textContent = 'Elige el día en que empiezas.'; return; }
    var dsel = $('ms-day'), nday = dsel && !dsel.disabled ? +dsel.value : (old.day || 5);
    var so = Array.isArray(old.sobra) ? old.sobra.slice() : [], sv = $('ms-sobra').value, from = old.start ? MY.periodOf(C.today() > start ? C.today() : start, nday || 5).start : '';
    if (sv !== MY.sobraAt({ sobra: so }, '9999')) { so = so.filter(function (x) { return x.from < from; }); so.push({ from: from, to: sv }); }
    M.cfg = { sobra: so, start: start, day: nday || 5, split: sp, init: init, subs: old.subs || JSON.parse(JSON.stringify(MY.SUBS)) };
    if (old.chk) M.cfg.chk = old.chk; if (old.lag) M.cfg.lag = old.lag; if (old.bn) M.cfg.bn = old.bn; // nombres de tus apartados en el banco
    save(); closeSheet(); render();
  }
  function subEdit(a, k, i) {
    var M = MD(); if (!M.cfg) return;
    M.cfg.subs = M.cfg.subs || JSON.parse(JSON.stringify(MY.SUBS));
    var L = M.cfg.subs[k] = M.cfg.subs[k] || [];
    if (a === 'add') { var n = String(prompt('Nueva subcategoría de ' + MY.cat(k).name.toLowerCase()) || '').trim().slice(0, 30); if (!n) return null; if (L.indexOf(n) < 0) L.push(n); save(); return n; }
    if (a === 'del' && L[i] != null) { if (!confirm('¿Quitar «' + L[i] + '» de la lista? Los movimientos que ya la tienen la conservan.')) return; L.splice(i, 1); save(); }
  }

  function viewMes() {
    var M = MD(), S = MY.calc(M, C.today());
    if (!S) {
      setTop('Dinero', 'Tu dinero');
      return '<div class="intro"><b>Empieza a llevar tu dinero aquí</b><p>Apunta lo que te entra, lo que gastas y lo que mueves. Cada nómina se reparte entre fijos, libres, inversión y ahorro.</p><button class="btn primary block" data-a="moset">Configurar el punto de partida</button></div>';
    }
    var cur = S.cur, left = C.diffDays(C.today(), cur.end), n = cpSplit().ya.length, h = '';
    setTop('Dinero', 'Desde el ' + shortDate(S.period.start) + ' · ' + (S.late ? 'esperando la nómina' : 'cierra al llegar la nómina'));
    h += '<div class="hero"><span>Puedes gastar</span><b class="big' + (S.fijos + S.libres < 0 ? ' neg' : '') + '">' + eur(S.fijos + S.libres) + '</b><small>entre gastos fijos y libres</small></div>';
    // Solo sale cuando hay alguna compra que ya ha madurado (pedido por el usuario)
    if (n) h += '<div class="card"><button class="li" data-a="tab" data-v="esp"><i class="dotg"></i><span>Compras para decidir</span><b>' + n + '</b><em>›</em></button></div>';
    [['fijos', S.fijos], ['libres', S.libres]].forEach(function (x) {
      if (x[1] < 0) h += '<div class="mwarn"><span>' + BAGN[x[0]] + ' en negativo: ' + eur(x[1]) + '</span><button data-a="mocover" data-v="' + x[0] + '">Tapar con Ahorro</button></div>';
    });
    var rts = retained(MD()); if (rts.length) h += '<button class="li dbr rtr" data-a="kqrets"><span>Retenido<small>' + esc(rts.map(movName).slice(0, 3).join(', ')) + (rts.length > 3 ? '…' : '') + '</small></span><b>' + eur(rts.reduce(function (x, m) { return x + m.c; }, 0)) + ' ›</b></button>';
    var dbs = debts(); if (dbs.length) h += '<button class="li dbr" data-a="debts"><span>Te deben<small>' + esc(dbs.map(function (m) { return m.who || movName(m); }).slice(0, 3).join(', ')) + (dbs.length > 3 ? '…' : '') + '</small></span><b>' + eur(dbs.reduce(function (x, m) { return x + owed(m); }, 0)) + ' ›</b></button>';
    if (S.hold) h += '<div class="mwarn"><span>Nómina de ' + eur(S.hold) + ' guardada para el mes que empieza el ' + shortDate(C.addDays(S.period.end, 1)) + '</span></div>';
    MY.SITES.forEach(function (x) { if (S.site[x.id] < 0) h += '<div class="mwarn"><span>' + x.name + ' sale en ' + eur(S.site[x.id]) + ': falta algo por apuntar</span><button data-a="moadj" data-v="' + x.id + '">Corregir</button></div>'; });    h += '<div class="sec">Tus bolsas</div><div class="card">' + budBag('Gastos fijos', 'fijos', S.fijos, cur.gF) + budBag('Gastos libres', 'libres', S.libres, cur.gL) + '<div class="bdash"></div>' +
      budBag('Inversión', 'inversion', S.inversion, cur.gI).replace('Gastado ', 'Invertido ') + saveRow(S, cur) + '</div>';
    var q = quicks(M);
    if (q.length) h += '<div class="sec">Repetir un gasto</div><div class="chips">' + q.map(function (x, i) { return '<button class="chip" data-a="moquick" data-v="' + i + '">' + esc(x.txt) + '</button>'; }).join('') + '</div>';
    return h;
  }
  function viewGastos() {
    var M = MD(), S = MY.calc(M, C.today());
    if (!S) return viewMes();
    var n = MY.movIn(M, S.period.start, S.period.end).filter(function (m) { return !hiddenBack(m, S.period); }).length;
    setTop('Gastos', n === 1 ? '1 movimiento este mes' : n + ' movimientos este mes');
    var h = '<div class="seg">' + [['mov', 'Movimientos'], ['que', 'En qué se va'], ['mes', 'Meses']].map(function (o) { return '<button class="' + (ui.seg === o[0] ? 'on' : '') + '" data-a="seg" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>';
    if (ui.seg === 'mov') return h + perMoves(M, S.period, 'Aún no hay movimientos este mes. Pulsa + para apuntar uno.');
    if (ui.seg === 'que') return h + (perSubs(S.cur) || '<div class="empty">Aún no hay gastos este mes.</div>') + '<div class="sec">Resumen del mes</div>' + perSummary(S.cur, true, S);
    if (!S.hist.length) return h + '<div class="empty">Aún no hay ningún mes cerrado. El primero se cierra cuando llegue la próxima nómina.</div>';
    return h + '<div class="card">' + S.hist.slice().reverse().map(function (st) {
      return '<button class="li" data-a="mohistp" data-v="' + st.start + '"><span>' + perName(st) + '<small>Ingresos ' + eur(st.nom + st.extra) + ' · gastos ' + eur(st.gF + st.gL + st.gI + st.gA + st.nvI) + '</small></span><b class="' + (st.toSave < 0 ? 'neg' : 'pos') + '">' + eur(st.toSave, true) + '<small>al ahorro</small></b><em>›</em></button>';
    }).join('') + '</div>';
  }
  function viewCuentas() {
    var S = MY.calc(MD(), C.today());
    if (!S) return viewMes();
    setTop('Cuentas', 'Dónde está tu dinero');
    var li = function (c, n, v, z) { return (z ? '<button class="li" data-a="moadj" data-v="' + z + '"' : '<div class="li"') + ' style="--c:' + c + '"><i class="dot"></i><span>' + n + (z && S.lag[z] ? '<small>Faltan por pasar ' + eur(S.lag[z]) + '</small>' : '') + '</span><b class="' + (v < 0 ? 'neg' : '') + '">' + eur(v) + '</b>' + (z ? '<em>›</em></button>' : '</div>'); };
    var rt = retained(MD()).reduce(function (x, m) { return x + m.c; }, 0), ck = MD().cfg.chk, mv = monthMoves(S), mt = ck && ck.d >= S.period.start ? '' : [[mv.ah, 'al ahorro'], [mv.iv, 'a inversión']].filter(function (x) { return S.cur.nom && x[0] > 0; }).map(function (x) { return eur(x[0]) + ' ' + x[1]; }).join(' y ');
    return '<div class="hero sm"><span>Total</span><b class="big">' + eur(S.total) + '</b></div><div class="sec">En el banco</div><div class="card">' + li('#4a9bff', 'Saldo disponible', S.site.t, 't') + li('#3ecf8e', 'Apartado Ahorro', S.site.ah, 'ah') + li('#b184ff', 'Apartado Inversión', S.site.iv, 'iv') + (rt ? li('#8f9b97', 'Retenido', rt) : '') + '<div class="li kqt"><span>Saldo actual<small>' + (rt ? 'Disponible + apartados + retenido' : 'Disponible + apartados') + '</small></span><b>' + eur(S.site.t + S.site.ah + S.site.iv + rt) + '</b></div></div>' +
      (ck ? '<div class="note' + (ck.ok ? '' : ' bad') + '">' + (ck.ok ? 'Igual que tu banco el ' + esc(shortDate(ck.d)) + ' ✓' : 'No cuadraba del todo con tu banco el ' + esc(shortDate(ck.d))) + '</div>' : '') + '<button class="btn primary block" data-a="kqopen">Actualizar con fotos</button><div class="sec">Encima</div><div class="card">' + li('#f5b93a', 'Efectivo', S.site.e, 'e') + '</div><div class="note">Toca cualquier cantidad para corregirla.</div>' +
      (mt ? '<div class="note">Este mes pasan del saldo disponible ' + mt + '. Aquí ya está contado; hazlo también en tu banco.</div>' : '') + '<div class="sec">Acumulado de otros meses</div><div class="card">' + li(MY.cat('ahorro').color, 'Ahorro', S.cur.ahIni || 0) + li(MY.cat('inversion').color, 'Inversión', S.cur.ivIni || 0) +
      (S.invTot > 0 ? li('#8f9b97', 'Invertido desde el inicio', S.invTot) : '') + '</div><div class="note">Lo que tenías al empezar este mes. Lo de este mes se suma al cerrarlo.</div>';
  }
  function viewEspera() {
    var P = cpSplit(), td = C.today(), ah = 0;
    P.desc.forEach(function (x) { ah += x.c || 0; });
    setTop('En espera', 'Cada compra madura ' + CP_DIAS + ' días');
    var h = '<div class="hero sm"><span>Te has ahorrado</span><b class="big">' + eur(ah) + '</b></div>';
    if (P.ya.length) h += '<div class="sec">Para decidir</div><div class="card">' + P.ya.map(function (x) {
      return '<div class="li"><span data-a="xcedit" data-id="' + esc(x.id) + '">' + esc(x.n) + (x.c != null ? '<small>' + eur(x.c) + '</small>' : '') + '</span><button class="rnd ok" data-a="xcbuy" data-id="' + esc(x.id) + '" aria-label="Comprar">✓</button><button class="rnd" data-a="xcwait" data-id="' + esc(x.id) + '" aria-label="Esperar 14 días más">↻</button><button class="rnd" data-a="xcno" data-id="' + esc(x.id) + '" aria-label="No lo compro">✕</button></div>';
    }).join('') + '</div><div class="note">✓ comprar · ↻ esperar 14 días más · ✕ no lo compro</div>';
    h += '<div class="sec">Madurando</div>' + (P.mad.length ? '<div class="card">' + P.mad.map(function (x) {
      var n = C.diffDays(td, cpReady(x));
      return '<button class="li" data-a="xcedit" data-id="' + esc(x.id) + '"><span>' + esc(x.n) + (x.c != null ? '<small>' + eur(x.c) + '</small>' : '') + '</span><b>' + (n === 1 ? '1 día' : n + ' días') + '</b></button>';
    }).join('') + '</div>' : '<div class="note">Nada madurando. Pulsa + para apuntar algo que quieras comprar.</div>');
    var hist = P.comp.concat(P.desc).sort(function (a, b) { return (b.at || '') < (a.at || '') ? -1 : 1; }).slice(0, 30);
    if (hist.length) h += '<button class="sec fold" data-a="cpfold">Cerradas · ' + hist.length + '<em>' + (ui.dec ? '⌄' : '›') + '</em></button>' + (ui.dec ? '<div class="card">' + hist.map(function (x) {
      return '<button class="li" data-a="xcedit" data-id="' + esc(x.id) + '"><span>' + esc(x.n) + '<small>' + (x.st === 'comp' ? 'Comprada' : 'No comprada') + (x.at ? ' · ' + esc(dayWordAbs(x.at)) : '') + '</small></span><b>' + (x.c != null ? eur(x.c) : '') + '</b></button>';
    }).join('') + '</div>' : '');
    return h;
  }
  function cpNew() {
    openSheet(B.head('Compra en espera', '<button class="tks" data-a="xcadd">Añadir</button>') + '<input id="xc-n" placeholder="¿Qué quieres comprar?" autocomplete="off" enterkeyhint="next"><div class="lbl">Precio</div><input id="xc-c" placeholder="Opcional" inputmode="decimal" autocomplete="off">');
    setTimeout(function () { var e = $('xc-n'); if (e) e.focus(); }, 250);
  }
  var IC = { mes: '<path d="M4 12a8 8 0 1 0 8-8v8z"/>', mov: '<path d="M4 8h15l-4-4M20 16H5l4 4"/>', sit: '<path d="M3 7h18v12H3zM3 11h18M16 15h2"/>', esp: '<path d="M7 3h10M7 21h10M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9"/>' };
  var TABS = [['mes', 'Mes', viewMes], ['mov', 'Gastos', viewGastos], ['sit', 'Cuentas', viewCuentas], ['esp', 'En espera', viewEspera]];
  function render() {
    var lg = B.needLogin(), h;
    if (lg) { setTop('Dinero', ''); h = B.loginView(); } else h = TABS.filter(function (t) { return t[0] === ui.tab; })[0][2]();
    $('main').innerHTML = '<header><div><h1>' + top.t + '</h1><small>' + top.s + '</small></div>' + (lg ? '' : '<button class="gear" data-a="gear" aria-label="Ajustes">' + GEAR + '</button>') + '</header>' + h;
    $('nav').classList.toggle('hidden', lg);
    $('nav').innerHTML = '<div>' + TABS.map(function (t) { return '<button class="' + (t[0] === ui.tab ? 'on' : '') + '" data-a="tab" data-v="' + t[0] + '"><svg viewBox="0 0 24 24">' + IC[t[0]] + '</svg>' + t[1] + '</button>'; }).join('') + '</div><button class="plus" data-a="plus" aria-label="Añadir">+</button>';
  }
  function delMov(id) { // borra el movimiento y lo que cuelga de él; siempre se puede deshacer
    var M = MD(), bf = JSON.stringify(M.mov), n = backs(id).length;
    M.mov = M.mov.filter(function (y) { return y.id !== id && !(y.ref === id && y.cat === 'devolucion') && !(y.auto && y.g === id); });
    MY.heal(M, C.today()); save(); render();
    toast(n ? 'Borrado, con lo que te devolvieron' : 'Movimiento borrado', function () { MD().mov = JSON.parse(bf); save(); render(); });
  }
  // v6: deslizar un movimiento a la derecha lo borra (el borde izquierdo se deja para el gesto de volver del iPhone)
  var sw = null, swEnd = 0;
  function swMove(x) { sw.el.style.transform = x ? 'translateX(' + x + 'px)' : ''; sw.el.classList.toggle('go', x >= sw.lim); }
  function swBack(o) { o.el.classList.add('an'); o.el.classList.remove('go'); o.el.style.transform = ''; setTimeout(function () { o.el.classList.remove('an', 'sw'); }, 200); }
  document.addEventListener('touchstart', function (e) {
    if (sw) { if (sw.on) swBack(sw); sw = null; }
    var el = e.touches.length === 1 && e.target.closest('#main .mov'), t = e.touches[0];
    if (el && t.clientX > 24) sw = { el: el, id: el.dataset.id, x: t.clientX, y: t.clientY, dx: 0, lim: Math.min(150, el.offsetWidth * .38) };
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!sw) return;
    var t = e.touches[0], dx = t.clientX - sw.x, dy = Math.abs(t.clientY - sw.y);
    if (!sw.on) {
      if (dy > 10 || dx < -10) { sw = null; return; }
      if (dx < 10 || dx < dy * 1.5) return;
      sw.on = 1; sw.el.classList.add('sw');
    }
    if (e.cancelable) e.preventDefault();
    sw.dx = Math.max(0, dx); swMove(sw.dx);
  }, { passive: false });
  document.addEventListener('touchend', function () {
    var o = sw; sw = null; if (!o || !o.on) return;
    swEnd = Date.now();
    if (o.dx < o.lim) return swBack(o);
    o.el.classList.add('an'); o.el.style.transform = 'translateX(100%)';
    setTimeout(function () { if (byId(MD().mov, o.id)) delMov(o.id); }, 170);
  });
  document.addEventListener('touchcancel', function () { if (sw && sw.on) swBack(sw); sw = null; });
  function act(a, el) {
    var v = el.dataset.v, id = el.dataset.id;
    if (a === 'close') cap = null; // lo leído de una captura no se queda en ningún sitio
    if (B.act(a)) return;
    if (a.slice(0, 2) === 'kq' && capAct(a, el)) return;
    if (flowAct(a, el)) return;
    if (a.slice(0, 2) === 'xc' && compAct(a, el)) return;
    switch (a) {
      case 'tab': ui.tab = v; render(); $('main').scrollTop = 0; break;
      case 'seg': ui.seg = v; render(); break;
      case 'plus': if (ui.tab === 'esp') cpNew(); else openFlow(); break;
      case 'cpfold': ui.dec = !ui.dec; render(); break;
      case 'moedit': openMov(id); break;
      case 'moquick': var q = quicks(MD())[+v]; if (q) openFlow({ k: 'gasto', cat: q.cat, acc: q.acc, sub: q.sub, txt: q.txt }); break;
      case 'mokind': moRead(); if (mf.kind !== v) { mf.kind = v; mf.cat = KINDS[v][0]; mf.sub = ''; if (v === 'gasto') mf.cat = ui.gLastCat || 'libres'; } drawMov(); break;
      case 'mocat': moRead(); if (mf.cat !== v) { mf.cat = v; mf.sub = ''; } drawMov(); break;
      case 'mosub': moRead(); mf.sub = mf.sub === v ? '' : v; drawMov(); break;
      case 'mosubnew': moRead(); var n = subEdit('add', mf.cat); if (n) mf.sub = n; drawMov(); break;
      case 'moacc': moRead(); mf.acc = v; drawMov(); break;
      case 'mob': moRead(); mf.b = v; drawMov(); break;
      case 'mode': moRead(); if (mf.a === v) mf.a = mf.de; mf.de = v; drawMov(); break;
      case 'moa': moRead(); if (mf.de === v) mf.de = mf.a; mf.a = v; drawMov(); break;
      case 'mosave': saveMov(); break;
      case 'model':
        if (!confirm(backs(mf.id).length ? '¿Borrar este gasto y lo que te devolvieron de él?' : '¿Borrar este movimiento?')) break;
        var dl = mf.id; closeSheet(); delMov(dl); break;
      case 'mo-owe': openDebt(mf.id); break;
      case 'debts': openDebts(); break;
      case 'dbedit': openDebt(id); break;
      case 'dbset': setDebt(v); break;
      case 'dbpaid': openFlow({ k: 'ingreso', in: 'devuelve', ref: id, c0: owed(byId(MD().mov, id)) }); break;
      case 'moback': openFlow({ k: 'ingreso', in: 'devuelve', ref: mf.id }); break;
      case 'mobackdel': moRead(); var M2 = MD(); M2.mov = M2.mov.filter(function (y) { return y.id !== id; }); MY.heal(M2, C.today()); save(); drawMov(); render(); break;
      case 'mocover': coverBag(v); break;
      case 'moadj': openFix(v); break;
      case 'fxgo': fixGo(); break;
      case 'fxdo': fixDo(v, el.dataset.k, el.dataset.s); break;
      case 'moset': openMset(); break;
      case 'mosetgo': saveMset(); break;
      case 'mosubadd': if (subEdit('add', v)) openMset(); break;
      case 'mosubdel': subEdit('del', v, +id); openMset(); break;
      case 'moreset': moZero(); break;
      case 'mozero': moZero(true); break;
      case 'moback0': moUnzero(); break;
      case 'mohistp': openHistP(v); break;
    }
  }
  var GEAR = '<svg viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>';
  document.addEventListener('click', function (e) { if (Date.now() - swEnd < 350 && e.target.closest('.mov')) return; var b = e.target.closest('[data-a]'); if (b) act(b.dataset.a, b); });
  document.addEventListener('input', function (e) {
    var i = e.target.id || '';
    if (i === 'mo-c') moPreview(); else if (i.slice(0, 3) === 'ms-') msPreview();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return; var i = e.target.id;
    if (i === 'fx-c') { e.preventDefault(); fixGo(); return; }
    if (i === 'fl-c' || i === 'fl-t') { e.preventDefault(); flAmount(); return; }
    if (i === 'xc-n') { e.preventDefault(); $('xc-c').focus(); } else if (i === 'xc-c') act('xcadd', e.target); else if (i === 'lg-p') act('lgin', e.target); else if (i === 'mo-txt') e.target.blur();
  });
  B.start({
    id: 'dinero', name: 'Dinero', ver: 6,
    empty: function () { return { money: MY.blank(), compras: [] }; },
    valid: function (d) { return !!(d && d.money && typeof d.money === 'object' && Array.isArray(d.money.mov) && Array.isArray(d.compras)); },
    has: function (d) { return !!(d && ((d.money && (d.money.cfg || d.money.mov.length)) || d.compras.length)); },
    take: function (o) { return { money: o.money && Array.isArray(o.money.mov) ? o.money : MY.blank(), compras: Array.isArray(o.compras) ? o.compras : [] }; },
    get: function () { return D; }, set: function (d) { D = d; }, render: render,
    settings: function () { return '<div class="card"><button class="li" data-a="moset"><span>Reparto, día de cobro y subcategorías</span><em>›</em></button><button class="li" data-a="kqopen"><span>Fotos del banco</span><em>›</em></button><button class="li" data-a="moreset"><span>Empezar de cero</span><em>›</em></button>' + (moOld() ? '<button class="li" data-a="moback0"><span>Recuperar lo de antes<small>Como estaba el ' + esc(shortDate(moOld().d)) + '</small></span></button>' : '') + '</div>'; }
  });
  $('capf').addEventListener('change', function () { var L = [].slice.call(this.files || []); this.value = ''; if (L.length) capPick(L); });
})();
