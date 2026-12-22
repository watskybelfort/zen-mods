// Zen Motion — lo que pasa al cerrar una pestana
//
// Lo carga el cargador nativo en cada ventana de navegador, con `loadSubScript`:
// corre DENTRO del ambito de la ventana, con `gBrowser` y los globales de Zen a
// mano. El aspecto (la capa y la ficha que cae) esta en el chrome.css del mod;
// aqui solo se decide cuando y que se mueve.
//
// QUE HACE ZEN Y QUE SE ANADE ------------------------------------------------
// Zen ya desvanece la pestana cerrada y encoge su hueco en 200 ms
// (gZenVerticalTabsManager.animateItemClose). Eso no se toca. Encima:
//
//   suave   las pestanas de debajo, que estan subiendo, se pasan unos pixeles y
//           vuelven, cada una un pelo despues de la anterior
//   caida   ademas, una copia de la pestana cerrada cae por la barra lateral
//
// El rebote usa la propiedad `translate`, que se suma al `transform` que Zen usa
// en linea para reordenar arrastrando en vez de pisarlo.
//
// SI ESTA PIEZA NO ESTA, o el mod esta apagado en Ajustes, queda la animacion de
// Zen tal cual.

'use strict';

(() => {
  // Volver a cargarlo en la misma ventana no debe apilar oyentes.
  if (window.__zenMotion) return;

  const PREF = 'zen-motion.close-tabs';
  const FUERA = 'zen-motion-fuera';

  // TIEMPOS. El criterio es que a los 600 ms del clic ya no se mueva nada: si no,
  // al cerrar varias seguidas la siguiente X todavia esta de camino.
  const ESPERA = 70;       // la ola sale con las pestanas ya subiendo
  const REPARTO = 100;     // lo que tarda en recorrer la lista, sean 2 o 12
  const PASO = 22;         // y como mucho esto entre una y la siguiente
  const REBOTE = 380;
  const CAIDA = 620;
  const MAX_OLA = 12;      // mas abajo ya no se percibe
  const MAX_JUNTAS = 4;    // cerrar un grupo entero no es un gesto que celebrar
  const RAFAGA = 100;      // ms: lo que cuenta como «a la vez»
  const MAX_FICHAS = 3;

  const registrar = (msg) => {
    try { Services.console.logStringMessage('[zen-motion] ' + msg); } catch (e) { /* nada que hacer */ }
  };

  const modo = () => {
    // Sin el `<div id="theme-...">` el mod esta apagado en Ajustes > Zen Mods.
    if (!document.getElementById('theme-Zen-Motion')) return 'off';
    if (Services.prefs.getBoolPref('zen.themes.disable-all', false)) return 'off';
    return Services.prefs.getStringPref(PREF, 'soft');
  };

  const quieto = () => document.hidden || gReduceMotion
    || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Las medidas van sin forzar maquetacion: se cierra una pestana decenas de veces
  // al dia y un reflujo por clic se notaria mas que el rebote.
  const medir = (el) => window.windowUtils.getBoundsWithoutFlushing(el);

  /* Cuando sale cada pestana de la ola: repartidas en REPARTO, sin pasar de PASO. */
  const retrasos = (n) => {
    const paso = n > 1 ? Math.min(PASO, REPARTO / (n - 1)) : 0;
    return Array.from({ length: n }, (_, i) => ESPERA + i * paso);
  };

  const OLA = [
    { translate: '0 0', offset: 0, easing: 'ease-out' },
    { translate: '0 -4.5px', offset: 0.34, easing: 'ease-in-out' },
    { translate: '0 1.8px', offset: 0.62, easing: 'ease-in-out' },
    { translate: '0 -0.5px', offset: 0.83, easing: 'ease-in-out' },
    { translate: '0 0', offset: 1 },
  ];

  // La que ya rebota y vuelve a subir empieza de nuevo: dos olas sumadas pasarian
  // de los 5px, y es justo lo que ocurre al cerrar varias seguidas.
  const enMarcha = new Map();
  const cancelarOla = () => { for (const a of enMarcha.values()) a.cancel(); enMarcha.clear(); };

  const ola = (cerradas) => {
    const arriba = Math.min(...cerradas.map((c) => c.caja.top));
    // En TabClose la que se cierra ya no esta en `ariaFocusableItems`, asi que las
    // siguientes se eligen por posicion. Los esenciales son una rejilla aparte.
    const siguientes = gBrowser.tabContainer.ariaFocusableItems
      .filter((el) => !el.closing && !el.hasAttribute('zen-essential') && !el.hasAttribute('zen-empty-tab'))
      .map((el) => ({ el, y: medir(el).top }))
      .filter((x) => x.y > arriba && x.y < window.innerHeight)
      .sort((a, b) => a.y - b.y)
      .slice(0, MAX_OLA);
    const cuando = retrasos(siguientes.length);
    siguientes.forEach(({ el }, i) => {
      enMarcha.get(el)?.cancel();
      const a = el.animate(OLA, { duration: REBOTE, delay: cuando[i] });
      enMarcha.set(el, a);
      a.onfinish = a.oncancel = () => { if (enMarcha.get(el) === a) enMarcha.delete(el); };
    });
  };

  // --- La caida -------------------------------------------------------------
  const HTML = 'http://www.w3.org/1999/xhtml';
  let capa = null;

  /* Parabola: salto corto, giro y caida. Se muestrea una vez y la mueve el
     compositor; nada de JavaScript por fotograma. */
  const tiro = (dir, giro, fondo) => Array.from({ length: 21 }, (_, i) => {
    const t = i / 20;
    return {
      transform: `translate(${(dir * 26 * t).toFixed(1)}px, ${(-0.42 * fondo * t + 1.42 * fondo * t * t).toFixed(1)}px) rotate(${(giro * t).toFixed(1)}deg) scale(${(1 - 0.14 * t).toFixed(3)})`,
      opacity: t < 0.5 ? 1 : 1 - (t - 0.5) / 0.5,
    };
  });

  const caer = (tab, caja) => {
    const barra = medir(gNavToolbox);
    const vista = medir(gZenWorkspaces.activeScrollbox || tab.parentNode);
    // Barra plegada (solo iconos), o pestana desplazada fuera de la vista.
    if (caja.width < 60 || caja.bottom < vista.top || caja.top > vista.bottom) return;
    if (capa && capa.childElementCount >= MAX_FICHAS) return;
    if (!capa) {
      // Va DENTRO de la barra lateral y recortada a ella: asi no puede pasar por
      // encima de la pagina, y en modo compacto se mueve y se esconde con la barra.
      capa = document.createElementNS(HTML, 'div');
      capa.id = 'zen-motion-capa';
      gNavToolbox.append(capa);
    }
    const ficha = document.createElementNS(HTML, 'div');
    ficha.className = 'zen-motion-ficha';
    const icono = tab.querySelector('.tab-icon-image')?.src || '';
    // Solo iconos que ya estan en memoria: uno remoto haria una peticion nueva.
    // `moz-remote-image` es como Zen envuelve los SVG; vale si dentro va un data:.
    if (/^(data|chrome|resource|page-icon|moz-icon):|^moz-remote-image:\/\/\?url=data%3A/.test(icono)) {
      const img = document.createElementNS(HTML, 'img');
      img.src = icono;
      ficha.append(img);
    }
    const texto = document.createElementNS(HTML, 'span');
    texto.textContent = tab.label;
    ficha.append(texto);
    ficha.style.cssText = `left:${caja.left - barra.left + 2}px;top:${caja.top - barra.top + 2}px;width:${caja.width - 4}px;height:${caja.height - 4}px`;
    capa.append(ficha);
    tab.setAttribute(FUERA, '');
    const dir = document.documentElement.hasAttribute('zen-right-side') ? -1 : 1;
    const a = ficha.animate(tiro(dir, dir * 11, 380), { duration: CAIDA, easing: 'linear', fill: 'forwards' });
    a.onfinish = a.oncancel = () => {
      ficha.remove();
      // Si la pestana siguiera viva (un cierre que se deshizo), que se vea.
      tab.removeAttribute(FUERA);
      if (capa && !capa.childElementCount) { capa.remove(); capa = null; }
    };
  };

  // --- Cuando ----------------------------------------------------------------
  // Se junta lo que se cierra en el mismo fotograma: «Cerrar las demas» lanza un
  // TabClose por pestana seguidos, y hasta ver cuantas son no se sabe si animar.
  let tanda = [];
  let ultimas = [];

  const soltar = () => {
    const cerradas = tanda;
    tanda = [];
    try {
      const ahora = performance.now();
      ultimas = ultimas.filter((t) => ahora - t < RAFAGA);
      ultimas.push(...cerradas.map(() => ahora));
      if (ultimas.length > MAX_JUNTAS) { cancelarOla(); return; }
      // Si ya no esta en el arbol, el cierre fue sin animacion (la mandaron a otra
      // ventana, la quito una extension...): no hay hueco cerrandose que acompanar.
      // Y con la barra recogida en modo compacto no hay quien lo vea.
      const vivas = cerradas.filter((c) => c.tab.isConnected && c.caja.height > 0
        && c.caja.right > 8 && c.caja.left < window.innerWidth - 8);
      if (!vivas.length || quieto()) return;
      const m = modo();
      if (m !== 'soft' && m !== 'fall') return;
      if (m === 'fall') for (const c of vivas) caer(c.tab, c.caja);
      ola(vivas);
    } catch (e) {
      registrar('no pude animar el cierre: ' + e);
    }
  };

  const alCerrar = (e) => {
    const tab = e.target;
    if (e.detail?.adoptedBy || quieto()) return;
    // Los esenciales, Glance y la vista dividida tienen su propia animacion.
    if (tab.hasAttribute('zen-essential') || tab.hasAttribute('zen-glance-tab')
      || tab.hasAttribute('zen-empty-tab') || tab.group?.hasAttribute('split-view-group')) return;
    if (!tanda.length) window.requestAnimationFrame(soltar);
    tanda.push({ tab, caja: medir(tab) });
  };

  window.addEventListener('TabClose', alCerrar);
  window.__zenMotion = { retrasos, tiro, OLA, REBOTE, CAIDA };
})();
