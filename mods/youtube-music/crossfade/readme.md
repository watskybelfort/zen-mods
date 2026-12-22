# Zen Mezcla

Funde el final de una canción con el principio de la siguiente en YouTube Music, sin segundo
reproductor. Guarda el final de la canción actual desde lo que el reproductor ya descargó y lo
deja sonando en Web Audio mientras el reproductor pasa a la siguiente.

**Estado: instalado el 04-11-2026. Falta probarlo con una sesión real.** Ver *Qué falta*.

El boton de la barra del reproductor abre el panel: encender y apagar, duracion del fundido (3 a
12 s), mezclar tambien al elegir una cancion, mezclar tambien en discos, y que calidad esta sonando
de verdad.

La barra del reproductor puede ser la de siempre o la nueva que YouTube Music esta sorteando
(`ytmusic-miniplayer`): los botones de los cuatro mods salen en las dos, siempre en el mismo orden
(letra, descargas, mezcla y movil), y se encogen en ventanas estrechas para no pisar a los de YouTube.

## Al elegir una cancion (15-12-2026)

Si eliges otra cancion mientras suena una (de la cola, de una lista, de la busqueda o con el boton
*siguiente*), la que sonaba sigue y se funde con la nueva, igual que al final. Se puede apagar en el
panel (*Tambien al elegir una cancion*).

Como funciona:

- **Reserva.** Mientras suena, se decodifica el tramo que viene (de lo que el reproductor ya bajo):
  desde 1 s antes hasta el fundido + 14 s por delante, renovado cuando se queda corto.
- **Sombra.** Esa reserva suena ya, en silencio y alineada muestra a muestra con el reproductor
  (la misma alineacion que la del final, por la toma). Se tira con una pausa, un salto, un atasco o
  un anuncio, y se vuelve a alinear al seguir. Si se separa de `currentTime`, tambien.
- **El cambio.** YouTube Music cambia de cancion quitando el `src` del video
  (`removeAttribute('src')` + `load()`). Sin sesion llama antes a `pause()`; **con sesion no**
  (medido con una cuenta Premium: la primera version esperaba el `pause()` y con sesion nunca
  mezclaba). Quitar el `src` con el video sonando (no una pausa sola) dispara el cambio: se baja el
  reproductor y se sube la sombra en la misma iteracion del grafo, y desde ahi todo es como al
  final: cola, entrada de la nueva y fundido.

Por que la sombra y no arrancar la reserva al cortar: MEDIDO, arrancarla en ese momento con la
posicion calculada repetia entre 237 y 293 ms de audio, distinto cada vez. Mientras YouTube Music
atiende el clic, `currentTime` se queda congelado hasta 0,4 s, y la cabeza real del grafo no se ve
desde JS. Con la sombra, el empalme medido es de 0 ms de error en 15 de 15 cambios.

No mezcla (corta como siempre): en pausa, en los primeros ~2 s de una cancion o tras un salto o
una pausa (la sombra aun se alinea), durante un fundido (la que esta entrando se corta como antes),
con otra velocidad o con un anuncio.

## Instalacion

```bash
node installer/instalar-mezcla.mjs                  # pide administrador, reinicia Zen
node installer/instalar-mezcla.mjs --solo-perfil    # tras cambiar el motor
node installer/instalar-mezcla.mjs --desinstalar
```

Apagado de emergencia: `zen.mezcla.encendido` en `false` y recargar la pestana.

Diagnostico, en la consola de la pagina: `window.__zenMezcla.estado()` y `.registro()`.

## Pruebas

```bash
node dev/tools/probar-mezcla.mjs          # la parte pura, sin navegador
node dev/tools/probar-barra.mjs           # el sitio del boton en las dos barras, sin navegador
bash mods/youtube-music/crossfade/sonda/copia.sh crear      # copia de Zen, perfil en blanco, sin sonido
bash mods/youtube-music/crossfade/sonda/copia.sh arrancar
node mods/youtube-music/crossfade/sonda/casos.mjs           # las reglas, contra el reproductor real
node mods/youtube-music/crossfade/sonda/vivo.mjs 1          # una mezcla completa
node mods/youtube-music/crossfade/sonda/elegir.mjs          # mezclar al elegir: 12 casos
PUERTO=9347 SIN_NAVEGAR=1 node mods/youtube-music/crossfade/sonda/elegir.mjs   # contra una copia del perfil real, con sesion
```

La copia usa el puerto 9344: el 9333 puede estar ocupado por otra app de Chromium.

**Limite de la sesion anonima.** Sin cuenta, solo `dQw4w9WgXcQ` aguanta saltos y aceleraciones.
Las demas se atascan, con el mod apagado o encendido (`mods/youtube-music/crossfade/sonda/salto.mjs`).

## Que falta

Comprobado contra el reproductor real, en una copia sin sesion: mezcla completa con Opus y con AAC,
apagada, repetir una, salto de posicion, pausa, siguiente durante el fundido, volumen y silencio
antes y durante el fundido, y corte si entra un anuncio.

Sin comprobar, porque hace falta una sesion real:

- Varias mezclas seguidas por la cola de verdad. Sin sesion, las canciones se quedan sin audio hacia
  el segundo 50, con el mod apagado o encendido. Solo `dQw4w9WgXcQ` llega al final.
- El formato que recibe una cuenta Premium.
- La conexion tras un primer gesto con autoplay bloqueado: la prueba se cruzo con un anuncio. Sin
  conectar no hay mezcla, pero tampoco silencio: el video sigue sonando por su camino normal.
- Como suena: las curvas estan medidas, no escuchadas.

Si algo falla: `window.__zenMezcla.registro()` en la consola de la pagina.
