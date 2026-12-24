# Zen Caratula (Living Cover)

La tarjeta de medios que Zen pone al pie de la barra lateral, convertida en el "Ahora suena" de
iOS. Sirve para YouTube Music y para cualquier web que publique su portada.

- **Portada.** La miniatura ocupa el sitio del icono de la web y el fondo son los colores de la
  portada, difuminados. Al apuntar, la portada grande nace de la miniatura y la sustituye.
- **YouTube Music primero.** Mientras tenga música, aunque esté en pausa, la tarjeta es la suya y las
  de otras webs se apartan. Vuelven al cerrar su tarjeta con la X o al cerrar YouTube Music.
- **También desde su app web.** Lo que suena en la app de YouTube Music sale en la ventana normal de
  Zen, con todos sus controles. Un clic en la tarjeta lleva a la app.
- **Halo.** Un resplandor suave con ese color al pie de la barra lateral mientras suena algo.
- **Ecualizador.** Tres barritas en la pestaña que suena, en el hueco del altavoz (al apuntar vuelve
  el altavoz). Laten unos 6 s al empezar cada canción y se quedan quietas. Son decorativas: no leen
  el audio.
- **Volumen con la rueda.** Sobre la tarjeta, o con **Alt + rueda** sobre la pestaña que suena (sin
  Alt la lista de pestañas se desplaza como siempre). Cada paso son 5 puntos. Sale una cápsula de
  cristal como la de iOS que se va sola en menos de un segundo.

Al cambiar de canción todo se funde en 0,7 s.

## Se instala en dos pasos

```bash
node installer/instalar.mjs --mods living-cover   # el CSS
node installer/instalar-caratula.mjs              # la pieza nativa (pide administrador)
```

Hacen falta los dos. Con solo uno no se rompe nada: la tarjeta es la de Zen. Para quitarlo,
`node installer/instalar-caratula.mjs --desinstalar`.

## Opciones

En *Ajustes > Zen Mods > Zen Caratula*, y surten efecto al momento:

| Pref | Qué enciende |
| --- | --- |
| `zen.caratula.prioridad` | YouTube Music primero, también desde su app |
| `zen.caratula.portada` | la portada en la tarjeta |
| `zen.caratula.halo` | el halo |
| `zen.caratula.ecualizador` | las barritas de la pestaña |
| `zen.caratula.volumen` | la rueda |

## Detalles que no se ven

- **Anuncios.** La imagen de un anuncio de YouTube no se pinta nunca: se queda la portada anterior o,
  si no había, la tarjeta de Zen.
- **Legible con cualquier portada.** El fondo se oscurece lo que pida cada portada. Medido en
  pantalla con una blanca, una negra y una amarilla: 5,5:1 o más en título, artista y tiempos.
- **En reposo no cuesta nada.** Ninguna animación en bucle. CPU del proceso padre dibujando por
  software: 1,7 % con el mod y 1,7 % sin él.
- **Si Zen cambia por dentro**, la tarjeta se queda como la de Zen y sale un aviso `[caratula]` en la
  consola del navegador.
- Las portadas `blob:` y `data:` se ignoran: las tendría que abrir el proceso padre.

## El volumen de YouTube Music

Hay dos barras en circulación y se mueven distinto (medido el 22-12-2026):

| | Deslizador | Escala |
| --- | --- | --- |
| Vieja | `ytmusic-player-bar #volume-slider`, evento `change` | curva: 45 en la barra son 16 en el reproductor |
| Nueva | `ytmusic-miniplayer .ytSliderShapeVerticalSlider`, evento `input` | curva al cargar; lineal en cuanto se arrastra |

`setVolume` no mueve ninguno de los dos, así que se mueve el deslizador, que es lo que se ve. En la
nueva se respeta la escala que esté puesta; si no, bajar un paso subía el sonido de golpe.

Convive con Zen Mezcla: girar la rueda durante un fundido no da saltos y el volumen se conserva.

Limitaciones: en la barra nueva, YouTube Music no guarda el volumen al recargar la página (tampoco si
lo cambias a mano). Una web que reproduzca con un elemento de audio que no está en la página no se
puede controlar, y si una web devuelve su volumen no se insiste.

## Pruebas

```bash
node dev/tools/probar-caratula.mjs   # contraste, color, rueda y escalas de volumen, sin navegador
```
