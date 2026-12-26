/* Leer una captura del banco DENTRO del teléfono (v3). La imagen no se guarda ni se envía a ningún sitio:
   vive en memoria mientras se lee, y al terminar se borra el lienzo y se cierra el lector.
   El lector (Tesseract, gratis) se descarga una sola vez y se comprueba con su huella: si alguien lo cambiara, no se ejecuta.
   Cap.readAll([archivos], hoy, aviso) → una ficha por captura: movimientos, retenciones o saldos.
   Cada movimiento: [{ y, c (céntimos o null), inc, name, sub, date (o ''), pend, doubt }] */
(function (root) {
  'use strict';
  var N = 'https://cdn.jsdelivr.net/npm/', STORE = 'ocr-dinero-1';
  var F = {
    main: ['tesseract.js@7.0.0/dist/tesseract.min.js', 'sha384-2BQ3U3OdKOb0Uczxqr41I9UvZkzr4V9Hv8uSzMMZAlmhsFClvdZX5wi5fDCzG+tM'],
    work: ['tesseract.js@7.0.0/dist/worker.min.js', 'sha384-iUyp1FxLBc4DYaSwxT1/G6elMdSh3vvQffNSmMiySoXDpk2XfS9ZcM4RjPSiqiw3'],
    core: ['tesseract.js-core@7.0.0/tesseract-core-simd-lstm.wasm.js', 'sha384-1PHRxr8cs/w6IDh6HZYHEHS+Li9cfjahWYKnioD1xvjs7wZD20qpwhD2+ZvhDmHU'],
    lang: ['@tesseract.js-data/spa@1.0.0/4.0.0_best_int/spa.traineddata.gz', 'sha384-Nl4jdTJ+7q91SQ8A0WIp4FNRfAIM+qWog1iRVJLOqw/E60ZqpbG/wrAmg7Ye4pix']
  };
  function get(k) {
    var url = N + F[k][0], opt = { integrity: F[k][1], mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' };
    var store = root.caches ? caches.open(STORE).catch(function () { return null; }) : Promise.resolve(null);
    return store.then(function (c) {
      return (c ? c.match(url) : Promise.resolve(null)).then(function (m) {
        return m ? m.arrayBuffer() : fetch(url, opt).then(function (r) {
          if (!r.ok) throw new Error('red');
          if (c) c.put(url, r.clone()).catch(function () {});
          return r.arrayBuffer();
        });
      });
    }).then(function (b) { // también se comprueba lo guardado
      return crypto.subtle.digest('SHA-384', b).then(function (h) {
        if ('sha384-' + btoa(String.fromCharCode.apply(null, new Uint8Array(h))) !== F[k][1]) { if (root.caches) caches.delete(STORE); throw new Error('huella'); }
        return b;
      });
    });
  }
  function js(b) { return URL.createObjectURL(new Blob([b], { type: 'text/javascript' })); }
  function engine() {
    return Promise.all([get('main'), get('work'), get('core'), get('lang')]).then(function (b) {
      var ready = root.Tesseract ? Promise.resolve() : new Promise(function (ok, no) { var s = document.createElement('script'); s.src = js(b[0]); s.onload = ok; s.onerror = function () { no(new Error('lector')); }; document.head.appendChild(s); });
      return ready.then(function () {
        return root.Tesseract.createWorker('spa', 1, { langPath: URL.createObjectURL(new Blob([b[3]])) + '#', workerPath: js(b[1]), workerBlobURL: false, corePath: js(b[2]) + '#.js', cacheMethod: 'none', gzip: true, errorHandler: function () {} });
      });
    });
  }

  /* ---------- Fechas ---------- */
  var MES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function dateIn(t, today) { // { d: 'AAAA-MM-DD', only: la línea solo dice la fecha }
    var s = norm(t), d = '', m, rest = s, P = today.split('-').map(Number), pad = function (n) { return (n < 10 ? '0' : '') + n; };
    var add = function (n) { var x = new Date(P[0], P[1] - 1, P[2] + n); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };
    var mk = function (day, mon, y) {
      if (!(day >= 1 && day <= 31 && mon >= 1 && mon <= 12)) return '';
      y = y ? (y < 100 ? 2000 + y : y) : P[0];
      var r = y + '-' + pad(mon) + '-' + pad(day); return r > add(3) ? (y - 1) + r.slice(4) : r;
    };
    if ((m = s.match(/\b(anteayer|antes de ayer)\b/))) d = add(-2);
    else if ((m = s.match(/\bayer\b/))) d = add(-1);
    else if ((m = s.match(/\bhoy\b/))) d = today;
    else if ((m = s.match(/\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{4}|\d{2}))?\b(?![,.]?\d)/))) d = mk(+m[1], +m[2], m[3] ? +m[3] : 0);
    else if ((m = s.match(/\b(\d{1,2})\s*(?:de\s+)?(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*\.?(?:\s*(?:de(?:l)?\s+)?(20\d{2}))?/))) d = mk(+m[1], MES[m[2]], m[3] ? +m[3] : 0);
    if (!d) return null;
    rest = rest.replace(m[0], ' ').replace(/\b(hoy|ayer|anteayer)\b|\b\d{1,2}\s*(de\s+)?(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*/g, ' ').replace(/\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo|lun|mar|mie|jue|vie|sab|dom|de)\b/g, ' ').replace(/[^a-z]/g, '');
    return { d: d, only: rest.length < 3 };
  }
  // Sin números de tarjeta ni de cuenta en el concepto
  function clean(s) { return String(s || '').replace(/\b[A-Z]{2}\d{2}[ \dA-Z*]{8,}/g, ' ').replace(/[*xX•·]{2,}\s*\d+/g, ' ').replace(/\d{4,}/g, ' ').replace(/[|_~^<>«»"{}\[\]]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-–.,:;·•]+|[\s\-–,:;·•]+$/g, '').slice(0, 60); }

  /* ---------- Imagen ---------- */
  function draw(blob) {
    var u = URL.createObjectURL(blob), im = new Image();
    return new Promise(function (ok, no) { im.onload = ok; im.onerror = function () { no(new Error('imagen')); }; im.src = u; }).then(function () {
      var w = im.naturalWidth, h = im.naturalHeight, k = Math.min(1290, Math.max(1080, w)) / w; if (h * k > 5200) throw new Error('larga');
      var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
      var x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
      return c;
    }).then(function (c) { URL.revokeObjectURL(u); im.src = ''; return c; }, function (e) { URL.revokeObjectURL(u); throw e; });
  }
  // Texto en negro sobre blanco, sea cual sea el color de la letra o del fondo (así también se leen los importes verdes)
  function ink(c) {
    var x = c.getContext('2d'), I = x.getImageData(0, 0, c.width, c.height), p = I.data, h = {}, best = 0, bg = [255, 255, 255], i;
    for (i = 0; i < p.length; i += 4 * 97) { var k = (p[i] >> 3) + ',' + (p[i + 1] >> 3) + ',' + (p[i + 2] >> 3); h[k] = (h[k] || 0) + 1; if (h[k] > best) { best = h[k]; bg = [p[i], p[i + 1], p[i + 2]]; } }
    var bl = new Uint8Array(c.width * c.height), g = new Uint8Array(c.width * c.height), gr = new Uint8Array(c.width * c.height);
    for (i = 0; i < p.length; i += 4) {
      var r = p[i], gg = p[i + 1], b = p[i + 2], v = Math.min(255, Math.max(Math.abs(r - bg[0]), Math.abs(gg - bg[1]), Math.abs(b - bg[2])) * 1.45);
      if (b > r * 1.2 && b - r > 35 && b > gg * 1.02) bl[i >> 2] = 1;
      if (gg > r * 1.25 && gg > b * 1.08 && gg - r > 35) gr[i >> 2] = 1;
      g[i >> 2] = 255 - v; p[i] = p[i + 1] = p[i + 2] = 255 - v; p[i + 3] = 255;
    }
    x.putImageData(I, 0, 0);
    return { g: g, gr: gr, bl: bl, w: c.width, h: c.height };
  }
  function crop(c, x, y, w, h, k, pad) {
    var o = document.createElement('canvas'); pad = pad || 0; o.width = Math.round(w * k + pad * 2); o.height = Math.round(h * k + pad * 2);
    var t = o.getContext('2d'); t.fillStyle = '#fff'; t.fillRect(0, 0, o.width, o.height); t.imageSmoothingQuality = 'high'; t.drawImage(c, x, y, w, h, pad, pad, w * k, h * k); return o;
  }
  // Renglones de la mitad derecha; de cada uno, el grupo de más a la derecha (sin la flecha ›)
  function rightLines(G) {
    var x0 = Math.floor(G.w * 0.5), out = [], s = -1, y, x, T = 150;
    for (y = 0; y <= G.h; y++) {
      var on = false; if (y < G.h) for (x = x0; x < G.w; x++) if (G.g[y * G.w + x] < T) { on = true; break; }
      if (on && s < 0) s = y; if (!on && s >= 0) { if (y - s >= 14 && y - s <= 130) out.push([s, y]); s = -1; }
    }
    return out.map(function (l) {
      var h = l[1] - l[0], cl = [], a = -1, last = -1, gap = Math.max(16, h * 0.95);
      for (x = x0; x < G.w; x++) {
        var d = false; for (y = l[0]; y < l[1]; y++) if (G.g[y * G.w + x] < T) { d = true; break; }
        if (d) { if (a < 0) a = x; else if (x - last > gap) { cl.push([a, last]); a = x; } last = x; }
      }
      if (a >= 0) cl.push([a, last]);
      if (cl.length > 1 && cl[cl.length - 1][1] - cl[cl.length - 1][0] < h * 0.75) cl.pop();
      var q = cl[cl.length - 1]; if (!q) return null;
      var n = 0, gr = 0, dk = 0, t = l[1], b = l[0]; for (y = l[0]; y < l[1]; y++) for (x = q[0]; x <= q[1]; x++) if (G.g[y * G.w + x] < T) { n++; gr += G.gr[y * G.w + x]; dk += 255 - G.g[y * G.w + x]; if (y < t) t = y; if (y > b) b = y; }
      return { x: q[0], x2: q[1], y: t, y2: b + 1, h: b + 1 - t, cy: (t + b) / 2, green: gr > n * 0.5, dark: dk / n };
    }).filter(function (l) { return l && l.x2 - l.x > l.h * 1.2; });
  }
  function money(t) {
    var s = String(t || '').replace(/\s/g, ''), m = s.match(/^[^\d]*?(\d{1,3}(?:\.\d{3})+|\d{1,6}),(\d{2})(?!\d)/) || s.match(/^[^\d]*?(\d{1,3}(?:,\d{3})+|\d{1,6})\.(\d{2})(?!\d)/);
    return m ? parseInt(m[1].replace(/[.,]/g, ''), 10) * 100 + +m[2] : null;
  }

  /* Saldos: importes con un nombre al lado o encima («Ahorro 500,00 €», «Saldo disponible» y debajo la cantidad), estén donde estén. */
  var RX_AM = /[-−–+]?\d[\d.,]*[.,]\d{2}(?!\d)/, RX_PEND = /\b(pendientes?|retencion(es)?|retenid[oa]s?|autorizacion(es)?|en curso|en proceso|sin confirmar)\b/, RX_SAL = /\b(saldo|disponible|total|dinero en cuenta)\b/, RX_CTA = /\b(cuenta|cuentas|tarjeta|ahorros?|huchas?|apartados?|espacios?|objetivos?|inver\w*|fondos?|cartera|colchon|posicion)\b/;
  function sparse(W, cv, G, junk) { // todas las palabras de la imagen, en renglones
    return W.setParameters({ tessedit_pageseg_mode: '11', tessedit_char_whitelist: '' }).then(function () { return W.recognize(cv, {}, { text: false, blocks: true }); }).then(function (r) {
      var L = [];
      (r.data.blocks || []).forEach(function (b) { b.paragraphs.forEach(function (q) { q.lines.forEach(function (n) {
        var ws = n.words.filter(function (w) { return w.confidence > 30 && /[\p{L}\d]/u.test(w.text); });
        // un hueco ancho separa dos cosas distintas del mismo renglón
        var cur = null; ws.forEach(function (w) { var h = w.bbox.y1 - w.bbox.y0; if (cur && w.bbox.x0 - cur.x2 < Math.max(h, cur.y2 - cur.y) * 1.3) { cur.w.push({ t: w.text, x: w.bbox.x0 }); cur.t += ' ' + w.text; cur.x2 = w.bbox.x1; cur.y = Math.min(cur.y, w.bbox.y0); cur.y2 = Math.max(cur.y2, w.bbox.y1); } else L.push(cur = { w: [{ t: w.text, x: w.bbox.x0 }], t: w.text, x: w.bbox.x0, x2: w.bbox.x1, y: w.bbox.y0, y2: w.bbox.y1 }); });
      }); }); });
      return L;
    });
  }
  /* ---------- Un número, leído a conciencia ----------
     Se separa el signo y el símbolo €, se cuentan las cifras por su forma y se lee tres veces. R = lecturas, la mejor primero. */
  function num(W, cv, G, b, raw, junk) {
    var T = 130, x, y, cl = [], cur = null, H = b.y2 - b.y;
    for (x = Math.max(0, b.x - 3); x <= Math.min(G.w - 1, b.x2 + 4); x++) {
      var t = -1, bt = -1; for (y = Math.max(0, b.y - 3); y < Math.min(G.h, b.y2 + 3); y++) if (G.g[y * G.w + x] < T) { if (t < 0) t = y; bt = y; }
      if (t < 0) { cur = null; continue; }
      if (!cur) cl.push(cur = { x: x, x2: x, t: t, b: bt }); cur.x2 = x; cur.t = Math.min(cur.t, t); cur.b = Math.max(cur.b, bt);
    }
    var tall = cl.filter(function (c) { return c.b - c.t > H * 0.62; }), neg = false, n = 0, first, last, h = 0;
    if (cl.length && cl[0].b - cl[0].t < H * 0.3 && cl[0].x2 - cl[0].x > H * 0.12 && (cl[0].t + cl[0].b) / 2 < b.y + H * 0.75) { neg = true; cl.shift(); }
    // tras la coma solo quedan dos cifras; lo que venga después es el €
    var ci = -1; cl.forEach(function (c, i) { if (i && c.b - c.t < H * 0.45 && c.x2 - c.x < H * 0.35 && c.t > b.y + H * 0.45) ci = i; });
    if (ci > 0) { var two = 0, e = ci + 1; while (e < cl.length && two < 2) { two += cl[e].x2 - cl[e].x > H * 1.02 ? 2 : 1; e++; } if (two === 2) cl = cl.slice(0, e); }
    else if (cl.length >= 4) { var gp = cl.slice(1).map(function (c, i) { return c.x - cl[i].x2; }), z = gp.pop(), md = gp.slice().sort(function (a, c) { return a - c; })[gp.length >> 1]; if (z > md * 1.35 && z > H * 0.1 || (cl[cl.length - 1].x2 - cl[cl.length - 1].x) > H * 0.72) cl.pop(); }
    if (!cl.length) return Promise.resolve({ v: null, R: [], neg: neg });
    first = cl[0].x; last = cl[cl.length - 1].x2; var top = b.y2, bot = b.y;
    cl.forEach(function (c) { if (c.b - c.t > H * 0.55) { n += c.x2 - c.x > H * 1.02 ? 2 : 1; top = Math.min(top, c.t); bot = Math.max(bot, c.b); } });
    h = Math.max(12, bot - top + 1);
    // un 6 fino se lee a veces como 0: se mira la forma. El 0 está vacío por dentro; el 6, el 8 y el 9 tienen un trazo en medio
    var dg = cl.filter(function (c) { return c.b - c.t > H * 0.55; }), part = function (c, x0, x1, y0, y1) { var W0 = c.x2 - c.x + 1, H0 = c.b - c.t + 1, k = 0; for (var yy = Math.round(c.t + H0 * y0); yy < c.t + H0 * y1; yy++) for (var xx = Math.round(c.x + W0 * x0); xx <= c.x + W0 * x1; xx++) if (G.g[yy * G.w + xx] < 150) { k++; break; } return k > H0 * 0.03; };
    var shape = function (v) { var t = String(v); while (t.length < n) t = '0' + t; if (t.length !== n || dg.length !== n) return v; return +t.split('').map(function (q, i) { if (q !== '0' || !part(dg[i], 0.42, 0.58, 0.3, 0.7)) return q; var ur = part(dg[i], 0.8, 1, 0.24, 0.34), ll = part(dg[i], 0, 0.2, 0.62, 0.72); return ur && ll ? '8' : ll ? '6' : ur ? '9' : q; }).join(''); };
    var bl = 0, gr = 0, tot = 0; for (y = top; y <= bot; y++) for (x = first; x <= last; x++) if (G.g[y * G.w + x] < T) { tot++; bl += G.bl[y * G.w + x]; gr += G.gr[y * G.w + x]; }
    var votes = {}, add = function (s, w) { var c = null, d = String(s || '').replace(/\D/g, ''); if (d.length === n && n >= 3) c = shape(+d); else { c = money(s); w *= 0.4; } if (c != null) votes[c] = (votes[c] || 0) + w; };
    var m = String(raw || '').replace(/[€\s]/g, '').match(/\d[\d.,]*/); if (m) add(m[0], 0.9);
    return [46, 34, 60].reduce(function (p, k) {
      return p.then(function () { var c = crop(cv, first - 3, top - 5, last - first + 7, h + 11, k / h, 20); junk.push(c); return W.recognize(c); }).then(function (r) { add(r.data.text, 1); });
    }, Promise.resolve()).then(function () {
      var R = Object.keys(votes).map(Number).sort(function (a, c) { return votes[c] - votes[a]; });
      var comma = ci > 0;
      return { v: R.length ? R[0] : null, R: R, comma: comma, n: n, neg: neg, inc: !neg && (bl > tot * 0.5 || gr > tot * 0.5), weak: R.length !== 1 && !(votes[R[0]] >= 2.5) };
    });
  }

  /* ---------- Las cuentas tienen que salir ----------
     Cada movimiento lleva debajo el saldo que queda: saldo de arriba − importe = saldo de abajo. Con eso se sabe el signo
     y se corrige una cifra mal leída. rows = [{ A: importe, B: saldo o null }] seguidos, el más nuevo primero. */
  function far(v, q) { // cuánto se aparta un valor de lo leído (0 = tal cual; cada cifra distinta, 1)
    if (!q) return 0; var s = String(Math.abs(v)), best = 4;
    q.R.forEach(function (c, i) { var t = String(c), d = 0, k; if (t.length < 3) t = ('00' + t).slice(-3); var u = s.length < 3 ? ('00' + s).slice(-3) : s; if (t.length !== u.length) d = 3; else for (k = 0; k < t.length; k++) if (t[k] !== u[k]) d++; d += i ? 0.4 : 0; if (d < best) best = d; });
    return best;
  }
  function solve(rows) {
    var n = rows.length, P = rows.map(function (r) { return r.B ? r.B.R.slice() : []; }), i, k;
    var put = function (i, v) { if (v >= 0 && P[i].indexOf(v) < 0 && P[i].length < 60) P[i].push(v); };
    for (k = 0; k < 2; k++) for (i = 0; i < n - 1; i++) rows[i].A.R.forEach(function (c) { P[i].slice(0, 12).forEach(function (b) { put(i + 1, b - c); put(i + 1, b + c); }); P[i + 1].slice(0, 12).forEach(function (b) { put(i, b + c); put(i, b - c); }); });
    var lk = function (i, a, b) { var d = a - b, A = rows[i].A; if (!d) return 9; return Math.min(3, far(d, A)) + ((d < 0) !== !!A.neg ? 2.5 : 0); };
    var D = [], U = [];
    P.forEach(function (L, i) {
      D[i] = L.map(function (v, a) { var own = rows[i].B ? far(v, rows[i].B) : 0.1; if (!i) return own; var best = 1e9; P[i - 1].forEach(function (u, j) { var c = D[i - 1][j] + lk(i - 1, u, v); if (c < best) { best = c; (U[i] = U[i] || [])[a] = j; } }); return best + own; });
    });
    var bal = [], a = -1; if (P[n - 1] && P[n - 1].length) { D[n - 1].forEach(function (c, j) { if (a < 0 || c < D[n - 1][a]) a = j; }); for (i = n - 1; i >= 0; i--) { bal[i] = P[i][a]; a = U[i] ? U[i][a] : a; } }
    return rows.map(function (r, i) {
      var A = r.A, o = { c: A.v, inc: !A.neg, bal: bal[i] == null ? null : bal[i], doubt: A.weak || A.v == null || A.R.length > 1 }, l;
      if (i < n - 1 && bal[i] != null && bal[i + 1] != null) { // hay saldo arriba y abajo: el importe sale de la resta
        l = lk(i, bal[i], bal[i + 1]);
        if (l < 2) { o.c = Math.abs(bal[i] - bal[i + 1]); o.inc = bal[i] > bal[i + 1]; o.doubt = l > 0.7 && (i === 0 || i === n - 2); o.sure = !o.doubt; } else o.doubt = true;
      }
      if (r.B && bal[i] != null && far(bal[i], r.B) > 1.5) o.doubt = true;
      return o;
    });
  }

  /* ---------- Pantallas del banco (formato BBVA) ----------
     · Lista: tarjetas con nombre, importe y, debajo, el saldo que queda; al pie, la categoría del banco.
     · Retenciones: el total arriba y una tarjeta por cada pago retenido.
     · Cuenta y Apartados: saldos (lo que TIENE que haber), nunca movimientos.
     Devuelve null si no es ninguna de ellas. */
  function bank(W, cv, G, TX, today, junk) {
    var H = G.h, w = G.w, mid = function (l) { return (l.y + l.y2) / 2; }, val = /\d[\d.,\s]*[.,]?\d{2}/;
    var head = TX.filter(function (l) { return l.y > H * 0.07 && l.y < H * 0.13; }).map(function (l) { return norm(l.t); }).join(' ');
    var lt = TX.filter(function (l) { return /ultimos movimientos/.test(norm(l.t)); })[0], hold = /\bretenciones\b/.test(head), apart = /\bapartados\b/.test(head);
    var disp = TX.some(function (l) { return /saldo (disponible|actual)|total en tus \d* ?apartados/.test(norm(l.t)); });
    if (!lt && !hold && !apart && !disp) return Promise.resolve(null);
    // columna de la derecha: margen común y alto de cada renglón
    var R = rightLines(G).filter(function (l) { return l.y > H * 0.13 && l.h > 24 && l.h < 75 && l.x2 < w * 0.97; }), cnt = {}, mr = 0;
    TX.forEach(function (l) { if (l.x > w * 0.55 && /€/.test(l.t) && RX_AM.test(l.t.replace(/\s/g, ''))) { var k = Math.round(l.x2 / 6); cnt[k] = (cnt[k] || 0) + 1; } });
    R.forEach(function (l) { var k = Math.round(l.x2 / 6); cnt[k] = (cnt[k] || 0) + 1; });
    Object.keys(cnt).forEach(function (k) { if (!mr || cnt[k] > cnt[Math.round(mr / 6)]) mr = k * 6; });
    var rows = [], x0 = Math.floor(w * 0.55), x1 = Math.min(w - 1, mr + 8), st = -1, y, x;
    for (y = Math.floor(H * 0.13); y <= H; y++) { // renglones de esa columna, sin lo que haya más a la derecha
      var on = false; if (y < H) for (x = Math.floor(w * 0.72); x <= x1; x++) if (G.g[y * w + x] < 130) { on = true; break; }
      if (on && st < 0) st = y; if (!on && st >= 0) { if (y - st > 12) rows.push({ y: st, y2: y - 1 }); st = -1; }
    }
    rows = rows.map(function (l) { // de derecha a izquierda, hasta un hueco ancho
      var h = l.y2 - l.y + 1, a = -1, z = -1, gap = 0; for (x = x1; x >= x0; x--) { var d = false; for (y = l.y; y <= l.y2; y++) if (G.g[y * w + x] < 130) { d = true; break; } if (d) { if (z < 0) z = x; a = x; gap = 0; } else if (z >= 0 && ++gap > h * 0.85) break; }
      return { x: a, x2: z, y: l.y, y2: l.y2, h: h, cy: (l.y + l.y2) / 2 };
    }).filter(function (l) { return l.x2 > mr - w * 0.02 && l.x2 - l.x > l.h * 1.3 && l.h < 90; });
    var big = rows.map(function (l) { return l.h; }).sort(function (a, b) { return b - a; }), bh = 0, c;
    for (c = 0; c < big.length && !bh; c++) if (big.filter(function (h) { return Math.abs(h - big[c]) <= 4; }).length > 1) bh = big[c]; bh = bh || big[0] || 0;
    var listY = lt ? lt.y : hold ? 0 : H, A = [];
    rows.forEach(function (l, i) {
      if (l.y < listY || Math.abs(l.h - bh) > bh * 0.13) return; // cortado por el borde: saldrá en otra captura
      var u = rows[i + 1]; l.b = u && u.h < l.h * 0.87 && u.cy - l.cy < l.h * 2.7 ? u : null; A.push(l);
    });
    var raw = function (l) { var t = TX.filter(function (t) { return t.x2 > l.x && t.x < l.x2 && Math.abs(mid(t) - l.cy) < l.h * 0.5 && val.test(t.t); })[0]; return t ? t.t : ''; };
    if (!hold && !A.some(function (l) { return l.b; })) A = [];
    // una lista con fechas pero sin saldo debajo de cada importe es de otro formato: la lee el lector general
    var f0 = TX.filter(function (l) { var d = dateIn(l.t, today); return d && d.only; }).map(mid).sort(function (a, b) { return a - b; })[0];
    if (!hold && !A.length && f0 != null && rows.filter(function (l) { return l.cy > f0 && Math.abs(l.h - bh) <= bh * 0.13; }).length > 1) return Promise.resolve(null);
    if (hold) A = A.filter(function (l) { return !l.b; });
    var out = [], txt = function (l) { return clean(l.w.map(function (q) { return q.t; }).join(' ')); };
    // columna donde empieza el texto (a su izquierda van los iconos)
    var xs = {}, col = 0, bn = 0; TX.forEach(function (l) { if (!A.some(function (a) { return l.y > a.cy - bh && l.y < a.cy + bh * 5; })) return; var s = {}; l.w.forEach(function (q) { if (q.x < w * 0.35) s[Math.round(q.x / 8)] = 1; }); Object.keys(s).forEach(function (k) { xs[k] = (xs[k] || 0) + 1; }); });
    Object.keys(xs).forEach(function (k) { var v = xs[k] + (xs[+k + 1] || 0); if (v > bn) { bn = v; col = +k * 8; } });
    // fechas: renglones que solo dicen el día. La primera de una lista desplazada se queda pegada arriba y puede no ser la suya
    var F = TX.filter(function (l) { return l.x < w * 0.12; }).map(function (l) { var d = dateIn(l.t, today); return d && d.only ? { y: mid(l), d: d.d } : null; }).filter(Boolean).sort(function (a, b) { return a.y - b.y; });
    var stick = lt && lt.y < H * 0.25 && F[0] ? F[0] : null;
    A.forEach(function (l, i) {
      var top = l.cy - bh * 0.9, bot = A[i + 1] ? A[i + 1].cy - bh * 0.9 : H, L = TX.filter(function (t) { var m = mid(t); return m > top && m < bot && t.x < w * 0.6 && !F.some(function (f) { return Math.abs(f.y - m) < 8; }) && !F.some(function (f) { return f.y > l.cy && f.y < m; }); }).sort(function (a, b) { return a.y - b.y; });
      L = L.map(function (t) { var q = t.w.filter(function (q) { return q.x > col - 14; }); return { y: mid(t), x: q[0] ? q[0].x : 0, w: q, s: '' }; }).filter(function (t) { t.s = clean(t.w.map(function (q) { return q.t; }).join(' ')); return /[\p{L}\d]{2}|\d/u.test(t.s); });
      var kind = /^(pago con|recibid|enviad|compra|transferenc|recibo|adeudo|abono|ingreso|retirad|cargo|devoluc|traspaso|finaliza)/, name = [], sub = '', cat = '', ds = F.filter(function (f) { return f.y < l.cy; }).pop(), blue = function (t) { var n = 0, b = 0, X = Math.min(w - 1, t.x + 260); for (var yy = Math.round(t.y - 14); yy < t.y + 14; yy++) for (var xx = t.x; xx < X; xx++) if (G.g[yy * w + xx] < 130) { n++; b += G.bl[yy * w + xx]; } return n ? b / n : 0; };
      if (hold) {
        for (var k = 0; k < L.length && !/^finaliza|^indisponible/.test(norm(L[k].s)); k++) name.push(/^\s/.test(L[k].s) ? L[k].s : L[k].w.map(function (q) { return q.t; }).join(' '));
        name = clean(name.join('\n').replace(/[-‐]\n/g, '').replace(/\n/g, ' ').replace(/^pago con tarjeta en\s+/i, ''));
        if (/^retencion/.test(norm(name))) { l.total = 1; } name = name.charAt(0).toUpperCase() + name.slice(1);
      } else {
        L.forEach(function (t, k) {
          if (/^fraccionable|^fraccionad/.test(norm(t.s))) return;
          if (t.x > col + w * 0.055) { cat = t.s; return; } // la categoría va más adentro, tras su icono
          if (!k || (!sub && !kind.test(norm(t.s)) && blue(t) > 0.5 && blue(L[0]) > 0.5) || (!sub && k === 1 && !kind.test(norm(t.s)) && L[k + 1] && kind.test(norm(L[k + 1].s)) && L[k + 1].x < col + w * 0.055)) name.push(t.s); else if (!sub) sub = t.s; else if (!cat && t.y - l.cy > bh * 3) cat = t.s;
        });
        name = name.join(' ');
      }
      out.push({ l: l, name: name, sub: sub, bcat: cat, date: ds ? ds.d : '', soft: !!(stick && ds === stick) && (i > 0 && out[0].soft || !i && Math.abs(l.cy - ds.y - w * 0.129) > w * 0.012) });
    });
    var up = lt ? lt.y : hold && out[0] ? out[0].l.y - 10 : H;
    return out.reduce(function (p, o) {
      return p.then(function () { return num(W, cv, G, o.l, raw(o.l), junk); }).then(function (q) { o.A = q; return o.l.b ? num(W, cv, G, o.l.b, raw(o.l.b), junk) : null; }).then(function (q) { o.B = q; });
    }, W.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789,.' })).then(function () { return balances(W, cv, G, TX, junk, up); }).then(function (BL) {
      var bals = BL.filter(function (b) { return !/^cuentas? personales/.test(norm(b.name)); }).map(function (b) { return { name: b.name, c: b.neg ? -b.c : b.c, doubt: b.doubt }; }), R2;
      if (hold) {
        var tt = bals.filter(function (b) { return /^retencion/.test(norm(b.name)); })[0], sum = 0; out = out.filter(function (o) { return !o.l.total; });
        R2 = out.map(function (o) { sum += o.A.v || 0; return { c: o.A.v, inc: false, pend: true, neg: false, name: o.name, sub: '', bcat: '', date: o.date, doubt: o.A.weak || o.A.v == null, bal: null }; });
        // el total de arriba confirma los importes, o arregla el único que no se lea bien
        if (tt && !tt.doubt) { var bad = R2.filter(function (r) { return r.doubt; }); if (sum === tt.c) bad.forEach(function (r) { r.doubt = false; }); else if (bad.length === 1 && tt.c - sum + (bad[0].c || 0) > 0) { bad[0].c = tt.c - sum + (bad[0].c || 0); bad[0].doubt = false; } else if (sum < tt.c) R2.more = tt.c - sum; }
        return { kind: 'pend', rows: R2, bals: bals, more: R2.more || 0 };
      }
      var S = solve(out); R2 = out.map(function (o, i) { var s = S[i]; return { c: s.c, inc: s.inc, neg: !s.inc, pend: false, name: o.name, sub: o.sub, bcat: o.bcat, date: o.date, soft: o.soft, bal: s.bal, sure: !!s.sure, doubt: s.doubt, cut: i === out.length - 1 && !o.sub }; });
      if (!R2.length && !bals.length) return null;
      return { kind: R2.length ? 'mov' : 'saldos', rows: R2, bals: bals, apart: apart };
    });
  }

  function balances(W, cv, G, T, junk, below) { // below: solo lo que está por encima de esa altura
    T = T.filter(function (l) { return l.y < (below || G.h); });
    // importes que la primera lectura se ha dejado: están pegados al borde derecho
    rightLines(G).forEach(function (l) { if (l.y > G.h * 0.13 && l.y < (below || G.h) && l.h > 24 && l.h < 70 && l.x2 - l.x > l.h * 2 && l.x2 > G.w * 0.86 && l.x2 < G.w * 0.97 && !T.some(function (x) { return x.x2 > l.x && x.x < l.x2 && Math.abs((x.y + x.y2) / 2 - l.cy) < l.h; })) T.push({ t: '0,00', x: l.x, x2: l.x2, y: l.y, y2: l.y2, w: [], ext: 1 }); });
    var am = T.filter(function (l) { return RX_AM.test(l.t.replace(/(\d)\s+(?=[.,\d])/g, '$1')) && l.y > G.h * 0.05; }), out = [];
    return W.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789,.-+€' }).then(function () {
      return am.reduce(function (p, l) {
        return p.then(function () {
          var pre = l.t.replace(/[-−–+]?\s*\d[\d.,\s]*[.,]\s*\d{2}.*$/, '').trim(), h = l.y2 - l.y, cy = (l.y + l.y2) / 2, name = /\p{L}{3}/u.test(pre) ? pre : '';
          if (!name) { // a la izquierda en el mismo renglón; si no, justo encima; si no, justo debajo
            var N = T.filter(function (x) { return x !== l && am.indexOf(x) < 0 && /\p{L}{3}/u.test(x.t); });
            var lf = N.filter(function (x) { return x.x2 <= l.x + 6 && Math.abs((x.y + x.y2) / 2 - cy) < h * 0.95; }).sort(function (a, b) { return b.x - a.x || a.y - b.y; });
            if (lf.length) { var lx = lf[0]; lf.forEach(function (x) { if (Math.abs(x.x - lx.x) < 30 && x.y < lx.y) lx = x; }); name = lx.t; }
            var ov = function (x) { return x.x < l.x2 && x.x2 > l.x || Math.abs(x.x - l.x) < 40; };
            // el nombre puede ir encima o debajo: vale el más pegado
            if (!name) {
              var up = N.filter(function (x) { return ov(x) && x.y2 <= l.y + 6 && l.y - x.y2 < h * 2.2; }).sort(function (a, b) { return b.y - a.y; })[0], dn = N.filter(function (x) { return ov(x) && x.y >= l.y2 - 6 && x.y - l.y2 < h * 1.7; }).sort(function (a, b) { return a.y - b.y; })[0];
              if (dn && (!up || dn.y - l.y2 < l.y - up.y2 || /\btotal en\b/.test(norm(dn.t)))) name = dn.t; else if (up) name = up.t;
            }
          }
          if (!name) return;
          var x0 = l.x; if (/\p{L}{3}/u.test(pre)) return out.push({ name: clean(name), c: money(l.t.slice(pre.length)), y: cy, h: h, neg: /[-−–]\s*\d/.test(l.t), doubt: true });
return num(W, cv, G, { x: x0, x2: Math.max(l.x2, x0 + 20), y: l.y, y2: l.y2 }, l.t, junk).then(function (q) { if (q.v != null && (q.comma || !l.ext)) out.push({ name: clean(name), c: q.v, y: cy, h: h, neg: q.neg, doubt: q.weak }); });
          return W.recognize(A).then(function (r) { var a = r.data.text.trim(); return W.recognize(B).then(function (q) { var c = money(a), d = money(q.data.text); out.push({ name: clean(name), c: c == null ? d : c, y: cy, h: h, neg: /^\s*[-−–]/.test(l.t) || /^-/.test(a), doubt: c !== d }); }); });
        });
      }, Promise.resolve());
    }).then(function () { return out.filter(function (b) { return b.c != null && b.name; }); });
  }

  /* Varias capturas de una vez. tell(texto) va contando. → [{ kind: 'mov' | 'pend' | 'saldos', rows, bals }] */
  function readAll(files, today, tell) {
    var W; tell = tell || function () {}; tell('Preparando el lector (la primera vez tarda más)…');
    return engine().then(function (w) {
      W = w; var out = [];
      return files.reduce(function (p, f, i) { return p.then(function () { tell(files.length > 1 ? 'Leyendo la captura ' + (i + 1) + ' de ' + files.length + '…' : 'Leyendo la captura…'); return one(W, f, today); }).then(function (r) { out.push(r); }); }, Promise.resolve()).then(function () { return out; });
    }).then(function (r) { W.terminate(); return r; }, function (e) { if (W) W.terminate(); throw e; });
  }
  function read(file, today, tell) { return readAll([file], today, tell).then(function (r) { return r[0].rows; }); }
  function one(W, file, today) {
    var cv, junk = [], G, L, TX, BL, title = '', neg = false, wipe = function () { junk.concat(cv || []).forEach(function (c) { c.width = c.height = 0; }); if (G) { G.g.fill(0); G = null; } };
    return draw(file).then(function (c) {
      cv = c; G = ink(c); L = rightLines(G);
      return sparse(W, cv, G, junk);
    }).then(function (t) {
      TX = t; return bank(W, cv, G, TX, today, junk).then(function (K) { if (K) { K.done = true; throw K; } return balances(W, cv, G, TX, junk); });
    }).then(function (b) { BL = b; return W.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789,.-+€' }); }).then(function () {
      return L.reduce(function (p, l) {
        return p.then(function () {
          // dos lecturas a distinto tamaño: si no coinciden, el importe se marca para revisar
          var A = crop(cv, l.x - 4, l.y - 4, l.x2 - l.x + 9, l.h + 8, 46 / l.h, 22), B = crop(cv, l.x - 4, l.y - 4, l.x2 - l.x + 9, l.h + 8, 33 / l.h, 16); junk.push(A, B);
          return W.recognize(A).then(function (r) { l.t = r.data.text.trim(); l.c = money(l.t); return W.recognize(B); }).then(function (r) { var c = money(r.data.text); l.t2 = r.data.text.trim(); l.doubt = c !== l.c; if (l.c == null) l.c = c; });
        });
      }, Promise.resolve());
    }).then(function () {
      var ok = L.filter(function (l) { return l.c != null; }); if (!ok.length) return [];
      var med = function (a) { a = a.slice().sort(function (x, y) { return x - y; }); return a[a.length >> 1]; }, mh = med(ok.map(function (l) { return l.h; })), mr = med(ok.map(function (l) { return l.x2; }));
      var A = L.filter(function (l) {
        if (l.c != null) return l.h < mh * 1.55 && Math.abs(l.x2 - mr) < G.w * 0.09;
        return Math.abs(l.x2 - mr) < G.w * 0.02 && l.h < mh * 1.4 && l.h > mh * 0.7 && l.y > G.h * 0.09 && (l.t.replace(/\D/g, '').length >= 2 || /€/.test(l.t));
      });
      // el saldo o la fecha en pequeño debajo del importe no es otro movimiento
      A = A.filter(function (l, i) { var u = A[i - 1]; return !(u && l.cy - u.cy < mh * 2.3 && (l.h < u.h * 0.93 || l.dark < u.dark * 0.8 || l.c == null)); });
      // tercera lectura, la de la imagen entera: si dice otra cifra, también se marca
      A.forEach(function (l) {
        TX.forEach(function (x) { if (Math.abs((x.y + x.y2) / 2 - l.cy) > mh * 0.6 || x.x2 < l.x2 - mh * 2) return; var m = x.t.replace(/\s+(?=[.,\d])/g, '').match(/\d[\d.,]*[.,]\d{2}(?!\d)/g), c = m && money(m[m.length - 1]); if (c != null && c !== l.c) l.doubt = true; });
      });
      A.forEach(function (l, i) { l.top = i ? (A[i - 1].cy + l.cy) / 2 : l.cy - mh * 3; l.bot = i < A.length - 1 ? (A[i + 1].cy + l.cy) / 2 : l.cy + mh * 3; });
      var xr = Math.min.apply(null, A.map(function (l) { return l.x; })) - 8;
      return W.setParameters({ tessedit_pageseg_mode: '6', tessedit_char_whitelist: '', preserve_interword_spaces: '0' }).then(function () {
        // cada movimiento por separado, para que los iconos y las líneas no mezclen renglones
        return A.reduce(function (p, l, i) {
          return p.then(function () {
            var y0 = Math.max(0, Math.round(i ? l.top - mh * 0.2 : l.cy - Math.max(mh * 7, 200))), y1 = Math.min(G.h, Math.round(l.bot + mh * 0.2)), rx = Math.max(xr, Math.min(l.x - 8, G.w * 0.8));
            var C = crop(cv, 0, y0, rx, y1 - y0, 1, 10); junk.push(C);
            return W.recognize(C, {}, { text: false, blocks: true }).then(function (r) {
              l.L = [];
              (r.data.blocks || []).forEach(function (b) { b.paragraphs.forEach(function (q) { q.lines.forEach(function (n) {
                var ws = n.words.filter(function (w) { return w.confidence > 35 && /[\p{L}\d]/u.test(w.text) && w.bbox.y1 - w.bbox.y0 < mh * 2.1; });
                if (ws.length) l.L.push({ y: (n.bbox.y0 + n.bbox.y1) / 2 - 10 + y0, ws: ws.map(function (w) { return { t: w.text, x: w.bbox.x0, x2: w.bbox.x1 }; }) });
              }); }); });
              l.L.sort(function (a, b) { return a.y - b.y; });
            });
          });
        }, Promise.resolve());
      }).then(function () {
        // dónde empieza el texto: columna que más se repite; lo que queda a su izquierda son iconos
        var xs = {}, col = 0, bn = 0; A.forEach(function (l) { var seen = {}; l.L.forEach(function (n) { n.ws.forEach(function (w, wi) { if (w.x < G.w * 0.4 && !(wi && w.x - n.ws[wi - 1].x2 < mh * 0.9)) seen[Math.round(w.x / 14)] = 1; }); }); Object.keys(seen).forEach(function (k) { xs[k] = (xs[k] || 0) + 1; }); });
        Object.keys(xs).forEach(function (k) { var n = xs[k] + (xs[+k + 1] || 0); if (n > bn) { bn = n; col = +k * 14; } });
        var icons = bn >= Math.max(2, A.length * 0.6), cur = '', sec = '';
        // título de sección encima de cada movimiento: «Pendientes», «Retenciones»… hasta la siguiente fecha o «Movimientos»
        var HD = TX.filter(function (x) { return x.t.length < 34 && !RX_AM.test(x.t) && x.x < G.w * 0.6; }).map(function (x) { var n = norm(x.t), d = dateIn(x.t, today); return { y: (x.y + x.y2) / 2, p: RX_PEND.test(n) && n.split(' ').length <= 4 ? 1 : (d && d.only) || /^(ultimos )?(movimientos|realizados|contabilizados|completados)/.test(n) ? -1 : 0 }; }).filter(function (x) { return x.p === 1 || x.p && !A.some(function (l) { return x.y > l.cy - mh * 0.9 && x.y < l.cy + mh * 1.9; }); }); // la fecha propia de un movimiento no cierra la sección
        return A.map(function (l) {
          var T = [], own = '';
          l.L.forEach(function (n) {
            var full = n.ws.map(function (w) { return w.t; }).join(' '), d = dateIn(full, today);
            if (d && d.only) { if (n.y < l.cy - mh * 0.9) cur = d.d; else if (n.y < l.bot - mh * 0.6 && Math.abs(n.y - l.cy) < mh * 1.9) own = d.d; return; }
            if (Math.abs(n.y - l.cy) > mh * 2.4) return;
            var t = n.ws.filter(function (w) { return !icons || w.x > col - 22; }).map(function (w) { return w.t; }).join(' ');
            if (d) own = d.d;
            t = clean(t); if (/\p{L}{2}/u.test(t) && !(HD.some(function (x) { return x.p === 1 && Math.abs(x.y - n.y) < mh * 0.6; }) && n.y < l.cy - mh * 1.1)) T.push(t);
          });
          var hd = HD.filter(function (x) { return x.y < l.cy - mh * 0.9; }).sort(function (a, b) { return b.y - a.y; })[0], pd = !!(hd && hd.p === 1) || RX_PEND.test(norm(T.join(' ')));
          if (/^[-−–]/.test(l.t) || /^-/.test(l.t2)) neg = true;
          return { pend: pd, neg: /^-/.test(l.t) || /^-/.test(l.t2), y: l.cy, c: l.c, inc: /^\+/.test(l.t) || /^\+/.test(l.t2) || l.green, name: T[0] || '', sub: T.slice(1).join(' · '), date: own || cur, doubt: l.doubt, bal: null, bcat: '' };
        });
      });
    }).then(function (R) {
      // qué clase de pantalla es
      var dated = R.filter(function (r) { return r.date; }).length, pend = R.filter(function (r) { return r.pend; }).length, acc = BL.filter(function (b) { return RX_CTA.test(norm(b.name)) || RX_SAL.test(norm(b.name)); }).length;
      var sg = R.some(function (r) { return r.neg || r.inc; }), kind = pend && pend >= R.length * 0.6 ? 'pend' : dated || sg || pend ? 'mov' : acc || BL.length ? 'saldos' : 'mov';
      if (kind !== 'saldos') BL = BL.filter(function (b) { return RX_SAL.test(norm(b.name)) && !/retenid|pendiente/.test(norm(b.name)); });
      if (kind === 'saldos') R = [];
      else R = R.filter(function (r) { return !BL.some(function (b) { return Math.abs(b.y - r.y) < b.h * 0.7; }); });
      return { kind: kind, rows: R, bals: BL.map(function (b) { return { name: b.name, c: b.neg ? -b.c : b.c, doubt: b.doubt }; }) };
    }).then(function (r) { wipe(); return r; }, function (e) { wipe(); if (e && e.done) return e; throw e; });
  }
  root.Cap = { read: read, solve: solve, readAll: readAll, dateIn: dateIn, clean: clean, norm: norm, money: money };
})(self);
