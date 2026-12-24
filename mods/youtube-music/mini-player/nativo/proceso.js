// Zen Mini — la parte que vive en los procesos de contenido.
//
//   padre  -> pagina  ppmm 'zen-mini:pedir'      { id, bc, tipo, v }
//   pagina -> padre   cpmm 'zen-mini:respuesta'  { id, r }
//
// tipo: 'estado' (tiempo, volumen, anuncio y firma de la letra), 'letra', 'volumen'
// (0-100), 'ir' (segundos) y 'tocar'. No mira ninguna pagina hasta que el widget
// pregunta por la suya, y solo contesta en music.youtube.com.
//
// LA LETRA la pone Live Lyrics (window.__zenLetra.firma y .letra, las mismas que lee Zen
// Remoto). Sin ese mod el widget funciona igual y lo dice en el sitio de la letra.
//
// EL VOLUMEN: YouTube Music tiene dos barras con escalas distintas. Lo medido esta
// contado en mods/youtube-music/living-cover/nativo/proceso.js; aqui va lo justo para
// poner un valor, porque cada mod tiene que poder instalarse solo.

'use strict';

(() => {
  const SV = (typeof Services !== 'undefined' && Services)
    ? Services
    : ChromeUtils.importESModule('resource://gre/modules/Services.sys.mjs').Services;

  // <puro>
  const tope = (v) => Math.min(100, Math.max(0, Math.round(Number(v) || 0)));
  const curva = (v) => Math.round((16 ** (v / 100) - 1) / 15 * 100);
  const alReves = (api) => Math.log(1 + 15 * api / 100) / Math.log(16) * 100;
  // La barra nueva empieza en curva y pasa a lineal cuando se arrastra: se respeta la
  // que cuadre con lo que suena.
  const escalaDe = (barra, deslizador, api, antes) => {
    if (barra === 'vieja') return 'curva';
    if (barra !== 'nueva') return 'lineal';
    const casa = { curva: Math.abs(curva(deslizador) - api) <= 2, lineal: Math.abs(deslizador - api) <= 1 };
    if (antes && (casa[antes] || (!casa.curva && !casa.lineal))) return antes;
    return casa.curva || !casa.lineal ? 'curva' : 'lineal';
  };
  // Lo que ensena el widget: el volumen que se oye, en la escala de la barra.
  const visible = (barra, deslizador, api, escala) => (barra === 'vieja' ? tope(deslizador) : tope(escala === 'curva' ? alReves(api) : api));
  // </puro>

  const escalas = new WeakMap();
  const mirar = (win) => {
    const W = Cu.waiveXrays(win);
    const m = W.document.querySelector('#movie_player');
    if (!m || typeof m.getCurrentTime !== 'function') return null;
    const viejo = W.document.querySelector('ytmusic-player-bar #volume-slider');
    const nuevo = viejo ? null : W.document.querySelector('ytmusic-miniplayer .ytSliderShapeVerticalSlider');
    return { W, m, nodo: viejo || nuevo, barra: viejo ? 'vieja' : nuevo ? 'nueva' : null };
  };
  const volumen = (win, { m, nodo, barra }) => {
    const api = Number(m.getVolume()) || 0;
    const mudo = !!m.isMuted();
    const d = nodo ? Number(nodo.value) : 0;
    const antes = escalas.get(win);
    const escala = mudo && antes ? antes : escalaDe(barra, d, api, antes);
    escalas.set(win, escala);
    return { v: visible(barra, d, api, escala), mudo, escala };
  };
  const ponerVolumen = (win, p, v) => {
    const { W, m, nodo, barra } = p;
    const { mudo, escala } = volumen(win, p);
    v = tope(v);
    if (mudo && v && barra !== 'nueva') m.unMute();
    if (nodo) {
      nodo.value = v;
      nodo.dispatchEvent(barra === 'vieja' ? new W.CustomEvent('change', { bubbles: true }) : new W.Event('input', { bubbles: true }));
    }
    if (barra !== 'vieja') m.setVolume(escala === 'curva' ? curva(v) : v);
    // La barra nueva alterna el silencio ella sola con el `input`: se comprueba al final.
    if (v && m.isMuted()) m.unMute();
    return { v, mudo: !v };
  };

  const letraViva = (W) => {
    const l = W.__zenLetra;
    return l && typeof l.firma === 'function' && typeof l.letra === 'function' ? l : null;
  };
  const texto = (x, n) => String(x == null ? '' : x).slice(0, n);

  const ORDENES = {
    estado(win, p) {
      const { W, m } = p;
      const l = letraViva(W);
      let d = {};
      try { d = m.getVideoData() || {}; } catch (e) { /* aun sin cancion */ }
      const c = m.classList;
      return {
        t: Number(m.getCurrentTime()) || 0, dur: Number(m.getDuration()) || 0, cuando: Date.now(),
        suena: m.getPlayerState() === 1, anuncio: c.contains('ad-showing') || c.contains('ad-interrupting'),
        video: texto(d.video_id, 20), titulo: texto(d.title, 300), artista: texto(d.author, 300),
        firma: l ? texto(l.firma(), 300) : null, vol: volumen(win, p),
      };
    },
    letra(win, { W }) {
      const l = letraViva(W);
      if (!l) return null;
      const r = JSON.parse(JSON.stringify(l.letra()));
      return {
        clave: texto(r.clave, 40), mensaje: texto(r.mensaje, 200), desfase: Number(r.desfase) || 0, sincronizada: !!r.sincronizada,
        lineas: (r.lineas || []).slice(0, 600).map((x) => ({ i: Number(x.i) || 0, t: texto(x.t, 400), p: !!x.p })),
      };
    },
    volumen: (win, p, v) => ponerVolumen(win, p, v),
    ir(win, { m }, v) { m.seekTo(Math.max(0, Number(v) || 0), true); return true; },
    tocar(win, { m }) { m.playVideo(); return true; },
  };

  SV.cpmm.addMessageListener('zen-mini:pedir', ({ data }) => {
    let r = null;
    try {
      const bc = BrowsingContext.get(data.bc);
      const win = bc && !bc.isDiscarded ? bc.window : null;
      if (!win) return; // vive en otro proceso: contestara el suyo
      if (win.location.hostname === 'music.youtube.com' && Object.hasOwn(ORDENES, data.tipo)) {
        const p = mirar(win);
        if (p) r = ORDENES[data.tipo](win, p, data.v);
      }
    } catch (e) {
      try { SV.console.logStringMessage('[mini] la pagina no respondio: ' + e); } catch (x) { /* nada */ }
    }
    try { SV.cpmm.sendAsyncMessage('zen-mini:respuesta', { id: data.id, r }); } catch (e) { /* el proceso se cierra */ }
  });
})();
