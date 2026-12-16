/* Seguimiento · interfaz. Índice:
   1. Estado y utilidades · 2. Pintar la pantalla y hoja inferior · 3. Listas de tareas y subcategorías
   4. Formulario de tarea, notas y mover · 5. Objetivos e ideas
   6. Ajustes (cuenta, calendarios, avisos, zonas, copia, personalización, bienvenida) · 7. Enfoque · 8. Gestor
   9. Eventos y arranque · 10. Entreno (antes de la 9). La lógica sin pantalla está en core.js (tareas y fechas), money.js (dinero) y sync.js (nube). */
(function () {
  'use strict';
  /* ============ 1. ESTADO Y UTILIDADES ============ */
  var C = Core;
  var D = C.load(localStorage);
  C.applyPrefs(D); // v48: ámbitos de esta persona
  var MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  var DIAS = ['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];
  var DL = ['L','M','X','J','V','S','D'];
  var $ = function (id) { return document.getElementById(id); };

  var ui = {
    gopen: {}, view: 'hoy', scope: C.SCOPES[0].id, calSel: C.today(), calMonth: C.today().slice(0, 7),
    weekOff: 0, quarter: C.quarterOf(C.today()), lastScope: C.scopeIndex('tareas') >= 0 ? 'tareas' : C.SCOPES[0].id, tlScroll: true // v45: al abrir la app en «Horario», ir a la hora actual
  };
  var form = null; // estado del formulario abierto
  var saveWarned = false;
  function save() {
    if (!C.save(localStorage, D) && !saveWarned) {
      saveWarned = true;
      alert('No se han podido guardar los cambios en este dispositivo (almacenamiento lleno o bloqueado). Haz una copia de seguridad desde «Más» y libera espacio.');
    }
    if (window.Sync) Sync.changed();
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]; }); }
  function dayWordAbs(s) { var d = C.parse(s); return DIAS[C.weekday(d)].slice(0, 3) + ' ' + d.getDate() + ' ' + MESES[d.getMonth()].slice(0, 3); }
  function longDate(s) { var d = C.parse(s); return DIAS[C.weekday(d)] + ' ' + d.getDate() + ' de ' + MESES[d.getMonth()]; }
  function byId(L, id) { for (var i = 0; L && i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
  function findTask(id) { return byId(D.tasks, id) || undefined; }
  function goalById(id) { return byId(D.goals, id); }
  function inboxTasks() { return D.tasks.filter(function (t) { return !t.deleted && !t.date && !C.getState(t); }); } // Ideas › Activas: tareas sin fecha y sin hacer
  /* v60: Ideas. Cada idea: { id, title, created, scope?, sub?, st: 'rev' (por revisar) | 'fut' (futuro) | 'desc' (descartada), at: día en que entró en ese estado,
     h y until (futuro: meses y día en que vuelve sola a «Por revisar»; until '' = más de un año, no vuelve) }. Al pasarla a «Activa» se convierte en una tarea sin fecha.
     No se escribe nada solo: una idea de futuro cuyo día ya llegó se MUESTRA en «Por revisar» hasta que la toques. */
  var IDEA_V60 = '2026-12-04';
  var IDEA_H = [[1, 'Dentro de 1 mes'], [3, 'Dentro de 3 meses'], [6, 'Dentro de 6 meses'], [12, 'Dentro de 1 año'], [0, 'Más de un año']];
  function ideasAll() { return D.ideas || (D.ideas = []); }
  function ideaDue(x) { return x.st === 'fut' && !!x.until && x.until <= C.today(); }
  function ideaRev(x) { return x.st === 'rev' || ideaDue(x); }
  function ideaEntry(x) { return x.st === 'fut' ? x.until : (x.at || IDEA_V60); }
  function ideasRev() { return ideasAll().filter(ideaRev); }
  // Icono en rojo: hay ideas por revisar y la más antigua lleva más de 7 días esperando (= hace más de 7 días que no dejas «Por revisar» vacío)
  function ideasLate() {
    var r = ideasRev(); if (!r.length) return false;
    var old = r.map(ideaEntry).sort()[0];
    return C.addDays(old, 7) < C.today();
  }
  function addMonths(s, n) { var d = C.parse(s), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); var last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(day, last)); return C.fmt(d); }
  // Fechas y horas en texto
  function hm(m) { return C.pad(Math.floor(m / 60)) + ':' + C.pad(m % 60); }
  function mins(s) { var p = s.split(':'); return +p[0] * 60 + +p[1]; }
  function shortDate(s) {
    var d = C.parse(s);
    return d.getDate() + ' ' + MESES[d.getMonth()].slice(0, 3) + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : '');
  }
  // v72 (pedido por el usuario): «cuatrimestres» = los 4 periodos de 3 meses del calendario (ene–mar, abr–jun, jul–sep, oct–dic);
  // el primero empieza el día del inicio del registro (9 dic 2026) y acaba el 31 dic. q = '2026-Q4'.
  function triName(q) {
    var a = C.quarterStart(q), b = C.quarterEnd(q), rs = C.regStart(D), f = function (x) { var d = C.parse(x); return d.getDate() + ' ' + MCORTO[d.getMonth()]; };
    if (rs > a && rs <= b) a = rs;
    return q.slice(6) + 'º cuatrimestre ' + q.slice(0, 4) + ' · ' + f(a) + ' – ' + f(b);
  }
  function qName(q) { return q.slice(6) + 'º trimestre ' + q.slice(0, 4); }
  function dayWord(d) {
    var td = C.today();
    if (d === td) return 'Hoy';
    if (d === C.addDays(td, 1)) return 'Mañana';
    if (d === C.addDays(td, -1)) return 'Ayer';
    var x = C.parse(d);
    return DIAS[C.weekday(x)].slice(0, 3) + ', ' + x.getDate() + ' ' + MESES[x.getMonth()].slice(0, 3);
  }
  function nextMonday(from) { var d = C.addDays(from, 1); while (C.weekday(C.parse(d)) !== 0) d = C.addDays(d, 1); return d; }
  function plain(h) { var x = document.createElement('div'); x.innerHTML = h || ''; return x.textContent || ''; }

  /* ============ 2. PINTAR LA PANTALLA Y HOJA INFERIOR ============ */
  var VIEWS = { enfoque: viewFocus, hoy: viewHoy, buzon: viewBuzon, proximos: viewProximos, todo: viewTodo, ambito: viewAmbito,
    objetivos: viewObj, papelera: viewPapelera, mas: viewMas, gestor: viewGestor, entreno: viewEntreno, compras: viewCompras,
    progreso: viewProgreso, bandejas: viewBandejas, recetas: viewRecetas };
  /* v73 (rediseño unificado, pedido por el usuario el 10 dic): 4 pestañas fijas abajo (Hoy · Progreso · Dinero · Salud), sin menú ☰.
     El resto de pantallas se abren «encima» de una pestaña: ui.stack guarda de dónde vienes y «‹» arriba a la izquierda vuelve. */
  var TABS = ['hoy', 'progreso', 'gestor', 'entreno'];
  var TABN = { hoy: 'Hoy', progreso: 'Progreso', gestor: 'Dinero', entreno: 'Salud' };
  var VIEWN = { hoy: 'Hoy', progreso: 'Progreso', gestor: 'Dinero', entreno: 'Salud', bandejas: 'Bandejas', buzon: 'Ideas', compras: 'Compras', mas: 'Ajustes',
    enfoque: 'Enfoque', proximos: 'Próximos 7 días', todo: 'Todo', ambito: 'Ámbito', papelera: 'Papelera', recetas: 'Recetas' };
  function tabOf(v) { if (TABS.indexOf(v) >= 0) return v; var st = ui.stack || []; return st.length ? tabOf(st[0]) : 'hoy'; }

  function setTop(t, s) { $('title').textContent = t; $('title').classList.remove('pick'); $('subtitle').textContent = s || ''; }
  // Botones de arriba a la derecha: Agrupar y ordenar (en las listas) y acceso directo al Buzón
  var VS_VIEW = { hoy: 'hoy', proximos: 'proximos', todo: 'todo', buzon: 'buzon', ambito: 'ambito' };
  var P_BULB = 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z';
  var IC_BULB = '<svg viewBox="0 0 24 24"><path d="' + P_BULB + '"/></svg>';
  var IC_SORT = '<svg viewBox="0 0 24 24"><path d="M4 6h16M7 12h10M10 18h4"/></svg>';
  function topActions() {
    var v = ui.view, h = '', k = VS_VIEW[v];
    if (k && v !== 'hoy') h += '<button class="tb" data-a="vsopen" data-v="' + k + '" aria-label="Agrupar y ordenar">' + IC_SORT + '</button>'; // v73: en Hoy está en «Hoy ▾»
    if (TABS.indexOf(v) >= 0) { // v73: en las 4 pestañas, bandeja (Ideas y Compras en espera) y Ajustes
      var n = trayCount();
      h += '<button class="tb trayb" data-a="nav" data-view="bandejas" aria-label="Bandejas">' + IC_TRAY + (n ? '<span class="tbd' + (trayLate() ? ' red' : '') + '">' + n + '</span>' : '') + '</button>' +
        '<button class="tb" data-a="nav" data-view="mas" aria-label="Ajustes">' + IC_GEAR + '</button>';
    }
    return h;
  }
  var IC_TRAY = '<svg viewBox="0 0 24 24"><path d="M4 13h4l1.5 3h5l1.5-3h4"/><path d="M5.5 5h13L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5z"/></svg>';
  var IC_GEAR = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
  /* v73: bandejas = Ideas (por revisar) y Compras en espera (para decidir). Mismo sitio, misma fila y misma pantalla. */
  function trayCount() { return ideasRev().length + (secOn('gestor') ? cpSplit().ya.length : 0); }
  function trayLate() { return ideasLate() || (secOn('gestor') && cpSplit().ya.length > 0); }
  function trayRow(k) {
    var n, sub, red;
    if (k === 'ideas') { n = ideasRev().length; sub = n === 1 ? '1 por revisar' : n + ' por revisar'; red = ideasLate(); }
    else { var P = cpSplit(); n = P.ya.length; sub = (n ? n + ' para decidir · ' : '') + (P.mad.length === 1 ? '1 madurando' : P.mad.length + ' madurando'); red = n > 0; }
    return '<button class="tray" data-a="nav" data-view="' + (k === 'ideas' ? 'buzon' : 'compras') + '"><span class="tric">' + IC_TRAY + '</span><span class="trtx"><b>' + (k === 'ideas' ? 'Ideas' : 'Compras en espera') + '</b><small>' + sub + '</small></span>' +
      (n ? '<span class="trpill' + (red ? ' red' : '') + '">' + n + '</span>' : '') + '<span class="trch">›</span></button>';
  }
  function viewBandejas() {
    setTop('Bandejas', 'Lo que tienes pendiente de decidir');
    return trayRow('ideas') + (secOn('gestor') ? trayRow('compras') : '');
  }
  /* v73: la tarjeta resumen común (etiqueta · dato grande · barra por partes · botones). La usan Hoy, Salud y las bandejas. */
  function sumCard(o) {
    return '<div class="card sum">' + (o.lb ? '<div class="slb"><span>' + o.lb + '</span>' + (o.rt ? '<span>' + o.rt + '</span>' : '') + '</div>' : '') +
      '<div class="sbig">' + o.big + (o.small ? '<small>' + o.small + '</small>' : '') + '</div>' + (o.sub ? '<div class="ssub">' + o.sub + '</div>' : '') +
      (o.bar ? '<div class="sbar">' + o.bar.map(function (b) {
        return '<button class="sg2' + (b.cls ? ' ' + b.cls : '') + '" style="--c:' + b.c + '"' + (b.a ? ' data-a="' + b.a + '" data-v="' + esc(b.v) + '"' : ' tabindex="-1"') + '><span class="str"><i style="width:' + Math.round(Math.max(0, Math.min(1, b.f)) * 100) + '%"></i></span><span class="snm">' + esc(b.n) + '</span><span class="svl">' + b.vl + '</span></button>';
      }).join('') + '</div>' : '') + (o.acts ? '<div class="sacts">' + o.acts + '</div>' : '') + '</div>';
  }
  var lastHtml = '', lastView = '';
  function render(force) {
    if (force) lastHtml = '';
    if ((NAVV[ui.view] && !secOn(ui.view)) || (ui.view === 'progreso' && !secOn('objetivos'))) ui.view = 'hoy'; // v48: sección apagada en Personalización
    var html = VIEWS[ui.view]();
    // Si nada ha cambiado no se vuelve a pintar (más fluido y no se pierde la posición)
    if (html !== lastHtml || ui.view !== lastView || !$('main').firstChild) { $('main').innerHTML = html; lastHtml = html; lastView = ui.view; }
    var ta = topActions(), tr = $('topR');
    if (tr && tr.innerHTML !== ta) tr.innerHTML = ta;
    var on = tabOf(ui.view);
    [].forEach.call(document.querySelectorAll('#nav button'), function (b) { b.classList.toggle('on', b.dataset.view === on); });
    $('fab').classList.toggle('hidden', ui.view === 'mas' || ui.view === 'papelera' || ui.view === 'enfoque' || (ui.view === 'entreno' && !(ui.salud === 'food')) || !!(D.gym && D.gym.cur && ui.view === 'entreno'));
    var bb = $('backBtn'), st = ui.stack || [], prev = st[st.length - 1];
    if (bb) { var showB = TABS.indexOf(ui.view) < 0 && !!prev; bb.classList.toggle('hidden', !showB); if (showB) bb.lastChild.textContent = VIEWN[prev] || 'Atrás'; }
    drawFbar();
    if ((ui.view === 'enfoque' && D.focus && D.focus.run && !D.focus.run.pz) || (ui.view === 'entreno' && D.gym && D.gym.cur)) wake(true); else wake(false); // v63: también durante un entreno
    ensureG();
    planAvisos();
    var ms = document.querySelector('#main .mstrip'), mo = ms && ms.querySelector('.on'); // v69: la tira de meses se coloca con el mes elegido en el centro
    if (mo) ms.scrollLeft = mo.offsetLeft - (ms.clientWidth - mo.offsetWidth) / 2;
    var tl = $('tl');
    if (tl && ui.tlScroll) { ui.tlScroll = false; var sm = $('main'); sm.scrollTop = Math.max(0, tl.getBoundingClientRect().top - sm.getBoundingClientRect().top + sm.scrollTop + ui.tlFocus / 60 * HH - 330); }
  }
  function go(v, back) {
    if (v === 'objetivos') { v = 'progreso'; ui.prog = 'metas'; }
    if (!back) {
      if (TABS.indexOf(v) >= 0) ui.stack = [];
      else if (v !== ui.view) { ui.stack = (ui.stack || []).filter(function (x) { return x !== v; }); if (ui.view) ui.stack.push(ui.view); }
    }
    if (v === 'buzon') { inbOpen = {}; ui.iblk = {}; } if (v === 'hoy') { ui.hoyDate = null; ui.hoyCal = 0; ui.blkView = null; } if (v === 'entreno') ui.gymProg = false; ui.view = v; ui.tlScroll = true; render(); $('main').scrollTop = 0; }
  /* ---------- Hoja inferior ---------- */
  // La hoja se ajusta a la parte visible de la pantalla (si sale el teclado del iPhone, queda encima de él).
  function positionSheet() {
    var s = $('sheet'), vv = window.visualViewport;
    if (!s || s.classList.contains('hidden') || !vv) return;
    s.style.top = vv.offsetTop + 'px'; s.style.height = vv.height + 'px'; s.style.bottom = 'auto';
  }
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', positionSheet); window.visualViewport.addEventListener('scroll', positionSheet); }
  function openSheet(html, cls) {
    var s = $('sheet');
    s.classList.toggle('keep', !s.classList.contains('hidden')); // si ya estaba abierta, sin animación
    s.innerHTML = '<div class="ov" data-a="close"></div><div class="panel' + (cls ? ' ' + cls : '') + '">' + html + '</div>';
    s.classList.remove('hidden');
    positionSheet();
  }
  function closeSheet() { closeNotes(true); var s = $('sheet'); s.classList.add('hidden'); s.innerHTML = ''; s.style.top = s.style.height = s.style.bottom = ''; form = null; }

  /* ============ 3. LISTAS DE TAREAS Y SUBCATEGORÍAS ============ */
  /* ---------- Subcategorías (dentro de cada ámbito; las crea el usuario; D.meta.subs) ---------- */
  function subsOf(scope) { return (D.meta.subs || []).filter(function (x) { return x.scope === scope; }); }
  function subById(id) { return id ? (D.meta.subs || []).filter(function (x) { return x.id === id; })[0] || null : null; }
  function addSub(scope, name) {
    name = String(name || '').trim().slice(0, 40);
    if (!name) return null;
    var ex = subsOf(scope).filter(function (x) { return x.name.toLowerCase() === name.toLowerCase(); })[0];
    if (ex) { if (ex.archived) { ex.archived = false; save(); } return ex; }
    D.meta.subs = D.meta.subs || [];
    var n = { id: C.uid(), scope: scope, name: name };
    D.meta.subs.push(n); save();
    return n;
  }
  /* ---------- Editar subcategorías (renombrar, ocultar, borrar) ---------- */
  function subEditor(scope) {
    var sc = C.scopeById(scope), subs = subsOf(scope);
    var h = '<div class="sedit" style="--c:' + sc.color + '">';
    if (!subs.length) h += '<div class="note" style="margin:6px 2px 10px">' + esc(sc.name) + ' aún no tiene subcategorías.</div>';
    subs.forEach(function (x) {
      var n = D.tasks.filter(function (t) { return !t.deleted && t.sub === x.id; }).length;
      h += '<div class="serow' + (x.archived ? ' arch' : '') + '"><span class="wtg">' + FI.tag + '</span><div class="sen"><b>' + esc(x.name) + '</b><small>' + (n === 1 ? '1 tarea' : n + ' tareas') + (x.archived ? ' · oculta al crear tareas' : '') + '</small></div>' +
        '<button class="seb" data-a="subren" data-id="' + esc(x.id) + '" aria-label="Renombrar">' + FI.edit + '<span>Nombre</span></button>' +
        '<button class="seb" data-a="subarch" data-id="' + esc(x.id) + '" aria-label="' + (x.archived ? 'Mostrar' : 'Ocultar') + '">' + (x.archived ? FI.eye : FI.eyeoff) + '<span>' + (x.archived ? 'Mostrar' : 'Ocultar') + '</span></button>' +
        '<button class="seb danger" data-a="subdel" data-id="' + esc(x.id) + '" aria-label="Borrar">' + FI.trash + '<span>Borrar</span></button></div>';
    });
    return h + '<button class="wnew" data-a="subadd">＋ Nueva subcategoría en ' + esc(sc.name) + '</button></div>';
  }
  var subBack = null; // si se abrió desde el formulario, volver a él al cerrar
  function openSubs(scope) {
    if (scope) ui.subScope = scope;
    var s = ui.subScope || ui.scope;
    var h = '<div class="tkh"><button class="tkx" data-a="subsback">' + (subBack ? '‹ Volver' : 'Cerrar') + '</button><b>Subcategorías</b><span style="width:70px"></span></div>' +
      '<div class="chips" style="margin:2px 0 12px">' + C.SCOPES.map(function (x) {
        return '<button class="chip sc ' + (x.id === s ? 'on' : '') + '" style="--c:' + x.color + '" data-a="subscope" data-v="' + x.id + '"><span class="sw"></span>' + x.name + '</button>'; }).join('') + '</div>' +
      subEditor(s) +
      '<div class="note" style="margin:12px 2px 0">«Ocultar» la quita de la lista al crear tareas, pero sus tareas la conservan. «Borrar» no borra las tareas: pasan a «sin subcategoría».</div>';
    openSheet(h);
  }
  function subAction(a, id) {
    var x = subById(id);
    if (a === 'subadd') { addSub(ui.subScope || ui.scope, prompt('Nombre de la nueva subcategoría')); }
    else if (a === 'subren' && x) { var nn = String(prompt('Nuevo nombre', x.name) || '').trim().slice(0, 40); if (nn) { x.name = nn; save(); } }
    else if (a === 'subarch' && x) { x.archived = !x.archived; save(); }
    else if (a === 'subdel' && x) {
      var n = D.tasks.filter(function (t) { return t.sub === x.id; }).length;
      if (!confirm('¿Borrar la subcategoría «' + x.name + '»? ' + (n ? 'Sus ' + n + ' tareas no se borran: pasan a «Sin subcategoría».' : ''))) return;
      D.tasks.forEach(function (t) { if (t.sub === x.id) t.sub = null; });
      ideasAll().forEach(function (t) { if (t.sub === x.id) delete t.sub; });
      D.meta.subs = D.meta.subs.filter(function (y) { return y.id !== x.id; }); save();
    }
    render(); openSubs();
  }
  /* ---------- Filas ---------- */
  // «L, X, V», «De lunes a viernes», «Fines de semana», «Todos los días»
  function daysText(ds) {
    if (!ds || !ds.length) return '';
    var k = ds.slice().sort().join('');
    if (k === '01234') return 'De lunes a viernes';
    if (k === '56') return 'Fines de semana';
    if (k === '0123456') return 'Todos los días';
    return 'Cada ' + ds.slice().sort().map(function (i) { return DL[i]; }).join(', ');
  }
  function recLabel(r) {
    if (!r) return '';
    if (r.type === 'daily') return 'Cada día';
    if (r.type === 'weekly') return daysText(r.days) || 'Cada semana';
    if (r.type === 'monthly') return 'Cada mes';
    if (r.type === 'yearly') return 'Cada año';
    var n = +r.n || 1, u = r.unit || 'd';
    var base = n === 1 ? ({ d: 'Cada día', w: 'Cada semana', m: 'Cada mes' }[u]) : 'Cada ' + n + ' ' + ({ d: 'días', w: 'semanas', m: 'meses' }[u] || 'días');
    return base + (u === 'w' && r.days && r.days.length ? ': ' + r.days.slice().sort().map(function (i) { return DL[i]; }).join(', ') : '');
  }

  // v36: casillas de la checklist (dentro de las notas) que se ven en «Hoy»
  var CL_ON = false;
  function clItems(t) {
    if (!t.notes || String(t.notes).indexOf('cl') < 0) return [];
    var box = document.createElement('div'); box.innerHTML = notesHtml(t.notes);
    return [].map.call(box.querySelectorAll('ul.cl > li'), function (li) { return { txt: li.textContent.trim(), done: li.classList.contains('done') }; });
  }
  // En las repetidas cada día tiene sus casillas (t.cl[día] = posiciones marcadas); en las demás se guardan en las notas.
  function clDone(t, d, i, items) { return t.rec ? !!(t.cl && t.cl[d] && t.cl[d].indexOf(i) >= 0) : items[i].done; }
  function clHtml(t, d) {
    var items = clItems(t); if (!items.length) return '';
    var rows = items.map(function (x, i) {
      var on = clDone(t, d, i, items);
      return '<button class="tcli' + (on ? ' on' : '') + '" data-a="cltog" data-id="' + esc(t.id) + '" data-date="' + esc(d || '') + '" data-v="' + i + '"><i></i><span>' + esc(x.txt || '·') + '</span></button>';
    }).join('');
    return '<div class="tcl">' + rows + '</div>';
  }
  function clToggle(t, d, i) {
    var items = clItems(t); if (!items[i]) return;
    if (t.rec) {
      t.cl = t.cl || {}; var a = t.cl[d] = t.cl[d] || [], k = a.indexOf(i);
      if (k >= 0) a.splice(k, 1); else a.push(i);
      if (!a.length) delete t.cl[d];
      // limpiar días viejos (más de 60 días)
      var lim = C.addDays(C.today(), -60); Object.keys(t.cl).forEach(function (x) { if (x < lim) delete t.cl[x]; });
      if (!Object.keys(t.cl).length) delete t.cl;
    } else {
      var box = document.createElement('div'); box.innerHTML = notesHtml(t.notes);
      var li = box.querySelectorAll('ul.cl > li')[i]; if (!li) return;
      li.classList.toggle('done'); t.notes = notesHtml(box.innerHTML);
    }
    var all = clItems(t).every(function (x, j, arr) { return clDone(t, d, j, arr); }), st = C.getState(t, d);
    if (all && !st) markDone(t, d);
    else if (!all && st === 'done') C.setState(t, d, null);
    save(); render();
  }
  // v47: cambiar el orden de las casillas (mantener pulsada la casilla y arrastrar). order = posiciones antiguas en el orden nuevo.
  function clReorder(t, order) {
    var box = document.createElement('div'); box.innerHTML = notesHtml(t.notes);
    var lis = [].slice.call(box.querySelectorAll('ul.cl > li'));
    if (lis.length !== order.length) return;
    var clones = order.map(function (i) { return lis[i].cloneNode(true); });
    lis.forEach(function (li, k) { li.replaceWith(clones[k]); });
    t.notes = notesHtml(box.innerHTML);
    if (t.cl) Object.keys(t.cl).forEach(function (d) { t.cl[d] = t.cl[d].map(function (i) { return order.indexOf(i); }).filter(function (i) { return i >= 0; }); });
  }
  function taskRow(t, d, showDate, inbox, noSub, noScope, extra) {
    var sc = C.scopeById(t.scope), st = C.getState(t, d || t.date);
    var dots = '';
    for (var i = 0; i < (t.priority || 0); i++) dots += '<i></i>';
    var meta = [];
    if (showDate && d) meta.push(extra ? 'desde ' + shortDate(d) + ' · ' + extra : shortDate(d));
    if (t.time) meta.push(t.end ? t.time + '–' + t.end : t.time);
    if (!inbox) { var sb = noSub ? null : subById(t.sub); if (!noScope) meta.push(sc.name + (sb ? ' › ' + sb.name : '')); else if (sb) meta.push(sb.name); }
    if (t.rec) meta.push('↻ ' + recLabel(t.rec));
    if (t.rec && t.mv && d) { var og = C.origOf(t, d); if (og && og !== d) meta.push('movida del ' + shortDate(og)); }
    var mark = st === 'done' ? '✓' : st === 'wontdo' ? '✕' : '';
    var cl = CL_ON && !inbox ? clHtml(t, d || t.date) : '';
    return '<div class="task ' + esc(st || '') + (!st && d && d < C.today() ? ' late' : '') + (cl ? ' hascl' : '') + '" style="--c:' + sc.color + '" data-group="' + esc(d || '') + '">' +
      '<span class="bar"></span><span class="dots">' + dots + '</span>' +
      '<button class="chk" data-a="toggle" data-id="' + esc(t.id) + '" data-date="' + esc(d || '') + '" aria-label="Completar">' + mark + '</button>' +
      '<div class="body" data-a="edit" data-id="' + esc(t.id) + '" data-date="' + esc(d || '') + '"><div class="t">' + (t.top ? '<span class="tpin">' + TI.pin + '</span>' : '') + esc(t.title) + '</div>' +
      (meta.length ? '<div class="m">' + esc(meta.join(' · ')) + '</div>' : '') + '</div>' + (inbox ? '<button class="qs" data-a="qsched" data-id="' + esc(t.id) + '" aria-label="Ponerle día">' + IC_QS + '</button>' : '') + cl + '</div>';
  }
  // Hechas y descartadas siempre al final (así la primera tarea es la que toca hacer)
  function doneLast(items) {
    var a = [], b = [];
    items.forEach(function (x) { (C.getState(x.t, x.d || x.t.date) ? b : a).push(x); });
    return a.concat(b);
  }
  var IC_QS = '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/></svg>';
  function doneFold(fk, fin, showDate) {
    var open = !!(ui.doneOpen && ui.doneOpen[fk]);
    return '<button class="sec fold' + (open ? ' open' : '') + '" data-a="donefold" data-v="' + esc(fk) + '"><span>Completadas</span><span class="sn">' + fin.length + '</span><span class="fch">›</span></button>' +
      (open ? '<div class="sg fdone-list">' + fin.map(function (x) { return taskRow(x.t, x.d, showDate); }).join('') + '</div>' : '');
  }
  function list(items, showDate, empty) {
    if (!items.length) return empty ? '<div class="empty">' + empty + '</div>' : '';
    return doneLast(items).map(function (x) { return taskRow(x.t, x.d, showDate, false, false, false, x.n > 1 ? x.n + ' días' : ''); }).join('');
  }

  /* ---------- Agrupar y ordenar (cada lista recuerda el suyo; lo que arrastras manda) ---------- */
  var VS_DEF = { hoy: { g: 'none', o: 'auto' }, proximos: { g: 'fecha', o: 'auto' }, todo: { g: 'fecha', o: 'auto' }, buzon: { o: 'auto' }, ambito: { g: 'sub', o: 'auto' } };
  var VS_G = { hoy: ['none', 'ambito', 'prioridad'], proximos: ['fecha', 'ambito', 'prioridad', 'none'], todo: ['fecha', 'ambito', 'prioridad', 'none'], ambito: ['sub', 'estado'] };
  var G_NAME = { none: 'Ninguno', fecha: 'Fecha', ambito: 'Ámbito', prioridad: 'Prioridad', sub: 'Subcategoría', estado: 'Atrasadas / con fecha / sin fecha' };
  var O_LIST = [['auto', 'Ámbito y prioridad'], ['prioridad', 'Prioridad'], ['hora', 'Fecha y hora'], ['titulo', 'Título'], ['creacion', 'Más nuevas']];
  function vs(k) {
    D.meta.vs = D.meta.vs || {};
    if (!D.meta.ordV47) { // v47: una sola vez, todas las listas vuelven al orden por defecto (ámbito y prioridad)
      D.meta.ordV47 = 1; Object.keys(D.meta.vs).forEach(function (x) { if (D.meta.vs[x]) delete D.meta.vs[x].o; });
    }
    var v = D.meta.vs[k] || {}, d = VS_DEF[k] || { g: 'none', o: 'auto' };
    return { g: v.g || d.g, o: v.o || d.o, hd: !!v.hd };
  }
  // v62: el orden y el agrupado están en core.js (los usa también el widget)
  var sortWith = C.sortWith, PRIO_NAME = C.PRIO_NAME;
  function sortList(items, o) { return items.slice().sort(sortWith(o)); }
  // Pinta una lista según su forma de agrupar y ordenar. Cada grupo va en su caja (arrastrar no mezcla grupos).
  function renderList(k, items, showDate, empty, dateTitle) {
    var v = vs(k), tail = ''; // vs() hace la migración de la v47; el cálculo es el mismo que usa el widget (Core.listGroups)
    if (v.hd) items = items.filter(function (x) { return !C.getState(x.t, x.d || x.t.date); });
    if (!items.length) return empty ? '<div class="empty">' + empty + '</div>' : '';
    var lg = C.listGroups(D, k, items), fin = lg.fin, groups = lg.groups;
    // v40: las hechas y descartadas van a un desplegable «Completadas» al final, cerrado por defecto
    if (fin.length) {
      tail = doneFold(k + ':' + (k === 'proximos' && v.g === 'fecha' ? fin[0].d : ''), fin, showDate);
      if (!groups.length) return '<div class="empty">' + (k === 'hoy' ? 'No te quedan tareas pendientes hoy.' : 'No queda nada pendiente.') + '</div>' + tail;
    }
    groups.forEach(function (g) { if (g.kind === 'fecha') g.title = dateTitle ? dateTitle(g.val) : (g.val ? longDate(g.val) : 'Sin fecha'); });
    var showD = showDate && v.g !== 'fecha';
    return groups.map(function (g) {
      var rows = doneLast(g.items).map(function (x) { return taskRow(x.t, x.d, showD).replace(/data-group="[^"]*"/, 'data-group="' + esc(g.key) + '"'); }).join('');
      return (g.title ? '<div class="sec">' + (g.c ? '<span class="gsec"><i style="background:' + g.c + '"></i>' + esc(g.title) + '</span>' : '<span>' + esc(g.title) + '</span>') + '<span class="sn">' + g.items.length + '</span></div>' : '') +
        '<div class="sg">' + rows + '</div>';
    }).join('') + tail;
  }
  function openVs(k) {
    var v = vs(k), gs = VS_G[k], h = '<h2>Agrupar y ordenar</h2>';
    if (gs) h += '<div class="lbl">Agrupar por</div><div class="chips">' + gs.map(function (g) { return '<button class="chip ' + (v.g === g ? 'on' : '') + '" data-a="vsset" data-k="g" data-v="' + g + '">' + G_NAME[g] + '</button>'; }).join('') + '</div>';
    h += '<div class="lbl">Ordenar por</div><div class="chips">' + O_LIST.map(function (o) { return '<button class="chip ' + (v.o === o[0] ? 'on' : '') + '" data-a="vsset" data-k="o" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>';
    if (k !== 'buzon' && k !== 'todo' && k !== 'ambito') h += '<button class="mr" data-a="vsset" data-k="hd" data-v="' + (v.hd ? '' : '1') + '" role="switch" aria-checked="' + v.hd + '" style="margin-top:14px"><span class="mt"><b>Ocultar completadas</b><small>Si no, salen al final de la lista</small></span><span class="tog' + (v.hd ? ' on' : '') + '"><i></i></span></button>';
    h += '<div class="note" style="margin-top:12px">Lo que muevas a mano (mantén pulsada una tarea y arrástrala) se queda donde lo dejes, solo en ese día; todo lo demás, también lo nuevo, sigue este orden.</div>' +
      '<div class="actions"><button class="btn" data-a="vsreset">Quitar mi orden manual de esta lista</button><button class="btn primary" data-a="close">Listo</button></div>';
    ui.vsk = k; openSheet(h);
  }
  // Tareas que se ven ahora en una lista (para «Quitar mi orden manual»)
  function listItems(k) {
    var td = C.today(), arr = [];
    if (k === 'hoy') arr = C.tasksOn(D, ui.hoyDate || td);
    else if (k === 'proximos') for (var i = 1; i <= 7; i++) arr = arr.concat(C.tasksOn(D, C.addDays(td, i)));
    else if (k === 'todo') arr = allPending();
    else if (k === 'buzon') arr = D.tasks.filter(function (t) { return !t.deleted && !t.date; }).map(function (t) { return { t: t, d: null }; });
    else if (k === 'ambito') arr = ambItems();
    return arr;
  }

  /* ---------- Consultas ---------- */
  // Atrasadas: tareas sin repetir con fecha pasada y, de las repetidas, solo la primera vez que pasó sin hacerse (con cuántos días lleva).
  function overdue() { return C.overdue(D); } // v62: en core.js (lo usa también el widget)
  function allPending(scope) {
    var td = C.today(), out = [];
    D.tasks.forEach(function (t) {
      if (t.deleted || (scope && t.scope !== scope)) return;
      if (t.rec) { var n = C.nextOccurrence(t, td); if (n) out.push({ t: t, d: n }); }
      else if (!C.getState(t)) out.push({ t: t, d: t.date });
    });
    return out.sort(function (a, b) {
      if (a.d !== b.d) { if (!a.d) return 1; if (!b.d) return -1; return a.d < b.d ? -1 : 1; }
      return C.cmp(a, b);
    });
  }

  /* ---------- Vistas ---------- */
  function weekGrid() {
    var monday = C.addDays(C.mondayOf(C.today()), ui.weekOff * 7), td = C.today();
    var h = '<div class="card"><div class="wkhead"><button data-a="wk" data-n="-1" aria-label="Semana anterior">‹</button><span>' +
      shortDate(monday) + ' – ' + shortDate(C.addDays(monday, 6)) +
      '</span><button data-a="wk" data-n="1" aria-label="Semana siguiente">›</button></div><div class="grid wka4">';
    for (var i = 0; i < 7; i++) {
      var day = C.addDays(monday, i);
      h += '<span class="h ' + (day === td ? 'today' : '') + '">' + DL[i] + '<br>' + C.parse(day).getDate() + '</span>';
    }
    h += '<span></span>';
    C.SCOPES.forEach(function (s) {
      for (var j = 0; j < 7; j++) {
        var dd = C.addDays(monday, j), on = D.log[dd] && D.log[dd][s.id];
        h += '<button class="cell ' + (on ? 'on' : '') + (dd === td ? ' today' : '') + '" style="--c:' + s.color +
          '" data-a="cell" data-date="' + dd + '" data-scope="' + s.id + '" aria-label="' + s.name + ' ' + dd + '">' + (on ? '✓' : '') + '</button>';
      }
      var rk = C.streak(D, s.id, td);
      h += '<button class="tot' + (rk ? '' : ' z') + '" style="--c:' + s.color + '" data-a="hbedit" data-scope="' + s.id + '" aria-label="' + esc(s.name) + ': racha de ' + rk + ' días. Editar lo que repasas">' + rk + '</button>';
    });
    return h + '</div></div>';
  }

  /* v64: Bloques del día (sin horas; pedido por el usuario el 9 dic). Tarjeta arriba de Hoy: un chip por bloque con hechas/total y, al final, «Todo».
     Tocar un bloque lo hace el actual solo hoy (D.meta.blk.day, también en el widget) y la lista enseña ese bloque; «Todo» solo cambia lo que ves
     (ui.blkView, no se guarda). Al volver a abrir Hoy o a la app, vuelve al bloque actual. «Saltar bloque» pasa al siguiente (solo hoy).
     La lógica está en core.js (C.blocks), la misma que usa el widget. */
  /* v73 (rediseño): la tarjeta del bloque es la «tarjeta resumen» común: bloque que ves en grande, barra con los bloques (tocar uno = verlo),
     «Empezar» (enfoque con la siguiente tarea del bloque) y «Saltar bloque». Debajo, «Bloque | Todo el día | Horario». */
  /* v80 (16 dic, pedido por el usuario): fuera la tarjeta del bloque y el enfoque. Debajo de Ideas, «Todo | Horario | Bloques».
     Todo = la lista de hoy con «Ordenar» (prioridad, fecha y hora, ámbito…). Bloques = fijadas arriba y luego cada ámbito con su título
     en su color; arriba, un cuadrito por ámbito: tocarlo enseña solo ese (ui.blkF, no se guarda); tocarlo otra vez, todos. */
  function hoyM() { return lvMode('hoy') === 'cal' ? 'hor' : D.meta.hoyM === 'blk' ? 'blk' : 'all'; }
  function hoySeg() {
    var m = hoyM();
    return '<div class="seg lvseg hseg"><button class="' + (m === 'all' ? 'on' : '') + '" data-a="blkall">Todo</button><button class="' + (m === 'hor' ? 'on' : '') + '" data-a="blkhor">Horario</button><button class="' + (m === 'blk' ? 'on' : '') + '" data-a="blkcur">Bloques</button></div>';
  }
  function hoyBlocks(items, od) {
    var ord = C.blockOrder(D), f = ui.blkF && ord.indexOf(ui.blkF) >= 0 ? ui.blkF : '';
    var st = function (x) { return C.getState(x.t, x.d); };
    var srt = function (arr) { return C.layer(arr.slice().sort(C.sortWith('auto'))); };
    var pend = items.filter(function (x) { return !st(x); }), fin = items.filter(st);
    var h = '<div class="hv8q">' + ord.map(function (k) {
      var sc = C.scopeById(k), n = pend.filter(function (x) { return !x.t.top && x.t.scope === k; }).length + od.filter(function (x) { return !x.t.top && x.t.scope === k; }).length;
      return '<button class="hv8b' + (f === k ? ' on' : '') + (n ? '' : ' z') + '" style="--c:' + sc.color + '" data-a="blkf" data-v="' + k + '" aria-pressed="' + (f === k) + '"><b>' + n + '</b><span>' + esc(sc.name) + '</span></button>';
    }).join('') + '</div>';
    var rows = function (arr, g) { return doneLast(arr).map(function (x) { return taskRow(x.t, x.d, false).replace(/data-group="[^"]*"/, 'data-group="' + g + '"'); }).join(''); };
    var top = srt(pend.filter(function (x) { return x.t.top; }));
    if (top.length) h += '<div class="sec"><span>Fijadas</span><span class="sn">' + top.length + '</span></div><div class="sg">' + rows(top, 'top') + '</div>';
    var late = od.filter(function (x) { return !x.t.top && (!f || x.t.scope === f); });
    if (late.length) h += '<div class="sec seclate">Atrasadas<span class="sn">' + late.length + '</span></div><div class="sg">' + list(late, true) + '</div>';
    var any = false;
    (f ? [f] : ord).forEach(function (k) {
      var its = srt(pend.filter(function (x) { return !x.t.top && x.t.scope === k; }));
      if (!its.length) return;
      any = true;
      var sc = C.scopeById(k);
      h += '<div class="sec hv8s" style="--c:' + sc.color + '"><span>' + esc(sc.name) + '</span><span class="sn">' + its.length + '</span></div><div class="sg">' + rows(its, 'b' + k) + '</div>';
    });
    if (!any) h += '<div class="empty">' + (f ? 'No te quedan tareas de ' + esc(C.scopeById(f).name) + ' hoy.' : items.length ? 'No te quedan tareas pendientes hoy.' : 'No hay tareas para hoy.') + '</div>';
    var ff = fin.filter(function (x) { return !f || x.t.scope === f; });
    if (ff.length) h += doneFold('hoyb', ff, false);
    return h;
  }
  function hoyLista() { if (D.meta.lv && D.meta.lv.hoy === 'cal') { D.meta.lv.hoy = 'lista'; save(); } }
  function blkDay() {
    var td = C.today();
    D.meta.blk = D.meta.blk && typeof D.meta.blk === 'object' ? D.meta.blk : {};
    if (!D.meta.blk.day || D.meta.blk.day.d !== td) D.meta.blk.day = { d: td, cur: '', skip: [] };
    if (!Array.isArray(D.meta.blk.day.skip)) D.meta.blk.day.skip = [];
    return D.meta.blk.day;
  }
  function blkSet(k) {
    var B = C.blocks(D, C.today()), b = B.list.filter(function (x) { return x.k === k; })[0];
    ui.blkView = k;
    if (b && b.pend.length && !(B.cur && B.cur.k === k)) { var day = blkDay(); day.cur = k; day.skip = day.skip.filter(function (x) { return x !== k; }); save(); }
    render();
  }
  function blkSkip(k) { var day = blkDay(); if (day.skip.indexOf(k) < 0) day.skip.push(k); if (day.cur === k) day.cur = ''; ui.blkView = null; save(); render(); }
  function openBlkPrefs() {
    var o = C.blockOrder(D);
    var h = '<h2>Bloques del día</h2><div class="note" style="margin:0 0 10px">Cada ámbito es un bloque. El widget y Hoy te enseñan el primer bloque con tareas pendientes, en este orden, sin mirar la hora. Las tareas fijadas van siempre aparte, arriba.</div><div class="card set">' +
      o.map(function (k, i) {
        var sc = C.scopeById(k);
        return '<div class="mr bord"><span class="mt"><b><i class="sw" style="background:' + sc.color + ';width:10px;height:10px;margin-right:8px"></i>' + esc(sc.name) + '</b></span>' +
          '<button class="bmv" data-a="pblkmv" data-v="' + k + '|-1"' + (i ? '' : ' disabled') + ' aria-label="Subir">↑</button><button class="bmv" data-a="pblkmv" data-v="' + k + '|1"' + (i < o.length - 1 ? '' : ' disabled') + ' aria-label="Bajar">↓</button></div>';
      }).join('') + '</div><div class="actions"><button class="btn primary" data-a="close">Hecho</button></div>';
    openSheet(h);
  }
  function blkMove(v) {
    var p = String(v).split('|'), o = C.blockOrder(D).slice(), i = o.indexOf(p[0]), j = i + (+p[1]);
    if (i < 0 || j < 0 || j >= o.length) return;
    o.splice(i, 1); o.splice(j, 0, p[0]);
    D.meta.blk = D.meta.blk && typeof D.meta.blk === 'object' ? D.meta.blk : {};
    D.meta.blk.order = o; save(); render(true); openBlkPrefs();
  }

  // v73: lo que estaba en el menú ☰ (Próximos 7 días, Todo, Ámbitos, Papelera) sale al tocar «Hoy ▾», debajo del calendario
  function hoyLists() {
    var bin = D.tasks.filter(function (t) { return t.deleted; }).length;
    var row = function (o) { return '<button class="lrow" data-a="dnav" data-view="' + o.v + '"' + (o.s ? ' data-scope="' + o.s + '"' : '') + '>' + (o.c ? '<i class="ldot" style="background:' + o.c + '"></i>' : '') + '<span>' + esc(o.t) + '</span>' + (o.n ? '<small>' + o.n + '</small>' : '') + '<span class="trch">›</span></button>'; };
    return '<div class="card lgrp">' + row({ v: 'proximos', t: 'Próximos 7 días' }) + row({ v: 'todo', t: 'Todo lo pendiente', n: allPending().length }) +
      C.SCOPES.map(function (s) { return row({ v: 'ambito', s: s.id, c: s.color, t: s.name }); }).join('') + row({ v: 'papelera', t: 'Papelera', n: bin }) +
      '<button class="lrow" data-a="vsopen" data-v="hoy"><span>Agrupar y ordenar Hoy</span><span class="trch">›</span></button></div>';
  }
  function viewHoy() {
    // v42: al tocar el título se despliega un calendario para ver otro día; «Volver a hoy» regresa
    var now = C.today(), td = ui.hoyDate && ui.hoyDate !== now ? ui.hoyDate : now, isT = td === now;
    var items = C.tasksOn(D, td), od = isT ? overdue() : [];
    var pend = items.filter(function (x) { return !C.getState(x.t, x.d); }).length;
    var lt = longDate(td);
    setTop(isT ? 'Hoy' : (lt.charAt(0).toUpperCase() + lt.slice(1)).split(' de ')[0], (isT ? lt : lt.split(' ').slice(1).join(' ')) + (items.length ? ' · ' + pend + ' pendientes' : ''));
    $('title').classList.add('pick');
    var h = '';
    if (ui.hoyCal) { ui.calSel = td; ui.calMonth = ui.calMonth && ui.hoyCal === 2 ? ui.calMonth : td.slice(0, 7); ui.hoyCal = 2; h += '<div class="hoycal">' + monthCal() + '</div>' + hoyLists(); }
    if (isT) h += trayRow('ideas'); // v73 (pedido por el usuario): Ideas arriba, debajo de la fecha y encima del bloque
    if (!isT) h += '<button class="btn block backtoday" data-a="hoyback">‹ Volver a hoy</button>';
    if (!isT) h += lvSeg('hoy'); // v69: hoy, el Horario se elige en «Todo | Horario | Bloques»
    else h += hoySeg();
    if (lvMode('hoy') === 'cal') return h + (od.length ? '<div class="note" style="margin:0 4px 8px">' + (od.length === 1 ? '1 tarea atrasada' : od.length + ' tareas atrasadas') + ': las ves en ' + (isT ? '«Todo»' : '«Lista»') + '.</div>' : '') + timeline(td);
    var bk = '';
    if (isT && hoyM() === 'blk') { CL_ON = true; h += hoyBlocks(items, od); CL_ON = false; return h; }
    CL_ON = true;
    if (od.length) h += '<div class="sec seclate">Atrasadas<span class="sn">' + od.length + '</span></div><div class="sg">' + list(od, true) + '</div>'; // v73: solo sale si hay alguna
    var hv = vs('hoy');
    var onm = (O_LIST.filter(function (o) { return o[0] === hv.o; })[0] || O_LIST[0])[1];
    h += '<div class="sec hv8t"><span>' + (hv.g === 'none' ? (isT ? 'Todas las de hoy' : 'Tareas de este día') : '') + '</span><button class="hv8o" data-a="vsopen" data-v="hoy">' + IC_SORT + '<span>' + esc(onm) + '</span></button></div>';
    h += renderList('hoy', items, false, hv.hd && items.length ? 'No te quedan tareas pendientes hoy.' : isT ? 'No hay tareas para hoy.' : 'No hay tareas este día.');
    CL_ON = false;
    return h; // v73: la semana, los objetivos y el cuatrimestre pasan a la pestaña Progreso
  }

  // Carpetas y subcategorías plegables
  // v43: al entrar en el Buzón todo sale plegado; lo que abras se mantiene solo mientras estás dentro
  var inbOpen = {};
  function isOpen(key) { return !!inbOpen[key]; }
  function setOpen(key, on) { inbOpen[key] = on; }
  var IC_FOLDER = '<svg class="gico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
  function folder(s, n, key, body, addAttrs) {
    var open = isOpen(key, n > 0);
    return '<div class="grp' + (open ? '' : ' shut') + '" style="--c:' + s.color + '"><div class="gh" data-a="grp" data-s="' + key + '" data-def="' + (n > 0 ? 1 : 0) + '">' + IC_FOLDER + '<b>' + esc(s.name) + '</b><span class="gn">' + n + '</span>' +
      (addAttrs ? '<button class="gadd" data-a="sbadd" ' + addAttrs + ' aria-label="Añadir aquí">＋</button>' : '') +
      '<span class="gch">⌄</span></div>' + (open ? '<div class="gbody">' + body + '</div>' : '') + '</div>';
  }
  function subBlock(scope, sub, items, row) {
    var key = 's:' + (sub ? sub.id : scope + ':none'), open = isOpen(key, items.length > 0);
    return '<div class="sbk' + (open ? '' : ' shut') + '"><div class="sbh" data-a="grp" data-s="' + key + '" data-def="' + (items.length ? 1 : 0) + '"><span class="gch">⌄</span>' +
      '<span class="sbn">' + esc(sub ? sub.name : 'Sin subcategoría') + (sub && sub.archived ? ' (archivada)' : '') + '</span><span class="sbc">' + items.length + '</span>' +
      '<button class="sbadd" data-a="sbadd" data-scope="' + esc(scope) + '" data-sub="' + (sub ? esc(sub.id) : '') + '" aria-label="Añadir tarea aquí">＋</button></div>' +
      (open ? '<div class="sbb">' + (items.length ? '<div class="sg">' + items.map(row).join('') + '</div>' : '<div class="sbe">Sin tareas. Pulsa ＋ para añadir una.</div>') + '</div>' : '') + '</div>';
  }
  /* ---------- v60: Ideas (antes Buzón): Por revisar · Activas (tareas sin fecha) · Futuro · Descartadas ---------- */
  var IC_OK = '<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>';
  var IC_CLK = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  var IC_X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  function ideaWhere(x) {
    var sc = x.scope && C.SCOPES.filter(function (s) { return s.id === x.scope; })[0], sb = subById(x.sub);
    return sc ? '<i class="sw" style="background:' + sc.color + '"></i>' + esc(sc.name) + (sb && sb.scope === sc.id ? ' › ' + esc(sb.name) : '') : '';
  }
  function ideaRow(x, kind) {
    var sub = [], w = ideaWhere(x);
    if (w) sub.push('<span class="iw">' + w + '</span>');
    if (kind === 'rev' && ideaDue(x)) sub.push('<span class="iback">Vuelve de Futuro</span>');
    if (kind === 'fut') sub.push(x.until ? 'Vuelve el ' + esc(shortDate(x.until)) : 'Más de un año');
    if (kind === 'desc' && x.at) sub.push('Descartada el ' + esc(shortDate(x.at)));
    var h = '<div class="irow' + (kind === 'rev' ? ' rv' : '') + '" data-iid="' + esc(x.id) + '"><div class="ib" data-a="' + (kind === 'rev' ? 'ideaedit' : 'ideamenu') + '" data-id="' + esc(x.id) + '">' +
      '<span class="it">' + esc(x.title) + '</span>' + (sub.length ? '<small>' + sub.join(' · ') + '</small>' : '') + '</div>';
    if (kind === 'rev') h += '<button class="ibt ok" data-a="ideaact" data-id="' + esc(x.id) + '" aria-label="Activa">' + IC_OK + '</button>' +
      '<button class="ibt" data-a="ideafut" data-id="' + esc(x.id) + '" aria-label="Futuro">' + IC_CLK + '</button>' +
      '<button class="ibt" data-a="ideades" data-id="' + esc(x.id) + '" aria-label="Descartar">' + IC_X + '</button>';
    else h += '<span class="chev">›</span>';
    return h + '</div>';
  }
  // v61-v62: cada categoría es una cabecera plegable (fondo gris) y su número; «Por revisar» empieza plegada y «Activas» abierta
  function iblk(k, name, n, body, late) {
    var open = k === 'rev' || !!(ui.iblk || {})[k], rvOpen = k === 'rev'; // v73: «Por revisar» siempre abierta (como en todas las bandejas)
    return '<button class="sec fold ihd' + (open ? ' open' : '') + (rvOpen ? ' rv-open' : '') + (late ? ' late' : '') + '" data-a="iblk" data-v="' + k + '"><span>' + name + '</span><span class="sn">' + n + '</span><span class="fch">›</span></button>' + (open ? '<div class="ibody">' + body + '</div>' : '');
  }
  function viewBuzon() {
    if (!ui.iblk) ui.iblk = { act: 1 };
    var all = ideasAll(), rev = ideasRev(), act = inboxTasks();
    var fut = all.filter(function (x) { return x.st === 'fut' && !ideaDue(x); }), des = all.filter(function (x) { return x.st === 'desc'; });
    setTop('Ideas', rev.length ? (rev.length === 1 ? '1 idea por revisar' : rev.length + ' ideas por revisar') : 'Todo revisado');
    rev.sort(function (a, b) { var ea = ideaEntry(a), eb = ideaEntry(b); return ea !== eb ? (ea < eb ? 1 : -1) : (b.created || 0) - (a.created || 0); });
    fut.sort(function (a, b) { return (a.until || '9999') < (b.until || '9999') ? -1 : (a.until || '9999') > (b.until || '9999') ? 1 : (b.created || 0) - (a.created || 0); });
    des.sort(function (a, b) { return (a.at || '') < (b.at || '') ? 1 : (a.at || '') > (b.at || '') ? -1 : (b.created || 0) - (a.created || 0); });
    var late = ideasLate();
    // v73: misma forma que Compras en espera: resumen, cuadro para apuntar y «Por revisar» con ✓ · reloj · ✕; el resto plegado
    var h = sumCard({ lb: 'Por revisar', big: String(rev.length), small: rev.length === 1 ? 'idea' : 'ideas', sub: late ? 'Hace más de una semana que no revisas tus ideas' : rev.length ? 'Decide qué haces con cada una' : 'Al día' }) +
      '<div class="qadd"><input id="iq-in" placeholder="¿Qué idea tienes?" autocomplete="off" enterkeyhint="done"><button class="qaddb" data-a="ideaq" aria-label="Guardar idea">+</button></div>';
    h += iblk('rev', 'Por revisar', rev.length, '' +
      (rev.length ? '<div class="ilist">' + rev.map(function (x) { return ideaRow(x, 'rev'); }).join('') + '</div>' :
      '<div class="empty iempty">Nada por revisar. Apunta una idea con el + (o con la bombilla al crear una tarea).</div>'), late);
    h += iblk('act', 'Activas', act.length, activasHtml(act));
    h += iblk('fut', 'Más adelante', fut.length, fut.length ? '<div class="ilist">' + fut.map(function (x) { return ideaRow(x, 'fut'); }).join('') + '</div>' : '<div class="note" style="margin:0 4px 6px">Sin ideas para más adelante.</div>');
    h += iblk('des', 'Cerradas', des.length, des.length ? '<div class="ilist">' + des.map(function (x) { return ideaRow(x, 'desc'); }).join('') + '</div>' : '<div class="note" style="margin:0 4px 6px">Sin ideas descartadas.</div>');
    return h;
  }
  // Activas = tareas sin fecha (las de siempre del Buzón), por ámbito y subcategoría
  function activasHtml(list) {
    var items = list.map(function (t) { return { t: t, d: null }; });
    var h = list.length ? '<div class="note" style="margin:2px 4px 10px">Tareas sin fecha. Toca el calendario de una para ponerla en un día.</div>' : '';
    var sorted = C.layer(sortList(items, vs('buzon').o)), row = function (x) { return taskRow(x.t, null, false, true); };
    C.SCOPES.forEach(function (s) {
      var arr = sorted.filter(function (x) { return x.t.scope === s.id; }), subs = subsOf(s.id), body = '';
      if (!arr.length) return; // v60: en Activas solo salen los ámbitos que tienen algo
      var loose = arr.filter(function (x) { return !subById(x.t.sub) || subById(x.t.sub).scope !== s.id; });
      if (!subs.length) body = loose.length ? '<div class="sg">' + loose.map(row).join('') + '</div>' : '<div class="sbe">Sin tareas. Pulsa ＋ para añadir una.</div>';
      else {
        // v53: las tareas sin subcategoría salen primero, sueltas (para verlas nada más abrir); después las subcategorías
        if (loose.length) body += '<div class="sg loose">' + loose.map(row).join('') + '</div>';
        subs.forEach(function (sb) {
          var its = arr.filter(function (x) { return x.t.sub === sb.id; });
          if (sb.archived && !its.length) return;
          body += subBlock(s.id, sb, its, row);
        });
      }
      h += folder(s, arr.length, 'a:' + s.id, body, 'data-scope="' + s.id + '" data-sub=""');
    });
    return list.length ? h : '<div class="note" style="margin:0 4px 6px">No tienes tareas activas. Activa una idea o crea una tarea sin fecha.</div>';
  }

  function viewProximos() {
    var td = C.today(), h = '';
    setTop('Próximos 7 días', 'Desde mañana');
    h = lvSeg('proximos');
    if (lvMode('proximos') === 'cal') return h + p7Cal();
    var v = vs('proximos'), all = [];
    for (var i = 1; i <= 7; i++) {
      var d = C.addDays(td, i), items = C.tasksOn(D, d);
      if (v.g === 'fecha') {
        var body = renderList('proximos', items, false, '', function () { return ''; });
        h += '<div class="sec"><span>' + longDate(d) + '</span>' + (items.length ? '<span class="sn">' + items.length + '</span>' : '') + '</div>' + (body || '<div class="note" style="margin:0 4px 6px">Sin tareas</div>');
      } else all = all.concat(items);
    }
    if (v.g !== 'fecha') h += renderList('proximos', all, true, 'No hay tareas en los próximos 7 días.');
    return h;
  }

  function viewTodo() {
    var items = allPending();
    setTop('Todo', items.length + ' pendientes');
    if (lvMode('todo') === 'cal') return lvSeg('todo') + monthCal() + timeline(ui.calSel);
    return lvSeg('todo') + renderList('todo', items, true, 'No hay tareas pendientes.', function (kk) { return kk ? (kk < C.today() ? 'Atrasada · ' : '') + longDate(kk) : 'Sin fecha'; });
  }

  /* Vista de un ámbito: TODAS sus tareas (con fecha, sin fecha, hechas…) con buscador y filtros. */
  function ambF() { ui.af = ui.af || { q: '', st: 'pend', fd: 'all', sub: '' }; return ui.af; }
  function ambItems() {
    var f = ambF(), td = C.today(), q = f.q.trim().toLowerCase(), out = [];
    D.tasks.forEach(function (t) {
      if (t.deleted || t.scope !== ui.scope) return;
      if (f.sub && (f.sub === '-' ? subById(t.sub) : t.sub !== f.sub)) return;
      if (q && (t.title + ' ' + plain(t.notes)).toLowerCase().indexOf(q) < 0) return;
      var d = t.date || null, st = '';
      if (t.rec) { d = C.nextOccurrence(t, td) || t.date; }
      else st = C.getState(t) || '';
      if (f.fd === 'dated' && !d) return;
      if (f.fd === 'undated' && d) return;
      var done = !!st;
      if (f.st === 'pend' && done) return;
      if (f.st === 'done' && !done) return;
      out.push({ t: t, d: d, done: done });
    });
    return out;
  }
  function ambResults() {
    var items = ambItems(), td = C.today(), h = '';
    var late = [], next = [], none = [], done = [];
    items.forEach(function (x) { (x.done ? done : !x.d ? none : x.d < td ? late : next).push(x); });
    var byDate = function (a, b) { return a.d === b.d ? C.cmp(a, b) : a.d < b.d ? -1 : 1; };
    late.sort(byDate); next.sort(byDate); none = C.sortItems(none);
    var ao = vs('ambito').o;
    if (ao !== 'auto') { late = sortList(late, ao); next = sortList(next, ao); none = sortList(none, ao); }
    late = C.layer(late); next = C.layer(next); none = C.layer(none);
    done.sort(function (a, b) { return (b.d || '') < (a.d || '') ? -1 : (b.d || '') > (a.d || '') ? 1 : 0; });
    var row = function (x) { return taskRow(x.t, x.d, true, false, false, true); };
    // Agrupada por subcategoría (todas, también las vacías), con las hechas al final de cada una
    var subs = subsOf(ui.scope);
    if (vs('ambito').g === 'sub' && subs.length && !ambF().sub) {
      var ordered = late.concat(next, none, done), rowS = function (x) { return taskRow(x.t, x.d, true, false, true, true); }, hs = '';
      var loose = ordered.filter(function (x) { var sb = subById(x.t.sub); return !sb || sb.scope !== ui.scope; });
      if (loose.length) hs += '<div class="sg loose">' + loose.map(rowS).join('') + '</div>'; // v53: sin subcategoría, primero y sueltas
      subs.forEach(function (sb) {
        var its = ordered.filter(function (x) { return x.t.sub === sb.id; });
        if (sb.archived && !its.length) return;
        hs += subBlock(ui.scope, sb, its, rowS);
      });
      return '<div class="grp amb" style="--c:' + C.scopeById(ui.scope).color + '"><div class="gbody">' + hs + '</div></div>' +
        (ambF().q && !items.length ? '<div class="empty">No hay tareas que coincidan con «' + esc(ambF().q) + '».</div>' : '');
    }
    if (late.length) h += '<div class="sec">Atrasadas · ' + late.length + '</div>' + late.map(row).join('');
    if (next.length) h += '<div class="sec">Con fecha · ' + next.length + '</div>' + next.map(row).join('');
    if (none.length) h += '<div class="sec">Sin fecha · ' + none.length + '</div>' + none.map(row).join('');
    if (done.length) h += doneFold('ambito:', done, true);
    return h || '<div class="empty">' + (ambF().q ? 'No hay tareas que coincidan con «' + esc(ambF().q) + '».' : 'No hay tareas con estos filtros.') + '</div>';
  }
  function fchip(k, v, label, cur) { return '<button class="chip' + (cur === v ? ' on' : '') + '" data-a="af" data-k="' + k + '" data-v="' + esc(v) + '">' + label + '</button>'; }
  function viewAmbito() {
    var sc = C.scopeById(ui.scope), f = ambF(), subs = subsOf(ui.scope);
    var n = D.tasks.filter(function (t) { return !t.deleted && t.scope === ui.scope; }).length;
    setTop(sc.name, n === 1 ? '1 tarea en total' : n + ' tareas en total');
    var h = lvSeg('ambito') + '<div class="chips" style="margin:4px 2px 10px">';
    C.SCOPES.forEach(function (s) {
      h += '<button class="chip sc ' + (s.id === ui.scope ? 'on' : '') + '" style="--c:' + s.color + '" data-a="scope" data-scope="' + s.id + '"><span class="sw"></span>' + s.name + '</button>';
    });
    if (lvMode('ambito') === 'cal') { CAL_SCOPE = ui.scope; var mc = monthCal(); CAL_SCOPE = null; return h + '</div>' + mc + timeline(ui.calSel, ui.scope); }
    h += '</div><input id="af-q" type="search" class="search" placeholder="Buscar en ' + esc(sc.name) + ' (título y notas)…" value="' + esc(f.q) + '" autocomplete="off">';
    h += '<div class="seg sm">' + [['pend', 'Pendientes'], ['done', 'Hechas'], ['all', 'Todas']].map(function (o) {
      return '<button class="' + (f.st === o[0] ? 'on' : '') + '" data-a="af" data-k="st" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>';
    h += '<div class="chips fl">' + fchip('fd', 'all', 'Con y sin fecha', f.fd) + fchip('fd', 'dated', 'Con fecha', f.fd) + fchip('fd', 'undated', 'Sin fecha', f.fd) + '</div>';
    if (vs('ambito').g === 'sub' && subs.length) f.sub = '';
    if (vs('ambito').g === 'sub' && subs.length) h += '<div class="chips fl"><button class="chip" data-a="subman" data-v="' + esc(ui.scope) + '">✎ Editar subcategorías</button></div>';
    else h += '<div class="chips fl">' + fchip('sub', '', 'Todas las subcategorías', f.sub) + subs.map(function (x) { return fchip('sub', x.id, esc(x.name), f.sub); }).join('') +
      (subs.length ? fchip('sub', '-', 'Sin subcategoría', f.sub) : '') + '<button class="chip" data-a="subman" data-v="' + esc(ui.scope) + '">✎ Editar subcategorías</button></div>';
    return h + '<div id="amb-res">' + ambResults() + '</div>';
  }

  var CAL_SCOPE = null; // v39: en el calendario de un ámbito, solo sus tareas
  function hasTasks(d) { return D.tasks.some(function (t) { return !t.deleted && !t.rec && (!CAL_SCOPE || t.scope === CAL_SCOPE) && C.occursOn(t, d); }); }
  /* v39: cada lista se puede ver como «Lista» o «Calendario» (se recuerda por lista en D.meta.lv) */
  function lvMode(k) { return (D.meta.lv && D.meta.lv[k]) === 'cal' ? 'cal' : 'lista'; }
  function lvSeg(k) {
    var m = lvMode(k);
    return '<div class="seg lvseg"><button class="' + (m === 'lista' ? 'on' : '') + '" data-a="lvmode" data-k="' + k + '" data-v="lista">Lista</button>' +
      '<button class="' + (m === 'cal' ? 'on' : '') + '" data-a="lvmode" data-k="' + k + '" data-v="cal">Horario</button></div>';
  }
  function monthCal() {
    ui.calMonth = ui.calMonth || ui.calSel.slice(0, 7);
    var dh = ''; DL.forEach(function (l) { dh += '<div class="wd">' + l + '</div>'; });
    var first = ui.calMonth + '-01', p = first.split('-'), start = C.mondayOf(first), cells = '';
    for (var i = 0; i < 42; i++) { var d = C.addDays(start, i); if (i >= 35 && d.slice(0, 7) !== ui.calMonth) break; cells += dayCell(d, ui.calMonth); }
    // v69 (pedido por el usuario, como Google Calendar): botón con el día de hoy arriba y, debajo del mes, una tira de meses que se desliza de lado (con el año entre diciembre y enero); un toque salta a ese mes
    var td = C.today(), tdm = td.slice(0, 7);
    return '<div class="calswipe"><div class="calhead"><button class="ar" data-a="calmove" data-n="-1" aria-label="Mes anterior">‹</button><span class="name">' +
      MESES[+p[1] - 1] + ' ' + p[0] + '</span><span class="calhr">' + (ui.calMonth !== tdm || (ui.view !== 'hoy' && ui.calSel !== td) ? '<button class="caltd" data-a="caltoday" aria-label="Ir a hoy">' + C.parse(td).getDate() + '</button>' : '') +
      '<button class="ar" data-a="calmove" data-n="1" aria-label="Mes siguiente">›</button></span></div><div class="calgrid">' + dh + cells + '</div></div>' + monthStrip();
  }
  var MCORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function monthStrip() {
    var b = C.parse(ui.calMonth + '-01'), y0 = b.getFullYear(), m0 = b.getMonth(), h = '', tdm = C.today().slice(0, 7);
    for (var i = -12; i <= 24; i++) {
      var dd = new Date(y0, m0 + i, 1), k = C.fmt(dd).slice(0, 7);
      if (dd.getMonth() === 0) h += '<span class="msy">' + dd.getFullYear() + '</span>';
      h += '<button class="msm' + (k === ui.calMonth ? ' on' : '') + (k === tdm ? ' mshoy' : '') + '" data-a="calgo" data-v="' + k + '">' + MCORTO[dd.getMonth()] + '</button>';
    }
    return '<div class="mstrip">' + h + '</div>';
  }
  function calGo(k) {
    var p = k.split('-');
    ui.calMonth = k;
    ui.calSel = k + '-' + C.pad(Math.min(C.parse(ui.calSel).getDate(), C.dim(+p[0], +p[1])));
    render();
  }
  function p7Cal() {
    var td = C.today(), sel = ui.p7sel && ui.p7sel > td && ui.p7sel <= C.addDays(td, 7) ? ui.p7sel : C.addDays(td, 1), cs = '';
    ui.p7sel = sel;
    for (var i = 1; i <= 7; i++) {
      var d = C.addDays(td, i), n = C.tasksOn(D, d).filter(function (x) { return !C.getState(x.t, x.d); }).length;
      cs += '<button class="p7d' + (d === sel ? ' sel' : '') + '" data-a="p7sel" data-date="' + d + '"><small>' + DL[C.weekday(C.parse(d))] + '</small><b>' + C.parse(d).getDate() + '</b><i>' + (n || '') + '</i></button>';
    }
    return '<div class="p7">' + cs + '</div>' + timeline(sel);
  }
  function dayCell(d, month) {
    var cls = 'day' + (d === C.today() ? ' today' : '') + (d === ui.calSel ? ' sel' : '') + (hasTasks(d) ? ' has' : '') +
      (month && d.slice(0, 7) !== month ? ' out' : '');
    return '<button class="' + cls + '" data-a="calsel" data-date="' + d + '">' + C.parse(d).getDate() + '<span class="dot"></span></button>';
  }
  function calMove(n) {
    var p = ui.calMonth.split('-'), m = new Date(+p[0], +p[1] - 1 + n, 1);
    ui.calMonth = C.fmt(m).slice(0, 7);
    ui.calSel = ui.calMonth + '-' + C.pad(Math.min(C.parse(ui.calSel).getDate(), C.dim(m.getFullYear(), m.getMonth() + 1)));
    render();
  }
  /* Vista de día por horas */
  var HH = 56; // altura de una hora en píxeles
  function fgFor(hex) { // texto oscuro sobre colores claros (amarillo, verde), blanco sobre el resto
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#111114' : '#ffffff';
  }
  function timeline(sel, scope) {
    var items = C.tasksOn(D, sel);
    if (scope) items = items.filter(function (x) { return x.t.scope === scope; });
    var untimed = items.filter(function (x) { return !x.t.time; });
    var gAll = scope ? [] : gOn(sel).filter(function (ev) { return ev.allDay; });
    var gTimed = scope ? [] : gOn(sel).filter(function (ev) { return !ev.allDay; });
    var evs = items.filter(function (x) { return x.t.time; }).map(function (x) {
      var s = mins(x.t.time), e = x.t.end ? mins(x.t.end) : s + 30;
      if (e <= s) e = s + 30;
      return { x: x, s: s, e: Math.min(e, 1440) };
    });
    gTimed.forEach(function (ev) { var m = gMins(ev, sel); evs.push({ g: ev, s: m[0], e: m[1] }); });
    evs.sort(function (a, b) { return a.s - b.s || a.e - b.e; });
    // reparto en columnas para lo que se solapa: los eventos del calendario (bloques grandes) a la izquierda,
    // por orden de calendario y la universidad la última de ellos; las tareas SIEMPRE a la derecha
    function lanes(list) {
      var ends = [];
      list.forEach(function (ev) {
        var c = 0; while (c < ends.length && ends[c] > ev.s) c++;
        ends[c] = ev.e; ev.c = c;
      });
      return ends.length;
    }
    var cluster = [], clEnd = 0;
    function flush() {
      if (!cluster.length) return;
      var gs = cluster.filter(function (ev) { return ev.g; }), ts = cluster.filter(function (ev) { return !ev.g; });
      var ng = lanes(gs), nt = lanes(ts);
      if (ng) { // columnas de Google en orden fijo por calendario
        var cr = [];
        for (var q = 0; q < ng; q++) cr.push({ c: q, r: 99999 });
        gs.forEach(function (ev) { var r = ev.g.calName === 'Universidad' ? 1000 : ev.g.cal; if (r < cr[ev.c].r) cr[ev.c].r = r; });
        var map = {};
        cr.slice().sort(function (p, o) { return p.r - o.r || p.c - o.c; }).forEach(function (o, i) { map[o.c] = i; });
        gs.forEach(function (ev) { ev.c = map[ev.c]; });
      }
      ts.forEach(function (ev) { ev.c += ng; });
      cluster.forEach(function (ev) { ev.n = ng + nt; });
      cluster = [];
    }
    evs.forEach(function (ev) {
      if (cluster.length && ev.s >= clEnd) flush();
      clEnd = cluster.length ? Math.max(clEnd, ev.e) : ev.e;
      cluster.push(ev);
    });
    flush();
    var h = '';
    if (gAll.length) h += '<div class="sec">Todo el día</div>' + gAll.map(function (ev) { return gRow(ev, sel); }).join('');
    if (untimed.length) h += '<div class="sec">Sin hora</div>' + list(untimed, false);
    h += '<div class="sec">' + longDate(sel) + '</div><div class="tl" id="tl" style="height:' + (24 * HH) + 'px">';
    C.zonesOn(D, sel).forEach(function (x) {
      if (scope && x.z.k !== scope) return; // v38: zonas del día (fondo suave del color del ámbito; el sueño sin fondo)
      var zc = zoneColor(x.z.k), top = x.s / 60 * HH, zh = (x.e - x.s) / 60 * HH;
      h += '<div class="zone' + (x.z.k === 'sueno' ? ' sleep' : '') + '" style="--c:' + zc + ';top:' + top + 'px;height:' + zh + 'px"></div>'; // v41: solo el color, sin el nombre
    });
    for (var i = 0; i < 24; i++) {
      h += '<div class="hl" style="top:' + (i * HH) + 'px;height:' + HH + 'px" data-a="slot" data-h="' + i + '"><span>' + C.pad(i) + ':00</span></div>';
    }
    var td0 = C.today(), nm0 = new Date().getHours() * 60 + new Date().getMinutes();
    evs.forEach(function (ev) {
      if (ev.g) {
        var gtop = ev.s / 60 * HH, ght = Math.max((ev.e - ev.s) / 60 * HH - 2, 28);
        var gpast = sel < td0 || (sel === td0 && ev.e <= nm0); // v58: los eventos de Google ya pasados se ven como las tareas hechas (más apagados)
        h += '<div class="ev gcal' + (gpast ? ' past' : '') + '" style="--c:' + gcol(ev.g) + ';--fg:#ffffff;text-shadow:0 1px 2px rgba(0,0,0,.55);top:' + gtop + 'px;height:' + ght + 'px;left:calc(54px + (100% - 58px) * ' + ev.c + ' / ' + ev.n +
          ');width:calc((100% - 58px) / ' + ev.n + ' - 3px)"><div class="evb"><div class="evt">' + esc(ev.g.title) + '</div><div class="evm">' + hm(ev.s) + '–' + hm(ev.e) + (ev.g.location ? ' · ' + esc(ev.g.location) : '') + '</div></div></div>';
        return;
      }
      var t = ev.x.t, sc = C.scopeById(t.scope), st = C.getState(t, sel);
      var top = ev.s / 60 * HH, ht = Math.max((ev.e - ev.s) / 60 * HH - 2, 28);
      h += '<div class="ev ' + esc(st || '') + (ev.e - ev.s <= 30 ? ' short' : '') + '" data-tl="' + esc(t.id) + '" style="--c:' + sc.color + ';--fg:' + fgFor(sc.color) + ';top:' + top + 'px;height:' + ht + 'px;left:calc(54px + (100% - 58px) * ' + ev.c + ' / ' + ev.n +
        ');width:calc((100% - 58px) / ' + ev.n + ' - 3px)"><button class="evchk" data-a="toggle" data-id="' + esc(t.id) + '" data-date="' + sel + '" aria-label="Completar">' +
        (st === 'done' ? '✓' : st === 'wontdo' ? '✕' : '') + '</button><div class="evb" data-a="edit" data-id="' + esc(t.id) + '" data-date="' + sel + '"><div class="evt">' + esc(t.title) +
        '</div><div class="evm">' + esc(t.time + (t.end ? '–' + t.end : '')) + '</div></div></div>';
    });
    if (sel === C.today()) {
      var now = new Date(), nm = now.getHours() * 60 + now.getMinutes();
      h += '<div class="now" style="top:' + (nm / 60 * HH) + 'px"></div>';
    }
    ui.tlFocus = sel === C.today() ? new Date().getHours() * 60 + new Date().getMinutes() : evs.length ? evs[0].s : 7 * 60; // v42: hoy, en la línea de la hora actual
    return h + '</div>';
  }

  /* ============ 4. FORMULARIO DE TAREA, NOTAS Y MOVER ============ */
  // Poner en un día una tarea del buzón, sin abrirla
  var qsId = null;
  function openQS(id) {
    var t = findTask(id), td = C.today(); qsId = id;
    var opts = [['Hoy', td], ['Mañana', C.addDays(td, 1)], ['Pasado', C.addDays(td, 2)], ['Sig. lunes', nextMonday(td)]];
    openSheet('<h2>¿Para cuándo?</h2><div class="note" style="margin:-6px 0 12px">' + esc(t.title) + '</div><div class="qd">' +
      opts.map(function (o) { return '<button data-a="qsday" data-date="' + o[1] + '">' + o[0] + '<small>' + esc(dayWordAbs(o[1])) + '</small></button>'; }).join('') + '</div>' +
      '<div class="row" style="margin-top:6px"><div style="flex:1.4"><div class="lbl">Otro día</div><input type="date" id="qs-d" min="' + td + '"></div><div style="flex:1"><div class="lbl">Hora (opcional)</div><input type="time" id="qs-t"></div></div>' +
      '<div class="actions"><button class="btn primary" data-a="qsgo">Poner en ese día</button><button class="btn" data-a="close">Cancelar</button></div>');
  }
  function setQS(d, time) {
    var t = findTask(qsId); if (!t || !d) return;
    C.unpin(D, t); t.date = d; if (time) t.time = time;
    ui.lastScope = t.scope;
    save(); closeSheet(); render();
  }
  function defaultDate() {
    if (ui.view === 'hoy') return ui.hoyDate || C.today(); // v52: si estás viendo otro día, la tarea nueva es para ese día
    return null;
  }
  /* ---------- Formulario de tarea (compacto, con desplegables) ---------- */
  var IC = {
    cal: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    flag: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>',
    note: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7M9 8h3"/></svg>',
    clock: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>'
  };
  // Toma lo que muestra el campo «cada N …» si está a la vista
  function readEvery() { if ($('f-n')) form.n = Math.max(1, parseInt($('f-n').value, 10) || 1); if ($('f-unit')) form.unit = $('f-unit').value; }
  function formRec() { return form.recType ? { type: form.recType, days: form.days, n: form.n, unit: form.unit } : null; }
  function timeText() { return form.time ? (form.end ? form.time + '–' + form.end : form.time) : ''; }

  /* v53: hora con rueda (como la del iPhone). En el panel Fecha hay dos filas, «Hora de inicio» y «Hora de fin»; al tocarlas
     sale una rueda gris con horas y minutos. Si no había hora, la de inicio empieza en la próxima hora en punto y la de fin,
     una hora después. Si cambias el inicio, el fin se mueve con él (misma duración). */
  var WH_IT = 36, WH_REP = 7;
  function nextHour() { var h = new Date().getHours() + 1; return C.pad(Math.min(h, 23)) + ':00'; }
  function plusHour(t) { return hm(Math.min(mins(t) + 60, 1439)); }
  function setStart(v) {
    if (form.time && form.end) { var dur = mins(form.end) - mins(form.time), ne = mins(v) + dur; form.end = dur > 0 && ne < 1440 ? hm(ne) : null; }
    form.time = v;
    if (!form.date) form.date = C.today();
  }
  function wheelCol(k, n) {
    var h = '';
    for (var r = 0; r < WH_REP; r++) for (var i = 0; i < n; i++) h += '<div class="whi" data-a="whi" data-v="' + (r * n + i) + '">' + C.pad(i) + '</div>';
    return '<div class="whc" data-k="' + k + '" data-n="' + n + '">' + h + '</div>';
  }
  function paintWheel(col) {
    var c = col.scrollTop / WH_IT, kids = col.children, a = Math.max(0, Math.floor(c) - 4), b = Math.min(kids.length - 1, Math.ceil(c) + 4);
    for (var i = a; i <= b; i++) {
      var d = i - c, el = kids[i];
      el.style.transform = 'rotateX(' + (-d * 21).toFixed(1) + 'deg)';
      el.style.opacity = Math.max(0.2, 1 - Math.abs(d) * 0.3).toFixed(2);
      el.classList.toggle('on', Math.round(c) === i);
    }
  }
  function wheelSettle(col) {
    if (!form || !form.wheel) return;
    var n = +col.dataset.n, idx = Math.round(col.scrollTop / WH_IT), val = ((idx % n) + n) % n, mid = Math.floor(WH_REP / 2) * n + val;
    if (Math.abs(idx - mid) >= n) { col.scrollTop = mid * WH_IT; paintWheel(col); } // vuelta infinita: se recoloca en el centro
    var w = form.wheel, cur = (w === 's' ? form.time : form.end) || '00:00';
    var nv = col.dataset.k === 'h' ? C.pad(val) + ':' + cur.slice(3, 5) : cur.slice(0, 2) + ':' + C.pad(val);
    if (nv === cur) return;
    if (w === 's') setStart(nv); else form.end = nv;
    drawDT();
  }
  function closeWheel() {
    var x = $('tk-wheel'); if (x) x.remove();
    [].forEach.call(document.querySelectorAll('.wcatch'), function (c) { c.remove(); });
    if (form) form.wheel = null;
  }
  function openWheel(w) {
    closeWheel();
    if (!form.time) setStart(nextHour());
    if (w === 'e' && !form.end) form.end = plusHour(form.time);
    form.wheel = w; form.dtOpen = null;
    drawDT();
    var v = w === 's' ? form.time : form.end, dv = $('dt-view'), box = document.createElement('div'), cat = document.createElement('div');
    cat.className = 'wcatch'; cat.setAttribute('data-a', 'wclose');
    box.className = 'whl'; box.id = 'tk-wheel';
    box.innerHTML = '<div class="whband"></div>' + wheelCol('h', 24) + '<div class="whdots">:</div>' + wheelCol('m', 60);
    dv.appendChild(cat); dv.appendChild(box);
    // Encima de la fila (como en TickTick); si no cabe, debajo
    var row = document.querySelector('.dtcard .frw[data-v="' + (w === 's' ? 'ts' : 'te') + '"]'), vr = dv.getBoundingClientRect(), rr = row.getBoundingClientRect();
    var top = rr.top - vr.top - box.offsetHeight - 6;
    if (rr.top - box.offsetHeight - 6 < 8) top = rr.bottom - vr.top + 6;
    box.style.top = top + 'px';
    [].forEach.call(box.querySelectorAll('.whc'), function (col) {
      var n = +col.dataset.n, cur = col.dataset.k === 'h' ? +v.slice(0, 2) : +v.slice(3, 5);
      col.scrollTop = (Math.floor(WH_REP / 2) * n + cur) * WH_IT;
      paintWheel(col);
      col.addEventListener('scroll', function () {
        if (!col._raf) col._raf = requestAnimationFrame(function () { col._raf = 0; paintWheel(col); });
        clearTimeout(col._t); col._t = setTimeout(function () { wheelSettle(col); }, 140);
      }, { passive: true });
    });
  }
  // Iconos del formulario (también los usa el de objetivos)
  var FI = {
    where: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    date: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    time: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    rec: '<svg viewBox="0 0 24 24"><path d="M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4"/></svg>',
    rem: '<svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0"/></svg>',
    prio: '<svg viewBox="0 0 24 24"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>',
    tag: '<svg viewBox="0 0 24 24"><path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>',
    x: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/></svg>',
    move: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M10 15h6M13 12l3 3-3 3"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
    eye: '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    eyeoff: '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6C3.9 8.4 2 12 2 12s4 7 10 7c1.8 0 3.4-.5 4.8-1.3M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>'
  };
  var PRIOS = [[0, 'Ninguna', '#8d8d96'], [1, 'Baja', '#4a9bff'], [2, 'Media', '#f5c518'], [3, 'Alta', '#ff4d4d']];
  // v47: el valor de Ámbito y Fecha va en una «píldora» grande con el color del ámbito
  function scopePill(sc, sb) {
    return '<span class="fpill" style="--c:' + sc.color + '"><i class="sw"></i>' + esc(sc.name) + (sb ? '<span class="fsep">›</span>' + esc(sb.name) : '') + '</span>';
  }
  /* ---------- v53: tarea nueva (barra compacta sobre el teclado) y ficha de una tarea (como TickTick) ---------- */
  var TI = {
    back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.8" style="fill:currentColor;stroke:none"/><circle cx="12" cy="12" r="1.8" style="fill:currentColor;stroke:none"/><circle cx="19" cy="12" r="1.8" style="fill:currentColor;stroke:none"/></svg>',
    updown: '<svg viewBox="0 0 24 24"><path d="M8 9.5l4-4 4 4M8 14.5l4 4 4-4"/></svg>',
    send: '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
    grip: '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    pin: '<svg viewBox="0 0 24 24"><path d="M9 3h6l-1 6 4 3v2H6v-2l4-3zM12 14v7"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
    inbox: '<svg viewBox="0 0 24 24"><path d="M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5"/></svg>',
    note: '<svg viewBox="0 0 24 24"><path d="M5 5h14M5 10h14M5 15h9"/><path d="M15 19l2 2 4-4"/></svg>',
    tend: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5h4"/></svg>',
    cal: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
  };
  function flagSvg(p) {
    p = p || 0;
    return '<svg class="flg" viewBox="0 0 24 24" style="color:' + (p ? PRIOS[p][2] : 'currentColor') + '"><path d="M5 21V4M5 4h11l-2 4 2 4H5"' + (p ? ' style="fill:currentColor;fill-opacity:.28"' : '') + '/></svg>';
  }
  var PRIO_TXT = { 3: 'Prioridad alta', 2: 'Prioridad media', 1: 'Prioridad baja', 0: 'Sin prioridad' };
  function richNotes(h) { return /<(ul|ol|li|b|i|u|h3)\b/i.test(h || ''); }
  function shortWhen() {
    if (!form.date) return form.recType ? '↻' : '';
    return dayWord(form.date) + (form.time ? ' ' + timeText() : '') + (form.recType ? ' ↻' : '');
  }

  function openTask(id, ctxDate, preset) {
    var t = id ? findTask(id) : null;
    var date = t ? t.date : (preset && preset.nodate ? null : defaultDate());
    form = {
      id: id, mode: t ? 'edit' : 'new', ctx: ctxDate || (t && t.date) || null,
      // v57: una tarea nueva no trae ámbito (salvo si la creas dentro de un ámbito): hay que elegirlo antes de enviarla
      scope: t ? t.scope : (preset && preset.scope) || (ui.view === 'ambito' ? ui.scope : null),
      sub: t ? (subById(t.sub) ? t.sub : '') : (preset && preset.sub) || '',
      priority: t ? (t.priority || 0) : 0, top: !!(t && t.top),
      date: date || null, time: t && t.time ? t.time : ((preset && preset.time) || null), end: t && t.end ? t.end : null,
      notes: t && t.notes ? t.notes : '',
      recType: t && t.rec ? t.rec.type : '',
      days: t && t.rec && t.rec.days ? t.rec.days.slice() : [],
      n: t && t.rec && t.rec.n ? t.rec.n : 2, unit: t && t.rec && t.rec.unit ? t.rec.unit : 'd',
      rem: t && t.rem ? t.rem.slice() : null,
      calMonth: null, title: t ? t.title : (preset && preset.title) || '', clNew: null,
      idea: !t && !!(preset && preset.idea), fromIdea: !t && preset && preset.fromIdea || null // v60
    };
    form.date0 = form.date;
    if (form.time && !form.date) form.date = C.today();
    drawForm();
    if (!t) { var el = $('f-title'); if (el) el.focus(); setTimeout(function () { var e2 = $('f-title'); if (e2 && document.activeElement !== e2 && !form.dt) e2.focus(); }, 250); }
  }
  function drawForm() {
    closeMenu();
    if (form.mode === 'edit') {
      openSheet('<div id="tk-main" class="dtl"><div class="dhead" id="tk-head"></div>' +
        '<button class="ddate" id="tk-date" data-a="frow" data-v="date"></button>' +
        '<textarea id="f-title" rows="1" placeholder="Título" enterkeyhint="done" autocomplete="off">' + esc(form.title || '') + '</textarea>' +
        '<div class="tk-notesbtn ddesc" id="tk-notesbtn" data-a="tknotes" role="button" tabindex="0"></div>' +
        '<div class="dcl" id="tk-cl"></div></div><div id="dt-view" class="dtv hidden"></div>', 'form2 detail');
      growTitle();
    } else {
      // v60: bombilla a la derecha del título: guarda lo escrito como idea (solo el título) en vez de como tarea
      openSheet('<div id="tk-main" class="cmp"><div class="ctt"><input id="f-title" placeholder="¿Qué te gustaría hacer?" value="' + esc(form.title || '') + '" autocomplete="off" enterkeyhint="send">' +
        (form.fromIdea ? '' : '<button class="cbulb" data-a="tkidea" aria-label="Guardar como idea">' + IC_BULB + '</button>') + '</div>' +
        '<div id="tk-desc"></div><div class="ctb" id="tk-bar"></div></div><div id="dt-view" class="dtv hidden"></div>', 'form2 compose');
    }
    drawDesc();
    refreshTop();
    if (form.mode === 'new') drawIdeaMode();
  }
  function growTitle() { var x = $('f-title'); if (x && x.tagName === 'TEXTAREA') { x.style.height = 'auto'; x.style.height = x.scrollHeight + 'px'; } }
  // Pinta lo que cambia (sin tocar los campos de texto, para no cerrar el teclado)
  function refreshTop() {
    if (!form || !$('tk-main')) return;
    if (form.dt) drawDT();
    if (form.mode === 'edit') {
      if (!$('tk-head')) return;
      $('tk-head').innerHTML = headHtml();
      $('tk-date').innerHTML = dateLine();
      drawCl();
    } else if ($('tk-bar')) { $('tk-bar').innerHTML = barHtml(); updSend(); }
  }
  function updSend() { var b = document.querySelector('.csend'), x = $('f-title'); if (b && x) b.classList.toggle('off', !x.value.trim() || (!form.idea && !form.scope)); }
  function drawIdeaMode() {
    var m = $('tk-main'), x = $('f-title'), b = document.querySelector('.cbulb'); if (!m || !x || !form) return;
    if (form.idea) closeMenu();
    m.classList.toggle('idea', !!form.idea);
    if (b) { b.classList.toggle('on', !!form.idea); b.setAttribute('aria-pressed', form.idea ? 'true' : 'false'); }
    x.placeholder = form.idea ? '¿Qué idea tienes?' : '¿Qué te gustaría hacer?';
    updSend();
    if (document.activeElement !== x && !form.dt) x.focus();
  }
  // v60: guardar una idea nueva (solo el título) en «Por revisar»
  function saveNewIdea(title) {
    var it = { id: C.uid(), title: title.slice(0, 500), created: Date.now(), st: 'rev', at: C.today() };
    if (form.scope) { it.scope = form.scope; if (form.sub) it.sub = form.sub; } // v75: la idea puede llevar ámbito desde la barra (opcional)
    ideasAll().push(it);
    save(); closeSheet(); render();
    toast('Idea guardada en «Por revisar»');
  }
  function barHtml() {
    var sc = C.scopeById(form.scope), sb = subById(form.sub), w = shortWhen();
    return '<button class="ctbb' + (form.date || form.recType ? ' on' : '') + '" data-a="frow" data-v="date" aria-label="Fecha">' + TI.cal + (w ? '<span>' + esc(w) + '</span>' : '') + '</button>' +
      '<button class="ctbb" data-a="pm" data-v="prio" aria-label="Prioridad">' + flagSvg(form.priority) + '</button>' +
      (form.scope ? '<button class="ctbb sc cwhere" data-a="pm" data-v="where" aria-label="Ámbito"><i class="sw" style="background:' + sc.color + '"></i><span>' + esc(sb ? sb.name : sc.name) + '</span></button>' :
        '<button class="ctbb sc none cwhere" data-a="pm" data-v="where" aria-label="Ámbito"><i class="sw"></i><span>Ámbito</span></button>') +
      '<button class="ctbb' + (form.top ? ' on' : '') + '" data-a="pm" data-v="more" aria-label="Más">' + (form.top ? TI.pin : TI.more) + '</button>' +
      '<button class="csend" data-a="savetask" aria-label="Añadir">' + TI.send + '</button>';
  }
  function headHtml() {
    var sc = C.scopeById(form.scope), sb = subById(form.sub);
    return '<button class="rb" data-a="tkback" aria-label="Volver">' + TI.back + '</button>' +
      '<button class="dwhere" data-a="pm" data-v="where"><i class="sw" style="background:' + sc.color + '"></i><span>' + esc(sc.name) + (sb ? ' › ' + esc(sb.name) : '') + '</span>' + TI.updown + '</button>' +
      (form.top ? '<span class="dpin" aria-label="Fijada arriba">' + TI.pin + '</span>' : '') +
      '<div class="rgrp"><button data-a="pm" data-v="prio" aria-label="Prioridad">' + flagSvg(form.priority) + '</button><button data-a="pm" data-v="more" aria-label="Más opciones">' + TI.more + '</button></div>';
  }
  // Línea de la fecha: «Hoy, 22:00» (en rojo si va atrasada) y debajo la repetición y los avisos
  function dateLine() {
    var t = findTask(form.id), show = form.recType && form.ctx && form.date === form.date0 ? form.ctx : form.date;
    if (!show) return TI.cal + '<div><b class="dim">Fecha y recordatorio</b></div>';
    var st = t ? C.getState(t, form.ctx || t.date) : null, late = show < C.today() && !st;
    var sub = [], nr = remsOf(form.rem, !!form.time);
    if (form.recType) sub.push(recLabel(formRec()) + ' ↻');
    if (nr.length) sub.push('🔔 ' + remLabel(form.rem, !!form.time));
    return TI.cal + '<div><b' + (late ? ' class="late"' : '') + '>' + esc(dayWord(show) + (dayWord(show).indexOf(',') < 0 ? ', ' + shortDate(show) : '') + (form.time ? ', ' + timeText() : '')) + '</b>' +
      (sub.length ? '<small>' + esc(sub.join(' · ')) + '</small>' : '') + '</div>';
  }
  // Descripción: en la ficha, el texto de las notas sin las casillas (las casillas salen debajo como subtareas)
  function drawDesc() {
    if (form.mode === 'edit') {
      var nb = $('tk-notesbtn'); if (!nb) return;
      var box = document.createElement('div'); box.innerHTML = notesHtml(form.notes);
      [].forEach.call(box.querySelectorAll('ul.cl'), function (u) { u.remove(); });
      var has = !!box.textContent.trim();
      nb.classList.toggle('has', has);
      nb.innerHTML = has ? '<div class="nrich npv">' + box.innerHTML + '</div>' : '<span class="nt">Descripción</span>';
      return;
    }
    var dd = $('tk-desc'); if (!dd) return;
    if (richNotes(form.notes)) { dd.innerHTML = '<div class="tk-notesbtn" id="tk-notesbtn" data-a="tknotes" role="button" tabindex="0"></div>'; drawNotesBtn(); }
    else {
      var tmp = document.createElement('div'); tmp.innerHTML = String(form.notes || '').replace(/<br\s*\/?>/gi, '\n');
      dd.innerHTML = '<textarea id="f-desc" rows="1" placeholder="Descripción">' + esc(tmp.textContent) + '</textarea>';
      growDesc();
    }
  }
  function growDesc() { var x = $('f-desc'); if (x) { x.style.height = 'auto'; x.style.height = Math.min(x.scrollHeight, 120) + 'px'; } }

  /* Subtareas: son las casillas (☐) de las notas. Se marcan, se escriben, se borran (dejándolas vacías) y se ordenan arrastrando ≡ */
  function clTask() { return findTask(form.id); }
  function drawCl() {
    var el = $('tk-cl'); if (!el) return;
    var t = clTask(), d = form.ctx || (t && t.date), items = clItems({ notes: form.notes }), h = '';
    var newRow = '<div class="dcli nw"><span class="dcb"></span><input class="dclx" data-i="new" placeholder="Subtarea" enterkeyhint="next" autocomplete="off"><span class="dclh"></span></div>';
    if (form.clNew === -1) h += newRow;
    items.forEach(function (x, i) {
      var on = t ? clDone(t, d, i, items) : x.done;
      h += '<div class="dcli' + (on ? ' on' : '') + '" data-i="' + i + '"><button class="dcb" data-a="dclt" data-v="' + i + '" aria-label="Marcar"></button>' +
        '<input class="dclx" data-i="' + i + '" value="' + esc(x.txt) + '" enterkeyhint="next" autocomplete="off"><span class="dclh" aria-label="Mover">' + TI.grip + '</span></div>';
      if (form.clNew === i) h += newRow;
    });
    if (form.clNew != null && form.clNew >= items.length) h += newRow;
    el.innerHTML = h + '<button class="dcladd" data-a="dcladd"><span>＋</span>Añadir subtarea</button>';
  }
  function clMutate(fn) {
    var t = clTask(); if (!t) return;
    var box = document.createElement('div'); box.innerHTML = notesHtml(t.notes);
    var map = fn(box, [].slice.call(box.querySelectorAll('ul.cl > li')));
    [].forEach.call(box.querySelectorAll('ul.cl'), function (u) { if (!u.children.length) u.remove(); });
    var h = notesHtml(box.innerHTML); if (h) t.notes = h; else delete t.notes;
    if (map && t.cl) {
      Object.keys(t.cl).forEach(function (k) { t.cl[k] = t.cl[k].map(map).filter(function (i) { return i >= 0; }); if (!t.cl[k].length) delete t.cl[k]; });
      if (!Object.keys(t.cl).length) delete t.cl;
    }
    form.notes = t.notes || ''; save(); render();
  }
  // Guarda lo escrito en una subtarea. Devuelve qué ha pasado para colocar el cursor.
  function clCommit(inp) {
    if (!inp || inp.dataset.done || !form) return null;
    inp.dataset.done = '1';
    var v = inp.value.replace(/\s+/g, ' ').trim(), i = inp.dataset.i, items = clItems({ notes: form.notes });
    if (i === 'new') {
      var after = form.clNew; form.clNew = null;
      if (!v) return { empty: true };
      var at = Math.min(after, items.length - 1);
      clMutate(function (box, lis) {
        var li = document.createElement('li'); li.textContent = v;
        if (!lis.length) { var ul = document.createElement('ul'); ul.className = 'cl'; ul.appendChild(li); box.appendChild(ul); }
        else if (at < 0) lis[0].parentNode.insertBefore(li, lis[0]);
        else lis[at].parentNode.insertBefore(li, lis[at].nextSibling);
        return function (j) { return j > at ? j + 1 : j; };
      });
      return { added: at + 1 };
    }
    i = +i;
    if (!items[i] || items[i].txt === v) return {};
    clMutate(function (box, lis) {
      if (v) { lis[i].textContent = v; return null; }
      lis[i].remove();
      return function (j) { return j === i ? -1 : j > i ? j - 1 : j; };
    });
    return v ? {} : { removed: i };
  }
  function flushCl() { var a = document.activeElement; if (a && a.classList && a.classList.contains('dclx')) clCommit(a); }
  var clDrag = null;
  document.addEventListener('pointerdown', function (e) {
    var hd = e.target.closest && e.target.closest('.dclh'); if (!hd || !form) return;
    var row = hd.closest('.dcli'); if (!row || row.classList.contains('nw')) return;
    e.preventDefault(); flushCl();
    row = document.querySelector('.dcli[data-i="' + row.dataset.i + '"]'); if (!row) return;
    clDrag = { row: row, start: [].map.call(document.querySelectorAll('#tk-cl .dcli:not(.nw)'), function (r) { return r.dataset.i; }).join(',') };
    row.classList.add('lift');
    if (navigator.vibrate) navigator.vibrate(10);
  });
  document.addEventListener('pointermove', function (e) {
    if (!clDrag) return;
    e.preventDefault();
    var y = e.clientY, row = clDrag.row, box = row.parentNode, sibs = [].filter.call(box.querySelectorAll('.dcli:not(.nw)'), function (x) { return x !== row; }), tg = null;
    for (var i = 0; i < sibs.length; i++) { var rc = sibs[i].getBoundingClientRect(); if (y < rc.top + rc.height / 2) { tg = sibs[i]; break; } }
    if (tg) { if (row.nextElementSibling !== tg) box.insertBefore(row, tg); }
    else { var last = sibs[sibs.length - 1]; if (last && last.nextElementSibling !== row) box.insertBefore(row, last.nextElementSibling); }
  }, { passive: false });
  function clDragEnd() {
    if (!clDrag) return;
    var c = clDrag; clDrag = null; c.row.classList.remove('lift');
    var order = [].map.call(document.querySelectorAll('#tk-cl .dcli:not(.nw)'), function (r) { return +r.dataset.i; });
    if (order.join(',') === c.start) return;
    var t = clTask(); if (!t) return;
    clReorder(t, order); form.notes = t.notes || ''; save(); render(); drawCl();
  }
  document.addEventListener('pointerup', clDragEnd);
  document.addEventListener('pointercancel', clDragEnd);

  /* ---------- Menús emergentes (prioridad, ámbito y «⋯»), como los de TickTick ---------- */
  function closeMenu() {
    var m = $('tk-menu'); if (m) m.remove();
    [].forEach.call(document.querySelectorAll('.pmc'), function (c) { c.remove(); });
    if (form) form.menu = null;
  }
  function menuHtml(k) {
    var h = '', ck = '<span class="ck">' + TI.check + '</span>';
    if (k === 'prio') {
      [3, 2, 1, 0].forEach(function (p) { h += '<button class="pmi" data-a="pmprio" data-v="' + p + '">' + flagSvg(p) + '<span>' + PRIO_TXT[p] + '</span>' + ((form.priority || 0) === p ? ck : '') + '</button>'; });
    } else if (k === 'where') {
      // v54: solo los ámbitos; las subcategorías salen debajo del ámbito que tocas (el de la tarea, al abrir)
      if (form.wx == null) form.wx = form.scope;
      C.SCOPES.forEach(function (s) {
        var subs = subsOf(s.id).filter(function (x) { return !x.archived || x.id === form.sub; }), ex = form.wx === s.id && subs.length;
        h += '<button class="pmi' + (form.scope === s.id ? ' cur' : '') + '" data-a="pmwhere" data-v="' + s.id + '|"><i class="sw" style="background:' + s.color + '"></i><span>' + esc(s.name) + '</span>' +
          (form.scope === s.id && !form.sub ? ck : '') + (subs.length ? '<span class="pmch' + (ex ? ' open' : '') + '">›</span>' : '') + '</button>';
        if (ex) subs.forEach(function (x) {
          h += '<button class="pmi sub" data-a="pmwhere" data-v="' + s.id + '|' + esc(x.id) + '" style="--c:' + s.color + '"><i class="sd"></i><span>' + esc(x.name) + '</span>' + (form.sub === x.id ? ck : '') + '</button>';
        });
      });
      h += '<div class="pmsep"></div><button class="pmi muted" data-a="subman" data-v="' + esc(form.scope) + '">' + FI.edit + '<span>Crear o editar subcategorías</span></button>';
    } else if (form.mode === 'new') {
      h += '<button class="pmi" data-a="tknotes">' + TI.note + '<span>Notas y casillas</span></button>' +
        '<button class="pmi" data-a="tktop">' + TI.pin + '<span>' + (form.top ? 'Quitar de arriba' : 'Fijar arriba') + '</span></button>';
    } else {
      var t = findTask(form.id), st = C.getState(t, form.ctx || t.date), fm = focusOfTask(t.id);
      if (secOn('enfoque')) h += '<button class="pmi" data-a="tkfocus">' + FI.play.replace('<svg', '<svg style="fill:currentColor;stroke:none"') + '<span>Empezar enfoque' + (fm ? ' <small>· llevas ' + fmtDur(fm) + '</small>' : '') + '</span></button>';
      h += '<button class="pmi" data-a="tktop">' + TI.pin + '<span>' + (form.top ? 'Quitar de arriba' : 'Fijar arriba') + '</span></button>' +
        '<button class="pmi" data-a="tkdup">' + TI.copy + '<span>Duplicar</span></button>';
      if (t.rec && form.ctx && !st) h += '<button class="pmi" data-a="mvopen">' + FI.move + '<span>Mover solo esta vez…</span></button>';
      if (form.date && !form.recType) h += '<button class="pmi" data-a="tkinbox">' + TI.inbox + '<span>Quitar fecha (a Ideas › Activas)</span></button>';
      h += '<button class="pmi" data-a="wontdo">' + FI.x + '<span>' + (st === 'wontdo' ? 'Quitar «No lo haré»' : 'No lo haré') + '</span></button><div class="pmsep"></div>';
      if (t.rec && form.ctx) h += '<button class="pmi danger" data-a="delone">' + FI.trash + '<span>Eliminar solo el ' + esc(shortDate(form.ctx)) + '</span></button>';
      h += '<button class="pmi danger" data-a="deltask">' + FI.trash + '<span>' + (t.rec ? 'Eliminar toda la serie' : 'Eliminar') + '</span></button>';
    }
    return h;
  }
  function openMenu(k, anchor) {
    flushCl(); closeMenu();
    form.menu = k;
    var s = $('sheet'), m = document.createElement('div'), c = document.createElement('div');
    c.className = 'pmc'; c.setAttribute('data-a', 'pmclose');
    m.className = 'pmenu pm-' + k; m.id = 'tk-menu'; m.innerHTML = menuHtml(k);
    s.appendChild(c); s.appendChild(m);
    var sr = s.getBoundingClientRect(), ar = anchor.getBoundingClientRect(), mw = m.offsetWidth, top, room;
    var right = ar.left - sr.left > sr.width / 2;
    var left = right ? ar.right - sr.left - mw : ar.left - sr.left;
    m.style.left = Math.max(10, Math.min(left, sr.width - mw - 10)) + 'px';
    if (form.mode === 'new') { // encima de la barra (el teclado sigue abierto)
      room = ar.top - sr.top - 16; m.style.maxHeight = room + 'px';
      top = ar.top - sr.top - Math.min(m.offsetHeight, room) - 8;
    } else { room = sr.height - (ar.bottom - sr.top) - 24; m.style.maxHeight = room + 'px'; top = ar.bottom - sr.top + 8; }
    m.style.top = Math.max(8, top) + 'px';
  }
  function drawNotesBtn() {
    var nb = $('tk-notesbtn'); if (!nb) return;
    var nh = notesHtml(form.notes), empty = 'goalId' in form ? 'Escribe notas o una lista de pasos (☐ Casillas)' : 'Añadir notas';
    nb.classList.toggle('has', !!nh);
    var keep = nb.querySelector('.npv'), sc0 = keep ? keep.scrollTop : 0;
    nb.innerHTML = nh ? '<div class="np"><div class="nrich npv">' + nh + '</div></div>' : '<span class="nt">' + empty + '</span>';
    if (nb.querySelector('.npv')) nb.querySelector('.npv').scrollTop = sc0;
  }
  /* Panel «Fecha» (como TickTick): atajos, calendario y, debajo, Hora de inicio, Hora de fin, Recordatorio y Repetir.
     ✕ deshace lo cambiado aquí, ✓ lo acepta y «Limpiar» deja la tarea sin fecha. */
  var QI = {
    today: function () { return '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4"/><text x="12" y="16.2" text-anchor="middle" font-size="9" font-weight="700" style="fill:currentColor;stroke:none">' + new Date().getDate() + '</text></svg>'; },
    tomorrow: '<svg viewBox="0 0 24 24"><path d="M4 18h16M7 18a5 5 0 0 1 10 0M12 4v3M5.2 9.2l1.6 1.6M18.8 9.2l-1.6 1.6M12 10.5V7"/></svg>',
    monday: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4"/><text x="12" y="16" text-anchor="middle" font-size="8" font-weight="700" style="fill:currentColor;stroke:none">L</text></svg>',
    none: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 8l8 8M16 8l-8 8"/></svg>'
  };
  function openDT() {
    flushCl(); closeMenu();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    form.snap = { date: form.date, time: form.time, end: form.end, recType: form.recType, days: form.days.slice(), n: form.n, unit: form.unit, rem: form.rem ? form.rem.slice() : null };
    form.dt = true; form.dtOpen = null; form.calMonth = null;
    var v = $('dt-view');
    v.innerHTML = '<div class="dth"><button class="dtb" data-a="dtcancel" aria-label="Cancelar">✕</button><b class="dtpill">Fecha</b><button class="dtb ok" data-a="dtok" aria-label="Aceptar">' + TI.check + '</button></div>' +
      '<div id="dt-q"></div><div id="dt-cal" class="mini"></div>' +
      '<div class="fcard dtcard">' +
      '<button class="frw" data-a="dtrow" data-v="ts"><span class="fic">' + FI.time + '</span><span class="fl">Hora de inicio</span><span class="fv" id="dtv-ts"></span></button>' +
      '<button class="frw" data-a="dtrow" data-v="te"><span class="fic">' + TI.tend + '</span><span class="fl">Hora de fin</span><span class="fv" id="dtv-te"></span></button>' +
      '<button class="frw" data-a="dtrow" data-v="rem"><span class="fic">' + FI.rem + '</span><span class="fl">Recordatorio</span><span class="fv" id="dtv-rem"></span></button>' +
      '<div class="fpan hidden" id="dtp-rem"></div>' +
      '<button class="frw" data-a="dtrow" data-v="rec"><span class="fic">' + FI.rec + '</span><span class="fl">Repetir</span><span class="fv" id="dtv-rec"></span></button>' +
      '<div class="fpan hidden" id="dtp-rec"></div></div>' +
      '<div class="note dtnote" id="dt-note"></div>' +
      '<button class="dtclear" data-a="dtclear">Limpiar</button>';
    v.classList.remove('hidden');
    v.closest('.panel').classList.add('dtmode');
    v.closest('.panel').scrollTop = 0;
    drawDT();
  }
  function closeDT() {
    closeWheel();
    form.dt = false; form.dtOpen = null;
    var v = $('dt-view'); if (!v) return;
    v.closest('.panel').classList.remove('dtmode');
    v.innerHTML = ''; v.classList.add('hidden');
    refreshTop();
  }
  var UD = '<span class="ud"><svg viewBox="0 0 24 24"><path d="M8 9.5l4-4 4 4M8 14.5l4 4 4-4"/></svg></span>';
  function drawDT() {
    if (!$('dt-q')) return;
    var td = C.today(), mon = nextMonday(td), o = form.dtOpen;
    $('dt-q').innerHTML = '<div class="qd ic">' + [['today', 'Hoy', td, QI.today()], ['tomorrow', 'Mañana', C.addDays(td, 1), QI.tomorrow], ['monday', 'Siguiente lunes', mon, QI.monday], ['none', 'Sin fecha', null, QI.none]].map(function (x) {
      return '<button class="' + ((x[2] ? form.date === x[2] : !form.date) ? 'on' : '') + '" data-a="fdate" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>';
    var month = form.calMonth || (form.date || td).slice(0, 7), p = month.split('-'), start = C.mondayOf(month + '-01'), cells = '';
    for (var i = 0; i < 42; i++) {
      var d = C.addDays(start, i); if (i >= 35 && d.slice(0, 7) !== month) break;
      cells += d.slice(0, 7) !== month ? '<span class="day out"></span>' :
        '<button class="day' + (d === td ? ' today' : '') + (d === form.date ? ' sel' : '') + '" data-a="fdpick" data-date="' + d + '"><span>' + C.parse(d).getDate() + '</span></button>';
    }
    $('dt-cal').innerHTML = '<div class="calhead"><button class="ar" data-a="fcalmove" data-n="-1" aria-label="Mes anterior">‹</button><span class="name">' + MESES[+p[1] - 1] + (p[0] !== td.slice(0, 4) ? ' ' + p[0] : '') +
      '</span><button class="ar" data-a="fcalmove" data-n="1" aria-label="Mes siguiente">›</button></div><div class="calgrid">' + DL.map(function (l) { return '<span class="wd">' + l + '</span>'; }).join('') + cells + '</div>';
    var bad = !!(form.end && form.time && form.end <= form.time);
    var tv = function (k, val) {
      var row = document.querySelector('.dtcard .frw[data-v="' + k + '"]');
      row.classList.toggle('set', !!val); row.classList.toggle('open', form.wheel === (k === 'ts' ? 's' : 'e'));
      $('dtv-' + k).innerHTML = val ? '<b' + (k === 'te' && bad ? ' class="bad"' : '') + '>' + val + '</b><span class="tx" data-a="tclr" data-v="' + k + '" aria-label="Quitar">✕</span>' : '<span class="dim">Ninguna</span>' + UD;
    };
    tv('ts', form.time); tv('te', form.end);
    var nr = remsOf(form.rem, !!form.time);
    var setv = function (k, on, txt) {
      document.querySelector('.dtcard .frw[data-v="' + k + '"]').classList.toggle('set', on);
      $('dtv-' + k).innerHTML = on ? '<b>' + esc(txt) + '</b>' : '<span class="dim">' + esc(txt) + '</span>' + UD;
    };
    setv('rem', !!nr.length, form.date || form.recType ? (nr.length ? remLabel(form.rem, !!form.time) : 'Ninguno') : 'Pon una fecha');
    setv('rec', !!form.recType, recLabel(formRec()) || 'Ninguno');
    ['rem', 'rec'].forEach(function (k) {
      document.querySelector('.dtcard .frw[data-v="' + k + '"]').classList.toggle('open', o === k);
      var el = $('dtp-' + k); el.classList.toggle('hidden', o !== k);
      if (k === 'rem') el.innerHTML = o === k ? panelRem() : '';
      if (k === 'rec') { el.innerHTML = o === k ? panelRec() : ''; if (o === k) drawRecExtra(); }
    });
    $('dt-note').textContent = bad ? 'La hora de fin tiene que ser después de la de inicio.' : (form.time && !form.end ? 'Sin hora de fin, en el «Horario» ocupa 30 min.' : '');
    $('dt-note').classList.toggle('bad', bad);
  }
  // v47: repetición con botones; «Días de la semana» deja elegir lunes, miércoles y viernes, etc.
  function panelRec() {
    return '<div class="chips recs">' +
      [['', 'No se repite'], ['daily', 'Cada día'], ['weekly', 'Días de la semana'], ['monthly', 'Cada mes'], ['yearly', 'Cada año'], ['every', 'Personalizado']]
        .map(function (o) { return '<button class="chip' + (o[0] === (form.recType || '') ? ' on' : '') + '" data-a="frec" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') +
      '</div><div id="f-rec-extra"></div>';
  }
  function dayChips() {
    return '<div class="dpick">' + DL.map(function (l, i) {
      return '<button class="dchip2' + (form.days.indexOf(i) >= 0 ? ' on' : '') + '" data-a="frday" data-v="' + i + '" aria-label="' + DIAS[i] + '">' + l + '</button>';
    }).join('') + '</div>';
  }
  function panelRem() {
    if (!form.date && !form.recType) return '<div class="note" style="margin:2px">Primero pon una fecha: sin fecha no hay cuándo avisarte.</div>';
    var timed = !!form.time, cur = remsOf(form.rem, timed);
    return '<div class="chips rems">' + (timed ? REM_T : REM_D).map(function (o) {
      return '<button class="chip ' + (cur.indexOf(o[0]) >= 0 ? 'on' : '') + '" data-a="frem" data-v="' + o[0] + '">' + o[1] + '</button>';
    }).join('') + '</div><div class="note" style="margin:8px 2px 2px">Puedes marcar varios. ' +
      (timed ? 'Se cuentan desde la hora de inicio.' : 'Como no tiene hora, llegan a las ' + remHour() + '.') +
      (D.meta.avisosOn ? '' : ' Ojo: los avisos están apagados en este dispositivo (Ajustes).') + '</div>';
  }

  function drawRecExtra() {
    var el = $('f-rec-extra'); if (!el) return;
    var ty = form.recType, h = '';
    if (ty === 'weekly') {
      h = '<div class="lbl">¿Qué días?</div>' + dayChips() +
        '<div class="chips dpre"><button class="chip" data-a="frdays" data-v="01234">Lunes a viernes</button><button class="chip" data-a="frdays" data-v="56">Fin de semana</button><button class="chip" data-a="frdays" data-v="0123456">Todos</button></div>';
    } else if (ty === 'every') {
      h = '<div class="row" style="margin-top:10px"><span>Cada</span><input type="number" id="f-n" min="1" max="999" inputmode="numeric" value="' + (+form.n || 1) + '" style="width:76px">' +
        '<select id="f-unit"><option value="d"' + (form.unit === 'd' ? ' selected' : '') + '>días</option><option value="w"' + (form.unit === 'w' ? ' selected' : '') +
        '>semanas</option><option value="m"' + (form.unit === 'm' ? ' selected' : '') + '>meses</option></select></div>' +
        (form.unit === 'w' ? '<div class="lbl">¿Qué días de esas semanas? (si no eliges, el de la fecha)</div>' + dayChips() : '');
    }
    el.innerHTML = h;
  }
  /* ---------- Mover solo esta vez una tarea repetida (y empujar el resto si choca) ---------- */
  var mvs = null; // { id, from, plan }
  function openMove() {
    var t = findTask(mvs.id), td = C.today();
    openSheet('<h2>Mover solo esta vez</h2><div class="note" style="margin:0 0 10px">«' + esc(t.title) + '» · ahora el ' + esc(longDate(mvs.from)) + '. El resto de la serie no cambia.</div>' +
      '<div class="lbl">Nuevo día</div><input id="m-date" type="date" value="' + (mvs.from < td ? td : C.addDays(mvs.from, 1)) + '">' +
      '<div class="chips" style="margin-top:8px"><button class="chip" data-a="mvquick" data-v="0">Hoy</button><button class="chip" data-a="mvquick" data-v="1">Mañana</button></div>' +
      '<div class="note" id="m-msg" style="color:#ff6b6b"></div>' +
      '<div class="actions"><button class="btn primary" data-a="mvgo">Mover</button><button class="btn" data-a="close">Cancelar</button></div>');
  }
  function openMovePreview(t) {
    var mv = mvs.plan;
    openSheet('<h2>Ese día ya hay otra</h2><div class="note" style="margin:0 0 10px">«' + esc(t.title) + '» ya está el ' + esc(longDate(mv[0].to)) +
      '. Para no juntarlas, se empujan las siguientes un día hasta encontrar un día libre:</div><div class="card">' +
      mv.map(function (m) { return '<div class="mvrow"><span>' + esc(longDate(m.from)) + '</span><b>→</b><span>' + esc(longDate(m.to)) + '</span></div>'; }).join('') + '</div>' +
      '<div class="note">Las demás veces de la serie no se tocan. Si prefieres no empujar, las dos se verán como una sola tarea ese día.</div>' +
      '<div class="actions"><button class="btn primary" data-a="mvpush">Empujar el resto</button><button class="btn" data-a="mvmerge">Mover y juntarlas ese día</button><button class="btn" data-a="close">Cancelar</button></div>');
  }
  function doMove(moves) {
    C.applyMoves(findTask(mvs.id), moves);
    save(); closeSheet(); render();
  }
  // v47: si falta el título, se cierra lo desplegado, se sube arriba y se avisa en rojo (antes solo saltaba el teclado)
  function needTitle(fid) {
    var el = $(fid); if (!el) return;
    if (fid === 'f-title') closeMenu();
    var gp = $('gp-where'); if (gp) gp.classList.add('hidden');
    var pn = el.closest('.panel'); if (pn) pn.scrollTop = 0;
    el.classList.remove('need'); void el.offsetWidth; el.classList.add('need');
    el.placeholder = 'Escribe primero un título';
    el.focus();
  }
  // v53: keep = guardar sin cerrar (en la ficha de una tarea los cambios se guardan al momento)
  function saveTask(keep) {
    flushCl();
    var tEl = $('f-title'), title = tEl ? tEl.value.trim() : String(form.title || '').trim(), t0 = form.id ? findTask(form.id) : null;
    if (!title && t0) { title = t0.title; if (tEl) tEl.value = title; } // en la ficha, un título vacío no borra el que había
    if (!title) { needTitle('f-title'); return; }
    if (form.idea && !t0) { saveNewIdea(title); return; }
    if (!form.scope) { // v57: sin ámbito no se crea; se abre el menú para elegirlo
      var wb = document.querySelector('.ctbb.sc');
      if (wb) { wb.classList.remove('need'); void wb.offsetWidth; wb.classList.add('need'); openMenu('where', wb); }
      return;
    }
    readEvery(); // si el campo «cada N» está abierto, se toma lo que muestra
    var date = form.date || null, time = form.time || null, end = form.end || null;
    if (end && !time) { alert('Pon también la hora de inicio, o quita la de fin.'); return; }
    if (end && end <= time) { alert('La hora de fin debe ser posterior a la de inicio.'); return; }
    var ty = form.recType, rec = null;
    if ((ty || time) && !date) date = C.today();
    if (ty === 'weekly') rec = { type: 'weekly', days: form.days.slice().sort() };
    else if (ty === 'every') { rec = { type: 'every', n: Math.max(1, +form.n || 1), unit: form.unit }; if (form.unit === 'w' && form.days.length) rec.days = form.days.slice().sort(); }
    else if (ty) rec = { type: ty };
    var t = form.id ? findTask(form.id) : null, isNew = !t;
    if (!t) { t = { id: C.uid(), created: Date.now() }; D.tasks.push(t); }
    var wasRec = !!t.rec;
    // v52: si cambia de día, de ámbito o de prioridad, vuelve a su sitio normal (lo demás movido a mano no se toca)
    if (!isNew && (t.date !== date || t.scope !== form.scope || (t.priority || 0) !== (form.priority || 0) || !!t.top !== !!form.top)) C.unpin(D, t);
    if (form.top) t.top = true; else delete t.top; // v53: fijada arriba
    t.title = title; t.scope = form.scope; t.sub = (subById(form.sub) && subById(form.sub).scope === form.scope) ? form.sub : null; t.priority = form.priority; t.date = date; t.time = time; t.end = end; t.rec = rec;
    if (form.rem) t.rem = remsOf(form.rem, !!time); else delete t.rem;
    if (form.notes && form.notes.trim()) t.notes = form.notes; else delete t.notes;
    // Al cambiar entre repetitiva y única, los estados anteriores ya no valen.
    if (wasRec !== !!rec) { t.states = {}; t.state = null; t.ex = []; }
    ui.lastScope = form.scope;
    if (isNew && form.fromIdea) { D.ideas = ideasAll().filter(function (x) { return x.id !== form.fromIdea; }); form.fromIdea = null; } // v60: la idea ya es una tarea
    if (keep) { form.title = title; save(); render(); return; }
    save(); closeSheet(); render();
  }
  // Marcar / desmarcar una casilla de las notas desde la vista previa del formulario, sin abrir el editor.
  function togglePreviewCheck(li) {
    var all = [].slice.call($('tk-notesbtn').querySelectorAll('ul.cl > li')), i = all.indexOf(li);
    if (i < 0) return;
    var box = document.createElement('div'); box.innerHTML = notesHtml(form.notes);
    var tgt = box.querySelectorAll('ul.cl > li')[i]; if (!tgt) return;
    tgt.classList.toggle('done'); li.classList.toggle('done');
    form.notes = notesHtml(box.innerHTML);
    saveFormNotes();
  }
  /* ---------- Notas de la tarea (mini editor de texto) ---------- */
  // Guardado: HTML limpio (solo negrita, cursiva, subrayado, título, listas). Las notas antiguas en texto plano se convierten.
  function cleanNode(n) {
    var out = '';
    for (var c = n.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) { out += esc(c.nodeValue); continue; }
      if (c.nodeType !== 1) continue;
      var tg = c.tagName.toLowerCase(), inner = cleanNode(c);
      if (tg === 'b' || tg === 'strong') out += '<b>' + inner + '</b>';
      else if (tg === 'i' || tg === 'em') out += '<i>' + inner + '</i>';
      else if (tg === 'u') out += '<u>' + inner + '</u>';
      else if (tg === 'ul') out += '<ul' + (c.classList.contains('cl') ? ' class="cl"' : '') + '>' + inner + '</ul>';
      else if (tg === 'li') out += '<li' + (c.classList.contains('done') && c.parentNode && c.parentNode.classList && c.parentNode.classList.contains('cl') ? ' class="done"' : '') + '>' + inner + '</li>';
      else if (tg === 'ol') out += '<ol>' + inner + '</ol>';
      else if (tg === 'h1' || tg === 'h2' || tg === 'h3') out += '<h3>' + inner + '</h3>';
      else if (tg === 'br') out += '<br>';
      else if (tg === 'div' || tg === 'p') out += '<div>' + inner + '</div>';
      else out += inner;
    }
    return out;
  }
  function notesHtml(raw) {
    if (!raw || !String(raw).trim()) return '';
    raw = String(raw);
    if (!/<[a-z][\s\S]*>/i.test(raw)) return esc(raw).replace(/\n/g, '<br>');
    var doc = new DOMParser().parseFromString('<body>' + raw + '</body>', 'text/html');
    var h = cleanNode(doc.body);
    var chk = document.createElement('div'); chk.innerHTML = h;
    return chk.textContent.trim() ? h : '';
  }

  var notesVV = null;
  function positionNotes() {
    var p = $('notespage'); if (!p) return;
    var vv = window.visualViewport;
    p.style.top = (vv ? vv.offsetTop : 0) + 'px';
    p.style.height = (vv ? vv.height : window.innerHeight) + 'px';
    if (window.scrollY) window.scrollTo(0, 0);
  }
  function openNotes() {
    if (!form || $('notespage')) return;
    var p = document.createElement('div'); p.id = 'notespage';
    p.innerHTML = '<div class="nhead"><button class="pill sq" data-a="nback">‹ Volver</button><span>Notas</span></div>' +
      '<div class="ntool">' +
      '<button data-cmd="bold" aria-label="Negrita"><b>B</b></button>' +
      '<button data-cmd="italic" aria-label="Cursiva"><i>I</i></button>' +
      '<button data-cmd="underline" aria-label="Subrayado"><u>U</u></button>' +
      '<button data-cmd="title" aria-label="Título">T</button>' +
      '<button data-cmd="insertUnorderedList" aria-label="Lista con viñetas">• Lista</button>' +
      '<button data-cmd="insertOrderedList" aria-label="Lista numerada">1. Lista</button>' +
      '<button data-cmd="check" aria-label="Lista de casillas">☐ Casillas</button></div>' +
      '<div id="f-notes" class="nrich" contenteditable="true" data-ph="Escribe aquí tus anotaciones…"></div>';
    document.body.appendChild(p);
    document.body.classList.add('noscroll');
    var ed = $('f-notes');
    ed.innerHTML = notesHtml(form.notes);
    positionNotes();
    notesVV = positionNotes;
    if (window.visualViewport) { window.visualViewport.addEventListener('resize', notesVV); window.visualViewport.addEventListener('scroll', notesVV); }
    window.addEventListener('scroll', notesVV);
    p.addEventListener('pointerdown', function (e) {
      var b = e.target.closest('[data-cmd]'); if (!b) return;
      e.preventDefault();
      var cmd = b.getAttribute('data-cmd');
      ed.focus();
      if (cmd === 'title') document.execCommand('formatBlock', false, String(document.queryCommandValue('formatBlock')).toLowerCase() === 'h3' ? 'div' : 'h3');
      else if (cmd === 'check') toggleChecklist();
      else document.execCommand(cmd, false, null);
      notesChanged();
    });
    // Tocar el cuadrado de una casilla la marca / desmarca.
    ed.addEventListener('click', function (e) {
      var li = e.target.closest && e.target.closest('li');
      if (!li || !li.parentNode.classList.contains('cl')) return;
      if (e.clientX - li.getBoundingClientRect().left > 32) return;
      li.classList.toggle('done'); notesChanged();
    });
    // Una casilla nueva (Enter) empieza sin marcar.
    ed.addEventListener('input', function (e) {
      if (e.inputType === 'insertParagraph') {
        var sel = window.getSelection(), n = sel && sel.anchorNode, li = n && (n.nodeType === 1 ? n : n.parentNode).closest('li');
        if (li) li.classList.remove('done');
      }
      unstrike(ed);
    });
    // v47: mantener pulsada la casilla y arrastrar cambia el elemento de sitio; un toque la marca
    var cd = null;
    ed.addEventListener('touchstart', function (e) {
      var li = e.target.closest && e.target.closest('li');
      if (!li || !li.parentNode.classList.contains('cl') || e.touches.length !== 1) return;
      var tc = e.touches[0];
      if (tc.clientX - li.getBoundingClientRect().left > 32) return;
      e.preventDefault(); // ni teclado ni lupa: la casilla es solo para marcar o mover
      cd = { li: li, y: tc.clientY, on: false };
      cd.t = setTimeout(function () { if (!cd) return; cd.on = true; li.classList.add('lift'); if (navigator.vibrate) navigator.vibrate(15); }, 350);
    }, { passive: false });
    ed.addEventListener('touchmove', function (e) {
      if (!cd) return;
      e.preventDefault();
      var y = e.touches[0].clientY;
      if (!cd.on) { if (Math.abs(y - cd.y) > 10) { clearTimeout(cd.t); cd = null; } return; }
      var ul = cd.li.parentNode, sibs = [].filter.call(ul.children, function (x) { return x !== cd.li; }), tg = null;
      for (var i = 0; i < sibs.length; i++) { var rc = sibs[i].getBoundingClientRect(); if (y < rc.top + rc.height / 2) { tg = sibs[i]; break; } }
      if (tg) { if (cd.li.nextElementSibling !== tg) ul.insertBefore(cd.li, tg); } else if (ul.lastElementChild !== cd.li) ul.appendChild(cd.li);
    }, { passive: false });
    function cdEnd() {
      if (!cd) return;
      var c = cd; cd = null; clearTimeout(c.t);
      if (c.on) c.li.classList.remove('lift'); else c.li.classList.toggle('done');
      notesChanged();
    }
    ed.addEventListener('touchend', cdEnd);
    ed.addEventListener('touchcancel', function () { if (cd) { clearTimeout(cd.t); cd.li.classList.remove('lift'); cd = null; } });
    setTimeout(function () { ed.focus(); }, 120);
  }
  // v47: quita el tachado que se queda pegado al borrar la casilla de un elemento marcado (Safari lo copia en línea)
  function unstrike(ed) {
    [].forEach.call(ed.querySelectorAll('s, strike, del'), function (x) { while (x.firstChild) x.parentNode.insertBefore(x.firstChild, x); x.remove(); });
    [].forEach.call(ed.querySelectorAll('[style]'), function (x) {
      if (/line-through/.test(x.getAttribute('style'))) { x.style.textDecoration = ''; x.style.textDecorationLine = ''; x.style.webkitTextDecorationsInEffect = ''; }
      if (/^(\s*color:[^;]*;?\s*)?$/.test(x.getAttribute('style') || '')) x.removeAttribute('style'); // también el gris de «hecho»
    });
    [].forEach.call(ed.querySelectorAll('li.done'), function (li) { if (!li.parentNode.classList.contains('cl')) li.classList.remove('done'); });
    try {
      var sel = window.getSelection(), n = sel && sel.anchorNode, el = n && (n.nodeType === 1 ? n : n.parentNode);
      var inDone = el && el.closest && el.closest('ul.cl > li.done');
      if (sel && sel.isCollapsed && !inDone && document.queryCommandState('strikeThrough')) document.execCommand('strikeThrough', false, null);
    } catch (x) {}
  }
  function toggleChecklist() {
    function curUl() {
      var sel = window.getSelection(), n = sel && sel.anchorNode;
      if (!n) return null;
      if (n.nodeType === 1) { var ch = n.childNodes[sel.anchorOffset] || n.childNodes[sel.anchorOffset - 1]; if (ch && ch.nodeType === 1) n = ch; }
      else n = n.parentNode;
      return (n.closest && n.closest('ul')) || (n.querySelector ? n.querySelector('ul') : null);
    }
    var ul = curUl();
    if (!ul) { document.execCommand('insertUnorderedList'); ul = curUl(); if (ul) ul.classList.add('cl'); return; }
    if (ul.classList.contains('cl')) { ul.classList.remove('cl'); [].forEach.call(ul.querySelectorAll('li.done'), function (l) { l.classList.remove('done'); }); }
    else ul.classList.add('cl');
    unstrike($('f-notes'));
  }
  function closeNotes(silent) {
    var p = $('notespage'); if (!p) return;
    if (!silent) flushNotes();
    if (notesVV) {
      if (window.visualViewport) { window.visualViewport.removeEventListener('resize', notesVV); window.visualViewport.removeEventListener('scroll', notesVV); }
      window.removeEventListener('scroll', notesVV); notesVV = null;
    }
    p.remove(); document.body.classList.remove('noscroll');
  }
  // En una tarea que ya existe, las notas se guardan solas al escribir.
  var notesT = null;
  function flushNotes() {
    clearTimeout(notesT); notesT = null;
    var x = $('f-notes'); if (!x || !form) return;
    var h = notesHtml(x.innerHTML);
    form.notes = h;
    saveFormNotes();
  }
  function saveFormNotes() {
    var h = form.notes, t = 'goalId' in form ? (form.goalId ? goalById(form.goalId) : null) : form.id ? findTask(form.id) : null;
    if (t) { if (h) t.notes = h; else delete t.notes; save(); }
  }
  function notesChanged() {
    var x = $('f-notes'); if (!x || !form) return;
    clearTimeout(notesT); notesT = setTimeout(flushNotes, 600);
  }

  /* ============ 5. OBJETIVOS E IDEAS ============ */
  function goalRow(g, td) {
    var s = C.scopeById(g.scope), end = C.goalEnd(g), start = C.goalStart(g);
    var meta = s.name + (end ? ' · hasta el ' + shortDate(end) : ' · sin fecha límite') + (start && start > td ? ' · empieza el ' + shortDate(start) : '');
    var its = clItems(g), nd = its.filter(function (x) { return x.done; }).length, gl = '';
    if (its.length) {
      meta += ' · ' + nd + '/' + its.length + ' pasos';
      if (g.status !== 'cumplido') gl = '<div class="tcl gcl">' + its.map(function (x, i) {
        return '<button class="tcli' + (x.done ? ' on' : '') + '" data-a="gcltog" data-id="' + esc(g.id) + '" data-v="' + i + '"><i></i><span>' + esc(x.txt || '·') + '</span></button>';
      }).join('') + '</div>';
    }
    // v43/v45: lo principal es el nombre y los días que quedan; se marca como cumplido desde dentro del objetivo
    var done = g.status === 'cumplido', n = end ? C.diffDays(td, end) : null, dd = '';
    if (!done && n != null) dd = '<div class="gdays' + (n < 0 ? ' late' : n <= 7 ? ' soon' : '') + '"><b>' + (n < 0 ? -n : n === 0 ? 'Hoy' : n) + '</b><small>' + (n < 0 ? (n === -1 ? 'día tarde' : 'días tarde') : n === 0 ? 'último día' : n === 1 ? 'día' : 'días') + '</small></div>';
    return '<div class="goal ' + esc(g.status) + (gl ? ' hascl' : '') + '" style="--c:' + s.color + '"><span class="bar"></span>' +
      '<div class="t" data-a="goaledit" data-id="' + esc(g.id) + '"><span class="tt">' + esc(g.title) + '</span><div class="m">' + esc(meta) + '</div></div>' + dd + gl + '</div>';
  }
  function quarterCard(td) {
    // v72: cuatrimestres del calendario contados desde el inicio del registro (C.quarterStats ya empieza en esa fecha); ui.tri = cuántos te has movido desde el actual
    var cur = C.quarterOf(td), k = C.shiftQuarter(cur, ui.tri || 0), st = C.quarterStats(D, k, td);
    var h = '<div class="card"><div class="calhead" style="margin:0 0 6px"><button class="ar" data-a="qmove" data-n="-1" aria-label="Cuatrimestre anterior">‹</button><span class="name qname">' + triName(k) +
      (k === cur ? ' (actual)' : '') + '</span><button class="ar" data-a="qmove" data-n="1" aria-label="Cuatrimestre siguiente">›</button></div>';
    if (!st.days) return h + '<div class="note" style="text-align:center;margin:4px 0 10px">Aún no hay días registrados en este cuatrimestre.</div></div>';
    C.SCOPES.forEach(function (s) {
      var n = st.scopes[s.id], p = Math.round(100 * n / st.days);
      h += '<div class="qrow" style="--c:' + s.color + '"><span class="qn"><i></i>' + s.name + '</span><span class="qbar"><b style="width:' + p + '%"></b></span><span class="qp">' + p + ' %<small>' + n + '/' + st.days + '</small></span></div>';
    });
    return h + '</div>'; // v67: sin la nota «Cuenta desde…» (pedido por el usuario)
  }
  // v67 (pedido por el usuario): orden Esta semana → Objetivos → Cumplimiento del trimestre, sin textos de ayuda; se ven también al final de Hoy
  function goalLists() {
    var act = D.goals.filter(function (g) { return g.status !== 'cumplido'; });
    var done = D.goals.filter(function (g) { return g.status === 'cumplido'; });
    var k1 = function (g) { return C.goalEnd(g) || '9999-99-99'; }, k2 = function (g) { return C.goalEnd(g) || '0000-00-00'; };
    act.sort(function (a, b) { return k1(a) < k1(b) ? -1 : k1(a) > k1(b) ? 1 : a.title.localeCompare(b.title, 'es'); });
    done.sort(function (a, b) { return k2(a) < k2(b) ? 1 : k2(a) > k2(b) ? -1 : 0; });
    return { act: act, done: done };
  }
  function objSections(td) {
    var L = goalLists();
    var h = '<div class="sec">Esta semana</div>' + weekGrid();
    // v69 (pedido por el usuario): los objetivos activos separados en Corto plazo y Largo plazo (g.term, lo elige él; sin elegir = corto)
    var lg = function (g) { return g.term === 'largo'; }, co = L.act.filter(function (g) { return !lg(g); }), la = L.act.filter(lg);
    var gl = function (a, e) { return a.length ? a.map(function (g) { return goalRow(g, td); }).join('') : '<div class="empty gempty">' + e + '</div>'; };
    h += '<div class="sec">Objetivos a corto plazo<span class="gn2">' + co.length + '</span></div>' + gl(co, 'Sin objetivos a corto plazo.');
    h += '<div class="sec">Objetivos a largo plazo<span class="gn2">' + la.length + '</span></div>' + gl(la, 'Sin objetivos a largo plazo.');
    h += '<div class="sec">Cumplimiento del cuatrimestre</div>' + quarterCard(td);
    return h;
  }
  function viewObj() {
    var td = C.today(), L = goalLists();
    setTop('Objetivos', L.act.length === 1 ? '1 objetivo activo' : L.act.length + ' objetivos activos');
    var h = objSections(td);
    if (L.done.length) h += '<div class="sec">Cumplidos</div>' + L.done.map(function (g) { return goalRow(g, td); }).join('');
    return h;
  }

  /* v73 (pedido por el usuario): pestaña Progreso con «Semana | Metas», sin tarjeta resumen arriba.
     Semana = registro diario (cuadrícula con rachas) y cumplimiento del cuatrimestre. Metas = corto plazo, largo plazo y cumplidas. */
  function viewProgreso() {
    var td = C.today(), k = ui.prog === 'metas' ? 'metas' : 'semana', L = goalLists();
    var mon = C.addDays(C.mondayOf(td), (ui.weekOff || 0) * 7);
    setTop('Progreso', k === 'semana' ? 'Semana del ' + shortDate(mon) + ' al ' + shortDate(C.addDays(mon, 6)) : (L.act.length === 1 ? '1 objetivo activo' : L.act.length + ' objetivos activos'));
    var h = '<div class="seg lvseg pseg"><button class="' + (k === 'semana' ? 'on' : '') + '" data-a="progseg" data-v="semana">Semana</button><button class="' + (k === 'metas' ? 'on' : '') + '" data-a="progseg" data-v="metas">Metas</button></div>';
    if (k === 'semana') return h + '<div class="sec">Marca tus días</div>' + weekGrid() + '<div class="sec">Cumplimiento del cuatrimestre</div>' + quarterCard(td);
    var lg = function (g) { return g.term === 'largo'; }, co = L.act.filter(function (g) { return !lg(g); }), la = L.act.filter(lg);
    var gl = function (a, e) { return a.length ? a.map(function (g) { return goalRow(g, td); }).join('') : '<div class="empty gempty">' + e + '</div>'; };
    h += '<div class="sec">Corto plazo<span class="sn">' + co.length + '</span></div>' + gl(co, 'Sin objetivos a corto plazo. Pulsa + para crear uno.');
    h += '<div class="sec">Largo plazo<span class="sn">' + la.length + '</span></div>' + gl(la, 'Sin objetivos a largo plazo.');
    if (L.done.length) {
      var op = !!ui.gdoneOpen;
      h += '<button class="sec fold' + (op ? ' open' : '') + '" data-a="gdonefold"><span>Cumplidos</span><span class="sn">' + L.done.length + '</span><span class="fch">›</span></button>' + (op ? L.done.map(function (g) { return goalRow(g, td); }).join('') : '');
    }
    return h;
  }
  function viewPapelera() {
    var items = D.tasks.filter(function (t) { return t.deleted; });
    setTop('Papelera', items.length + ' tareas');
    if (!items.length) return '<div class="empty">La papelera está vacía.</div>';
    var h = '';
    items.forEach(function (t) {
      var sc = C.scopeById(t.scope);
      h += '<div class="card" style="border-left:5px solid ' + sc.color + '"><div>' + esc(t.title) + '</div><div class="note" style="margin:2px 0 10px">' +
        sc.name + (t.date ? ' · ' + shortDate(t.date) : '') + '</div><div class="row"><button class="btn" data-a="restore" data-id="' + esc(t.id) +
        '">Recuperar</button><button class="btn danger" data-a="purge" data-id="' + esc(t.id) + '">Borrar para siempre</button></div></div>';
    });
    return h + '<button class="btn danger block" data-a="emptytrash">Vaciar papelera</button>';
  }
  /* v60: ficha de una idea (título, ámbito y subcategoría opcionales) y menú de acciones */
  function openIdea(id) {
    var x = byId(ideasAll(), id); if (!x) return;
    form = { ideaId: id, scope: x.scope || '', sub: x.sub || '' };
    openSheet('<div class="tkh"><button class="tkx tkc" data-a="close" aria-label="Cancelar">✕</button><b>Idea</b><button class="tks" data-a="ideasave">Guardar</button></div><input id="i-title" value="' + esc(x.title) + '" placeholder="¿Qué idea tienes?" autocomplete="off" enterkeyhint="done">' +
      '<div class="lbl">Ámbito o proyecto (opcional)</div><div id="i-where">' + ideaWhereChips() + '</div>' +
      '<div class="actions"><button class="btn danger" data-a="ideadel">Eliminar idea</button></div>');
  }
  function ideaWhereChips() {
    var h = '<div class="chips"><button class="chip ' + (!form.scope ? 'on' : '') + '" data-a="iscope" data-v="">Sin ámbito</button>' + C.SCOPES.map(function (s) {
      return '<button class="chip sc ' + (s.id === form.scope ? 'on' : '') + '" style="--c:' + s.color + '" data-a="iscope" data-v="' + s.id + '"><span class="sw"></span>' + esc(s.name) + '</button>';
    }).join('') + '</div>';
    var subs = form.scope ? subsOf(form.scope).filter(function (b) { return !b.archived || b.id === form.sub; }) : [];
    if (subs.length) h += '<div class="chips isubs"><button class="chip ' + (!form.sub ? 'on' : '') + '" data-a="isub" data-v="">Sin subcategoría</button>' + subs.map(function (b) {
      return '<button class="chip ' + (b.id === form.sub ? 'on' : '') + '" data-a="isub" data-v="' + esc(b.id) + '">' + esc(b.name) + '</button>';
    }).join('') + '</div>';
    return h;
  }
  function saveIdea() {
    var x = byId(ideasAll(), form && form.ideaId), el = $('i-title'); if (!x || !el) return false;
    var title = el.value.trim(); if (!title) { el.focus(); return false; }
    x.title = title;
    if (form.scope) x.scope = form.scope; else delete x.scope;
    if (form.scope && form.sub && subById(form.sub) && subById(form.sub).scope === form.scope) x.sub = form.sub; else delete x.sub;
    save(); return true;
  }
  // Cambia el estado de una idea. Devuelve una función para deshacerlo.
  function ideaSet(id, st, h) {
    var x = byId(ideasAll(), id); if (!x) return null;
    var before = JSON.stringify(x), td = C.today();
    x.st = st; x.at = td; delete x.until; delete x.h;
    if (st === 'fut') { x.h = h; x.until = h ? addMonths(td, h) : ''; }
    save(); render();
    return function () { var i = ideasAll().indexOf(byId(ideasAll(), id)); if (i >= 0) { D.ideas[i] = JSON.parse(before); save(); render(); } };
  }
  function ideaDiscard(id) { var u = ideaSet(id, 'desc'); if (u) toast('Idea descartada', u); }
  function openIdeaFut(id) {
    var x = byId(ideasAll(), id); if (!x) return;
    var td = C.today();
    openSheet('<h2>¿Para cuándo?</h2><div class="note" style="margin:0 0 10px">«' + esc(x.title) + '» volverá sola a «Por revisar» cuando llegue el día.</div><div class="ifut">' +
      IDEA_H.map(function (o) {
        return '<button class="mr" data-a="ideafutset" data-id="' + esc(id) + '" data-v="' + o[0] + '"><span class="mt"><b>' + o[1] + '</b><small>' +
          (o[0] ? 'Vuelve el ' + esc(shortDate(addMonths(td, o[0]))) : 'No vuelve sola: la miras cuando quieras') + '</small></span></button>';
      }).join('') + '</div><div class="actions"><button class="btn" data-a="close">Cancelar</button></div>');
  }
  // Activa = se convierte en tarea: se abre la barra de crear tarea con lo que ya tenía la idea (al enviarla, la idea desaparece)
  function ideaActivate(id) {
    var x = byId(ideasAll(), id); if (!x) return;
    closeSheet();
    openTask(null, null, { nodate: true, title: x.title, scope: x.scope || null, sub: x.sub || '', fromIdea: id });
  }
  function openIdeaMenu(id) {
    var x = byId(ideasAll(), id); if (!x) return;
    var b = function (a, t, cls) { return '<button class="btn' + (cls ? ' ' + cls : '') + '" data-a="' + a + '" data-id="' + esc(id) + '">' + t + '</button>'; };
    openSheet('<h2>' + esc(x.title) + '</h2><div class="note" style="margin:0 0 6px">' + (x.st === 'fut' ? (x.until ? 'En Futuro · vuelve el ' + esc(shortDate(x.until)) : 'En Futuro · más de un año') : 'Descartada' + (x.at ? ' el ' + esc(shortDate(x.at)) : '')) + '</div>' +
      '<div class="actions">' + b('ideaact', 'Activar (pasar a tarea)', 'primary') + b('idearev', 'Volver a «Por revisar»') +
      (x.st === 'fut' ? b('ideafut', 'Cambiar el plazo') + b('ideades', 'Descartar') : b('ideafut', 'Mandar a Futuro')) +
      b('ideaedit', 'Editar') + '<button class="btn" data-a="close">Cerrar</button></div>');
  }
  function openGoal(id, preset) {
    var g = id ? goalById(id) : null;
    form = { goalId: id, scope: g ? g.scope : preset ? preset.scope : (ui.view === 'ambito' ? ui.scope : ui.lastScope), status: g ? g.status : 'pendiente', ideaId: preset ? preset.ideaId : null, notes: g && g.notes || '', term: g && g.term === 'largo' ? 'largo' : 'corto' };
    var start = g ? (C.goalStart(g) || C.today()) : C.today(), end = g ? (C.goalEnd(g) || '') : '';
    // v46: mismo formato que el formulario de tareas (cabecera Cancelar / Añadir, título, notas y filas con icono)
    var sc0 = C.scopeById(form.scope);
    var h = '<div id="tk-main"><div class="tkh"><button class="tkx tkc" data-a="close" aria-label="Cancelar">✕</button><b>' + (g ? 'Objetivo' : 'Nuevo objetivo') + '</b>' +
      '<button class="tks" data-a="savegoal">' + (g ? 'Guardar' : 'Añadir') + '</button></div>' +
      '<input id="g-title" placeholder="¿Qué quieres lograr?" value="' + (g ? esc(g.title) : preset ? esc(preset.title) : '') + '" autocomplete="off" enterkeyhint="done">' +
      '<div class="tk-notesbtn" id="tk-notesbtn" data-a="tknotes" role="button" tabindex="0"></div>' +
      '<div class="fcard">' +
      '<button class="frw" data-a="gwhere"><span class="fic">' + FI.where + '</span><span class="fl">Ámbito</span><span class="fv" id="gv-where">' + scopePill(sc0) + '</span><span class="fch">›</span></button>' +
      '<div class="fpan hidden" id="gp-where"><div class="chips" id="f-scope">' + chipsScope(form.scope) + '</div></div>' +
      '<div class="frw static gterm"><span class="fic">' + FI.time + '</span><span class="fl">Plazo</span><span class="gtc" id="g-term">' + termChips(form.term) + '</span></div>' + // v69: corto o largo plazo, lo elige el usuario
      '<input id="g-start" type="hidden" value="' + esc(start) + '">' + // v75: sin fila «Empieza» (pedido por el usuario); se guarda la de siempre (hoy al crear)
      '<label class="frw static"><span class="fic">' + FI.rem + '</span><span class="fl">Fecha límite</span><input id="g-end" class="gdate" type="date" value="' + esc(end) + '"></label>' +
      '<div class="frw static gendq"><button class="chip" data-a="gend" data-v="q">Fin de este cuatrimestre</button><button class="chip" data-a="gend" data-v="">Sin fecha límite</button></div>' +
      '</div><div class="note" id="g-msg" style="color:#ff6b6b"></div>';
    if (g) h += '<div class="fcard facts">' +
      '<button class="frw act gdone' + (form.status === 'cumplido' ? ' undo' : '') + '" data-a="goaldoneform"><span class="fic">' + (form.status === 'cumplido' ? FI.rec : '✓') + '</span><span class="fl">' + (form.status === 'cumplido' ? 'Quitar «cumplido»' : 'Marcar como cumplido') + '</span></button>' +
      '<button class="frw act danger" data-a="delgoal"><span class="fic">' + FI.trash + '</span><span class="fl">Eliminar objetivo</span></button></div>';
    h += '</div>';
    openSheet(h, 'tall form2'); drawNotesBtn();
    if (!g && !preset) setTimeout(function () { var el = $('g-title'); if (el) el.focus(); }, 250);
  }
  function saveGoal() {
    var title = $('g-title').value.trim();
    if (!title) { needTitle('g-title'); return; }
    var start = $('g-start').value || C.today(), end = $('g-end').value || '';
    if (end && end < start) { $('g-msg').textContent = 'La fecha límite no puede ser anterior al inicio.'; return; }
    var g = form.goalId ? goalById(form.goalId) : null;
    if (!g) { g = { id: C.uid() }; D.goals.push(g); }
    if (form.notes) g.notes = form.notes; else delete g.notes;
    g.term = form.term;
    g.title = title; g.scope = form.scope; g.start = start; g.end = end; g.quarter = C.quarterOf(start); g.status = form.status;
    ui.lastScope = form.scope;
    if (form.ideaId) { D.ideas = (D.ideas || []).filter(function (i) { return i.id !== form.ideaId; }); ui.view = 'objetivos'; }
    save(); closeSheet(); render();
  }
  function termChips(t) { return ['corto', 'largo'].map(function (k) { return '<button class="chip' + (t === k ? ' on' : '') + '" data-a="gterm" data-v="' + k + '">' + (k === 'corto' ? 'Corto plazo' : 'Largo plazo') + '</button>'; }).join(''); }
  function chipsScope(sel) {
    return C.SCOPES.map(function (s) {
      return '<button class="chip sc ' + (s.id === sel ? 'on' : '') + '" style="--c:' + s.color + '" data-a="gscope" data-v="' + s.id + '"><span class="sw"></span>' + s.name + '</button>';
    }).join('');
  }

  /* ---------- v53: marcar un hábito del registro con una pantalla propia (color del ámbito) ----------
     Arriba, el ámbito y el día; en medio, la lista de cosas que hay que valorar antes de marcarlo (se escribe aquí mismo:
     Enter = otra línea; se guarda en D.meta.hab[ámbito] y vale para todos los días); abajo, un deslizador:
     de izquierda a derecha marca el día cumplido y de derecha a izquierda lo desmarca. */
  var hb = null;
  function habList(sc) { var a = D.meta.hab && D.meta.hab[sc]; return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string' && x.trim(); }) : []; }
  function openHabit(d, sc, edit) {
    closeHabit();
    var s = C.scopeById(sc), on = !!(D.log[d] && D.log[d][sc]), its = habList(sc), el = document.createElement('div');
    hb = { d: d, sc: sc, on: on, edit: !!edit };
    el.id = 'habit'; el.style.setProperty('--c', s.color);
    var dw = d === C.today() ? 'Hoy' : dayWord(d);
    // v55: al marcar, la lista solo se lee; se cambia tocando el nombre del ámbito en el registro
    if (!edit) {
      el.innerHTML = '<div class="hbtop"><button class="hbb" data-a="hbclose" aria-label="Volver">' + TI.back + '</button><span class="hbday">' + esc(dw + (dw.indexOf(',') < 0 ? ', ' + shortDate(d) : '')) + '</span><span class="hbsp"></span></div>' +
        '<div class="hbmid"><h1>' + esc(s.name) + '</h1>' + (its.length ? '<ul class="hbread">' + its.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') + '</div>' +
        '<div class="hbbot"><div class="hbtrack' + (on ? ' on' : '') + '" id="hb-track"><span class="hbtxt">' + (on ? '‹ Desliza para desmarcar' : 'Desliza para marcar ›') + '</span>' +
        '<div class="hbknob" id="hb-knob">' + TI.check + '</div></div></div>';
      document.body.appendChild(el); document.body.classList.add('noscroll');
      requestAnimationFrame(function () { habPos(on ? 1 : 0); });
      return;
    }
    el.innerHTML = '<div class="hbtop"><button class="hbb" data-a="hbclose" aria-label="Volver">' + TI.back + '</button><span class="hbday">' + esc(dw + (dw.indexOf(',') < 0 ? ', ' + shortDate(d) : '')) + '</span><span class="hbsp"></span></div>' +
      '<div class="hbmid"><h1>' + esc(s.name) + '</h1>' +
      '<div class="hblbl">Lo que repasas antes de marcarlo</div>' +
      '<div class="hblist" id="hb-list" contenteditable="true" data-ph="Escribe lo que vas a valorar…"><ul>' +
      (its.length ? its.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') : '<li><br></li>') + '</ul></div><div class="hbhint">Enter = otro punto. Vale para todos los días de ' + esc(s.name) + '.</div></div>' +
      '<div class="hbbot"><button class="btn primary hbok" data-a="hbclose">Hecho</button></div>';
    document.body.appendChild(el);
    document.body.classList.add('noscroll');
    habEmpty();
    var ed = $('hb-list');
    setTimeout(function () { ed.focus(); var r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); var sl = window.getSelection(); sl.removeAllRanges(); sl.addRange(r); }, 250);
    ed.addEventListener('input', function () {
      if (!ed.querySelector('ul')) { var tx = ed.textContent; ed.innerHTML = '<ul><li>' + (esc(tx) || '<br>') + '</li></ul>'; var r = document.createRange(), li = ed.querySelector('li'); r.selectNodeContents(li); r.collapse(false); var sl = window.getSelection(); sl.removeAllRanges(); sl.addRange(r); }
      habEmpty(); clearTimeout(hb.t); hb.t = setTimeout(habSave, 500);
    });
  }
  function habEmpty() { var ed = $('hb-list'); if (ed) ed.classList.toggle('empty', !ed.textContent.trim()); }
  function habSave() {
    var ed = $('hb-list'); if (!ed || !hb) return;
    var lines = [].map.call(ed.querySelectorAll('li'), function (li) { return li.textContent.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
    if (!ed.querySelector('li')) lines = ed.innerText.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    D.meta.hab = D.meta.hab || {};
    if (JSON.stringify(habList(hb.sc)) === JSON.stringify(lines)) return;
    if (lines.length) D.meta.hab[hb.sc] = lines.slice(0, 40).map(function (x) { return x.slice(0, 200); }); else delete D.meta.hab[hb.sc];
    if (!Object.keys(D.meta.hab).length) delete D.meta.hab;
    save();
  }
  function habMax() { var tr = $('hb-track'), kn = $('hb-knob'); return tr && kn ? tr.clientWidth - kn.offsetWidth - 12 : 0; }
  function habPos(f, anim) {
    var kn = $('hb-knob'), tr = $('hb-track'); if (!kn) return;
    kn.style.transition = anim ? 'transform .25s cubic-bezier(.2,.8,.3,1)' : 'none';
    kn.style.transform = 'translateX(' + (f * habMax()) + 'px)';
    tr.style.setProperty('--f', f);
  }
  function closeHabit() {
    var el = $('habit'); if (!el) return;
    habSave(); if (hb) clearTimeout(hb.t);
    el.remove(); hb = null; document.body.classList.remove('noscroll');
  }
  function habSet(on) {
    var d = hb.d, sc = hb.sc;
    D.log[d] = D.log[d] || {};
    if (on) D.log[d][sc] = true; else delete D.log[d][sc];
    if (!Object.keys(D.log[d]).length) delete D.log[d];
    save(); render();
    if (navigator.vibrate) navigator.vibrate(on ? [15, 40, 25] : 15);
    var tr = $('hb-track');
    tr.classList.toggle('on', on); tr.classList.add('fin');
    tr.querySelector('.hbtxt').textContent = on ? '¡Hecho!' : 'Desmarcado';
    $('hb-knob').innerHTML = on ? TI.check : '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>';
    hb.on = on; hb.lock = true;
    setTimeout(closeHabit, 750);
  }
  var hbDrag = null;
  document.addEventListener('pointerdown', function (e) {
    var kn = e.target.closest && e.target.closest('#hb-knob'); if (!kn || !hb || hb.lock) return;
    e.preventDefault();
    var ed = $('hb-list'); if (ed && document.activeElement === ed) ed.blur();
    hbDrag = { x: e.clientX, f0: hb.on ? 1 : 0, f: hb.on ? 1 : 0, max: habMax() };
    try { kn.setPointerCapture(e.pointerId); } catch (x) {}
  });
  document.addEventListener('pointermove', function (e) {
    if (!hbDrag) return;
    e.preventDefault();
    hbDrag.f = Math.max(0, Math.min(1, hbDrag.f0 + (e.clientX - hbDrag.x) / (hbDrag.max || 1)));
    habPos(hbDrag.f);
  }, { passive: false });
  function hbEnd() {
    if (!hbDrag) return;
    var g = hbDrag; hbDrag = null;
    if (!hb.on && g.f > 0.82) { habPos(1, true); habSet(true); }
    else if (hb.on && g.f < 0.18) { habPos(0, true); habSet(false); }
    else habPos(hb.on ? 1 : 0, true);
  }
  document.addEventListener('pointerup', hbEnd);
  document.addEventListener('pointercancel', hbEnd);
  /* ============ 6. AJUSTES: CUENTA, CALENDARIOS, AVISOS, ZONAS, COPIA, PERSONALIZACIÓN Y BIENVENIDA ============ */
  /* ---------- Más: listas, cuenta, calendarios y avisos, copia de seguridad ---------- */
  var MI = {
    next: 'M5 12h14M13 6l6 6-6 6', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
    folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
    cal: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5', sync: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5', bell: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
    down: 'M12 4v11M7 10l5 5 5-5M5 20h14', up: 'M12 15V4M7 9l5-5 5 5M5 20h14', out: 'M10 5H5v14h5M15 8l4 4-4 4M19 12H9', bank: 'M3 10l9-6 9 6M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18', sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', wallet: 'M4 7a2 2 0 0 1 2-2h11v4M4 7v11a2 2 0 0 0 2 2h14V9H6a2 2 0 0 1-2-2zM16 14h.01', cloud: 'M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9z'
  };
  // Una fila de «Más»: icono de color, título, texto pequeño opcional, valor y flecha (o interruptor).
  function mrow(o) {
    var d = o.view ? ' data-view="' + o.view + '"' : '', sw = o.tog != null ? ' role="switch" aria-checked="' + !!o.tog + '"' : '';
    return '<button class="mr' + (o.danger ? ' danger' : '') + '" data-a="' + o.a + '"' + d + sw + '><span class="mic" style="--c:' + (o.c || '#8d8d96') + '"><svg class="i" viewBox="0 0 24 24"><path d="' + MI[o.i] + '"/></svg></span>' +
      '<span class="mt"><b>' + o.t + '</b>' + (o.sub ? '<small>' + o.sub + '</small>' : '') + '</span>' + (o.val != null ? '<span class="mv">' + o.val + '</span>' : '') +
      (o.tog != null ? '<span class="tog' + (o.tog ? ' on' : '') + '"><i></i></span>' : o.danger || o.act ? '' : '<span class="chev">›</span>') + '</button>';
  }
  function syncTone(t) { return /No se pudo|caducó/.test(t) ? 'err' : /Sin conexión|pendientes|Pendiente|Sincronizando/.test(t) ? 'wait' : 'ok'; }
  function profileCard() {
    var s = Sync.info();
    if (!s.email) {
      return '<div class="card prof col"><div class="prof"><span class="av">' + '<svg class="i" viewBox="0 0 24 24" width="22" height="22"><path d="' + MI.cloud + '"/></svg></span><div class="who"><b>Sin cuenta</b>' +
        '<div class="stt wait"><i></i>Solo en este dispositivo</div></div></div><div class="note" style="margin:12px 0">Crea una cuenta o inicia sesión para guardar tus datos en la nube y verlos igual en el móvil y en el ordenador.</div>' +
        '<div class="row"><button class="btn primary" style="flex:1;margin:0" data-a="login" data-v="up">Crear cuenta</button><button class="btn" style="flex:1;margin:0" data-a="login" data-v="in">Iniciar sesión</button></div></div>';
    }
    return '<div class="card prof"><span class="av">' + esc(s.email.charAt(0)) + '</span><div class="who"><b>' + esc(s.email) + '</b><div class="stt ' + syncTone(s.text) + '"><i></i>' + esc(s.text) + '</div></div>' +
      '<button class="ibtn" data-a="syncnow" aria-label="Sincronizar ahora"><svg class="i" viewBox="0 0 24 24"><path d="' + MI.sync + '"/></svg></button></div>';
  }
  function viewMas() {
    setTop('Ajustes', '');
    var email = !!(window.Sync && Sync.info().email);
    var h = (window.Sync ? profileCard() : '');
    var nz = (D.meta.zones || []).length;
    // v48: Personalización
    var acc = accent(), nav = navList().map(function (x) { return NAVV[x].t; }).join(' · ');
    h += '<div class="sec">Personalización</div><div class="card set">' +
      mrow({ a: 'pscopes', i: 'tag', c: C.SCOPES[0].color, t: 'Ámbitos', sub: C.SCOPES.map(function (x) { return esc(x.name); }).join(', '), val: C.SCOPES.length }) +
      mrow({ a: 'plook', i: 'palette', c: acc, t: 'Color y fondo', sub: (D.meta.theme === 'gris' ? 'Fondo gris oscuro' : 'Fondo negro'), val: '<i class="sw" style="background:' + acc + ';width:14px;height:14px"></i>' }) +
      mrow({ a: 'psecs', i: 'grid', c: '#4a9bff', t: 'Secciones y barra', sub: 'Barra: ' + tabsOn().map(function (v) { return TABN[v]; }).join(' · ') + (homeView() !== 'hoy' ? ' · se abre en ' + TABN[homeView()] : '') }) +
      (secOn('enfoque') ? mrow({ a: 'pfocus', i: 'timer', c: '#ff7a21', t: 'Enfoque', sub: 'Duraciones ' + pomoPre().join(' · ') + ' min · descanso ' + FD().brk + ' min' }) : '') +
      (secOn('objetivos') ? mrow({ a: 'preg', i: 'flag', c: '#ff4d4d', t: 'Registro de cumplimiento', sub: 'Cuenta desde el ' + longDate(C.regStart(D)).replace(/^\S+ /, '') + ' de ' + C.regStart(D).slice(0, 4) }) : '') +
      (secOn('gestor') ? mrow({ a: 'moset', i: 'wallet', c: '#2ec4b6', t: 'Gestor', sub: 'Día de cobro, reparto y subcategorías' }) : '') + '</div>';
    h += '<div class="sec">Tu día</div><div class="card set">' + mrow({ a: 'pblk', i: 'grid', c: '#ff7a21', t: 'Bloques del día', sub: C.blockOrder(D).map(function (k) { return esc(C.scopeById(k).name); }).join(' → ') }) + mrow({ a: 'zones', i: 'sliders', c: '#34c759', t: 'Zonas del día', sub: !nz && zoneBackup() ? 'Hay una copia con tus zonas: toca para recuperarlas' : 'Franjas de color en el «Horario»', val: nz || '' }) + '</div>';
    if (email) {
      var gev = G.err ? esc(G.err) : G.at ? G.events.length + ' eventos · ' + hm(new Date(G.at).getHours() * 60 + new Date(G.at).getMinutes()) : 'Pendiente de cargar';
      h += '<div class="sec">Calendarios y avisos</div><div class="card set">' +
        mrow({ a: 'cals', i: 'cal', c: '#a56bff', t: 'Calendarios', sub: 'Solo lectura, en el «Horario»', val: calUrls().length + (D.meta.uniUrl ? 1 : 0) }) +
        mrow({ a: 'gcalnow', act: 1, i: 'sync', c: '#4a9bff', t: 'Actualizar eventos', sub: gev + (G.warn && G.warn.length ? ' · ' + esc(G.warn.join(' · ')) : '') }) +
        mrow({ a: D.meta.avisosOn ? 'avisosoff' : 'avisoson', i: 'bell', c: '#ff7a21', t: 'Avisos', sub: 'Los que elijas en cada tarea', tog: !!D.meta.avisosOn }) +
        (D.meta.avisosOn ? '<label class="mr"><span class="mic" style="--c:#ff7a21"><svg class="i" viewBox="0 0 24 24"><path d="' + MI.bell + '"/></svg></span><span class="mt"><b>Hora para tareas sin hora</b><small>A qué hora llegan sus avisos</small></span>' +
          '<input type="time" id="s-remhour" class="mtime" value="' + remHour() + '"></label>' +
          mrow({ a: 'avisostest', act: 1, i: 'bell', c: '#ff7a21', t: 'Probar aviso ahora', sub: 'Llega en menos de un minuto' }) : '') + '</div>';
    }
    h += '<div class="sec">Copia de seguridad</div><div class="card set">' +
      mrow({ a: 'export', act: 1, i: 'down', c: '#34c759', t: 'Exportar copia', sub: D.meta.lastBackup ? 'Última copia: ' + longDate(D.meta.lastBackup) : 'Aún no has hecho ninguna copia' }) +
      mrow({ a: 'import', act: 1, i: 'up', c: '#4a9bff', t: 'Importar copia', sub: 'Sustituye los datos actuales' }) + '</div>' +
      '<div class="mnote">Tus datos se guardan en este dispositivo y, si has iniciado sesión, también en la nube. Aun así, haz copias de vez en cuando y guárdalas en Archivos o iCloud.</div>';
    h += '<div class="sec">Ayuda</div><div class="card set">' + mrow({ a: 'guide', i: 'help', c: '#a56bff', t: 'Guía rápida', sub: 'Cómo funciona cada parte de la app' }) + '</div>';
    if (email) h += '<div class="card set" style="margin-top:16px">' + mrow({ a: 'logout', i: 'out', c: '#ff6b6b', t: 'Cerrar sesión', danger: true }) + '</div>';
    return h + '<div class="ver">Versión 80</div>';
  }

  /* ---------- Calendarios: nuevo, cambiar enlace, quitar y colores, todo en un sitio ---------- */
  function calUrls() { return String(D.meta.gUrls || '').split(' ').filter(Boolean); }
  function calLabel(u) {
    var m = u.match(/ical\/([^/]+)\//);
    if (m) { try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; } }
    var h = u.match(/^https:\/\/([^/]+)/i); return h ? h[1] : u;
  }
  function openCals() {
    var us = calUrls();
    var h = '<h2>Calendarios</h2>' +
      '<button class="btn primary block" data-a="calnew" style="margin-bottom:12px">＋ Nuevo calendario</button>' +
      '<div class="note" style="margin:0 0 10px">Los calendarios son solo de lectura: se ven en el «Horario» (Hoy > Horario). Cada enlace es el «enlace secreto en formato iCal» de Google Calendar (o el del horario de la universidad).</div>';
    us.forEach(function (u, i) {
      h += '<div class="card"><div>Calendario de Google ' + (i + 1) + '</div><div class="note" style="margin:2px 0 10px">' + esc(calLabel(u)) + '</div>' +
        '<div class="row"><button class="btn" data-a="calchg" data-id="' + i + '">Cambiar enlace</button><button class="btn danger" data-a="caldel" data-id="' + i + '">Quitar</button></div></div>';
    });
    if (D.meta.uniUrl) {
      h += '<div class="card"><div>Horario de la universidad</div><div class="note" style="margin:2px 0 10px">' + esc(calLabel(D.meta.uniUrl)) + '</div>' +
        '<div class="row"><button class="btn" data-a="calchg" data-id="uni">Cambiar enlace</button><button class="btn danger" data-a="caldel" data-id="uni">Quitar</button></div></div>';
    }
    if (!us.length && !D.meta.uniUrl) h += '<div class="empty" style="padding:14px 10px">Aún no hay calendarios. Pulsa «Nuevo calendario».</div>';
    h += '<div class="card">' + (gColorRows() || '<div class="note" style="margin:0">Cuando se carguen los eventos, aquí podrás elegir el color de cada calendario.</div>') + '</div>';
    h += '<div class="actions"><button class="btn" data-a="gcalnow">Actualizar ahora</button><button class="btn" data-a="close">Cerrar</button></div>';
    openSheet(h);
  }
  function calSave() { save(); G.fail = 0; ensureG(true); render(); openCals(); }
  function calAction(a, id) {
    var us = calUrls();
    if (a === 'calnew') {
      var nv = prompt('Pega el enlace secreto iCal del calendario nuevo (si es el horario de la universidad, también vale):', '');
      if (nv === null) return;
      nv = nv.trim();
      if (!nv) return;
      if (!/^https:\/\/\S+$/i.test(nv)) { alert('El enlace debe empezar por https:// y no llevar espacios'); return; }
      if (/^https:\/\/app\.ual\.es\//i.test(nv)) {
        if (D.meta.uniUrl && !confirm('Ya hay un horario de la universidad. ¿Lo cambias por este?')) return;
        D.meta.uniUrl = nv;
      } else if (us.indexOf(nv) < 0) { us.push(nv); D.meta.gUrls = us.join(' '); }
      calSave();
    } else if (a === 'calchg') {
      var cur = id === 'uni' ? D.meta.uniUrl : us[+id];
      var cv = prompt('Pega el enlace nuevo de este calendario:', cur || '');
      if (cv === null) return;
      cv = cv.trim();
      if (!/^https:\/\/\S+$/i.test(cv)) { alert('El enlace debe empezar por https:// y no llevar espacios'); return; }
      if (id === 'uni') D.meta.uniUrl = cv; else { us[+id] = cv; D.meta.gUrls = us.join(' '); }
      calSave();
    } else if (a === 'caldel') {
      if (!confirm('¿Quitar este calendario de la app? (No se borra nada en Google.)')) return;
      if (id === 'uni') D.meta.uniUrl = ''; else { us.splice(+id, 1); D.meta.gUrls = us.join(' '); }
      calSave();
    }
  }
  // v48: entrar, crear cuenta (registro abierto) y «He olvidado la contraseña»
  function openLogin(mode) {
    var up = mode === 'up', mail = $('l-mail') ? $('l-mail').value : '';
    openSheet('<h2>' + (up ? 'Crear cuenta' : 'Iniciar sesión') + '</h2>' +
      '<div class="seg sm"><button class="' + (!up ? 'on' : '') + '" data-a="login" data-v="in">Entrar</button><button class="' + (up ? 'on' : '') + '" data-a="login" data-v="up">Crear cuenta</button></div>' +
      '<input id="l-mail" type="email" placeholder="Correo" autocomplete="username" autocapitalize="none" autocorrect="off" value="' + esc(mail) + '">' +
      '<input id="l-pass" type="password" placeholder="' + (up ? 'Contraseña (mínimo 8 caracteres)' : 'Contraseña') + '" autocomplete="' + (up ? 'new-password' : 'current-password') + '" style="margin-top:10px">' +
      '<div class="note" id="l-msg">' + (up ? 'Lo que ya tengas en este dispositivo se guardará en tu cuenta nueva.' : '') + '</div>' +
      '<div class="actions"><button class="btn primary" data-a="' + (up ? 'dosignup' : 'dologin') + '">' + (up ? 'Crear cuenta' : 'Entrar') + '</button>' +
      (!up ? '<button class="btn" data-a="doforgot">He olvidado la contraseña</button>' : '') + '<button class="btn" data-a="close">Cancelar</button></div>');
  }
  var recov = null; // sesión temporal que llega con el enlace del correo para poner otra contraseña
  function openNewPass() {
    openSheet('<h2>Nueva contraseña</h2><div class="note" style="margin:0 0 10px">Escribe la contraseña nueva de tu cuenta.</div>' +
      '<input id="np-pass" type="password" placeholder="Contraseña nueva (mínimo 8 caracteres)" autocomplete="new-password">' +
      '<div class="note" id="np-msg"></div><div class="actions"><button class="btn primary" data-a="donewpass">Guardar contraseña</button><button class="btn" data-a="close">Cancelar</button></div>');
  }
  /* ---------- Google Calendar (solo lectura, vía función de Supabase) ---------- */
  var GK = 'seguimiento.gcal', GPAL = ['#6f7c99', '#c46fa8', '#3fa7b5', '#a9805a', '#8c9f4f', '#d0796a'];
  // Regla fija por NOMBRE del calendario de Google (vale para cualquier evento nuevo, sin tocar nada):
  // si el nombre contiene el de un ámbito, se usa el color de ese ámbito (Tareas amarillo, Proyectos rojo…).
  // v48: vale con los ámbitos que tenga cada persona (se compara sin tildes y sin la «s» final).
  var GDEF = [['trabajo', '#ff7b7b'], ['obligaci', '#dcd75a'], ['universidad', '#4f9dff'], ['horario', '#4f9dff']];
  function norm(x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function gDef(name) {
    var n = norm(name);
    for (var j = 0; j < C.SCOPES.length; j++) {
      var st = norm(C.SCOPES[j].name).trim();
      if (st.length > 4) st = st.replace(/s$/, '');
      if (st.length >= 3 && n.indexOf(st) >= 0) return C.SCOPES[j].color;
    }
    for (var i = 0; i < GDEF.length; i++) if (n.indexOf(GDEF[i][0]) >= 0) return GDEF[i][1];
    return '';
  }
  function gBase(ev) { var c = D.meta.gColors && D.meta.gColors[ev.calName]; return c || gDef(ev.calName) || GPAL[(ev.cal || 0) % GPAL.length]; }
  function gMute(h) { // apaga el color: lo mezcla con un tono sepia
    var n = parseInt(h.slice(1), 16), k = 0.38, S = [139, 125, 107], ch = [n >> 16, (n >> 8) & 255, n & 255];
    var v = ch.map(function (a, i) { return Math.round(a * (1 - k) + S[i] * k); });
    return '#' + ((1 << 24) | (v[0] << 16) | (v[1] << 8) | v[2]).toString(16).slice(1);
  }
  function gcol(ev) { return gMute(gBase(ev)); }
  function gColorRows() {
    var seen = {}, rows = '';
    G.events.forEach(function (ev) {
      if (seen[ev.calName]) return; seen[ev.calName] = 1;
      rows += '<label style="display:flex;align-items:center;justify-content:space-between;padding:5px 0"><span>' + esc(ev.calName) +
        '</span><input type="color" data-gcal="' + esc(ev.calName) + '" value="' + esc(gBase(ev)) + '" style="width:48px;height:32px;padding:0;border:0;background:none"></label>';
    });
    var reset = D.meta.gColors && Object.keys(D.meta.gColors).length ? '<button class="btn block" data-a="gcolreset" style="margin:6px 0 4px">Volver a los colores automáticos</button>' : '';
    return rows ? '<div class="note" style="margin:0 0 4px">Color de cada calendario (se muestra apagado). Automático: si el nombre del calendario es el de un ámbito (' + C.SCOPES.map(function (x) { return esc(x.name); }).join(', ') + '), sus eventos toman el color de ese ámbito.</div>' + rows + reset + '<div style="height:8px"></div>' : '';
  }
  var G = { events: [], from: '', to: '', at: 0, loading: false, fail: 0, err: '', by: {} };
  try { var gc = JSON.parse(localStorage.getItem(GK)); if (gc && gc.events) { G.events = gc.events; G.from = gc.from; G.to = gc.to; G.at = gc.at; } } catch (e) {}
  function indexG() {
    G.by = {};
    G.events.forEach(function (ev) {
      var a, b;
      if (ev.allDay) { a = ev.start; b = C.addDays(ev.end, -1); if (b < a) b = a; }
      else { var s = new Date(ev.start), e = new Date(ev.end); a = C.fmt(s); b = C.fmt(new Date(Math.max(s.getTime(), e.getTime() - 1))); }
      var d = a, n = 0;
      while (d <= b && n < 31) { (G.by[d] = G.by[d] || []).push(ev); d = C.addDays(d, 1); n++; }
    });
  }
  indexG();
  function gOn(d) {
    return (G.by[d] || []).slice().sort(function (x, y) { return (y.allDay ? 1 : 0) - (x.allDay ? 1 : 0) || (x.start < y.start ? -1 : x.start > y.start ? 1 : 0); });
  }
  function gMins(ev, d) {
    var ds = C.parse(d).getTime();
    var s = Math.max(0, Math.round((new Date(ev.start).getTime() - ds) / 60000));
    var e = Math.min(1440, Math.round((new Date(ev.end).getTime() - ds) / 60000));
    if (e <= s) e = Math.min(1440, s + 30);
    return [s, e];
  }
  function gTime(ev, d) { if (ev.allDay) return 'Todo el día'; var m = gMins(ev, d); return hm(m[0]) + '–' + hm(m[1]); }
  function gRow(ev, d) {
    var m = [gTime(ev, d)]; if (ev.location) m.push(ev.location); m.push(ev.calName || 'Google Calendar');
    return '<div class="gev" style="--c:' + gcol(ev) + '"><span class="bar"></span><div class="body"><div class="t">' + esc(ev.title) + '</div><div class="m">' + esc(m.join(' · ')) + '</div></div></div>';
  }
  function gSession() { return !!(window.Sync && Sync.info().email); }
  function ensureG(force) {
    if (!gSession() || G.loading) return;
    var td = C.today(), lo = ui.calSel < td ? ui.calSel : td, hi = ui.calSel > td ? ui.calSel : td;
    var covers = G.from && G.from <= C.addDays(lo, -7) && G.to >= C.addDays(hi, 14);
    if (!force && covers && Date.now() - G.at < 600000) return;
    if (!force && Date.now() - G.fail < 60000) return;
    var from = C.addDays(lo, -40), to = C.addDays(hi, 120);
    G.loading = true;
    Sync.calendar(C.parse(from).toISOString(), C.parse(to).toISOString(), D.meta.uniUrl || '', D.meta.gUrls || '').then(function (evs) {
      var changed = JSON.stringify(evs) !== JSON.stringify(G.events);
      G.warn = evs.warn || []; G.events = evs; G.from = from; G.to = to; G.at = Date.now(); G.err = ''; G.fail = 0;
      try { localStorage.setItem(GK, JSON.stringify({ events: evs, from: from, to: to, at: G.at })); } catch (e) {}
      indexG(); G.loading = false;
      if ((changed || force) && !drag && $('sheet').classList.contains('hidden')) render();
    }, function (e) {
      G.loading = false; G.fail = Date.now();
      G.err = e instanceof TypeError ? 'Sin conexión; se muestran los últimos eventos guardados.' : String(e.message || e);
      if (ui.view === 'mas' && $('sheet').classList.contains('hidden')) render();
    });
  }
  /* ---------- Avisos (notificaciones a la hora de las tareas con hora) ---------- */
  var planT = null;
  function pushSupported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
  function b64(s) {
    var p = '='.repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')), o = new Uint8Array(r.length);
    for (var i = 0; i < r.length; i++) o[i] = r.charCodeAt(i);
    return o;
  }
  function planAvisos(force) {
    if (!D.meta.avisosOn || !window.Sync || !Sync.info().email) return;
    clearTimeout(planT);
    planT = setTimeout(function () { doPlan(force); }, force ? 100 : 4000);
  }
  // Avisos de cada tarea: t.rem = lista de minutos de antelación (0 = a la hora). Sin t.rem: a la hora si tiene hora, ninguno si no.
  // Las tareas sin hora avisan a la hora de «D.meta.remHour» (09:00 por defecto) del día que toque.
  var REM_T = [[0, 'A la hora'], [10, '10 min antes'], [30, '30 min antes'], [60, '1 h antes'], [1440, '1 día antes'], [2880, '2 días antes'], [4320, '3 días antes'], [10080, '1 semana antes']];
  var REM_D = [[0, 'El mismo día'], [1440, '1 día antes'], [2880, '2 días antes'], [4320, '3 días antes'], [10080, '1 semana antes']];
  function remsOf(rem, timed) {
    var r = rem ? rem.slice() : (timed ? [0] : []);
    if (!timed) r = r.filter(function (m) { return m === 0 || m >= 1440; });
    return r.sort(function (a, b) { return a - b; });
  }
  function remHour() { return D.meta.remHour || '09:00'; }
  function remRel(m) {
    if (m < 60) return 'en ' + m + ' min';
    if (m < 1440) return 'en ' + (m / 60) + ' h';
    if (m === 1440) return 'mañana';
    if (m === 10080) return 'en 1 semana';
    return 'en ' + (m / 1440) + ' días';
  }
  function remLabel(rem, timed) {
    var r = remsOf(rem, timed), L = timed ? REM_T : REM_D;
    if (!r.length) return 'Ninguno';
    return r.map(function (m) { var o = L.filter(function (x) { return x[0] === m; })[0]; return o ? o[1] : m + ' min antes'; }).join(', ');
  }
  function doPlan(force) {
    var list = [], now = Date.now(), td = C.today(), lim = now + 15 * 864e5, rh = remHour().split(':');
    for (var i = 0; i <= 22; i++) {
      var d = C.addDays(td, i);
      C.tasksOn(D, d).forEach(function (x) {
        var t = x.t;
        if (C.getState(t, x.d)) return;
        var w = C.parse(x.d), timed = !!t.time, p = timed ? t.time.split(':') : rh;
        w.setHours(+p[0], +p[1], 0, 0);
        var sc = C.scopeById(t.scope), cuando = timed ? t.time + (t.end ? '–' + t.end : '') : '';
        remsOf(t.rem, timed).forEach(function (m) {
          var at = timed ? w.getTime() - m * 60000 : w.getTime() - Math.floor(m / 1440) * 864e5;
          if (at <= now || at > lim) return;
          var cuerpo = sc.name + ' · ' + (m === 0 ? (timed ? cuando : 'hoy') : remRel(m) + ', ' + dayWordAbs(x.d) + (timed ? ' a las ' + t.time : ''));
          list.push({ enviar_en: new Date(at).toISOString(), titulo: t.title, cuerpo: cuerpo });
        });
      });
    }
    // Fin del pomodoro o del descanso en curso (llega aunque la app esté cerrada)
    var run = D.focus && D.focus.run;
    if (run && !run.pz && run.mode !== 'crono') {
      var fin = run.st + run.pt + run.dur * 60000;
      if (fin > now) {
        var ft = run.task && findTask(run.task);
        list.push(run.mode === 'break' ? { enviar_en: new Date(fin).toISOString(), titulo: 'Fin del descanso', cuerpo: 'Cuando quieras, empieza otro enfoque.' }
          : { enviar_en: new Date(fin).toISOString(), titulo: 'Enfoque terminado', cuerpo: (ft ? ft.title + ' · ' : '') + run.dur + ' min. Toca para tomarte un descanso.' });
      }
    }
    list.sort(function (a, b) { return a.enviar_en < b.enviar_en ? -1 : 1; });
    list = list.slice(0, 200);
    var sig = JSON.stringify(list);
    if (!force && localStorage.getItem('seguimiento.avisos-plan') === sig) return;
    Sync.rest('/rest/v1/avisos?enviado=eq.false&enviar_en=gt.' + encodeURIComponent(new Date(now).toISOString()), { method: 'DELETE', prefer: 'return=minimal' }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      if (!list.length) return { ok: true };
      return Sync.rest('/rest/v1/avisos', { method: 'POST', prefer: 'return=minimal', body: list });
    }).then(function (r) { if (r && r.ok) localStorage.setItem('seguimiento.avisos-plan', sig); }, function () {});
  }
  function enableAvisos() {
    if (!pushSupported()) { alert('Este navegador no permite avisos. En el iPhone hay que abrir la app desde el icono de la pantalla de inicio (iOS 16.4 o superior).'); return; }
    Notification.requestPermission().then(function (p) {
      if (p !== 'granted') { alert('No has dado permiso. Puedes cambiarlo en Ajustes > Notificaciones > Tareas.'); return; }
      return Promise.all([navigator.serviceWorker.ready, Sync.pushKey()]).then(function (a) {
        var reg = a[0];
        return reg.pushManager.getSubscription().then(function (sub) {
          return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(a[1]) });
        });
      }).then(function (sub) {
        return Sync.rest('/rest/v1/suscripciones?on_conflict=endpoint', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: { endpoint: sub.endpoint, datos: sub.toJSON() } });
      }).then(function (r) {
        if (!r.ok) throw new Error('error ' + r.status);
        D.meta.avisosOn = true; save(); planAvisos(true); render();
        alert('Avisos activados en este dispositivo.');
      });
    }).catch(function (e) { alert('No se pudieron activar los avisos: ' + (e.message || e)); });
  }
  // Aviso de prueba: se guarda con la hora actual y el servidor lo manda en su siguiente vuelta (cada minuto).
  function testAviso() {
    Sync.rest('/rest/v1/avisos', { method: 'POST', prefer: 'return=minimal', body: [{ enviar_en: new Date().toISOString(), titulo: 'Aviso de prueba', cuerpo: 'Si lo ves (y vibra la pulsera), los avisos funcionan.' }] }).then(function (r) {
      if (!r.ok) throw new Error('error ' + r.status);
      alert('Aviso de prueba enviado. Llegará en menos de un minuto: cierra la app o bloquea el iPhone para verlo.');
    }).catch(function (e) { alert('No se pudo enviar el aviso de prueba: ' + (e.message || e)); });
  }
  function disableAvisos() {
    D.meta.avisosOn = false; save(); localStorage.removeItem('seguimiento.avisos-plan');
    Sync.rest('/rest/v1/avisos?enviado=eq.false', { method: 'DELETE', prefer: 'return=minimal' }).catch(function () {});
    if (pushSupported()) navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (sub) {
      if (!sub) return;
      var ep = sub.endpoint; sub.unsubscribe();
      return Sync.rest('/rest/v1/suscripciones?endpoint=eq.' + encodeURIComponent(ep), { method: 'DELETE', prefer: 'return=minimal' });
    }).catch(function () {});
    render();
  }
  // Al cerrar sesión se retiran antes los avisos de este dispositivo (si no, seguirían llegando) y se borran cachés de la cuenta.
  function logout() {
    var done = function () {
      Sync.signOut(); D.meta.avisosOn = false; C.save(localStorage, D);
      localStorage.removeItem('seguimiento.avisos-plan'); localStorage.removeItem(GK);
      G.events = []; G.at = 0; indexG(); render();
    };
    if (!D.meta.avisosOn) return done();
    Sync.rest('/rest/v1/avisos?enviado=eq.false', { method: 'DELETE', prefer: 'return=minimal' }).then(function () {
      return pushSupported() ? Promise.race([navigator.serviceWorker.ready, new Promise(function (r) { setTimeout(r, 3000); })]).then(function (reg) { return reg && reg.pushManager.getSubscription(); }) : null;
    }).then(function (sub) {
      if (!sub) return;
      var ep = sub.endpoint; sub.unsubscribe();
      return Sync.rest('/rest/v1/suscripciones?endpoint=eq.' + encodeURIComponent(ep), { method: 'DELETE', prefer: 'return=minimal' });
    }).then(done, done);
  }
  /* ---------- v38: Zonas del día ---------- */
  function zkList() { return C.SCOPES.map(function (x) { return x.id; }).concat(['sueno']); } // v48: según los ámbitos de cada persona
  function zoneName(k) { return k === 'sueno' ? 'Sueño' : C.scopeById(k).name; }
  function zoneColor(k) { return k === 'sueno' ? '#8d8d96' : C.scopeById(k).color; }
  function daysLabel(ds) {
    ds = (ds || []).slice().sort();
    if (ds.length === 7) return 'Todos los días';
    if (ds.join() === '0,1,2,3,4') return 'De lunes a viernes';
    if (ds.join() === '5,6') return 'Fin de semana';
    return ds.map(function (i) { return DL[i]; }).join(' ');
  }
  // v45: si las zonas se perdieron (otro dispositivo subió datos sin ellas), buscarlas en las copias que guarda este dispositivo
  function zoneBackup() {
    var best = null;
    ['seguimiento.copia-local', 'seguimiento.copia-nube', 'seguimiento.copia-antes-de-importar'].forEach(function (k) {
      try { var d = JSON.parse(localStorage.getItem(k) || 'null'), z = d && d.meta && d.meta.zones; if (z && z.length && (!best || z.length > best.length)) best = z; } catch (e) {}
    });
    return best;
  }
  function openZones() {
    var zs = (D.meta.zones || []).slice().sort(function (a, b) { return a.s < b.s ? -1 : a.s > b.s ? 1 : 0; });
    var h = '<h2>Zonas del día</h2><div class="note" style="margin:0 0 10px">Franjas de color en el «Horario» de cada lista. Cada una tiene sus días. El sueño no se marca.</div>';
    var zb = !zs.length && zoneBackup();
    if (zb) h += '<button class="btn primary block" data-a="zrestore" style="margin:0 0 12px">↺ Recuperar mis zonas (' + zb.length + ')</button><div class="note" style="margin:-6px 0 12px">Están en una copia que guardó este iPhone antes de que se sustituyeran sus datos.</div>';
    else if (!zs.length) h += '<div class="empty" style="margin:6px 0 12px">Aún no tienes zonas.</div>';
    zs.forEach(function (z) {
      h += '<button class="zrow" data-a="zedit" data-id="' + esc(z.id) + '" style="--c:' + zoneColor(z.k) + '"><i></i><span class="zt"><b>' + esc(zoneName(z.k)) + '</b><small>' + esc(daysLabel(z.days)) + '</small></span><span class="zh">' + esc(z.s + '–' + z.e) + '</span><span class="chev">›</span></button>';
    });
    h += '<div class="actions"><button class="btn primary" data-a="zedit">＋ Nueva zona</button><button class="btn" data-a="close">Cerrar</button></div>';
    openSheet(h);
  }
  function openZone(id) {
    var z = id ? byId(D.meta.zones, id) : null;
    form = { zone: true, zid: id || null, k: z ? z.k : (C.SCOPES[1] || C.SCOPES[0]).id, days: z ? z.days.slice() : [0, 1, 2, 3] };
    var h = '<h2>' + (z ? 'Editar zona' : 'Nueva zona') + '</h2><div class="lbl">Zona</div><div class="chips" id="z-k">' + zkChips() + '</div>' +
      '<div class="row" style="gap:10px"><div style="flex:1"><div class="lbl">Desde</div><input id="z-s" type="time" value="' + esc(z ? z.s : '09:00') + '"></div>' +
      '<div style="flex:1"><div class="lbl">Hasta</div><input id="z-e" type="time" value="' + esc(z ? z.e : '13:00') + '"></div></div>' +
      '<div class="lbl">Días</div><div class="chips" id="z-d">' + zdChips() + '</div>' +
      '<div class="chips" style="margin-top:8px"><button class="chip" data-a="zdset" data-v="0,1,2,3,4">L a V</button><button class="chip" data-a="zdset" data-v="5,6">Fin de semana</button><button class="chip" data-a="zdset" data-v="0,1,2,3,4,5,6">Todos</button></div>' +
      '<div class="note" id="z-msg" style="color:#ff6b6b"></div>' +
      '<div class="actions"><button class="btn primary" data-a="zsave">' + (z ? 'Guardar' : 'Añadir') + '</button>' + (z ? '<button class="btn danger" data-a="zdel">Eliminar zona</button>' : '') + '<button class="btn" data-a="zones">Volver</button></div>';
    openSheet(h);
  }
  function zkChips() {
    return zkList().map(function (k) { return '<button class="chip sc ' + (form.k === k ? 'on' : '') + '" style="--c:' + zoneColor(k) + '" data-a="zk" data-v="' + k + '"><span class="sw"></span>' + zoneName(k) + '</button>'; }).join('');
  }
  function zdChips() {
    return DL.map(function (l, i) { return '<button class="chip dchip ' + (form.days.indexOf(i) >= 0 ? 'on' : '') + '" data-a="zday" data-v="' + i + '">' + l + '</button>'; }).join('');
  }
  function saveZone() {
    var s = $('z-s').value, e = $('z-e').value;
    if (!s || !e || s === e) { $('z-msg').textContent = 'Pon una hora de inicio y otra de fin distintas.'; return; }
    if (!form.days.length) { $('z-msg').textContent = 'Elige al menos un día.'; return; }
    D.meta.zones = D.meta.zones || [];
    var z = form.zid ? byId(D.meta.zones, form.zid) : null;
    if (!z) { z = { id: C.uid() }; D.meta.zones.push(z); }
    z.k = form.k; z.s = s; z.e = e; z.days = form.days.slice().sort();
    save(); render(); openZones();
  }
  /* ---------- Copia de seguridad ---------- */
  function exportData() {
    D.meta.lastBackup = C.today(); save();
    var blob = new Blob([JSON.stringify(D, null, 1)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'seguimiento-' + C.today() + '.json';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    render();
  }
  function importData(file) {
    var r = new FileReader();
    r.onload = function () {
      try {
        var d = JSON.parse(r.result);
        if (!C.validate(d)) throw new Error('formato');
        if (!confirm('Esto reemplazará todos los datos actuales (' + D.tasks.length + ' tareas) por los de la copia (' + d.tasks.length + ' tareas). ¿Continuar?')) return;
        // Antes de sustituir, se guarda una copia de lo actual por si fue un error.
        if (D.tasks.length || D.goals.length || Object.keys(D.log).length) { try { localStorage.setItem('seguimiento.copia-antes-de-importar', JSON.stringify(D)); } catch (e) {} }
        D = C.normalize(d); C.applyPrefs(D); applyLook(); save(); render(true);
        alert('Copia importada.');
      } catch (e) { alert('Ese archivo no parece una copia válida de esta app.'); }
    };
    r.readAsText(file);
  }
  /* ---------- v48: Personalización (ámbitos, color, secciones, barra, enfoque, registro) ---------- */
  // Todo se guarda en D.meta (se sincroniza con la cuenta). Si algo no está, se usa lo de siempre:
  // scopes (ámbitos), accent (color), theme ('' | 'negro'), off { objetivos, enfoque, gestor }, nav [3 vistas], home (vista al abrir),
  // pomoPre [3 duraciones], regStart (inicio del registro), setup (bienvenida hecha).
  var ACCENT = '#ff7a21';
  MI.tag = 'M3 12V4h8l10 10-8 8zM7.5 7.5h.01';
  MI.palette = 'M12 3a9 9 0 1 0 0 18c1.1 0 1.5-.8 1.5-1.5 0-1-.8-1.3-.8-2.2 0-.8.6-1.3 1.4-1.3H17a4 4 0 0 0 4-4c0-5-4-9-9-9zM7.5 11h.01M10 7h.01M15 7h.01';
  MI.grid = 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z';
  MI.timer = 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 1.5M10 2h4';
  MI.flag = 'M5 21V4M5 4h11l-2 4 2 4H5';
  MI.help = 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7M12 17h.01';
  MI.target = 'M12 4a8 8 0 1 0 .01 0M12 9a3 3 0 1 0 .01 0';
  MI.inbox = 'M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5';
  MI.bulb = P_BULB;
  MI.check = 'M5 12l5 5 9-10';
  MI.gym = 'M3 10v4M6.5 7.5v9M17.5 7.5v9M21 10v4M6.5 12h11';
  MI.cart = 'M3 4h2l2.4 11h10.2L20 7H6.2M9 20h.01M17 20h.01';
  MI.heart = 'M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z';
  var SECS = [
    { id: 'objetivos', t: 'Objetivos', sub: 'Metas con fecha límite y pasos, y el registro diario con rachas' },
    { id: 'gestor', t: 'Gestor', sub: 'Tu dinero: ingresos, presupuestos y ahorro' },
    { id: 'entreno', t: 'Salud', sub: 'Entrenamiento (rutinas de fuerza) y comida (recetas y lista de la compra)' }
  ];
  var NAVV = {
    hoy: { t: 'Tareas', i: MI.check }, buzon: { t: 'Ideas', i: P_BULB }, proximos: { t: 'Próximos', i: MI.next }, todo: { t: 'Todo', i: MI.list },
    enfoque: { t: 'Enfoque', i: MI.timer }, objetivos: { t: 'Objetivos', i: MI.target }, gestor: { t: 'Gestor', i: MI.wallet }, entreno: { t: 'Salud', i: MI.heart }
  };
  // v68 (pedido por el usuario): barra de 4 botones, por defecto Tareas · Enfoque · Gestor · Entrenamiento. Se guarda en D.meta.nav4
  // (la preferencia antigua de 3 botones, D.meta.nav, ya no se usa).
  var NAV_ORDER = ['hoy', 'enfoque', 'gestor', 'entreno', 'objetivos', 'buzon', 'proximos', 'todo'];
  function secOn(v) { if (v === 'enfoque') return false; return !(D.meta.off && D.meta.off[v]); } // v80: enfoque quitado (el usuario no lo usa)
  function navList() {
    var L = Array.isArray(D.meta.nav4) ? D.meta.nav4 : NAV_ORDER;
    L = L.filter(function (v, i) { return NAVV[v] && secOn(v) && L.indexOf(v) === i; }).slice(0, 4);
    return L.length ? L : ['hoy'];
  }
  function homeView() { var h = D.meta.home; if (h === 'objetivos') h = 'progreso'; return h && tabsOn().indexOf(h) >= 0 ? h : 'hoy'; }
  // v73: 4 pestañas fijas (Hoy · Progreso · Dinero · Salud); una sección apagada en Personalización no sale
  var TABI = { hoy: 'M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2zM4.5 9.5h15M8 2.5v4M16 2.5v4M9 15l2 2 4-4',
    progreso: 'M5 3.5h4a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 9 10.5H5A1.5 1.5 0 0 1 3.5 9V5A1.5 1.5 0 0 1 5 3.5zM15 3.5h4A1.5 1.5 0 0 1 20.5 5v4a1.5 1.5 0 0 1-1.5 1.5h-4A1.5 1.5 0 0 1 13.5 9V5A1.5 1.5 0 0 1 15 3.5zM5 13.5h4a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 9 20.5H5A1.5 1.5 0 0 1 3.5 19v-4A1.5 1.5 0 0 1 5 13.5zM15 13.5h4a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5h-4a1.5 1.5 0 0 1-1.5-1.5v-4a1.5 1.5 0 0 1 1.5-1.5z',
    gestor: 'M5.5 6h13a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-13a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3zM2.5 10.5h19M16 15h2', entreno: MI.heart };
  function tabsOn() { return TABS.filter(function (v) { return v === 'hoy' || secOn(v === 'progreso' ? 'objetivos' : v); }); }
  function drawNav() {
    var h = tabsOn().map(function (v) {
      return '<button data-a="nav" data-view="' + v + '"><svg viewBox="0 0 24 24"><path d="' + TABI[v] + '"/></svg><span>' + TABN[v] + '</span></button>';
    }).join('');
    var n = $('nav'); if (n.innerHTML !== h) n.innerHTML = h;
  }
  function accent() { var a = D.meta.accent; return /^#[0-9a-f]{6}$/i.test(a || '') ? a : ACCENT; }
  function applyLook() {
    var r = document.documentElement;
    r.style.setProperty('--accent', accent());
    var negro = D.meta.theme !== 'gris'; // v73: el fondo negro es el de siempre; «gris» es el de antes
    r.classList.toggle('th-negro', negro);
    var tc = document.querySelector('meta[name=theme-color]'); if (tc) tc.setAttribute('content', negro ? '#000000' : '#121214');
    drawNav();
  }
  // Los ámbitos pasan a ser «propios» (se guardan en D.meta) la primera vez que se cambian.
  function ownScopes() {
    if (!Array.isArray(D.meta.scopes) || !D.meta.scopes.length) D.meta.scopes = C.SCOPES.map(function (x) { return { id: x.id, name: x.name, color: x.color }; });
    return D.meta.scopes;
  }
  function prefsChanged() { C.applyPrefs(D); if (!C.SCOPES.some(function (x) { return x.id === ui.scope; })) ui.scope = C.SCOPES[0].id; applyLook(); save(); render(true); }
  function scopeUse(id) {
    return D.tasks.filter(function (t) { return !t.deleted && t.scope === id; }).length + D.goals.filter(function (g) { return g.scope === id; }).length;
  }
  function swatches(cur, act, extra) {
    return '<div class="chips pal">' + C.PALETTE.map(function (c) {
      return '<button class="pdot' + (cur.toLowerCase() === c ? ' on' : '') + '" style="--c:' + c + '" data-a="' + act + '" data-v="' + c + '"' + (extra || '') + ' aria-label="Color ' + c + '"></button>';
    }).join('') + '<label class="pdot pcus' + (C.PALETTE.indexOf(cur.toLowerCase()) < 0 ? ' on' : '') + '" style="--c:' + esc(cur) + '" aria-label="Otro color"><input type="color" data-pc="' + act + '"' + (extra || '') + ' value="' + esc(cur) + '"></label></div>';
  }

  function openScopes() {
    var h = '<h2>Ámbitos</h2><div class="note" style="margin:0 0 12px">Son las grandes áreas de tu vida. Ordenan tus tareas, objetivos, zonas del día y el registro de cumplimiento. Toca uno para cambiarlo.</div><div class="card set">';
    C.SCOPES.forEach(function (s, i) {
      var n = scopeUse(s.id);
      h += '<button class="mr" data-a="pscope" data-id="' + esc(s.id) + '"><span class="mic" style="--c:' + s.color + '"><i class="sdot"></i></span><span class="mt"><b>' + esc(s.name) + '</b><small>' +
        (n ? n + (n === 1 ? ' tarea u objetivo' : ' tareas y objetivos') : 'Sin tareas') + ((subsOf(s.id).length) ? ' · ' + subsOf(s.id).length + ' subcategorías' : '') + '</small></span><span class="chev">›</span></button>';
    });
    h += '</div>';
    if (C.SCOPES.length < C.MAX_SCOPES) h += '<button class="btn block" data-a="pscopenew">＋ Nuevo ámbito</button>';
    h += '<div class="note">Puedes tener entre 1 y ' + C.MAX_SCOPES + '. El widget «Semana» del iPhone muestra los 5 primeros.</div>' +
      '<div class="actions"><button class="btn primary" data-a="close">Listo</button></div>';
    openSheet(h);
  }
  function openScope(id) {
    var s = id ? C.scopeById(id) : null, i = id ? C.scopeIndex(id) : -1;
    form = { pscope: true, id: id || null, color: s ? s.color : C.PALETTE.filter(function (c) { return !C.SCOPES.some(function (x) { return x.color === c; }); })[0] || C.PALETTE[0] };
    var h = '<h2>' + (s ? 'Editar ámbito' : 'Nuevo ámbito') + '</h2><div class="lbl" style="margin-top:0">Nombre</div><input id="ps-name" maxlength="24" value="' + (s ? esc(s.name) : '') + '" placeholder="Por ejemplo: Trabajo">' +
      '<div class="lbl">Color</div><div id="ps-col">' + swatches(form.color, 'pscol') + '</div>';
    if (s) {
      h += '<div class="lbl">Posición</div><div class="row"><button class="btn" style="flex:1" data-a="pscopemv" data-v="-1"' + (i === 0 ? ' disabled' : '') + '>↑ Subir</button><button class="btn" style="flex:1" data-a="pscopemv" data-v="1"' + (i === C.SCOPES.length - 1 ? ' disabled' : '') + '>↓ Bajar</button></div>' +
        '<button class="btn block" data-a="pscopesubs" style="margin-top:10px">Subcategorías' + (subsOf(id).length ? ' (' + subsOf(id).length + ')' : '') + '</button>';
    }
    h += '<div class="note" id="ps-msg" style="color:#ff6b6b"></div><div class="actions"><button class="btn primary" data-a="pscopesave">' + (s ? 'Guardar' : 'Añadir') + '</button><button class="btn" data-a="pscopes">Cancelar</button>' +
      (s && C.SCOPES.length > 1 ? '<button class="btn danger" data-a="pscopedel">Borrar ámbito</button>' : '') + '</div>';
    openSheet(h);
  }
  function saveScope() {
    var name = ($('ps-name').value || '').replace(/[<>&"]/g, '').trim().slice(0, 24), L = ownScopes();
    if (!name) { $('ps-msg').textContent = 'Escribe un nombre.'; $('ps-name').focus(); return; }
    if (L.some(function (x) { return x.id !== form.id && norm(x.name) === norm(name); })) { $('ps-msg').textContent = 'Ya tienes un ámbito con ese nombre.'; return; }
    if (form.id) L.forEach(function (x) { if (x.id === form.id) { x.name = name; x.color = form.color; } });
    else L.push({ id: 's' + C.uid(), name: name, color: form.color });
    prefsChanged(); openScopes();
  }
  function moveScope(n) {
    var L = ownScopes(), i = -1;
    L.forEach(function (x, k) { if (x.id === form.id) i = k; });
    var j = i + n; if (i < 0 || j < 0 || j >= L.length) return;
    var x = L[i]; L[i] = L[j]; L[j] = x;
    var keep = { name: $('ps-name').value, color: form.color }, id = form.id;
    prefsChanged(); openScope(id); $('ps-name').value = keep.name; form.color = keep.color; $('ps-col').innerHTML = swatches(keep.color, 'pscol');
  }
  // Borrar un ámbito: sus tareas, objetivos, ideas, subcategorías, zonas y tiempo de enfoque pasan a otro.
  function askDelScope() {
    var s = C.scopeById(form.id), others = C.SCOPES.filter(function (x) { return x.id !== form.id; });
    var h = '<h2>Borrar «' + esc(s.name) + '»</h2><div class="note" style="margin:0 0 10px">Lo que tiene este ámbito (' + scopeUse(form.id) + ' tareas y objetivos, sus subcategorías y zonas del día) pasa al ámbito que elijas. No se borra ninguna tarea.</div>' +
      '<div class="lbl">Pasar todo a</div><select id="ps-to">' + others.map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(x.name) + '</option>'; }).join('') + '</select>' +
      '<div class="actions"><button class="btn danger" data-a="pscopedelgo">Borrar y pasar a ese ámbito</button><button class="btn" data-a="pscope" data-id="' + esc(form.id) + '">Cancelar</button></div>';
    var keep = form; openSheet(h); form = keep;
  }
  function delScope() {
    var from = form.id, to = $('ps-to').value;
    if (!to || to === from) return;
    D.tasks.forEach(function (t) { if (t.scope === from) t.scope = to; });
    D.goals.forEach(function (g) { if (g.scope === from) g.scope = to; });
    (D.ideas || []).forEach(function (x) { if (x.scope === from) x.scope = to; });
    (D.meta.subs || []).forEach(function (x) { if (x.scope === from) x.scope = to; });
    (D.meta.zones || []).forEach(function (z) { if (z.k === from) z.k = to; });
    if (D.focus && D.focus.s) D.focus.s.forEach(function (x) { if (x.scope === from) x.scope = to; });
    D.meta.scopes = ownScopes().filter(function (x) { return x.id !== from; });
    if (ui.lastScope === from) ui.lastScope = to;
    prefsChanged(); openScopes();
  }

  function openLook() {
    var h = '<h2>Color y fondo</h2><div class="lbl" style="margin-top:0">Color principal</div><div class="note" style="margin:0 0 8px">El de los botones, la barra de abajo y lo que está seleccionado.</div>' +
      swatches(accent(), 'plookc') +
      '<div class="lbl">Fondo</div><div class="seg sm"><button class="' + (D.meta.theme === 'gris' ? 'on' : '') + '" data-a="plookt" data-v="gris">Gris oscuro</button><button class="' + (D.meta.theme !== 'gris' ? 'on' : '') + '" data-a="plookt" data-v="">Negro</button></div>' +
      '<div class="note">«Negro» gasta menos batería en pantallas OLED como la del iPhone.</div>' +
      (D.meta.accent || D.meta.theme ? '<button class="btn block" data-a="plookreset" style="margin-top:14px">Volver al aspecto original</button>' : '') +
      '<div class="actions"><button class="btn primary" data-a="close">Listo</button></div>';
    openSheet(h);
  }
  function setAccent(c) { if (!/^#[0-9a-f]{6}$/i.test(c)) return; if (c.toLowerCase() === ACCENT) delete D.meta.accent; else D.meta.accent = c.toLowerCase(); applyLook(); save(); render(true); }

  function openSecs() {
    var nav = navList(), opts = NAV_ORDER.filter(secOn);
    var sel = function (k) {
      return '<select id="pn-' + k + '"><option value="">—</option>' + opts.map(function (v) { return '<option value="' + v + '"' + (nav[k] === v ? ' selected' : '') + '>' + NAVV[v].t + '</option>'; }).join('') + '</select>';
    };
    var h = '<h2>Secciones y barra</h2><div class="note" style="margin:0 0 10px">Apaga lo que no uses: desaparece del menú y de la barra (tus datos se conservan). Tareas e Ideas siempre están.</div><div class="card set">' +
      SECS.map(function (x) { return '<button class="mr" data-a="psec" data-v="' + x.id + '" role="switch" aria-checked="' + secOn(x.id) + '"><span class="mt"><b>' + x.t + '</b><small>' + x.sub + '</small></span><span class="tog' + (secOn(x.id) ? ' on' : '') + '"><i></i></span></button>'; }).join('') + '</div>' +
      '<div class="note" style="margin:10px 2px 0">La barra de abajo es fija: Hoy · Progreso · Dinero · Salud (sale lo que tengas encendido; Progreso es «Objetivos»).</div>' +
      '<div class="lbl">Al abrir la app</div><select id="pn-home">' + tabsOn().map(function (v) { return '<option value="' + v + '"' + (homeView() === v ? ' selected' : '') + '>' + TABN[v] + '</option>'; }).join('') + '</select>' +
      '<div class="actions"><button class="btn primary" data-a="psecsave">Guardar</button><button class="btn" data-a="close">Cancelar</button></div>';
    openSheet(h);
  }
  function saveSecs() {
    var hv = $('pn-home').value; if (hv === 'hoy') delete D.meta.home; else D.meta.home = hv;
    closeSheet(); prefsChanged();
  }
  function toggleSec(v) {
    D.meta.off = D.meta.off || {};
    if (D.meta.off[v]) delete D.meta.off[v]; else D.meta.off[v] = true;
    if (!Object.keys(D.meta.off).length) delete D.meta.off;
    if (!secOn(ui.view)) ui.view = 'hoy';
    prefsChanged(); openSecs();
  }

  function pomoPre() { var p = D.meta.pomoPre; return Array.isArray(p) && p.length === 3 && p.every(function (m) { return m >= 1 && m <= 300; }) ? p : [30, 60, 90]; }
  function openFocusPrefs() {
    var p = pomoPre(), f = FD();
    var inp = function (id, v) { return '<input id="' + id + '" type="number" inputmode="numeric" min="1" max="300" value="' + v + '">'; };
    openSheet('<h2>Enfoque</h2><div class="lbl" style="margin-top:0">Duraciones rápidas (minutos)</div><div class="row">' + inp('pf-0', p[0]) + inp('pf-1', p[1]) + inp('pf-2', p[2]) + '</div>' +
      '<div class="note">Las que salen debajo del temporizador. Para una duración suelta, toca el círculo.</div>' +
      '<div class="lbl">Descanso (minutos)</div>' + inp('pf-b', f.brk) +
      '<div class="note" id="pf-msg" style="color:#ff6b6b"></div><div class="actions"><button class="btn primary" data-a="pfocussave">Guardar</button><button class="btn" data-a="close">Cancelar</button></div>');
  }
  function saveFocusPrefs() {
    var p = [0, 1, 2].map(function (k) { return parseInt($('pf-' + k).value, 10); }), b = parseInt($('pf-b').value, 10);
    if (p.some(function (m) { return !(m >= 1 && m <= 300); })) { $('pf-msg').textContent = 'Cada duración entre 1 y 300 minutos.'; return; }
    if (!(b >= 1 && b <= 120)) { $('pf-msg').textContent = 'El descanso, entre 1 y 120 minutos.'; return; }
    p.sort(function (a, c) { return a - c; });
    if (p.join() === '30,60,90') delete D.meta.pomoPre; else D.meta.pomoPre = p;
    FD().brk = b; if (p.indexOf(FD().pomo) < 0 && !(FD().run)) FD().pomo = p[0];
    save(); closeSheet(); render(true);
  }

  function openReg() {
    openSheet('<h2>Registro de cumplimiento</h2><div class="note" style="margin:0 0 10px">Es la cuadrícula de Objetivos donde marcas cada día si cumpliste con cada ámbito. Las rachas y el cumplimiento del cuatrimestre cuentan desde esta fecha; lo anterior no cuenta.</div>' +
      '<div class="lbl">Contar desde</div><input type="date" id="pr-d" value="' + C.regStart(D) + '">' +
      '<div class="actions"><button class="btn primary" data-a="pregsave">Guardar</button><button class="btn" data-a="close">Cancelar</button></div>');
  }

  // Guía rápida para quien empieza (Ajustes > Guía rápida)
  function openGuide() {
    var it = function (i, c, t, p) { return '<div class="gi"><span class="mic" style="--c:' + c + '"><svg class="i" viewBox="0 0 24 24"><path d="' + MI[i] + '"/></svg></span><div><b>' + t + '</b><p>' + p + '</p></div></div>'; };
    var h = '<h2>Guía rápida</h2>';
    if (!(navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches))) {
      h += '<div class="card gtip"><b>Instálala como una app</b><p>En el iPhone, ábrela en Safari, toca Compartir y luego «Añadir a pantalla de inicio». Así se abre a pantalla completa y te puede mandar avisos.</p></div>';
    }
    h += it('check', accent(), 'Hoy', 'Tus tareas del día. Arriba, «Lista | Horario» cambia entre la lista y el día por horas. Toca el título «Hoy» para ver otro día.') +
      it('bulb', '#4a9bff', 'Ideas', 'Al crear una tarea, toca la bombilla y se guarda como idea. Una vez por semana revisa «Por revisar»: Activa (pasa a tarea sin fecha), Futuro (vuelve sola cuando toque) o Descartar.') +
      it('tag', '#34c759', 'Ámbitos', 'Cada tarea pertenece a un ámbito (con su color) y, si quieres, a una subcategoría. Los ves en el menú ☰.') +
      it('list', '#a56bff', 'Ordenar y mover', 'Mantén pulsada una tarea para cambiarla de sitio, o arrástrala a una hora en el «Horario». El icono de arriba a la derecha agrupa y ordena cada lista.') +
      (secOn('objetivos') ? it('target', '#ff4d4d', 'Objetivos', 'Metas con fecha límite y pasos. Debajo está el registro diario: marca cada día si cumpliste con cada ámbito y mira tus rachas.') : '') +
      (secOn('enfoque') ? it('timer', '#ff7a21', 'Enfoque', 'Pomodoro o cronómetro, solo o con una tarea. Lleva la cuenta de tus horas. Está en el menú ☰.') : '') +
      (secOn('entreno') ? it('heart', '#34c759', 'Salud', 'Entrenamiento: tus rutinas de fuerza. Cada ejercicio empieza con el peso de la última vez; toca una serie, elige las repeticiones y empieza el descanso con pitido. La movilidad va aparte y el progreso está en «Progreso e historial». Comida: tus recetas y la lista de la compra.') : '') +
      (secOn('gestor') ? it('wallet', '#2ec4b6', 'Gestor', 'Apunta lo que entra y lo que gastas. Reparte cada ingreso entre presupuestos y te dice cuánto te queda.') : '') +
      it('cal', '#4a9bff', 'Calendarios y avisos', 'Con una cuenta, en Ajustes puedes ver tus calendarios de Google en el «Horario» y activar avisos de tus tareas.') +
      it('palette', '#ff6fa8', 'Hazla tuya', 'En Ajustes › Personalización cambias los ámbitos, el color, las secciones y la barra de abajo.');
    openSheet(h + '<div class="actions"><button class="btn primary" data-a="close">Entendido</button></div>', 'tall');
  }
  /* ---------- v48: Bienvenida (solo para quien empieza: sin datos, sin cuenta y sin haberla hecho) ---------- */
  var wz = null;
  function hasAny() { return D.tasks.length || D.goals.length || Object.keys(D.log).length || (D.ideas || []).length || (D.money && D.money.mov && D.money.mov.length); }
  function needWelcome() { return !D.meta.setup && !hasAny() && !(window.Sync && Sync.info().email); }
  function openWelcome() {
    wz = { step: 0, tpl: 'estudiante', scopes: C.templateScopes('estudiante'), accent: ACCENT, off: {} };
    var el = document.createElement('div'); el.id = 'welcome'; document.body.appendChild(el);
    drawWelcome();
  }
  function closeWelcome() { var el = $('welcome'); if (el) el.remove(); wz = null; }
  function wzDots() { return '<div class="wzdots">' + [0, 1, 2, 3].map(function (i) { return '<i class="' + (i === wz.step ? 'on' : '') + '"></i>'; }).join('') + '</div>'; }
  function wzScopeRows() {
    return wz.scopes.map(function (s, i) {
      return '<div class="wzsc"><button class="pdot sm" style="--c:' + s.color + '" data-a="wzcol" data-id="' + i + '" aria-label="Cambiar color"></button>' +
        '<input data-wz="' + i + '" maxlength="24" value="' + esc(s.name) + '" placeholder="Nombre">' +
        (wz.scopes.length > 1 ? '<button class="wzx" data-a="wzdel" data-id="' + i + '" aria-label="Quitar">✕</button>' : '') + '</div>';
    }).join('') + (wz.scopes.length < C.MAX_SCOPES ? '<button class="chip dimc" data-a="wzadd" style="margin-top:4px">＋ Añadir ámbito</button>' : '');
  }
  function drawWelcome() {
    var el = $('welcome'); if (!el) return;
    var h = '<div class="wzin">';
    if (wz.step === 0) {
      h += '<div class="wzhero"><div class="wzlogo"><svg viewBox="0 0 24 24"><path d="' + MI.check + '"/></svg></div><h1>Tareas</h1>' +
        '<p>Tus tareas, tu horario, tus objetivos y tu dinero, en un solo sitio.</p></div>' +
        '<div class="wzfeat">' + [['check', 'Tareas por días y horas, con repeticiones y avisos'], ['tag', 'Organizadas por ámbitos de tu vida'], ['target', 'Objetivos y registro diario con rachas'], ['timer', 'Enfoque y control de tu dinero']].map(function (x) {
          return '<div><svg class="i" viewBox="0 0 24 24"><path d="' + MI[x[0]] + '"/></svg><span>' + x[1] + '</span></div>'; }).join('') + '</div>' +
        '<div class="wzbtns"><button class="btn primary block" data-a="wznext">Empezar</button><button class="btn block" data-a="wzlogin">Ya tengo cuenta</button></div>';
    } else if (wz.step === 1) {
      h += wzDots() + '<h2>Tus ámbitos</h2><p class="wzp">Son las grandes áreas de tu vida y dan color a tus tareas. Elige un punto de partida y cámbialo a tu gusto.</p>' +
        '<div class="chips wztpl">' + C.TEMPLATES.map(function (t) { return '<button class="chip' + (wz.tpl === t.id ? ' on' : '') + '" data-a="wztpl" data-v="' + t.id + '">' + t.name + '</button>'; }).join('') + '</div>' +
        '<div class="card wzlist" id="wz-list">' + wzScopeRows() + '</div><p class="wzp sm">Toca el círculo para cambiar el color. Podrás cambiarlos siempre en Ajustes › Personalización.</p>' +
        '<div class="wzbtns row"><button class="btn" data-a="wzback">Atrás</button><button class="btn primary" style="flex:1" data-a="wznext">Siguiente</button></div>';
    } else if (wz.step === 2) {
      h += wzDots() + '<h2>Hazla tuya</h2><p class="wzp">Elige el color de la app y las secciones que vas a usar.</p>' +
        '<div class="lbl">Color principal</div>' + swatches(wz.accent, 'wzacc') +
        '<div class="lbl">Secciones</div><div class="card set">' + SECS.map(function (x) {
          var on = !wz.off[x.id];
          return '<button class="mr" data-a="wzsec" data-v="' + x.id + '" role="switch" aria-checked="' + on + '"><span class="mt"><b>' + x.t + '</b><small>' + x.sub + '</small></span><span class="tog' + (on ? ' on' : '') + '"><i></i></span></button>'; }).join('') + '</div>' +
        '<p class="wzp sm">Lo que apagues no se ve, pero lo puedes encender cuando quieras.</p>' +
        '<div class="wzbtns row"><button class="btn" data-a="wzback">Atrás</button><button class="btn primary" style="flex:1" data-a="wznext">Siguiente</button></div>';
    } else {
      h += wzDots() + '<h2>Guarda tus datos</h2><p class="wzp">Con una cuenta tus datos se guardan en la nube y los ves igual en el móvil y en el ordenador. También podrás ver tus calendarios de Google y recibir avisos.</p>' +
        '<input id="wz-mail" type="email" placeholder="Correo" autocomplete="username" autocapitalize="none" autocorrect="off">' +
        '<input id="wz-pass" type="password" placeholder="Contraseña (mínimo 8 caracteres)" autocomplete="new-password" style="margin-top:10px">' +
        '<div class="note" id="wz-msg"></div>' +
        '<div class="wzbtns"><button class="btn primary block" data-a="wzsignup">Crear cuenta y empezar</button><button class="btn block" data-a="wzlocal">Ahora no, solo en este dispositivo</button>' +
        '<button class="btn block wzlink" data-a="wzback">Atrás</button></div>';
    }
    el.innerHTML = h + '</div>';
    el.style.setProperty('--accent', wz.accent);
  }
  function wzReadNames() { [].forEach.call(document.querySelectorAll('#welcome [data-wz]'), function (inp) { var s = wz.scopes[+inp.dataset.wz]; if (s) s.name = inp.value.replace(/[<>&"]/g, '').trim().slice(0, 24); }); }
  function wzFinish() {
    var L = wz.scopes.filter(function (s) { return s.name; });
    if (!L.length) L = C.templateScopes('simple');
    var same = L.length === C.DEF_SCOPES.length && L.every(function (s, i) { var d0 = C.DEF_SCOPES[i]; return s.id === d0.id && s.name === d0.name && s.color === d0.color; });
    if (!same) D.meta.scopes = L.map(function (s) { return { id: s.id, name: s.name, color: s.color }; });
    if (wz.accent !== ACCENT) D.meta.accent = wz.accent;
    if (Object.keys(wz.off).length) D.meta.off = wz.off;
    D.meta.regStart = C.today();
    D.meta.setup = true;
    closeWelcome();
    C.applyPrefs(D); ui.scope = C.SCOPES[0].id; ui.lastScope = C.SCOPES[0].id;
    applyLook(); save(); ui.view = 'hoy'; render(true);
  }
  function wzAction(a, el) {
    var v = el.dataset.v, i = +el.dataset.id;
    if (wz.step === 1) wzReadNames();
    switch (a) {
      case 'wznext':
        if (wz.step === 1 && !wz.scopes.some(function (s) { return s.name; })) { var f = document.querySelector('#welcome [data-wz]'); if (f) { f.focus(); f.classList.add('need'); } return; }
        wz.step++; drawWelcome(); break;
      case 'wzback': wz.step = Math.max(0, wz.step - 1); drawWelcome(); break;
      case 'wztpl': wz.tpl = v; wz.scopes = C.templateScopes(v); drawWelcome(); break;
      case 'wzcol':
        var s = wz.scopes[i], k = C.PALETTE.indexOf(s.color); s.color = C.PALETTE[(k + 1) % C.PALETTE.length];
        $('wz-list').innerHTML = wzScopeRows(); break;
      case 'wzdel': wz.scopes.splice(i, 1); $('wz-list').innerHTML = wzScopeRows(); break;
      case 'wzadd':
        var free = C.PALETTE.filter(function (c) { return !wz.scopes.some(function (x) { return x.color === c; }); })[0] || C.PALETTE[0];
        wz.scopes.push({ id: 's' + C.uid(), name: '', color: free }); $('wz-list').innerHTML = wzScopeRows();
        var ins = document.querySelectorAll('#welcome [data-wz]'); if (ins.length) ins[ins.length - 1].focus();
        break;
      case 'wzacc': wz.accent = v; drawWelcome(); break;
      case 'wzsec': if (wz.off[v]) delete wz.off[v]; else wz.off[v] = true; drawWelcome(); break;
      case 'wzlocal': wzFinish(); break;
      case 'wzlogin': openLogin(); break;
      case 'wzsignup':
        var mail = $('wz-mail').value.trim(), pass = $('wz-pass').value, msg = $('wz-msg');
        if (!/^\S+@\S+\.\S+$/.test(mail)) { msg.textContent = 'Escribe tu correo.'; msg.style.color = '#ff6b6b'; return; }
        if (pass.length < 8) { msg.textContent = 'La contraseña necesita al menos 8 caracteres.'; msg.style.color = '#ff6b6b'; return; }
        msg.style.color = ''; msg.textContent = 'Creando la cuenta…'; el.disabled = true;
        Sync.signUp(mail, pass).then(function (r) {
          if (r === 'confirm') {
            wzFinish();
            alert('Te hemos enviado un correo a ' + mail + '. Ábrelo y confirma la cuenta; después entra en Ajustes › Iniciar sesión. Mientras tanto ya puedes usar la app.');
          } else wzFinish();
        }, function (er) { el.disabled = false; msg.style.color = '#ff6b6b'; msg.textContent = er.message; });
        break;
    }
  }
  /* ---------- Menú lateral (botón arriba a la izquierda) ---------- */
  function drow(o) {
    var on = o.on ? ' on' : '';
    return '<button class="dr' + on + '" data-a="dnav" data-view="' + o.v + '"' + (o.s ? ' data-scope="' + o.s + '"' : '') + '>' +
      (o.c ? '<i class="ddot" style="background:' + o.c + '"></i>' : '<svg class="i' + (o.late ? ' late' : '') + '" viewBox="0 0 24 24"><path d="' + o.i + '"/></svg>') +
      '<span>' + o.t + '</span>' + (o.n ? '<span class="dn">' + o.n + '</span>' : '') + '</button>';
  }
  function openDrawer() {
    var td = C.today(), v = ui.view;
    var pendHoy = C.tasksOn(D, td).filter(function (x) { return !C.getState(x.t, x.d); }).length;
    var bin = D.tasks.filter(function (t) { return t.deleted; }).length;
    var h = '<div class="dov" data-a="dclose"></div><div class="dpanel"><div class="dtitle">Tareas</div>' +
      drow({ v: 'hoy', i: 'M5 12l5 5 9-10', t: 'Tareas', n: pendHoy, on: v === 'hoy' }) +
      drow({ v: 'buzon', i: P_BULB, t: 'Ideas', late: ideasLate(), on: v === 'buzon' }) +
      (secOn('enfoque') ? drow({ v: 'enfoque', i: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 1.5M10 2h4', t: 'Enfoque', on: v === 'enfoque' }) : '') +
      (secOn('objetivos') ? drow({ v: 'objetivos', i: 'M12 4a8 8 0 1 0 .01 0M12 9a3 3 0 1 0 .01 0', t: 'Objetivos', on: v === 'objetivos' }) : '') +
      (secOn('gestor') ? drow({ v: 'gestor', i: MI.wallet, t: 'Gestor', on: v === 'gestor' }) : '') +
      (secOn('entreno') ? drow({ v: 'entreno', i: MI.heart, t: 'Salud', on: v === 'entreno' }) : '') +
      '<div class="dsec">Ámbitos</div>';
    C.SCOPES.forEach(function (s) {
      var n = D.tasks.filter(function (t) { return !t.deleted && t.scope === s.id && (t.rec || !C.getState(t)); }).length;
      h += drow({ v: 'ambito', s: s.id, c: s.color, t: s.name, n: n, on: v === 'ambito' && ui.scope === s.id });
    });
    h += '<div class="dsec">Listas</div>' +
      drow({ v: 'proximos', i: MI.next, t: 'Próximos 7 días', on: v === 'proximos' }) +
      drow({ v: 'todo', i: MI.list, t: 'Todo lo pendiente', n: allPending().length, on: v === 'todo' }) +
      drow({ v: 'papelera', i: MI.trash, t: 'Papelera', n: bin, on: v === 'papelera' }) +
      '<div class="dsep"></div>' +
      drow({ v: 'mas', i: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', t: 'Ajustes', on: v === 'mas' }) +
      '<div class="dhint">Cuenta, personalización, calendarios, avisos y copia de seguridad</div></div>';
    var el = $('drawer'); el.innerHTML = h; el.classList.remove('hidden');
    requestAnimationFrame(function () { el.classList.add('open'); });
  }
  function closeDrawer() { var el = $('drawer'); el.classList.remove('open'); el.classList.add('hidden'); el.innerHTML = ''; }

  /* ============ 7. ENFOQUE ============ */
  /* ---------- Enfoque: Pomodoro y cronómetro, con registro de tiempo ---------- */
  // D.focus = { s: [sesiones], run: temporizador en marcha, pomo: min, brk: min }
  // sesión: { id, st, en (ms), m (minutos de enfoque), task (id o null), scope (ámbito o null), mode: 'pomo'|'crono'|'manual' }
  // run: { mode: 'pomo'|'crono'|'break', st, pz (ms en que se pausó, 0 si corre), pt (ms en pausa), dur (min), task, scope }
  function FD() {
    if (!D.focus || typeof D.focus !== 'object') D.focus = {};
    var f = D.focus;
    if (!Array.isArray(f.s)) f.s = [];
    if (!f.pomo) f.pomo = 30;
    if (!f.brk) f.brk = 5;
    return f;
  }
  function fmtDur(m) {
    m = Math.round(m);
    if (m < 60) return m + ' min';
    var h = Math.floor(m / 60), r = m % 60;
    return h + ' h' + (r ? ' ' + r + ' min' : '');
  }
  function fmtShort(m) { m = Math.round(m); if (m < 60) return m + "'"; var h = Math.floor(m / 60), r = m % 60; return h + 'h' + (r ? ' ' + C.pad(r) : ''); }
  function clock(ms) { var t = Math.max(0, Math.round(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return (h ? h + ':' + C.pad(m) : C.pad(m)) + ':' + C.pad(s); }
  function runElapsed(r) { return (r.pz || Date.now()) - r.st - r.pt; }
  function sessDay(x) { return C.fmt(new Date(x.st)); }
  function focusSel() { var f = FD(); return f.run ? { task: f.run.task, scope: f.run.scope } : (ui.fsel || { task: null, scope: null }); }
  function selLabel(sel) {
    var t = sel.task && findTask(sel.task);
    if (t) return { t: t.title, c: C.scopeById(t.scope).color };
    if (sel.scope) return { t: 'Sin tarea · ' + C.scopeById(sel.scope).name, c: C.scopeById(sel.scope).color };
    return { t: 'Sin tarea', c: '' };
  }
  function scopeOfSel(sel) { var t = sel.task && findTask(sel.task); return t ? t.scope : (sel.scope || null); }

  // Mantener la pantalla encendida mientras corre el temporizador (si el iPhone lo permite)
  var wakeLock = null;
  function wake(on) {
    try {
      if (on && !wakeLock && navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').then(function (w) { wakeLock = w; w.addEventListener('release', function () { wakeLock = null; }); }, function () {});
      if (!on && wakeLock) { wakeLock.release(); wakeLock = null; }
    } catch (e) {}
  }
  function beep() {
    try {
      var A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      var ac = beep.ac || (beep.ac = new A());
      [0, 0.35, 0.7].forEach(function (d) {
        var o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 880; o.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(0.0001, ac.currentTime + d); g.gain.exponentialRampToValueAtTime(0.25, ac.currentTime + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + d + 0.3);
        o.start(ac.currentTime + d); o.stop(ac.currentTime + d + 0.32);
      });
    } catch (e) {}
    try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (e) {}
  }
  function addSession(st, en, m, task, scope, mode) {
    if (m < 1) return false;
    FD().s.push({ id: C.uid(), st: st, en: en, m: Math.round(m), task: task || null, scope: scope || null, mode: mode });
    return true;
  }
  function focusStart(mode) {
    var f = FD(), sel = focusSel();
    try { var A = window.AudioContext || window.webkitAudioContext; if (A && !beep.ac) beep.ac = new A(); } catch (e) {} // iOS: el sonido se desbloquea con un toque
    f.run = { mode: mode, st: Date.now(), pz: 0, pt: 0, dur: mode === 'break' ? f.brk : mode === 'pomo' ? f.pomo : 0, task: sel.task, scope: scopeOfSel(sel) };
    ui.fdone = null; save(); planAvisos(true); wake(true); render();
  }
  function focusPause() { var r = FD().run; if (!r || r.pz) return; r.pz = Date.now(); save(); planAvisos(true); render(); }
  function focusResume() { var r = FD().run; if (!r || !r.pz) return; r.pt += Date.now() - r.pz; r.pz = 0; save(); planAvisos(true); wake(true); render(); }
  // Terminar a mano: se guarda lo enfocado (si es al menos 1 minuto)
  function focusStop(discard) {
    var f = FD(), r = f.run; if (!r) return;
    var el = runElapsed(r), msg = '';
    if (r.mode !== 'break' && !discard) {
      if (addSession(r.st, r.st + r.pt + el, el / 60000, r.task, r.scope, r.mode)) msg = 'Guardado: ' + fmtDur(el / 60000) + ' de enfoque.';
      else msg = 'Menos de 1 minuto: no se ha guardado.';
    }
    ui.fsel = { task: r.task, scope: r.task ? null : r.scope };
    f.run = null; ui.fdone = msg ? { kind: 'msg', msg: msg } : null;
    save(); planAvisos(true); wake(false); render();
  }
  // Comprueba si el pomodoro o el descanso ya terminó (también al volver a la app después de un rato)
  function focusCheck(live) {
    var f = FD(), r = f.run;
    if (!r || r.pz || r.mode === 'crono') return false;
    var total = r.dur * 60000;
    if (runElapsed(r) < total) return false;
    if (r.mode === 'pomo') { addSession(r.st, r.st + r.pt + total, r.dur, r.task, r.scope, 'pomo'); ui.fdone = { kind: 'pomo', min: r.dur }; }
    else ui.fdone = { kind: 'break' };
    ui.fsel = { task: r.task, scope: r.task ? null : r.scope };
    f.run = null; save(); planAvisos(true); wake(false);
    if (live) beep();
    return true;
  }
  // Barra pequeña con el temporizador cuando estás en otra pantalla
  function drawFbar() {
    var r = secOn('enfoque') && D.focus && D.focus.run, el = $('fbar');
    document.body.classList.toggle('hasfbar', !!(r && ui.view !== 'enfoque'));
    if (!r || ui.view === 'enfoque') { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('button'); el.id = 'fbar'; el.dataset.a = 'nav'; el.dataset.view = 'enfoque'; document.body.appendChild(el); }
    var sl = selLabel(r), left = r.mode === 'crono' ? runElapsed(r) : r.dur * 60000 - runElapsed(r);
    el.className = r.pz ? 'paused' : '';
    // v73: mini-reproductor (como la música): tarea, tiempo, pausa y terminar; al tocarlo se abre Enfoque
    el.innerHTML = '<span class="fdot' + (r.mode === 'break' ? ' brk' : '') + '" style="' + (sl.c && r.mode !== 'break' ? 'background:' + sl.c : '') + '"></span><span class="fl"><span class="flt">' + esc(r.mode === 'break' ? 'Descanso' : sl.t) + '</span><small><b data-ft>' + clock(left) + '</b>' + (r.pz ? ' · en pausa' : r.mode === 'crono' ? ' · cronómetro' : ' · enfoque') + '</small></span>' +
      '<span class="fcb2" data-a="' + (r.pz ? 'fresume' : 'fpause') + '" role="button" aria-label="' + (r.pz ? 'Seguir' : 'Pausa') + '">' + (r.pz ? '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l12-7.5z"/></svg>' : '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>') + '</span>' +
      '<span class="fcb2" data-a="fstop" role="button" aria-label="Terminar">' + '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></svg></span>';
  }
  // v58: con el horario a la vista, cada minuto se mueve la línea de la hora y se apagan los eventos que ya han pasado
  setInterval(function () {
    if (document.visibilityState !== 'visible' || !$('tl') || drag || sd || !$('sheet').classList.contains('hidden') || $('habit')) return;
    var dr = $('drawer'); if (dr && !dr.classList.contains('hidden')) return;
    render();
  }, 60000);
  setInterval(function () {
    if (document.visibilityState !== 'visible' || !D.focus || !D.focus.run) return;
    if (focusCheck(true)) { render(); return; }
    var r = D.focus.run, left = r.mode === 'crono' ? runElapsed(r) : r.dur * 60000 - runElapsed(r);
    [].forEach.call(document.querySelectorAll('[data-ft]'), function (e) { e.textContent = clock(left); });
    var ring = $('fring');
    if (ring) ring.style.strokeDashoffset = ringOff(r);
  }, 1000);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') return;
    if (ui.blkView && ui.view === 'hoy') { ui.blkView = null; render(); } // v64: al volver a la app, Hoy enseña el bloque actual
    if (focusCheck(false)) render();
    if (D.focus && D.focus.run && !D.focus.run.pz && ui.view === 'enfoque') wake(true);
    if (ui.view === 'entreno' && D.gym && D.gym.cur) { wake(true); render(); }
  });
  var RING = 2 * Math.PI * 108;
  function ringOff(r) {
    if (!r) return 0;
    var p = r.mode === 'crono' ? (runElapsed(r) % 3600000) / 3600000 : Math.min(1, runElapsed(r) / (r.dur * 60000));
    return (RING * (1 - p)).toFixed(1);
  }

  function weekMins(mon) {
    var out = [0, 0, 0, 0, 0, 0, 0], end = C.addDays(mon, 7);
    FD().s.forEach(function (x) { var d = sessDay(x); if (d >= mon && d < end) out[C.diffDays(mon, d)] += x.m; });
    return out;
  }
  function sumBetween(a, b) { var n = 0; FD().s.forEach(function (x) { var d = sessDay(x); if (d >= a && d <= b) n += x.m; }); return n; }

  function viewFocus() {
    var f = FD(), r = f.run, td = C.today();
    focusCheck(false);
    r = f.run;
    var hoyM = sumBetween(td, td);
    setTop('Enfoque', hoyM ? 'Hoy llevas ' + fmtDur(hoyM) : 'Cronómetro y pomodoro');
    var mode = r ? (r.mode === 'break' ? 'pomo' : r.mode) : (ui.fmode || 'pomo');
    var sel = focusSel(), sl = selLabel(sel);
    var h = '<div class="fzone">';
    // aviso de fin
    if (!r && ui.fdone) {
      var fd = ui.fdone;
      if (fd.kind === 'pomo') h += '<div class="fdone"><b>¡Pomodoro terminado!</b><span>' + fmtDur(fd.min) + ' guardados' + (sel.task ? ' en «' + esc(sl.t) + '»' : '') + '.</span>' +
        '<div class="row"><button class="btn primary" data-a="fstart" data-v="break">Descansar ' + f.brk + ' min</button><button class="btn" data-a="fstart" data-v="pomo">Otro pomodoro</button></div></div>';
      else if (fd.kind === 'break') h += '<div class="fdone"><b>Fin del descanso</b><span>¿Seguimos?</span><div class="row"><button class="btn primary" data-a="fstart" data-v="pomo">Empezar pomodoro</button><button class="btn" data-a="fdoneok">Ahora no</button></div></div>';
      else h += '<div class="fdone small"><span>' + esc(fd.msg) + '</span><button class="ibtn x" data-a="fdoneok" aria-label="Cerrar">✕</button></div>';
    }
    // v36: estilo TickTick: modo arriba, tarea, anillo fino, tiempo grande y botones redondos
    var ICO = {
      play: '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>',
      pause: '<svg viewBox="0 0 24 24" width="26" height="26"><rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/></svg>',
      stop: '<svg viewBox="0 0 24 24" width="18" height="18"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/></svg>',
      skip: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M6 6l8 6-8 6zM16 6h2.5v12H16z" fill="currentColor"/></svg>',
      bin: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3"/></svg>'
    };
    h += '<div class="fmodes">' + (r ? '<span class="on">' + (r.mode === 'break' ? 'Descanso' : mode === 'pomo' ? 'Pomodoro' : 'Cronómetro') + '</span>' :
      '<button class="' + (mode === 'pomo' ? 'on' : '') + '" data-a="fmode" data-v="pomo">Pomodoro</button><button class="' + (mode === 'crono' ? 'on' : '') + '" data-a="fmode" data-v="crono">Cronómetro</button>') + '</div>';
    // tarea elegida (tocar para cambiar)
    h += '<button class="fsel" data-a="fpick">' + (sl.c ? '<i class="sw" style="background:' + sl.c + '"></i>' : '') + '<span>' + esc(sel.task || sel.scope ? sl.t : 'Enfoque') + '</span><span class="ch">›</span></button>';
    // anillo y tiempo
    var big = r ? (r.mode === 'crono' ? runElapsed(r) : r.dur * 60000 - runElapsed(r)) : (mode === 'pomo' ? f.pomo * 60000 : 0);
    var col = r && r.mode === 'break' ? '#34c759' : 'var(--accent)';
    h += '<div class="fring"' + (!r && mode === 'pomo' ? ' data-a="fpomoask" role="button" aria-label="Cambiar los minutos"' : '') + '><svg viewBox="0 0 240 240"><circle cx="120" cy="120" r="108" class="rbg"/>' +
      '<circle id="fring" cx="120" cy="120" r="108" class="rfg" style="stroke:' + col + ';stroke-dasharray:' + RING.toFixed(1) + ';stroke-dashoffset:' + (r ? ringOff(r) : RING.toFixed(1)) + '"/></svg>' +
      '<div class="fin"><b data-ft>' + clock(big) + '</b>' + (r && r.pz ? '<span>En pausa</span>' : r && r.mode === 'break' ? '<span>Descanso</span>' : '') + '</div></div>';
    if (!r && mode === 'pomo') {
      // v43: una sola línea: 25 · 60 · 90 · Otro (personalizable) y el descanso, que se cambia tocándolo
      // v45: 30 · 60 · 90; para otra duración se toca el círculo del contador
      var PRE = pomoPre(), cust = PRE.indexOf(f.pomo) < 0;
      h += '<div class="fdur">' + PRE.map(function (m) { return '<button class="' + (f.pomo === m ? 'on' : '') + '" data-a="fpomo" data-v="' + m + '">' + m + '</button>'; }).join('') +
        (cust ? '<button class="on" data-a="fpomoask">' + f.pomo + '</button>' : '') + '<small>min</small>' +
        '<span class="fsep2">·</span><button class="fbrkb" data-a="fbrkask" aria-label="Cambiar el descanso">☕ ' + f.brk + ' min</button></div>';
    }
    // botones redondos
    h += '<div class="fctl">';
    if (!r) h += '<span class="fcb ghost"></span><button class="fcb main" data-a="fstart" data-v="' + mode + '" aria-label="Empezar">' + ICO.play + '</button><span class="fcb ghost"></span>';
    else h += (r.mode !== 'break' ? '<button class="fcb" data-a="fdiscard" aria-label="Descartar este tiempo">' + ICO.bin + '</button>' : '<span class="fcb ghost"></span>') +
      (r.pz ? '<button class="fcb main" data-a="fresume" aria-label="Seguir">' + ICO.play + '</button>' : '<button class="fcb main" data-a="fpause" aria-label="Pausa">' + ICO.pause + '</button>') +
      '<button class="fcb" data-a="fstop" aria-label="' + (r.mode === 'break' ? 'Saltar descanso' : 'Terminar y guardar') + '">' + (r.mode === 'break' ? ICO.skip : ICO.stop) + '</button>';
    h += '</div>';
    h += '</div>';
    return h + focusStats();
  }

  function focusStats() {
    var f = FD(), td = C.today(), mon = C.addDays(C.mondayOf(td), 7 * (ui.fWeek || 0)), day = ui.fDay || td;
    var hoy = sumBetween(td, td), sem = sumBetween(C.mondayOf(td), C.addDays(C.mondayOf(td), 6)), mes = sumBetween(td.slice(0, 7) + '-01', td.slice(0, 7) + '-31');
    var h = '<div class="sec">Tu registro</div><div class="ftiles">' +
      '<div><small>Hoy</small><b>' + fmtDur(hoy) + '</b></div><div><small>Esta semana</small><b>' + fmtDur(sem) + '</b></div><div><small>Este mes</small><b>' + fmtDur(mes) + '</b></div></div>';
    // barras de la semana
    var wm = weekMins(mon), max = Math.max.apply(null, wm.concat([60])), tot = wm.reduce(function (a, b) { return a + b; }, 0);
    var md = C.parse(mon), sd = C.parse(C.addDays(mon, 6));
    h += '<div class="card"><div class="calhead" style="margin:0 0 4px"><button class="ar" data-a="fweek" data-n="-1" aria-label="Semana anterior">‹</button><span class="name" style="font-size:15px;text-transform:none">' +
      (ui.fWeek ? md.getDate() + ' ' + MESES[md.getMonth()].slice(0, 3) + ' – ' + sd.getDate() + ' ' + MESES[sd.getMonth()].slice(0, 3) : 'Esta semana') + ' · ' + fmtDur(tot) + '</span>' +
      '<button class="ar" data-a="fweek" data-n="1" aria-label="Semana siguiente"' + ((ui.fWeek || 0) >= 0 ? ' disabled style="opacity:.3"' : '') + '>›</button></div><div class="fbars">';
    wm.forEach(function (m, i) {
      var d = C.addDays(mon, i);
      h += '<button class="fb' + (d === day ? ' sel' : '') + (d === td ? ' today' : '') + '" data-a="fday" data-date="' + d + '"><span class="fv">' + (m ? fmtShort(m) : '') + '</span>' +
        '<span class="fcol"><i style="height:' + (m ? Math.max(4, Math.round(100 * m / max)) : 0) + '%"></i></span><span class="fd">' + DL[i] + '</span></button>';
    });
    h += '</div><div class="note" style="text-align:center;margin:6px 0 2px">Toca un día para ver sus sesiones.</div></div>';
    // en qué se ha ido el tiempo
    var per = ui.fPer || 'semana', by = ui.fBy || 'tarea', a, b;
    if (per === 'semana') { a = mon; b = C.addDays(mon, 6); } else if (per === 'mes') { a = day.slice(0, 7) + '-01'; b = day.slice(0, 7) + '-31'; } else { a = '0000'; b = '9999'; }
    var groups = {}, all = 0;
    f.s.forEach(function (x) {
      var d = sessDay(x); if (d < a || d > b) return;
      var t = x.task && findTask(x.task), k, name, c;
      if (by === 'tarea') { k = t ? 't' + t.id : 'n' + (x.scope || ''); name = t ? t.title : 'Sin tarea' + (x.scope ? ' · ' + C.scopeById(x.scope).name : ''); c = t ? C.scopeById(t.scope).color : x.scope ? C.scopeById(x.scope).color : '#8d8d96'; }
      else { var sc = t ? t.scope : x.scope; k = sc || 'none'; name = sc ? C.scopeById(sc).name : 'Sin ámbito'; c = sc ? C.scopeById(sc).color : '#8d8d96'; }
      if (!groups[k]) groups[k] = { name: name, c: c, m: 0, n: 0 };
      groups[k].m += x.m; groups[k].n++; all += x.m;
    });
    var gl = Object.keys(groups).map(function (k) { return groups[k]; }).sort(function (p, q) { return q.m - p.m; });
    h += '<div class="sec">¿En qué lo has dedicado?</div><div class="card"><div class="seg sm"><button class="' + (per === 'semana' ? 'on' : '') + '" data-a="fper" data-v="semana">' + (ui.fWeek ? 'Esa semana' : 'Esta semana') + '</button>' +
      '<button class="' + (per === 'mes' ? 'on' : '') + '" data-a="fper" data-v="mes">' + MESES[+day.slice(5, 7) - 1].charAt(0).toUpperCase() + MESES[+day.slice(5, 7) - 1].slice(1) + '</button>' +
      '<button class="' + (per === 'todo' ? 'on' : '') + '" data-a="fper" data-v="todo">Siempre</button></div>' +
      '<div class="seg sm"><button class="' + (by === 'tarea' ? 'on' : '') + '" data-a="fby" data-v="tarea">Por tarea</button><button class="' + (by === 'ambito' ? 'on' : '') + '" data-a="fby" data-v="ambito">Por ámbito</button></div>';
    if (!gl.length) h += '<div class="note" style="text-align:center;margin:10px 0">Aún no hay tiempo de enfoque en este periodo.</div>';
    gl.forEach(function (g) {
      var p = Math.round(100 * g.m / all);
      h += '<div class="frow" style="--c:' + g.c + '"><div class="ft"><i></i><span>' + esc(g.name) + '</span><b>' + fmtDur(g.m) + '</b></div>' +
        '<div class="fl2"><span class="qbar"><b style="width:' + Math.max(p, 2) + '%"></b></span><small>' + p + ' % · ' + (g.n === 1 ? '1 sesión' : g.n + ' sesiones') + '</small></div></div>';
    });
    h += '</div>';
    // sesiones del día elegido
    var ses = f.s.filter(function (x) { return sessDay(x) === day; }).sort(function (p, q) { return p.st - q.st; });
    h += '<div class="sec">Sesiones · ' + (day === td ? 'hoy' : longDate(day)) + '</div><div class="card fses">';
    if (!ses.length) h += '<div class="note" style="margin:6px 0">Ninguna sesión este día.</div>';
    ses.forEach(function (x) {
      var t = x.task && findTask(x.task), s0 = new Date(x.st), s1 = new Date(x.en), c = t ? C.scopeById(t.scope).color : x.scope ? C.scopeById(x.scope).color : '#8d8d96';
      h += '<div class="fsr" style="--c:' + c + '"><i></i><div class="fst"><b>' + esc(t ? t.title : 'Sin tarea' + (x.scope ? ' · ' + C.scopeById(x.scope).name : '')) + '</b><small>' +
        hm(s0.getHours() * 60 + s0.getMinutes()) + '–' + hm(s1.getHours() * 60 + s1.getMinutes()) + (x.mode === 'manual' ? ' · añadida a mano' : x.mode === 'pomo' ? ' · pomodoro' : ' · cronómetro') + '</small></div>' +
        '<span class="fm">' + fmtDur(x.m) + '</span><button class="ibtn x" data-a="fdel" data-id="' + esc(x.id) + '" aria-label="Borrar sesión">✕</button></div>';
    });
    h += '<button class="btn block" data-a="fadd" style="margin:10px 0 2px">＋ Añadir tiempo a mano</button></div>';
    return h;
  }

  // Elegir la tarea (o solo un ámbito) para el enfoque
  function openFocusPick() {
    var td = C.today(), q = (ui.fq || '').toLowerCase(), sel = focusSel();
    var seen = {}, rows = [];
    function add(t, why) { if (seen[t.id] || t.deleted) return; seen[t.id] = 1; if (q && t.title.toLowerCase().indexOf(q) < 0) return; rows.push({ t: t, why: why }); }
    C.tasksOn(D, td).forEach(function (x) { if (!C.getState(x.t, x.d)) add(x.t, 'Hoy'); });
    for (var i = 1; i <= 7; i++) C.tasksOn(D, C.addDays(td, i)).forEach(function (x) { if (!C.getState(x.t, x.d)) add(x.t, 'Próximos días'); });
    D.tasks.forEach(function (t) { if (!t.date && !C.getState(t)) add(t, 'Sin fecha'); });
    if (q) D.tasks.forEach(function (t) { add(t, 'Otras'); });
    var h = '<h2>¿En qué te vas a enfocar?</h2><input id="fp-q" placeholder="Buscar tarea…" value="' + esc(ui.fq || '') + '" autocomplete="off">' +
      '<div class="lbl" style="margin-top:12px">Sin tarea (opcional: elige un ámbito)</div><div class="chips">' +
      '<button class="chip ' + (!sel.task && !sel.scope ? 'on' : '') + '" data-a="fpset" data-v="">Nada</button>' +
      C.SCOPES.map(function (s) { return '<button class="chip ' + (!sel.task && sel.scope === s.id ? 'on' : '') + '" data-a="fpset" data-v="s:' + s.id + '"><i class="sw" style="background:' + s.color + '"></i> ' + s.name + '</button>'; }).join('') + '</div>';
    var last = '';
    rows.slice(0, 80).forEach(function (o) {
      if (o.why !== last) { h += '<div class="lbl" style="margin-top:12px">' + o.why + '</div>'; last = o.why; }
      var sc = C.scopeById(o.t.scope);
      h += '<button class="fpick' + (sel.task === o.t.id ? ' on' : '') + '" data-a="fpset" data-v="t:' + esc(o.t.id) + '"><i class="sw" style="background:' + sc.color + '"></i><span>' + esc(o.t.title) + '</span><small>' + sc.name + '</small></button>';
    });
    if (!rows.length) h += '<div class="note" style="margin-top:12px">No hay tareas' + (q ? ' con ese nombre' : ' pendientes') + '.</div>';
    h += '<div class="actions"><button class="btn" data-a="close">Cerrar</button></div>';
    openSheet(h, 'tall');
  }
  function setFocusSel(v) {
    var f = FD(), sel = !v ? { task: null, scope: null } : v.slice(0, 2) === 't:' ? { task: v.slice(2), scope: null } : { task: null, scope: v.slice(2) };
    ui.fsel = sel;
    if (f.run) { f.run.task = sel.task; f.run.scope = scopeOfSel(sel); save(); planAvisos(true); }
    closeSheet(); ui.fq = ''; render();
  }
  function focusOfTask(id) { var n = 0; (D.focus && D.focus.s || []).forEach(function (x) { if (x.task === id) n += x.m; }); return n; }

  // Añadir tiempo a mano (por ejemplo, si estudiaste sin poner el cronómetro)
  function openFocusAdd() {
    var day = ui.fDay || C.today(), sel = focusSel();
    var opts = '<option value="">Sin tarea</option>', seen = {};
    function opt(t) { if (seen[t.id] || t.deleted) return; seen[t.id] = 1; opts += '<option value="t:' + esc(t.id) + '"' + (sel.task === t.id ? ' selected' : '') + '>' + esc(t.title) + '</option>'; }
    if (sel.task && findTask(sel.task)) opt(findTask(sel.task));
    C.tasksOn(D, day).forEach(function (x) { opt(x.t); });
    FD().s.slice(-40).reverse().forEach(function (x) { var t = x.task && findTask(x.task); if (t) opt(t); });
    D.tasks.forEach(function (t) { if (!C.getState(t) && !t.rec) opt(t); });
    openSheet('<h2>Añadir tiempo a mano</h2>' +
      '<div class="row"><div style="flex:1"><div class="lbl">Día</div><input type="date" id="fa-d" value="' + day + '"></div><div style="flex:1"><div class="lbl">Empezó a las</div><input type="time" id="fa-t" value="' + (new Date().getHours() < 1 ? '00:00' : C.pad(new Date().getHours() - 1) + ':00') + '"></div></div>' +
      '<div class="lbl" style="margin-top:10px">Duración (minutos)</div><input type="number" id="fa-m" min="1" max="720" value="30" inputmode="numeric">' +
      '<div class="lbl" style="margin-top:10px">Tarea</div><select id="fa-task">' + opts + '</select>' +
      '<div class="lbl" style="margin-top:10px">Ámbito (si no eliges tarea)</div><select id="fa-sc"><option value="">Ninguno</option>' + C.SCOPES.map(function (s) { return '<option value="' + s.id + '"' + (!sel.task && sel.scope === s.id ? ' selected' : '') + '>' + s.name + '</option>'; }).join('') + '</select>' +
      '<div class="note" id="fa-msg" style="color:#ff6b6b"></div>' +
      '<div class="actions"><button class="btn primary" data-a="faddgo">Añadir</button><button class="btn" data-a="close">Cancelar</button></div>');
  }
  function saveFocusAdd() {
    var d = $('fa-d').value, tm = $('fa-t').value || '00:00', m = parseInt($('fa-m').value, 10), tv = $('fa-task').value;
    if (!d) { $('fa-msg').textContent = 'Elige el día.'; return; }
    if (!(m >= 1 && m <= 720)) { $('fa-msg').textContent = 'La duración debe ser de 1 a 720 minutos.'; return; }
    var st = C.parse(d), p = tm.split(':'); st.setHours(+p[0], +p[1], 0, 0);
    var task = tv ? tv.slice(2) : null, t = task && findTask(task), scope = t ? t.scope : ($('fa-sc').value || null);
    addSession(st.getTime(), st.getTime() + m * 60000, m, task, scope, 'manual');
    ui.fDay = d; save(); closeSheet(); render();
  }

  /* ============ 8. GESTOR (DINERO) ============ */
  /* ---------- Gestor: el dinero (movimientos, presupuestos del periodo y ahorro). Cálculos en money.js ---------- */
  var MY = window.Money;
  // v51 Gestor 2.0: 4 sitios (dónde está el dinero) y 4 bolsas (para qué es). Ver money.js.
  var ACC = {}; MY.SITES.forEach(function (x) { ACC[x.id] = { n: x.name, c: x.color }; });
  var BAGN = { fijos: 'Fijos', libres: 'Libres de culpa', ahorro: 'Ahorro', inversion: 'Inversión' };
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
    var lines = [['Ingresos', st.nom + st.extra, 'in'], ['Gastos fijos', -st.gF], ['Libres de culpa', -st.gL], ['Invertido', -st.gI], ['Pagado con el ahorro', -st.gA]];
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
    return '<div class="sec">¿En qué se va?</div><div class="card">' + rows.map(function (r) {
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
  function viewGestor() {
    var M = MD(), td = C.today(), S = MY.calc(M, td);
    if (!S) {
      setTop('Dinero', 'Tu dinero');
      return trayRow('compras') + '<div class="card mintro"><b>Empieza a llevar tu dinero aquí</b><p>Apunta lo que te entra, lo que gastas y lo que mueves. La app reparte cada nómina entre fijos, libres de culpa, inversión y ahorro, y te dice cuánto te queda de cada cosa.</p>' +
        '<p>Sabe dónde está tu dinero (tarjeta, efectivo y tus dos apartados) y para qué es. Cada mes empieza el día que cobras; lo que te sobre de fijos y libres pasa solo al ahorro.</p>' +
        '<button class="btn primary block" data-a="moset">Configurar el punto de partida</button></div>';
    }
    var cur = S.cur, left = C.diffDays(td, cur.end);
    setTop('Dinero', 'Mes del ' + perName(S.period) + ' · ' + (left === 0 ? 'cierra hoy' : left === 1 ? 'cierra mañana' : 'cierra en ' + left + ' días'));
    // 1) Puedes gastar (lo que queda en fijos y libres) + botón ＋
    var tf = cur.fIni + cur.asigF, tl = cur.lIni + cur.asigL;
    var perDay = S.libres > 0 ? eur(Math.floor(S.libres / (left + 1))) + ' al día hasta el cierre' : '';
    var h = trayRow('compras') + '<div class="card mhero">'; // v73: Compras en espera arriba, como Ideas en Hoy
    h += '<div class="mhtop"><div><small>Puedes gastar</small><b class="mbig' + (S.fijos + S.libres < 0 ? ' neg' : '') + '">' + eur(S.fijos + S.libres) + '</b></div>' +
      '<button class="madd" data-a="moadd" aria-label="Apuntar movimiento">+</button></div>' +
      budRow('Fijos', MY.cat('fijos').color, S.fijos, tf, cur.gF) + budRow('Libres de culpa', MY.cat('libres').color, S.libres, tl, cur.gL, perDay) +
      // v53: inversión y ahorro van aparte: NO suman en «Puedes gastar» (la inversión es para invertirla y el ahorro no se toca)
      '<div class="msep"></div>' +
      budRow('Por invertir', MY.cat('inversion').color, S.inversion, (cur.ivIni || 0) + cur.asigI, cur.gI).replace('Gastado ', 'Invertido ') + saveRow(S, cur) + '</div>';
    // 2) Avisos: bolsas en negativo y dinero pendiente de llevar a un apartado
    var av = '';
    [['fijos', S.fijos], ['libres', S.libres]].forEach(function (x) {
      if (x[1] < 0) av += '<div class="mwarn"><span>' + BAGN[x[0]] + ' en negativo: ' + eur(x[1]) + '</span><button data-a="mocover" data-v="' + x[0] + '">Tapar con Ahorro</button></div>';
    });
    [['ah', S.pendAh, 'Apartado Ahorro'], ['iv', S.pendIv, 'Apartado Inversión']].forEach(function (x) {
      // v55: solo se avisa de pasar dinero AL apartado (el aviso de «ya no es de su bolsa» se quitó)
      if (x[1] > 0) av += '<div class="mwarn"><span>Pasa ' + eur(x[1]) + ' de la tarjeta a ' + x[2] + '</span><button data-a="mopend" data-v="' + x[0] + '">Hecho</button></div>';
    });
    h += av;
    // v73: Compras en espera está arriba (fila de bandeja)
    // 3) Atajos
    var q = quicks(M);
    if (q.length) h += '<div class="chips mquick">' + q.map(function (x, i) {
      return '<button class="chip sc" style="--c:' + MY.cat(x.cat).color + '" data-a="moquick" data-v="' + i + '"><span class="sw"></span>' + esc(x.txt) + '</button>'; }).join('') + '</div>';
    // 4) Dónde está y bolsas que se acumulan
    h += '<div class="sec">Dónde está tu dinero</div><div class="card msites">' + MY.SITES.map(function (x) {
      return '<div class="mvrow" style="--c:' + x.color + '"><span><i class="dot"></i>' + x.name + '</span><b class="' + (S.site[x.id] < 0 ? 'neg' : '') + '">' + eur(S.site[x.id]) + '</b></div>'; }).join('') +
      '<div class="mvrow mclose"><span>Total</span><b>' + eur(S.total) + '</b></div></div>';
    // v53: «Acumulado»: lo que ya tienes de meses anteriores, sin contar este mes
    var ahA = cur.ahIni || 0, ivA = cur.ivIni || 0;
    h += '<div class="sec">Acumulado</div><div class="card">' +
      '<div class="bud" style="--c:' + MY.cat('ahorro').color + '"><div class="bh"><i></i><span>Ahorro</span><b class="' + (ahA < 0 ? 'neg' : 'pos') + '">' + eur(ahA) + '</b></div></div>' +
      '<div class="bud" style="--c:' + MY.cat('inversion').color + '"><div class="bh"><i></i><span>Inversión</span><b class="' + (ivA < 0 ? 'neg' : '') + '">' + eur(ivA) + '</b></div>' +
      (S.invTot ? '<small>Invertido desde el inicio ' + eur(S.invTot) + '</small>' : '') + '</div>' +
      '<div class="note" style="margin:6px 0 0">Lo que tenías al empezar este mes, de meses anteriores. Lo de este mes se suma al cerrarlo.</div></div>';
    h += perSubs(cur);
    var nMov = MY.movIn(M, S.period.start, S.period.end).length;
    h += '<div class="sec">Últimos movimientos <span class="sn">' + nMov + '</span></div>' + perMoves(M, S.period, 'Aún no hay movimientos este mes. Pulsa + para apuntar uno.');
    var nh = S.hist.length;
    h += '<div class="card set" style="margin-top:16px">' +
      mrow({ a: 'mohist', i: 'list', c: '#4a9bff', t: 'Registro de meses anteriores', sub: nh ? (nh === 1 ? '1 mes cerrado' : nh + ' meses cerrados') + ' · resumen y movimientos' : 'Aún no hay ningún mes cerrado' }) +
      mrow({ a: 'moadj', i: 'bank', c: '#34c759', t: 'Cuadrar con el banco', sub: 'Escribe lo que hay de verdad en cada sitio y se ajusta la diferencia' }) +
      mrow({ a: 'moset', i: 'sliders', c: '#ff7a21', t: 'Ajustes del Gestor', sub: 'Lo que tienes en cada sitio · reparto ' + S.cfg.split.fijos + '/' + S.cfg.split.libres + '/' + S.cfg.split.inversion + '/' + S.cfg.split.ahorro + ' · subcategorías' }) + '</div>';
    return h;
  }
  /* ---------- v69 (pedido por el usuario): Gestor › Compras en espera ----------
     Para no comprar por impulso: lo que quieres comprar se apunta y tiene que madurar SIEMPRE 14 días. Pasado el plazo sale en
     «Listas para decidir» (y como aviso en el Gestor): Comprar · No lo compro · Esperar 14 días más. Lo que decides no comprar suma en «Te has ahorrado».
     D.compras = [{ id, n, c (céntimos o null), nota, d (día en que se apuntó o se volvió a poner a esperar), st: 'esp' | 'comp' | 'desc', at (día de la decisión) }] */
  var CP_DIAS = 14;
  document.addEventListener('keydown', function (e) { // v69: Enter en la lista de la compra y en Compras en espera
    if (e.key !== 'Enter' || !e.target || !e.target.id) return;
    var t = e.target.id, b = t === 'xf-in' ? '[data-a="xfadd"]' : t === 'xc-c' ? '[data-a="xcadd"]' : t === 'iq-in' ? '[data-a="ideaq"]' : t === 'gy-kg' ? '[data-a="gkgsave"]' : null;
    if (t === 'xc-n') { e.preventDefault(); $('xc-c').focus(); return; }
    if (b) { e.preventDefault(); var el = document.querySelector(b); if (el) el.click(); }
  });
  function CPL() { return Array.isArray(D.compras) ? D.compras : []; }
  function cpReady(x) { return C.addDays(x.d, CP_DIAS); }
  function cpSplit() {
    var td = C.today(), L = CPL(), esp = L.filter(function (x) { return x.st === 'esp'; });
    return { ya: esp.filter(function (x) { return cpReady(x) <= td; }), mad: esp.filter(function (x) { return cpReady(x) > td; }).sort(function (a, b) { return a.d < b.d ? -1 : 1; }),
      comp: L.filter(function (x) { return x.st === 'comp'; }), desc: L.filter(function (x) { return x.st === 'desc'; }) };
  }
  // v73: misma forma que Ideas: resumen («Te has ahorrado»), cuadro para apuntar, «Para decidir» con ✓ Comprar · reloj Esperar más · ✕ No lo compro,
  // y plegadas «Madurando» y «Cerradas» (lo decidido)
  function viewCompras() {
    var P = cpSplit(), td = C.today(), ah = 0, o = ui.cpo || (ui.cpo = {});
    P.desc.forEach(function (x) { ah += x.c || 0; });
    setTop('Compras en espera', P.mad.length + ' madurando' + (P.ya.length ? ' · ' + P.ya.length + ' para decidir' : ''));
    var h = sumCard({ lb: 'Te has ahorrado', big: eur(ah), sub: 'sin comprar lo que no necesitabas · cada compra espera ' + CP_DIAS + ' días' });
    h += '<div class="qadd"><input id="xc-n" placeholder="¿Qué quieres comprar?" autocomplete="off" enterkeyhint="next"><input id="xc-c" class="qprice" placeholder="Precio" inputmode="decimal" autocomplete="off"><button class="qaddb" data-a="xcadd" aria-label="Apuntar">+</button></div>';
    h += '<div class="sec">Para decidir<span class="sn">' + P.ya.length + '</span></div>';
    h += '<div class="card ilist">' + (P.ya.length ? P.ya.map(function (x) {
      return '<div class="irow rv"><div class="ib" data-a="xcedit" data-id="' + esc(x.id) + '"><span class="it">' + esc(x.n) + '</span><small>' + (x.c != null ? eur(x.c) + ' · ' : '') + 'esperó ' + CP_DIAS + ' días</small></div>' +
        '<button class="ibt ok" data-a="xcbuy" data-id="' + esc(x.id) + '" aria-label="Comprar">' + IC_OK + '</button><button class="ibt" data-a="xcwait" data-id="' + esc(x.id) + '" aria-label="Esperar más">' + IC_CLK + '</button><button class="ibt" data-a="xcno" data-id="' + esc(x.id) + '" aria-label="No lo compro">' + IC_X + '</button></div>';
    }).join('') : '<div class="note" style="margin:10px 2px">Nada listo todavía. Lo que apuntas madura ' + CP_DIAS + ' días.</div>') + '</div>';
    if (P.ya.length) h += '<div class="note tri3">✓ Comprar · reloj Esperar ' + CP_DIAS + ' días más · ✕ No lo compro</div>';
    var fold = function (k, name, arr, row) {
      if (!arr.length) return '';
      return '<button class="sec fold' + (o[k] ? ' open' : '') + '" data-a="cpfold" data-v="' + k + '"><span>' + name + '</span><span class="sn">' + arr.length + '</span><span class="fch">›</span></button>' + (o[k] ? '<div class="card ilist">' + arr.map(row).join('') + '</div>' : '');
    };
    h += fold('mad', 'Madurando', P.mad, function (x) {
      var n = C.diffDays(td, cpReady(x));
      return '<div class="irow"><div class="ib" data-a="xcedit" data-id="' + esc(x.id) + '"><span class="it">' + esc(x.n) + '</span><small>' + (x.c != null ? eur(x.c) + ' · ' : '') + (n === 1 ? 'queda 1 día' : 'quedan ' + n + ' días') + '</small></div><span class="chev">›</span></div>';
    });
    var hist = P.comp.concat(P.desc).sort(function (a, b) { return (b.at || '') < (a.at || '') ? -1 : 1; }).slice(0, 30);
    h += fold('dec', 'Cerradas', hist, function (x) {
      return '<div class="irow"><div class="ib" data-a="xcedit" data-id="' + esc(x.id) + '"><span class="it">' + esc(x.n) + '</span><small>' + (x.st === 'comp' ? 'Comprada' : 'No comprada') + (x.at ? ' · ' + esc(dayWordAbs(x.at)) : '') + (x.c != null ? ' · ' + eur(x.c) : '') + '</small></div><span class="chev">›</span></div>';
    });
    return h;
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
        save(); render(); toast('Apuntado. Podrás decidir el ' + shortDate(C.addDays(td, CP_DIAS))); break;
      case 'xcbuy':
        if (!x) break; x.st = 'comp'; x.at = td; save(); render();
        if (MY.cfgOf(MD()) && confirm('¿Apuntar el gasto en el Gestor ahora?')) openMov(null, { txt: x.n, c: x.c != null ? MY.plain(x.c) : '' });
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
  // Registro de meses anteriores
  function openHist() {
    var S = MY.calc(MD(), C.today()); if (!S) return;
    var h = '<div class="tkh"><button class="tkx tkc" data-a="close" aria-label="Cerrar">✕</button><b>Meses anteriores</b><span style="min-width:70px"></span></div>';
    if (!S.hist.length) h += '<div class="empty">Aún no hay ningún mes cerrado. El primero se cierra el ' + esc(longDate(C.addDays(S.period.end, 1))) + '.</div>';
    S.hist.slice().reverse().forEach(function (st) {
      var g = st.gF + st.gL + st.gI + st.gA;
      h += '<button class="mhist" data-a="mohistp" data-v="' + st.start + '"><div><b>' + perName(st) + '</b><small>Ingresos ' + eur(st.nom + st.extra) + ' · gastos ' + eur(g) + '</small></div>' +
        '<span class="' + (st.toSave < 0 ? 'neg' : 'pos') + '">' + eur(st.toSave, true) + '<small>al ahorro</small></span><span class="chev">›</span></button>';
    });
    openSheet(h, 'tall form2');
  }
  function openHistP(start) {
    var M = MD(), S = MY.calc(M, C.today()), st = MY.statsFor(S, start); if (!st) return openHist();
    ui.gHist = start;
    openSheet('<div class="tkh"><button class="tkx" data-a="mohist">‹ Volver</button><b>' + perName(st) + '</b><span style="min-width:70px"></span></div>' +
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
      (mf.kind === 'ajuste' ? '<span style="min-width:70px"></span>' : '<button class="tks" data-a="mosave">' + (isNew ? 'Añadir' : 'Guardar') + '</button>') + '</div>';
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
    if (mf.date < cf.start) { msg.textContent = 'La fecha es anterior al inicio del Gestor (' + shortDate(cf.start) + ').'; return; }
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
      '<div class="lbl">Si falta o sobra en tarjeta o efectivo, ¿de qué bolsa?</div><div class="chips" id="ad-to">' + [['libres', 'Libres de culpa'], ['fijos', 'Fijos'], ['ahorro', 'Ahorro']].map(function (o) {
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

  // Ajustes del Gestor: punto de partida, reparto y subcategorías
  function openMset() {
    var M = MD(), cf = MY.cfgOf(M), first = !cf;
    cf = cf || { start: nextStart(), split: MY.SPLIT, init: { t: 0, e: 0, ah: 0, iv: 0, f: 0, l: 0, i: 0 }, subs: MY.SUBS };
    var used = M.mov.length > 0, sp = cf.split, I = cf.init;
    var inp = function (id, v, ph) { return '<input id="' + id + '" inputmode="decimal" value="' + (v ? MY.plain(v) : '') + '" placeholder="' + (ph || '0,00') + '">'; };
    var day = cf.day || 5;
    var h = '<h2>' + (first ? 'Punto de partida' : 'Ajustes del Gestor') + '</h2>' +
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
      (!first ? '<button class="btn danger" data-a="moreset">Borrar todo el Gestor</button>' : '') + '</div>';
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

  /* ============ 10. ENTRENO (FUERZA) ============ */
  /* v63: rutinas que se repiten (Pecho, Espalda, Pierna). D.gym = { rut: [rutina], mov: [texto], ses: [sesión], cur: entreno en marcha o null }
     rutina: { id, n, ex: [ejercicio] } · ejercicio: { id, n, sets, r (rango de reps, texto), rir, rest (s), kg (null = sin peso), step (kg), last: [reps de la última vez] }
     sesión: { id, rut, n, d, st, en, mov, ex: [{ id, n, kg, reps: [hechas] }], src? ('notion' = punto de partida) }
     cur: { id, rut, d, st, mov, ex: [{ id, kg, reps: [n o null], ok }], rest: { end, len } | null }
     Al abrir la app no se escribe nada: la plantilla solo se carga cuando el usuario lo pide. */
  var GTPL = [
    ['pecho', 'Pecho', [
      ['pinc', 'Press inclinado', 3, '6-10', '1', 150, 28, 2, [10, 10, 8]],
      ['pplano', 'Press plano', 3, '8-10', '1', 150, 24, 2, [10, 12, 10]],
      ['elat', 'Elevaciones laterales', 3, '12-15', '0', 120, 5, 1, [12, 13, 10]],
      ['pfran', 'Press francés mancuerna', 2, '10-12', '1', 120, 5, 1, [12, 10]],
      ['extri', 'Extensión tríceps cuerda', 2, '8-10', '0', 120, 10, 1, [10, 9]],
      ['rueda', 'Rueda abdominal', 2, '8-10', '0', 120, null, 1, [12]]]],
    ['espalda', 'Espalda', [
      ['remo', 'Remo barra prono', 3, '8-10', '1', 150, 20, 2, [10, 10, 10]],
      ['jalon', 'Jalón al pecho amplio', 3, '8-10', '0', 150, 30, 2, [10, 10, 10]],
      ['face', 'Face pull', 2, '10-12', '0', 120, 14, 1, [12, 12]],
      ['curl', 'Curl bíceps alterno', 2, '16-18', '1', 120, 8, 1, [16, 16]],
      ['martillo', 'Curl martillo', 2, '10-12', '1', 120, 7, 1, []],
      ['pallof', 'Press pallof', 2, '12-15', '0', 120, null, 1, []]]],
    ['pierna', 'Pierna', [
      ['sent', 'Sentadilla', 3, '6-8', '1', 150, 25, 2, [8, 8, 5]],
      ['pmr', 'Peso muerto rumano', 3, '8-10', '1', 150, 20, 2, [12, 12, 10]],
      ['hip', 'Hip thrust', 3, '10-12', '1', 150, 20, 2, [12, 12, 6]],
      ['sumo', 'Sentadilla sumo isquios', 3, '12-14', '0', 150, 15, 1, [12, null, 7]],
      ['crunch', 'Crunch en polea', 2, '10-12', '0', 120, 15, 1, [10, 7]]]]
  ];
  var GTPL_D = { pecho: '2026-11-11', espalda: '2026-11-11', pierna: '2026-11-03' }; // fecha de lo apuntado en Notion
  var GMOV = ['Acostarse hacia atrás + rodilla al pecho', 'Quitar arco + puente de glúteo', 'Gato-vaca', 'Cobra + postura del niño', 'Y-T-W', '90-90 de cadera',
    'Zancada profunda', 'Estiramiento de isquios', 'Abrirme de piernas', 'Bear walk', 'Monkey walk lateral', 'Gorilla walk', 'Lizard crawl'];
  var GREST = [45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300];
  function GY() {
    var g = D.gym;
    if (!g || typeof g !== 'object' || Array.isArray(g)) return null;
    if (!Array.isArray(g.rut)) g.rut = [];
    if (!Array.isArray(g.mov)) g.mov = [];
    if (!Array.isArray(g.ses)) g.ses = [];
    g.rut.forEach(function (r) { if (!Array.isArray(r.ex)) r.ex = []; r.ex.forEach(function (e) { if (!Array.isArray(e.last)) e.last = []; if (!(e.sets >= 1)) e.sets = 3; if (!(e.rest > 0)) e.rest = 90; if (!(e.step > 0)) e.step = 1; }); });
    if (g.cur && (typeof g.cur !== 'object' || !Array.isArray(g.cur.ex))) g.cur = null;
    return g;
  }
  function gymTemplate() {
    var g = { rut: [], mov: GMOV.slice(), ses: [], cur: null };
    GTPL.forEach(function (r) {
      var rr = { id: r[0], n: r[1], ex: r[2].map(function (e) { return { id: e[0], n: e[1], sets: e[2], r: e[3], rir: e[4], rest: e[5], kg: e[6], step: e[7], last: e[8].slice() }; }) };
      g.rut.push(rr);
      g.ses.push({ id: C.uid(), rut: rr.id, n: rr.n, d: GTPL_D[rr.id], st: 0, en: 0, mov: false, src: 'notion',
        ex: rr.ex.filter(function (e) { return e.last.length; }).map(function (e) { return { id: e.id, n: e.n, kg: e.kg, reps: e.last.filter(function (x) { return x != null; }) }; }) });
    });
    return g;
  }
  function rutById(id) { var g = GY(); return g ? byId(g.rut, id) : null; }
  function gExFind(id) { var g = GY(), r = null; (g ? g.rut : []).forEach(function (x) { var e = byId(x.ex, id); if (e && !r) r = { r: x, e: e }; }); return r; }
  function kgTxt(k) { return k == null ? '' : String(Math.round(k * 100) / 100).replace('.', ','); }
  function mmss(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + C.pad(s % 60); }
  function gCurEx(id, mk) {
    var cur = GY().cur, s = byId(cur.ex, id);
    if (!s && mk) { var f = gExFind(id); s = { id: id, kg: f ? f.e.kg : null, reps: [], ok: false }; cur.ex.push(s); }
    return s;
  }
  function gNext() {
    var g = GY(); if (!g || !g.rut.length) return null;
    var real = g.ses.filter(function (s) { return !s.src; }), last = real[real.length - 1] || g.ses[g.ses.length - 1];
    var i = last ? g.rut.map(function (r) { return r.id; }).indexOf(last.rut) : -1;
    return g.rut[(i + 1) % g.rut.length];
  }
  // v73: plan de la semana (5 entrenos). Por defecto, con las rutinas Pecho, Espalda y Pierna: Pecho, Espalda, Pierna, Pecho, Espalda;
  // con otras rutinas, se repiten en su orden hasta 5. Lo hecho = entrenos de esta semana (lunes a domingo), en orden.
  function gWeek(g, td) {
    var ids = g.rut.map(function (r) { return r.id; }), plan = [];
    if (Array.isArray(g.plan) && g.plan.length) plan = g.plan.map(rutById).filter(Boolean);
    if (!plan.length && g.rut.length) for (var i = 0; i < 5; i++) plan.push(g.rut[i % g.rut.length]);
    var mon = C.mondayOf(td), done = g.ses.filter(function (s) { return !s.src && s.d >= mon && s.d <= td && ids.indexOf(s.rut) >= 0; })
      .sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : (a.st || 0) - (b.st || 0); });
    var next = done.length < plan.length ? plan[done.length] : gNext();
    return { plan: plan, done: done, next: next };
  }
  function gLastOf(rid) { var g = GY(), L = g.ses.filter(function (s) { return s.rut === rid; }); return L[L.length - 1] || null; }
  // Historial de un ejercicio: [{ d, kg, reps }] de más antiguo a más nuevo
  function gHist(eid) {
    var out = [];
    GY().ses.slice().sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : a.st - b.st; }).forEach(function (s) {
      s.ex.forEach(function (x) { if (x.id === eid && x.reps && x.reps.length) out.push({ d: s.d, kg: x.kg, reps: x.reps, src: s.src }); });
    });
    return out;
  }
  function gDelta(a, b) { // a = ahora, b = antes
    if (a == null || b == null) return '';
    var d = Math.round((a - b) * 100) / 100;
    return d === 0 ? '=' : (d > 0 ? '+' : '−') + kgTxt(Math.abs(d)) + ' kg';
  }
  function gDeltaCls(t) { return t === '=' ? 'eq' : t.charAt(0) === '+' ? 'up' : t ? 'dn' : ''; }
  var gEl = 0; // reloj del descanso

  function viewEntreno() {
    var g = GY(), td = C.today();
    if (ui.salud === 'food' && !(g && g.cur && rutById(g.cur.rut))) return viewComida();
    if (!g) {
      setTop('Salud', 'Entrenamiento');
      return saludSeg() + '<div class="card gyempty"><b>Registro de fuerza</b><p>Tus rutinas se repiten y cada ejercicio empieza con el peso de la última vez. Marca las series con dos toques, descansa con un pitido y mira cómo progresas.</p>' +
        '<button class="btn primary block" data-a="gtpl">Cargar mis rutinas (Pecho, Espalda, Pierna)</button><button class="btn block" data-a="gblank">Empezar en blanco</button></div>';
    }
    if (g.cur && rutById(g.cur.rut)) return viewGymRun(g);
    if (ui.gymProg) return viewGymProg(g);
    var W = gWeek(g, td), nx = W.next, movOk = g.movd === td;
    setTop('Salud', g.ses.filter(function (s) { return !s.src && s.d === td; }).length ? 'Hoy ya has entrenado' : 'Entrenamiento');
    var h = saludSeg();
    // v73 (pedido por el usuario): la semana son 5 entrenos de lunes a domingo (Pecho, Espalda, Pierna, Pecho, Espalda), sin atarlos a días.
    if (nx) h += sumCard({ lb: W.done.length >= W.plan.length ? 'Semana completa · el siguiente' : 'Te toca', rt: 'Esta semana ' + Math.min(W.done.length, W.plan.length) + ' de ' + W.plan.length, big: esc(nx.n),
      bar: W.plan.map(function (r, i) { var d = W.done[i]; return { n: r.n, c: '#34c759', f: d ? 1 : 0, vl: d ? '✓ ' + DIAS[C.weekday(C.parse(d.d))].slice(0, 3) : '', cls: i === W.done.length ? 'cur' : '' }; }),
      acts: '<button class="btn primary sgo" data-a="gstart" data-id="' + nx.id + '"><svg viewBox="0 0 24 24"><path d="M7 4.5v15l12-7.5z"/></svg>Empezar ' + esc(nx.n) + '</button>' });
    // v69 (pedido por el usuario): la movilidad va aparte, fuera del entreno
    h += '<button class="card gymov' + (movOk ? ' ok' : '') + '" data-a="gmov"><span class="gyck">' + (movOk ? '✓' : '') + '</span><b>Movilidad</b><small class="gymovs">' + (movOk ? 'Hecha hoy' : g.mov.length + ' ejercicios') + '</small><span class="chev">›</span></button>';
    h += '<div class="sec"><span>Rutinas</span></div><div class="card gylist">';
    g.rut.forEach(function (r) {
      var l = gLastOf(r.id);
      h += '<button class="gyrow" data-a="gstart" data-id="' + r.id + '"><span><b>' + esc(r.n) + '</b><small>' + (l ? 'Última: ' + esc(dayWordAbs(l.d)) : 'Sin hacer') + '</small></span><span class="gygo">Empezar ›</span></button>';
    });
    if (!g.rut.length) h += '<div class="note" style="margin:4px">No tienes rutinas. Créalas en «Editar rutinas».</div>';
    h += '</div>';
    // v69 (pedido por el usuario): el progreso y el historial, en una pantalla aparte (accesible pero no tan a la vista)
    var nReal = g.ses.filter(function (s) { return !s.src; }).length;
    h += '<div class="card gylist gyprog"><button class="gyrow" data-a="gprogopen"><span><b>Registro de entrenos</b><small>Historial y progreso de cada ejercicio · ' + (nReal === 1 ? '1 entreno' : nReal + ' entrenos') + '</small></span><span class="chev">›</span></button></div>';
    h += '<button class="btn block gyedit" data-a="gedit">Editar rutinas y movilidad</button>';
    return h;
  }
  /* ---------- v69 (pedido por el usuario): «Entrenamiento» pasa a ser «Salud», con dos partes: Entrenamiento y Comida ----------
     Internamente la vista sigue llamándose 'entreno' (como 'buzon' en Ideas) para no romper ajustes guardados.
     ui.salud = 'gym' | 'food'; ui.gymProg = pantalla de Progreso e historial (antes estaba a la vista en la pantalla principal).
     Comida: D.food = { shop: [{ id, n, ok }], rec: [{ id, n, ing: [texto], pasos: texto }] }. No se crea hasta que el usuario añade algo. */
  function saludSeg() {
    var k = ui.salud === 'food' ? 'food' : 'gym';
    return '<div class="seg lvseg sseg"><button class="' + (k === 'gym' ? 'on' : '') + '" data-a="xfsub" data-v="gym">Entrenamiento</button><button class="' + (k === 'food' ? 'on' : '') + '" data-a="xfsub" data-v="food">Comida</button></div>';
  }
  function FOOD(mk) { if (!D.food && mk) D.food = { shop: [], rec: [] }; if (D.food) { if (!Array.isArray(D.food.shop)) D.food.shop = []; if (!Array.isArray(D.food.rec)) D.food.rec = []; } return D.food || { shop: [], rec: [] }; }
  /* v73 (pedido por el usuario): «Compra semanal» = checklist simple: lo marcado se queda marcado (sin tachar ni moverse), así sabe lo que compró
     y lo que tiene. Se desmarca todo con «Nueva semana», dentro de la propia lista. Las recetas son solo un sitio donde guardarlas (pantalla aparte). */
  function viewComida() {
    var F = FOOD(), ok = F.shop.filter(function (x) { return x.ok; }).length;
    setTop('Salud', 'Compra semanal y recetas');
    var h = saludSeg() + '<div class="sec">Compra semanal' + (F.shop.length ? '<span class="sn">' + ok + '/' + F.shop.length + '</span>' : '') + '</div>';
    h += '<div class="qadd"><input id="xf-in" placeholder="Añadir a la compra" autocomplete="off" enterkeyhint="done"><button class="qaddb" data-a="xfadd" aria-label="Añadir">+</button></div>';
    h += '<div class="card fshop">' + (F.shop.length ? F.shop.map(function (x) {
      return '<div class="fitm' + (x.ok ? ' ok' : '') + '"><button class="fick" data-a="xfck" data-id="' + esc(x.id) + '" aria-label="Marcar">' + (x.ok ? '✓' : '') + '</button><button class="finm" data-a="xfck" data-id="' + esc(x.id) + '">' + esc(x.n) + '</button><button class="fidel" data-a="xfdel" data-id="' + esc(x.id) + '" aria-label="Quitar de la lista">✕</button></div>';
    }).join('') + (ok ? '<button class="freset" data-a="xfreset">Nueva semana · desmarcar todo</button>' : '') : '<div class="note" style="margin:10px 2px">Apunta lo que compras cada semana. Lo que marques se queda marcado hasta que empieces una semana nueva.</div>') + '</div>';
    h += '<div class="card lgrp" style="margin-top:16px"><button class="lrow" data-a="nav" data-view="recetas"><span class="tric sm">' + IC_BOOK + '</span><span>Recetas<small>' + (F.rec.length === 1 ? '1 guardada' : F.rec.length + ' guardadas') + '</small></span><span class="trch">›</span></button></div>';
    return h;
  }
  var IC_BOOK = '<svg viewBox="0 0 24 24"><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19"/><path d="M9 7.5h6"/></svg>';
  function viewRecetas() {
    var F = FOOD(), q = (ui.recq || '').toLowerCase();
    setTop('Recetas', F.rec.length === 1 ? '1 receta guardada' : F.rec.length + ' recetas guardadas');
    var h = '<div class="qadd"><input id="xr-q" placeholder="Buscar receta" autocomplete="off" value="' + esc(ui.recq || '') + '"><button class="qaddb" data-a="xfrec" aria-label="Nueva receta">+</button></div>';
    var L = F.rec.filter(function (r) { return !q || r.n.toLowerCase().indexOf(q) >= 0; }).sort(function (a, b) { return a.n.localeCompare(b.n, 'es'); });
    if (!F.rec.length) return h + '<div class="empty">Guarda aquí tus recetas: ingredientes y pasos. Pulsa + para añadir la primera.</div>';
    if (!L.length) return h + '<div class="empty">Ninguna receta con «' + esc(ui.recq) + '».</div>';
    return h + '<div class="card gylist">' + L.map(function (r) {
      return '<button class="gyrow" data-rn="' + esc(r.n.toLowerCase()) + '" data-a="xfrv" data-id="' + esc(r.id) + '"><span><b>' + esc(r.n) + '</b><small>' + (r.ing.length === 1 ? '1 ingrediente' : r.ing.length + ' ingredientes') + '</small></span><span class="chev">›</span></button>';
    }).join('') + '</div>';
  }
  document.addEventListener('input', function (e) { // v73: buscador de recetas (filtra sin repintar, para no perder el teclado)
    if (!e.target || e.target.id !== 'xr-q') return;
    ui.recq = e.target.value; var q = ui.recq.trim().toLowerCase();
    [].forEach.call(document.querySelectorAll('[data-rn]'), function (b) { b.style.display = !q || b.dataset.rn.indexOf(q) >= 0 ? '' : 'none'; });
  });
  function recView(id) {
    var r = byId(FOOD().rec, id); if (!r) return;
    openSheet('<h2>' + esc(r.n) + '</h2>' + (r.ing.length ? '<div class="lbl">Ingredientes</div><ul class="gymovl">' + r.ing.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
      (r.pasos ? '<div class="lbl">Pasos</div><div class="frecp">' + esc(r.pasos) + '</div>' : '') +
      '<div class="actions">' + // v73: las recetas ya no mandan ingredientes a la compra (pedido por el usuario)
      '<button class="btn block" data-a="xfrec" data-id="' + esc(r.id) + '">Editar</button><button class="btn block" data-a="close">Cerrar</button></div>', 'tall');
  }
  function recEdit(id) {
    var r = id ? byId(FOOD().rec, id) : null;
    openSheet('<div class="tkh"><button class="tkx tkc" data-a="close" aria-label="Cancelar">✕</button><b>' + (r ? 'Receta' : 'Nueva receta') + '</b><button class="tks" data-a="xfrsave" data-id="' + (r ? esc(r.id) : '') + '">Guardar</button></div>' +
      '<input id="xr-n" placeholder="Nombre de la receta" value="' + (r ? esc(r.n) : '') + '" autocomplete="off">' +
      '<div class="lbl">Ingredientes (uno por línea)</div><textarea id="xr-i" class="gyta" placeholder="2 huevos&#10;100 g de arroz">' + (r ? esc(r.ing.join('\n')) : '') + '</textarea>' +
      '<div class="lbl">Pasos</div><textarea id="xr-p" class="gyta" placeholder="Cómo se hace">' + (r ? esc(r.pasos || '') : '') + '</textarea>' +
      (r ? '<div class="actions"><button class="btn danger block" data-a="xfrdel" data-id="' + esc(r.id) + '">Eliminar receta</button></div>' : ''), 'tall form2');
    if (!r) setTimeout(function () { var el = $('xr-n'); if (el) el.focus(); }, 250);
  }
  function foodAct(a, el) {
    var id = el.dataset.id, v = el.dataset.v, F, x;
    switch (a) {
      case 'xfsub': ui.salud = v; ui.gymProg = false; render(); $('main').scrollTop = 0; break;
      case 'xftab': ui.foodTab = v; render(); break;
      case 'xfadd':
        var inp = $('xf-in'), t = inp && inp.value.trim(); if (!t) { if (inp) inp.focus(); break; }
        F = FOOD(true); t.split(/\s*,\s*|\n/).filter(Boolean).forEach(function (n) { F.shop.push({ id: C.uid(), n: n.slice(0, 80), ok: false }); });
        save(); render(); setTimeout(function () { var e2 = $('xf-in'); if (e2) e2.focus(); }, 30); break;
      case 'xfck': x = byId(FOOD(true).shop, id); if (x) { x.ok = !x.ok; save(); render(); } break;
      case 'xfdel': F = FOOD(true); F.shop = F.shop.filter(function (y) { return y.id !== id; }); save(); render(); break;
      case 'xfclean': F = FOOD(true); F.shop = F.shop.filter(function (y) { return !y.ok; }); save(); render(); break;
      case 'xfreset': // v73: nueva semana = desmarcar todo (con Deshacer)
        F = FOOD(true); var was = F.shop.filter(function (y) { return y.ok; }).map(function (y) { return y.id; });
        F.shop.forEach(function (y) { y.ok = false; }); save(); render();
        toast('Compra semanal desmarcada', function () { FOOD(true).shop.forEach(function (y) { if (was.indexOf(y.id) >= 0) y.ok = true; }); save(); render(); }); break;
      case 'xfrec': recEdit(id); break;
      case 'xfrv': recView(id); break;
      case 'xfrsave':
        var n = $('xr-n').value.trim(); if (!n) { $('xr-n').focus(); break; }
        F = FOOD(true); x = id ? byId(F.rec, id) : null;
        if (!x) { x = { id: C.uid() }; F.rec.push(x); }
        x.n = n.slice(0, 80); x.ing = $('xr-i').value.split('\n').map(function (s) { return s.trim().slice(0, 80); }).filter(Boolean).slice(0, 60); x.pasos = $('xr-p').value.trim().slice(0, 4000);
        save(); closeSheet(); render(); break;
      case 'xfrdel': if (!confirm('¿Eliminar esta receta?')) break; F = FOOD(true); F.rec = F.rec.filter(function (y) { return y.id !== id; }); save(); closeSheet(); render(); break;
      case 'xftoshop':
        x = byId(FOOD(true).rec, id); if (!x) break; F = FOOD(true);
        var have = F.shop.filter(function (y) { return !y.ok; }).map(function (y) { return y.n.toLowerCase(); }), nn = 0;
        x.ing.forEach(function (n) { if (have.indexOf(n.toLowerCase()) < 0) { F.shop.push({ id: C.uid(), n: n, ok: false }); nn++; } });
        save(); closeSheet(); ui.foodTab = 'shop'; render(); toast(nn ? (nn === 1 ? '1 ingrediente añadido' : nn + ' ingredientes añadidos') + ' a la lista' : 'Ya estaban todos en la lista'); break;
      default: return false;
    }
    return true;
  }
  // Progreso e historial (v69: en una pantalla aparte, a la que se entra desde Entrenamiento)
  function viewGymProg(g) {
    setTop('Progreso', 'Entrenamiento');
    var h = '<button class="btn block backtoday" data-a="gprogback">‹ Volver a Entrenamiento</button>';
    g.rut.forEach(function (r) {
      if (!r.ex.length) return;
      h += '<div class="sec"><span>' + esc(r.n) + '</span></div><div class="card gylist">';
      r.ex.forEach(function (e) {
        var H = gHist(e.id), first = H[0], dl = e.kg != null && first ? gDelta(e.kg, first.kg) : '';
        h += '<button class="gyrow" data-a="gprog" data-id="' + e.id + '"><span><b>' + esc(e.n) + '</b><small>' + (e.kg != null ? kgTxt(e.kg) + ' kg' : 'Sin peso') + (e.last.length ? ' · ' + e.last.join(' · ') : '') + '</small></span>' +
          (dl && dl !== '=' ? '<span class="gyd ' + gDeltaCls(dl) + '">' + dl + '</span>' : '') + '<span class="chev">›</span></button>';
      });
      h += '</div>';
    });
    var real = g.ses.filter(function (s) { return !s.src; }).slice(-20).reverse();
    h += '<div class="sec"><span>Últimos entrenos</span></div>';
    if (!real.length) return h + '<div class="note" style="margin:0 4px">Aún no has terminado ningún entreno.</div>';
    h += '<div class="card gylist">';
    real.forEach(function (s) {
      var n = 0; s.ex.forEach(function (x) { n += x.reps.length; });
      h += '<button class="gyrow" data-a="gses" data-id="' + s.id + '"><span><b>' + esc(s.n) + '</b><small>' + esc(dayWordAbs(s.d)) + ' · ' + n + ' series' + (s.en && s.st ? ' · ' + fmtDur((s.en - s.st) / 60000) : '') + '</small></span><span class="chev">›</span></button>';
    });
    return h + '</div>';
  }
  function viewGymRun(g) {
    var cur = g.cur, r = rutById(cur.rut);
    setTop(r.n, '');
    $('subtitle').innerHTML = '<span data-gel>' + fmtDur((Date.now() - cur.st) / 60000) + '</span>';
    var h = gRestBar(cur);
    r.ex.forEach(function (e) {
      var s = byId(cur.ex, e.id) || { kg: e.kg, reps: [], ok: false }, n = Math.max(e.sets, s.reps.length);
      var info = (e.r ? e.r : '') + (e.rir !== '' && e.rir != null ? (e.r ? ' · ' : '') + 'RIR ' + esc(e.rir) : '');
      if (s.ok && !ui.gopen[e.id]) {
        var dn = s.reps.filter(function (x) { return x != null; });
        h += '<button class="card gyex done" data-a="gexopen" data-id="' + e.id + '"><span class="gyck">✓</span><span class="gyexn"><b>' + esc(e.n) + '</b><small>' + (s.kg != null ? kgTxt(s.kg) + ' kg · ' : '') + (dn.length ? dn.join(' · ') : 'sin series') + '</small></span></button>';
        return;
      }
      var dl = e.kg != null && s.kg != null ? gDelta(s.kg, e.kg) : '';
      // v76 (pedido por el usuario): el peso va a la derecha del nombre, a su altura; al tocarlo sale una fila de pesos alrededor (como las reps).
      // Sin − / + ni «=»: la diferencia con la vez anterior solo sale debajo de las series si has cambiado el peso.
      h += '<div class="card gyex"><div class="gyexh"><span class="gyexn"><b>' + esc(e.n) + '</b><small>' + info + '</small></span>' +
        (s.kg != null ? '<button class="gykgp" data-a="gkgset" data-id="' + e.id + '" aria-label="Cambiar peso"><b>' + kgTxt(s.kg) + '</b><small>kg</small></button>' : '') +
        '<button class="gyok' + (s.ok ? ' on' : '') + '" data-a="gexok" data-id="' + e.id + '" aria-label="Ejercicio completado">✓</button></div>';
      h += '<div class="gysets">';
      for (var i = 0; i < n; i++) {
        var v = s.reps[i], pv = e.last[i];
        h += '<button class="gyset' + (v != null ? ' ok' : '') + '" data-a="gset" data-id="' + e.id + '" data-v="' + i + '"><b>' + (v != null ? v : '–') + '</b><small>ant. ' + (pv != null ? pv : '–') + '</small></button>';
      }
      h += '</div>' + (dl && gDeltaCls(dl) !== 'eq' ? '<div class="gydl gyd ' + gDeltaCls(dl) + '">' + dl + ' respecto a la vez anterior</div>' : '') + '</div>';
    });
    h += '<button class="btn block gytest" data-a="gbeeptest">🔔 Probar el pitido</button><button class="btn primary block gyfin" data-a="gfin">Terminar entreno</button><button class="btn block gydisc" data-a="gdiscard">Descartar entreno</button>';
    return h;
  }
  function gRestBar(cur) {
    var rs = cur.rest;
    if (!rs) return '<div id="gyrest" class="hidden"></div>';
    var left = (rs.end - Date.now()) / 1000;
    if (left <= 0) return '<div id="gyrest" class="gyrest go"><b>¡Siguiente serie!</b><button class="gyrb" data-a="grestskip" aria-label="Cerrar">✕</button></div>';
    var p = Math.max(0, Math.min(1, 1 - left / rs.len));
    return '<div id="gyrest" class="gyrest"><span class="gyrl">Descanso</span><b data-grt>' + mmss(left) + '</b><button class="gyrb" data-a="grestm30">−30 s</button><button class="gyrb" data-a="grest30">+30 s</button><button class="gyrb" data-a="grestskip">Saltar</button>' +
      '<i class="gybar"><i data-grp style="width:' + (p * 100).toFixed(1) + '%"></i></i></div>';
  }
  // Pitido al terminar el descanso (v79). Se usa un reproductor de audio (como un vídeo o una canción), no «sonido de fondo»:
  // así el iPhone lo deja sonar aunque esté en modo silencio. El reproductor se «desbloquea» con el primer toque.
  function gWav() {
    var sr = 22050, dur = 2.1, n = Math.floor(sr * dur), buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
    function w(o, t) { for (var i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); }
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    var tones = []; [0, 0.7, 1.4].forEach(function (b) { tones.push([b, 880], [b + 0.16, 1320]); });
    for (var i = 0; i < n; i++) {
      var t = i / sr, x = 0;
      tones.forEach(function (q) { var d = t - q[0]; if (d >= 0 && d < 0.15) { var env = Math.min(1, d / 0.01, (0.15 - d) / 0.02); x += env * (Math.sin(2 * Math.PI * q[1] * d) > 0 ? 1 : -1) * 0.55 + env * Math.sin(2 * Math.PI * q[1] * d) * 0.3; } });
      v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32000, true);
    }
    return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  }
  function gAud() {
    if (!gAud.a) { try { var a = new Audio(gWav()); a.preload = 'auto'; a.setAttribute('playsinline', ''); gAud.a = a; } catch (e) { gAud.a = null; } }
    return gAud.a;
  }
  function gUnlock() { // en un toque: deja el reproductor listo para sonar luego sin toque
    try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) {}
    var a = gAud(); if (!a || gAud.ok || gAud.busy) return;
    gAud.busy = true; a.muted = true;
    try {
      var pr = a.play();
      var done = function () { gAud.busy = false; a.muted = false; if (gAud.want) return; a.pause(); a.currentTime = 0; };
      if (pr && pr.then) pr.then(function () { gAud.ok = true; done(); }, function () { gAud.busy = false; a.muted = false; }); else { gAud.ok = true; done(); }
    } catch (e) { gAud.busy = false; a.muted = false; }
  }
  function gBeep() {
    var a = gAud();
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    if (a) { try { gAud.want = true; a.onended = function () { gAud.want = false; }; a.muted = false; a.volume = 1; a.currentTime = 0; var pr = a.play(); if (pr && pr.catch) pr.catch(function () { gBeepWA(); }); } catch (e) { gBeepWA(); } } else gBeepWA();
  }
  function gBeepWA() { // reserva: sonido sintetizado
    try {
      var A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      var ac = beep.ac || (beep.ac = new A()); if (ac.state !== 'running' && ac.resume) ac.resume();
      [0, 0.7, 1.4].forEach(function (b) { [[0, 880], [0.16, 1320]].forEach(function (x) {
        var t = ac.currentTime + 0.05 + b + x[0], o = ac.createOscillator(), gn = ac.createGain(); o.type = 'square'; o.frequency.value = x[1]; o.connect(gn); gn.connect(ac.destination);
        gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.5, t + 0.015); gn.gain.setValueAtTime(0.5, t + 0.11); gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.15); o.start(t); o.stop(t + 0.16);
      }); });
    } catch (e) {}
  }
  function gSched() { gUnlock(); ui.gsched = 0; }
  document.addEventListener('touchend', function () { if (D.gym && D.gym.cur) gUnlock(); }, { passive: true });
  document.addEventListener('click', function () { if (D.gym && D.gym.cur) gUnlock(); }, true);
  setInterval(function () {
    if (document.visibilityState !== 'visible') return;
    var g = D.gym, cur = g && g.cur; if (!cur) return;
    if (ui.view !== 'entreno') { var rs0 = cur.rest; if (rs0 && rs0.end <= Date.now() && ui.gbeep !== rs0.end) { ui.gbeep = rs0.end; if (ui.gsched !== rs0.end && Date.now() - rs0.end < 3000) gBeep(); toast('Descanso terminado: ¡siguiente serie!'); } return; }
    [].forEach.call(document.querySelectorAll('[data-gel]'), function (e) { e.textContent = fmtDur((Date.now() - cur.st) / 60000); });
    var rs = cur.rest; if (!rs) return;
    var left = (rs.end - Date.now()) / 1000;
    if (left <= 0) {
      if (ui.gbeep !== rs.end) { ui.gbeep = rs.end; if (left > -3 && ui.gsched !== rs.end) gBeep(); else if (left > -3) { try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) {} } var b = $('gyrest'); if (b) b.outerHTML = gRestBar(cur); }
      return;
    }
    var t = document.querySelector('[data-grt]'), p = document.querySelector('[data-grp]');
    if (!t) { var b2 = $('gyrest'); if (b2) b2.outerHTML = gRestBar(cur); return; }
    t.textContent = mmss(left); if (p) p.style.width = ((1 - left / rs.len) * 100).toFixed(1) + '%';
  }, 250);
  function gRepaintRest() { var b = $('gyrest'), cur = GY() && GY().cur; if (b && cur) b.outerHTML = gRestBar(cur); }

  // v78: descanso según el tipo de ejercicio. Multiarticulares 2:30; analíticos (curl, elevaciones, extensiones…) 2:00.
  function gMulti(n) {
    n = String(n || '');
    if (/curl|elevaci|franc[eé]s|extensi|tr[ií]ceps|face ?pull|pallof|crunch|rueda|abdominal|apertur|cruce|contractor|femoral|cu[aá]driceps|gemel|p[aá]jaro|encogim|pullover|lateral|patada|aductor|abductor/i.test(n)) return false;
    return /press|sentadilla|peso muerto|remo|jal[oó]n|dominad|fondos|thrust|prensa|zancad|b[uú]lgara|pull.?up|chin|militar|banca|good ?morning|buenos d[ií]as/i.test(n);
  }
  function gRestOf(n) { return gMulti(n) ? 150 : 120; }
  function gStart(rid) {
    var g = GY(), r = rutById(rid); if (!g || !r) return;
    if (g.cur) { alert('Ya tienes un entreno en marcha.'); return; }
    gUnlock();
    if (!g.rest2) { g.rut.forEach(function (x) { x.ex.forEach(function (e) { e.rest = gRestOf(e.n); }); }); g.rest2 = 1; }
    g.cur = { id: C.uid(), rut: r.id, d: C.today(), st: Date.now(), mov: g.movd === C.today(), ex: r.ex.map(function (e) { return { id: e.id, kg: e.kg, reps: [], ok: false }; }), rest: null };
    ui.gopen = {}; save(); render(); $('main').scrollTop = 0;
  }
  function gMovSheet() {
    var g = GY(), cur = g.cur;
    openSheet('<h2>Movilidad</h2><ul class="gymovl">' + g.mov.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ul>' +
      (g.mov.length ? '' : '<div class="note">Tu lista está vacía. Escríbela en «Editar rutinas y movilidad».</div>') +
      '<div class="actions"><button class="btn primary block" data-a="gmovok">' + (g.movd === C.today() ? 'Quitar la marca' : 'Hecho') + '</button><button class="btn block" data-a="close">Cerrar</button></div>', 'tall');
  }
  function gPicker() {
    var p = ui.gp, f = gExFind(p.ex); if (!f) return;
    var s = gCurEx(p.ex), cur = s && s.reps[p.i], prev = f.e.last[p.i];
    var h = '<h2>' + esc(f.e.n) + ' · serie ' + (p.i + 1) + '</h2><div class="note" style="margin:-6px 0 12px">' + (prev != null ? 'La vez anterior: ' + prev + ' reps' : 'Sin dato de la vez anterior') + (f.e.r ? ' · objetivo ' + esc(f.e.r) : '') + '</div><div class="gypick">' +
      '<button class="gyarr" data-a="gshift" data-v="-5" aria-label="Menos">‹</button>';
    for (var n = p.from; n < p.from + 10; n++) h += '<button class="gyn' + (n === prev ? ' prev' : '') + (n === cur ? ' on' : '') + '" data-a="gpick" data-v="' + n + '">' + n + '</button>';
    h += '<button class="gyarr" data-a="gshift" data-v="5" aria-label="Más">›</button></div>' +
      '<div class="actions">' + (cur != null ? '<button class="btn danger block" data-a="gunset">Quitar esta serie</button>' : '') + '<button class="btn block" data-a="close">Cancelar</button></div>';
    openSheet(h);
  }
  // v76: selector de peso como el de las reps: 10 pesos de 0,5 en 0,5 alrededor del actual, ‹ › para pasar de 5 en 5 kg y «Otro peso» para escribirlo
  function gKgPicker() {
    var w = ui.gw, f = gExFind(w.ex); if (!f) return;
    var s = gCurEx(w.ex), cur = s ? s.kg : f.e.kg, prev = f.e.kg;
    var h = '<div class="tkh"><button class="tkx tkc" data-a="close" aria-label="Cerrar">✕</button><b>' + esc(f.e.n) + '</b><span style="width:34px"></span></div>' +
      '<div class="note" style="margin:-4px 2px 12px">' + (prev != null ? 'La vez anterior: ' + kgTxt(prev) + ' kg' : 'Sin dato de la vez anterior') + '</div><div class="gypick">' +
      '<button class="gyarr" data-a="gwshift" data-v="-5" aria-label="Menos">‹</button>';
    for (var k = 0; k < 10; k++) {
      var val = Math.round((w.from + k * 0.5) * 100) / 100, d = prev != null ? Math.round((val - prev) * 100) / 100 : null;
      h += '<button class="gyn gykn' + (val === prev ? ' prev' : '') + (val === cur ? ' on' : '') + '" data-a="gwpick" data-v="' + val + '">' + kgTxt(val) + '</button>';
    }
    h += '<button class="gyarr" data-a="gwshift" data-v="5" aria-label="Más">›</button></div>' +
      '<div class="lbl">Otro peso (kg)</div><div class="qadd" style="margin:0"><input id="gy-kg" inputmode="decimal" placeholder="Por ejemplo 44,5" autocomplete="off"><button class="qaddb" data-a="gkgsave" aria-label="Guardar">✓</button></div>';
    openSheet(h);
  }
  function gOpenPicker(eid, i) {
    var f = gExFind(eid); if (!f) return;
    var s = gCurEx(eid), base = (s && s.reps[i] != null) ? s.reps[i] : f.e.last[i] != null ? f.e.last[i] : (s && s.reps[i - 1] != null) ? s.reps[i - 1] : parseInt(f.e.r, 10) || 10;
    ui.gp = { ex: eid, i: i, from: Math.max(1, base - 4) };
    gUnlock(); gPicker();
  }
  function gSetReps(n) {
    var p = ui.gp, f = gExFind(p.ex), cur = GY().cur; if (!f || !cur) return;
    var s = gCurEx(p.ex, true), was = s.reps[p.i] != null;
    while (s.reps.length < p.i) s.reps.push(null);
    s.reps[p.i] = n;
    var need = Math.max(f.e.sets, s.reps.length), all = true;
    for (var i = 0; i < need; i++) if (s.reps[i] == null) all = false;
    if (all) s.ok = true;
    if (!was) { cur.rest = { end: Date.now() + f.e.rest * 1000, len: f.e.rest }; ui.gbeep = 0; gSched(); }
    if (all) delete ui.gopen[p.ex];
    closeSheet(); save(); render();
  }
  function gFinish() {
    var g = GY(), cur = g.cur, r = rutById(cur.rut), n = 0;
    cur.ex.forEach(function (s) { s.reps.forEach(function (x) { if (x != null) n++; }); });
    if (!n) { if (confirm('No has marcado ninguna serie. ¿Salir sin guardar este entreno?')) { g.cur = null; save(); render(); } return; }
    var marks = [], chg = [], sx = [];
    r.ex.forEach(function (e) {
      var s = byId(cur.ex, e.id); if (!s) return;
      var reps = s.reps.filter(function (x) { return x != null; });
      if (!reps.length) return;
      var H = gHist(e.id), best = Math.max.apply(null, reps);
      if (s.kg != null) {
        var mx = -1, atMx = 0; H.forEach(function (x) { if (x.kg != null && x.kg > mx) { mx = x.kg; atMx = 0; } if (x.kg === mx) atMx = Math.max(atMx, Math.max.apply(null, x.reps)); });
        if (H.length && s.kg > mx) marks.push(esc(e.n) + ': nuevo peso máximo, ' + kgTxt(s.kg) + ' kg');
        else if (H.length && s.kg === mx && best > atMx) marks.push(esc(e.n) + ': más reps con ' + kgTxt(s.kg) + ' kg (' + best + ')');
        var d = gDelta(s.kg, e.kg); if (d && d !== '=') chg.push(esc(e.n) + ' <span class="gyd ' + gDeltaCls(d) + '">' + d + '</span>');
        e.kg = s.kg;
      } else if (H.length) {
        var mr = 0; H.forEach(function (x) { mr = Math.max(mr, Math.max.apply(null, x.reps)); });
        if (best > mr) marks.push(esc(e.n) + ': récord de reps (' + best + ')');
      }
      e.last = reps.slice();
      sx.push({ id: e.id, n: e.n, kg: s.kg, reps: reps });
    });
    var en = Date.now();
    g.ses.push({ id: cur.id, rut: r.id, n: r.n, d: cur.d, st: cur.st, en: en, mov: !!cur.mov, ex: sx });
    g.cur = null; save(); render();
    openSheet('<h2>Entreno guardado</h2><div class="gysum"><div><b>' + fmtDur((en - cur.st) / 60000) + '</b><small>duración</small></div><div><b>' + n + '</b><small>series</small></div><div><b>' + (cur.mov ? '✓' : '–') + '</b><small>movilidad</small></div></div>' +
      (marks.length ? '<div class="lbl">Nuevas marcas</div><ul class="gymovl">' + marks.map(function (m) { return '<li>' + m + '</li>'; }).join('') + '</ul>' : '') +
      (chg.length ? '<div class="lbl">Pesos cambiados</div><ul class="gymovl">' + chg.map(function (m) { return '<li>' + m + '</li>'; }).join('') + '</ul>' : '') +
      '<div class="actions"><button class="btn primary block" data-a="close">Listo</button></div>');
  }
  // Progreso de un ejercicio: gráfica del peso, marcas e historial
  function gProg(eid) {
    var f = gExFind(eid), H = gHist(eid), e = f ? f.e : null;
    var name = e ? e.n : (H[0] && H[0].n) || 'Ejercicio';
    var h = '<h2>' + esc(name) + '</h2>';
    if (!H.length) { openSheet(h + '<div class="empty">Aún no hay registros de este ejercicio.</div><div class="actions"><button class="btn block" data-a="close">Cerrar</button></div>', 'tall'); return; }
    var wkg = H.some(function (x) { return x.kg != null; });
    var val = function (x) { return wkg ? (x.kg || 0) : Math.max.apply(null, x.reps); };
    var first = H[0], last = H[H.length - 1], prev = H[H.length - 2];
    var tiles = [];
    if (wkg) {
      var mx = H.reduce(function (a, x) { return x.kg != null && (a == null || x.kg > a.kg || (x.kg === a.kg && Math.max.apply(null, x.reps) > Math.max.apply(null, a.reps))) ? x : a; }, null);
      var rm = 0; H.forEach(function (x) { x.reps.forEach(function (r) { if (x.kg != null) rm = Math.max(rm, x.kg * (1 + r / 30)); }); });
      tiles.push(['Peso máximo', kgTxt(mx.kg) + ' kg × ' + Math.max.apply(null, mx.reps), dayWordAbs(mx.d)]);
      tiles.push(['Máximo estimado', '≈ ' + kgTxt(Math.round(rm)) + ' kg', 'a 1 repetición']);
      tiles.push(['Desde el principio', gDelta(last.kg, first.kg), 'desde ' + dayWordAbs(first.d)]);
      tiles.push(['Con la anterior', prev ? gDelta(last.kg, prev.kg) : '—', prev ? dayWordAbs(prev.d) : 'solo hay un registro']);
    } else {
      var br = 0; H.forEach(function (x) { br = Math.max(br, Math.max.apply(null, x.reps)); });
      tiles.push(['Mejor serie', br + ' reps', '']);
      tiles.push(['Registros', String(H.length), 'desde ' + dayWordAbs(first.d)]);
    }
    h += '<div class="gytiles">' + tiles.map(function (t) { return '<div><small>' + t[0] + '</small><b class="' + (/kg$/.test(t[1]) && /^[+−=]/.test(t[1]) ? gDeltaCls(t[1]) : t[1] === '=' ? 'eq' : '') + '">' + t[1] + '</b>' + (t[2] ? '<span>' + esc(t[2]) + '</span>' : '') + '</div>'; }).join('') + '</div>';
    if (H.length > 1) {
      var vs = H.map(val), lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs); if (hi === lo) { hi += 1; lo -= 1; }
      var W = 300, Hh = 110, pts = vs.map(function (v, i) { return [12 + i * (W - 24) / (vs.length - 1), 10 + (1 - (v - lo) / (hi - lo)) * (Hh - 20)]; });
      h += '<div class="gychart"><svg viewBox="0 0 ' + W + ' ' + Hh + '" preserveAspectRatio="none"><polyline points="' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '"/>' +
        pts.map(function (p) { return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3.5"/>'; }).join('') + '</svg>' +
        '<div class="gyax"><span>' + (wkg ? kgTxt(Math.max.apply(null, vs)) + ' kg' : Math.max.apply(null, vs) + ' reps') + '</span><span>' + (wkg ? kgTxt(Math.min.apply(null, vs)) + ' kg' : Math.min.apply(null, vs) + ' reps') + '</span></div></div>';
    }
    h += '<div class="lbl">Historial</div><div class="gyhist">' + H.slice().reverse().map(function (x) {
      return '<div><span>' + esc(dayWordAbs(x.d)) + (x.src ? ' <small>(Notion)</small>' : '') + '</span><b>' + (x.kg != null ? kgTxt(x.kg) + ' kg' : '') + '</b><span>' + x.reps.join(' · ') + '</span></div>';
    }).join('') + '</div><div class="actions"><button class="btn block" data-a="close">Cerrar</button></div>';
    openSheet(h, 'tall');
  }
  function gSes(id) {
    var s = byId(GY().ses, id); if (!s) return;
    openSheet('<h2>' + esc(s.n) + '</h2><div class="note" style="margin:-6px 0 10px">' + esc(longDate(s.d)) + (s.en && s.st ? ' · ' + fmtDur((s.en - s.st) / 60000) : '') + (s.mov ? ' · movilidad ✓' : '') + '</div><div class="gyhist">' +
      s.ex.map(function (x) { return '<div><span>' + esc(x.n) + '</span><b>' + (x.kg != null ? kgTxt(x.kg) + ' kg' : '') + '</b><span>' + x.reps.join(' · ') + '</span></div>'; }).join('') +
      '</div><div class="actions"><button class="btn danger block" data-a="gsesdel" data-id="' + s.id + '">Borrar este entreno</button><button class="btn block" data-a="close">Cerrar</button></div>', 'tall');
  }
  /* ---------- Editar rutinas, ejercicios y movilidad ---------- */
  function gEdit() {
    var g = GY();
    openSheet('<h2>Rutinas</h2><div class="gylist">' + g.rut.map(function (r) {
      return '<button class="gyrow" data-a="gred" data-id="' + r.id + '"><span><b>' + esc(r.n) + '</b><small>' + r.ex.length + ' ejercicios</small></span><span class="chev">›</span></button>';
    }).join('') + '<button class="gyrow" data-a="gradd"><span><b>＋ Añadir rutina</b></span></button>' +
      '<button class="gyrow" data-a="gmoved"><span><b>Movilidad</b><small>' + g.mov.length + ' ejercicios</small></span><span class="chev">›</span></button></div>' +
      '<div class="actions"><button class="btn block" data-a="close">Cerrar</button></div>', 'tall');
  }
  function gRutEd(rid) {
    var r = rutById(rid); if (!r) return;
    ui.gred = rid;
    openSheet('<h2>Rutina</h2><div class="lbl">Nombre</div><input id="gy-rn" maxlength="40" value="' + esc(r.n) + '">' +
      '<div class="lbl">Ejercicios</div><div class="gylist">' + r.ex.map(function (e, i) {
        return '<div class="gyrow"><button class="gyrowm" data-a="gexed" data-id="' + e.id + '"><b>' + esc(e.n) + '</b><small>' + e.sets + ' × ' + esc(e.r || '—') + ' · ' + mmss(e.rest) + (e.kg != null ? ' · ' + kgTxt(e.kg) + ' kg' : ' · sin peso') + '</small></button>' +
          '<button class="gymv" data-a="gexmv" data-id="' + e.id + '" data-v="-1"' + (i ? '' : ' disabled') + ' aria-label="Subir">↑</button><button class="gymv" data-a="gexmv" data-id="' + e.id + '" data-v="1"' + (i < r.ex.length - 1 ? '' : ' disabled') + ' aria-label="Bajar">↓</button></div>';
      }).join('') + '<button class="gyrow" data-a="gexadd"><span><b>＋ Añadir ejercicio</b></span></button></div>' +
      '<div class="actions"><button class="btn primary block" data-a="grutsave">Hecho</button><button class="btn danger block" data-a="grutdel">Eliminar rutina</button></div>', 'tall');
  }
  function gRutName() { var r = rutById(ui.gred), i = $('gy-rn'); if (r && i && i.value.trim()) r.n = i.value.trim().slice(0, 40); }
  function gExEd(eid) {
    var f = gExFind(eid), e = f ? f.e : { n: '', sets: 3, r: '8-10', rir: '1', rest: 120, kg: 10, step: 1 };
    ui.gee = eid || null;
    var sel = function (id, L, v, lab) { return '<select id="' + id + '">' + L.map(function (x) { return '<option value="' + x + '"' + (x === v ? ' selected' : '') + '>' + lab(x) + '</option>'; }).join('') + '</select>'; };
    openSheet('<h2>' + (eid ? 'Ejercicio' : 'Nuevo ejercicio') + '</h2><div class="lbl">Nombre</div><input id="gy-en" maxlength="50" value="' + esc(e.n) + '" placeholder="Press militar">' +
      '<div class="gy2"><div><div class="lbl">Series</div>' + sel('gy-es', [1, 2, 3, 4, 5, 6], e.sets, String) + '</div><div><div class="lbl">Reps (objetivo)</div><input id="gy-er" maxlength="12" value="' + esc(e.r || '') + '" placeholder="8-10"></div></div>' +
      '<div class="gy2"><div><div class="lbl">RIR</div><input id="gy-ei" maxlength="6" value="' + esc(e.rir == null ? '' : e.rir) + '" placeholder="1"></div><div><div class="lbl">Descanso</div>' + sel('gy-et', GREST.indexOf(e.rest) < 0 ? GREST.concat([e.rest]).sort(function (a, b) { return a - b; }) : GREST, e.rest, mmss) + '</div></div>' +
      '<div class="gy2"><div><div class="lbl">Peso (kg; vacío = sin peso)</div><input id="gy-ek" inputmode="decimal" value="' + kgTxt(e.kg) + '" placeholder="sin peso"></div><div><div class="lbl">Al tocar − / +</div>' + sel('gy-ep', [0.5, 1, 1.25, 2, 2.5, 5], e.step, function (x) { return kgTxt(x) + ' kg'; }) + '</div></div>' +
      '<div class="actions"><button class="btn primary block" data-a="gexsave">Guardar</button>' + (eid ? '<button class="btn danger block" data-a="gexdel">Eliminar ejercicio</button>' : '') + '<button class="btn block" data-a="gexback">Cancelar</button></div>', 'tall');
  }
  function gNum(s) { s = String(s || '').trim().replace(',', '.'); if (!s) return null; var n = parseFloat(s); return isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN; }
  function gExSave() {
    var r = rutById(ui.gred); if (!r) return;
    var n = $('gy-en').value.trim().slice(0, 50), kg = gNum($('gy-ek').value);
    if (!n) { alert('Ponle un nombre al ejercicio.'); return; }
    if (kg !== kg) { alert('El peso tiene que ser un número (por ejemplo 22,5) o quedar vacío.'); return; }
    var e = ui.gee ? byId(r.ex, ui.gee) : null;
    if (!e) { e = { id: C.uid(), last: [] }; r.ex.push(e); }
    e.n = n; e.sets = +$('gy-es').value || 3; e.r = $('gy-er').value.trim().slice(0, 12); e.rir = $('gy-ei').value.trim().slice(0, 6);
    e.rest = +$('gy-et').value || 90; e.kg = kg; e.step = +$('gy-ep').value || 1;
    var cur = GY().cur; if (cur && cur.rut === r.id) { var s = byId(cur.ex, e.id); if (!s) cur.ex.push({ id: e.id, kg: e.kg, reps: [], ok: false }); else if (!s.reps.some(function (x) { return x != null; })) s.kg = e.kg; }
    save(); render(); gRutEd(r.id);
  }

  function gymAct(a, el) {
    var g = GY(), id = el.dataset.id, v = el.dataset.v, cur = g && g.cur, s, f;
    switch (a) {
      case 'gtpl': D.gym = gymTemplate(); save(); render(); break;
      case 'gblank': D.gym = { rut: [{ id: C.uid(), n: 'Rutina 1', ex: [] }], mov: [], ses: [], cur: null }; save(); render(); gEdit(); break;
      case 'gstart': gStart(id); break;
      case 'gmov': gMovSheet(); break;
      case 'gmovok': // v69: la movilidad se marca fuera del entreno (g.movd = día en que se hizo); si hay un entreno en marcha, cuenta en él
        if (g.movd === C.today()) delete g.movd; else g.movd = C.today();
        if (cur) cur.mov = g.movd === C.today();
        save(); closeSheet(); render(); break;
      case 'gprogopen': ui.gymProg = true; render(); $('main').scrollTop = 0; break;
      case 'gprogback': ui.gymProg = false; render(); $('main').scrollTop = 0; break;
      case 'gkg':
        f = gExFind(id); if (!f || !cur) break; s = gCurEx(id, true);
        s.kg = Math.max(0, Math.round(((s.kg || 0) + (+v) * (f.e.step || 1)) * 100) / 100); save(); render(); break;
      case 'gkgset': {
        f = gExFind(id); s = cur && gCurEx(id); if (!f || !cur) break; ui.gk = id;
        var b0 = s && s.kg != null ? s.kg : f.e.kg || 0;
        ui.gw = { ex: id, from: Math.max(0, Math.round(b0 * 2) / 2 - 2) }; gUnlock(); gKgPicker(); break;
      }
      case 'gwshift': ui.gw.from = Math.max(0, ui.gw.from + (+v)); gKgPicker(); break;
      case 'gwpick': gCurEx(ui.gw.ex, true).kg = +v; closeSheet(); save(); render(); break;
      case 'gkgsave':
        var k = gNum($('gy-kg').value); if (k == null || k !== k) { alert('Escribe un número, por ejemplo 22,5.'); break; }
        gCurEx(ui.gk, true).kg = k; closeSheet(); save(); render(); break;
      case 'gset': gOpenPicker(id, +v); break;
      case 'gshift': ui.gp.from = Math.max(1, ui.gp.from + (+v)); gPicker(); break;
      case 'gpick': gSetReps(+v); break;
      case 'gunset':
        s = gCurEx(ui.gp.ex); if (s) { s.reps[ui.gp.i] = null; while (s.reps.length && s.reps[s.reps.length - 1] == null) s.reps.pop(); s.ok = false; }
        closeSheet(); save(); render(); break;
      case 'gexok': s = gCurEx(id, true); s.ok = !s.ok; delete ui.gopen[id]; save(); render(); break;
      case 'gexopen': ui.gopen[id] = 1; render(); break;
      case 'grest30': if (cur && cur.rest) { gUnlock(); cur.rest.end += 30000; cur.rest.len += 30; gSched(); save(); gRepaintRest(); } break;
      case 'grestm30': if (cur && cur.rest) { gUnlock(); cur.rest.end = Math.max(Date.now(), cur.rest.end - 30000); gSched(); save(); gRepaintRest(); } break;
      case 'gbeeptest': gBeep(); break;
      case 'grestskip': if (cur) { cur.rest = null; gSched(); save(); gRepaintRest(); } break;
      case 'gfin': if (cur) gFinish(); break;
      case 'gdiscard': if (cur && confirm('¿Descartar este entreno? No se guardará nada de lo marcado hoy.')) { g.cur = null; save(); render(); } break;
      case 'gprog': gProg(id); break;
      case 'gses': gSes(id); break;
      case 'gsesdel': if (confirm('¿Borrar este entreno del historial?')) { g.ses = g.ses.filter(function (x) { return x.id !== id; }); save(); closeSheet(); render(); } break;
      case 'gedit': gEdit(); break;
      case 'gred': gRutEd(id); break;
      case 'gradd': var nr = { id: C.uid(), n: 'Rutina ' + (g.rut.length + 1), ex: [] }; g.rut.push(nr); save(); render(); gRutEd(nr.id); break;
      case 'grutsave': gRutName(); save(); render(); gEdit(); break;
      case 'grutdel':
        if (cur && cur.rut === ui.gred) { alert('Esta rutina está en marcha. Termina o descarta el entreno antes de eliminarla.'); break; }
        if (confirm('¿Eliminar esta rutina? Su historial se conserva.')) { g.rut = g.rut.filter(function (x) { return x.id !== ui.gred; }); save(); render(); gEdit(); } break;
      case 'gexed': gRutName(); gExEd(id); break;
      case 'gexadd': gRutName(); gExEd(null); break;
      case 'gexback': gRutEd(ui.gred); break;
      case 'gexsave': gExSave(); break;
      case 'gexdel':
        var rr = rutById(ui.gred); if (rr && confirm('¿Eliminar este ejercicio de la rutina? Su historial se conserva.')) { rr.ex = rr.ex.filter(function (x) { return x.id !== ui.gee; }); save(); render(); gRutEd(rr.id); } break;
      case 'gexmv':
        gRutName(); var r2 = rutById(ui.gred), i = r2 ? r2.ex.map(function (x) { return x.id; }).indexOf(id) : -1, j = i + (+v);
        if (i >= 0 && j >= 0 && j < r2.ex.length) { var tmp = r2.ex[i]; r2.ex[i] = r2.ex[j]; r2.ex[j] = tmp; save(); render(); } gRutEd(ui.gred); break;
      case 'gmoved':
        openSheet('<h2>Movilidad</h2><div class="note" style="margin:-6px 0 8px">Un ejercicio por línea.</div><textarea id="gy-mv" class="gyta">' + esc(g.mov.join('\n')) + '</textarea>' +
          '<div class="actions"><button class="btn primary block" data-a="gmovsave">Guardar</button><button class="btn block" data-a="gedit">Cancelar</button></div>', 'tall'); break;
      case 'gmovsave': g.mov = $('gy-mv').value.split('\n').map(function (x) { return x.trim().slice(0, 80); }).filter(Boolean).slice(0, 60); save(); gEdit(); break;
      default: return false;
    }
    return true;
  }

  /* ============ 9. EVENTOS (TOQUES, ARRASTRAR, TECLADO) Y ARRANQUE ============ */
  /* ---------- Eventos ---------- */
  // v36: al marcar (hecha o «No lo haré») la primera vez atrasada de una repetida, se marcan igual todas las veces sin hacer hasta ayer.
  function setOcc(t, d, s) {
    if (s && t.rec && d < C.today()) {
      var ms = C.missed(t, C.today());
      if (ms[0] === d) { ms.forEach(function (x) { C.setState(t, x, s); }); return; }
    }
    C.setState(t, d, s);
  }
  function markDone(t, d) { setOcc(t, d, 'done'); }
  function toggleState(t, d) {
    var cur = C.getState(t, d);
    setOcc(t, d, cur ? null : 'done');
    save(); render();
  }


  /* ---------- Arrastrar para ordenar (mantener pulsado) ---------- */
  var drag = null, pressT = null, press = null, noClickUntil = 0;
  function pt(e) { var p = e.touches && e.touches[0] ? e.touches[0] : e; return { x: p.clientX, y: p.clientY }; }
  function pressStart(e) {
    if (e.type === 'mousedown' && e.button !== 0) return;
    if (drag || !$('sheet').classList.contains('hidden')) return;
    var row = e.target.closest ? e.target.closest('.task') : null;
    var blk = !row && e.target.closest ? e.target.closest('.ev[data-tl]') : null;
    if (blk) {
      if (e.target.closest('.evchk')) return;
      var pb = pt(e); press = pb;
      pressT = setTimeout(function () { pressT = null; startTlDrag(blk, pb); }, 350);
      return;
    }
    var cli = row && e.target.closest('.tcli');
    if (cli) { // v47: mantener pulsada una casilla de la checklist para cambiarla de sitio
      var pc = pt(e); press = pc;
      pressT = setTimeout(function () { pressT = null; drag = { cl: true, row: cli, box: cli.parentNode }; cli.classList.add('drag'); document.body.classList.add('dragging'); if (navigator.vibrate) navigator.vibrate(15); }, 350);
      return;
    }
    if (!row || e.target.closest('.chk')) return;
    var p = pt(e); press = p;
    pressT = setTimeout(function () { pressT = null; startDrag(row, p); }, 350);
  }
  function startDrag(row, p) {
    drag = { row: row, group: row.dataset.group, box: row.parentNode };
    drag.rows0 = [].filter.call(drag.box.querySelectorAll('.task'), function (r) { return r.dataset.group === drag.group; });
    // v47: en «Horario», una tarea sin hora se puede soltar en una hora del día
    var tid = row.querySelector('[data-id]'), tt = tid && findTask(tid.dataset.id);
    if ($('tl') && tt && !tt.time) drag.place = { t: tt, day: tid.dataset.date || tt.date || C.today() };
    row.classList.add('drag'); document.body.classList.add('dragging');
    if (navigator.vibrate) navigator.vibrate(15);
  }
  // Fantasma en el horario mientras se arrastra una tarea sin hora por encima
  function placeMove(p) {
    var tl = $('tl'), tr = tl.getBoundingClientRect(), pl = drag.place;
    var over = p.y >= tr.top && p.y <= tr.bottom && p.x >= tr.left + 40;
    if (!over) { if (pl.g) { pl.g.remove(); pl.g = null; } drag.row.classList.remove('ghosted'); pl.m = null; return false; }
    var m = Math.max(0, Math.min(1410, Math.floor(((p.y - 14 - tr.top) / HH * 60) / 15) * 15));
    if (!pl.g) {
      var sc = C.scopeById(pl.t.scope);
      pl.g = document.createElement('div'); pl.g.className = 'ev ghost drag';
      pl.g.style.cssText = '--c:' + sc.color + ';--fg:' + fgFor(sc.color) + ';left:58px;right:4px;width:auto;height:' + (HH / 2 - 2) + 'px';
      pl.g.innerHTML = '<div class="evb"><div class="evt"></div></div>';
      tl.appendChild(pl.g); drag.row.classList.add('ghosted');
    }
    pl.m = m; pl.g.style.top = (m / 60 * HH) + 'px'; pl.g.querySelector('.evt').textContent = hm(m) + ' · ' + pl.t.title;
    return true;
  }
  /* Mover una tarea en la vista «Día por horas»: mantener pulsada y arrastrar; cambia la hora (no la duración) en tramos de 15 min */
  function startTlDrag(blk, p) {
    var t = findTask(blk.dataset.tl);
    if (!t || !t.time) return;
    var s0 = mins(t.time), dur = t.end ? Math.max(15, mins(t.end) - s0) : 30;
    drag = { tl: true, blk: blk, task: t, dur: dur, hasEnd: !!t.end, off: p.y - blk.getBoundingClientRect().top, s0: s0, s: s0 };
    blk.classList.add('drag'); document.body.classList.add('dragging');
    if (navigator.vibrate) navigator.vibrate(15);
  }
  function moveTlDrag(p) {
    var tr = $('tl').getBoundingClientRect();
    var m = Math.round((p.y - drag.off - tr.top) / HH * 60 / 15) * 15;
    m = Math.min(m, (drag.hasEnd ? 1439 : 1440) - drag.dur);
    m = Math.max(0, Math.floor(m / 15) * 15);
    drag.s = m;
    drag.blk.style.top = (m / 60 * HH) + 'px';
    var lab = drag.blk.querySelector('.evm');
    if (lab) lab.textContent = hm(m) + (drag.hasEnd ? '–' + hm(m + drag.dur) : '');
    if (p.y > window.innerHeight - 130) $('main').scrollBy(0, 10); else if (p.y < 110) $('main').scrollBy(0, -10);
  }
  function endTlDrag() {
    var d = drag;
    drag = null; noClickUntil = Date.now() + 400;
    d.blk.classList.remove('drag'); document.body.classList.remove('dragging');
    if (d.s !== d.s0) {
      d.task.time = hm(d.s);
      if (d.hasEnd) d.task.end = hm(d.s + d.dur);
      save();
    }
    render(true);
  }
  function moveDrag(p) {
    if (drag.tl) { moveTlDrag(p); return; }
    if (drag.place && placeMove(p)) {
      if (p.y > window.innerHeight - 140) $('main').scrollBy(0, 16); else if (p.y < 120) $('main').scrollBy(0, -16);
      return;
    }
    var row = drag.row;
    var sibs = drag.cl ? [].filter.call(drag.box.children, function (r) { return r !== row; }) :
      [].filter.call(drag.box.querySelectorAll('.task'), function (r) { return r !== row && r.dataset.group === drag.group; });
    var target = null;
    for (var i = 0; i < sibs.length; i++) {
      var rc = sibs[i].getBoundingClientRect();
      if (p.y < rc.top + rc.height / 2) { target = sibs[i]; break; }
    }
    if (target) { if (row.nextElementSibling !== target) drag.box.insertBefore(row, target); }
    else if (sibs.length) { var last = sibs[sibs.length - 1]; if (last.nextElementSibling !== row) last.after(row); }
    if (p.y > window.innerHeight - 130) $('main').scrollBy(0, 10); else if (p.y < 110) $('main').scrollBy(0, -10);
  }
  function endDrag() {
    if (drag.tl) { endTlDrag(); return; }
    if (drag.cl) {
      var ct = findTask(drag.row.dataset.id), ord = [].map.call(drag.box.children, function (b) { return +b.dataset.v; });
      drag.row.classList.remove('drag'); document.body.classList.remove('dragging');
      drag = null; noClickUntil = Date.now() + 400;
      if (ct && ord.some(function (v, i) { return v !== i; })) { clReorder(ct, ord); save(); }
      render(true); return;
    }
    if (drag.place && drag.place.m != null) { // soltada en el horario: se le pone esa hora
      var pl = drag.place;
      if (pl.g) pl.g.remove();
      pl.t.time = hm(pl.m); delete pl.t.end;
      if (!pl.t.date) pl.t.date = pl.day;
      drag.row.classList.remove('drag', 'ghosted'); document.body.classList.remove('dragging');
      drag = null; noClickUntil = Date.now() + 400;
      save(); render(true); return;
    }
    // v52: solo la tarea arrastrada recuerda dónde la has dejado (debajo de qué tarea de su mismo día)
    var rows = [].filter.call(drag.box.querySelectorAll('.task'), function (r) { return r.dataset.group === drag.group; });
    var its = rows.map(function (r) { var b = r.querySelector('[data-id]'); return { t: findTask(b.dataset.id), d: b.dataset.date || null }; });
    var me = rows.indexOf(drag.row), mx = its[me];
    if (mx && mx.t && rows.some(function (r, i) { return r !== drag.rows0[i]; })) {
      var mk = C.ctxOf(mx), above = '';
      for (var q = me - 1; q >= 0; q--) if (its[q].t && C.ctxOf(its[q]) === mk) { above = its[q].t.id; break; }
      if (above && !its.slice(me + 1).some(function (x) { return x.t && C.ctxOf(x) === mk; })) above = '>'; // soltada la última: se queda la última
      C.pinTask(D, mx.t, mk, above);
    }
    drag.row.classList.remove('drag'); document.body.classList.remove('dragging');
    drag = null; noClickUntil = Date.now() + 400;
    save(); render(true);
  }
  function pressMove(e) {
    var p = pt(e);
    if (drag) { e.preventDefault(); moveDrag(p); return; }
    if (pressT && press && Math.abs(p.y - press.y) + Math.abs(p.x - press.x) > 10) { clearTimeout(pressT); pressT = null; }
  }
  function pressEnd() { if (pressT) { clearTimeout(pressT); pressT = null; } if (drag) endDrag(); }
  /* v56: deslizar una tarea hacia la izquierda la borra (aparece una papelera roja). Las repetidas: solo ese día.
     Va a la Papelera y durante unos segundos se puede «Deshacer». */
  var sd = null;
  document.addEventListener('touchstart', function (e) {
    sd = null;
    if (drag || e.touches.length !== 1 || !$('sheet').classList.contains('hidden')) return;
    var row = e.target.closest && e.target.closest('.task, .irow.rv'); // v60: en «Por revisar», deslizar descarta la idea
    if (!row || e.target.closest('.calswipe, .ibt') || !(row.dataset.iid || row.querySelector('.body[data-id]'))) return;
    sd = { row: row, x: e.touches[0].clientX, y: e.touches[0].clientY, on: false, dx: 0 };
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!sd || drag) { sd = null; return; }
    var dx = e.touches[0].clientX - sd.x, dy = e.touches[0].clientY - sd.y;
    if (!sd.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { sd = null; return; } // es desplazamiento vertical
      if (dx < -12 && Math.abs(dx) > Math.abs(dy) * 1.3) swStart(); else return;
    }
    e.preventDefault();
    sd.dx = Math.min(0, dx);
    sd.row.style.transform = 'translateX(' + sd.dx + 'px)';
    var far = -sd.dx > swLimit();
    sd.bg.classList.toggle('go', far);
    if (far !== sd.far) { sd.far = far; if (far && navigator.vibrate) navigator.vibrate(10); }
  }, { passive: false });
  function swLimit() { return Math.min(150, sd.row.offsetWidth * 0.4); }
  function swStart() {
    sd.on = true;
    if (pressT) { clearTimeout(pressT); pressT = null; }
    var row = sd.row, bg = document.createElement('div'), par = row.parentNode;
    if (getComputedStyle(par).position === 'static') { par.style.position = 'relative'; sd.par = par; }
    bg.className = 'swbg'; bg.innerHTML = row.dataset.iid ? IC_X : FI.trash;
    bg.style.top = row.offsetTop + 'px'; bg.style.height = row.offsetHeight + 'px'; bg.style.left = row.offsetLeft + 'px'; bg.style.width = row.offsetWidth + 'px';
    par.insertBefore(bg, row); sd.bg = bg;
    row.classList.add('swiping');
  }
  function swEnd() {
    if (!sd) return;
    var s0 = sd; sd = null;
    if (!s0.on) return;
    noClickUntil = Date.now() + 400;
    var row = s0.row, go = -s0.dx > Math.min(150, row.offsetWidth * 0.4);
    row.style.transition = 'transform .2s ease';
    row.style.transform = go ? 'translateX(-110%)' : '';
    setTimeout(function () {
      if (s0.bg) s0.bg.remove(); if (s0.par) s0.par.style.position = '';
      row.classList.remove('swiping'); row.style.transition = ''; row.style.transform = '';
      if (go) { if (row.dataset.iid) { ideaDiscard(row.dataset.iid); return; } var b = row.querySelector('.body[data-id]'); swDelete(b.dataset.id, b.dataset.date || null); }
    }, 200);
  }
  document.addEventListener('touchend', swEnd);
  document.addEventListener('touchcancel', swEnd);
  var undoT = null;
  function swDelete(id, d) {
    var t = findTask(id); if (!t) return;
    var before = JSON.stringify(t), one = !!(t.rec && d);
    if (one) C.removeOcc(t, d); else { t.deleted = true; t.deletedAt = Date.now(); }
    save(); render();
    toast(one ? 'Eliminada solo el ' + shortDate(d) : 'Tarea eliminada', function () {
      var i = D.tasks.indexOf(findTask(id)); if (i < 0) return;
      D.tasks[i] = JSON.parse(before); save(); render();
    });
  }
  function toast(msg, undo) {
    var el = $('toast'); if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
    el.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button>Deshacer</button>' : '');
    el.classList.add('on');
    var b = el.querySelector('button'); if (b) b.onclick = function () { clearTimeout(undoT); el.classList.remove('on'); undo(); };
    clearTimeout(undoT); undoT = setTimeout(function () { el.classList.remove('on'); }, 4500);
  }
  // Deslizar el calendario con el dedo: a la izquierda, semana/mes siguiente; a la derecha, anterior
  var sw = null;
  document.addEventListener('touchstart', function (e) {
    var box = e.target.closest && e.target.closest('.calswipe');
    sw = box && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, grid: box.querySelector('.calgrid'), on: false } : null;
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!sw) return;
    var dx = e.touches[0].clientX - sw.x, dy = e.touches[0].clientY - sw.y;
    if (!sw.on) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; } // es desplazamiento vertical
      if (Math.abs(dx) > 12) sw.on = true; else return;
    }
    e.preventDefault();
    sw.dx = dx; sw.grid.style.transition = 'none';
    sw.grid.style.transform = 'translateX(' + dx * 0.6 + 'px)'; sw.grid.style.opacity = 1 - Math.min(Math.abs(dx) / 500, 0.4);
  }, { passive: false });
  document.addEventListener('touchend', function () {
    if (!sw) return;
    var s0 = sw; sw = null;
    if (!s0.on) return;
    noClickUntil = Date.now() + 400;
    if (Math.abs(s0.dx || 0) > 50) { calMove(s0.dx < 0 ? 1 : -1); return; }
    s0.grid.style.transition = 'transform .15s, opacity .15s'; s0.grid.style.transform = ''; s0.grid.style.opacity = '';
  });
  document.addEventListener('touchstart', pressStart, { passive: true });
  document.addEventListener('touchmove', pressMove, { passive: false });
  document.addEventListener('touchend', pressEnd);
  document.addEventListener('touchcancel', pressEnd);
  document.addEventListener('mousedown', pressStart);
  // v54: al deslizar el dedo sobre un menú o fuera de él, no se mueve lo de detrás
  document.addEventListener('touchmove', function (e) {
    var t = e.target;
    if (!t.closest) return;
    if (t.closest('.pmc, .wcatch, #sheet .ov')) { e.preventDefault(); return; }
    var m = t.closest('.pmenu'); if (m && m.scrollHeight <= m.clientHeight + 1) e.preventDefault();
  }, { passive: false });
  // v53: al crear una tarea, tocar los botones de la barra o los menús no cierra el teclado (como TickTick)
  ['pointerdown', 'mousedown'].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      if (form && form.mode === 'new' && !form.dt && e.target.closest && e.target.closest('.ctb button, .pmenu, .pmc, .cbulb')) e.preventDefault();
    });
  });
  document.addEventListener('mousemove', pressMove);
  document.addEventListener('mouseup', pressEnd);

  document.addEventListener('click', function (e) {
    if (Date.now() < noClickUntil && e.target.closest('.task, .ev, .calswipe, .irow')) return;
    var cli = e.target.closest && e.target.closest('#tk-notesbtn ul.cl > li');
    if (cli && form && e.clientX - cli.getBoundingClientRect().left <= 34) { togglePreviewCheck(cli); return; }
    var el = e.target.closest('[data-a]');
    if (!el) return;
    var a = el.dataset.a, id = el.dataset.id, d = el.dataset.date, v = el.dataset.v, t;
    if (a.charAt(0) === 'g' && /^g[a-z0-9]+$/.test(a) && gymAct(a, el)) return;
    if (a.slice(0, 2) === 'xf' && foodAct(a, el)) return;
    if (a.slice(0, 2) === 'xc' && compAct(a, el)) return;
    switch (a) {
      case 'nav': closeSheet(); go(el.dataset.view); break;
      case 'back': closeSheet(); var stk = ui.stack || []; go(stk.length ? stk.pop() : tabOf(ui.view), true); break;
      case 'fab': // v73: el + hace lo propio de cada pantalla
        if (ui.view === 'gestor') openMov();
        else if (ui.view === 'progreso' && ui.prog === 'metas') openGoal();
        else if (ui.view === 'buzon' || ui.view === 'bandejas') openTask(null, null, { nodate: true, idea: true });
        else if (ui.view === 'compras') { var cn = $('xc-n'); if (cn) cn.focus(); }
        else if (ui.view === 'recetas') recEdit();
        else if (ui.view === 'entreno') { var fi = $('xf-in'); if (fi) fi.focus(); }
        else openTask();
        break;
      case 'progseg': ui.prog = v; render(); $('main').scrollTop = 0; break;
      case 'gdonefold': ui.gdoneOpen = !ui.gdoneOpen; render(); break;
      case 'cpfold': ui.cpo = ui.cpo || {}; ui.cpo[v] = !ui.cpo[v]; render(); break;
      case 'ideaq': {
        var iq = $('iq-in'), it = iq && iq.value.trim(); if (!it) { if (iq) iq.focus(); break; }
        ideasAll().push({ id: C.uid(), title: it.slice(0, 500), created: Date.now(), st: 'rev', at: C.today() }); save(); render();
        setTimeout(function () { var e3 = $('iq-in'); if (e3) e3.focus(); }, 30); break;
      }
      case 'blkcur': hoyLista(); if (D.meta.hoyM !== 'blk') { D.meta.hoyM = 'blk'; save(); } render(); break;
      case 'blkf': ui.blkF = ui.blkF === v ? null : v; render(); break;
      case 'blkgo': { // v73: «Empezar» del bloque = enfoque con la siguiente tarea del bloque (sale el mini-reproductor abajo)
        var bt = findTask(id); if (!bt) break;
        if (D.focus && D.focus.run) { go('enfoque'); break; }
        ui.fsel = { task: bt.id, scope: null }; focusStart('pomo'); toast('Enfoque en marcha: «' + bt.title + '»'); break;
      }
      case 'menu': openDrawer(); break;
      case 'vsopen': openVs(v); break;
      case 'vsset':
        D.meta.vs = D.meta.vs || {}; var vk = ui.vsk, cur0 = D.meta.vs[vk] || {};
        cur0[el.dataset.k] = el.dataset.k === 'hd' ? !!v : v; D.meta.vs[vk] = cur0;
        save(); render(); openVs(vk); break;
      case 'vsreset':
        var lt = listItems(ui.vsk).filter(function (x) { return x.t.pin && x.t.pin[C.ctxOf(x)]; }), nr = lt.length;
        if (!nr) { alert('En esta lista no hay nada ordenado a mano.'); break; }
        if (confirm('¿Quitar el orden que has puesto a mano en ' + nr + (nr === 1 ? ' tarea' : ' tareas') + '? Volverán a ordenarse según «Ordenar por».')) {
          lt.forEach(function (x) { delete x.t.pin[C.ctxOf(x)]; if (!Object.keys(x.t.pin).length) delete x.t.pin; }); save(); closeSheet(); render();
        }
        break;
      case 'tkfocus':
        var fid = form.id; saveTask();
        if (!form) { ui.fsel = { task: fid, scope: null }; if (D.focus && D.focus.run) { D.focus.run.task = fid; D.focus.run.scope = findTask(fid).scope; save(); } ui.fdone = null; go('enfoque'); }
        break;
      case 'fmode': ui.fmode = v; render(); break;
      case 'fpick': ui.fq = ''; openFocusPick(); break;
      case 'fpset': setFocusSel(v); break;
      case 'fstart': focusStart(v); break;
      case 'fpause': focusPause(); break;
      case 'fresume': focusResume(); break;
      case 'fstop': focusStop(false); break;
      case 'fdiscard': if (confirm('¿Descartar este tiempo? No se guardará.')) focusStop(true); break;
      case 'fdoneok': ui.fdone = null; render(); break;
      case 'fpomo': FD().pomo = +v; save(); render(); break;
      case 'fpomoask': var pm = parseInt(prompt('¿Cuántos minutos de enfoque?', FD().pomo), 10); if (pm >= 1 && pm <= 300) { FD().pomo = pm; save(); render(); } break;
      case 'fbrkask': var bm = parseInt(prompt('¿Cuántos minutos de descanso?', FD().brk), 10); if (bm >= 1 && bm <= 120) { FD().brk = bm; save(); render(); } break;
      case 'fweek':
        var nw = Math.min(0, (ui.fWeek || 0) + (+el.dataset.n));
        if (nw !== (ui.fWeek || 0)) { ui.fWeek = nw; var fd0 = C.addDays(ui.fDay || C.today(), 7 * (+el.dataset.n)); ui.fDay = fd0 > C.today() ? C.today() : fd0; }
        render(); break;
      case 'fday': ui.fDay = d; render(); break;
      case 'fper': ui.fPer = v; render(); break;
      case 'fby': ui.fBy = v; render(); break;
      case 'fdel':
        if (confirm('¿Borrar esta sesión de enfoque?')) { FD().s = FD().s.filter(function (x) { return x.id !== id; }); save(); render(); }
        break;
      case 'fadd': openFocusAdd(); break;
      case 'faddgo': saveFocusAdd(); break;
      case 'dclose': closeDrawer(); break;
      case 'dnav':
        closeDrawer(); closeSheet();
        if (el.dataset.scope) { if (ui.scope !== el.dataset.scope) ui.af = null; ui.scope = el.dataset.scope; }
        go(el.dataset.view); break;
      case 'af': ambF()[el.dataset.k] = v; render(); break;
      // v60: ideas
      case 'ideaedit': openIdea(id); break;
      case 'ideamenu': openIdeaMenu(id); break;
      case 'ideasave': if (saveIdea()) { closeSheet(); render(); } break;
      case 'ideadel':
        if (confirm('¿Eliminar esta idea para siempre?')) { D.ideas = ideasAll().filter(function (i) { return i.id !== form.ideaId; }); save(); closeSheet(); render(); } break;
      case 'iscope': form.scope = v; form.sub = ''; $('i-where').innerHTML = ideaWhereChips(); break;
      case 'isub': form.sub = v; $('i-where').innerHTML = ideaWhereChips(); break;
      case 'ideaact': ideaActivate(id); break;
      case 'ideafut': openIdeaFut(id); break;
      case 'ideafutset': closeSheet(); var uf = ideaSet(id, 'fut', +v), xf = byId(ideasAll(), id);
        if (uf) toast(xf.until ? 'En Futuro · vuelve el ' + shortDate(xf.until) : 'En Futuro · más de un año', uf); break;
      case 'ideades': closeSheet(); ideaDiscard(id); break;
      case 'idearev': closeSheet(); ideaSet(id, 'rev'); break;
      case 'iblk': ui.iblk = ui.iblk || {}; ui.iblk[v] = !ui.iblk[v]; render(); break;
      case 'tkidea': form.idea = !form.idea; drawIdeaMode(); break;
      case 'close':
        // v47: tocar fuera de la hoja guarda lo hecho en una tarea u objetivo (si tiene título); «Cancelar» sigue descartando
        if (el.classList.contains('ov') && form && !$('notespage')) {
          if (form.mode === 'edit' && $('f-title')) { if (form.dt) { if (form.time && !form.date) form.date = C.today(); closeDT(); } saveTask(); break; }
          if ($('f-title') && $('f-title').value.trim()) {
            if (form.dt) { if (form.time && !form.date) form.date = C.today(); closeDT(); }
            saveTask(); if ($('sheet').classList.contains('hidden')) break;
          } else if ($('g-title') && $('g-title').value.trim()) { saveGoal(); if ($('sheet').classList.contains('hidden')) break; }
          else if ($('f-title') || $('g-title')) { closeSheet(); break; }
        }
        closeSheet(); mf = null; break;
      /* Gestor */
      case 'moedit': openMov(id); break;
      case 'mokind': moRead(); mf.kind = v; mf.cat = v === 'gasto' ? (ui.gLastCat || 'libres') : KINDS[v][0]; mf.sub = ''; if (v === 'mover') { mf.de = 't'; mf.a = 'ah'; } drawMov(); break;
      case 'mob': moRead(); mf.b = v; drawMov(); break;
      case 'mode': moRead(); mf.de = v; if (mf.a === v) mf.a = null; drawMov(); break;
      case 'moa': moRead(); mf.a = v; if (mf.de === v) mf.de = null; drawMov(); break;
      case 'moquick': var qk = quicks(MD())[+v]; if (qk) openMov(null, { kind: 'gasto', cat: qk.cat, acc: qk.acc, sub: qk.sub, txt: qk.txt }); break;
      case 'mopend': movePending(v); break;
      case 'mocover': coverBag(v); break;
      case 'mocat': moRead(); if (mf.cat !== v) { mf.sub = ''; if (mf.kind === 'mover') { mf.de = null; mf.a = null; } } mf.cat = v; drawMov(); break;
      case 'mosub': moRead(); mf.sub = mf.sub === v ? '' : v; drawMov(); break;
      case 'mosubnew': moRead(); var nsub = subEdit('add', mf.cat); if (nsub) mf.sub = nsub; drawMov(); break;
      case 'moacc': moRead(); mf.acc = v; drawMov(); break;
      case 'mosave': saveMov(); break;
      case 'model':
        if (confirm('¿Borrar este movimiento? Los saldos se recalculan.')) { MD().mov = MD().mov.filter(function (x) { return x.id !== mf.id; }); save(); closeSheet(); mf = null; render(); } break;
      case 'moadd': openMov(); break;
      case 'mohist': openHist(); break;
      case 'mohistp': openHistP(v); break;
      case 'moadj': openAdj(); break;
      case 'moadjto': ui.gAdjTo = v; [].forEach.call($('ad-to').children, function (c) { c.classList.toggle('on', c.dataset.v === v); }); adjPreview(); break;
      case 'moadjgo': saveAdj(); break;
      case 'moset': openMset(); break;
      case 'mosetgo': saveMset(); break;
      case 'mosubadd': subEdit('add', v); openMset(); break;
      case 'mosubdel': subEdit('del', v, +id); openMset(); break;
      case 'moreset':
        if (confirm('¿Borrar TODO el Gestor (movimientos y ajustes)? No se puede deshacer. Haz antes una copia de seguridad si tienes dudas.') && confirm('¿Seguro? Se borrarán ' + MD().mov.length + ' movimientos.')) { D.money = MY.blank(); save(); closeSheet(); render(); } break;
      case 'toggle': t = findTask(id); toggleState(t, d || t.date); break;
      case 'cltog': t = findTask(id); if (t) clToggle(t, d || t.date, +v); break;
      case 'edit': openTask(id, d); break;
      case 'scope': if (ui.scope !== el.dataset.scope) ui.af = null; ui.scope = el.dataset.scope; render(); break;
      case 'grp': setOpen(el.dataset.s, !isOpen(el.dataset.s, el.dataset.def === '1')); render(); break;
      case 'sbadd': openTask(null, null, { scope: el.dataset.scope, sub: el.dataset.sub || '', nodate: true }); break;
      case 'qsched': openQS(id); break;
      case 'qsday': setQS(el.dataset.date); break;
      case 'qsgo':
        if (!$('qs-d').value) { $('qs-d').focus(); break; }
        setQS($('qs-d').value, $('qs-t').value); break;
      case 'wk': ui.weekOff += +el.dataset.n; render(); break;
      case 'cell': openHabit(d, el.dataset.scope); break; // v53: se marca deslizando en su propia pantalla
      case 'hbclose': closeHabit(); break;
      case 'hbedit': openHabit(C.today(), el.dataset.scope, true); break;
      case 'slot': openTask(null, null, { time: C.pad(+el.dataset.h) + ':00' }); break;
      case 'lvmode': D.meta.lv = D.meta.lv || {}; D.meta.lv[el.dataset.k] = v; ui.tlScroll = v === 'cal'; if (v === 'cal' && el.dataset.k !== 'hoy') { ui.calSel = ui.calSel || C.today(); ui.calMonth = ui.calSel.slice(0, 7); } save(); render(); break;
      case 'donefold': ui.doneOpen = ui.doneOpen || {}; ui.doneOpen[v] = !ui.doneOpen[v]; render(); break;
      case 'p7sel': ui.p7sel = d; ui.tlScroll = true; render(); break;
      case 'calsel':
        if (ui.view === 'hoy') { ui.hoyDate = d; ui.hoyCal = 0; ui.tlScroll = true; render(); $('main').scrollTop = 0; break; }
        ui.calSel = d; ui.calMonth = d.slice(0, 7); render(); break;
      case 'titletap': if (ui.view === 'hoy') { ui.hoyCal = ui.hoyCal ? 0 : 1; render(); if (ui.hoyCal) $('main').scrollTop = 0; } break; // v45: también en «Horario», que está desplazado a la hora actual
      case 'hoyback': ui.hoyDate = null; ui.hoyCal = 0; ui.tlScroll = true; render(); $('main').scrollTop = 0; break;
      case 'calmove':
        calMove(+el.dataset.n); break;
      case 'calgo': calGo(v); break;
      case 'caltoday':
        if (ui.view === 'hoy') { ui.hoyDate = null; ui.calMonth = C.today().slice(0, 7); render(); break; }
        ui.calSel = C.today(); ui.calMonth = ui.calSel.slice(0, 7); ui.tlScroll = true; render(); break;
      case 'qmove': ui.tri = (ui.tri || 0) + (+el.dataset.n); render(); break;
      case 'goaledit': openGoal(id); break;
      case 'goaldoneform': // v45: marcar / desmarcar como cumplido desde dentro del objetivo (guarda lo escrito y cierra)
        form.status = form.status === 'cumplido' ? 'pendiente' : 'cumplido'; saveGoal(); break;
      case 'zones': openZones(); break;
      case 'zrestore': var zbk = zoneBackup(); if (zbk) { D.meta.zones = JSON.parse(JSON.stringify(zbk)); save(); render(); openZones(); } break;
      case 'zedit': openZone(id); break;
      case 'zk': form.k = v; $('z-k').innerHTML = zkChips(); break;
      case 'zday': var zi = form.days.indexOf(+v); if (zi >= 0) form.days.splice(zi, 1); else form.days.push(+v); $('z-d').innerHTML = zdChips(); break;
      case 'zdset': form.days = v.split(',').map(Number); $('z-d').innerHTML = zdChips(); break;
      case 'zsave': saveZone(); break;
      case 'zdel': if (confirm('¿Eliminar esta zona?')) { D.meta.zones = (D.meta.zones || []).filter(function (x) { return x.id !== form.zid; }); save(); render(); openZones(); } break;
      case 'gcltog':
        var gg = goalById(id); if (!gg) break;
        var gb = document.createElement('div'); gb.innerHTML = notesHtml(gg.notes);
        var gli = gb.querySelectorAll('ul.cl > li')[+v]; if (gli) { gli.classList.toggle('done'); gg.notes = notesHtml(gb.innerHTML); save(); render(); } break;
      case 'restore': t = findTask(id); t.deleted = false; save(); render(); break;
      case 'purge':
        if (confirm('¿Borrar esta tarea para siempre? No se podrá recuperar.')) { D.tasks = D.tasks.filter(function (x) { return x.id !== id; }); save(); render(); } break;
      case 'emptytrash':
        if (confirm('¿Vaciar la papelera? Las tareas se borrarán para siempre.')) { D.tasks = D.tasks.filter(function (x) { return !x.deleted; }); save(); render(); } break;
      case 'export': exportData(); break;
      case 'import': $('importFile').click(); break;
      /* cuenta */
      case 'login': openLogin(v); break;
      case 'dosignup':
        var sm = $('l-mail').value.trim(), sp = $('l-pass').value, sg = $('l-msg');
        if (!/^\S+@\S+\.\S+$/.test(sm)) { sg.textContent = 'Escribe tu correo.'; break; }
        if (sp.length < 8) { sg.textContent = 'La contraseña necesita al menos 8 caracteres.'; break; }
        sg.textContent = 'Creando la cuenta…';
        Sync.signUp(sm, sp).then(function (r) {
          if (r === 'confirm') { $('l-msg').textContent = 'Te hemos enviado un correo a ' + sm + '. Ábrelo, confirma la cuenta y vuelve aquí para entrar.'; return; }
          D.meta.setup = true; save(); closeWelcome(); closeSheet(); render(true);
        }, function (er) { if ($('l-msg')) $('l-msg').textContent = er.message; });
        break;
      case 'doforgot':
        var fm0 = $('l-mail').value.trim();
        if (!/^\S+@\S+\.\S+$/.test(fm0)) { $('l-msg').textContent = 'Escribe arriba tu correo y vuelve a tocar «He olvidado la contraseña».'; break; }
        $('l-msg').textContent = 'Enviando…';
        Sync.resetPass(fm0).then(function () { $('l-msg').textContent = 'Si hay una cuenta con ese correo, te llegará un enlace para poner otra contraseña. Ábrelo en este dispositivo.'; },
          function (er) { $('l-msg').textContent = er.message; });
        break;
      case 'donewpass':
        var np = $('np-pass').value;
        if (np.length < 8) { $('np-msg').textContent = 'Mínimo 8 caracteres.'; break; }
        $('np-msg').textContent = 'Guardando…';
        Sync.setPass(recov, np).then(function () { recov = null; closeWelcome(); closeSheet(); render(true); alert('Contraseña cambiada. Ya has entrado en tu cuenta.'); },
          function (er) { $('np-msg').textContent = er.message; });
        break;
      // v48: Personalización
      case 'pscopes': closeSheet(); openScopes(); break;
      case 'pscope': openScope(id); break;
      case 'pscopenew': openScope(null); break;
      case 'pscol': form.color = v; $('ps-col').innerHTML = swatches(v, 'pscol'); break;
      case 'pscopesave': saveScope(); break;
      case 'pscopemv': moveScope(+v); break;
      case 'pscopesubs': var sid = form.id; closeSheet(); openSubs(sid); break;
      case 'pscopedel': askDelScope(); break;
      case 'pscopedelgo': delScope(); break;
      case 'plook': openLook(); break;
      case 'plookc': setAccent(v); openLook(); break;
      case 'plookt': if (v) D.meta.theme = v; else delete D.meta.theme; applyLook(); save(); render(true); openLook(); break;
      case 'plookreset': delete D.meta.accent; delete D.meta.theme; applyLook(); save(); render(true); openLook(); break;
      case 'psecs': openSecs(); break;
      case 'pblk': openBlkPrefs(); break;
      case 'pblkmv': blkMove(v); break;
      case 'blkset': hoyLista(); blkSet(v); break; // v73: tocar un trozo de la barra de bloques
      case 'blkall': hoyLista(); if (D.meta.hoyM) { delete D.meta.hoyM; save(); } render(); break;
      case 'blkhor': D.meta.lv = D.meta.lv || {}; if (D.meta.lv.hoy !== 'cal') { D.meta.lv.hoy = 'cal'; save(); } ui.tlScroll = true; render(); break;
      case 'blkskip': blkSkip(v); break;
      case 'psec': toggleSec(v); break;
      case 'psecsave': saveSecs(); break;
      case 'pfocus': openFocusPrefs(); break;
      case 'pfocussave': saveFocusPrefs(); break;
      case 'preg': openReg(); break;
      case 'pregsave': var rd = $('pr-d').value; if (/^\d{4}-\d{2}-\d{2}$/.test(rd)) { D.meta.regStart = rd; save(); } closeSheet(); render(true); break;
      case 'guide': openGuide(); break;
      case 'wznext': case 'wzback': case 'wztpl': case 'wzcol': case 'wzdel': case 'wzadd': case 'wzacc': case 'wzsec': case 'wzlocal': case 'wzlogin': case 'wzsignup':
        if (wz) wzAction(a, el); break;
      case 'dologin':
        var em = $('l-mail').value.trim(), pw = $('l-pass').value;
        if (!em || !pw) { $('l-msg').textContent = 'Escribe el correo y la contraseña.'; break; }
        $('l-msg').textContent = 'Entrando…';
        Sync.signIn(em, pw).then(function () { closeWelcome(); closeSheet(); render(true); }, function (err) { $('l-msg').textContent = err.message; });
        break;
      case 'logout':
        if (confirm('¿Cerrar sesión? Los datos seguirán guardados en este dispositivo.')) { logout(); } break;
      case 'syncnow': Sync.sync(); ensureG(true); break;
      case 'gcalnow': ensureG(true); break;
      case 'avisoson': enableAvisos(); break;
      case 'avisosoff': disableAvisos(); break;
      case 'avisostest': testAviso(); break;
      case 'cals': openCals(); break;
      case 'calnew': case 'calchg': case 'caldel': calAction(a, id); break;
      case 'gcolreset': D.meta.gColors = {}; save(); render(); openCals(); break;
      /* formulario de tarea */
      case 'frow': openDT(); break;
      /* v53: menús de la ficha y de la barra de crear */
      case 'pm': if (form) form.wx = null; openMenu(v, el); break;
      case 'pmclose': closeMenu(); break;
      case 'pmprio': form.priority = +v; closeMenu(); if (form.mode === 'edit') saveTask(true); refreshTop(); break;
      case 'pmwhere':
        var wp = v.split('|'); form.scope = wp[0]; form.sub = wp[1] || '';
        var wsubs = subsOf(wp[0]).filter(function (x) { return !x.archived; });
        if (!wp[1] && wsubs.length) { // v54: tocar un ámbito con subcategorías lo elige y despliega las suyas (el menú sigue abierto)
          form.wx = wp[0]; if (form.mode === 'edit') saveTask(true); refreshTop();
          var wa = document.querySelector('[data-a="pm"][data-v="where"]'); if (wa) openMenu('where', wa);
          break;
        }
        form.wx = null; closeMenu(); if (form.mode === 'edit') saveTask(true); refreshTop(); break;
      case 'tktop': form.top = !form.top; closeMenu(); if (form.mode === 'edit') saveTask(true); refreshTop(); break;
      case 'tkback': saveTask(); break;
      case 'tkdup':
        saveTask(true); if (!form) break;
        var src = findTask(form.id), cp = JSON.parse(JSON.stringify(src));
        cp.id = C.uid(); cp.created = Date.now();
        ['state', 'states', 'cl', 'mv', 'ex', 'pin', 'top', 'deleted', 'deletedAt'].forEach(function (k2) { delete cp[k2]; });
        D.tasks.push(cp); save(); render(); openTask(cp.id, form.ctx); break;
      case 'tkinbox': form.date = null; form.time = null; form.end = null; form.recType = ''; form.rem = null; closeMenu(); saveTask(true); refreshTop(); break;
      case 'dclt':
        t = findTask(form.id); flushCl(); clToggle(t, form.ctx || t.date, +v); form.notes = t.notes || ''; refreshTop(); break;
      case 'dcladd': flushCl(); form.clNew = clItems({ notes: form.notes }).length; drawCl(); var ni = document.querySelector('#tk-cl .dclx[data-i="new"]'); if (ni) ni.focus(); break;
      case 'whi': var wc = el.parentNode; wc.scrollTo({ top: +v * WH_IT, behavior: 'smooth' }); break;
      case 'wclose': closeWheel(); drawDT(); break;
      case 'tclr': if (v === 'ts') { form.time = null; form.end = null; } else form.end = null; closeWheel(); drawDT(); break;
      case 'subman':
        if (form && $('f-title')) { flushCl(); closeMenu(); form.title = $('f-title').value; subBack = true; } else subBack = false;
        openSubs(v || ui.scope); break;
      case 'subscope': ui.subScope = v; openSubs(); break;
      case 'subsback':
        if (subBack && form) { subBack = false; drawForm(); } else { subBack = false; closeSheet(); render(); }
        break;
      case 'subadd': case 'subren': case 'subarch': case 'subdel': subAction(a, id); break;
      case 'frem':
        var cur = remsOf(form.rem, !!form.time), mm = +v, ix = cur.indexOf(mm);
        if (ix >= 0) cur.splice(ix, 1); else cur.push(mm);
        form.rem = cur; refreshTop(); break;
      case 'fdate':
        if (v === 'none') { form.date = null; form.time = null; form.end = null; form.recType = ''; closeWheel(); }
        else form.date = v === 'today' ? C.today() : v === 'tomorrow' ? C.addDays(C.today(), 1) : nextMonday(C.today());
        form.calMonth = form.date ? form.date.slice(0, 7) : null; drawDT(); break;
      case 'fdpick': form.date = d; form.calMonth = d.slice(0, 7); drawDT(); break;
      case 'fcalmove':
        var cm = (form.calMonth || (form.date || C.today()).slice(0, 7)).split('-'), cd = new Date(+cm[0], +cm[1] - 1 + (+el.dataset.n), 1);
        form.calMonth = C.fmt(cd).slice(0, 7); drawDT(); break;
      case 'dtrow':
        if (v === 'ts' || v === 'te') { if (form.wheel === (v === 'ts' ? 's' : 'e')) { closeWheel(); drawDT(); } else openWheel(v === 'ts' ? 's' : 'e'); break; }
        closeWheel(); form.dtOpen = form.dtOpen === v ? null : v; drawDT(); break;
      case 'dtok':
        readEvery(); closeWheel();
        if (form.end && form.time && form.end <= form.time) { drawDT(); var dn = $('dt-note'); if (dn) { dn.classList.remove('shake'); void dn.offsetWidth; dn.classList.add('shake'); } break; }
        if (form.time && !form.date) form.date = C.today();
        closeDT();
        // v53: en la ficha se guarda al momento; al crear, se vuelve a la barra para seguir (prioridad, ámbito…) y enviar
        if (form.mode === 'edit') saveTask(true);
        else { var ft = $('f-title'); if (ft) ft.focus(); }
        break;
      case 'dtcancel': for (var sk in form.snap) form[sk] = form.snap[sk]; closeDT(); break;
      case 'dtclear': form.date = null; form.time = null; form.end = null; form.recType = ''; form.rem = null; closeDT(); break;
      case 'mvopen': if (form.mode === 'edit') saveTask(true); mvs = { id: form.id, from: form.ctx }; closeSheet(); openMove(); break;
      case 'mvquick': $('m-date').value = C.addDays(C.today(), +v); break;
      case 'mvgo':
        var to = $('m-date').value, mt = findTask(mvs.id), pl = to ? C.planMove(mt, mvs.from, to) : { blocked: 'Elige un día.' };
        if (to === mvs.from) pl = { blocked: 'Elige un día distinto del actual.' };
        if (pl.blocked) { $('m-msg').textContent = pl.blocked; break; }
        if (pl.moves.length === 1) { doMove(pl.moves); break; }
        mvs.plan = pl.moves; openMovePreview(mt); break;
      case 'mvpush': doMove(mvs.plan); break;
      case 'mvmerge': doMove(mvs.plan.slice(0, 1)); break;
      case 'tknotes': closeMenu(); flushCl(); if ($('f-title') && !('goalId' in form)) form.title = $('f-title').value; openNotes(); break;
      case 'nback': closeNotes(); if ('goalId' in form) drawNotesBtn(); else { drawDesc(); refreshTop(); } break;
      case 'frday': // antes se llamaba «fday» y chocaba con el día de Enfoque: por eso no se podían elegir días
        var k = form.days.indexOf(+v); if (k >= 0) form.days.splice(k, 1); else form.days.push(+v);
        if (form.recType === 'weekly' && !form.days.length) form.days.push(+v); // en «Días de la semana» siempre queda al menos uno
        refreshTop(); break;
      case 'frdays': form.days = v.split('').map(Number); refreshTop(); break;
      case 'frec':
        readEvery(); form.recType = v;
        if (v && !form.date) form.date = C.today();
        if (v === 'weekly' && !form.days.length) form.days = [C.weekday(C.parse(form.date || C.today()))];
        if (v === 'every' && form.unit !== 'w') form.days = [];
        refreshTop(); break;
      case 'savetask': saveTask(); break;
      case 'wontdo':
        saveTask(true); if (!form) break;
        t = findTask(form.id); var dd = form.ctx || t.date;
        setOcc(t, dd, C.getState(t, dd) === 'wontdo' ? null : 'wontdo'); save(); closeSheet(); render(); break;
      case 'delone':
        t = findTask(form.id); C.removeOcc(t, form.ctx); save(); closeSheet(); render(); break;
      case 'deltask':
        t = findTask(form.id); t.deleted = true; t.deletedAt = Date.now(); save(); closeSheet(); render(); break;
      /* formulario de objetivo */
      case 'gscope':
        form.scope = v;
        [].forEach.call($('f-scope').children, function (c) { c.classList.toggle('on', c.dataset.v === v); });
        if ($('gv-where')) { var gsc = C.scopeById(v); $('gv-where').innerHTML = scopePill(gsc); $('gp-where').classList.add('hidden'); el.closest('.fcard').querySelector('[data-a=gwhere]').classList.remove('open'); } break;
      case 'gwhere': $('gp-where').classList.toggle('hidden'); el.classList.toggle('open'); break;
      case 'gterm': form.term = v; $('g-term').innerHTML = termChips(v); break;
      case 'gend': $('g-end').value = el.dataset.v === 'q' ? C.quarterEnd(C.quarterOf(C.today())) : ''; break;
      case 'savegoal': saveGoal(); break;
      case 'delgoal':
        if (confirm('¿Eliminar este objetivo?')) { D.goals = D.goals.filter(function (x) { return x.id !== form.goalId; }); save(); closeSheet(); render(); } break;
    }
  });

  document.addEventListener('change', function (e) {
    var t = e.target, id = t.id;
    if (t.classList && t.classList.contains('dclx') && form) { // v53: subtarea escrita (al salir del campo)
      var r = clCommit(t);
      if (r && (r.added != null || r.removed != null || r.empty)) setTimeout(function () { if (form && !document.querySelector('#tk-cl .dclx:focus')) drawCl(); }, 0);
      return;
    }
    if (id === 's-remhour') { if (t.value) { D.meta.remHour = t.value; save(); planAvisos(true); } return; }
    if (t.dataset && t.dataset.pc) { // v48: color a medida
      if (t.dataset.pc === 'pscol' && form) { form.color = t.value; $('ps-col').innerHTML = swatches(t.value, 'pscol'); }
      else if (t.dataset.pc === 'plookc') { setAccent(t.value); openLook(); }
      else if (t.dataset.pc === 'wzacc' && wz) { wz.accent = t.value; drawWelcome(); }
      return;
    }
    if (id === 'ms-day' && $('ms-start') && !$('ms-start').disabled) { $('ms-start').value = nextStart(+t.value); var dn = +t.value; $('ms-daynote').textContent = 'Cada mes va del día que cobras al día anterior del mes siguiente (del ' + dn + ' al ' + (dn === 1 ? 'último día del mes' : dn - 1) + ').'; return; }
    if (t.dataset && t.dataset.gcal) { D.meta.gColors = D.meta.gColors || {}; D.meta.gColors[t.dataset.gcal] = t.value; save(); render(); return; }
    if (!form || !id) return;
    if (id === 'f-n') { form.n = Math.max(1, parseInt(e.target.value, 10) || 1); refreshTop(); }
    else if (id === 'f-unit') { form.unit = e.target.value; if (form.unit !== 'w') form.days = []; refreshTop(); }
  });
  document.addEventListener('input', function (e) {
    var gid = e.target.id || '';
    if (gid === 'mo-c') { moPreview(); return; }
    if (gid === 'ad-t' || gid === 'ad-e') { adjPreview(); return; }
    if (gid.slice(0, 3) === 'ms-') { msPreview(); return; }
    if (e.target.id === 'af-q') { ambF().q = e.target.value; var r = $('amb-res'); if (r) r.innerHTML = ambResults(); return; }
    if (e.target.id === 'f-notes') notesChanged();
    if (e.target.id === 'f-title' && form) { if (form.mode === 'edit') growTitle(); else updSend(); }
    if (e.target.id === 'f-desc' && form) { form.notes = esc(e.target.value).replace(/\n/g, '<br>'); growDesc(); }
    if (e.target.id === 'fp-q') {
      var q = e.target.value.toLowerCase(); ui.fq = e.target.value;
      [].forEach.call(document.querySelectorAll('.fpick'), function (b) { b.style.display = b.querySelector('span').textContent.toLowerCase().indexOf(q) >= 0 ? '' : 'none'; });
    }
  });
  // v47: al escribir el título se pliega el árbol de Ámbito (si no, con el teclado la hoja se descoloca)
  document.addEventListener('focusin', function (e) {
    var id = e.target.id;
    if ((id === 'f-title' || id === 'g-title') && e.target.classList.contains('need')) setTimeout(function () { e.target.classList.remove('need'); }, 700);
    if (id === 'f-title' && form) closeMenu();
    if (id === 'g-title' && $('gp-where') && !$('gp-where').classList.contains('hidden')) { $('gp-where').classList.add('hidden'); var gw = document.querySelector('[data-a=gwhere]'); if (gw) gw.classList.remove('open'); }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.id === 'f-title' && form) { e.preventDefault(); if (form.mode === 'edit') e.target.blur(); else saveTask(); }
    // v53: Enter en una subtarea la guarda y abre otra debajo (como TickTick)
    if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('dclx') && form) {
      e.preventDefault();
      var ki = e.target.dataset.i, kafter = form.clNew, r = clCommit(e.target);
      if (ki === 'new') { if (!r || r.empty) { drawCl(); return; } form.clNew = r.added; }
      else form.clNew = r && r.removed != null ? +ki - 1 : +ki;
      drawCl();
      var nx = document.querySelector('#tk-cl .dclx[data-i="new"]'); if (nx) nx.focus();
    }
    if (e.key === 'Enter' && (e.target.id === 'mo-txt' || e.target.id === 'mo-c') && mf) { e.preventDefault(); saveMov(); }
    if (e.key === 'Enter' && e.target.id === 'i-title' && form) { e.preventDefault(); if (saveIdea()) { closeSheet(); render(); } }
  });
  $('importFile').addEventListener('change', function (e) {
    if (e.target.files[0]) importData(e.target.files[0]);
    e.target.value = '';
  });
  // Al volver a abrir la app o cambiar de día, refrescar «Hoy».
  document.addEventListener('visibilitychange', function () { if (!document.hidden && $('sheet').classList.contains('hidden')) render(); });

  // v48: aspecto, vista de inicio, bienvenida (solo quien empieza) y enlace del correo para cambiar la contraseña
  applyLook();
  ui.view = homeView();
  render();
  if (window.Sync) recov = Sync.recoveryFromUrl();
  if (recov) openNewPass();
  else if (needWelcome()) openWelcome();
  if (window.Sync) Sync.init({
    get: function () { return D; },
    replace: function (d) {
      d.meta = d.meta || {}; D = d; C.save(localStorage, D);
      C.applyPrefs(D); if (!C.SCOPES.some(function (x) { return x.id === ui.scope; })) ui.scope = C.SCOPES[0].id;
      applyLook(); if (hasAny()) closeWelcome(); render(true);
    },
    refresh: function () { if (ui.view === 'mas' && $('sheet').classList.contains('hidden')) render(); },
    idle: function () { return !drag && $('sheet').classList.contains('hidden'); }
  });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
})();
