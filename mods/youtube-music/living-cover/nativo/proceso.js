// Zen Caratula — la parte que vive en los procesos de contenido.
//
// No toca ninguna pagina hasta que la ventana pregunta por una pestana concreta:
//
//   padre  -> pagina  ppmm 'zen-caratula:pedir'      { id, bc, tipo, pasos }
//   pagina -> padre   cpmm 'zen-caratula:respuesta'  { id, ... }
//   pagina -> padre   cpmm 'zen-caratula:anuncio'    { bc, anuncio }
//
// `tipo` es 'volumen' (mover el volumen `pasos` veces) o 'anuncio' (saber si lo que
// suena es publicidad). Lo que vuelve son numeros y booleanos, nunca objetos de la
// pagina.
//
// EL VOLUMEN DE YOUTUBE MUSIC SE MUEVE POR SU DESLIZADOR --------------- MEDIDO -
// El 22-12-2026, con las dos barras que YouTube Music tiene en marcha:
//
//   vieja  ytmusic-player-bar #volume-slider. Su escala no es la del reproductor (42
//          en la barra son 15 en setVolume) y setVolume no la mueve. Escucha `change`.
//   nueva  ytmusic-miniplayer .ytSliderShapeVerticalSlider. Escucha `input` y tampoco
//          se entera de setVolume. TIENE DOS ESCALAS: al cargar aplica la curva de la
//          vieja (muestra 45, suenan 16) y en cuanto se arrastra pasa a ser lineal (45
//          son 45). Bajar un punto subia de golpe el sonido. Se respeta la que este
//          puesta: se mueve el deslizador y se corrige el reproductor.
//
// Asi que se mueve el deslizador, que es lo que el usuario ve, y setVolume queda para
// cuando no hay ninguno (youtube.com, o una barra que aun no conozcamos).

'use strict';

(() => {
  const SV = (typeof Services !== 'undefined' && Services)
    ? Services
    : ChromeUtils.importESModule('resource://gre/modules/Services.sys.mjs').Services;

  // <puro>
  const PASO = 5;
  const tope = (v) => Math.min(100, Math.max(0, Math.round(v)));

  // La curva de la barra de YouTube Music, sacada de seis medidas (80 -> 55, 65 -> 34,
  // 60 -> 29, 45 -> 16, 42 -> 15, 5 -> 1).
  const curva = (v) => Math.round((16 ** (v / 100) - 1) / 15 * 100);

  const alReves = (api) => Math.log(1 + 15 * api / 100) / Math.log(16) * 100;

  // De donde se parte. Manda lo que se ve en la barra, salvo que otro (Zen Remoto, un
  // atajo) haya movido el reproductor sin que la nueva se entere: entonces, lo que suena.
  const partida = ({ barra, deslizador, api, antes }) => {
    if (barra === 'vieja') return { desde: tope(deslizador), escala: 'curva' };
    if (barra !== 'nueva') return { desde: tope(api), escala: 'lineal' };
    const casa = { curva: Math.abs(curva(deslizador) - api) <= 2, lineal: Math.abs(deslizador - api) <= 1 };
    const previa = antes && antes.escala;
    const escala = previa && (casa[previa] || (!casa.curva && !casa.lineal)) ? previa : casa.curva ? 'curva' : 'lineal';
    if (casa[escala]) return { desde: tope(deslizador), escala };
    // En silencio la barra nueva se pinta a cero: se sigue desde donde se dejo.
    if (escala === 'curva') return { desde: antes && curva(antes.v) === api ? antes.v : tope(alReves(api)), escala };
    return { desde: tope(api), escala };
  };
  // Subir quita el silencio, como la tecla de volumen; bajar en silencio no hace nada.
  const destino = (desde, mudo, pasos) => {
    if (mudo && pasos <= 0) return { v: desde, mudo: true, cambia: false };
    const v = tope(desde + pasos * PASO);
    return { v, mudo: false, cambia: v !== desde || mudo };
  };
  // </puro>

  const responder = (nombre, datos) => {
    try { SV.cpmm.sendAsyncMessage('zen-caratula:' + nombre, datos); } catch (e) { /* el proceso se cierra */ }
  };

  // --- YouTube y YouTube Music -----------------------------------------------------
  const esYoutube = (win) => /(^|\.)youtube(-nocookie)?\.com$/.test(win.location.hostname || '');
  const reproductor = (win) => {
    const m = Cu.waiveXrays(win).document.querySelector('#movie_player');
    return m && typeof m.getVolume === 'function' && typeof m.setVolume === 'function' ? m : null;
  };
  const deslizador = (win) => {
    const d = Cu.waiveXrays(win).document;
    const viejo = d.querySelector('ytmusic-player-bar:not(#top-player-bar) #volume-slider');
    if (viejo) return { barra: 'vieja', nodo: viejo };
    const nuevo = d.querySelector('ytmusic-miniplayer .ytSliderShapeVerticalSlider');
    return nuevo ? { barra: 'nueva', nodo: nuevo } : { barra: null, nodo: null };
  };

  const escalas = new WeakMap();
  const volumenYoutube = (win, pasos) => {
    const m = reproductor(win);
    if (!m) return null;
    const { barra, nodo } = deslizador(win);
    const mudo = !!m.isMuted();
    const { desde, escala } = partida({
      barra, deslizador: nodo ? Number(nodo.value) : 0, api: Number(m.getVolume()) || 0, antes: escalas.get(win),
    });
    const a = destino(desde, mudo, pasos);
    if (a.cambia) {
      if (mudo && barra !== 'nueva') m.unMute();
      const poner = (n) => {
        if (n) {
          const W = Cu.waiveXrays(win);
          n.value = a.v;
          n.dispatchEvent(barra === 'vieja' ? new W.CustomEvent('change', { bubbles: true }) : new W.Event('input', { bubbles: true }));
        }
        if (barra !== 'vieja') m.setVolume(escala === 'curva' ? curva(a.v) : a.v);
      };
      poner(nodo);
      // La nueva alterna el silencio ella sola con el `input`; quitarselo antes lo volvia
      // a poner. Se comprueba al final.
      if (mudo && m.isMuted()) m.unMute();
      // Y al salir del silencio repinta su deslizador con un valor viejo: se le repite.
      if (mudo && barra === 'nueva') {
        win.setTimeout(() => {
          const u = escalas.get(win);
          if (u && u.v === a.v && !m.isMuted()) try { poner(deslizador(win).nodo); } catch (e) { /* la barra ya no esta */ }
        }, 120);
      }
    }
    escalas.set(win, { escala, v: a.v });
    return { v: a.v, mudo: a.mudo || a.v === 0 };
  };

  // --- Cualquier otra web: el elemento que suena --------------------------------------
  const medios = (raiz, salida = []) => {
    for (const e of raiz.querySelectorAll('video, audio')) salida.push(e);
    if (!salida.length) {
      for (const e of raiz.querySelectorAll('*')) {
        const s = e.openOrClosedShadowRoot;
        if (s) medios(s, salida);
      }
    }
    return salida;
  };
  const volumenElemento = (win, pasos) => {
    const e = medios(win.document).filter((x) => !x.paused && !x.ended && x.readyState > 1)
      .sort((a, b) => Number(a.muted) - Number(b.muted) || (b.duration || 0) - (a.duration || 0))[0];
    if (!e) return null;
    const a = destino(tope(e.volume * 100), e.muted, pasos);
    if (a.cambia) { e.muted = false; e.volume = a.v / 100; }
    return { v: a.v, mudo: a.mudo || a.v === 0 };
  };

  // --- Anuncios ------------------------------------------------------------------------
  const vigilados = new WeakSet();
  const hayAnuncio = (nodo) => nodo.classList.contains('ad-showing') || nodo.classList.contains('ad-interrupting');
  const anuncio = (win, bc) => {
    const nodo = win.document.querySelector('#movie_player');
    if (!nodo) return { anuncio: false, video: '' };
    if (!vigilados.has(nodo)) {
      vigilados.add(nodo);
      let antes = hayAnuncio(nodo);
      new win.MutationObserver(() => {
        const hay = hayAnuncio(nodo);
        if (hay === antes) return;
        antes = hay;
        responder('anuncio', { bc, anuncio: hay });
      }).observe(nodo, { attributes: true, attributeFilter: ['class'] });
    }
    let video = '';
    try { video = String(reproductor(win).getVideoData().video_id || ''); } catch (e) { /* sin datos aun */ }
    return { anuncio: hayAnuncio(nodo), video };
  };

  SV.cpmm.addMessageListener('zen-caratula:pedir', ({ data }) => {
    let r = null;
    try {
      const bc = BrowsingContext.get(data.bc);
      const win = bc && !bc.isDiscarded ? bc.window : null;
      if (!win) return; // vive en otro proceso: contestara el suyo
      if (data.tipo === 'anuncio') r = anuncio(win, data.bc);
      else if (data.tipo === 'volumen') {
        const pasos = Math.max(-20, Math.min(20, Math.trunc(Number(data.pasos)) || 0));
        r = (esYoutube(win) && volumenYoutube(win, pasos)) || volumenElemento(win, pasos);
      }
    } catch (e) {
      try { SV.console.logStringMessage('[caratula] la pagina no respondio: ' + e); } catch (x) { /* nada */ }
    }
    responder('respuesta', { id: data.id, r });
  });
})();
