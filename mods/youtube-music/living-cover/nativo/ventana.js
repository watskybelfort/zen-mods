// Zen Caratula — la tarjeta de medios de Zen con la portada de lo que suena.
//
// Lo carga el cargador nativo en cada ventana del navegador, dentro de su ambito.
//
//   Tarjetas   empareja cada .zen-media-card con su mediaController
//   Portada    la imagen, el fondo difuminado y el color, todo calculado una vez
//   Vestir     tarjeta, halo y ecualizador, cada uno con su interruptor
//   Volumen    la rueda sobre la tarjeta (o Alt + rueda sobre la pestana)
//   Prioridad  YouTube Music delante de todo, tambien el que suena en su app web
//
// EL UNICO ENGANCHE CON ZEN es envolver gZenMediaController.activateMediaControls: las
// tarjetas son privadas (#cards) y es el sitio por el que pasan todas las nuevas. Si
// Zen lo renombra, el mod lo dice en la consola y la tarjeta se queda como la de Zen.
//
// EL CSS MANDA. Si el Zen Mod esta apagado (o aun no cargo) no hay --cv-activo en la
// raiz, y sin el esto no pone nada: capas sin estilo serian cajas sueltas.

'use strict';

(() => {
  if (window.__zenCaratula) window.__zenCaratula.fin();

  const SV = (typeof Services !== 'undefined' && Services)
    ? Services
    : ChromeUtils.importESModule('resource://gre/modules/Services.sys.mjs').Services;
  const D = document;
  const HTML = 'http://www.w3.org/1999/xhtml';
  const SVG = 'http://www.w3.org/2000/svg';

  // <puro>
  // La luz de un color segun WCAG, y su contraste con el texto blanco.
  const lineal = (c) => { const x = c / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  const aSrgb = (x) => 255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);
  const luz = (r, g, b) => 0.2126 * lineal(r) + 0.7152 * lineal(g) + 0.0722 * lineal(b);

  // El fondo: la portada muy difuminada y oscurecida LO QUE PIDA CADA PORTADA. Con un
  // velo fijo, una blanca dejaba el titulo a 2,9:1. Aqui ningun punto pasa de una luz de
  // 0,085, que da 5:1 o mas incluso al artista y a los tiempos, que van al 78 %.
  const LUZ_MIN = 0.045;
  const LUZ_MAX = 0.085;
  const fondoLegible = (p, n) => {
    let a = new Float64Array(n * n * 3);
    for (let i = 0; i < n * n; i++) for (let c = 0; c < 3; c++) a[i * 3 + c] = p[i * 4 + c];
    // Tres pasadas de caja en cada eje: indistinguible de una gaussiana y sin rejilla.
    const radio = Math.max(1, Math.round(n / 6));
    const pasada = (de, paso, salto) => {
      const s = new Float64Array(de.length);
      for (let f = 0; f < n; f++) for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) {
        let t = 0;
        for (let k = -radio; k <= radio; k++) t += de[(f * salto + Math.min(n - 1, Math.max(0, i + k)) * paso) * 3 + c];
        s[(f * salto + i * paso) * 3 + c] = t / (2 * radio + 1);
      }
      return s;
    };
    for (let v = 0; v < 3; v++) a = pasada(pasada(a, 1, n), n, 1);
    const fin = new Uint8ClampedArray(n * n * 4);
    for (let i = 0; i < n * n; i++) {
      let [r, g, b] = [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]];
      // El difuminado apaga el color: se le devuelve un 35 %.
      const gris = (r + g + b) / 3;
      [r, g, b] = [r, g, b].map((x) => Math.min(255, Math.max(0, gris + (x - gris) * 1.35)));
      const l = luz(r, g, b);
      const max = LUZ_MIN + (LUZ_MAX - LUZ_MIN) * l; // lo claro sigue siendo lo mas claro
      if (l > max) [r, g, b] = [r, g, b].map((x) => aSrgb(lineal(x) * max / l));
      // Un negro puro parece un agujero: se levanta apenas hacia el grafito.
      const suelo = Math.max(0, 1 - l / 0.012);
      fin.set([r + 20 * suelo, g + 20 * suelo, b + 24 * suelo, 255], i * 4);
    }
    return fin;
  };

  // El color de la portada: el punto mas vivo. Si es en blanco y negro, un blanco suave.
  const acento = (p) => {
    let mejor = null;
    let nota = 0;
    for (let i = 0; i < p.length; i += 4) {
      const max = Math.max(p[i], p[i + 1], p[i + 2]);
      const croma = max - Math.min(p[i], p[i + 1], p[i + 2]);
      const n = croma * (max / 255 + 0.3);
      if (croma > 28 && n > nota) { nota = n; mejor = [p[i], p[i + 1], p[i + 2]]; }
    }
    return mejor || [232, 232, 238];
  };

  // Que imagen se usa. Solo http(s): una blob: o data: de la pagina la tendria que abrir
  // el proceso padre, y no merece la pena. A las de Google se les pide un buen tamano.
  const elegirArte = (arte) => {
    const lado = (a) => parseInt(String(a.sizes || ''), 10) || 0;
    const lista = [...(arte || [])].filter((a) => a && /^https?:\/\//i.test(a.src || ''));
    if (!lista.length) return '';
    const s = lista.reduce((m, a) => (lado(a) >= lado(m) ? a : m)).src;
    return /^https:\/\/[^/]+\.(googleusercontent|ggpht)\.com\//.test(s) ? s.replace(/=w\d+-h\d+/, '=w544-h544') : s;
  };
  // La miniatura de un video de YouTube lleva su id. En un anuncio es el del anuncio,
  // mientras que el reproductor sigue diciendo el de la cancion que espera detras.
  const videoDeArte = (s) => (/^https:\/\/i\d*\.ytimg\.com\/vi(?:_webp)?\/([\w-]{11})\//.exec(s) || [])[1] || '';

  // La rueda, en pasos enteros. Un raton da lineas (una o tres por muesca, segun
  // Windows) y un trackpad pixeles sueltos, que se acumulan.
  const pasosDeRueda = (resto, modo, delta) => {
    if (!delta) return { pasos: 0, resto };
    if (resto && Math.sign(resto) !== Math.sign(delta)) resto = 0;
    if (modo !== 0 && Math.abs(delta) >= 1) return { pasos: -Math.sign(delta), resto: 0 };
    const t = resto + delta / (modo === 0 ? 40 : 1);
    const enteros = Math.trunc(t);
    return { pasos: enteros ? -enteros : 0, resto: t - enteros };
  };
  // </puro>

  // --- Ajustes -----------------------------------------------------------------------
  const RAMA = 'zen.caratula.';
  const encendido = (k) => { try { return SV.prefs.getBoolPref(RAMA + k, true); } catch (e) { return true; } };
  const tr = (en, es) => {
    let f = 'auto';
    try { f = SV.prefs.getStringPref('zen.mods.idioma', 'auto'); } catch (e) { /* auto */ }
    if (f !== 'es' && f !== 'en') { try { f = /^es\b/i.test(SV.locale.appLocaleAsBCP47) ? 'es' : 'en'; } catch (e) { f = 'en'; } }
    return f === 'es' ? es : en;
  };
  const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = (t, clase, ...hijos) => {
    const e = D.createElementNS(HTML, t);
    if (clase) e.className = clase;
    e.append(...hijos);
    return e;
  };

  const dejar = [];
  const vivos = new Map(); // tarjeta -> v
  let activo = false; // el CSS del mod esta puesto
  let acabado = false;

  // --- Hablar con la pagina ------------------------------------------------------------
  const MIO = SV.uuid.generateUUID().toString().slice(1, 9);
  const esperas = new Map();
  let nPedido = 0;
  const enviar = (wg, datos) => {
    // Solo al proceso de esa pestana; si no se encuentra, a todos (los demas lo ignoran).
    for (let i = 0; i < SV.ppmm.childCount; i++) {
      const p = SV.ppmm.getChildAt(i);
      if (p.osPid === wg.osPid) { p.sendAsyncMessage('zen-caratula:pedir', datos); return; }
    }
    SV.ppmm.broadcastAsyncMessage('zen-caratula:pedir', datos);
  };
  const pedir = (bc, tipo, extra) => new Promise((listo) => {
    const wg = bc && bc.currentWindowGlobal;
    if (!wg) { listo(null); return; }
    const id = `${MIO}:${++nPedido}`;
    const plazo = setTimeout(() => { esperas.delete(id); listo(null); }, 1200);
    esperas.set(id, (r) => { clearTimeout(plazo); esperas.delete(id); listo(r); });
    try { enviar(wg, { id, bc: bc.id, tipo, ...extra }); } catch (e) { esperas.get(id)(null); }
  });
  const alResponder = ({ data }) => { const f = data && esperas.get(data.id); if (f) f(data.r); };
  const alAnuncio = ({ data }) => {
    for (const v of vivos.values()) {
      if (v.browser.browsingContext && data && v.browser.browsingContext.id === data.bc) { v.enAnuncio = !!data.anuncio; mirar(v); }
    }
  };
  SV.ppmm.addMessageListener('zen-caratula:respuesta', alResponder);
  SV.ppmm.addMessageListener('zen-caratula:anuncio', alAnuncio);
  dejar.push(() => {
    SV.ppmm.removeMessageListener('zen-caratula:respuesta', alResponder);
    SV.ppmm.removeMessageListener('zen-caratula:anuncio', alAnuncio);
  });

  // --- La portada ------------------------------------------------------------------------
  // La decodifica un proceso de contenido (moz-remote-image:), nunca el padre.
  const remota = (u, n) => 'moz-remote-image://?' + new URLSearchParams({ url: u, width: n, height: n });
  const memo = new Map();
  const analizar = (src) => {
    if (memo.has(src)) return memo.get(src);
    const p = (async () => {
      const img = new Image();
      img.src = remota(src, 544);
      await img.decode();
      const l = Math.min(img.naturalWidth, img.naturalHeight); // las de YouTube vienen 16:9
      const leer = (n) => {
        const c = el('canvas');
        c.width = c.height = n;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.imageSmoothingQuality = 'high';
        x.drawImage(img, (img.naturalWidth - l) / 2, (img.naturalHeight - l) / 2, l, l, 0, 0, n, n);
        return { c, x, d: x.getImageData(0, 0, n, n) };
      };
      const N = 32;
      const g = leer(N);
      const color = acento(leer(12).d.data);
      g.d.data.set(fondoLegible(g.d.data, N));
      g.x.putImageData(g.d, 0, 0);
      return { url: img.src, fondo: g.c.toDataURL(), color: `oklch(from rgb(${color.map(Math.round)}) clamp(.76, l, .88) c h)` };
    })();
    memo.set(src, p);
    if (memo.size > 30) memo.delete(memo.keys().next().value);
    p.catch(() => memo.delete(src));
    return p;
  };

  // --- Tarjetas ---------------------------------------------------------------------------
  const esYtm = (b) => { try { return b.currentURI.host === 'music.youtube.com'; } catch (e) { return false; } };
  // La pestana de un navegador, aunque sea de otra ventana (la app de YouTube Music).
  const ventanaDe = (b) => b.documentGlobal || b.ownerGlobal;
  const tabDe = (b) => { const w = ventanaDe(b); return (w && w.gBrowser && w.gBrowser.getTabForBrowser(b)) || null; };
  const esYoutube = (v) => { try { return /(^|\.)youtube\.com$/.test(v.browser.currentURI.host); } catch (e) { return false; } };
  const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

  // Lee lo que suena y decide si hay portada nueva. Se puede llamar cuantas veces haga
  // falta: cada llamada anula a la anterior, asi que diez cambios seguidos acaban en uno.
  const mirar = async (v) => {
    const turno = ++v.turno;
    const sigue = () => !acabado && vivos.has(v.card) && v.turno === turno;
    // La pagina suele cambiar los datos en varios golpes; se espera a que se asienten.
    await dormir(v.datos ? 90 : 0);
    if (!sigue()) return;
    let src = '';
    try { src = elegirArte(v.ctl.getMetadata().artwork); } catch (e) { /* sin datos */ }
    if (src && src === v.src && !v.enAnuncio) return;

    if (esYoutube(v)) {
      // Un anuncio trae su propia imagen. No se pinta: se queda la anterior, o la tarjeta
      // de Zen si no habia. Si la miniatura es de otro video pero la pagina aun no dice que
      // es un anuncio, se le da un momento para que lo diga.
      for (let i = 0; i < 3; i++) {
        const r = await pedir(v.browser.browsingContext, 'anuncio');
        if (!sigue()) return;
        v.enAnuncio = !!(r && r.anuncio);
        if (v.enAnuncio) { v.srcAnuncio = src; return; }
        const suyo = videoDeArte(src);
        if (!r || !suyo || !r.video || suyo === r.video) break;
        await dormir(350);
        if (!sigue()) return;
      }
      // Acaba el anuncio y su imagen sigue ahi unos instantes, hasta que llega la cancion.
      if (src && src === v.srcAnuncio) return;
    }
    if (!src) {
      // Entre cancion y cancion hay un hueco sin imagen; si sigue vacio, es que no tiene.
      await dormir(700);
      if (sigue()) { v.src = ''; v.datos = null; vestir(v); }
      return;
    }
    let datos = null;
    try { datos = await analizar(src); } catch (e) { /* no se pudo leer: tarjeta de Zen */ }
    if (!sigue()) return;
    v.src = datos ? src : '';
    v.datos = datos;
    v.desde = ++reloj;
    vestir(v, true);
  };
  let reloj = 0;

  // Fundido: la capa nueva entra encima y al acabar se lleva a las de debajo.
  const capa = (padre, clave, css) => {
    if (padre.lastElementChild && padre.lastElementChild.dataset.clave === clave) return;
    const n = el('div');
    n.dataset.clave = clave;
    n.style.cssText = css;
    const primera = !padre.childElementCount;
    padre.append(n);
    const limpiar = () => { while (n.parentNode === padre && padre.firstElementChild !== n) padre.firstElementChild.remove(); };
    if (primera || quieto()) { limpiar(); return; }
    n.animate({ opacity: [0, 1] }, { duration: 700, easing: 'ease-out' }).finished.then(limpiar, () => {});
  };

  const vestir = (v, nueva) => {
    vestirTarjeta(v);
    vestirPestana(v, nueva);
    vestirHalo();
  };

  const vestirTarjeta = (v) => {
    const { card, datos } = v;
    if (!activo || !datos || !encendido('portada')) {
      if (v.fondo) { v.fondo.remove(); v.grande.remove(); v.fondo = v.grande = null; }
      card.removeAttribute('cv');
      card.style.removeProperty('--cv-portada');
      card.style.removeProperty('--cv-color');
      return;
    }
    if (!v.fondo) {
      v.fondo = el('div', 'cv-fondo');
      v.grande = el('div', 'cv-grande', el('div', 'cv-foto'));
      card.prepend(v.fondo);
      card.querySelector('.zen-media-main-vbox').prepend(v.grande);
    }
    card.setAttribute('cv', '');
    card.style.setProperty('--cv-portada', `url("${datos.url}")`);
    card.style.setProperty('--cv-color', datos.color);
    capa(v.fondo, datos.url, `background-image:url("${datos.fondo}")`);
    capa(v.grande.firstElementChild, datos.url, `background-image:url("${datos.url}")`);
  };

  // Tres barritas en el sitio del altavoz de Zen. Laten unos 6 s al empezar la cancion y se
  // quedan quietas: en bucle, sin GPU, costaban dos tercios de un nucleo.
  const BARRAS = [[0.45, 0.95, 0.3, 0.8, 0.45], [0.9, 0.35, 1, 0.5, 0.9], [0.6, 1, 0.45, 0.85, 0.6]];
  const vestirPestana = (v, nueva) => {
    const tab = gBrowser.getTabForBrowser(v.browser);
    const boton = tab && tab.querySelector('.tab-audio-button');
    const va = activo && v.datos && v.ctl.isPlaying && boton && !tab.hasAttribute('muted') && encendido('ecualizador');
    if (!va) {
      if (v.eq) { v.eq.remove(); v.eq = null; }
      return;
    }
    const estrena = !v.eq;
    if (!v.eq) v.eq = el('div', 'cv-eq', el('i'), el('i'), el('i'));
    if (v.eq.nextElementSibling !== boton) boton.before(v.eq);
    v.eq.style.setProperty('--cv-color', v.datos.color);
    if (!(estrena || nueva) || quieto()) return;
    [...v.eq.children].forEach((b, i) => {
      b.getAnimations().forEach((a) => a.cancel());
      b.animate({ transform: BARRAS[i].map((y) => `scaleY(${y})`) }, { duration: [1000, 1200, 860][i], iterations: [6, 5, 7][i], easing: 'ease-in-out' });
    });
  };

  let halo = null;
  const vestirHalo = () => {
    let v = null;
    if (activo && encendido('halo')) {
      for (const x of vivos.values()) if (x.datos && !x.cede && x.ctl.isPlaying && (!v || x.desde > v.desde)) v = x;
    }
    if (!v) {
      if (!halo) return;
      const h = halo;
      halo = null;
      h.removeAttribute('vivo'); // se va con su transicion y luego se quita
      setTimeout(() => h.remove(), acabado || !activo || quieto() ? 0 : 1300);
      return;
    }
    if (!halo) {
      halo = el('div');
      halo.id = 'cv-halo';
      D.getElementById('navigator-toolbox').prepend(halo);
      halo.getBoundingClientRect(); // para que la primera aparicion tambien se funda
    }
    capa(halo, v.datos.url, `--cv-color:${v.datos.color}`);
    halo.setAttribute('vivo', '');
  };

  const adoptar = (card, ctl, browser) => {
    if (vivos.has(card)) return;
    const v = { card, ctl, browser, turno: 0, src: '', srcAnuncio: '', datos: null, enAnuncio: false, desde: 0, fondo: null, grande: null, eq: null };
    const alDato = () => mirar(v);
    const alEstado = () => { vestirPestana(v); vestirHalo(); };
    ctl.addEventListener('metadatachange', alDato);
    ctl.addEventListener('playbackstatechange', alEstado);
    v.quitar = () => {
      ctl.removeEventListener('metadatachange', alDato);
      ctl.removeEventListener('playbackstatechange', alEstado);
      vivos.delete(card);
      v.datos = null;
      vestir(v);
      ordenar();
    };
    vivos.set(card, v);
    ordenar();
    mirar(v);
  };

  // --- YouTube Music manda ------------------------------------------------------------------
  // Mientras tenga tarjeta, las de las demas webs se apartan. Zen cuenta y apila las que
  // no estan `hidden`, asi que a la apartada se le tapa esa propiedad: para Zen esta
  // oculta, y lo que Zen le vaya pidiendo se guarda para cuando vuelva.
  const ceder = (v, si) => {
    if (!!v.cede === si) return false;
    const c = v.card;
    v.cede = si;
    if (si) {
      v.oculta = c.hidden;
      c.hidden = true;
      Object.defineProperty(c, 'hidden', { configurable: true, get: () => true, set: (x) => { v.oculta = !!x; } });
    } else {
      delete c.hidden;
      // Lo mismo que mira Zen: la pestana que se tiene delante no necesita tarjeta.
      c.hidden = v.oculta || gBrowser.selectedBrowser === v.browser || v.ctl.isBeingUsedInPIPModeOrFullscreen;
    }
    return true;
  };
  const ordenar = () => {
    const lista = [...vivos.values()];
    const manda = !acabado && activo && encendido('prioridad') && lista.some((v) => esYtm(v.browser));
    const hubo = lista.map((v) => ceder(v, manda && !esYtm(v.browser))).includes(true);
    if (!hubo) return;
    try { gZenMediaController.onCardVisibilityChanged(); } catch (e) { console.warn('[caratula] ' + e); }
    vestirHalo();
  };

  // Zen solo hace tarjetas de las pestanas de su ventana. A la de YouTube Music que suena
  // en su app web se la hace aqui, por el mismo camino que a una propia.
  const raizDoc = D.documentElement;
  const esApp = raizDoc.hasAttribute('taskbartab');
  const privada = (w) => !!w.browsingContext.usePrivateBrowsing;
  const esNormal = () => !esApp && window.toolbar.visible && !raizDoc.hasAttribute('zen-little-window') && !raizDoc.hasAttribute('mini-window');
  const ventanas = () => [...SV.wm.getEnumerator('navigator:browser')].filter((w) => w !== window && !w.closed);
  const traerApps = () => {
    const zmc = window.gZenMediaController;
    if (acabado || !activo || !encendido('prioridad') || !esNormal() || !zmc || !zmc.mediaControlBar || typeof zmc.onAudioPlaybackStarted !== 'function') return;
    for (const w of ventanas()) {
      if (!w.document.documentElement.hasAttribute('taskbartab') || !w.gBrowser || privada(w) !== privada(window)) continue;
      for (const b of w.gBrowser.browsers) {
        const ctl = b.browsingContext && b.browsingContext.mediaController;
        if (esYtm(b) && ctl && ctl.isActive && ctl.isPlaying && ![...vivos.values()].some((v) => v.browser === b)) zmc.onAudioPlaybackStarted(b);
      }
    }
  };
  // Quita las tarjetas traidas (todas, o las de una ventana) sin parar la musica.
  const devolverApps = (de) => {
    for (const v of [...vivos.values()]) {
      const w = ventanaDe(v.browser);
      if (w === window || (de && w !== de)) continue;
      try { gZenMediaController.onTabDiscardedOrClosed({ target: { linkedBrowser: v.browser } }); } catch (e) { console.warn('[caratula] ' + e); }
    }
  };
  // En la app: avisar a las demas ventanas cuando empieza a sonar.
  const avisarDeApp = (e) => {
    if (!e.detail.changed.includes('soundplaying') || !e.target.hasAttribute('soundplaying')) return;
    const avisar = () => { for (const w of ventanas()) if (w.__zenCaratula && w.__zenCaratula.traerApps) w.__zenCaratula.traerApps(); };
    avisar();
    setTimeout(() => { if (!acabado) avisar(); }, 1000); // el controlador a veces se activa despues
  };
  // Silenciar e ir a la pestana los resuelve Zen buscandola en ESTA ventana: con una
  // tarjeta traida no la encuentra, y se hace aqui.
  const ajena = (e) => {
    const card = e.target.closest && e.target.closest('.zen-media-card');
    const v = card && vivos.get(card);
    return v && ventanaDe(v.browser) !== window ? v : null;
  };
  const irA = (v) => {
    const w = ventanaDe(v.browser);
    const tab = tabDe(v.browser);
    if (!w || w.closed || !tab) return;
    w.gBrowser.selectedTab = tab;
    w.focus();
  };
  const pulsarAjena = (e) => {
    const v = e.button === 0 && ajena(e);
    if (!v || e.target.closest(':is(toolbarbutton, .zen-media-progress-hbox)')) return;
    e.stopPropagation();
    irA(v);
  };
  const ordenAjena = (e) => {
    const v = ajena(e);
    const boton = v && e.target.closest('toolbarbutton');
    if (!boton) return;
    if (boton.matches('.zen-media-focus-button')) irA(v);
    else if (boton.matches('.zen-media-mute-button')) {
      const tab = tabDe(v.browser);
      if (tab) tab.toggleMuteAudio();
      v.card.toggleAttribute('muted', v.browser.audioMuted);
    } else return;
    e.stopPropagation();
  };

  // Las que ya estaban al cargar (o se escaparon): se casan por el titulo, que es lo unico
  // que Zen deja a la vista. Con una sola candidata no hace falta ni eso.
  const emparejar = (bar) => {
    const sueltas = [...bar.querySelectorAll('.zen-media-card:not([media-sharing], [zen-removing])')].filter((c) => !vivos.has(c));
    if (!sueltas.length) return;
    const usados = new Set([...vivos.values()].map((v) => v.browser));
    const libres = gBrowser.browsers.filter((b) => {
      try { return !usados.has(b) && b.browsingContext && b.browsingContext.mediaController.isActive; } catch (e) { return false; }
    });
    const titulo = (b) => { try { const m = b.browsingContext.mediaController.getMetadata(); return [m.title || '', m.artist || '']; } catch (e) { return ['', '']; } };
    for (const c of sueltas) {
      const t = c.querySelector('.zen-media-title').textContent;
      const a = c.querySelector('.zen-media-artist').textContent;
      let b = libres.find((x) => { const m = titulo(x); return m[0] === t && m[1] === a; });
      if (!b && sueltas.length === 1 && libres.length === 1) b = libres[0];
      if (!b) continue;
      libres.splice(libres.indexOf(b), 1);
      adoptar(c, b.browsingContext.mediaController, b);
    }
  };

  const engancharTarjetas = () => {
    const bar = D.getElementById('zen-media-controls-toolbar');
    const zmc = window.gZenMediaController;
    if (!bar) return; // ventana sin barra de medios
    if (!zmc || typeof zmc.activateMediaControls !== 'function') {
      console.warn('[caratula] Zen ya no tiene gZenMediaController.activateMediaControls: la tarjeta de musica se queda como la de Zen.');
      return;
    }
    const propio = Object.hasOwn(zmc, 'activateMediaControls');
    const antes = zmc.activateMediaControls;
    const envuelto = function (ctl, browser) {
      const r = antes.apply(this, arguments);
      if (!acabado) {
        try {
          const nueva = [...bar.querySelectorAll('.zen-media-card:not([media-sharing], [zen-removing])')].filter((c) => !vivos.has(c));
          if (nueva.length === 1 && ctl && ctl.isActive && ![...vivos.values()].some((v) => v.browser === browser)) adoptar(nueva[0], ctl, browser);
          else if (nueva.length) emparejar(bar);
        } catch (e) { console.warn('[caratula] ' + e); }
      }
      return r;
    };
    zmc.activateMediaControls = envuelto;
    // Si otro mod lo envolvio despues, se le deja puesto: con `acabado` ya no hace nada.
    dejar.push(() => {
      if (zmc.activateMediaControls !== envuelto) return;
      if (propio) zmc.activateMediaControls = antes; else delete zmc.activateMediaControls;
    });
    const ojo = new MutationObserver(() => { for (const v of [...vivos.values()]) if (!v.card.isConnected) v.quitar(); });
    ojo.observe(bar, { childList: true });
    dejar.push(() => ojo.disconnect());
    emparejar(bar);

    bar.addEventListener('wheel', ruedaTarjeta, { capture: true, passive: false });
    bar.addEventListener('mousedown', pulsarAjena, true);
    bar.addEventListener('command', ordenAjena, true);
    dejar.push(() => {
      bar.removeEventListener('wheel', ruedaTarjeta, { capture: true });
      bar.removeEventListener('mousedown', pulsarAjena, true);
      bar.removeEventListener('command', ordenAjena, true);
    });
  };

  // --- Volumen con la rueda ------------------------------------------------------------------
  const giro = { resto: 0, pasos: 0, ocupado: false, browser: null, ancla: null };

  const ruedaTarjeta = (e) => {
    if (!activo || !encendido('volumen') || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const card = e.target.closest && e.target.closest('.zen-media-card');
    const v = card && vivos.get(card);
    if (!v) return;
    e.preventDefault();
    e.stopPropagation();
    girar(e, v.browser, card);
  };
  // En la lista de pestanas la rueda es para desplazarla; el volumen pide Alt.
  let usoAlt = false;
  const ruedaPestana = (e) => {
    if (!e.altKey || !activo || !encendido('volumen') || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const tab = e.target.closest && e.target.closest('.tabbrowser-tab');
    if (!tab || !(tab.hasAttribute('soundplaying') || tab.hasAttribute('muted') || [...vivos.values()].some((v) => v.browser === tab.linkedBrowser))) return;
    e.preventDefault();
    e.stopPropagation();
    usoAlt = true;
    girar(e, tab.linkedBrowser, tab);
  };
  // Al soltar Alt despues de girar no debe abrirse el menu de Windows.
  const alSoltar = (e) => { if (e.key === 'Alt' && usoAlt) { usoAlt = false; e.preventDefault(); } };

  const girar = (e, browser, ancla) => {
    if (giro.browser !== browser) { giro.browser = browser; giro.resto = 0; giro.pasos = 0; }
    const r = pasosDeRueda(giro.resto, e.deltaMode, e.deltaY);
    giro.resto = r.resto;
    if (!r.pasos) return;
    giro.pasos += r.pasos;
    giro.ancla = ancla;
    vaciar();
  };

  // Una orden a la vez: lo que se gire mientras contesta se suma a la siguiente.
  const vaciar = async () => {
    if (giro.ocupado || !giro.pasos) return;
    giro.ocupado = true;
    const { browser, ancla, pasos } = giro;
    giro.pasos = 0;
    try {
      const tab = tabDe(browser);
      // Silenciada desde Zen no se oiria nada por mucho que subiera.
      if (pasos > 0 && browser.audioMuted && tab) tab.toggleMuteAudio();
      const raiz = browser.browsingContext;
      let r = await pedir(raiz, 'volumen', { pasos });
      if (!r && raiz) {
        // El reproductor puede ir en un marco de otro sitio.
        for (const bc of raiz.getAllBrowsingContextsInSubtree().slice(1, 12)) {
          r = await pedir(bc, 'volumen', { pasos });
          if (r) break;
        }
      }
      if (r && !acabado) indicar(ancla, r.v, r.mudo || browser.audioMuted, pasos);
    } finally {
      giro.ocupado = false;
      if (giro.pasos) vaciar();
    }
  };

  // --- El indicador: una capsula de cristal, como la del volumen de iOS ---------------------
  let ind = null;
  const svg = (t, a) => { const e = D.createElementNS(SVG, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const crearIndicador = () => {
    // Los rotulos van dos veces: en blanco sobre el cristal y en oscuro dentro del
    // relleno, que los recorta. Asi se leen tambien con el nivel a media cifra.
    const rotulos = () => {
      const icono = svg('svg', { viewBox: '0 0 24 24', class: 'cv-icono' });
      icono.append(
        svg('path', { class: 'cv-cono', d: 'M4.2 9.2h2.6l4-3.5c.6-.5 1.4-.1 1.4.7v11.2c0 .8-.8 1.2-1.4.7l-4-3.5H4.2c-.7 0-1.2-.5-1.2-1.2v-3.2c0-.7.5-1.2 1.2-1.2z' }),
        svg('path', { class: 'cv-onda', d: 'M14.8 9.6a3.6 3.6 0 0 1 0 4.8' }),
        svg('path', { class: 'cv-onda', d: 'M17.2 7.3a7 7 0 0 1 0 9.4' }),
        svg('path', { class: 'cv-onda', d: 'M19.6 5a10.3 10.3 0 0 1 0 14' }),
        svg('path', { class: 'cv-tacha', d: 'M15.4 9.6l4.8 4.8M20.2 9.6l-4.8 4.8' }),
      );
      return [el('span', 'cv-num'), icono];
    };
    const dentro = el('div', 'cv-dentro', ...rotulos());
    const lleno = el('div', 'cv-lleno', dentro);
    const capsula = el('div', 'cv-capsula', ...rotulos(), lleno);
    const raiz = el('div', '', capsula);
    raiz.id = 'cv-volumen';
    raiz.setAttribute('popover', 'manual');
    raiz.setAttribute('role', 'meter');
    raiz.setAttribute('aria-valuemin', '0');
    raiz.setAttribute('aria-valuemax', '100');
    D.documentElement.append(raiz);
    return { raiz, capsula, lleno, dentro, v: null, plazo: 0 };
  };
  const quitarIndicador = () => { if (ind) { clearTimeout(ind.plazo); ind.raiz.remove(); ind = null; } };

  const indicar = (ancla, v, mudo, pasos) => {
    const nuevo = !ind;
    if (nuevo) ind = crearIndicador();
    const { raiz, capsula, lleno, dentro } = ind;
    clearTimeout(ind.plazo);
    raiz.setAttribute('aria-label', tr('Volume', 'Volumen'));
    raiz.setAttribute('aria-valuenow', String(v));
    if (nuevo) {
      // Al lado de la tarjeta, del lado de la pagina y sin salirse de la ventana.
      raiz.showPopover();
      const r = ancla.getBoundingClientRect();
      const c = raiz.getBoundingClientRect();
      const derecha = r.left + r.width / 2 > innerWidth / 2;
      const y = Math.min(innerHeight - c.height - 12, Math.max(12, r.top + r.height / 2 - c.height / 2));
      raiz.style.left = `${Math.round(derecha ? r.left - c.width - 12 : r.right + 12)}px`;
      raiz.style.top = `${Math.round(y)}px`;
      if (!quieto()) {
        const lado = derecha ? 14 : -14;
        raiz.animate({ opacity: [0, 1], transform: [`translateX(${lado}px) scale(.86)`, 'none'] }, { duration: 340, easing: 'cubic-bezier(.22, 1.3, .36, 1)' });
      }
    }
    const antes = ind.v;
    ind.v = v;
    lleno.style.transform = `translateY(${100 - v}%)`;
    dentro.style.transform = `translateY(${v - 100}%)`;
    for (const n of raiz.querySelectorAll('.cv-num')) n.textContent = String(v);
    raiz.toggleAttribute('mudo', !!mudo);
    raiz.dataset.nivel = v === 0 ? '0' : v < 34 ? '1' : v < 67 ? '2' : '3';
    // En el tope la capsula se estira hacia el lado del giro y vuelve, como en iOS.
    if (((v === 100 && pasos > 0) || (v === 0 && pasos < 0)) && (antes === v || nuevo) && !quieto()) {
      capsula.style.transformOrigin = v === 100 ? '50% 100%' : '50% 0';
      capsula.animate({ transform: ['scale(1)', 'scale(.96, 1.07)', 'scale(1)'] }, { duration: 380, easing: 'cubic-bezier(.3, .7, .3, 1)' });
    }
    ind.plazo = setTimeout(() => {
      const este = ind;
      if (!este) return;
      ind = null;
      if (quieto()) { este.raiz.remove(); return; }
      este.raiz.animate({ opacity: [1, 0], transform: ['none', 'scale(.92)'] }, { duration: 180, easing: 'ease-in', fill: 'forwards' })
        .finished.then(() => este.raiz.remove(), () => este.raiz.remove());
    }, 760);
  };

  // --- Encendido, apagado y ajustes en vivo ----------------------------------------------------
  const cssPuesto = () => getComputedStyle(D.documentElement).getPropertyValue('--cv-activo').trim() !== '';
  const revisar = () => {
    if (acabado) return;
    activo = cssPuesto();
    if (!activo || !encendido('volumen')) quitarIndicador();
    if (!activo || !encendido('prioridad')) devolverApps();
    ordenar();
    for (const v of vivos.values()) vestir(v);
    vestirHalo();
    traerApps();
  };
  // Zen pone y quita el CSS de los mods de forma asincrona: se mira varias veces y se para.
  let sondeo = 0;
  const vigilarCss = (veces) => {
    clearTimeout(sondeo);
    if (acabado) return;
    if (cssPuesto() !== activo) revisar();
    if (veces > 0) sondeo = setTimeout(() => vigilarCss(veces - 1), 300);
  };
  const alCambiarPref = (s, t, nombre) => { if (nombre.startsWith(RAMA)) revisar(); else vigilarCss(10); };
  const PREFS = [RAMA, 'zen.mods.updated-value-observer', 'zen.themes.disable-all'];
  for (const p of PREFS) SV.prefs.addObserver(p, alCambiarPref);
  dejar.push(() => { for (const p of PREFS) SV.prefs.removeObserver(p, alCambiarPref); clearTimeout(sondeo); });

  const arrancar = () => {
    if (acabado) return;
    activo = cssPuesto();
    engancharTarjetas();
    const tabs = gBrowser.tabContainer;
    const alMudo = (e) => {
      if (!e.detail.changed.includes('muted')) return;
      for (const v of vivos.values()) if (v.browser === e.target.linkedBrowser) vestirPestana(v);
    };
    tabs.addEventListener('wheel', ruedaPestana, { capture: true, passive: false });
    window.addEventListener('TabAttrModified', alMudo);
    if (esApp) {
      window.addEventListener('TabAttrModified', avisarDeApp);
      dejar.push(() => {
        window.removeEventListener('TabAttrModified', avisarDeApp);
        for (const w of ventanas()) if (w.__zenCaratula && w.__zenCaratula.devolverApps) w.__zenCaratula.devolverApps(window);
      });
    }
    traerApps();
    window.addEventListener('keyup', alSoltar, true);
    dejar.push(() => {
      tabs.removeEventListener('wheel', ruedaPestana, { capture: true });
      window.removeEventListener('TabAttrModified', alMudo);
      window.removeEventListener('keyup', alSoltar, true);
    });
    vigilarCss(40);
  };

  const fin = () => {
    if (acabado) return;
    devolverApps();
    acabado = true;
    ordenar();
    for (const v of [...vivos.values()]) v.quitar();
    vestirHalo();
    quitarIndicador();
    for (const f of dejar.splice(0)) { try { f(); } catch (e) { /* lo demas se quita igual */ } }
    delete window.__zenCaratula;
  };
  window.addEventListener('unload', fin, { once: true });
  window.__zenCaratula = { vivos, fin, traerApps, devolverApps };

  // gBrowser y las piezas de Zen no estan hasta que la ventana termina de montarse.
  if (window.gBrowserInit && gBrowserInit.delayedStartupFinished) arrancar();
  else {
    const espera = (s) => {
      if (s !== window) return;
      SV.obs.removeObserver(espera, 'browser-delayed-startup-finished');
      arrancar();
    };
    SV.obs.addObserver(espera, 'browser-delayed-startup-finished');
    dejar.push(() => { try { SV.obs.removeObserver(espera, 'browser-delayed-startup-finished'); } catch (e) { /* ya quitado */ } });
  }
})();
