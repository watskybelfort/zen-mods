// Zen Mini — la parte que vive en los procesos de contenido.
//
//   padre  -> pagina  ppmm 'zen-mini:pedir'      { id, bc, tipo, v }
//   pagina -> padre   cpmm 'zen-mini:respuesta'  { id, r }
//
// tipo: 'estado' (tiempo, volumen, anuncio y firma de la letra), 'letra', 'volumen'
// (0-100), 'ir' (segundos), 'tocar', 'cola' (lo que sigue), 'saltar' ({ i, video }),
// 'buscar' (texto) y 'poner' ({ video, clase }). No mira ninguna pagina hasta que el widget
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
  // Un elemento de la cola. Puede venir envuelto: si hay version de audio y de video, la
  // cola guarda las dos y suena la primaria.
  const deCola = (x) => {
    const r = x?.playlistPanelVideoRenderer || x?.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer;
    if (!r) return null;
    const letras = (y) => String(y?.simpleText ?? (y?.runs || []).map((z) => z.text).join(''));
    const fotos = [...(r.thumbnail?.thumbnails || [])].filter((f) => /^https:\/\//.test(f.url || ''));
    const foto = fotos.find((f) => f.width >= 90) || fotos.at(-1);
    return {
      titulo: letras(r.title).slice(0, 300), artista: letras(r.shortBylineText || r.longBylineText).split(' \u2022 ')[0].slice(0, 300),
      dur: letras(r.lengthText).slice(0, 12), img: foto ? foto.url.slice(0, 1000) : '', video: String(r.videoId || '').slice(0, 20), ep: r.navigationEndpoint || null,
    };
  };
  // Canciones o videos de una busqueda: titulo en la primera columna, y en la segunda
  // artista, album o vistas y duracion, separados por un punto.
  const deBusqueda = (r) => {
    const sale = [];
    const mirarEn = (o, prof) => {
      if (!o || typeof o !== 'object' || prof > 14 || sale.length >= 20) return;
      const f = o.musicResponsiveListItemRenderer;
      if (!f) { for (const v of Object.values(o)) mirarEn(v, prof + 1); return; }
      const runs = (n) => f.flexColumns?.[n]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
      const w = runs(0)[0]?.navigationEndpoint?.watchEndpoint;
      if (!/^[\w-]{11}$/.test(w?.videoId || '')) return;
      const partes = runs(1).map((x) => x.text).join('').split(' \u2022 ');
      const dura = /^\d+(:\d\d)+$/.test(partes.at(-1)) ? partes.pop() : '';
      const fotos = (f.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || []).filter((x) => /^https:\/\//.test(x.url || ''));
      const foto = fotos.find((x) => x.width >= 90) || fotos.at(-1);
      sale.push({
        titulo: runs(0).map((x) => x.text).join('').slice(0, 300), artista: (partes[0] || '').slice(0, 300), dur: dura,
        img: foto ? foto.url.slice(0, 1000) : '', video: w.videoId,
        clase: String(w.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig?.musicVideoType || '').slice(0, 60),
      });
    };
    mirarEn(r?.contents, 0);
    return sale;
  };
  // </puro>

  const escalas = new WeakMap();
  const mirar = (win) => {
    const W = Cu.waiveXrays(win);
    const m = W.document.querySelector('#movie_player');
    if (!m || typeof m.getCurrentTime !== 'function') return null;
    const viejo = W.document.querySelector('ytmusic-player-bar:not(#top-player-bar) #volume-slider');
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

  const cola = (W) => {
    const app = W.document.querySelector('ytmusic-app');
    const q = app?.queue;
    if (typeof q?.getItems !== 'function') return null;
    // Con la reproduccion automatica, lo que viene despues de la lista va aparte.
    let auto = [];
    try { const s = app.getState().queue; if (s.autoplay) auto = s.automixItems || []; } catch (e) { /* solo la lista */ }
    return { items: [...(q.getItems() || []), ...auto], actual: Number(q.getCurrentItemIndex()) };
  };
  const firmaCola = (W) => {
    const c = cola(W);
    if (!c) return '';
    let h = c.actual;
    for (let i = 0; i < c.items.length; i++) for (const l of deCola(c.items[i])?.video || '?') h = (h * 31 + l.charCodeAt(0)) | 0;
    return h + ':' + c.items.length;
  };

  const FILTROS = { canciones: 'EgWKAQIIAWoKEAkQBRAKEAMQBA==', videos: 'EgWKAQIQAWoKEAkQBRAKEAMQBA==' };
  const aPagina = (win, o) => Cu.waiveXrays(Cu.cloneInto(o, win));
  const navegar = (win, ep) => Cu.waiveXrays(win).document.querySelector('ytmusic-app').inst.handleNavigationEndpoint(aPagina(win, { clickTrackingParams: '', ...ep }));

  const SIN_CANCION = new Set(['buscar', 'poner']); // valen aunque aun no haya reproductor
  const ORDENES = {
    estado(win, p, v) {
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
        cola: v?.cola ? firmaCola(W) : null, // solo se recorre con la lista a la vista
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
    cola(win, { W }) {
      const c = cola(W);
      if (!c) return null;
      const r = [];
      for (let i = Math.max(0, c.actual + 1); i < c.items.length && r.length < 100; i++) {
        const x = deCola(c.items[i]);
        if (x?.ep) { delete x.ep; r.push({ i, ...x }); }
      }
      return r;
    },
    saltar(win, { W }, v) {
      const { items } = cola(W);
      // La cola pudo moverse desde que se pinto: manda la cancion, no el numero.
      const es = (x) => deCola(x)?.video === v.video;
      const x = es(items[v.i]) ? items[v.i] : [...items].find(es);
      const ep = x && deCola(x).ep;
      if (!ep) return false;
      navegar(win, JSON.parse(JSON.stringify(ep)));
      return true;
    },
    // La hace la propia pagina, con su sesion: mismos resultados que en su buscador.
    async buscar(win, p, v) {
      const query = texto(v, 200).trim();
      if (!query) return null;
      const red = Cu.waiveXrays(win).document.querySelector('ytmusic-app').networkManager;
      const una = async (params) => deBusqueda(JSON.parse(JSON.stringify(await red.fetch('/search', aPagina(win, { query, params })))));
      const [canciones, videos] = await Promise.allSettled([una(FILTROS.canciones), una(FILTROS.videos)]);
      if (canciones.status === 'rejected' && videos.status === 'rejected') throw canciones.reason;
      return { canciones: canciones.value || [], videos: (videos.value || []).slice(0, 10) };
    },
    poner(win, p, { video, clase }) {
      if (!/^[\w-]{11}$/.test(video)) return false;
      const conf = /^MUSIC_VIDEO_TYPE_[A-Z_]+$/.test(clase) ? { watchEndpointMusicSupportedConfigs: { watchEndpointMusicConfig: { musicVideoType: clase } } } : {};
      navegar(win, { watchEndpoint: { videoId: video, ...conf } });
      return true;
    },
  };

  SV.cpmm.addMessageListener('zen-mini:pedir', async ({ data }) => {
    let r = null;
    try {
      const bc = BrowsingContext.get(data.bc);
      const win = bc && !bc.isDiscarded ? bc.window : null;
      if (!win) return; // vive en otro proceso: contestara el suyo
      if (win.location.hostname === 'music.youtube.com' && Object.hasOwn(ORDENES, data.tipo)) {
        const p = mirar(win);
        if (p || SIN_CANCION.has(data.tipo)) r = await ORDENES[data.tipo](win, p, data.v);
      }
    } catch (e) {
      try { SV.console.logStringMessage('[mini] la pagina no respondio: ' + e); } catch (x) { /* nada */ }
    }
    try { SV.cpmm.sendAsyncMessage('zen-mini:respuesta', { id: data.id, r }); } catch (e) { /* el proceso se cierra */ }
  });
})();
