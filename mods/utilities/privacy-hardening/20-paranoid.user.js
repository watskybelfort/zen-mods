// ===========================================================================
// Zen Hardening — nivel 'paranoid'
// ---------------------------------------------------------------------------
// Equivalente aproximado al nivel "Safest" de Tor Browser. Esto ya se nota al
// navegar todos los dias. Tiene sentido como medida temporal cuando
// Check-ZenExposure.ps1 dice EXPUESTO y Zen todavia no ha publicado la build,
// no tanto como configuracion permanente.
// ===========================================================================

// El interprete baseline (blinterp) NO se apaga, aunque estuvo aqui: con el nivel
// strict las paginas ya van sin JIT, y esta pref solo frenaba la interfaz de Zen,
// de 100 a 780 ms en el mismo bucle.

// El motor de expresiones regulares tambien compila a nativo, y ha tenido sus
// propios CVE. Este no cuenta como JIT y por eso va aparte; la interfaz no lo nota.
user_pref("javascript.options.native_regexp", false);

// WebGL. Entrega datos de la pagina directamente a los drivers graficos, que
// son codigo de terceros fuera del sandbox y una fuente clasica de fallos
// explotables. Es de lo mas rentable que se puede apagar.
//
// Rompe: mapas en 3D, visores de modelos, juegos web, algunos graficos.
user_pref("webgl.disabled", true);

// WebGPU: el sucesor de WebGL, y la misma superficie. Sin esto, apagar el otro
// dejaba la puerta de al lado abierta.
user_pref("dom.webgpu.enabled", false);

// Service workers: codigo de la pagina que queda registrado y puede ejecutarse
// en segundo plano, incluso sin la pestana abierta. Reduce la superficie
// persistente, que es la que sobrevive a cerrar el navegador.
//
// Rompe: modo sin conexion, notificaciones push, y algunas apps web tardan mas
// en cargar porque pierden su cache.
user_pref("dom.serviceWorkers.enabled", false);
