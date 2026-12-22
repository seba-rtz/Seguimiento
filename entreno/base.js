/* Base común de las apps Dinero y Entreno: fechas, guardado en el dispositivo, hoja inferior, avisos, copia de seguridad y cuenta.
   Cada app lleva su propia copia de este archivo y guarda sus datos aparte (localStorage «<app>.v1» y fila propia en Supabase). */
(function (root) {
  'use strict';
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmt(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return fmt(d); }
  function weekday(d) { return (d.getDay() + 6) % 7; } // lunes = 0
  var C = root.Core = {
    pad: pad, fmt: fmt, parse: parse, addDays: addDays, weekday: weekday,
    today: function () { return fmt(new Date()); },
    diffDays: function (a, b) { var x = parse(a), y = parse(b); return Math.round((Date.UTC(y.getFullYear(), y.getMonth(), y.getDate()) - Date.UTC(x.getFullYear(), x.getMonth(), x.getDate())) / 864e5); },
    mondayOf: function (s) { return addDays(s, -weekday(parse(s))); },
    uid: function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  };
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function positionSheet() { // la hoja queda siempre encima del teclado
    var s = $('sheet'), vv = window.visualViewport;
    if (!s || s.classList.contains('hidden') || !vv) return;
    s.style.top = vv.offsetTop + 'px'; s.style.height = vv.height + 'px'; s.style.bottom = 'auto';
  }
  if (window.visualViewport) { visualViewport.addEventListener('resize', positionSheet); visualViewport.addEventListener('scroll', positionSheet); }
  var undoT = null;
  var B = root.Base = {
    $: $, esc: esc, MESES: MESES, DIAS: DIAS,
    byId: function (L, id) { for (var i = 0; L && i < L.length; i++) if (L[i].id === id) return L[i]; return null; },
    longDate: function (s) { var d = parse(s); return DIAS[weekday(d)] + ' ' + d.getDate() + ' de ' + MESES[d.getMonth()]; },
    shortDate: function (s) { var d = parse(s); return d.getDate() + ' ' + MESES[d.getMonth()].slice(0, 3) + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''); },
    dayWordAbs: function (s) { var d = parse(s); return DIAS[weekday(d)].slice(0, 3) + ' ' + d.getDate() + ' ' + MESES[d.getMonth()].slice(0, 3); },
    openSheet: function (html, cls) {
      var s = $('sheet');
      s.classList.toggle('keep', !s.classList.contains('hidden'));
      s.innerHTML = '<div class="ov" data-a="close"></div><div class="panel' + (cls ? ' ' + cls : '') + '" role="dialog">' + html + '</div>';
      s.classList.remove('hidden'); positionSheet();
    },
    closeSheet: function () { var s = $('sheet'); s.classList.add('hidden'); s.innerHTML = ''; s.style.top = s.style.height = s.style.bottom = ''; },
    toast: function (msg, undo) {
      var el = $('toast');
      el.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button>Deshacer</button>' : ''); el.classList.add('on');
      var b = el.querySelector('button'); if (b) b.onclick = function () { clearTimeout(undoT); el.classList.remove('on'); undo(); };
      clearTimeout(undoT); undoT = setTimeout(function () { el.classList.remove('on'); }, 4500);
    },
    head: function (t, right) { return '<div class="tkh"><button class="tkx" data-a="close" aria-label="Cerrar">✕</button><b>' + t + '</b>' + (right || '<span class="tkx0"></span>') + '</div>'; }
  };
  /* app = { id, name, ver, empty(), valid(d), has(d), take(datos de Tareas), get(), set(d), render(), settings() } */
  B.start = function (app) {
    var KEY = app.id + '.v1', warned = false;
    var d = null; try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    app.set(app.valid(d) ? d : app.empty());
    B.save = function (quiet) {
      try { localStorage.setItem(KEY, JSON.stringify(app.get())); } catch (e) { if (!warned) { warned = true; alert('No se han podido guardar los cambios en este dispositivo (almacenamiento lleno o bloqueado).'); } }
      if (!quiet) Sync.changed();
    };
    function login() {
      return '<div class="login"><b>Entra con tu cuenta</b><p>Es la misma que usas en Tareas. Al entrar se copian aquí tus datos de ' + app.name + '.</p>' +
        '<input id="lg-e" type="email" autocomplete="username" placeholder="Correo" autocapitalize="off"><input id="lg-p" type="password" autocomplete="current-password" placeholder="Contraseña">' +
        '<div class="note bad" id="lg-m"></div><button class="btn primary block" data-a="lgin">Entrar</button></div>';
    }
    B.needLogin = function () { return !Sync.info().email && !app.has(app.get()); };
    B.loginView = function () { return login() + '<button class="btn block" data-a="restore">Recuperar una copia guardada</button>'; };
    B.settings = function () {
      var i = Sync.info();
      B.openSheet(B.head('Ajustes') + (app.settings ? app.settings() : '') +
        '<div class="lbl">Cuenta</div>' + (i.email ? '<div class="card"><div class="li"><span>' + esc(i.email) + '<small id="sy-t">' + esc(i.text) + '</small></span></div>' +
          '<button class="li" data-a="syncnow"><span>Sincronizar ahora</span></button><button class="li bad" data-a="lgout"><span>Cerrar sesión</span></button></div>' : login()) +
        '<div class="lbl">Copia de seguridad</div><div class="card"><button class="li" data-a="backup"><span>Guardar una copia</span></button><button class="li" data-a="restore"><span>Recuperar una copia</span></button></div>' +
        '<div class="note ver">' + app.name + ' · versión ' + app.ver + '</div>', 'tall');
    };
    B.act = function (a) {
      switch (a) {
        case 'close': B.closeSheet(); break;
        case 'gear': B.settings(); break;
        case 'syncnow': Sync.sync(); break;
        case 'lgout': if (confirm('¿Cerrar sesión? Tus datos se quedan en este dispositivo.')) { Sync.signOut(); B.closeSheet(); app.render(); } break;
        case 'lgin':
          var e = $('lg-e').value.trim(), p = $('lg-p').value, m = $('lg-m');
          if (!e || !p) { m.textContent = 'Escribe tu correo y tu contraseña.'; break; }
          m.textContent = 'Entrando…';
          Sync.signIn(e, p).then(function () { B.closeSheet(); app.render(); }, function (x) { m.textContent = x.message; }); break;
        case 'backup':
          var f = new File([JSON.stringify(app.get())], app.id + '-' + C.today() + '.json', { type: 'application/json' });
          if (navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f] }).catch(function () {});
          else { var l = document.createElement('a'); l.href = URL.createObjectURL(f); l.download = f.name; l.click(); } break;
        case 'restore': $('impf').click(); break;
        default: return false;
      }
      return true;
    };
    $('impf').addEventListener('change', function () {
      var f = this.files[0]; this.value = ''; if (!f) return;
      f.text().then(function (t) {
        var x = null; try { x = JSON.parse(t); } catch (e) {}
        if (!app.valid(x)) { alert('Ese archivo no es una copia de ' + app.name + '.'); return; }
        if (!confirm('¿Sustituir lo que hay ahora por esta copia?')) return;
        app.set(x); B.save(); B.closeSheet(); app.render();
      });
    });
    Sync.init({
      app: app, get: app.get, replace: function (x) { app.set(x); B.save(true); app.render(); },
      idle: function () { return $('sheet').classList.contains('hidden') || !!$('sy-t'); },
      refresh: function () { var t = $('sy-t'); if (t) t.textContent = Sync.info().text; }
    });
    app.render();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
  };
})(window);
