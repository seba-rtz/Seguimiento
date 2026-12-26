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
    var g = new Uint8Array(c.width * c.height), gr = new Uint8Array(c.width * c.height);
    for (i = 0; i < p.length; i += 4) {
      var r = p[i], gg = p[i + 1], b = p[i + 2], v = Math.min(255, Math.max(Math.abs(r - bg[0]), Math.abs(gg - bg[1]), Math.abs(b - bg[2])) * 1.45);
      if (gg > r * 1.25 && gg > b * 1.08 && gg - r > 35) gr[i >> 2] = 1;
      g[i >> 2] = 255 - v; p[i] = p[i + 1] = p[i + 2] = 255 - v; p[i + 3] = 255;
    }
    x.putImageData(I, 0, 0);
    return { g: g, gr: gr, w: c.width, h: c.height };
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
        var cur = null; ws.forEach(function (w) { var h = w.bbox.y1 - w.bbox.y0; if (cur && w.bbox.x0 - cur.x2 < Math.max(h, cur.y2 - cur.y) * 1.3) { cur.t += ' ' + w.text; cur.x2 = w.bbox.x1; cur.y = Math.min(cur.y, w.bbox.y0); cur.y2 = Math.max(cur.y2, w.bbox.y1); } else L.push(cur = { t: w.text, x: w.bbox.x0, x2: w.bbox.x1, y: w.bbox.y0, y2: w.bbox.y1 }); });
      }); }); });
      return L;
    });
  }
  function balances(W, cv, G, T, junk) {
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
            if (!name) { var up = N.filter(function (x) { return ov(x) && x.y2 <= l.y + 6 && l.y - x.y2 < h * 2.2; }).sort(function (a, b) { return b.y - a.y; })[0]; if (up) name = up.t; }
            if (!name) { var dn = N.filter(function (x) { return ov(x) && x.y >= l.y2 - 6 && x.y - l.y2 < h * 1.4; }).sort(function (a, b) { return a.y - b.y; })[0]; if (dn) name = dn.t; }
          }
          if (!name) return;
          var x0 = l.x; if (/\p{L}{3}/u.test(pre)) return out.push({ name: clean(name), c: money(l.t.slice(pre.length)), y: cy, h: h, neg: /[-−–]\s*\d/.test(l.t), doubt: true });
          var A = crop(cv, x0 - 8, l.y - 6, l.x2 - x0 + 16, h + 12, 46 / h, 22), B = crop(cv, x0 - 8, l.y - 6, l.x2 - x0 + 16, h + 12, 33 / h, 16); junk.push(A, B);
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
      TX = t; return balances(W, cv, G, TX, junk);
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
          return { pend: pd, neg: /^-/.test(l.t) || /^-/.test(l.t2), y: l.cy, c: l.c, inc: /^\+/.test(l.t) || /^\+/.test(l.t2) || l.green, name: T[0] || '', sub: T.slice(1).join(' · '), date: own || cur, doubt: l.doubt };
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
    }).then(function (r) { wipe(); return r; }, function (e) { wipe(); throw e; });
  }
  root.Cap = { read: read, readAll: readAll, dateIn: dateIn, clean: clean, norm: norm, money: money };
})(self);
