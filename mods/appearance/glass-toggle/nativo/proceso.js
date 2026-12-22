// Zen Sin Cristal — inyector de proceso de contenido
//
// Corre una vez por proceso de contenido, con principal de sistema, y hace dos
// cosas en cada documento cuyo sitio este en la lista de apagados: poner el
// atributo `zen-sin-cristal` en el elemento raiz, y dejar muerta la hoja que
// inyecta la extension Zen Internet. La segunda la hace tambien, con el cristal
// puesto, en los sitios de SIN_EXTENSION.
//
// Y una tercera, en todas las paginas: medir si son claras y, si su texto no se
// leeria sobre el cristal, darles un lienzo solido (`zen-lienzo`, mas abajo).
//
// De ahi en adelante no hace nada mas: quien apaga el cristal es el CSS. Las
// reglas de mods/appearance/acrylic-glass/web/00-base.css, mods/appearance/acrylic-glass/web/10-wrappers.css, mods/appearance/acrylic-glass/web/20-aggressive.css y los
// bloques por sitio de mods/appearance/acrylic-glass/web/50-sites.css llevan una guarda que las desactiva
// cuando ese atributo esta puesto. Este archivo solo decide en que documentos
// aparece.
//
// POR QUE UN ATRIBUTO Y NO UNA HOJA DE ESTILOS ---------------------- MEDIDO -
// La primera idea era la obvia: inyectar aqui una hoja que devolviera el fondo.
// No se puede, y no por una limitacion de Gecko sino de la cascada. Nuestras
// reglas viven en una hoja de USUARIO con `!important`, y en ese origen solo las
// gana el navegador. Para deshacerlas habria que escribir un valor concreto, y
// el valor que queremos —el fondo que puso el AUTOR de la pagina— no se puede
// nombrar: `revert` desde origen usuario retrocede al del navegador y se salta
// justo eso. La unica salida es que la regla no llegue a aplicar, o sea decidirlo
// ANTES, en el selector. Por eso este mod pone una marca en vez de estilos.
//
// LA LISTA VIAJA POR PREFS, NO POR sharedData ----------------------- MEDIDO -
// Zen Letra Viva usa `sharedData` porque tiene que mover 135 KB de motor. Aqui
// lo que cruza es una lista de dominios, y para eso las prefs ya hacen el
// trabajo: Gecko las replica solo a todos los procesos de contenido y avisa a
// los observadores cuando cambian. Es lo que hace que el interruptor se note sin
// recargar la pagina y sin que el lado del chrome tenga que hablar con nadie:
// escribe la pref y ya.
//
// Y quita una carrera que sharedData si tenia: los procesos de contenido de las
// pestanas restauradas nacen antes de que termine de abrirse la primera ventana,
// asi que un publicador que viviera en la ventana llegaria tarde al primer
// documento. Una pref con valor por defecto esta antes que todo eso.
//
// LA OTRA FUENTE DE CRISTAL: LA EXTENSION --------------------------- MEDIDO -
// Nuestra capa web no es la unica que deja las paginas transparentes. La
// extension Zen Internet ({91aa3897-2634-4a8a-9092-279db23a7689}) hace lo mismo
// por su cuenta, y el interruptor no la tocaba: se apagaba nuestro cristal, se
// quedaba el suyo, y desde fuera parecia que el menu no hacia nada.
//
// Su forma de trabajar, leida de su `content-script.js` v3.2.0: crea un
// `<style id="zeninternet-styles">`, lo cuelga como ULTIMO hijo de `<head>` para
// ganar la cascada, y lo re-ancla con un MutationObserver propio cada vez que la
// pagina mete otra hoja. Escribe `textContent` y llama a `appendChild`, y nunca
// toca `media`. Por eso aqui se apaga con `media` (el porque de no usar
// `disabled` esta en `apagarHoja`): no hay propiedad en disputa, no hay pelea de
// observadores, y la extension conserva sus ajustes intactos —en su panel el
// sitio sigue figurando encendido, que es justo lo acordado: el interruptor es
// nuestro y no le reescribe la configuracion a nadie.
//
// HACE FALTA UN OBSERVADOR, Y POR ESO ES BARATO. La hoja todavia no existe
// cuando se dispara `document-element-inserted`: la extension la inyecta cuando
// su proceso de fondo le contesta, mas tarde. Se vigila solo en los documentos
// que estan en la lista, con `childList` y SIN `subtree`: la extension siempre
// cuelga de `head`, y un observador de subarbol en una pagina grande se paga en
// cada mutacion del DOM.

'use strict';

(() => {
  // Igual que en el cargador: en Gecko 153 `Services` es un global automatico en
  // todo contexto con principal de sistema, y el modulo que se importaba ya no
  // existe. El global primero, el import de respaldo para builds anteriores.
  const SV = (typeof Services !== 'undefined' && Services)
    ? Services
    : ChromeUtils.importESModule('resource://gre/modules/Services.sys.mjs').Services;

  const PREF_SITIOS = 'zen.sincristal.sitios';
  const PREF_ENCENDIDO = 'zen.sincristal.encendido';

  // El nombre que buscan las guardas del CSS. Si se cambia aqui hay que
  // cambiarlo en mods/appearance/acrylic-glass/web/00-base.css, mods/appearance/acrylic-glass/web/10-wrappers.css, mods/appearance/acrylic-glass/web/20-aggressive.css y
  // mods/appearance/acrylic-glass/web/50-sites.css: no hay forma de que uno se entere del otro, y el sintoma
  // de no hacerlo es que el interruptor deja de hacer nada, sin ningun error.
  const ATRIBUTO = 'zen-sin-cristal';

  // El id de la hoja de la extension. Es una frontera con software de un
  // tercero: si Zen Internet lo renombra, esto deja de apagarla y no avisa
  // nadie. Esta anotado en dev/MAINTENANCE.md como frontera 10.
  const HOJA_EXTENSION = 'zeninternet-styles';

  // Sitios donde la hoja de la extension se apaga SIEMPRE, con el cristal
  // puesto. Son sitios con bloque propio en mods/appearance/acrylic-glass/web/50-sites.css que ademas tienen
  // estilo en Zen Internet, y donde las dos capas juntas se pisan: la suya
  // trae `backdrop-filter`, que sobre una pagina vaciada se compone en negro, y
  // velos oscuros pensados para su cristal, no para el nuestro. Y la suya se
  // actualiza sola desde su repositorio cada dos horas, asi que lo que hoy
  // casa bien manana puede no casar: con ella fuera, el bloque medido es la
  // unica fuente y no hay nada que cambie por debajo.
  //
  // Solo va aqui lo que se ha comparado con y sin la hoja. ChatGPT, medido el
  // 24-09-2026: sin ella, cristal limpio; con ella, una burbuja al 30% de
  // negro detras de cada respuesta y un degradado negro del 34% en el pie.
  const SIN_EXTENSION = ['chatgpt.com'];

  // LAS WEBS CLARAS SOLAS: `zen-lienzo` ------------------------------------------
  // Una marca y una regla (90-exclusions.css) para dos casos con la misma cura, un
  // lienzo solido:
  //   - con el cristal puesto, la pagina se pinta en claro y su texto oscuro cae
  //     sobre el acrilico: se mide el texto y se decide (ver quePide). Si ni
  //     el blanco vale, se le devuelve su fondo entero, como si estuviera apagado.
  //   - con el cristal quitado, el sitio no declara fondo (BBC): el browser es
  //     transparente, asi que sin nada detras se seguiria viendo el cristal.
  // Manda el usuario: en un sitio apagado no se mide nada, y en los de PREF_EXCEPTO
  // tampoco. Y donde esta el modo oscuro, el que decide es el.
  const LIENZO = 'zen-lienzo';
  const OSCURO = 'zen-modo-oscuro';
  const PREF_LIENZO = 'zen.sincristal.lienzo';
  const PREF_EXCEPTO = 'zen.sincristal.lienzo.excepto';
  const PREFS_OSCURO = ['zen.modooscuro.encendido', 'zen.modooscuro.todo'];

  // <medida-texto> Copia EXACTA en glass-toggle y en dark-mode: los dos mods se
  // instalan por separado y tienen que decidir igual que paginas son claras. Lo
  // vigila dev/tools/probar-lienzo.mjs.
  //
  // Corre dentro de la pagina, en un sandbox. Cuenta los textos visibles que no
  // tienen nada opaco detras (los que caen sobre el cristal) y cuantos de esos no
  // llegan a 3:1 sobre el cristal, rgb(24,24,28), y cuantos sobre un lienzo blanco.
  // De los demas, cuantos van sobre un color claro (`sobreClaro`).
  // Con `zen-lienzo` o `zen-fondo-respaldo` el fondo de <html> es nuestro y no de la
  // pagina: se mide como si no estuviera.
  const CODIGO_TEXTO = String.raw`
    const alfaDe = (c) => {
      const s = String(c).trim(); if (!s || s === 'transparent') return 0;
      const b = s.match(/\/\s*([\d.]+)(%?)\s*\)\s*$/); if (b) return b[2] ? parseFloat(b[1]) / 100 : parseFloat(b[1]);
      const m = s.match(/-?[\d.]+(?:e-?\d+)?/g); if (!m) return 0;
      if (/^(rgba|hsla)\(/.test(s) && m.length === 4) return parseFloat(m[3]);
      return 1;
    };
    const luzDe = (c) => {
      const s = String(c).trim();
      const f = (v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
      let m = s.match(/^rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
      if (m) return 0.2126 * f(+m[1] / 255) + 0.7152 * f(+m[2] / 255) + 0.0722 * f(+m[3] / 255);
      m = s.match(/^color\([\w-]+\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)/);
      if (m) return 0.2126 * f(+m[1]) + 0.7152 * f(+m[2]) + 0.0722 * f(+m[3]);
      m = s.match(/^okl(?:ab|ch)\(([\d.]+)(%?)/); if (m) return Math.pow(m[2] ? +m[1] / 100 : +m[1], 3);
      m = s.match(/^l(?:ab|ch)\(([\d.]+)/); if (m) return Math.pow((+m[1] + 16) / 116, 3);
      return 0.5;
    };
    const medirTexto = () => {
      const CRISTAL = 0.0095, LIENZO = 1;
      const raiz = document.documentElement, cuerpo = document.body;
      const res = { textos: 0, cristal: 0, malCristal: 0, malLienzo: 0, sobreClaro: 0 };
      if (!raiz || !cuerpo || !innerWidth || !innerHeight) return res;
      const nuestro = raiz.hasAttribute('zen-lienzo') || raiz.hasAttribute('zen-fondo-respaldo');
      const tapado = new Map();
      const tapa = (el) => {
        if (!el || (el === raiz && nuestro)) return '';
        let v = tapado.get(el);
        if (v === undefined) {
          const g = getComputedStyle(el);
          v = alfaDe(g.backgroundColor) >= 0.5 ? g.backgroundColor : g.backgroundImage !== 'none' ? 'imagen' : tapa(el.parentElement);
          tapado.set(el, v);
        }
        return v;
      };
      const contraste = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const it = document.createTreeWalker(cuerpo, 4);
      const vistos = new Set();
      let nodo, n = 0;
      while ((nodo = it.nextNode()) && ++n < 3000 && res.textos < 300) {
        if (nodo.data.trim().length < 2) continue;
        const el = nodo.parentElement;
        if (!el || vistos.has(el)) continue;
        vistos.add(el);
        if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TITLE)$/i.test(el.tagName)) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 4 || r.height < 6 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) continue;
        if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const g = getComputedStyle(el);
        if (+g.opacity < 0.3) continue;
        res.textos++;
        const fondo = tapa(el);
        if (fondo) { if (fondo !== 'imagen' && luzDe(fondo) > 0.5) res.sobreClaro++; continue; }
        res.cristal++;
        const L = luzDe(g.color), A = alfaDe(g.color);
        if (contraste(L * A + CRISTAL * (1 - A), CRISTAL) < 3) res.malCristal++;
        if (contraste(L * A + LIENZO * (1 - A), LIENZO) < 3) res.malLienzo++;
      }
      return res;
    };`;

  // Con el 30 % o mas de lo que cae sobre el cristal sin leerse, la pagina no es para
  // el cristal. Medido en 19 webs: las claras dieron 50 % o mas y las oscuras 10 % o
  // menos. Que darle depende de lo que dice el texto:
  //   'lienzo'  texto oscuro de sobra: un fondo blanco lo arregla.
  //   'propio'  hay texto claro Y oscuro (mozilla.org: menu negro y portada blanca
  //             sobre negro), o casi no hay con que decidir: solo su propio fondo vale.
  //   ''        se lee bien.       null   no hay texto con que decidir.
  const UMBRAL_TEXTO = 0.3;
  const quePide = (m, minimo) => {
    if (!m || m.cristal < (minimo || 1)) return null;
    if (m.malCristal / m.cristal < UMBRAL_TEXTO) return '';
    return m.malCristal >= 2 && m.malLienzo / m.cristal < UMBRAL_TEXTO ? 'lienzo' : 'propio';
  };
  // </medida-texto>

  const registrar = (msg) => {
    try { SV.console.logStringMessage('[sin-cristal] ' + msg); } catch (e) { /* nada que hacer */ }
  };

  // --- La lista -------------------------------------------------------------
  // Se acepta coma, punto y coma o espacios como separador. La pref la escribe
  // el menu del navegador, pero tambien se puede editar a mano en about:config o
  // desde el panel de mods, y ahi cada uno separa como le sale.
  const partir = (crudo) => String(crudo || '')
    .toLowerCase()
    .split(/[\s,;]+/)
    .map((s) => s.trim().replace(/^\.+/, ''))
    .filter(Boolean);

  let sitios = [];
  let exceptos = [];
  let automatico = true;

  const releer = () => {
    let encendido = true;
    try { encendido = SV.prefs.getBoolPref(PREF_ENCENDIDO, true); } catch (e) { /* por defecto si */ }
    try { automatico = encendido && SV.prefs.getBoolPref(PREF_LIENZO, true); } catch (e) { automatico = encendido; }
    try { exceptos = partir(SV.prefs.getStringPref(PREF_EXCEPTO, '')); } catch (e) { exceptos = []; }
    // Con "oscurecer todas" el modo oscuro ya se encarga de las claras: ponerles
    // antes el lienzo seria un fogonazo blanco camino del oscuro.
    try {
      if (PREFS_OSCURO.every((p) => SV.prefs.getBoolPref(p, false)) && SV.cpmm.sharedData.has('zen-oscuro:motor')) automatico = false;
    } catch (e) { /* sin modo oscuro */ }
    if (!encendido) { sitios = []; return; }
    try { sitios = partir(SV.prefs.getStringPref(PREF_SITIOS, '')); } catch (e) { sitios = []; }
  };

  // Un dominio de la lista cubre sus subdominios, igual que el `domain()` de las
  // reglas del CSS: apagar `ejemplo.com` apaga tambien `www.ejemplo.com`. Lo que
  // NO hace, y tampoco lo hace `domain()`, es cruzar sufijos: `ejemplo.com` no
  // cubre `ejemplo.com.co`. Son dominios distintos y se apagan por separado.
  const casaEn = (lista, host) => {
    if (!host) return false;
    const h = host.toLowerCase();
    for (const s of lista) {
      if (h === s || h.endsWith('.' + s)) return true;
    }
    return false;
  };
  const casa = (host) => casaEn(sitios, host);

  // --- La hoja de la extension ----------------------------------------------
  // Se apaga con `media="not all"`, NO con `disabled`, y la diferencia es
  // exactamente el fallo intermitente que tuvo el interruptor. -------- MEDIDO -
  //
  // `disabled` no es del elemento sino de SU HOJA: HTMLStyleElement.disabled
  // pone la bandera en el CSSStyleSheet que el <style> tiene en ese momento. Y
  // la extension reescribe `textContent` cada vez que reaplica —al activar la
  // pestana, en cada navegacion, y cada dos horas cuando baja estilos nuevos
  // (background.js v3.2.0: tabs.onActivated, tabs.onUpdated,
  // webNavigation.onCommitted)—. Reescribir el texto tira la hoja y monta otra,
  // que nace encendida. Como el <style> ya era el ultimo hijo de <head>, no se
  // mueve, el observador de abajo no ve ninguna mutacion, y su cristal volvia
  // sin avisar a nadie. De ahi que "a veces funcione y a veces no": dependia de
  // si habias cambiado de pestana desde que pulsaste el menu.
  //
  // `media` si es del elemento: cada hoja nueva que se monte a partir de el
  // hereda la consulta, y `not all` no casa con nada. La extension no toca
  // `media` en ningun sitio, asi que sigue sin haber propiedad en disputa. Lo
  // que el atributo valiera antes se guarda aparte para devolverlo tal cual.
  //
  // Y sigue sin borrarse el elemento: borrarlo dispara el observador de la
  // extension, que lo volveria a montar, y quedariamos los dos en un bucle
  // pegandonos por el mismo nodo.
  const MEDIA_APAGADA = 'not all';
  const MEDIA_GUARDADA = 'data-zen-sin-cristal-media';

  const apagarHoja = (doc, apagar) => {
    try {
      const hoja = doc.getElementById(HOJA_EXTENSION);
      // Sin la extension instalada esto es `null` siempre, y no pasa nada: el
      // mod no comprueba que exista ni depende de ella.
      if (!hoja) return;
      if (apagar) {
        if (!hoja.hasAttribute(MEDIA_GUARDADA)) hoja.setAttribute(MEDIA_GUARDADA, hoja.getAttribute('media') || '');
        if (hoja.getAttribute('media') !== MEDIA_APAGADA) hoja.setAttribute('media', MEDIA_APAGADA);
      } else if (hoja.hasAttribute(MEDIA_GUARDADA)) {
        const antes = hoja.getAttribute(MEDIA_GUARDADA);
        if (antes) hoja.setAttribute('media', antes);
        else hoja.removeAttribute('media');
        hoja.removeAttribute(MEDIA_GUARDADA);
      }
    } catch (e) { /* documento cerrandose */ }
  };

  // Un observador por documento apagado. En WeakMap para que se vaya con el
  // documento: a un MutationObserver lo mantienen vivo los nodos que observa, no
  // al reves, asi que cuando el documento muere se lo lleva por delante.
  const vigilados = new WeakMap();

  const enganchar = (doc, mo) => {
    // Dos objetivos y no uno: `documentElement` para cazar el `<head>` cuando
    // todavia no existe —en `document-element-inserted` muchas veces no esta—, y
    // `head` para cazar el `<style>` y los re-anclajes de la extension.
    try { if (doc.documentElement) mo.observe(doc.documentElement, { childList: true }); } catch (e) { /* nada */ }
    try { if (doc.head) mo.observe(doc.head, { childList: true }); } catch (e) { /* nada */ }
  };

  const vigilar = (doc) => {
    if (vigilados.has(doc)) return;
    // El constructor se le pide a la ventana del documento, no al global de este
    // script: un observador creado en el compartimento del contenido es el que
    // Gecko deja observar nodos del contenido sin pelearse con los Xray.
    const win = doc.defaultView;
    const MO = (win && win.MutationObserver)
      || (typeof MutationObserver !== 'undefined' ? MutationObserver : null);
    if (!MO) return;
    let mo;
    try {
      mo = new MO(() => {
        apagarHoja(doc, true);
        // Re-enganchar en cada pasada es lo que recoge el `<head>` en cuanto
        // aparece. Volver a observar un objetivo que ya se observa con las
        // mismas opciones no duplica nada.
        enganchar(doc, mo);
      });
    } catch (e) {
      registrar('no pude vigilar la hoja de la extension: ' + e);
      return;
    }
    vigilados.set(doc, mo);
    enganchar(doc, mo);
  };

  const desvigilar = (doc) => {
    const mo = vigilados.get(doc);
    if (!mo) return;
    try { mo.disconnect(); } catch (e) { /* nada */ }
    vigilados.delete(doc);
  };

  // --- El lienzo de las webs claras -------------------------------------------
  const CODIGO_LIENZO = CODIGO_TEXTO + String.raw`
    const SEL = 'body > [role=menu], body > [role=dialog], body > [role=listbox], body > [role=tooltip], body > dialog, [popover]';
    // Un emergente CLARO y opaco no necesita el velo de 45-emergentes.css: se lo
    // pintaria por encima y dejaria su letra oscura sobre gris oscuro.
    const emergentes = () => {
      for (const el of document.querySelectorAll(SEL)) {
        const c = getComputedStyle(el).backgroundColor;
        el.toggleAttribute('zen-emergente-claro', alfaDe(c) >= 0.5 && luzDe(c) > 0.4);
      }
    };
    const vacio = (el) => { const g = getComputedStyle(el); return alfaDe(g.backgroundColor) < 0.5 && g.backgroundImage === 'none'; };
    const sinFondo = () => !!document.body && vacio(document.documentElement) && vacio(document.body);
    const esquema = () => getComputedStyle(document.documentElement).colorScheme;`;

  const lienzos = new WeakMap();
  const medida = (est, que) => Cu.evalInSandbox(que, est.caja, undefined, 'zen-lienzo.js', 1);

  // Lo decidido en cada pagina, para que la siguiente de esa pestana nazca ya con su
  // lienzo y no lo estrene a mitad de carga. Solo en memoria y en este proceso (los
  // de un sitio comparten proceso): nada de por donde se navega llega al disco.
  const recuerdo = new Map();
  const claveDe = (doc, apagado) => {
    try { return (apagado ? '-' : '+') + doc.location.host + '/' + (doc.location.pathname.split('/')[1] || ''); } catch (e) { return ''; }
  };
  const recordar = (clave, si) => {
    if (!clave) return;
    recuerdo.delete(clave);
    if (recuerdo.size > 300) recuerdo.delete(recuerdo.keys().next().value);
    recuerdo.set(clave, si);
  };

  const esArriba = (doc) => { const w = doc.defaultView; return !!w && w.top === w; };

  const conLienzo = (doc) => /^(https?|file):$/.test(doc.location.protocol)
    && /^(text\/html|application\/xhtml\+xml)$/.test(doc.contentType);

  // Decide con lo que hay pintado ahora. `minimo` pide mas textos cuanto antes se
  // mire: a medio cargar, uno solo no dice nada.
  const revisarLienzo = (doc, minimo) => {
    const est = lienzos.get(doc);
    const raiz = doc.documentElement;
    const win = doc.defaultView;
    if (!est || !raiz || !win || !doc.body) return;
    try {
      if (!est.caja) {
        est.caja = Cu.Sandbox(win, { sandboxPrototype: win, wantXrays: false, sameZoneAs: win, sandboxName: 'zen-lienzo' });
        Cu.evalInSandbox(CODIGO_LIENZO, est.caja, undefined, 'zen-lienzo.js', 1);
      }
      const puesto = raiz.hasAttribute(LIENZO);
      const apagado = raiz.hasAttribute(ATRIBUTO);
      const arriba = esArriba(doc);
      if (!apagado) medida(est, 'emergentes()');
      if (raiz.hasAttribute(OSCURO)) return; // la regla ya no casa: manda el tema oscuro
      let pide;
      if (apagado) {
        if (!arriba) return; // un iframe sin fondo es transparente a proposito
        // El fondo que cuenta es el del sitio, asi que se mira sin el nuestro. Se
        // quita y se pone en la misma vuelta: no llega a pintarse.
        if (puesto) raiz.removeAttribute(LIENZO);
        pide = medida(est, 'sinFondo()') ? 'lienzo' : '';
      } else if (!automatico || casaEn(exceptos, doc.location.hostname)) {
        pide = '';
      } else if (!puesto && !/^dark\b/.test(medida(est, 'esquema()'))) {
        // 00-base.css fuerza el esquema oscuro. Si no esta es que no hay capa web o
        // que un bloque ya se ocupa del claro a su manera (Shopify, Meta, wikis).
        pide = '';
      } else {
        const m = medida(est, 'medirTexto()');
        pide = quePide(m, minimo);
        // UN IFRAME no lleva lienzo sino su esquema claro, y con eso basta: si la
        // pagina de fuera es clara queda transparente sobre ella, y si es oscura Gecko
        // le pone blanco detras el solo. Aqui cuenta tambien lo que va sobre blanco
        // (un captcha): con el esquema oscuro forzado le salia un borde negro.
        // Con la pagina a medias solo se pone; quitarlo o darle su fondo entero espera a
        // que este cargada, o el lienzo iria y vendria.
        if (minimo > 1 && pide !== 'lienzo') return;
        if (!arriba) pide = pide || (m.cristal === 0 && m.sobreClaro > m.textos / 2) ? 'marco' : '';
      }
      if (pide === null) return;
      if (minimo === 1 && arriba && !est.propio) recordar(claveDe(doc, apagado), pide);
      if (pide === 'propio') { est.propio = true; aplicar(doc); return; }
      if (!pide) raiz.removeAttribute(LIENZO);
      else if (raiz.getAttribute(LIENZO) !== (pide === 'marco' ? pide : '')) raiz.setAttribute(LIENZO, pide === 'marco' ? pide : '');
    } catch (e) { /* documento cerrandose */ }
  };

  // Pide una revision dentro de un rato; las que se acumulan se juntan en una.
  const pedirRevision = (doc, ms) => {
    const est = lienzos.get(doc);
    const win = doc.defaultView;
    if (!est || !win || est.pendiente) return;
    // Una pagina que cambia de clase sin parar no puede costar una medida cada vez.
    const espera = Math.max(ms, est.cuenta > 20 ? 3000 : 0);
    est.pendiente = win.setTimeout(() => { est.pendiente = 0; est.cuenta++; revisarLienzo(doc, 1); }, espera);
  };

  const vigilarLienzo = (doc) => {
    if (lienzos.has(doc) || !conLienzo(doc)) return;
    const win = doc.defaultView;
    const est = { caja: null, pendiente: 0, cuenta: 0, ruta: null, propio: false };
    lienzos.set(doc, est);

    // En un iframe basta con mirar al cargar: hay paginas con veinte anuncios.
    if (!esArriba(doc)) {
      win.addEventListener('load', () => {
        revisarLienzo(doc, 1);
        win.setTimeout(() => revisarLienzo(doc, 1), 1500);
      }, { once: true });
      return;
    }

    // ANTES DEL PRIMER PINTADO si se puede: requestAnimationFrame corre justo antes
    // de cada fotograma, cuando las hojas del <head> ya estan. Asi la pagina clara
    // aparece clara en vez de pasar por el cristal. Cada medida son 2-4 ms; como
    // mucho catorce.
    let vueltas = 0;
    let ultima = 0;
    const fotograma = (t) => {
      if (doc.readyState !== 'loading' || vueltas >= 14 || doc.documentElement.hasAttribute(LIENZO)) return;
      if (doc.body && (!ultima || t - ultima > 30)) { ultima = t; vueltas++; revisarLienzo(doc, 4); }
      win.requestAnimationFrame(fotograma);
    };
    win.requestAnimationFrame(fotograma);

    const cambios = (lista) => {
      if (lista.some((m) => m.type === 'childList')) {
        try { if (est.caja && !doc.documentElement.hasAttribute(ATRIBUTO)) medida(est, 'emergentes()'); } catch (e) { /* nada */ }
      }
      // Las marcas propias no cuentan, salvo la del modo oscuro: al quitarse hay
      // que volver a mirar.
      if (lista.some((m) => m.type === 'attributes' && (m.attributeName === OSCURO || !m.attributeName.startsWith('zen-')))) pedirRevision(doc, 300);
    };
    const mo = new win.MutationObserver(cambios);
    const alListo = () => {
      revisarLienzo(doc, 4);
      // El tema de una web se cambia con una clase o un atributo en <html> o <body>.
      // Los emergentes se cuelgan del <body>.
      try {
        mo.observe(doc.documentElement, { attributes: true });
        if (doc.body) mo.observe(doc.body, { attributes: true, childList: true });
      } catch (e) { /* nada */ }
      win.setTimeout(() => revisarLienzo(doc, 2), 600);
    };
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', alListo, { once: true });
    else alListo();
    const alCargar = () => {
      revisarLienzo(doc, 1);
      for (const ms of [1500, 4500]) win.setTimeout(() => revisarLienzo(doc, 1), ms);
    };
    if (doc.readyState === 'complete') alCargar();
    else win.addEventListener('load', alCargar, { once: true });

    // Un popover ya puesto en el DOM se marca al abrirse. El evento no burbujea,
    // pero la captura lo ve.
    doc.addEventListener('beforetoggle', () => {
      try { if (est.caja && !doc.documentElement.hasAttribute(ATRIBUTO)) medida(est, 'emergentes()'); } catch (e) { /* nada */ }
    }, true);

    // Las aplicaciones de una pagina cambian de vista sin cargar otro documento.
    try {
      const escucha = {
        QueryInterface: ChromeUtils.generateQI(['nsIWebProgressListener', 'nsISupportsWeakReference']),
        onLocationChange() {
          for (const ms of [800, 2500]) win.setTimeout(() => revisarLienzo(doc, 1), ms);
        },
        onStateChange() {}, onProgressChange() {}, onStatusChange() {}, onSecurityChange() {}, onContentBlockingEvent() {},
      };
      win.docShell.QueryInterface(Ci.nsIInterfaceRequestor).getInterface(Ci.nsIWebProgress)
        .addProgressListener(escucha, Ci.nsIWebProgress.NOTIFY_LOCATION);
      est.ruta = escucha; // el docShell solo guarda una referencia debil
    } catch (e) { registrar('sin aviso de cambios de ruta: ' + e); }
  };

  // --- Los documentos -------------------------------------------------------
  // Se guardan en WeakRef para poder repasarlos cuando cambie la lista, que es
  // lo que hace que el interruptor se note sin recargar. En WeakRef y no en
  // WeakSet porque un WeakSet no se puede recorrer: aqui hace falta justo eso.
  // El precio es tener que barrer las referencias muertas a mano.
  const vistos = new Set();

  const barrer = () => {
    for (const ref of vistos) {
      if (!ref.deref()) vistos.delete(ref);
    }
  };

  // El recuerdo de esta sesion decide antes del primer pintado; si la pagina ha
  // cambiado de tema desde entonces, la medida lo corrige.
  const estrenar = (doc, host) => {
    vigilarLienzo(doc);
    const est = lienzos.get(doc);
    const apagado = casa(host);
    if (!est || (!apagado && (!automatico || casaEn(exceptos, host)))) return;
    const antes = recuerdo.get(claveDe(doc, apagado));
    if (antes === 'propio') est.propio = true;
    else if (antes) doc.documentElement.setAttribute(LIENZO, '');
  };

  const aplicar = (doc) => {
    try {
      const raiz = doc.documentElement;
      if (!raiz) return;
      // `hostname` y no `host`: `host` lleva el puerto pegado y el lado del
      // chrome, que es quien escribe la lista, lo saca de `nsIURI.host`, que no
      // lo lleva. Con `host` no casaria nada en cuanto hubiera un puerto.
      const host = doc.location ? doc.location.hostname : '';
      if (!lienzos.has(doc) && esArriba(doc) && conLienzo(doc)) estrenar(doc, host);
      const est = lienzos.get(doc);
      if (est && est.propio && (!automatico || casaEn(exceptos, host))) est.propio = false;
      const apagado = casa(host) || !!(est && est.propio);
      if (apagado) raiz.setAttribute(ATRIBUTO, '');
      else raiz.removeAttribute(ATRIBUTO);

      // Las dos mitades del interruptor van juntas a proposito: si la hoja de la
      // extension se apagara en otro sitio, habria un instante con el atributo
      // ya puesto y el cristal de ella todavia encendido, y eso se ve. La hoja
      // se queda apagada tambien donde nuestro bloque manda (SIN_EXTENSION),
      // tambien al volver a encender el cristal en ese sitio.
      const sinHoja = apagado || casaEn(SIN_EXTENSION, host);
      apagarHoja(doc, sinHoja);
      if (sinHoja) vigilar(doc);
      else desvigilar(doc);

      if (lienzos.has(doc)) revisarLienzo(doc, 1);
      else if (conLienzo(doc)) vigilarLienzo(doc);
    } catch (e) {
      // Un documento que se cierra mientras se le mira lanza al tocar el DOM.
      // No es un fallo del mod y no merece una linea en la consola.
    }
  };

  const repasar = () => {
    releer();
    for (const ref of vistos) {
      const doc = ref.deref();
      if (doc) aplicar(doc);
      else vistos.delete(ref);
    }
  };

  const observadorDeDocumentos = {
    observe(sujeto) {
      try {
        const doc = sujeto;
        if (!doc || !doc.documentElement) return;
        if (vistos.size > 400) barrer();
        vistos.add(new WeakRef(doc));
        aplicar(doc);
      } catch (e) {
        registrar('fallo mirando un documento: ' + e);
      }
    },
  };

  // Las prefs llegan replicadas a este proceso y el observador se dispara con la
  // replicacion, que es lo que convierte "he pulsado el menu" en "la pagina ya
  // cambio" sin recargar nada.
  const observadorDePrefs = {
    observe() {
      try { repasar(); } catch (e) { registrar('fallo repasando: ' + e); }
    },
  };

  releer();

  // document-element-inserted es el momento en que el documento ya tiene su
  // elemento raiz pero todavia no ha corrido ningun script de la pagina: la
  // marca esta puesta antes del primer pintado, asi que no hay parpadeo.
  SV.obs.addObserver(observadorDeDocumentos, 'document-element-inserted');
  SV.prefs.addObserver(PREF_SITIOS, observadorDePrefs);
  for (const p of [PREF_ENCENDIDO, PREF_LIENZO, PREF_EXCEPTO, ...PREFS_OSCURO]) SV.prefs.addObserver(p, observadorDePrefs);
})();
