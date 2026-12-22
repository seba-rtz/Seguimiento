/* Dinero · app propia (antes, la sección Dinero de Tareas). Cálculos en money.js; fechas, hoja y cuenta en base.js; nube en sync.js.
   Datos: { money: { cfg, mov }, compras: [...] } */
(function () {
  'use strict';
  var C = Core, B = Base, $ = B.$, esc = B.esc, byId = B.byId, longDate = B.longDate, shortDate = B.shortDate, dayWordAbs = B.dayWordAbs, openSheet = B.openSheet, closeSheet = B.closeSheet, toast = B.toast;
  var D = null, ui = { tab: 'mes', seg: 'mov' };
  function save() { B.save(); }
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
  function movAmount(m) {
    var k = MY.cat(m.cat).kind;
    if (k === 'ingreso') return '<span class="mamt in">' + eur(m.c, true) + '</span>';
    if (k === 'mover') return '<span class="mamt tr">⇄ ' + eur(m.c) + '</span>';
    if (k === 'ajuste') return '<span class="mamt ' + (m.c >= 0 ? 'in' : '') + '">' + eur(m.c, true) + '</span>';
    return '<span class="mamt">' + eur(-m.c) + '</span>';
  }
  function movRow(m) {
    var ct = MY.cat(m.cat), meta = [];
    if (m.sub) meta.push(m.sub);
    if (ct.kind === 'mover') {
      if (m.cat === 'reasignar') meta.push((BAGN[m.de] || '') + ' → ' + (BAGN[m.a] || ''), 'entre bolsas');
      else { var en = MY.moveEnds(m); meta.push(siteN(en[0]) + ' → ' + siteN(en[1])); }
    } else meta.push(siteN(m.acc));
    if (m.cat === 'ajuste') meta.push('cargado a ' + (BAGN[m.to] || 'Ahorro').toLowerCase());
    else if (m.cat === 'devolucion') meta.unshift('Devolución a ' + (BAGN[m.b] || 'Libres de culpa').toLowerCase());
    else if (ct.kind !== 'mover' && (!m.sub || ct.kind !== 'gasto')) meta.unshift(ct.short);
    return '<div class="mov" style="--c:' + ct.color + '" data-a="moedit" data-id="' + esc(m.id) + '"><span class="bar"></span><div class="body"><div class="t">' +
      esc(m.txt || ct.name) + '</div><div class="m">' + esc(meta.join(' · ')) + '</div></div>' + movAmount(m) + '</div>';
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
  // v53: Ahorro en «Puedes gastar»: la barra empieza llena y en verde, y baja (amarilla y luego roja) según sacas dinero de él este mes
  function saveRow(S, cur) {
    var taken = Math.max(0, cur.gA + (cur.outA || 0)), total = S.ahorro + taken, left = S.ahorro;
    var pUsed = total > 0 ? Math.min(100, Math.round(100 * taken / total)) : (taken > 0 ? 100 : 0), pLeft = total > 0 ? Math.max(0, 100 - pUsed) : 0;
    return '<div class="bud" style="--c:' + MY.cat('ahorro').color + '"><div class="bh"><i></i><span>Ahorro</span><b class="' + (left < 0 ? 'neg' : '') + '">' + eur(left) + '</b></div>' +
      '<div class="qbar"><b style="width:' + pLeft + '%;background:' + (left < 0 ? '#ff5d5d' : lvlColor(pUsed, MY.cat('ahorro').color)) + '"></b></div>' +
      '<small>' + (taken ? 'Sacado este mes ' + eur(taken) + ' de ' + eur(total) : 'Sin tocar este mes') + '</small></div>';
  }
  // Resumen de un periodo (ingresos, gastos, reparto de la nómina y lo que pasó al ahorro)
  function perSummary(st, isCur, S) {
    var lines = [['Ingresos', st.nom + st.extra, 'in'], ['Gastos fijos', -st.gF], ['Libres', -st.gL], ['Invertido', -st.gI], ['Pagado con el ahorro', -st.gA]];
    if (st.adj) lines.push(['Ajustes', st.adj, st.adj > 0 ? 'in' : '']);
    var h = '<div class="card msum">' + lines.filter(function (x, i) { return i < 3 || x[1]; }).map(function (x) {
      return '<div class="mvrow"><span>' + x[0] + '</span><span class="' + (x[2] || '') + '">' + eur(x[1], x[2] === 'in') + '</span></div>';
    }).join('');
    if (st.nom) h += '<div class="note" style="margin:4px 0 0">Nómina ' + eur(st.nom) + ': ' + eur(st.asigF) + ' a fijos, ' + eur(st.asigL) + ' a libres, ' + eur(st.asigI) + ' a inversión y ' + eur(st.asigA) + ' al ahorro.</div>';
    var ts = isCur ? S.fijos + S.libres : st.toSave;
    return h + '<div class="mvrow mclose"><span>' + (isCur ? 'Si cerrara hoy, al ahorro' : 'Pasó al ahorro al cerrar') + '</span><span class="' + (ts < 0 ? 'neg' : 'pos') + '">' + eur(ts, true) + '</span></div></div>';
  }
  // Gasto por subcategoría de un periodo
  function perSubs(st) {
    var keys = Object.keys(st.subs), noSub = st.gF + st.gL - keys.reduce(function (a, k) { return a + st.subs[k]; }, 0);
    var rows = keys.map(function (k) { var p = k.split('|'); return { n: p[1], cat: p[0], c: st.subs[k] }; });
    if (noSub > 0) rows.push({ n: 'Sin subcategoría', cat: '', c: noSub });
    rows.sort(function (a, b) { return b.c - a.c; });
    var all = st.gF + st.gL;
    if (!rows.length || all <= 0) return '';
    return '<div class="card">' + rows.map(function (r) {
      var p = Math.round(100 * r.c / all), col = r.cat ? MY.cat(r.cat).color : '#8d8d96';
      return '<div class="frow" style="--c:' + col + '"><div class="ft"><i></i><span>' + esc(r.n) + '</span><b>' + eur(r.c) + '</b></div>' +
        '<div class="fl2"><span class="qbar"><b style="width:' + Math.max(p, 2) + '%"></b></span><small>' + p + ' %' + (r.cat ? ' · ' + MY.cat(r.cat).short : '') + '</small></div></div>';
    }).join('') + '</div>';
  }
  // Movimientos de un periodo, agrupados por día
  function perMoves(M, P, empty) {
    var td = C.today(), list = MY.movIn(M, P.start, P.end), h = '', lastD = '';
    if (!list.length) return '<div class="empty">' + empty + '</div>';
    list.forEach(function (m) {
      if (m.date !== lastD) { h += '<div class="mday">' + (m.date === td ? 'Hoy' : m.date === C.addDays(td, -1) ? 'Ayer' : longDate(m.date)) + '</div>'; lastD = m.date; }
      h += movRow(m);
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
        if (MY.cfgOf(MD()) && confirm('¿Apuntar el gasto en Dinero ahora?')) openMov(null, { txt: x.n, c: x.c != null ? MY.plain(x.c) : '' });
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

  // Formulario de movimiento: Gasto · Ingreso · Mover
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
      if (mf.cat === 'extra') h += '<div class="note">Va entero a la bolsa Ahorro.</div>';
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
    if (mf.kind === 'mover' && mf.de === mf.a) { msg.textContent = 'Elige un origen y un destino distintos.'; return; }
    var m = mf.id ? byId(M.mov, mf.id) : null;
    if (!m) { m = { id: C.uid(), at: Date.now() }; M.mov.push(m); }
    var wasNom = m.cat === 'nomina';
    ['sub', 'sp', 'b', 'de', 'a', 'acc'].forEach(function (k) { if (k !== 'sp' || mf.cat !== 'nomina') delete m[k]; });
    m.date = mf.date; m.cat = mf.cat; m.c = c; m.txt = String(mf.txt || '').trim().slice(0, 80);
    if (mf.kind === 'mover') { m.de = mf.de; m.a = mf.a; } else m.acc = mf.acc;
    if ((mf.cat === 'fijos' || mf.cat === 'libres') && mf.sub) m.sub = mf.sub;
    if (mf.cat === 'devolucion') m.b = mf.b;
    if (mf.cat === 'nomina') { if (!wasNom || !m.sp) m.sp = JSON.parse(JSON.stringify(cf.split)); }
    if (mf.kind === 'gasto') ui.gLastCat = mf.cat;
    if (mf.kind !== 'mover') ui.gLastAcc = m.acc;
    save(); closeSheet(); mf = null; render();
  }
  // «Hecho» en un aviso de apartado: apunta el traspaso por la diferencia (tarjeta ↔ apartado)
  function movePending(x) {
    var M = MD(), S = MY.calc(M, C.today()); if (!S) return;
    var d = x === 'iv' ? S.pendIv : S.pendAh; if (!d) return;
    var n = x === 'iv' ? 'Apartado Inversión' : 'Apartado Ahorro';
    if (!confirm(d > 0 ? '¿Has pasado ' + MY.eur(d) + ' de la tarjeta a ' + n + '? Se apunta el movimiento.' : '¿Has pasado ' + MY.eur(-d) + ' de ' + n + ' a la tarjeta? Se apunta el movimiento.')) return;
    M.mov.push({ id: C.uid(), at: Date.now(), date: C.today(), cat: 'mover', c: Math.abs(d), de: d > 0 ? 't' : x, a: d > 0 ? x : 't', txt: d > 0 ? 'A ' + n : 'Desde ' + n });
    save(); render();
  }
  // «Tapar con Ahorro»: una bolsa del mes en negativo se completa con la bolsa Ahorro
  function coverBag(b) {
    var M = MD(), S = MY.calc(M, C.today()); if (!S || !(S.bag[b] < 0)) return;
    M.mov.push({ id: C.uid(), at: Date.now(), date: C.today(), cat: 'reasignar', c: -S.bag[b], de: 'ahorro', a: b, txt: 'Tapar ' + BAGN[b].toLowerCase() + ' con ahorro' });
    save(); render();
  }

  // Cuadrar con el banco: escribe lo que tienes de verdad y la app crea el ajuste
  function openAdj() {
    var S = MY.calc(MD(), C.today()); if (!S) return openMset();
    ui.gAdjTo = ui.gAdjTo || 'libres';
    openSheet('<h2>Cuadrar con el banco</h2><div class="note" style="margin:-6px 0 12px">Escribe lo que hay de verdad en cada sitio. Si no coincide con la app, se apunta un ajuste por la diferencia. Si sabes qué gasto se te olvidó, mejor apúntalo como un gasto normal.</div>' +
      '<div class="row"><div style="flex:1"><div class="lbl">Tarjeta</div><input id="ad-t" inputmode="decimal" placeholder="' + MY.plain(S.site.t) + '"></div>' +
      '<div style="flex:1"><div class="lbl">Efectivo</div><input id="ad-e" inputmode="decimal" placeholder="' + MY.plain(S.site.e) + '"></div></div>' +
      '<div class="row"><div style="flex:1"><div class="lbl">Apartado Ahorro</div><input id="ad-ah" inputmode="decimal" placeholder="' + MY.plain(S.site.ah) + '"></div>' +
      '<div style="flex:1"><div class="lbl">Apartado Inversión</div><input id="ad-iv" inputmode="decimal" placeholder="' + MY.plain(S.site.iv) + '"></div></div>' +
      '<div class="note">Gris = lo que dice la app. Deja vacío lo que ya cuadra.</div>' +
      '<div class="lbl">Si falta o sobra en tarjeta o efectivo, ¿de qué bolsa?</div><div class="chips" id="ad-to">' + [['libres', 'Libres'], ['fijos', 'Fijos'], ['ahorro', 'Ahorro']].map(function (o) {
        return '<button class="chip ' + (ui.gAdjTo === o[0] ? 'on' : '') + '" data-a="moadjto" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>' +
      '<div class="note">Lo de los apartados va a su bolsa (Ahorro o Inversión).</div>' +
      '<div class="note" id="ad-prev"></div>' +
      '<div class="actions"><button class="btn primary" data-a="moadjgo">Cuadrar</button><button class="btn" data-a="close">Cancelar</button></div>');
    adjPreview();
  }
  function adjList() {
    var S = MY.calc(MD(), C.today()), real = {}, err = false;
    MY.SITES.forEach(function (x) { var v = $('ad-' + x.id).value.trim(); real[x.id] = v ? MY.toCents(v) : null; if (v && isNaN(real[x.id])) err = true; });
    if (err) return { err: 'Revisa los importes (por ejemplo 1.073,05).' };
    return { list: MY.adjustFor(S, real) };
  }
  function adjBag(acc) { return acc === 'ah' ? 'ahorro' : acc === 'iv' ? 'inversion' : ui.gAdjTo; }
  function adjPreview() {
    var el = $('ad-prev'); if (!el) return;
    var r = adjList();
    if (r.err) { el.textContent = r.err; return; }
    if (!r.list.length) { el.textContent = 'Todo cuadra: no hace falta ningún ajuste.'; return; }
    el.textContent = r.list.map(function (x) { return siteN(x.acc) + ': ' + eur(x.c, true) + (x.c < 0 ? ' (falta)' : ' (sobra)') + ', a ' + BAGN[adjBag(x.acc)].toLowerCase(); }).join(' · ') + '.';
  }
  function saveAdj() {
    var r = adjList();
    if (r.err) return;
    if (!r.list.length) { closeSheet(); return; }
    var M = MD(), td = C.today(), now = Date.now();
    r.list.forEach(function (x, i) { M.mov.push({ id: C.uid(), at: now + i, date: td, cat: 'ajuste', c: x.c, acc: x.acc, to: adjBag(x.acc), txt: 'Ajuste para cuadrar con el banco' }); });
    save(); closeSheet(); render();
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
      '<div class="note" id="ms-ssum"></div>';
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
    M.cfg = { start: start, day: nday || 5, split: sp, init: init, subs: old.subs || JSON.parse(JSON.stringify(MY.SUBS)) };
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
    setTop('Dinero', 'Del ' + perName(S.period).replace(' – ', ' al ') + ' · ' + (left === 0 ? 'cierra hoy' : left === 1 ? 'cierra mañana' : 'cierra en ' + left + ' días'));
    h += '<div class="hero"><span>Puedes gastar</span><b class="big' + (S.fijos + S.libres < 0 ? ' neg' : '') + '">' + eur(S.fijos + S.libres) + '</b><small>entre fijos y libres</small></div>';
    // Solo sale cuando hay alguna compra que ya ha madurado (pedido por el usuario)
    if (n) h += '<div class="card"><button class="li" data-a="tab" data-v="esp"><i class="dotg"></i><span>Compras para decidir</span><b>' + n + '</b><em>›</em></button></div>';
    [['fijos', S.fijos], ['libres', S.libres]].forEach(function (x) {
      if (x[1] < 0) h += '<div class="mwarn"><span>' + BAGN[x[0]] + ' en negativo: ' + eur(x[1]) + '</span><button data-a="mocover" data-v="' + x[0] + '">Tapar con Ahorro</button></div>';
    });
    [['ah', S.pendAh, 'Apartado Ahorro'], ['iv', S.pendIv, 'Apartado Inversión']].forEach(function (x) {
      if (x[1] > 0) h += '<div class="mwarn"><span>Pasa ' + eur(x[1]) + ' de la tarjeta a ' + x[2] + '</span><button data-a="mopend" data-v="' + x[0] + '">Hecho</button></div>';
    });
    h += '<div class="sec">Tus bolsas</div><div class="card">' + budRow('Fijos', MY.cat('fijos').color, S.fijos, cur.fIni + cur.asigF, cur.gF) + budRow('Libres', MY.cat('libres').color, S.libres, cur.lIni + cur.asigL, cur.gL) +
      budRow('Por invertir', MY.cat('inversion').color, S.inversion, (cur.ivIni || 0) + cur.asigI, cur.gI).replace('Gastado ', 'Invertido ') + saveRow(S, cur) + '</div>';
    var q = quicks(M);
    if (q.length) h += '<div class="sec">Repetir un gasto</div><div class="chips">' + q.map(function (x, i) { return '<button class="chip" data-a="moquick" data-v="' + i + '">' + esc(x.txt) + '</button>'; }).join('') + '</div>';
    return h;
  }
  function viewGastos() {
    var M = MD(), S = MY.calc(M, C.today());
    if (!S) return viewMes();
    var n = MY.movIn(M, S.period.start, S.period.end).length;
    setTop('Gastos', n === 1 ? '1 movimiento este mes' : n + ' movimientos este mes');
    var h = '<div class="seg">' + [['mov', 'Movimientos'], ['que', 'En qué se va'], ['mes', 'Meses']].map(function (o) { return '<button class="' + (ui.seg === o[0] ? 'on' : '') + '" data-a="seg" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>';
    if (ui.seg === 'mov') return h + perMoves(M, S.period, 'Aún no hay movimientos este mes. Pulsa + para apuntar uno.');
    if (ui.seg === 'que') return h + (perSubs(S.cur) || '<div class="empty">Aún no hay gastos este mes.</div>') + '<div class="sec">Resumen del mes</div>' + perSummary(S.cur, true, S);
    if (!S.hist.length) return h + '<div class="empty">Aún no hay ningún mes cerrado. El primero se cierra el ' + esc(longDate(C.addDays(S.period.end, 1))) + '.</div>';
    return h + '<div class="card">' + S.hist.slice().reverse().map(function (st) {
      return '<button class="li" data-a="mohistp" data-v="' + st.start + '"><span>' + perName(st) + '<small>Ingresos ' + eur(st.nom + st.extra) + ' · gastos ' + eur(st.gF + st.gL + st.gI + st.gA) + '</small></span><b class="' + (st.toSave < 0 ? 'neg' : 'pos') + '">' + eur(st.toSave, true) + '<small>al ahorro</small></b><em>›</em></button>';
    }).join('') + '</div>';
  }
  function viewCuentas() {
    var S = MY.calc(MD(), C.today());
    if (!S) return viewMes();
    setTop('Cuentas', 'Dónde está tu dinero');
    var li = function (c, n, v) { return '<div class="li" style="--c:' + c + '"><i class="dot"></i><span>' + n + '</span><b class="' + (v < 0 ? 'neg' : '') + '">' + eur(v) + '</b></div>'; };
    return '<div class="hero sm"><span>Total</span><b class="big">' + eur(S.total) + '</b></div><div class="card">' + MY.SITES.map(function (x) { return li(x.color, x.name, S.site[x.id]); }).join('') + '</div>' +
      '<button class="btn block" data-a="moadj">Cuadrar con el banco</button><div class="sec">Acumulado de otros meses</div><div class="card">' + li(MY.cat('ahorro').color, 'Ahorro', S.cur.ahIni || 0) + li(MY.cat('inversion').color, 'Inversión', S.cur.ivIni || 0) +
      (S.invTot ? li('#8f9b97', 'Invertido desde el inicio', S.invTot) : '') + '</div><div class="note">Lo que tenías al empezar este mes. Lo de este mes se suma al cerrarlo.</div>';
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
  function act(a, el) {
    var v = el.dataset.v, id = el.dataset.id;
    if (B.act(a)) return;
    if (a.slice(0, 2) === 'xc' && compAct(a, el)) return;
    switch (a) {
      case 'tab': ui.tab = v; render(); $('main').scrollTop = 0; break;
      case 'seg': ui.seg = v; render(); break;
      case 'plus': if (ui.tab === 'esp') cpNew(); else openMov(); break;
      case 'cpfold': ui.dec = !ui.dec; render(); break;
      case 'moedit': openMov(id); break;
      case 'moquick': var q = quicks(MD())[+v]; if (q) openMov(null, q); break;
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
        if (!confirm('¿Borrar este movimiento?')) break;
        var M = MD(), x = byId(M.mov, mf.id); M.mov = M.mov.filter(function (y) { return y !== x; }); save(); closeSheet(); render();
        toast('Movimiento borrado', function () { MD().mov.push(x); save(); render(); }); break;
      case 'mocover': coverBag(v); break;
      case 'mopend': movePending(v); break;
      case 'moadj': openAdj(); break;
      case 'moadjto': ui.gAdjTo = v; [].forEach.call(document.querySelectorAll('#ad-to .chip'), function (b) { b.classList.toggle('on', b.dataset.v === v); }); adjPreview(); break;
      case 'moadjgo': saveAdj(); break;
      case 'moset': openMset(); break;
      case 'mosetgo': saveMset(); break;
      case 'mosubadd': if (subEdit('add', v)) openMset(); break;
      case 'mosubdel': subEdit('del', v, +id); openMset(); break;
      case 'moreset': if (confirm('¿Borrar TODOS los movimientos y empezar de cero? No se puede deshacer.')) { D.money = MY.blank(); save(); closeSheet(); render(); } break;
      case 'mohistp': openHistP(v); break;
    }
  }
  var GEAR = '<svg viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>';
  document.addEventListener('click', function (e) { var b = e.target.closest('[data-a]'); if (b) act(b.dataset.a, b); });
  document.addEventListener('input', function (e) {
    var i = e.target.id || '';
    if (i === 'mo-c') moPreview(); else if (i.slice(0, 3) === 'ad-') adjPreview(); else if (i.slice(0, 3) === 'ms-') msPreview();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return; var i = e.target.id;
    if (i === 'xc-n') { e.preventDefault(); $('xc-c').focus(); } else if (i === 'xc-c') act('xcadd', e.target); else if (i === 'lg-p') act('lgin', e.target); else if (i === 'mo-txt') e.target.blur();
  });
  B.start({
    id: 'dinero', name: 'Dinero', ver: 1,
    empty: function () { return { money: MY.blank(), compras: [] }; },
    valid: function (d) { return !!(d && d.money && typeof d.money === 'object' && Array.isArray(d.money.mov) && Array.isArray(d.compras)); },
    has: function (d) { return !!(d && ((d.money && (d.money.cfg || d.money.mov.length)) || d.compras.length)); },
    take: function (o) { return { money: o.money && Array.isArray(o.money.mov) ? o.money : MY.blank(), compras: Array.isArray(o.compras) ? o.compras : [] }; },
    get: function () { return D; }, set: function (d) { D = d; }, render: render,
    settings: function () { return '<div class="card"><button class="li" data-a="moset"><span>Reparto, día de cobro y subcategorías</span><em>›</em></button><button class="li" data-a="moadj"><span>Cuadrar con el banco</span><em>›</em></button></div>'; }
  });
})();
