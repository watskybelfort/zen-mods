// ===========================================================================
// Zen Hardening — nivel 'strict'
// ---------------------------------------------------------------------------
// Aqui esta el unico cambio de este repo con impacto de seguridad de primer
// orden: quitarle el JIT a las paginas web.
//
// Por que el JIT. Para ir rapido, el motor de JavaScript compila el codigo de
// la pagina a codigo maquina en tiempo real y lo ejecuta. Eso obliga a tener
// memoria que es escribible y ejecutable a la vez, que es exactamente la
// condicion que un atacante necesita para convertir un fallo de memoria en
// ejecucion de codigo. Es la parte mas compleja y mas optimizada del motor, y
// por eso concentra una fraccion enorme de los CVE: mirando los datos de V8,
// alrededor del 45% de sus vulnerabilidades estan en el JIT.
//
// No es teorico ni antiguo. En el aviso MFSA de este mismo mes hay un
// CVE-2026-15718 clasificado como critical, titulado "Invalid pointer in the
// JavaScript: WebAssembly component". Ese es el tipo de fallo que estas prefs
// dejan fuera de alcance.
//
// El truco que hace esto asumible: other_processes_disable_jit. Apaga el JIT en
// los procesos de contenido —donde viven las paginas— y lo DEJA ENCENDIDO en el
// proceso padre, que es el de la interfaz de Zen.
//
// POR QUE NO ion + baselinejit + jit_trustedprincipals, que es lo que habia aqui:
// en Gecko 162 jit_trustedprincipals ya no hace nada, asi que apagar los dos
// compiladores se los quitaba tambien a la interfaz. Medido con el mismo bucle:
// la interfaz pasaba de 100 ms a 670. Con esta pref se queda en 100 y las paginas
// siguen sin JIT. blindar.mjs quita las tres viejas al volver a aplicar.
//
// Coste real: las webs con mucho JavaScript (editores online, hojas de calculo,
// mapas, juegos) van notablemente mas lentas. Navegacion, lectura, video y
// redes sociales apenas se enteran.
// ===========================================================================

// Sin JIT en ningun proceso que no sea el padre: ni el compilador de primer nivel
// ni el optimizador, que es donde viven los bugs de type confusion.
user_pref("javascript.options.other_processes_disable_jit", true);

// WebAssembly para contenido web. Es codigo binario compilado a nativo dentro
// del navegador; su superficie es enorme y es la componente del CVE critico
// citado arriba. wasm_trustedprincipals mantiene wasm disponible para el propio
// navegador.
//
// Rompe: Figma, Google Earth, emuladores web, algun editor de video online.
user_pref("javascript.options.wasm", false);
user_pref("javascript.options.wasm_trustedprincipals", true);

// WebRTC. Abre sockets y mete en juego los decodificadores de media con datos
// que llegan directos de otro par, no del servidor. Ademas filtra tu IP local
// aunque uses VPN.
//
// Rompe: videollamadas en el navegador (Meet, Jitsi, Discord web, WhatsApp web
// con llamadas). Si usas alguna a diario, quitate esta linea.
user_pref("media.peerconnection.enabled", false);
