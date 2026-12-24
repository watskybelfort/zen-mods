# Zen Isla

Una píldora negra, al estilo de la Dynamic Island, que nace arriba y en el centro de la
página solo cuando pasa algo, y luego se recoge. En reposo no hay nada en pantalla: el
elemento está oculto, vacío y sin animaciones.

| Cuándo | Qué enseña |
| --- | --- |
| Cambia la canción de YouTube Music y no la estás mirando, en una pestaña o en su app web | Portada, título y artista durante unos 4 segundos, con las barritas del color de la portada |
| Hay una descarga en marcha | Nombre, velocidad y un anillo que avanza. A los 3 segundos se encoge hasta quedar solo el anillo (40 px) |
| Hay varias descargas a la vez | Un solo aviso con el avance de todas juntas |
| Suena otra canción mientras descargas | La canción en la píldora y el anillo aparte, en una gota al lado |
| Termina una descarga | El anillo se convierte en una marca de verificación. Clic para ver el archivo |
| Falla una descarga | Anillo rojo y «No se pudo descargar» |

**Al detener el ratón encima** crece: con la música enseña la barra de tiempo y los
controles (anterior, pausa y siguiente); con las descargas, el tamaño, el tiempo que
falta y el botón de cancelar. Un clic en la canción lleva a su pestaña, y en una
descarga en marcha, a las descargas de Zen.

## No estorba

- **No roba clics.** Solo despierta si el ratón se queda quieto encima un cuarto de
  segundo. Cruzar por ahí, o hacer clic sin detenerse, le llega a la página.
- **No tapa botones.** Nace por debajo de la cabecera de la página y, en vista dividida,
  centrada en la hoja activa. Si cambias de hoja, se desliza a la otra.
- **Una sola ventana.** Los avisos salen en la ventana activa, aunque la música suene en
  otra. La música de una app web avisa siempre en la ventana normal; si la app la tapa o está
  minimizada, el aviso espera hasta dos minutos y sale al volver. Lo de las ventanas privadas se queda en las privadas.
- **No avisa de los anuncios** de YouTube y YouTube Music, ni de los que se titulan
  «Anuncio» o «Advertisement».
- Se oculta con un video a pantalla completa y respeta la opción de reducir movimiento.

## Ajustes

En *Ajustes > Zen Mods > Zen Isla*. Surten efecto al momento, sin reiniciar.

| Ajuste | De fábrica |
| --- | --- |
| Mostrar la canción cuando cambia en una pestaña que no estás mirando | Sí |
| Mostrar solo las canciones de YouTube Music | Sí |
| Mostrar las canciones solo en modo compacto | No |
| Mostrar las descargas, también las de Zen Descargas | Sí |

El de modo compacto viene bien si ya ves la canción en la barra lateral, por ejemplo con Carátula
Viva. Mientras la Isla enseña las descargas, la animación de descarga de Zen se apaga; al
apagar ese ajuste o el mod, vuelve sola.

## Instalar

```
node installer/instalar.mjs --mods island
node installer/instalar-isla.mjs
```

El primero pone el aspecto y el segundo la pieza nativa, que es la que hace el trabajo y
necesita permiso de escritura en la carpeta de Zen. Con `--desinstalar` se quita.

## Por dentro

- `chrome.css`: el aspecto, y la marca `--isla-activa` por la que la pieza nativa sabe si
  el mod está encendido.
- `nativo/ventana.js`: lo carga `core/config.js` en cada ventana. La parte de lógica se
  prueba sin navegador con `node dev/tools/probar-isla.mjs`.
- Zen Descargas no necesita nada especial: la Isla escucha el estado que su
  `descargador.js` ya reparte (`zen-descargas:a-pagina`). El formato está en la cabecera
  de `ventana.js`, y los enganches con Zen en `dev/contract/zen-isla.json`.

La posición de la canción es la que declara la página. Si una web la declara mal, la barra
de tiempo sale mal también.
