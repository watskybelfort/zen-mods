// Zen Mini — prefs que encienden el autoconfig y los interruptores del mod.
//
// Va en <instalacion de Zen>/defaults/pref/. Las tres primeras son de la
// aplicacion y estan repetidas a proposito, igual que en los otros mods nativos:
// cada uno tiene que poder instalarse solo.

pref('general.config.filename', 'config.js');
pref('general.config.obscure_value', 0);
pref('general.config.sandbox_enabled', false);

// Los de Ajustes > Zen Mods > Zen Mini.
pref('zen.mini.boton', true);
pref('zen.mini.encima', true);

// Idioma de lo que muestran los mods: 'auto' (el de Zen), 'es' o 'en'.
// Compartida por todos los mods.
pref('zen.mods.idioma', 'auto');
