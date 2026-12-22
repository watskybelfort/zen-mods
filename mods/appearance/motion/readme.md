# Zen Motion

Movimiento y tipografía para la interfaz de Zen: el buscador entra animado con sus
resultados en cascada, las pestañas se abren y se cierran con gesto, los botones
responden al pulsarlos y los textos van en Montserrat. Compañero de Acrylic Zen,
pero se instala y se apaga por separado.

## Instalación

```bash
node installer/instalar.mjs              # el CSS, con los demás mods
node installer/instalar-motion.mjs       # la parte nativa (pide administrador)
```

La parte nativa solo hace falta para **Al cerrar pestañas**. Sin ella todo lo demás
funciona igual y las pestañas se cierran con el desvanecido de Zen. Va en el
directorio de instalación, así que una actualización de Zen se la lleva: se repone
con `node installer/instalar-motion.mjs --solo-instalacion`.

## Opciones

En *Ajustes > Zen Mods > Zen Motion*.

| Opción | Qué hace |
| --- | --- |
| **Velocidad del movimiento** | 120, 200 o 340 ms. |
| **Tipografía propia** | Montserrat, o la que escribas abajo. |
| **Animar el buscador** | Entrada del panel y resultados en cascada. |
| **Animar la apertura de pestañas** | La pestaña nueva entra desde el lado. |
| **Al cerrar pestañas** | *Apagado*: solo el desvanecido de Zen. *Suave* (de serie): las de abajo suben con un pequeño rebote, una tras otra. *Con caída*: además, la pestaña cerrada cae por la barra lateral. |

## Al cerrar pestañas

- El rebote es de 4,5 px como mucho y a los 550 ms del clic no se mueve nada, para
  que al cerrar varias seguidas la siguiente X ya esté bajo el ratón.
- La ficha que cae va dentro de la barra lateral y recortada a ella: nunca pasa por
  encima de la página.
- No se anima al cerrar más de cuatro a la vez, con «reducir movimiento», con la
  barra escondida en modo compacto, al mandar una pestaña a otra ventana, ni en los
  esenciales, Glance y la vista dividida, que ya tienen lo suyo.
- Al acabar no queda nada: ni animaciones, ni capas, ni atributos.

## Para otros mods

`--zm-dur-e`, `--zm-dur-fast`, `--zm-ease` y `--zm-font-e` son los valores
efectivos. Una animación propia en `.tabbrowser-tab` no debe usar `fill: both` ni
`forwards`: Zen cierra y reordena las pestañas con `opacity` y `transform` en
línea, y una animación que retiene su último fotograma los anula.

## Pruebas

```bash
node dev/tools/probar-motion.mjs         # tiempos, topes y cuándo se aparta
```
