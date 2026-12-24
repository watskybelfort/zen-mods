// Zen Isla — prefs que encienden el autoconfig.
//
// Va en <instalacion de Zen>/defaults/pref/. Las tres primeras son las mismas que
// siembran los demas mods nativos, repetidas a proposito para que cada uno se
// pueda instalar solo (la explicacion larga esta en la de Zen Web Apps).

pref('general.config.filename', 'config.js');
pref('general.config.obscure_value', 0);
pref('general.config.sandbox_enabled', false);

// --- Las del mod: salen en Ajustes > Zen Mods > Zen Isla ----------------------
pref('zen.isla.musica', true);
pref('zen.isla.musica-solo-ytmusic', true);
pref('zen.isla.musica-solo-compacto', false);
pref('zen.isla.descargas', true);

// Idioma de lo que muestran los mods: 'auto', 'es' o 'en'. Compartida por todos.
pref('zen.mods.idioma', 'auto');
