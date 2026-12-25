# Zen Mini (Mini Player)

Un botón en la barra de la app de YouTube Music la convierte en un widget al estilo de Apple Music.
Solo existe en la ventana de la aplicación web: en las pestañas normales no aparece.

- **En reposo**, 320 × 320 y solo la portada.
- **Al pasar el ratón**: título, progreso, anterior, pausa, siguiente y volumen, con su porcentaje. La
  rueda también lo mueve, y el altavoz silencia y vuelve a donde estaba.
- **Letra**, a elegir en el menú de su botón: *Sobre la portada*, en el mismo cuadrado, o *Vista completa*,
  con la ventana más alta y la portada arriba. Va centrada y crece o encoge con la ventana. Un clic en una línea lleva la canción ahí. La pone
  [Live Lyrics](../live-lyrics/); sin ese mod, el widget lo dice.
- **A continuación**: el botón de la derecha enseña las canciones que siguen (hasta 100), también las de la reproducción
  automática. Un clic la pone.
- **Buscar**: la lupa abre el buscador con canciones y videos de YouTube Music. *Intro* pone la primera,
  las flechas recorren la lista y *Escape* vuelve a lo que veías.
- **Siempre encima** (Windows), con el botón de la chincheta. Viene encendido.
- Se arrastra desde cualquier parte y recuerda su sitio y qué vista de la letra tenías.
- El botón de las flechas devuelve la ventana a su tamaño y posición exactos.

## Se instala en dos pasos

```bash
node installer/instalar.mjs --mods mini-player   # el CSS
node installer/instalar-mini.mjs                 # la pieza nativa (pide administrador)
```

## Opciones

En *Ajustes > Zen Mods > Zen Mini*, sin reiniciar: `zen.mini.boton` (el botón) y `zen.mini.encima`
(siempre encima).

## Detalles que no se ven

- El widget es una capa de la ventana. YouTube Music sigue vivo debajo y con el foco (salvo mientras
  escribes en el buscador), así que sus atajos de teclado siguen valiendo.
- La búsqueda la hace la propia página, con tu sesión: el widget no habla con ningún otro servidor.
- El tamaño de antes se guarda en `zen.mini.antes` mientras hay widget: si cierras la app así, la
  siguiente vez abre con su tamaño normal.
- La imagen de un anuncio no se pinta, y durante él la letra se aparta.
- Ninguna animación en bucle. Se pregunta a la página una vez por segundo, y solo con el widget abierto.
- «Siempre encima» usa `SetWindowPos` de Windows: Gecko solo sabe hacerlo al abrir una ventana.

## Pruebas

```bash
node dev/tools/probar-mini.mjs   # sin navegador
```
