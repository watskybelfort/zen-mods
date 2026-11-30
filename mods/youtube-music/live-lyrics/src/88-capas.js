/* --- Las dos capas de YouTube Music --------------------------------- MEDIDO -
   PEDIDO EL 30-11-2026: en la app de YouTube Music, con una cancion sonando,
   "a veces" al pulsar el logo de arriba la pagina se quedaba toda invisible y
   solo volvia recargando.

   COMO OCULTA YTM SUS CAPAS (leido en su JS, cliente de noviembre de 2026).
   `ytmusic-app-layout` tiene dos capas que alterna: el contenido (#content, el
   Inicio, las listas) y la pagina del reproductor (ytmusic-player-page). Las
   oculta con un `style.visibility` en linea, en dos tiempos:

     playerPageOpenChanged -> showVisibleElement()    ENSEGUIDA: muestra la capa
                                                       que toca segun el estado
     transitionend (transform) / animationend
       de #player-page     -> hideInvisibleElement()  AL ACABAR LA ANIMACION:
                                                       oculta la otra

   Medido: al abrir, la pagina se ve al instante y #content pasa a
   `visibility: hidden` a los 300ms (fin de la transicion); al cerrar, #content
   vuelve a `visible` en el mismo tic y la pagina se oculta al acabar.

   EL HUECO. La capa que se oculta depende del estado en el momento en que llega
   el FIN de la animacion, no del estado en que empezo. Si ese fin llega
   descolocado —una animacion retenida con la ventana tapada o minimizada, un
   abrir y cerrar encadenados, un cambio de cancion que reabre el reproductor a
   mitad del cierre (eso SI se vio: el reproductor se cerro con el logo y a los
   1.4s se reabrio solo)— YTM puede ocultar la capa que deberia verse, y como
   nadie vuelve a llamar a showVisibleElement hasta el siguiente cambio de
   estado, se queda asi. Desde fuera: todo invisible, y recargar lo arregla
   porque `attached()` vuelve a pasar por las dos funciones.

   NO SE PUDO REPRODUCIR A VOLUNTAD (se probo en la app con la ventana normal,
   minimizada, cerrando a los 50/150/250ms y con la letra abierta), asi que esto
   no persigue el disparador: vigila la regla que el propio YTM declara —con el
   reproductor cerrado se ve #content, con el abierto se ve la pagina— y si se
   rompe y sigue rota pasado un rato, la repone. Es exactamente lo que hace su
   showVisibleElement(), sin tocar nada mas.

   POR QUE NO PELEA CON YTM. En el flujo normal la regla nunca se rompe: la capa
   que toca se muestra en el mismo tic del cambio de estado, y lo unico que llega
   tarde es ocultar LA OTRA. Ademas se revisa 1.2s despues del ultimo cambio, con
   la transicion de 0.3s ya acabada de sobra. Y solo pone `visible` en la capa
   que el estado dice que se ve; nunca oculta nada. */

const Capas = (() => {
  const ESPERA_MS = 1200;
  let temporizador = 0;
  let vigilando = false;

  const capas = () => {
    const disposicion = document.querySelector('ytmusic-app-layout');
    if (!disposicion) return null;
    return {
      disposicion,
      abierto: disposicion.hasAttribute('player-page-open'),
      contenido: disposicion.querySelector(':scope > #content'),
      pagina: punto('paginaReproductor'),
    };
  };

  const revisar = () => {
    temporizador = 0;
    const c = capas();
    if (!c) return;
    const debeVerse = c.abierto ? c.pagina : c.contenido;
    if (!debeVerse || debeVerse.style.visibility !== 'hidden') return;
    debeVerse.style.visibility = 'visible';
    warn(`YouTube Music dejo oculta la capa que tocaba ver (${c.abierto ? 'el reproductor' : 'el contenido'}); repuesta`);
  };

  const programar = () => {
    clearTimeout(temporizador);
    temporizador = setTimeout(revisar, ESPERA_MS);
  };

  const vigilar = async () => {
    if (vigilando) return;
    vigilando = true;
    const disposicion = await esperar('ytmusic-app-layout');
    if (!disposicion) { vigilando = false; return; }
    const obs = new MutationObserver(programar);
    /* El estado y los dos `style`. Los elementos no se reemplazan en la vida de
       la pagina (YTM es una sola app), pero si la pagina del reproductor aun no
       existe se engancha cuando aparezca. */
    obs.observe(disposicion, { attributes: true, attributeFilter: ['player-page-open'] });
    const contenido = disposicion.querySelector(':scope > #content');
    if (contenido) obs.observe(contenido, { attributes: true, attributeFilter: ['style'] });
    const pagina = punto('paginaReproductor') || await esperar('ytmusic-player-page');
    if (pagina) obs.observe(pagina, { attributes: true, attributeFilter: ['style'] });
    programar();
  };

  return { vigilar, revisar };
})();
