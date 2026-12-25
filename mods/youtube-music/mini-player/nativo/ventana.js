// Zen Mini — la app de YouTube Music convertida en un widget.
//
// Lo carga el cargador nativo en cada ventana, pero solo hace algo en las de aplicacion
// web ([taskbartab]) y solo mientras esten en music.youtube.com.
//
//   Ventana   encoger, volver, quedarse encima y recordar el sitio
//   Pagina    preguntar por el tiempo, el volumen y la letra (proceso.js)
//   Pintar    portada, texto, letra, progreso y volumen
//
// EL WIDGET VA EN LA VENTANA, NO EN LA PAGINA. Es una capa opaca encima de YouTube
// Music, que sigue vivo y con el foco debajo: sus atajos de teclado siguen valiendo y el
// widget no depende de sus cambios de diseno.
//
// SE ARRASTRA A MANO, no con -moz-window-dragging: en Windows esa zona deja de ser de la
// pagina y se pierde el :hover, que es lo que ensena los controles.
//
// EL TAMANO DE ANTES SE GUARDA EN UNA PREF, no solo en memoria: Zen recuerda el ultimo
// tamano de la ventana, y cerrar la app siendo widget la abriria diminuta para siempre.

'use strict';

(() => {
  // <puro>
  const Puro = {
    // La nueva caja, creciendo desde la esquina mas cercana al borde de la pantalla: un
    // widget pegado abajo a la derecha crece hacia arriba y no se sale.
    encajar(caja, w, h, p) {
      const der = caja.x + caja.w / 2 > p.x + p.w / 2;
      const aba = caja.y + caja.h / 2 > p.y + p.h / 2;
      const x = der ? caja.x + caja.w - w : caja.x;
      const y = aba ? caja.y + caja.h - h : caja.y;
      return { x: Math.round(Math.max(p.x, Math.min(x, p.x + p.w - w))), y: Math.round(Math.max(p.y, Math.min(y, p.y + p.h - h))), w, h };
    },
    // La linea que toca en el segundo t, o -1 antes de la primera.
    linea(lineas, t) {
      let a = 0;
      let b = lineas.length;
      while (a < b) { const m = (a + b) >> 1; if (lineas[m].i <= t) a = m + 1; else b = m; }
      return a - 1;
    },
    reloj(s) {
      s = Math.max(0, Math.floor(s || 0));
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      return `${h ? h + ':' + String(m).padStart(2, '0') : m}:${String(s % 60).padStart(2, '0')}`;
    },
    // El dibujo del altavoz para un volumen de 0 a 100.
    nivel(v) { return v <= 0 ? 'mudo' : v < 34 ? 'bajo' : v < 67 ? 'medio' : 'alto'; },
    // La mayor portada http(s); a las de Google se les pide un buen tamano.
    arte(lista) {
      const lado = (a) => parseInt(String(a.sizes || ''), 10) || 0;
      const v = [...(lista || [])].filter((a) => a && /^https?:\/\//i.test(a.src || ''));
      if (!v.length) return '';
      const s = v.reduce((m, a) => (lado(a) >= lado(m) ? a : m)).src;
      return /^https:\/\/[^/]+\.(googleusercontent|ggpht)\.com\//.test(s) ? s.replace(/=w\d+-h\d+/, '=w720-h720') : s;
    },
    // Oscurece solo lo que haga falta para que el blanco se lea encima (WCAG, 5:1 o mas).
    oscurecer(p) {
      const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
      const srgb = (x) => 255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);
      for (let k = 0; k < p.length; k += 4) {
        const c = [lin(p[k]), lin(p[k + 1]), lin(p[k + 2])];
        const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        const max = 0.05 + 0.06 * l;
        if (l > max) for (let j = 0; j < 3; j++) p[k + j] = srgb(c[j] * max / l);
      }
      return p;
    },
  };
  // </puro>
  if (typeof window === 'undefined') { globalThis.ZenMiniPuro = Puro; return; }

  const D = document;
  const raizDoc = D.documentElement;
  if (!raizDoc.hasAttribute('taskbartab')) return;
  window.ZenMini?.fin();

  const HTML = 'http://www.w3.org/1999/xhtml';
  const SVG = 'http://www.w3.org/2000/svg';
  const LADO = 320;
  const ALTO_LETRA = 560;
  const P = { boton: 'zen.mini.boton', encima: 'zen.mini.encima', letra: 'zen.mini.con-letra', sobre: 'zen.mini.letra-encima', sitio: 'zen.mini.sitio', antes: 'zen.mini.antes' };
  const dejar = [];
  let acabado = false;

  const registrar = (m) => { try { Services.console.logStringMessage('[mini] ' + m); } catch (e) { /* nada */ } };
  const pref = (p, d) => { try { return Services.prefs.getBoolPref(p, d); } catch (e) { return d; } };
  const leerJson = (p) => { try { return JSON.parse(Services.prefs.getStringPref(p, '')); } catch (e) { return null; } };
  const tr = (en, es) => {
    let f = 'auto';
    try { f = Services.prefs.getStringPref('zen.mods.idioma', 'auto'); } catch (e) { /* auto */ }
    if (f !== 'es' && f !== 'en') f = /^es\b/i.test(Services.locale.appLocaleAsBCP47) ? 'es' : 'en';
    return f === 'es' ? es : en;
  };
  const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
  const escuchar = (o, t, f, op) => { o.addEventListener(t, f, op); dejar.push(() => o.removeEventListener(t, f, op)); };
  const el = (t, clase, ...hijos) => { const e = D.createElementNS(HTML, t); if (clase) e.className = clase; e.append(...hijos); return e; };
  const cssPuesto = () => getComputedStyle(raizDoc).getPropertyValue('--mini-activo').trim() === '1';
  const navegador = () => gBrowser.selectedBrowser;
  const enYtm = () => { try { return navegador().currentURI.host === 'music.youtube.com'; } catch (e) { return false; } };
  const control = () => navegador().browsingContext?.mediaController || null;

  // --- La pagina ------------------------------------------------------------------------
  const MIO = Services.uuid.generateUUID().toString().slice(1, 9);
  const esperas = new Map();
  let nPedido = 0;
  const pedir = (tipo, v, ms = 1500) => new Promise((listo) => {
    const bc = navegador().browsingContext;
    const wg = bc && bc.currentWindowGlobal;
    if (!wg) { listo(null); return; }
    const id = `${MIO}:${++nPedido}`;
    const plazo = setTimeout(() => { esperas.delete(id); listo(null); }, ms);
    esperas.set(id, (r) => { clearTimeout(plazo); esperas.delete(id); listo(r); });
    const datos = { id, bc: bc.id, tipo, v };
    for (let i = 0; i < Services.ppmm.childCount; i++) {
      const p = Services.ppmm.getChildAt(i);
      if (p.osPid === wg.osPid) { p.sendAsyncMessage('zen-mini:pedir', datos); return; }
    }
    Services.ppmm.broadcastAsyncMessage('zen-mini:pedir', datos);
  });
  const alResponder = ({ data }) => { const f = data && esperas.get(data.id); if (f) f(data.r); };
  Services.ppmm.addMessageListener('zen-mini:respuesta', alResponder);
  dejar.push(() => Services.ppmm.removeMessageListener('zen-mini:respuesta', alResponder));

  // --- Siempre encima ----------------------------------------------------------------------
  // Gecko solo sabe hacerlo al ABRIR una ventana; para una abierta se le pide a Windows.
  const ponerEncima = (si) => {
    if (Services.appinfo.OS !== 'WINNT') return false;
    let lib;
    try {
      const { ctypes } = ChromeUtils.importESModule('resource://gre/modules/ctypes.sys.mjs');
      const h = window.docShell.treeOwner.QueryInterface(Ci.nsIInterfaceRequestor).getInterface(Ci.nsIBaseWindow).nativeHandle;
      if (!/^0x[0-9a-f]+$/i.test(h)) return false;
      lib = ctypes.open('user32.dll');
      const f = lib.declare('SetWindowPos', ctypes.winapi_abi, ctypes.int, ctypes.intptr_t, ctypes.intptr_t, ctypes.int, ctypes.int, ctypes.int, ctypes.int, ctypes.uint32_t);
      return !!f(ctypes.intptr_t(h), ctypes.intptr_t(si ? -1 : -2), 0, 0, 0, 0, 0x13); // sin mover, sin tamano, sin activar
    } catch (e) { registrar('no pude dejarla encima: ' + e); return false; } finally { try { lib?.close(); } catch (e) { /* nada */ } }
  };

  // --- Piezas -------------------------------------------------------------------------------
  const TRAZOS = {
    ant: '<path d="M11.2 6.3v11.4c0 .7-.8 1.1-1.4.7L2 12.8a1 1 0 0 1 0-1.6l7.8-5.6c.6-.4 1.4 0 1.4.7zm10.8 0v11.4c0 .7-.8 1.1-1.4.7l-7.8-5.6a1 1 0 0 1 0-1.6l7.8-5.6c.6-.4 1.4 0 1.4.7z" class="ll"/>',
    sig: '<path d="M12.8 6.3v11.4c0 .7.8 1.1 1.4.7l7.8-5.6a1 1 0 0 0 0-1.6l-7.8-5.6c-.6-.4-1.4 0-1.4.7zM2 6.3v11.4c0 .7.8 1.1 1.4.7l7.8-5.6a1 1 0 0 0 0-1.6L3.4 5.6C2.800 5.200 2 5.600 2 6.300z" class="ll"/>',
    tocar: '<path d="M6 4.300v15.400c0 1 1.100 1.600 2 1.100l12.600-7.700a1.300 1.300 0 0 0 0-2.200L8 3.200c-.9-.5-2 .1-2 1.100z" class="ll"/>',
    pausa: '<rect x="5" y="3.500" width="5" height="17" rx="1.600" class="ll"/><rect x="14" y="3.500" width="5" height="17" rx="1.600" class="ll"/>',
    letra: '<path d="M6 4h12a3 3 0 0 1 3 3v7.500a3 3 0 0 1-3 3h-5.500l-4 3.300c-.5.4-1.200.1-1.200-.6v-2.700H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z"/><path d="M8 12.700c1.700-.4 2.900-1.700 2.900-3.500a1.500 1.500 0 1 0-1.500 1.500M13.500 12.700c1.700-.4 2.900-1.700 2.900-3.500a1.500 1.500 0 1 0-1.500 1.500"/>',
    pin: '<path d="M9 3.500h6l-.7 6 3.200 3.300v1.700h-11v-1.700l3.200-3.300zM12 14.500v6"/>',
    crecer: '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>',
    cerrar: '<path d="M6 6l12 12M18 6L6 18"/>',
    mudo: '<path d="M4 9.500h2.800L11 6v12l-4.200-3.500H4z" class="ll"/><path d="M15 9.500l5 5M20 9.500l-5 5"/>',
    bajo: '<path d="M4 9.500h2.800L11 6v12l-4.200-3.500H4z" class="ll"/><path d="M14.500 9.300a4 4 0 0 1 0 5.400"/>',
    medio: '<path d="M4 9.500h2.800L11 6v12l-4.200-3.500H4z" class="ll"/><path d="M14.500 9.300a4 4 0 0 1 0 5.400M17.300 6.800a7.500 7.500 0 0 1 0 10.400"/>',
    alto: '<path d="M3 9.500h2.800L10 6v12l-4.200-3.500H3z" class="ll"/><path d="M13.500 9.300a4 4 0 0 1 0 5.400M16.300 6.800a7.500 7.500 0 0 1 0 10.400M19 4.500a11 11 0 0 1 0 15"/>',
    cola: '<path d="M4 6h16M4 11.500h9M4 17h9"/><path d="M16.500 12.200v6.600c0 .5.5.8.9.5l4.700-3.300a.6.6 0 0 0 0-1l-4.700-3.300c-.4-.3-.9 0-.9.500z" class="ll"/>',
    lupa: '<circle cx="10.500" cy="10.500" r="6.500"/><path d="M15.500 15.500L20.500 20.500"/>',
    visto: '<path d="M5 12.500l4.500 4.500L19 7"/>',
    nota: '<path d="M9 18V5.500l10-2V16"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/>',
    mini: '<rect x="3" y="4.500" width="18" height="15" rx="3"/><rect x="11.500" y="11" width="6.500" height="5.500" rx="1.400" class="ll"/>',
  };
  const icono = (n) => D.importNode(new DOMParser().parseFromString(`<svg xmlns="${SVG}" viewBox="0 0 24 24" class="zm-icono" aria-hidden="true">${TRAZOS[n]}</svg>`, 'image/svg+xml').documentElement, true);
  const nombrar = (b, t) => { b.title = t; b.setAttribute('aria-label', t); };
  const boton = (n, texto, clase, f) => {
    const b = el('button', 'zm-boton ' + clase, icono(n));
    b.type = 'button';
    nombrar(b, texto);
    b.addEventListener('click', f);
    return b;
  };
  // Una barra de iOS: fina, y se engrosa al tocarla. `alSoltar` llega una vez, al final.
  const barra = (clase, texto, alMover, alSoltar) => {
    const lleno = el('i');
    const b = el('div', 'zm-barra ' + clase, el('div', 'zm-via', lleno), el('span', 'zm-pomo'));
    let agarrada = false;
    b.tabIndex = 0;
    b.setAttribute('role', 'slider');
    b.setAttribute('aria-label', texto);
    b.setAttribute('aria-valuemin', '0');
    b.setAttribute('aria-valuemax', '100');
    const api = {
      nodo: b, valor: 0,
      get agarrada() { return agarrada; },
      poner(x) { api.valor = Math.min(1, Math.max(0, x || 0)); b.style.setProperty('--x', api.valor); b.setAttribute('aria-valuenow', String(Math.round(api.valor * 100))); },
    };
    const leer = (e) => { const r = b.firstChild.getBoundingClientRect(); api.poner((e.clientX - r.x) / r.width); alMover(api.valor); };
    b.addEventListener('pointerdown', (e) => { if (e.button) return; e.stopPropagation(); agarrada = true; b.setPointerCapture(e.pointerId); b.setAttribute('viva', ''); leer(e); });
    b.addEventListener('pointermove', (e) => { if (agarrada) leer(e); });
    const suelta = () => { if (!agarrada) return; agarrada = false; b.removeAttribute('viva'); alSoltar(api.valor); };
    b.addEventListener('pointerup', suelta);
    b.addEventListener('pointercancel', suelta);
    b.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05 }[e.key];
      if (!d) return;
      e.preventDefault();
      e.stopPropagation();
      api.poner(api.valor + d);
      alMover(api.valor);
      alSoltar(api.valor);
    });
    return api;
  };

  let ui = null;      // los nodos del widget, solo mientras existe
  let sesion = null;  // lo que suena: { t, dur, cuando, suena, ... }
  let letra = null;
  // Que se ve: '' la portada, 'encima' la letra sobre ella, 'letra' la vista completa,
  // 'cola' lo que sigue y 'buscar' el buscador. Los dos ultimos son de paso: al cerrarlos
  // se vuelve a la de antes.
  let vista = '';
  let previa = '';
  const conLetra = () => vista === 'letra' || vista === 'encima';
  const dePaso = (v) => v === 'cola' || v === 'buscar';
  const grande = () => vista === 'letra' || dePaso(vista);
  const vistaGuardada = () => (pref(P.letra, false) ? (pref(P.sobre, false) ? 'encima' : 'letra') : '');
  let ocupado = false;

  const montar = () => {
    const u = {};
    u.fondo = el('div', 'zm-fondo');
    u.foto = el('div', 'zm-foto', el('div', 'zm-sinfoto', icono('nota')));
    u.capas = el('div', 'zm-capas');
    u.foto.append(u.capas);
    u.titulo = el('div', 'zm-titulo');
    u.artista = el('div', 'zm-artista');
    u.lista = el('div', 'zm-lista');
    u.aviso = el('div', 'zm-aviso');
    u.letra = el('div', 'zm-letra', u.lista, u.aviso);
    u.va = el('span');
    u.queda = el('span');
    u.progreso = barra('zm-progreso', tr('Position', 'Posición'),
      (x) => escribirTiempo(x * (sesion?.dur || 0)),
      (x) => { if (sesion?.dur) irA(x * sesion.dur); });
    u.volumen = barra('zm-volumen', tr('Volume', 'Volumen'), (x) => { pintarVolumen(x); mandarVolumen(x * 100); }, () => {});
    u.mudo = boton('medio', '', 'zm-mudo', silenciar);
    u.cuanto = el('span', 'zm-cuanto');
    u.play = boton('tocar', '', 'zm-play', alternar);
    u.ant = boton('ant', tr('Previous', 'Anterior'), 'zm-salto', () => orden((c) => c.prevTrack()));
    u.sig = boton('sig', tr('Next', 'Siguiente'), 'zm-salto', () => orden((c) => c.nextTrack()));
    u.verLetra = boton('letra', tr('Lyrics', 'Letra'), 'zm-chico', () => menu(u.menu.hidden));
    u.verLetra.setAttribute('aria-haspopup', 'menu');
    u.menu = el('div', 'zm-menu', ...[
      ['encima', tr('Over the cover', 'Sobre la portada')], ['letra', tr('Full view', 'Vista completa')], ['', tr('No lyrics', 'Sin letra')],
    ].map(([v, t]) => {
      const b = el('button', 'zm-opcion', el('span', '', t), icono('visto'));
      b.type = 'button';
      b.dataset.v = v;
      b.setAttribute('role', 'menuitemradio');
      b.addEventListener('click', () => { menu(false); ver(v); });
      return b;
    }));
    u.menu.setAttribute('role', 'menu');
    u.menu.hidden = true;
    u.verCola = boton('cola', tr('Up next', 'A continuación'), 'zm-chico', () => ver(vista === 'cola' ? previa : 'cola'));
    u.filas = el('div', 'zm-filas');
    u.cola = el('div', 'zm-cola', el('div', 'zm-rotulo', tr('Up next', 'A continuación')), u.filas);
    u.buscar = boton('lupa', tr('Search', 'Buscar'), 'zm-chico', () => ver(vista === 'buscar' ? previa : 'buscar'));
    u.campo = el('input', 'zm-campo');
    u.campo.type = 'text';
    u.campo.maxLength = 200;
    u.campo.spellcheck = false;
    u.campo.placeholder = tr('Songs, artists, videos', 'Canciones, artistas, videos');
    u.campo.setAttribute('aria-label', tr('Search YouTube Music', 'Buscar en YouTube Music'));
    u.campo.addEventListener('input', () => { clearTimeout(relojBusca); relojBusca = setTimeout(buscar, 350); });
    u.borrar = boton('cerrar', tr('Clear', 'Borrar'), 'zm-borrar', () => { u.campo.value = ''; buscar(); u.campo.focus(); });
    u.sale = el('div', 'zm-filas');
    u.busca = el('div', 'zm-busca', el('div', 'zm-caja', icono('lupa'), u.campo, u.borrar), u.sale);
    u.busca.addEventListener('keydown', teclaBusca);
    u.crecer = boton('crecer', tr('Back to the full app', 'Volver a la app completa'), 'zm-chico', () => volver());
    u.pin = boton('pin', tr('Keep on top', 'Siempre encima'), 'zm-chico', () => Services.prefs.setBoolPref(P.encima, !pref(P.encima, true)));
    u.cerrar = boton('cerrar', tr('Close', 'Cerrar'), 'zm-chico', () => window.close());
    if (Services.appinfo.OS !== 'WINNT') u.pin.hidden = true;
    u.raiz = el('div', '', u.fondo, u.foto, el('div', 'zm-velo'), u.letra, u.cola, u.busca,
      el('div', 'zm-arriba', u.cerrar, el('span', 'zm-hueco'), u.buscar, u.pin, u.crecer),
      el('div', 'zm-texto', u.titulo, u.artista),
      el('div', 'zm-pie',
        u.progreso.nodo, el('div', 'zm-tiempos', u.va, u.queda),
        el('div', 'zm-mandos', u.verLetra, u.ant, u.play, u.sig, u.verCola),
        el('div', 'zm-sonido', u.mudo, u.volumen.nodo, u.cuanto)),
      u.menu);
    u.raiz.id = 'zen-mini';
    u.raiz.setAttribute('role', 'region');
    u.raiz.setAttribute('aria-label', tr('YouTube Music mini player', 'Minirreproductor de YouTube Music'));
    arrastrable(u.raiz);
    // El foco se queda en la pagina, salvo para escribir: sus atajos siguen valiendo.
    u.raiz.addEventListener('mousedown', (e) => { if (e.target !== u.campo) e.preventDefault(); });
    u.raiz.addEventListener('contextmenu', (e) => e.preventDefault());
    u.raiz.addEventListener('wheel', rueda, { passive: false });
    u.lista.addEventListener('click', (e) => {
      const n = e.target.closest('.zm-linea');
      if (n && letra?.sincronizada) irA(Math.max(0, letra.lineas[Number(n.dataset.i)].i + letra.desfase));
    });
    u.raiz.addEventListener('pointerdown', (e) => { if (!u.menu.hidden && !u.menu.contains(e.target) && !u.verLetra.contains(e.target)) menu(false); }, true);
    u.raiz.addEventListener('mouseleave', () => { menu(false); centrarLetra(); });
    u.raiz.addEventListener('mouseenter', () => centrarLetra());
    new ResizeObserver(() => centrarLetra(true)).observe(u.letra); // la ventana se puede estirar
    D.body.append(u.raiz);
    return u;
  };

  const menu = (si) => {
    if (!ui || ui.menu.hidden === !si) return;
    ui.menu.hidden = !si;
    ui.raiz.toggleAttribute('menu', si);
    ui.verLetra.setAttribute('aria-expanded', String(si));
    if (si && !quieto()) ui.menu.animate({ opacity: [0, 1], transform: ['scale(.86)', 'none'] }, { duration: 260, easing: 'cubic-bezier(.32,.72,0,1)' });
  };

  const arrastrable = (nodo) => {
    let de = null;
    nodo.addEventListener('pointerdown', (e) => {
      if (e.button || e.target.closest('button, input, .zm-barra, .zm-linea[toca]')) return;
      de = { x: e.screenX - window.screenX, y: e.screenY - window.screenY };
      nodo.setPointerCapture(e.pointerId);
    });
    nodo.addEventListener('pointermove', (e) => { if (de) window.moveTo(e.screenX - de.x, e.screenY - de.y); });
    const suelta = () => { if (de) { de = null; guardarSitio(); } };
    nodo.addEventListener('pointerup', suelta);
    nodo.addEventListener('pointercancel', suelta);
  };

  // --- Volumen ----------------------------------------------------------------------------
  // Una orden a la vez: lo que se mueva mientras contesta se queda en el ultimo valor.
  let volPide = null;
  let volVa = false;
  const mandarVolumen = async (v) => {
    volPide = v;
    if (volVa) return;
    volVa = true;
    while (volPide != null) { const x = volPide; volPide = null; await pedir('volumen', x); }
    volVa = false;
  };
  // El altavoz dice cuanto suena y, al pulsarlo, calla y vuelve a donde estaba.
  let antesMudo = 0;
  let nivel = '';
  const pintarVolumen = (x) => {
    ui.volumen.poner(x);
    const v = Math.round(ui.volumen.valor * 100);
    ui.cuanto.textContent = v + ' %';
    const n = Puro.nivel(v);
    if (n === nivel && ui.mudo.title) return;
    nivel = n;
    ui.mudo.replaceChildren(icono(n));
    nombrar(ui.mudo, v ? tr('Mute', 'Silenciar') : tr('Unmute', 'Quitar el silencio'));
  };
  function silenciar() {
    const x = ui.volumen.valor;
    if (x) antesMudo = x;
    const a = x ? 0 : antesMudo || 0.5;
    pintarVolumen(a);
    mandarVolumen(a * 100);
  }
  let resto = 0;
  const rueda = (e) => {
    if (e.ctrlKey || !ui || e.target.closest('.zm-filas, .zm-letra[fija]')) return; // esas dos se desplazan
    e.preventDefault();
    resto += e.deltaMode === 0 ? e.deltaY / 40 : Math.sign(e.deltaY);
    const pasos = Math.trunc(resto);
    if (!pasos) return;
    resto -= pasos;
    pintarVolumen(ui.volumen.valor - pasos * 0.05);
    ui.raiz.setAttribute('sonando', '');
    clearTimeout(rueda.t);
    rueda.t = setTimeout(() => { ui?.raiz.removeAttribute('sonando'); centrarLetra(); }, 900);
    mandarVolumen(ui.volumen.valor * 100);
  };

  // --- Reproduccion -------------------------------------------------------------------------
  const orden = (f) => {
    const c = control();
    try { if (c?.isActive) f(c); } catch (e) { registrar('el reproductor no respondio: ' + e); }
    setTimeout(refrescar, 250);
  };
  function alternar() {
    const c = control();
    if (c?.isActive) orden(() => (c.isPlaying ? c.pause('user') : c.play()));
    else pedir('tocar').then(() => setTimeout(refrescar, 250));
  }
  const irA = async (t) => {
    if (sesion) { Object.assign(sesion, { t, marca: performance.now() }); pintarTiempo(); seguirLetra(true); }
    await pedir('ir', t);
    setTimeout(refrescar, 200);
  };
  const ahora = () => (sesion ? Math.min(sesion.dur || Infinity, sesion.t + (sesion.suena ? (performance.now() - sesion.marca) / 1000 : 0)) : 0);
  const escribirTiempo = (t) => {
    ui.va.textContent = Puro.reloj(t);
    ui.queda.textContent = '-' + Puro.reloj((sesion?.dur || 0) - t);
  };
  const pintarTiempo = () => {
    if (!ui || ui.progreso.agarrada) return;
    const t = ahora();
    ui.progreso.poner(sesion?.dur ? t / sesion.dur : 0);
    escribirTiempo(t);
  };

  // Una pregunta por segundo, y solo mientras hay widget.
  let turno = 0;
  const refrescar = async () => {
    if (!ui) return;
    const mio = ++turno;
    const e = await pedir('estado', { cola: vista === 'cola' });
    if (!ui || mio !== turno) return;
    if (!e) { pintarTema(); return; }
    e.marca = performance.now() - Math.min(500, Math.max(0, Date.now() - e.cuando));
    // `suena` es si corre el tiempo de la cancion; en un anuncio esta parado, pero se oye.
    const c = control();
    e.tocando = c?.isActive ? c.isPlaying : e.suena;
    if (e.anuncio) e.suena = false;
    const antes = sesion;
    sesion = e;
    ui.raiz.toggleAttribute('anuncio', e.anuncio);
    if (!antes || antes.tocando !== e.tocando || !ui.play.title) {
      ui.play.replaceChildren(icono(e.tocando ? 'pausa' : 'tocar'));
      nombrar(ui.play, e.tocando ? tr('Pause', 'Pausa') : tr('Play', 'Reproducir'));
    }
    if (e.vol.mudo && e.vol.v && !antesMudo) antesMudo = e.vol.v / 100;
    if (!ui.volumen.agarrada && !volVa) pintarVolumen(e.vol.mudo ? 0 : e.vol.v / 100);
    pintarTema();
    pintarTiempo();
    if (!antes || antes.firma !== e.firma || antes.anuncio !== e.anuncio || !letra) await traerLetra();
    if (vista === 'cola' && e.cola !== null && e.cola !== firmaCola) await traerCola(e.cola);
    if (!ui) return;
    seguirLetra(antes && Math.abs(antes.t + (antes.suena ? (e.marca - antes.marca) / 1000 : 0) - e.t) > 1.2);
  };

  // --- Portada, titulo y fondo ----------------------------------------------------------------
  const remota = (u, n) => 'moz-remote-image://?' + new URLSearchParams({ url: u, width: n, height: n });
  let arteVa = '';
  const pintarTema = async () => {
    let m = null;
    try { const c = control(); m = c?.isActive ? c.getMetadata() : null; } catch (e) { /* aun nada */ }
    const titulo = m?.title || sesion?.titulo || tr('Nothing playing', 'No suena nada');
    const artista = m?.title ? m.artist || '' : sesion?.artista || '';
    if (ui.titulo.textContent !== titulo) ui.titulo.textContent = titulo;
    if (ui.artista.textContent !== artista) ui.artista.textContent = artista;
    ui.titulo.title = titulo;
    if (sesion?.anuncio) return; // la imagen de un anuncio no se pinta
    const suya = Puro.arte(m?.artwork);
    // La miniatura de otro video es la de un anuncio que la pagina aun no ha declarado.
    const id = (/^https:\/\/i\d*\.ytimg\.com\/vi(?:_webp)?\/([\w-]{11})\//.exec(suya) || [])[1];
    if (id && sesion?.video && id !== sesion.video) return;
    const src = suya || (sesion?.video ? `https://i.ytimg.com/vi/${encodeURIComponent(sesion.video)}/hqdefault.jpg` : '');
    if (!src || src === arteVa) return;
    arteVa = src;
    try {
      const img = new Image();
      img.src = remota(src, 720);
      await img.decode();
      const l = Math.min(img.naturalWidth, img.naturalHeight); // las de YouTube vienen 16:9
      const c = el('canvas');
      c.width = c.height = 32;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(img, (img.naturalWidth - l) / 2, (img.naturalHeight - l) / 2, l, l, 0, 0, 32, 32);
      const d = x.getImageData(0, 0, 32, 32);
      Puro.oscurecer(d.data);
      x.putImageData(d, 0, 0);
      if (!ui || arteVa !== src) return;
      fundir(ui.capas, img.src);
      fundir(ui.fondo, c.toDataURL());
    } catch (e) { if (arteVa === src) arteVa = ''; }
  };
  const fundir = (padre, url) => {
    const n = el('div');
    n.style.backgroundImage = `url("${url}")`;
    padre.append(n);
    const limpiar = () => { while (n.parentNode === padre && padre.firstElementChild !== n) padre.firstElementChild.remove(); };
    if (quieto() || padre.childElementCount === 1) { limpiar(); return; }
    n.animate({ opacity: [0, 1] }, { duration: 700, easing: 'cubic-bezier(.22,1,.36,1)' }).finished.then(limpiar, () => {});
  };

  // --- La letra ----------------------------------------------------------------------------------
  let activa = -2;
  let relojLinea = 0;
  const traerLetra = async () => {
    if (!conLetra()) { letra = null; return; }
    const r = await pedir('letra');
    if (!ui) return;
    letra = r || { lineas: [], sin: true };
    activa = -2;
    const hay = letra.lineas.length > 0 && !sesion?.anuncio;
    ui.letra.toggleAttribute('hay', hay);
    ui.letra.toggleAttribute('fija', hay && !letra.sincronizada);
    ui.aviso.textContent = hay ? '' : sesion?.anuncio ? tr('Ad', 'Anuncio')
      : letra.sin ? tr('Lyrics need the Live Lyrics mod', 'La letra necesita el mod Live Lyrics')
        : letra.mensaje || tr('No lyrics for this song', 'Esta canción no tiene letra');
    ui.lista.replaceChildren(...(hay ? letra.lineas : []).map((x, i) => {
      const n = el('div', 'zm-linea', x.p || !x.t ? '• • •' : x.t);
      n.dataset.i = i;
      n.toggleAttribute('toca', letra.sincronizada);
      n.toggleAttribute('pausa', x.p || !x.t);
      n.toggleAttribute('larga', !x.p && (x.t || '').length > 44);
      return n;
    }));
    ui.lista.style.transform = '';
    ui.letra.scrollTop = 0;
  };
  // La linea que suena va en el centro de lo que se ve: con los mandos puestos, la letra
  // sobre la portada solo tiene la parte de arriba.
  const centrarLetra = (salto) => {
    if (!ui || !letra?.sincronizada || activa === -2) return;
    const n = ui.lista.children[Math.max(0, activa)];
    if (!n) return;
    const tapada = vista === 'encima' && ui.raiz.matches(':is(:hover, :focus-within, [sonando], [menu])');
    ui.lista.toggleAttribute('salto', !!salto);
    ui.lista.style.transform = `translateY(${Math.round(ui.letra.clientHeight * (tapada ? 0.32 : vista === 'encima' ? 0.5 : 0.47) - n.offsetTop - n.offsetHeight / 2)}px)`;
  };
  // Sin bucle: se calcula cuando empieza la linea siguiente y se duerme hasta entonces.
  const seguirLetra = (salto) => {
    clearTimeout(relojLinea);
    if (!ui || !conLetra() || !letra?.sincronizada || !letra.lineas.length || sesion?.anuncio) return;
    const t = ahora() - letra.desfase;
    const i = Puro.linea(letra.lineas, t + 0.12); // el ojo llega antes que el oido
    if (i !== activa) {
      const nodos = ui.lista.children;
      nodos[activa]?.removeAttribute('activa');
      nodos[i]?.setAttribute('activa', '');
      const primera = activa === -2;
      activa = i;
      centrarLetra(!!salto || primera);
    }
    const sig = letra.lineas[i + 1];
    if (sig && sesion.suena) relojLinea = setTimeout(() => seguirLetra(false), Math.max(30, (sig.i - 0.12 - t) * 1000));
  };

  // --- Lo que sigue ------------------------------------------------------------------------------
  let firmaCola = null;
  const traerCola = async (firma) => {
    const r = await pedir('cola');
    if (!ui || vista !== 'cola') return;
    if (r) firmaCola = firma;
    ui.filas.replaceChildren(...(r || []).map((x) => fila(x, async (b) => {
      b.setAttribute('va', '');
      if (!(await pedir('saltar', { i: x.i, video: x.video }))) registrar('esa cancion ya no esta en la cola');
      firmaCola = null;
      setTimeout(refrescar, 300);
    })));
    if (!ui.filas.childElementCount) ui.filas.append(el('div', 'zm-nada', tr('Nothing else in the queue', 'No hay más canciones en la cola')));
    ui.filas.scrollTop = 0;
  };
  const fila = (x, alPulsar) => {
    const foto = el('span', 'zm-mini', icono('nota'));
    if (x.img) {
      const img = el('img');
      img.loading = 'lazy';
      img.alt = '';
      img.src = remota(x.img, 88);
      img.addEventListener('error', () => img.remove());
      foto.append(img);
    }
    const b = el('button', 'zm-fila', foto, el('span', 'zm-dos', el('span', 'zm-titulo', x.titulo), el('span', 'zm-artista', x.artista)), el('span', 'zm-dura', x.dur));
    b.type = 'button';
    b.title = x.artista ? `${x.titulo} · ${x.artista}` : x.titulo;
    b.addEventListener('click', () => alPulsar(b));
    return b;
  };

  // --- El buscador --------------------------------------------------------------------------------
  let relojBusca = 0;
  let nBusca = 0;
  let buscado = '';
  const avisoBusca = (t) => { ui.sale.replaceChildren(el('div', 'zm-nada', t)); ui.sale.scrollTop = 0; };
  async function buscar() {
    clearTimeout(relojBusca);
    if (!ui) return;
    const q = ui.campo.value.trim();
    ui.borrar.hidden = !ui.campo.value;
    if (q && q === buscado) return;
    const mio = ++nBusca; // la respuesta de una busqueda vieja no pisa a la nueva
    buscado = q;
    ui.sale.removeAttribute('espera');
    if (!q) { avisoBusca(tr('Search for something to play', 'Busca algo para escuchar')); return; }
    if (!ui.sale.querySelector('.zm-fila')) avisoBusca(tr('Searching…', 'Buscando…'));
    ui.sale.setAttribute('espera', '');
    const r = await pedir('buscar', q, 12000);
    if (!ui || mio !== nBusca) return;
    ui.sale.removeAttribute('espera');
    if (!r) { buscado = ''; avisoBusca(tr('YouTube Music did not answer. Press Enter to try again', 'YouTube Music no respondió. Pulsa Intro para reintentar')); return; }
    const poner = (x) => fila(x, async (b) => {
      for (const o of ui.sale.querySelectorAll('[va]')) o.removeAttribute('va');
      b.setAttribute('va', '');
      if (!(await pedir('poner', { video: x.video, clase: x.clase }))) { b.removeAttribute('va'); registrar('no se pudo poner esa cancion'); }
      setTimeout(refrescar, 300);
    });
    const grupo = (t, l) => (l.length ? [el('div', 'zm-rotulo', t), ...l.map(poner)] : []);
    const todo = [...grupo(tr('Songs', 'Canciones'), r.canciones), ...grupo('Videos', r.videos)];
    if (!todo.length) { avisoBusca(tr('No results', 'Sin resultados')); return; }
    ui.sale.replaceChildren(...todo);
    ui.sale.scrollTop = 0;
  }
  // Intro busca ya, o pone la primera si ya salio; las flechas recorren y Escape cierra.
  function teclaBusca(e) {
    if (e.isComposing) return;
    const filas = [...ui.sale.querySelectorAll('.zm-fila')];
    const i = filas.indexOf(e.target);
    if (e.key === 'Escape') ver(previa);
    else if (e.key === 'ArrowDown') filas[i + 1]?.focus();
    else if (e.key === 'ArrowUp' && i >= 0) (filas[i - 1] || ui.campo).focus();
    else if (e.key === 'Enter' && e.target === ui.campo) {
      if (ui.campo.value.trim() === buscado && !ui.sale.hasAttribute('espera')) filas[0]?.click();
      else buscar();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }

  // --- La ventana ----------------------------------------------------------------------------------
  const pantalla = () => ({ x: screen.availLeft, y: screen.availTop, w: screen.availWidth, h: screen.availHeight });
  const caja = () => ({ x: window.screenX, y: window.screenY, w: window.outerWidth, h: window.outerHeight });
  // El ancho minimo nuevo tarda un poco en llegar a la ventana: se insiste hasta que cabe.
  const poner = async (c) => {
    for (let i = 0; i < 12; i++) {
      window.resizeTo(c.w, c.h);
      window.moveTo(c.x, c.y);
      await dormir(i ? 60 : 0);
      if (window.closed || (Math.abs(window.outerWidth - c.w) <= 2 && Math.abs(window.outerHeight - c.h) <= 2)) break;
    }
    window.moveTo(c.x, c.y);
  };
  const guardarSitio = () => { try { Services.prefs.setStringPref(P.sitio, JSON.stringify(caja())); } catch (e) { /* nada */ } };
  // Windows cuenta como ventana el borde invisible por el que se estira: se suma aparte.
  const borde = () => ({ w: window.outerWidth - window.innerWidth, h: window.outerHeight - window.innerHeight });
  const alto = () => (grande() ? ALTO_LETRA : LADO) + borde().h;
  const ancho = () => LADO + borde().w;

  // La portada va de un sitio a otro con transform; la ventana cambia de golpe debajo.
  const marcarVista = () => {
    ui.raiz.setAttribute('vista', vista);
    ui.raiz.toggleAttribute('grande', grande());
    ui.verLetra.setAttribute('aria-pressed', String(conLetra()));
    ui.verCola.setAttribute('aria-pressed', String(vista === 'cola'));
    ui.buscar.setAttribute('aria-pressed', String(vista === 'buscar'));
    const v = dePaso(vista) ? previa : vista;
    for (const b of ui.menu.children) b.setAttribute('aria-checked', String(b.dataset.v === v));
  };
  const ver = async (v) => {
    if (!ui || vista === v) return;
    const era = grande();
    const de = ui.foto.getBoundingClientRect();
    const antes = caja();
    const buscaba = vista === 'buscar';
    if (dePaso(v)) { if (!dePaso(vista)) previa = vista; } else {
      Services.prefs.setBoolPref(P.letra, !!v);
      if (v) Services.prefs.setBoolPref(P.sobre, v === 'encima');
    }
    vista = v;
    marcarVista();
    if (v === 'buscar') { ui.campo.focus(); ui.campo.select(); buscar(); } else if (buscaba) navegador().focus(); // los atajos de la pagina
    if (era !== grande()) {
      await poner(Puro.encajar(antes, antes.w, grande() ? Math.max(antes.h, alto()) : antes.w - borde().w + borde().h, pantalla()));
      guardarSitio();
    }
    if (!ui) return;
    if (conLetra()) await traerLetra();
    if (vista === 'cola') { firmaCola = null; await refrescar(); }
    if (!ui) return;
    await new Promise((r) => requestAnimationFrame(r));
    seguirLetra(true);
    if (quieto()) return;
    const panel = conLetra() ? ui.letra : { cola: ui.cola, buscar: ui.busca }[vista];
    panel?.animate({ opacity: [0, 1] }, { duration: 380, easing: 'ease-out' });
    if (era === grande()) return;
    const a = ui.foto.getBoundingClientRect();
    ui.foto.animate({ transform: [`translate(${de.x - a.x}px, ${de.y - a.y}px) scale(${de.width / a.width}, ${de.height / a.height})`, 'none'] }, { duration: 520, easing: 'cubic-bezier(.32,.72,0,1)' });
  };

  const enganchado = { ctl: null };
  const alDato = () => refrescar(); // pinta al contestar la pagina, que es quien sabe si es un anuncio
  const engancharControl = () => {
    const c = control();
    if (c === enganchado.ctl) return;
    for (const t of ['metadatachange', 'playbackstatechange', 'activated']) {
      enganchado.ctl?.removeEventListener(t, alDato);
      if (ui) c?.addEventListener(t, alDato);
    }
    enganchado.ctl = ui ? c : null;
  };

  let latido = 0;
  const encoger = async () => {
    if (ui || ocupado || !enYtm() || !cssPuesto()) return;
    ocupado = true;
    try {
      const max = window.windowState === window.STATE_MAXIMIZED;
      if (window.fullScreen) window.fullScreen = false;
      if (max) {
        // El estado cambia antes que el tamano: hay que esperar a los dos o se guarda el de maximizada.
        const w = window.outerWidth;
        window.restore();
        for (let i = 0; i < 20 && (window.windowState === window.STATE_MAXIMIZED || window.outerWidth === w); i++) await dormir(25);
      }
      const antes = caja();
      Services.prefs.setStringPref(P.antes, JSON.stringify({ ...antes, max }));
      Services.prefs.savePrefFile(null); // a disco ya: si Zen se cae siendo widget, el tamano bueno no se pierde
      vista = previa = vistaGuardada();
      sesion = letra = null;
      arteVa = buscado = '';
      ui = montar();
      marcarVista();
      if (!quieto()) await ui.raiz.animate({ opacity: [0, 1] }, { duration: 160, easing: 'ease-out' }).finished.catch(() => {});
      raizDoc.setAttribute('zen-mini', '');
      raizDoc.getBoundingClientRect(); // que el minimo nuevo llegue a la ventana antes que el tamano
      const p = pantalla();
      const s = leerJson(P.sitio) || { x: p.x + p.w - ancho() - 24, y: p.y + p.h - alto() - 24, w: ancho(), h: alto() };
      await new Promise((r) => requestAnimationFrame(r));
      await poner(Puro.encajar(s, ancho(), alto(), p));
      alPin();
      engancharControl();
      await refrescar();
      latido = setInterval(() => { engancharControl(); refrescar(); }, 1000);
    } catch (e) { registrar('no pude encoger la ventana: ' + e); ocupado = false; await volver(); } finally { ocupado = false; }
  };
  const restaurar = async () => {
    const a = leerJson(P.antes);
    Services.prefs.clearUserPref(P.antes);
    if (!a || !(a.w > 0)) return;
    await poner(Puro.encajar(a, a.w, a.h, { x: Math.min(a.x, screen.left), y: Math.min(a.y, screen.top), w: 1e5, h: 1e5 }));
    if (a.max) window.maximize();
  };
  const volver = async () => {
    if (!ui || ocupado) return;
    ocupado = true;
    const u = ui;
    guardarSitio();
    clearInterval(latido);
    clearTimeout(relojLinea);
    clearTimeout(relojBusca);
    ui = null;
    if (u.raiz.contains(D.activeElement)) navegador().focus();
    engancharControl();
    ponerEncima(false);
    raizDoc.removeAttribute('zen-mini');
    await restaurar();
    if (!quieto() && !acabado) await u.raiz.animate({ opacity: [1, 0] }, { duration: 260, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {});
    u.raiz.remove();
    ocupado = false;
  };
  const alPin = () => {
    if (!ui) return;
    const si = pref(P.encima, true);
    ponerEncima(si);
    ui.pin.setAttribute('aria-pressed', String(si));
  };

  // --- El boton de la app ------------------------------------------------------------------------------
  const abrir = D.createXULElement('toolbarbutton');
  abrir.id = 'zen-mini-boton';
  abrir.className = 'toolbarbutton-1'; // sin chromeclass-toolbar-additional: en las apps va oculta
  abrir.setAttribute('skipintoolbarset', 'true');
  abrir.append(icono('mini'));
  abrir.addEventListener('command', () => encoger());
  dejar.push(() => abrir.remove());
  const revisar = () => {
    if (acabado) return;
    const barraNav = D.getElementById('nav-bar');
    const sitio = D.getElementById('nav-bar-customization-target');
    if (barraNav && sitio && !abrir.isConnected) sitio.after(abrir);
    nombrar(abrir, tr('Mini player', 'Minirreproductor'));
    abrir.setAttribute('tooltiptext', abrir.title);
    abrir.hidden = !(pref(P.boton, true) && enYtm() && cssPuesto());
    if (ui && (!enYtm() || !cssPuesto())) volver();
    else alPin();
  };
  const progreso = { onLocationChange(wp) { if (wp.isTopLevel) revisar(); } };
  const vigila = { observe() { setTimeout(revisar, 300); } };

  const fin = () => {
    if (acabado) return;
    acabado = true;
    volver();
    for (const f of dejar.splice(0)) { try { f(); } catch (e) { /* cada uno por su cuenta */ } }
    delete window.ZenMini;
  };
  // Al cerrar la ventana no se restaura: se queda la pref y lo hace la siguiente al abrir.
  window.addEventListener('unload', () => { clearInterval(latido); for (const f of dejar.splice(0)) { try { f(); } catch (e) { /* nada */ } } }, { once: true });
  window.ZenMini = { encoger, volver, ver, fin, get estado() { return { abierto: !!ui, vista, sesion, activa, lineas: letra?.lineas.length || 0, ocupado }; } };

  const arrancar = () => {
    if (acabado) return;
    if (Services.prefs.prefHasUserValue(P.antes)) restaurar();
    gBrowser.addProgressListener(progreso);
    dejar.push(() => gBrowser.removeProgressListener(progreso));
    for (const p of [P.boton, P.encima, 'zen.mods.updated-value-observer', 'zen.themes.disable-all']) {
      Services.prefs.addObserver(p, vigila);
      dejar.push(() => Services.prefs.removeObserver(p, vigila));
    }
    for (const ms of [0, 1500, 5000]) setTimeout(revisar, ms); // el CSS de los mods entra tarde
  };
  if (window.gBrowserInit?.delayedStartupFinished) arrancar();
  else {
    const espera = (s) => { if (s === window) { Services.obs.removeObserver(espera, 'browser-delayed-startup-finished'); arrancar(); } };
    Services.obs.addObserver(espera, 'browser-delayed-startup-finished');
  }
})();
