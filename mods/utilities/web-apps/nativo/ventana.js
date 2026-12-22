// Zen Web Apps — la ventana de app no usa la barra unica
//
// Lo carga el cargador nativo en cada ventana de navegador, con `loadSubScript`,
// asi que corre DENTRO del ambito de la ventana: `document` y los globales de
// Zen estan a mano sin pedirlos.
//
// POR QUE HACE FALTA UNA PIEZA NATIVA EN UN MOD QUE ERA SOLO CSS -------------
// Hasta Zen 1.22.1b las ventanas de aplicacion web se montaban SIN barra unica:
// `#nav-bar` —con la URL, atras/adelante y los botones de ventana— colgaba de
// `#zen-appcontent-navbar-container`, una franja horizontal arriba del
// contenido y FUERA de `#navigator-toolbox`. Con eso, ocultar el toolbox
// quitaba la barra lateral y no quitaba nada mas: es lo que hace el CSS de este
// mod, y por eso bastaba con CSS.
//
// En 1.22.2b eso cambio, y no por un renombrado sino por conducta. Medido
// sobre los omni.ja de la build:
//
//   ZenUIManager.mjs:992   hidesTabsToolbar = raiz.hasAttribute('popup-window')
//   browser-init.js:116    'popup-window' solo se pone si !window.toolbar.visible
//
// Una ventana de app NO es un popup, asi que ya no cuenta como "sin barra de
// pestanas", y `isSingleToolbar` (ZenUIManager.mjs:1323) sale verdadero tambien
// ahi. Zen entonces mueve `#nav-bar` DENTRO del toolbox
// (`titlebar.parentNode.moveBefore(navBar, titlebar)`) y, segun de que lado
// tengas la barra lateral, los botones de ventana acaban dentro tambien.
//
// A partir de ahi el CSS del mod se aparta SOLO, que es lo que tiene que hacer:
// su guarda `:not(:has(.titlebar-buttonbox-container, #urlbar-container))`
// existe justo para no dejarte una ventana que no se puede cerrar. El mod no
// fallo; lo que faltaba era decirle a Zen que esa ventana no usa barra unica.
//
// QUE HACE, EXACTAMENTE ------------------------------------------------------
// En las ventanas con [taskbartab] hace que `hidesTabsToolbar` valga `true`
// SOLO MIENTRAS CORRE `_updateEvent`, que es donde se calcula `isSingleToolbar`.
// Es un getter perezoso por ventana (`ChromeUtils.defineLazyGetter`), o sea
// configurable y sin efecto en las demas.
//
// Hasta 1.26 se dejaba puesto para siempre, porque solo se leia ahi. En 1.27 lo
// leen tambien Glance, el modo compacto, la vista dividida, la barra de
// desarrollador, la biblioteca y el arranque, y con el valor falso puesto fijo
// las ventanas de app perdian todo eso: un enlace abierto en vista rapida se iba
// a la ventana principal. Lo que Zen decidio en la pasada lo recuerda en
// `_hasSetSingleToolbar`, asi que restaurarlo al salir no deshace nada.
//
// El atajo evidente —ponerle `popup-window` a la raiz— haria lo mismo de paso y
// ademas apagaria el modo compacto (ZenCompactMode.mjs:168), cambiaria la barra
// de titulo y la conducta de LoginHelper. Nada de eso lo ha pedido nadie.
//
// Y deshacer la disposicion no lo hace este script: lo hace Zen. Con
// `isSingleToolbar` falso, `_updateEvent()` entra en su rama
// `else if (this._hasSetSingleToolbar)`, devuelve `#nav-bar` a su padre
// original, quita `zen-single-toolbar` de la raiz y recoloca los botones de
// ventana. Es el mismo camino que recorre cuando apagas la barra unica a mano.
//
// SI ESTA PIEZA NO ESTA, EL MOD NO ROMPE NADA: el CSS sigue apartandose y la
// ventana de app se queda como la deja Zen. Sin efecto, nunca rota.

'use strict';

(() => {
  const SV = (typeof Services !== 'undefined' && Services)
    ? Services
    : ChromeUtils.importESModule('resource://gre/modules/Services.sys.mjs').Services;

  // La declara mods/utilities/web-apps/preferences.json, asi que sale en
  // Ajustes > Zen Mods > Zen Web Apps. El valor por defecto de aqui es el que
  // vale si el mod de CSS no esta instalado y la pref no existe todavia.
  const PREF = 'zen-web-apps.restore-top-bar';
  const MARCA = '__zenWebApps';

  const registrar = (msg) => {
    try { SV.console.logStringMessage('[zen-web-apps] ' + msg); } catch (e) { /* nada que hacer */ }
  };

  // UNA VENTANA NORMAL NO SE TOCA JAMAS. Es la primera linea a proposito: todo
  // lo que viene despues da por hecho que esto es una ventana de app.
  if (!document.documentElement.hasAttribute('taskbartab')) return;

  // Volver a cargarlo en la misma ventana no debe apilar observadores ni perder
  // el descriptor original. Pasa al reinstalar sin reiniciar.
  if (window[MARCA]) return;
  const estado = { puesto: false, disponer: null, envuelto: false };
  window[MARCA] = estado;

  const gestor = () => window.gZenVerticalTabsManager;

  // LOS BOTONES DE VENTANA, DESDE ZEN 1.25b --------------------------- MEDIDO -
  // Con la barra unica apagada, 1.25b añadio a `_updateEvent` un caso que antes
  // no existia:
  //
  //   doNotChangeWindowButtons = !isCompactMode && isRightSide && isWindowsStyledButtons
  //   ... topButtons.appendChild(windowButtons)
  //
  // O sea: barra lateral a la DERECHA, sin modo compacto y botones al estilo de
  // Windows -> cerrar/minimizar/maximizar se mudan a `#zen-sidebar-top-buttons`,
  // DENTRO de `#navigator-toolbox`. Hasta 1.24b ese mismo caso los dejaba en
  // `#zen-appcontent-navbar-container`, la franja de arriba. Medido en una
  // ventana de app real de 1.25b con esta pieza puesta: `#nav-bar` ya estaba
  // arriba, pero la unica `.titlebar-buttonbox-container` con caja colgaba de
  // la barra lateral, la guarda del CSS dejaba de casar y la barra se quedaba.
  //
  // En una ventana normal esa decision tiene sentido (los botones van con la
  // barra); en una de app es justo lo que impide quitarla. Asi que, despues de
  // cada pasada de Zen, si los botones acabaron dentro del toolbox se mandan al
  // final de `#nav-bar`: es lo que hace el propio Zen con la barra a la
  // IZQUIERDA (`navBar.append(windowButtons)`). No a la franja, que es lo que
  // hacia 1.24b: en 1.25b `#zen-appcontent-navbar-container` es `display:
  // block` y los botones caian DEBAJO de la URL, aplastados a 12px de alto.
  // Medido dentro de `#nav-bar`: [2751, 1, 60, 38], en la misma fila.
  //
  // Y en 1.27, con la barra lateral a la IZQUIERDA, los deja en esa misma franja:
  // la segunda fila de 12px sale igual, sin que el toolbox tenga nada que ver.
  // Por eso no se mira donde han caido, sino si estan en `#nav-bar`.
  //
  // En modo compacto se respeta la decision de Zen salvo que los meta en el
  // toolbox: ahi la guarda del CSS dejaria la barra lateral a la vista.
  const recolocarBotones = () => {
    const g = gestor();
    const caja = document.getElementById('navigator-toolbox');
    const barra = document.getElementById('nav-bar');
    const botones = g && g.actualWindowButtons;
    if (!caja || !barra || !botones || caja.contains(barra) || barra.contains(botones)) return;
    const compacto = window.gZenCompactModeManager && window.gZenCompactModeManager.preference;
    if (compacto && !caja.contains(botones)) return;
    barra.append(botones);
  };

  // `_updateEvent` es la pasada de disposicion entera de Zen, la misma que
  // corre cuando cambias una pref de la barra lateral. Trae su propio
  // try/catch, pero la llamada puede fallar antes de entrar.
  const rehacer = () => {
    try { gestor()._updateEvent(); } catch (e) { registrar('no pude rehacer la disposicion: ' + e); }
  };

  const poner = () => {
    const g = gestor();
    if (!g || estado.puesto) return;
    // `_updateEvent` es propiedad propia del objeto (no del prototipo), y Zen
    // siempre la llama como `gestor._updateEvent(...)`, asi que envolverla en
    // esta ventana no toca las demas. Es sincrona: al volver, la disposicion
    // ya esta hecha y se puede corregir.
    estado.disponer = Object.getOwnPropertyDescriptor(g, '_updateEvent') || null;
    const original = g._updateEvent;
    if (typeof original === 'function') {
      Object.defineProperty(g, '_updateEvent', {
        value: function (...args) {
          // Se guarda el descriptor en cada pasada y no una vez: al leerlo, el
          // getter perezoso de Zen se sustituye a si mismo por su valor.
          const antes = Object.getOwnPropertyDescriptor(g, 'hidesTabsToolbar');
          let r;
          Object.defineProperty(g, 'hidesTabsToolbar', {
            value: true, writable: true, configurable: true, enumerable: true,
          });
          try {
            r = original.apply(this, args);
          } finally {
            if (antes) Object.defineProperty(g, 'hidesTabsToolbar', antes);
            else delete g.hidesTabsToolbar;
          }
          const opciones = args[0] || {};
          if (!opciones.forCustomizableMode) {
            try { recolocarBotones(); } catch (e) { registrar('no pude recolocar los botones: ' + e); }
          }
          return r;
        },
        writable: true,
        configurable: true,
        enumerable: false,
      });
      estado.envuelto = true;
    }
    estado.puesto = true;
    rehacer();
  };

  // `hidesTabsToolbar` no hay que devolverlo: cada pasada lo deja como estaba.
  const quitar = () => {
    const g = gestor();
    if (!g || !estado.puesto) return;
    // Si `_updateEvent` venia del prototipo no habia descriptor propio que
    // guardar: basta con borrar el envoltorio para que vuelva a verse el suyo.
    if (estado.disponer) Object.defineProperty(g, '_updateEvent', estado.disponer);
    else if (estado.envuelto) delete g._updateEvent;
    estado.disponer = null;
    estado.envuelto = false;
    estado.puesto = false;
    rehacer();
  };

  const encendido = () => {
    try { return SV.prefs.getBoolPref(PREF, true); } catch (e) { return true; }
  };

  const aplicar = () => {
    try { if (encendido()) poner(); else quitar(); } catch (e) { registrar('no pude aplicar: ' + e); }
  };

  // El interruptor de Ajustes tiene que notarse sin reiniciar la ventana, que
  // es como se prueba una opcion: se pulsa y se mira.
  const observador = { observe: () => aplicar() };
  try {
    SV.prefs.addObserver(PREF, observador);
    window.addEventListener('unload', () => {
      try { SV.prefs.removeObserver(PREF, observador); } catch (e) { /* la ventana se va igual */ }
    }, { once: true });
  } catch (e) {
    registrar('sin observador de ' + PREF + ': ' + e);
  }

  // CUANDO ARRANCAR ------------------------------------------------- MEDIDO -
  // `gZenVerticalTabsManager.init()` sale de `gZenStartup.init()`, colgado de
  // `MozBeforeInitialXULLayout` (ZenStartup.mjs:212), y el cargador engancha
  // los scripts de ventana en el evento `load`. O sea que normalmente llegamos
  // despues y solo hay que rehacer la disposicion.
  //
  // Pero llegar ANTES seria peor que llegar tarde: `init()` llama a
  // `defineLazyGetter` sobre esta misma propiedad, o sea que pisaria lo que
  // hubieramos definido, en silencio. Por eso la senal de "ya puedo" no es un
  // temporizador ni el evento de carga, sino que la propiedad EXISTA: si tiene
  // descriptor, `init()` ya paso.
  //
  // Y no se espera a `gZenStartup.promiseInitialized`, que seria lo natural:
  // esa promesa cuelga de `gZenWorkspaces.promiseInitialized`, y los espacios
  // de trabajo son precisamente lo que ZenSpaceManager se salta en las
  // ventanas con [taskbartab] (ZenSpaceManager.mjs:661). Esperarla es
  // arriesgarse a esperar para siempre justo en la unica ventana que importa.
  const listo = () => {
    const g = gestor();
    return !!g && !!Object.getOwnPropertyDescriptor(g, 'hidesTabsToolbar');
  };

  const esperar = (quedan) => {
    if (listo()) { aplicar(); return; }
    if (quedan <= 0) { registrar('gZenVerticalTabsManager no llego a tiempo; la ventana se queda como la deja Zen'); return; }
    window.setTimeout(() => esperar(quedan - 1), 100);
  };

  esperar(30);
})();
