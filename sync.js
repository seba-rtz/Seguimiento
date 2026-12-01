/* Sincronización con Supabase, sin librerías. Cada usuario solo puede leer y escribir sus propios datos (lo garantiza el servidor). */
(function (root) {
  'use strict';
  var URL = 'https://brclicidivpxqmzfxwsb.supabase.co';
  var KEY = 'sb_publishable_javfWi55UYm9z1f8pEYZMg_KSKgIlsa'; // clave pública: es seguro que esté en la web
  var SK = 'seguimiento.auth', MK = 'seguimiento.sync', OK = 'seguimiento.dueno'; // OK: cuenta a la que pertenecen los datos de este dispositivo
  var hooks = null, timer = null, running = false, again = false, text = '';

  function jget(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function jset(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
  function meta() { return jget(MK) || {}; }
  function note(t) { text = t; if (hooks && hooks.refresh) hooks.refresh(); }
  function hhmm(d) { return d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes(); }
  function hasData(d) { return !!(d && (d.tasks.length || d.goals.length || Object.keys(d.log).length)); }
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(sync, ms); }

  function api(path, o) {
    o = o || {};
    var h = { apikey: KEY, 'Content-Type': 'application/json' };
    if (o.token) h.Authorization = 'Bearer ' + o.token;
    if (o.prefer) h.Prefer = o.prefer;
    return fetch(URL + path, { method: o.method || 'GET', headers: h, cache: 'no-store', body: o.body ? JSON.stringify(o.body) : undefined })
      .then(function (r) {
        return r.text().then(function (t) {
          var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
          return { ok: r.ok, status: r.status, json: j };
        });
      });
  }

  function saveSession(j) {
    var s = { access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in - 60) * 1000, uid: j.user.id, email: j.user.email };
    jset(SK, s); return s;
  }
  var refreshing = null; // renovación en curso: si varias partes de la app piden sesión a la vez, comparten una sola petición
  function token() {
    var s = jget(SK);
    if (!s) return Promise.reject(new Error('expired'));
    if (Date.now() < s.exp) return Promise.resolve(s);
    if (refreshing) return refreshing;
    refreshing = api('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh } }).then(function (r) {
      if (r.ok && r.json && r.json.access_token) return saveSession(r.json);
      if (r.status >= 400 && r.status < 500) { localStorage.removeItem(SK); throw new Error('expired'); }
      throw new Error('http ' + r.status);
    }).then(function (v) { refreshing = null; return v; }, function (e) { refreshing = null; throw e; });
    return refreshing;
  }

  function signIn(email, pass) {
    return api('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: email, password: pass } }).then(function (r) {
      if (r.ok && r.json && r.json.access_token) { saveSession(r.json); setTimeout(sync, 0); return true; }
      throw new Error(r.status === 400 ? 'Correo o contraseña incorrectos.' : 'No se pudo entrar (error ' + r.status + ').');
    }, function () { throw new Error('Sin conexión. Inténtalo de nuevo con internet.'); });
  }
  // v48: crear cuenta (registro abierto). Si el servidor pide confirmar el correo, avisa; si no, entra directamente.
  function signUp(email, pass) {
    return api('/auth/v1/signup', { method: 'POST', body: { email: email, password: pass } }).then(function (r) {
      var j = r.json || {};
      if (r.ok && j.access_token) { saveSession(j); setTimeout(sync, 0); return 'in'; }
      if (r.ok) return 'confirm';
      var m = String(j.msg || j.error_description || j.message || j.error || '');
      if (/already|registered|exists/i.test(m)) throw new Error('Ya existe una cuenta con ese correo. Usa «Iniciar sesión».');
      if (/password/i.test(m)) throw new Error('La contraseña es demasiado débil: usa al menos 8 caracteres.');
      if (/not allowed|disabled/i.test(m)) throw new Error('Ahora mismo no se pueden crear cuentas nuevas.');
      if (r.status === 429) throw new Error('Demasiados intentos. Espera unos minutos.');
      if (/email/i.test(m)) throw new Error('Revisa el correo: no parece válido.');
      throw new Error('No se pudo crear la cuenta (error ' + r.status + ').');
    }, function () { throw new Error('Sin conexión. Inténtalo de nuevo con internet.'); });
  }
  // v48: «¿Olvidaste la contraseña?»: el servidor manda un correo con un enlace que abre la app para poner otra.
  function resetPass(email) {
    var back = location.origin + location.pathname.replace(/[^/]*$/, '');
    return api('/auth/v1/recover?redirect_to=' + encodeURIComponent(back), { method: 'POST', body: { email: email } }).then(function (r) {
      if (r.ok) return true;
      if (r.status === 429) throw new Error('Demasiados correos seguidos. Espera un rato y vuelve a probar.');
      throw new Error('No se pudo enviar el correo (error ' + r.status + ').');
    }, function () { throw new Error('Sin conexión. Inténtalo de nuevo con internet.'); });
  }
  // Al volver desde el enlace del correo, la dirección trae una sesión temporal: se guarda y se cambia la contraseña.
  function recoveryFromUrl() {
    var h = location.hash || '';
    if (!/type=recovery/.test(h) || !/access_token=/.test(h)) return null;
    var p = {}; h.slice(1).split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) p[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); });
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    return p.access_token ? p : null;
  }
  function setPass(rec, pass) {
    return api('/auth/v1/user', { method: 'PUT', token: rec.access_token, body: { password: pass } }).then(function (r) {
      if (!r.ok) {
        var m = String((r.json && (r.json.msg || r.json.message)) || '');
        throw new Error(/password/i.test(m) && /same|different/i.test(m) ? 'Elige una contraseña distinta de la anterior.' : /password/i.test(m) ? 'La contraseña es demasiado débil: usa al menos 8 caracteres.' : 'El enlace ha caducado. Pide otro correo.');
      }
      if (rec.refresh_token) {
        saveSession({ access_token: rec.access_token, refresh_token: rec.refresh_token, expires_in: +rec.expires_in || 3600, user: r.json });
        setTimeout(sync, 0);
      }
      return true;
    }, function () { throw new Error('Sin conexión. Inténtalo de nuevo con internet.'); });
  }
  function signOut() { localStorage.removeItem(SK); localStorage.removeItem(MK); clearTimeout(timer); text = ''; }

  function adopt(remote) {
    var d = remote.contenido;
    if (!root.Core.validate(d)) throw new Error('datos de la nube no válidos');
    root.Core.normalize(d);
    var cur = hooks.get(), lz = cur && cur.meta && cur.meta.zones, back = false;
    if (hasData(cur)) localStorage.setItem('seguimiento.copia-local', JSON.stringify(cur));
    // v45: si la nube llega sin zonas del día y aquí había, se conservan y se vuelven a subir
    if (lz && lz.length && !(d.meta && d.meta.zones && d.meta.zones.length)) { d.meta = d.meta || {}; d.meta.zones = lz; back = true; }
    hooks.replace(d);
    jset(MK, { base: remote.actualizado, dirty: back, last: Date.now() });
    if (back) again = true;
  }

  function push(s, base, local) {
    var snap = JSON.stringify(local), now = new Date().toISOString(), req;
    if (base) req = api('/rest/v1/datos?user_id=eq.' + s.uid + '&actualizado=eq.' + encodeURIComponent(base),
      { method: 'PATCH', token: s.access, prefer: 'return=representation', body: { contenido: local, actualizado: now } });
    else req = api('/rest/v1/datos', { method: 'POST', token: s.access, prefer: 'return=representation', body: { user_id: s.uid, contenido: local, actualizado: now } });
    return req.then(function (r) {
      if (r.ok && r.json && r.json.length) {
        jset(MK, { base: r.json[0].actualizado, dirty: JSON.stringify(hooks.get()) !== snap, last: Date.now() });
        if (meta().dirty) again = true;
        return;
      }
      if (r.ok || r.status === 409) { again = true; return; } // alguien cambió la nube entre medias: se revisa de nuevo
      throw new Error('http ' + r.status);
    });
  }

  // v45: si se sube la versión de este dispositivo, no perder lo que solo está en la nube:
  // ajustes (meta) que aquí no existen y las zonas del día si aquí no hay ninguna.
  function keepMissing(local, cloud) {
    if (!cloud || !cloud.meta || !local) return;
    local.meta = local.meta || {};
    Object.keys(cloud.meta).forEach(function (k) { if (local.meta[k] === undefined) local.meta[k] = cloud.meta[k]; });
    if ((!local.meta.zones || !local.meta.zones.length) && cloud.meta.zones && cloud.meta.zones.length) local.meta.zones = cloud.meta.zones;
  }
  function askConflict(s, remote, local) {
    var cloud = confirm('Hay datos distintos en la nube y en este dispositivo.\n\nAceptar = quedarte con los de la NUBE (los de este dispositivo se guardan aparte como copia).\nCancelar = quedarte con los de ESTE dispositivo (se sustituyen los de la nube).');
    localStorage.setItem('seguimiento.copia-nube', JSON.stringify(remote.contenido));
    if (cloud) return adopt(remote);
    keepMissing(local, remote.contenido);
    return push(s, remote.actualizado, local);
  }

  function step(s, remote) {
    var m = meta(), local = hooks.get(), owner = localStorage.getItem(OK);
    // Si los datos de este dispositivo son de OTRA cuenta (alguien cerró sesión y entra otra persona), nunca se mezclan ni se suben:
    // se guardan aparte como copia y esta cuenta empieza con lo suyo de la nube (o vacía).
    if (owner && owner !== s.uid) {
      if (hasData(local)) localStorage.setItem('seguimiento.copia-otra-cuenta', JSON.stringify(local));
      localStorage.setItem(OK, s.uid);
      if (remote) return adopt(remote);
      var empty = root.Core.emptyData(); hooks.replace(empty); return push(s, null, empty);
    }
    localStorage.setItem(OK, s.uid);
    if (!remote) return push(s, null, local); // la nube está vacía: se suben los datos de este dispositivo
    var same = m.base && new Date(m.base).getTime() === new Date(remote.actualizado).getTime();
    if (same) return m.dirty ? push(s, remote.actualizado, local) : null;
    if (!m.dirty && (m.base || !hasData(local))) return adopt(remote);
    return askConflict(s, remote, local);
  }

  function sync() {
    if (!jget(SK) || !hooks) return Promise.resolve();
    if (running) { again = true; return Promise.resolve(); }
    if (!hooks.idle()) { schedule(3000); return Promise.resolve(); }
    running = true; note('Sincronizando…');
    return token().then(function (s) {
      return api('/rest/v1/datos?select=contenido,actualizado&limit=1', { token: s.access }).then(function (r) {
        if (!r.ok) throw new Error('http ' + r.status);
        return step(s, r.json && r.json[0]);
      });
    }).then(function () {
      note('Sincronizado a las ' + hhmm(new Date()));
    }, function (e) {
      if (e.message === 'expired') note('La sesión caducó. Vuelve a iniciar sesión.');
      else if (e instanceof TypeError) note('Sin conexión; se sincronizará más tarde.');
      else note('No se pudo sincronizar (' + e.message + ').');
    }).then(function () { running = false; if (again) { again = false; schedule(300); } });
  }

  function changed() {
    if (!jget(SK)) return;
    var m = meta(); m.dirty = true; jset(MK, m);
    schedule(2000);
  }
  function info() {
    var s = jget(SK);
    if (!s) return { email: '', text: '' };
    var m = meta();
    return { email: s.email, text: text || (m.dirty ? 'Cambios pendientes de subir.' : (m.last ? 'Sincronizado a las ' + hhmm(new Date(m.last)) : 'Pendiente de sincronizar.')) };
  }
  function init(h) {
    hooks = h;
    document.addEventListener('visibilitychange', function () { if (!document.hidden) sync(); });
    window.addEventListener('online', function () { sync(); });
    sync();
  }

  function calendar(from, to, uni, urls) {
    return token().then(function (s) {
      return fetch(URL + '/functions/v1/calendario', { method: 'POST', cache: 'no-store',
        headers: { apikey: KEY, Authorization: 'Bearer ' + s.access, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: from, to: to, uni: uni || '', urls: urls || '' }) });
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = JSON.parse(t); } catch (e) {}
        if (!r.ok) throw new Error(j && j.error ? (/ICAL_URL/.test(j.error) ? 'falta guardar la dirección secreta en Supabase.' : j.error) : 'error ' + r.status);
        var ev = j.events || []; ev.warn = j.errores || []; return ev;
      });
    });
  }

  function rest(path, o) {
    return token().then(function (s) { o = o || {}; o.token = s.access; return api(path, o); });
  }
  function pushKey() {
    return fetch(URL + '/functions/v1/avisos', { headers: { apikey: KEY }, cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j.publica) throw new Error(j.error || 'sin clave'); return j.publica; });
  }

  root.Sync = { rest: rest, pushKey: pushKey, calendar: calendar, init: init, signIn: signIn, signUp: signUp, resetPass: resetPass, recoveryFromUrl: recoveryFromUrl, setPass: setPass, signOut: signOut, sync: sync, changed: changed, info: info };
})(window);
