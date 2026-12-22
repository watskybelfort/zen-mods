// Zen Motion — prefs que encienden el autoconfig.
//
// Va en <instalacion de Zen>/defaults/pref/, que es:
//   Windows   C:\Program Files\Zen Browser\defaults\pref\
//   macOS     /Applications/Zen.app/Contents/Resources/defaults/pref/
//
// Las tres primeras son de la APLICACION, no del perfil: el cargador las lee
// antes de que haya perfil. Son las mismas que siembran los demas mods nativos y
// estan repetidas a proposito, para que cada uno se pueda instalar solo.
// obscure_value a 0 deja que config.js sea texto normal, y sandbox_enabled a
// false es lo que le permite usar Services y Components.

pref('general.config.filename', 'config.js');
pref('general.config.obscure_value', 0);
pref('general.config.sandbox_enabled', false);

// --- La del mod ------------------------------------------------------------
// «Al cerrar pestanas», en Ajustes > Zen Mods > Zen Motion:
//   'off'    nada propio; queda el desvanecido de Zen
//   'soft'   las pestanas de debajo suben con un rebote en ola
//   'fall'   lo mismo, y la pestana cerrada cae por la barra lateral
pref('zen-motion.close-tabs', 'soft');

// Idioma de lo que muestran los mods: 'auto' (el de la pagina o el de Zen), 'es' o 'en'.
// Compartida por todos los mods; con valor por defecto para que llegue a las paginas.
pref('zen.mods.idioma', 'auto');
