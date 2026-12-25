/* === BARRA COMUN (inicio) =====================================================
   YouTube Music tiene dos barras y sortea cual te toca: la de siempre
   (ytmusic-player-bar) y la nueva (ytmusic-miniplayer), con su flag
   music_web_enable_wiz_miniplayer. Este trozo sabe donde va un boton en cada una,
   con un puesto fijo (1 letra, 2 descargas, 3 mezcla, 4 movil) y sin pisarse en
   ventanas estrechas. Va repetido en los cuatro mods porque cada uno se instala
   suelto; dev/tools/probar-barra.mjs vigila que las copias sean iguales. */
const BarraYT = {
  CSS: `
[data-zen-orden] { --zbb: 40px; --zbm: 2px; --zbi: 24px; --zbf: none; --zbh: rgb(255 255 255 / 0.1); --zbc: rgb(255 255 255 / 0.7); }
@media (max-width: 800px) { ytmusic-player-bar [data-zen-orden] { --zbb: 34px; --zbm: 0px; --zbi: 22px; } }
@media (max-width: 700px) {
  ytmusic-player-bar [data-zen-orden] { --zbb: 30px; --zbi: 20px; }
  ytmusic-player-bar:has([data-zen-orden]) #left-controls { translate: -28px; }
}
ytmusic-miniplayer [data-zen-orden] { --zbb: 32px; --zbm: 0px; --zbi: 18px; --zbf: rgb(255 255 255 / 0.1); --zbh: rgb(255 255 255 / 0.2); --zbc: #fff; }
ytmusic-miniplayer:has([data-zen-orden]) { grid-template-columns: minmax(0, 1fr) auto minmax(max-content, 1fr); }
@media (max-width: 1100px) {
  ytmusic-miniplayer:has([data-zen-orden]) { column-gap: 16px; }
  ytmusic-miniplayer:has([data-zen-orden]) .ytMusicMiniPlayerRightSection { gap: 4px; }
}
@media (max-width: 800px) { ytmusic-miniplayer:has([data-zen-orden]) .ytmusicPlayerControlsMainControls { gap: 4px; } }
@media (max-width: 700px) {
  ytmusic-miniplayer [data-zen-orden] { --zbb: 28px; --zbi: 17px; }
  ytmusic-miniplayer:has([data-zen-orden]) { column-gap: 8px; }
  ytmusic-miniplayer:has([data-zen-orden]) .ytMusicMiniPlayerRightSection { gap: 2px; }
  ytmusic-miniplayer:has([data-zen-orden]) .ytmusicPlayerControlsMainControls { gap: 0px; }
}`,

  sitio() {
    const nueva = document.querySelector('ytmusic-miniplayer .ytMusicMiniPlayerRightSection');
    if (nueva) return { donde: nueva, antes: nueva.querySelector(':scope > .ytMusicMiniPlayerMenuButton') };
    // Al estrecharse la ventana YouTube Music crea otra barra, #top-player-bar, y no la quita:
    // va antes en el documento y con la ventana ancha esta oculta.
    const vieja = document.querySelector('ytmusic-player-bar:not(#top-player-bar) #right-controls, ytmusic-player-bar:not(#top-player-bar) .right-controls');
    return vieja ? { donde: vieja, antes: vieja.querySelector(':scope > #expanding-menu') || vieja.firstElementChild } : null;
  },

  /* Se puede llamar cada segundo: si el boton ya esta en su barra no toca nada. */
  poner(boton, orden) {
    const s = this.sitio();
    if (!s) return false;
    if (boton.parentElement === s.donde) return true;
    if (!document.getElementById('zen-barra-comun')) {
      const st = document.createElement('style');
      st.id = 'zen-barra-comun';
      st.textContent = this.CSS;
      (document.head || document.documentElement).appendChild(st);
    }
    boton.dataset.zenOrden = String(orden);
    const detras = [...s.donde.children].find((e) => Number(e.dataset.zenOrden) > orden);
    s.donde.insertBefore(boton, detras || s.antes);
    return true;
  },
};
/* === BARRA COMUN (fin) ===================================================== */
