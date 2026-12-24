// Zen Isla — lo carga el cargador nativo (core/config.js) en cada ventana.
//
// Una pildora arriba, en el centro de la pagina activa, que solo existe cuando pasa
// algo. Dos fuentes: la musica (al cambiar la cancion de una pestana que no se esta
// mirando) y las descargas (las de Zen y las de Zen Descargas, juntas en un aviso).
//
// REGLAS QUE NO SE VEN EN EL CODIGO A SIMPLE VISTA
//   - No roba clics: el cuerpo no recoge el raton hasta que se detiene encima
//     ESPERA_RATON ms. Por eso se sigue el raton desde la ventana, no desde el.
//   - Solo pinta la ventana activa. Cada ventana lleva su cuenta de descargas, y la
//     musica se le pasa a la ventana activa aunque la pestana sea de otra.
//   - En reposo #zen-isla esta oculto y vacio: ni animaciones ni oyentes del raton.
//   - Encendido = el CSS del mod aplicado (--isla-activa) + la pref de cada fuente.
//
// ZEN DESCARGAS: SIN PEDIRLE NADA -------------------------------------------------
// Su descargador.js ya reparte el estado a las pestanas por
//   ppmm 'zen-descargas:a-pagina'  { destino, msg: { tipo: 'estado', trabajos: [
//     { trabajo, titulo, nombre, fase, pct (0-100), velocidad (B/s), eta (s) } ] } }
//   fase: cola | bajando | procesando | hecha | error | cancelada
// y el proceso padre tambien es un proceso: Services.cpmm lo recibe aqui. Para
// cancelar o mostrar un archivo se le contesta por el mismo canal que las paginas.

'use strict';

(() => {
  // --- Logica sin navegador (la prueba dev/tools/probar-isla.mjs) -----------------
  const Puro = (() => {
    // Un muelle soltado desde el reposo, como easing de CSS. `rebote` 0 = sin pasarse.
    const muelle = (ms, rebote) => {
      const z = Math.min(1, 1 - rebote);
      const w = (2 * Math.PI) / ((ms / 1000) * 1.2);
      const wd = w * Math.sqrt(1 - z * z);
      const x = (t) => (z < 1
        ? 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t))
        : 1 - Math.exp(-w * t) * (1 + w * t));
      const fin = (z < 1 ? Math.log(1000) / z : 9.3) / w;   // cuando le falta una milesima
      const puntos = Array.from({ length: 61 }, (_, i) => (i === 60 ? 1 : x((fin * i) / 60)));
      return { duration: Math.round(fin * 1000), easing: `linear(${puntos.map((p) => +p.toFixed(4)).join()})` };
    };

    // Varias descargas, un solo avance. Con tamanos conocidos pesan por bytes; si a
    // alguna le falta (yt-dlp solo da el tanto por ciento) pesan todas igual.
    const resumen = (tareas) => {
      const t = [...tareas];
      const van = t.filter((x) => x.estado === 'va');
      const r = {
        n: t.length, van: van.length,
        hechas: t.filter((x) => x.estado === 'bien').length,
        velocidad: van.reduce((s, x) => s + (x.velocidad || 0), 0),
        pct: null, bajado: null, total: null, eta: null,
      };
      const cuentan = t.filter((x) => x.estado !== 'error');
      if (!cuentan.length) return r;
      if (cuentan.every((x) => x.total > 0)) {
        r.total = cuentan.reduce((s, x) => s + x.total, 0);
        r.bajado = cuentan.reduce((s, x) => s + (x.estado === 'bien' ? x.total : Math.min(x.bajado || 0, x.total)), 0);
        r.pct = Math.floor((r.bajado / r.total) * 100);
      } else if (cuentan.every((x) => x.estado === 'bien' || x.pct != null)) {
        r.pct = Math.floor(cuentan.reduce((s, x) => s + (x.estado === 'bien' ? 100 : x.pct), 0) / cuentan.length);
      }
      const etas = van.map((x) => (x.eta != null ? x.eta : x.velocidad > 0 && x.total ? (x.total - (x.bajado || 0)) / x.velocidad : null));
      if (van.length && etas.every((e) => e != null)) r.eta = Math.max(...etas);
      return r;
    };

    // Fuera de YouTube, donde se le pregunta a la pagina, solo queda el titulo.
    const tituloDeAnuncio = (titulo) => /^\s*(advertisement|anuncio|publicidad|spotify(\s+(ad|free))?)\s*$/i.test(titulo || '');

    // Lo que toca ensenar. A igual prioridad, lo ultimo que llego.
    const elegir = (avisos) => [...avisos].reduce((a, b) => (!a || b.prioridad >= a.prioridad ? b : a), null);

    // Centrada en la hoja activa y por debajo de su cabecera: en la cabecera estan
    // la direccion y, en vista dividida, los botones de cada hoja.
    const sitio = (hoja, cabecera) => ({
      x: Math.round(hoja.x + hoja.width / 2),
      y: Math.round(cabecera && cabecera.height > 1 && cabecera.width > 1 ? cabecera.y + cabecera.height + 8 : hoja.y + 10),
      max: Math.max(120, Math.round(hoja.width - 24)),
    });

    const cubre = (caja, p) => p.x >= caja.x && p.x <= caja.x + caja.width && p.y >= caja.y && p.y <= caja.y + caja.height;

    const reloj = (s) => {
      s = Math.max(0, Math.floor(s || 0));
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      return `${h ? h + ':' + String(m).padStart(2, '0') : m}:${String(s % 60).padStart(2, '0')}`;
    };
    return { muelle, resumen, tituloDeAnuncio, elegir, sitio, cubre, reloj };
  })();
  if (typeof window === 'undefined') { globalThis.ZenIslaPuro = Puro; return; }

  window.ZenIsla?.fin();

  const HTML = 'http://www.w3.org/1999/xhtml';
  const ICONOS = 'chrome://browser/skin/zen-icons/';
  const ESPERA_RATON = 250;
  const ALTO = 40;
  const DURA = { musica: 4200, fin: 3400, pildora: 3000 };
  const PREF = { musica: 'zen.isla.musica', compacto: 'zen.isla.musica-solo-compacto', soloYtm: 'zen.isla.musica-solo-ytmusic', descargas: 'zen.isla.descargas' };
  const PREF_ZEN = 'zen.downloads.download-animation';
  const PREF_FABRICA = 'zen.isla.animacion-de-fabrica';
  const PREF_MODS = 'zen.mods.updated-value-observer';

  const { Downloads } = ChromeUtils.importESModule('resource://gre/modules/Downloads.sys.mjs');
  const { DownloadUtils } = ChromeUtils.importESModule('resource://gre/modules/DownloadUtils.sys.mjs');
  const { BrowserWindowTracker } = ChromeUtils.importESModule('resource:///modules/BrowserWindowTracker.sys.mjs');
  const { PrivateBrowsingUtils } = ChromeUtils.importESModule('resource://gre/modules/PrivateBrowsingUtils.sys.mjs');

  const D = document;
  const raizDoc = D.documentElement;
  const privada = PrivateBrowsingUtils.isWindowPrivate(window);
  const dejar = [];
  let cerrada = false;

  const registrar = (m) => { try { Services.console.logStringMessage('[isla] ' + m); } catch (e) { /* nada */ } };
  const pref = (p, d) => { try { return Services.prefs.getBoolPref(p, d); } catch (e) { return d; } };
  const idioma = () => {
    let f = 'auto';
    try { f = Services.prefs.getStringPref('zen.mods.idioma', 'auto'); } catch (e) { /* auto */ }
    if (f === 'es' || f === 'en') return f;
    return /^es\b/i.test(Services.locale.appLocaleAsBCP47) ? 'es' : 'en';
  };
  const tr = (en, es) => (idioma() === 'es' ? es : en);
  const quieto = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const encendida = () => getComputedStyle(raizDoc).getPropertyValue('--isla-activa').trim() === '1';
  // Una app web (YouTube Music) solo cuenta si se esta usando. Si fue lo ultimo que se toco
  // pero ya no tiene el foco, los avisos van a la ventana normal de Zen.
  const ventanaActiva = () => {
    const w = Services.wm.getMostRecentWindow('navigator:browser');
    if (!w?.document.documentElement.hasAttribute('taskbartab') || Services.focus.activeWindow === w) return w;
    return BrowserWindowTracker.getTopWindow({ private: PrivateBrowsingUtils.isWindowPrivate(w) }) || w;
  };
  const activa = () => ventanaActiva() === window;
  const esApp = raizDoc.hasAttribute('taskbartab');
  const ventanaNormal = () => BrowserWindowTracker.getTopWindow({ private: privada });
  const escuchar = (o, tipo, f, op) => { o.addEventListener(tipo, f, op); dejar.push(() => o.removeEventListener(tipo, f, op)); };

  const el = (tag, clase, ...hijos) => {
    const e = D.createElementNS(HTML, tag);
    if (clase) e.className = clase;
    e.append(...hijos);
    return e;
  };
  const icono = (src) => { const i = el('img'); i.src = src; i.alt = ''; return i; };
  const boton = (src, texto, f) => {
    const b = el('button', '', icono(src));
    b.title = texto;
    b.setAttribute('aria-label', texto);
    b.addEventListener('click', (e) => { e.stopPropagation(); f(b); });
    return b;
  };

  // --- El cuerpo -------------------------------------------------------------------
  const cuerpo = el('div', 'isla-cuerpo');
  cuerpo.setAttribute('role', 'status');
  const gota = el('div', 'isla-gota');
  gota.hidden = true;
  const raiz = el('div', '', gota, cuerpo);
  raiz.id = 'zen-isla';
  raiz.hidden = true;
  D.body.append(raiz);
  dejar.push(() => raiz.remove());

  const NACE = { w: 64, h: 14, y: -12, r: 7, o: 0 };
  let est = { ...NACE };
  let ani = null;
  let actual = null;
  let lugar = { x: 0, y: 0, max: 400 };
  let dentro = false;
  let reloj = 0;
  const avisos = new Map();   // clave -> { clave, prioridad, dura?, encogeEn?, vista, medidas(modo), click? }

  const cuadro = (e) => ({ width: e.w + 'px', height: e.h + 'px', borderRadius: e.r + 'px', opacity: e.o, transform: `translateY(${e.y}px)` });
  const enPantalla = () => {
    const c = getComputedStyle(cuerpo);
    return { w: parseFloat(c.width), h: parseFloat(c.height), r: parseFloat(c.borderTopLeftRadius), o: +c.opacity, y: new DOMMatrix(c.transform).f };
  };
  // Anima ancho y alto de una caja con `contain`, una vez por aviso. Si la
  // interrumpen, sigue desde donde iba: nunca salta.
  const forma = (a, ms, rebote) => {
    const de = ani ? enPantalla() : est;
    if (['w', 'h', 'y', 'r', 'o'].every((k) => est[k] === a[k])) return ani ? ani.finished.catch(() => {}) : Promise.resolve();
    est = a;
    ani?.cancel();
    ani = null;
    Object.assign(cuerpo.style, cuadro(a));
    if (quieto()) return Promise.resolve();
    const mia = cuerpo.animate([cuadro(de), cuadro(a)], Puro.muelle(ms, rebote));
    ani = mia;
    return mia.finished.then(() => { if (ani === mia) ani = null; }, () => {});
  };

  const colocar = (deslizar) => {
    const hoja = gBrowser.selectedBrowser?.closest('.browserSidebarContainer') || gBrowser.tabpanels;
    const cab = hoja.querySelector('.zen-browser-toolbar');
    const sitio = Puro.sitio(hoja.getBoundingClientRect(), cab && getComputedStyle(cab).visibility !== 'hidden' ? cab.getBoundingClientRect() : null);
    if (sitio.x === lugar.x && sitio.y === lugar.y && sitio.max === lugar.max) return false;
    raiz.toggleAttribute('movida', !!deslizar);
    lugar = sitio;
    raiz.style.transform = `translate(${sitio.x}px, ${sitio.y}px)`;
    return true;
  };

  const modoDe = (a) => (dentro ? 'abierta' : a.encogeEn && performance.now() >= a.encogeEn ? 'anillo' : 'pildora');
  const ajustar = (ms, rebote) => {
    const modo = modoDe(actual);
    const [w, h] = actual.medidas(modo);
    cuerpo.setAttribute('modo', modo);
    cuerpo.toggleAttribute('clicable', !!actual.click);
    const ancho = Math.min(w, lugar.max);
    forma({ w: ancho, h, y: 0, r: Math.min(h / 2, 30), o: 1 }, ms, rebote);
    ponerGota(ancho);
    temporizar();
  };

  const temporizar = () => {
    clearTimeout(reloj);
    if (!actual || dentro) return;
    const a = actual;
    // Con hora de caducidad: que se repinte o llegue otro aviso no le alarga la vida.
    if (a.dura) {
      a.caduca ??= performance.now() + a.dura;
      reloj = setTimeout(() => quitar(a.clave), Math.max(0, a.caduca - performance.now()));
    }
    else if (a.encogeEn && modoDe(a) !== 'anillo') reloj = setTimeout(() => { if (actual === a) ajustar(420, 0.16); }, Math.max(0, a.encogeEn - performance.now()) + 5);
  };

  const mostrar = (a) => {
    const nace = raiz.hidden;
    if (actual === a && !nace) { ajustar(380, 0.2); return; }
    const viejas = [...cuerpo.children].filter((v) => v !== a.vista);
    // La cancion siguiente, pedida desde la propia isla, no la cierra.
    const sigueAbierta = dentro && actual?.clave === a.clave;
    if (!sigueAbierta) soltar(true);
    actual = a;
    if (sigueAbierta) a.alAbrir?.(true);
    raiz.hidden = false;
    seguirRaton(true);
    colocar(!nace);
    a.vista.getAnimations().forEach((x) => x.cancel());
    cuerpo.append(a.vista);
    if (quieto()) viejas.forEach((v) => v.remove());
    else {
      a.vista.animate({ opacity: [0, 1], transform: ['scale(.92)', 'none'], filter: ['blur(5px)', 'blur(0)'] }, { duration: 280, delay: 70, fill: 'backwards', easing: 'cubic-bezier(.22,1,.36,1)' });
      for (const v of viejas) {
        const x = v.animate({ opacity: [1, 0], filter: ['blur(0)', 'blur(5px)'] }, { duration: 130, fill: 'forwards' });
        x.finished.then(() => { if (actual?.vista !== v) v.remove(); x.cancel(); }, () => {});
      }
    }
    ajustar(400, 0.26);
  };

  const recoger = () => {
    if (raiz.hidden || !actual) return;
    actual = null;
    clearTimeout(reloj);
    soltar(true);
    seguirRaton(false);
    ponerGota(0);
    forma({ ...NACE }, 260, 0).then(() => {
      if (actual || cerrada) return;
      raiz.hidden = true;
      cuerpo.replaceChildren();
      gota.hidden = true;
      raiz.removeAttribute('movida');
      est = { ...NACE };
    });
  };

  const repasar = () => {
    if (cerrada) return;
    const si = encendida();
    const soy = si && activa();
    // La musica de una app web sale en la ventana normal aunque el foco lo tenga la app.
    const puede = (a) => soy || (si && a.deApp && ventanaNormal() === window);
    // Lo pasajero que no se pudo ver no se guarda para luego.
    for (const [k, a] of avisos) if (a.dura && !puede(a)) avisos.delete(k), a.alQuitar?.();
    const a = Puro.elegir([...avisos.values()].filter(puede));
    if (a) mostrar(a); else recoger();
  };
  const avisar = (a) => {
    // Un aviso pasajero al que otro le quita el sitio no vuelve a salir.
    if (actual?.dura && actual.clave !== a.clave && a.prioridad >= actual.prioridad) { avisos.delete(actual.clave); actual.alQuitar?.(); }
    if (avisos.get(a.clave) !== a) avisos.get(a.clave)?.alQuitar?.();
    avisos.set(a.clave, a);
    repasar();
  };
  const quitar = (clave) => {
    const a = avisos.get(clave);
    if (!a) return;
    avisos.delete(clave);
    a.alQuitar?.();
    repasar();
  };

  // --- El raton ---------------------------------------------------------------------
  let ancla = null;
  let espera = 0;
  // Por la pantalla y no por clientX: en las paginas about:, que corren en este mismo
  // proceso, el evento llega aqui con las coordenadas de su documento (y su zoom).
  const donde = (e) => {
    const k = e.view ? e.view.devicePixelRatio / devicePixelRatio : 1;
    return { x: e.screenX * k - mozInnerScreenX, y: e.screenY * k - mozInnerScreenY };
  };
  const encima = (e) => {
    const m = dentro ? 6 : 0;
    const p = donde(e);
    const x = p.x - lugar.x;
    const y = p.y - lugar.y;
    return Math.abs(x) <= est.w / 2 + m && y >= -m && y <= est.h + m;
  };
  const soltar = (callado) => {
    clearTimeout(espera);
    ancla = null;
    cuerpo.removeAttribute('viva');
    if (!dentro) return;
    dentro = false;
    if (actual) actual.caduca = null;   // tras mirarla, vuelve a contar desde cero
    actual?.alAbrir?.(false);
    if (!callado && actual) ajustar(380, 0.14);
  };
  const despertar = () => {
    if (!actual || raiz.hidden) return;
    dentro = true;
    cuerpo.setAttribute('viva', '');
    actual.alAbrir?.(true);
    ajustar(420, 0.24);
  };
  const mover = (e) => {
    if (!encima(e)) { if (dentro || ancla) soltar(); return; }
    // Se cuenta desde que el raton se detiene: cruzar por encima no la abre.
    if (dentro || (ancla && Math.hypot(e.screenX - ancla.x, e.screenY - ancla.y) < 8)) return;
    ancla = { x: e.screenX, y: e.screenY };
    clearTimeout(espera);
    espera = setTimeout(despertar, ESPERA_RATON);
  };
  const salir = (e) => { if (!e.relatedTarget && e.view === window) soltar(); };
  // Un clic antes de despertar es para la pagina: que ademas no la abra debajo.
  const pulsar = () => { if (!dentro) { clearTimeout(espera); ancla = null; } };
  const RATON = [['mousemove', mover], ['mouseout', salir], ['mousedown', pulsar]];
  let siguiendo = false;
  const seguirRaton = (si) => {
    if (si === siguiendo) return;
    siguiendo = si;
    for (const [t, f] of RATON) window[si ? 'addEventListener' : 'removeEventListener'](t, f, true);
  };
  dejar.push(() => seguirRaton(false));
  cuerpo.addEventListener('mousedown', (e) => e.preventDefault());   // no quita el foco a la pagina
  cuerpo.addEventListener('click', (e) => { if (e.button === 0) actual?.click?.(); });

  // El texto se mide sin tocar la disposicion.
  const lienzo = new OffscreenCanvas(1, 1).getContext('2d');
  const anchoTexto = (...textos) => {
    const c = getComputedStyle(raiz);
    lienzo.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
    return Math.ceil(Math.max(...textos.map((t) => lienzo.measureText(t || '').width)));
  };
  const entre = (a, x, b) => Math.min(b, Math.max(a, x));

  // --- Musica -------------------------------------------------------------------------
  // La portada llega de la pagina: solo http(s) y data, y siempre por el cargador de
  // imagenes remotas de Gecko, que la decodifica fuera del proceso padre.
  const portada = (m) => {
    const src = [...(m.artwork || [])].map((a) => a.src).filter((s) => /^(https?|data):/.test(s || '')).pop();
    return src ? `moz-remote-image://?${new URLSearchParams({ url: src, width: 160, height: 160 })}` : null;
  };
  // El color mas vivo de la portada, aclarado lo justo para leerse sobre negro.
  const tono = async (url) => {
    const i = new Image();
    i.src = url;
    await i.decode();
    const c = new OffscreenCanvas(8, 8).getContext('2d');
    c.drawImage(i, 0, 0, 8, 8);
    const p = c.getImageData(0, 0, 8, 8).data;
    let mejor = null;
    let nota = 40;
    for (let k = 0; k < p.length; k += 4) {
      const v = [p[k], p[k + 1], p[k + 2]];
      const n = Math.max(...v) - Math.min(...v);
      if (n > nota) { nota = n; mejor = v; }
    }
    if (!mejor) return null;
    const s = 235 / Math.max(...mejor);
    return `rgb(${mejor.map((x) => Math.round(x * s * 0.8 + 235 * 0.2)).join(' ')})`;
  };

  const verMusica = ({ ctl, m, tab }) => {
    const foto = el('div', 'isla-foto');
    const url = portada(m);
    if (url) foto.style.backgroundImage = `url("${url}")`;
    else foto.append(icono(ICONOS + 'selectable/music.svg'));

    const barra = el('i');
    const va = el('span');
    const queda = el('span');
    const via = el('div', 'isla-via', barra);
    const tiempo = el('div', 'isla-tiempo', va, via, queda);
    const puede = (k) => ctl.supportedKeys?.includes(k);
    const orden = (f) => () => { try { f(); } catch (e) { registrar('el reproductor no respondio: ' + e); } };
    const ant = boton(ICONOS + 'media-previous.svg', tr('Previous', 'Anterior'), orden(() => ctl.prevTrack()));
    const pausa = boton(ICONOS + 'media-pause.svg', tr('Pause', 'Pausa'), orden(() => (ctl.isPlaying ? ctl.pause('user') : ctl.play())));
    const sig = boton(ICONOS + 'media-next.svg', tr('Next', 'Siguiente'), orden(() => ctl.nextTrack()));
    const vista = el('div', 'isla-vista isla-musica', foto,
      el('div', 'isla-texto', el('div', '', m.title), el('div', 'isla-sub', m.artist || '')),
      el('div', 'isla-eq', el('i'), el('i'), el('i'), el('i')),
      tiempo, el('div', 'isla-mandos', ant, pausa, sig));
    if (url) tono(url).then((c) => { if (c) vista.style.setProperty('--isla-tono', c); }, () => {});

    // La barra avanza sola (transform) y el numero, una vez por segundo y solo abierta.
    let base = null;
    let ruedaBarra = null;
    let latido = 0;
    const ahora = () => Math.min(base.dur, base.pos + (base.suena ? ((performance.now() - base.t) / 1000) * base.vel : 0));
    const leer = () => { va.textContent = Puro.reloj(ahora()); queda.textContent = '-' + Puro.reloj(base.dur - ahora()); };
    const posicion = (p) => {
      base = p && p.duration > 0 && p.duration < 86400 ? { dur: p.duration, pos: p.position, vel: p.playbackRate || 1, t: performance.now(), suena: ctl.isPlaying } : null;
      ritmo();
    };
    const ritmo = () => {
      vista.toggleAttribute('pausada', !ctl.isPlaying);
      pausa.firstChild.src = ICONOS + (ctl.isPlaying ? 'media-pause.svg' : 'media-play.svg');
      pausa.title = ctl.isPlaying ? tr('Pause', 'Pausa') : tr('Play', 'Reproducir');
      pausa.setAttribute('aria-label', pausa.title);
      ant.disabled = !puede('previoustrack');
      sig.disabled = !puede('nexttrack');
      tiempo.toggleAttribute('sin', !base);
      ruedaBarra?.cancel();
      ruedaBarra = null;
      clearInterval(latido);
      if (!base) return;
      Object.assign(base, { pos: ahora(), t: performance.now(), suena: ctl.isPlaying });
      if (!dentro) return;
      const p = base.pos / base.dur;
      barra.style.transform = `scaleX(${p})`;
      if (ctl.isPlaying) {
        ruedaBarra = barra.animate({ transform: [`scaleX(${p})`, 'scaleX(1)'] }, { duration: Math.max(1, ((base.dur - base.pos) / base.vel) * 1000) });
        latido = setInterval(leer, 1000);
      }
      leer();
    };
    via.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!base || !puede('seekto')) return;
      const r = via.getBoundingClientRect();
      const p = entre(0, (e.clientX - r.x) / r.width, 1);
      orden(() => ctl.seekTo((D.dir === 'rtl' ? 1 - p : p) * base.dur))();
    });
    // La posicion guardada puede ser de la cancion anterior: se pide al abrir.
    const eventos = { positionstatechange: posicion, playbackstatechange: ritmo, supportedkeyschange: ritmo };
    for (const [t, f] of Object.entries(eventos)) ctl.addEventListener(t, f);
    try { posicion(ctl.getPositionState()); } catch (e) { posicion(null); }

    const w = entre(190, anchoTexto(m.title, m.artist) + 44 + 48, 320);
    return {
      clave: 'musica', prioridad: 2, dura: DURA.musica, vista, ctl,
      medidas: (modo) => (modo === 'abierta' ? [348, base ? 148 : 122] : [w, ALTO]),
      alAbrir: () => ritmo(),
      alQuitar: () => {
        clearInterval(latido);
        ruedaBarra?.cancel();
        for (const [t, f] of Object.entries(eventos)) ctl.removeEventListener(t, f);
      },
      // No con ctl.focus(): se lo pide a la pagina y no siempre cambia de pestana.
      click: () => {
        quitar('musica');
        const w = tab.documentGlobal || tab.ownerGlobal;
        if (!w || w.closed || !tab.isConnected) return;
        w.gBrowser.selectedTab = tab;
        w.gZenWorkspaces?.switchTabIfNeeded(tab);
        w.focus();
      },
    };
  };

  const compacto = () => raizDoc.getAttribute('zen-compact-mode') === 'true';
  const sonar = (datos) => {
    if (!pref(PREF.musica, true) || (pref(PREF.compacto, false) && !compacto())) return;
    if (!encendida()) return;
    pendiente = null;
    if (datos.deApp && tapada()) { pendiente = { ...datos, t: performance.now() }; return; }
    avisar(Object.assign(verMusica(datos), { deApp: datos.deApp }));
  };
  // Una cancion cambiada desde la app, con esta ventana debajo o minimizada, se guarda y se
  // ensena al volver: si no, el aviso se gastaria sin que nadie lo viera.
  const GUARDA = 120000;
  let pendiente = null;
  const tapada = () => {
    if (window.windowState === window.STATE_MINIMIZED || window.isFullyOccluded) return true;
    const w = Services.focus.activeWindow;
    if (!w || w === window || !w.document.documentElement.hasAttribute('taskbartab')) return false;
    const h = (gBrowser.selectedBrowser?.closest('.browserSidebarContainer') || gBrowser.tabpanels).getBoundingClientRect();
    return Puro.cubre({ x: w.screenX, y: w.screenY, width: w.outerWidth, height: w.outerHeight }, { x: mozInnerScreenX + h.x + h.width / 2, y: mozInnerScreenY + h.y + 30 });
  };
  const alVolver = () => {
    const p = pendiente;
    pendiente = null;
    if (!p || cerrada || performance.now() - p.t > GUARDA) return;
    try { if (p.ctl.isPlaying && p.ctl.getMetadata().title === p.m.title) sonar(p); } catch (e) { /* ya no suena */ }
  };
  escuchar(window, 'activate', () => setTimeout(alVolver, 350));

  // YouTube marca el reproductor durante los anuncios, y eso solo lo sabe la pagina.
  const ES_ANUNCIO = 'data:application/javascript,' + encodeURIComponent(
    'sendAsyncMessage("zen-isla:anuncio", !!content.document.querySelector(".ad-showing, .ad-interrupting"))');
  const enAnuncio = (browser) => new Promise((listo) => {
    let host = '';
    try { host = browser.currentURI.host; } catch (e) { /* about: y compania */ }
    const mm = browser.messageManager;
    if (!mm || !/(^|\.)youtube(-nocookie)?\.com$/.test(host)) { listo(false); return; }
    const fin = (r) => { clearTimeout(t); try { mm.removeMessageListener('zen-isla:anuncio', oir); } catch (e) { /* cerrada */ } listo(r); };
    const oir = ({ data }) => fin(data === true);
    const t = setTimeout(() => fin(false), 1500);
    mm.addMessageListener('zen-isla:anuncio', oir);
    try { mm.loadFrameScript(ES_ANUNCIO, false); } catch (e) { registrar('no pude mirar si hay anuncio: ' + e); fin(false); }
  });

  const esYtm = (browser) => { try { return browser.currentURI.host === 'music.youtube.com'; } catch (e) { return false; } };

  const oidos = new Map();   // MediaController -> { id, fin }
  const ultima = new WeakMap();   // MediaController -> la ultima cancion contada
  const vueltas = new Map();      // MediaController -> su oyente de 'activated'
  dejar.push(() => { for (const [c, f] of vueltas) c.removeEventListener('activated', f); });
  const cambio = async (ctl, tab, o) => {
    // Los metadatos llegan a trozos: titulo primero, artista y portada despues.
    const turno = o.turno = (o.turno || 0) + 1;
    await new Promise((r) => setTimeout(r, 320));
    for (let i = 0; i < 90; i++) {
      if (cerrada || !oidos.has(ctl) || o.turno !== turno) return;
      let m;
      try { m = ctl.getMetadata(); } catch (e) { return; }
      const id = m.title + '|' + (m.artist || '');
      if (!m.title || ultima.get(ctl) === id) return;
      // Durante un anuncio no se avisa ni se apunta nada; al acabar se vuelve a mirar,
      // porque la pagina no siempre repite los metadatos de la cancion.
      if (Puro.tituloDeAnuncio(m.title) || await enAnuncio(tab.linkedBrowser)) { await new Promise((r) => setTimeout(r, 2000)); continue; }
      if (o.turno !== turno || !ctl.isPlaying) return;
      ultima.set(ctl, id);
      // Lo que ya sonaba al cargar no es un cambio. Lo que empieza despues, si.
      const callada = o.callada;
      o.callada = false;
      if (callada || (pref(PREF.soloYtm, true) && !esYtm(tab.linkedBrowser))) return;
      const w = esApp ? ventanaNormal() : ventanaActiva();
      const mirando = w === window && tab.linkedBrowser.docShellIsActive;
      if (!mirando && w?.ZenIsla?.privada === privada) w.ZenIsla.sonar({ ctl, m, tab, deApp: esApp });
      return;
    }
  };
  const suena = (tab, callada = false) => {
    if (!tab.hasAttribute('soundplaying')) return;
    const ctl = tab.linkedBrowser?.browsingContext?.mediaController;
    if (!ctl || oidos.has(ctl)) return;
    const o = { callada };
    // La pagina puede soltar el controlador y retomarlo sin que la pestana deje de sonar.
    if (!vueltas.has(ctl)) {
      const vuelve = () => { if (!cerrada && tab.isConnected) suena(tab); };
      vueltas.set(ctl, vuelve);
      ctl.addEventListener('activated', vuelve);
    }
    const f = () => { cambio(ctl, tab, o).catch((e) => registrar('musica: ' + e)); };
    const fin = () => {
      ctl.removeEventListener('metadatachange', f);
      ctl.removeEventListener('playbackstatechange', f);
      ctl.removeEventListener('deactivated', fin);
      oidos.delete(ctl);
      for (const w of Services.wm.getEnumerator('navigator:browser')) w.ZenIsla?.callar(ctl);
    };
    o.fin = fin;
    o.tab = tab;
    oidos.set(ctl, o);
    ctl.addEventListener('metadatachange', f);
    ctl.addEventListener('playbackstatechange', f);
    ctl.addEventListener('deactivated', fin);
    f();
  };
  const callar = (ctl) => { if (avisos.get('musica')?.ctl === ctl) quitar('musica'); };
  escuchar(window, 'TabAttrModified', (e) => { if (e.detail.changed.includes('soundplaying')) suena(e.target); });
  escuchar(window, 'TabClose', (e) => { for (const [c, o] of [...oidos]) if (o.tab === e.target) { o.fin(); c.removeEventListener('activated', vueltas.get(c)); vueltas.delete(c); } });
  // Una pestana traida de otra ventana llega ya sonando.
  escuchar(window, 'TabOpen', (e) => { if (e.detail?.adoptedTab) setTimeout(() => { if (!cerrada) suena(e.target, true); }, 500); });
  dejar.push(() => [...oidos.values()].forEach((o) => o.fin()));
  for (const t of gBrowser.tabs) suena(t, true);

  // --- Descargas ------------------------------------------------------------------------
  const SVG = `<svg xmlns="http://www.w3.org/2000/svg" class="isla-anillo" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.9"/><circle class="av" cx="18" cy="18" r="15.9" stroke-dashoffset="100"/><path class="fl" d="M18 11.5v12M13 19l5 5 5-5"/><path class="ok" d="M11.5 18.6l4.6 4.6 8.6-9.6"/><path class="no" d="M18 10.5v9M18 25v.1"/></svg>`;
  const anillo = () => D.importNode(new DOMParser().parseFromString(SVG, 'image/svg+xml').documentElement, true);
  const anilloGota = anillo();
  gota.append(anilloGota);
  const pintarAnillo = (s, r) => {
    const fin = r.van ? null : r.hechas ? 'bien' : 'error';
    if (fin) s.setAttribute('fin', fin); else s.removeAttribute('fin');
    s.toggleAttribute('sin-fin', !fin && r.pct == null);
    s.querySelector('.av').setAttribute('stroke-dashoffset', 100 - (r.pct || 0));
  };

  const tareas = new Map();   // clave -> { nombre, estado: va|bien|error, pct, bajado, total, velocidad, eta, mostrar, cancelar, panel }
  let lote = null;            // el aviso de descargas, uno solo pase lo que pase
  let naciendo = 0;

  const ponerGota = (ancho) => {
    const si = actual?.clave === 'musica' && lote && avisos.has('descargas');
    if (si && gota.hidden) {
      gota.hidden = false;
      gota.style.transform = 'translateX(0) scale(.6)';
      if (!quieto()) gota.getBoundingClientRect();   // arranque de la transicion
    }
    if (!gota.hidden) gota.style.transform = si ? `translateX(${Math.round(ancho / 2 + 28)}px)` : 'translateX(0) scale(.6)';
    if (!si && !gota.hidden) {
      const esconder = () => { if (actual?.clave !== 'musica') gota.hidden = true; };
      if (quieto()) esconder(); else setTimeout(esconder, 300);
    }
  };

  const deCuanto = (a, b) => {
    const [x, u] = DownloadUtils.convertByteUnits(a);
    const [y, v] = DownloadUtils.convertByteUnits(b);
    return `${x}${u === v ? '' : ' ' + u} ${tr('of', 'de')} ${y} ${v}`;
  };
  const bytes = (n) => DownloadUtils.convertByteUnits(n).join(' ');
  const porciento = (n) => (idioma() === 'es' ? `${n} %` : `${n}%`);
  const falta = (s) => {
    if (s == null || !isFinite(s)) return null;
    const v = s < 60 ? Math.max(1, Math.round(s)) + ' s' : s < 3600 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1) + ' h';
    return tr(`${v} left`, `faltan ${v}`);
  };

  // El comando y no DownloadsPanel: con la biblioteca de Zen encendida el panel de
  // Firefox no tiene boton del que colgar y no se abre; el comando elige.
  const verDescargas = () => { soltar(); D.getElementById('Tools:Downloads')?.doCommand(); };

  const crearLote = () => {
    const s = anillo();
    const nombre = el('div');
    const sub = el('div', 'isla-sub');
    const pct = el('div', 'isla-pct');
    const lista = el('div', 'isla-lista');
    const accion = boton('chrome://global/skin/icons/close.svg', '', () => {
      const van = [...tareas.values()].filter((t) => t.estado === 'va');
      if (van.length === 1) van[0].cancelar();
    });
    const vista = el('div', 'isla-vista isla-bajadas', s, el('div', 'isla-texto', nombre, sub), pct, lista, accion);
    const filas = new Map();
    let w = 200;
    const l = {
      clave: 'descargas', prioridad: 1, dura: 0, encogeEn: performance.now() + DURA.pildora, vista,
      medidas: (modo) => (modo === 'anillo' ? [ALTO, ALTO] : modo === 'abierta' ? [372, tareas.size > 1 ? 76 + 23 * Math.min(4, tareas.size) : 68] : [w, ALTO]),
      alAbrir: () => l.pintar(),
      alQuitar: () => { lote = null; for (const [k, t] of tareas) if (t.estado !== 'va') tareas.delete(k); },
      click: null,
      pintar() {
        const r = Puro.resumen(tareas.values());
        const todas = [...tareas.values()];
        const una = todas.length === 1 ? todas[0] : null;
        const fin = !r.van;
        const abierta = dentro && actual === l;
        pintarAnillo(s, r);
        pintarAnillo(anilloGota, r);
        vista.toggleAttribute('fin', fin);
        nombre.textContent = una ? una.nombre : fin
          ? (r.hechas === r.n ? tr(`${r.n} files`, `${r.n} archivos`) : tr(`${r.hechas} of ${r.n} files`, `${r.hechas} de ${r.n} archivos`))
          : tr(`${r.n} downloads`, `${r.n} descargas`);
        const vel = r.velocidad > 0 ? bytes(r.velocidad) + '/s' : null;
        sub.textContent = fin
          ? (r.hechas ? (r.n > 1 ? tr('Downloaded. Click to show', 'Descargados. Clic para ver') : tr('Downloaded. Click to show', 'Descargado. Clic para ver')) : tr("Couldn't be downloaded", 'No se pudo descargar'))
          : [
            abierta && r.total ? deCuanto(r.bajado, r.total) : null,
            una?.detalle || vel || tr('Downloading', 'Descargando'),
            abierta && !una?.detalle ? falta(r.eta) : null,
          ].filter(Boolean).join(' · ');
        pct.textContent = r.pct == null ? '' : porciento(r.pct);
        accion.hidden = r.van !== 1 || !todas.find((t) => t.estado === 'va').cancelar;
        accion.title = tr('Cancel download', 'Cancelar la descarga');
        accion.setAttribute('aria-label', accion.title);
        // Las filas se reutilizan: repintarlas enteras parpadea.
        for (const [k, f] of filas) if (!tareas.has(k) || una) { f.remove(); filas.delete(k); }
        if (!una) for (const [k, t] of [...tareas].slice(-4)) {
          let f = filas.get(k);
          if (!f) { f = el('div', '', el('span'), el('span')); filas.set(k, f); lista.append(f); if (filas.size > 4) { const [v] = filas.keys(); filas.get(v).remove(); filas.delete(v); } }
          f.firstChild.textContent = t.nombre;
          f.lastChild.textContent = t.estado === 'bien' ? tr('Done', 'Listo') : t.estado === 'error' ? tr('Failed', 'Falló') : t.pct == null ? '…' : porciento(Math.floor(t.pct));
        }
        // La pildora crece si hace falta, pero no baila con cada cifra.
        const quiere = entre(200, anchoTexto(nombre.textContent, sub.textContent) + 44 + (fin ? 18 : 60), 300);
        if (fin !== l.fin || quiere > w) w = quiere;
        l.fin = fin;
        const ultima = todas.filter((t) => t.estado === 'bien').pop();
        l.click = fin ? (ultima ? () => { ultima.mostrar(); quitar('descargas'); } : () => quitar('descargas'))
          : todas.some((t) => t.panel) ? verDescargas : null;
      },
    };
    return l;
  };

  const actualizar = (nueva) => {
    if (!tareas.size) { clearTimeout(naciendo); naciendo = 0; if (lote) quitar('descargas'); return; }
    const van = [...tareas.values()].some((t) => t.estado === 'va');
    if (!lote) {
      // Un archivo pequeno termina antes de que haga falta contarlo: se espera un
      // poco para no abrir una pildora de progreso que dure un parpadeo.
      if (van && !naciendo) { naciendo = setTimeout(() => { naciendo = 0; crearYAvisar(); }, 350); return; }
      if (van) return;
      crearYAvisar();
      return;
    }
    const antes = lote.fin;
    const medida = String(lote.medidas(modoDe(lote)));
    if (nueva) lote.encogeEn = performance.now() + DURA.pildora;
    lote.pintar();
    if (antes !== lote.fin) {
      lote.prioridad = lote.fin ? 3 : 1;
      lote.dura = lote.fin ? DURA.fin : 0;
      lote.caduca = null;
      lote.encogeEn = lote.fin ? 0 : performance.now() + DURA.pildora;
      avisar(lote);
    } else if (actual === lote && (nueva || medida !== String(lote.medidas(modoDe(lote))))) ajustar(380, 0.18);
  };
  const crearYAvisar = () => {
    clearTimeout(naciendo);
    naciendo = 0;
    if (!tareas.size || lote || cerrada) return;
    lote = crearLote();
    lote.pintar();
    if (lote.fin) Object.assign(lote, { prioridad: 3, dura: DURA.fin, encogeEn: 0 });
    avisar(lote);
    if (!avisos.has('descargas')) lote = null;
  };
  const poner = (clave, datos) => {
    if (!pref(PREF.descargas, true) || !encendida()) return;
    let t = tareas.get(clave);
    const nueva = !t && datos.estado === 'va';
    // Una tanda nueva no arrastra las que ya terminaron y se estan despidiendo.
    if (nueva && lote?.fin) for (const [k, x] of tareas) if (x.estado !== 'va') tareas.delete(k);
    if (!t) tareas.set(clave, t = {});
    Object.assign(t, datos);
    actualizar(nueva);
  };
  const sacar = (clave) => { if (tareas.delete(clave)) actualizar(false); };

  // Las de Zen. En una ventana normal no se cuentan las privadas, ni al reves.
  const claves = new WeakMap();
  let cuenta = 0;
  const claveDe = (d) => { if (!claves.has(d)) claves.set(d, 'zen:' + ++cuenta); return claves.get(d); };
  const deZen = (d) => {
    const k = claveDe(d);
    if (d.stopped) {
      if (!tareas.has(k)) return;
      if (d.succeeded) poner(k, { estado: 'bien', bajado: d.currentBytes, total: d.currentBytes || 1, pct: 100 });
      else if (d.error) poner(k, { estado: 'error' });
      else sacar(k);   // cancelada o en pausa: lo hizo el usuario, no hace falta contarlo
      return;
    }
    poner(k, {
      nombre: PathUtils.filename(d.target.path), estado: 'va', panel: true,
      pct: d.hasProgress ? d.progress : null, bajado: d.currentBytes, total: d.totalBytes || 0, velocidad: d.speed || 0,
      mostrar: () => d.showContainingDirectory().catch((e) => registrar('no pude mostrar el archivo: ' + e)),
      cancelar: () => { d.cancel().then(() => d.removePartialData()).catch((e) => registrar('no pude cancelar: ' + e)); },
    });
  };
  let lista = false;
  const vigia = {
    onDownloadAdded: (d) => {
      // Las muy cortas llegan ya terminadas; las del historial, antes de `lista`.
      if (lista && d.succeeded) poner(claveDe(d), { nombre: PathUtils.filename(d.target.path), estado: 'bien', total: d.currentBytes || 1, mostrar: () => d.showContainingDirectory().catch(() => {}) });
      else deZen(d);
    },
    onDownloadChanged: deZen,
    onDownloadRemoved: (d) => { if (tareas.get(claveDe(d))?.estado === 'va') sacar(claveDe(d)); },
  };
  Downloads.getList(privada ? Downloads.PRIVATE : Downloads.PUBLIC).then(async (l) => {
    if (cerrada) return;
    await l.addView(vigia);
    lista = true;
    if (cerrada) l.removeView(vigia); else dejar.push(() => l.removeView(vigia));
  }).catch((e) => registrar('sin lista de descargas: ' + e));

  // Las de Zen Descargas (ver la cabecera).
  const idYt = Services.uuid.generateUUID().toString().replace(/[{}-]/g, '').slice(0, 12);
  const aYt = (tipo, trabajo) => Services.cpmm.sendAsyncMessage('zen-descargas:desde-pagina', { id: idYt, msg: { tipo, trabajo } });
  const deYt = ({ data }) => {
    if (data?.msg?.tipo !== 'estado' || !Array.isArray(data.msg.trabajos)) return;
    const vistos = new Set();
    for (const t of data.msg.trabajos) {
      const k = 'yt:' + t.trabajo;
      vistos.add(k);
      if (['cola', 'bajando', 'procesando'].includes(t.fase)) {
        poner(k, {
          nombre: t.titulo || t.id, estado: 'va', pct: t.fase === 'cola' || !t.pct ? null : t.pct,
          velocidad: t.fase === 'bajando' ? t.velocidad || 0 : 0, eta: t.fase === 'bajando' && t.eta != null ? t.eta : null,
          detalle: t.fase === 'procesando' ? tr('Converting', 'Convirtiendo') : null,
          mostrar: () => aYt('mostrar', t.trabajo), cancelar: () => aYt('cancelar', t.trabajo),
        });
      } else if (tareas.get(k)?.estado === 'va') {
        if (t.fase === 'cancelada') sacar(k);
        else poner(k, { estado: t.fase === 'hecha' ? 'bien' : 'error', nombre: t.nombre || t.titulo || t.id, detalle: null });
      }
    }
    for (const [k, t] of [...tareas]) if (k.startsWith('yt:') && t.estado === 'va' && !vistos.has(k)) sacar(k);
  };
  Services.cpmm.addMessageListener('zen-descargas:a-pagina', deYt);
  dejar.push(() => Services.cpmm.removeMessageListener('zen-descargas:a-pagina', deYt));

  // --- La animacion de descarga de Zen ----------------------------------------------------
  // Dos avisos de lo mismo sobran. Se apaga en la rama de VALORES POR DEFECTO: no toca
  // lo que el usuario haya elegido y se deshace sola si el mod se quita.
  const animacionDeZen = () => {
    if (cerrada) return;
    const rama = Services.prefs.getDefaultBranch('');
    try {
      if (Services.prefs.getPrefType(PREF_FABRICA) === Services.prefs.PREF_INVALID) rama.setBoolPref(PREF_FABRICA, rama.getBoolPref(PREF_ZEN));
      rama.setBoolPref(PREF_ZEN, encendida() && pref(PREF.descargas, true) ? false : rama.getBoolPref(PREF_FABRICA));
    } catch (e) { /* Zen le cambio el nombre: se quedan las dos */ }
  };

  // --- Cuando mirar otra vez ----------------------------------------------------------------
  const revisar = () => {
    animacionDeZen();
    if (!pref(PREF.descargas, true) || !encendida()) { tareas.clear(); actualizar(false); }
    if (!pref(PREF.musica, true)) quitar('musica');
    repasar();
  };
  const vigilarPrefs = { observe() { setTimeout(() => { if (!cerrada) revisar(); }, 300); } };   // Zen recarga las hojas despues de la pref
  for (const p of ['zen.isla.', PREF_MODS, 'zen.themes.disable-all']) {
    Services.prefs.addObserver(p, vigilarPrefs);
    dejar.push(() => Services.prefs.removeObserver(p, vigilarPrefs));
  }
  for (const ms of [0, 1500, 5000]) setTimeout(animacionDeZen, ms);   // las hojas de los mods entran tarde

  // Al cambiar de ventana, la que deja de ser la activa se recoge y la otra sigue.
  for (const t of ['activate', 'deactivate']) escuchar(window, t, () => setTimeout(() => {
    for (const w of Services.wm.getEnumerator('navigator:browser')) w.ZenIsla?.repasar();
  }, 0));
  let pedido = 0;
  const recolocar = () => {
    if (raiz.hidden || pedido) return;
    pedido = requestAnimationFrame(() => { pedido = 0; if (actual && !cerrada && colocar(true)) ajustar(380, 0.1); });
  };
  escuchar(window, 'TabSelect', () => {
    const m = avisos.get('musica');
    if (m && gBrowser.selectedBrowser.browsingContext?.mediaController === m.ctl) quitar('musica');
    recolocar();
  });
  for (const t of ['resize', 'ZenViewSplitter:SplitViewActivated', 'ZenViewSplitter:SplitViewDeactivated']) escuchar(window, t, recolocar);
  const talla = new ResizeObserver(recolocar);
  talla.observe(gBrowser.tabpanels);
  dejar.push(() => talla.disconnect());

  const fin = () => {
    if (cerrada) return;
    for (const a of avisos.values()) a.alQuitar?.();
    cerrada = true;
    for (const t of [reloj, espera, naciendo]) clearTimeout(t);
    for (const f of dejar.splice(0)) { try { f(); } catch (e) { /* cada uno por su cuenta */ } }
    delete window.ZenIsla;
  };
  window.addEventListener('unload', fin, { once: true });
  window.ZenIsla = {
    fin, sonar, callar, repasar, privada,
    get estado() { return { oculta: raiz.hidden, clave: actual?.clave || null, modo: cuerpo.getAttribute('modo'), abierta: dentro, avisos: [...avisos.keys()], tareas: tareas.size, est: { ...est }, lugar: { ...lugar } }; },
  };
})();
