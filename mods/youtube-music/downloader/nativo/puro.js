/* Zen Descargas — la parte pura. Sin DOM, sin procesos, sin red: se prueba en node
 * (dev/tools/probar-descargas.mjs) y la cargan igual la pagina y el proceso padre.
 *
 * Tres cosas:
 *
 *   Validar      cada mensaje que llega de la pagina. El padre no se fia de la
 *                pagina: YouTube corre ahi sus propios scripts, y aunque el puente
 *                vive en la caja y no en `window`, lo que entra se comprueba otra vez.
 *   Argumentos   la linea de yt-dlp, como LISTA y nunca como texto de shell. La URL
 *                la arma el padre a partir del id de 11 caracteres: la pagina no
 *                puede colar una URL, una opcion ni un `--exec`.
 *   Leer         las lineas que imprime yt-dlp (progreso, titulo, archivo final y
 *                errores), con las plantillas que pone `argumentos`.
 */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.ZenDescargasPuro = api;
})(this, () => {
  'use strict';

  const LIMITES = Object.freeze({
    simultaneas: 2,      // descargas a la vez
    cola: 25,            // pendientes como mucho
    historial: 30,       // terminadas que se recuerdan en el panel
    duracionMax: 45 * 60 * 1000, // una descarga que tarda mas se corta
    porMinuto: 30,       // peticiones de descarga por minuto, entre todas las pestanas
    mensaje: 4096,       // bytes de un mensaje de la pagina
    listas: 5,           // playlists en marcha a la vez (sus canciones comparten las `simultaneas`)
    porLista: 1000,      // canciones de una playlist como mucho
    fallosSeguidos: 5,   // fallos seguidos con los que una playlist se para
    leerLista: 5 * 60 * 1000, // tiempo para leer que canciones trae
  });

  const MODOS = ['audio', 'video'];
  const CALIDADES = ['max', '2160', '1440', '1080', '720', '480'];
  const FORMATOS_AUDIO = ['mp3', 'm4a'];
  const AJUSTES = {
    calidad: CALIDADES,
    audio: FORMATOS_AUDIO,
    cookies: [true, false],
  };

  // El id de un video de YouTube: 11 caracteres de base64 para URL. Es lo unico que
  // viaja de la pagina al padre para elegir que se baja.
  const esId = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{11}$/.test(v);
  const esIdTrabajo = (v) => typeof v === 'string' && /^[a-z0-9]{1,16}$/.test(v);

  // Saca el id de una direccion de YouTube o YouTube Music. Solo para la pagina
  // (la suya), y solo de las formas conocidas.
  const idDeUrl = (texto) => {
    let u;
    try { u = new URL(texto); } catch (e) { return null; }
    if (!/^(www\.|m\.|music\.)?youtube\.com$/.test(u.hostname) && u.hostname !== 'youtu.be') return null;
    if (u.hostname === 'youtu.be') return esId(u.pathname.slice(1)) ? u.pathname.slice(1) : null;
    const v = u.searchParams.get('v');
    if (esId(v)) return v;
    const m = u.pathname.match(/^\/(?:shorts|live|embed)\/([A-Za-z0-9_-]{11})(?:[/?#]|$)/);
    return m ? m[1] : null;
  };

  // El id de una playlist o de un album. Fuera quedan los mixes y las radios (RD...),
  // que YouTube va inventando y no terminan nunca; RDCLAK5uy_ si, que son las
  // playlists editoriales de YouTube Music. LL, LM y WL son "Me gusta", "Musica que
  // te gusta" y "Ver mas tarde": privadas, piden la sesion.
  const esIdLista = (v) => typeof v === 'string'
    && /^(?:(?:PL|UU|FL|OLAK5uy_|RDCLAK5uy_)[A-Za-z0-9_-]{10,64}|MPREb_[A-Za-z0-9_-]{8,24}|LL|LM|WL)$/.test(v);
  const esAlbum = (v) => /^(?:OLAK5uy_|MPREb_)/.test(v);

  const idDeLista = (texto) => {
    let u;
    try { u = new URL(texto); } catch (e) { return null; }
    if (!/^(www\.|m\.|music\.)?youtube\.com$/.test(u.hostname)) return null;
    const enRuta = u.pathname.match(/^\/browse\/([A-Za-z0-9_-]+)$/);
    const v = (enRuta ? enRuta[1] : u.searchParams.get('list') || '').replace(/^VL/, '');
    return esIdLista(v) ? v : null;
  };

  const limpiarTitulo = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200) : '');

  // El nombre de la playlist como nombre de carpeta. Lo que Windows no admite pasa a
  // su letra ancha, como hace yt-dlp con los archivos. % y $ tambien: yt-dlp expande
  // las variables de entorno que encuentre en la ruta de destino.
  const ANCHAS = { '<': '＜', '>': '＞', ':': '：', '"': '＂', '/': '⧸', '\\': '⧹', '|': '｜', '?': '？', '*': '＊', '%': '％', '$': '＄' };
  const nombreCarpeta = (titulo) => {
    const n = [...limpiarTitulo(titulo)].map((c) => ANCHAS[c] || c).join('').replace(/\s+/g, ' ')
      .slice(0, 80).replace(/[\ud800-\udbff]$/, '').replace(/^[. ]+|[. ]+$/g, '');
    if (!n) return 'Playlist';
    return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n) ? '_' + n : n;
  };

  // Lo que la pagina puede pedir. Todo lo demas se descarta sin contestar.
  const validar = (m) => {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
    switch (m.tipo) {
      case 'hola':
      case 'adios':
      case 'carpeta':
        return { tipo: m.tipo };
      case 'descargar': {
        if (!esId(m.id) || !MODOS.includes(m.modo)) return null;
        return { tipo: 'descargar', id: m.id, modo: m.modo, titulo: limpiarTitulo(m.titulo) };
      }
      case 'descargar-lista':
        if (!esIdLista(m.lista) || !MODOS.includes(m.modo)) return null;
        return { tipo: 'descargar-lista', lista: m.lista, modo: m.modo, titulo: limpiarTitulo(m.titulo) };
      case 'reintentar':
      case 'cancelar':
      case 'mostrar':
      case 'quitar':
        return esIdTrabajo(m.trabajo) ? { tipo: m.tipo, trabajo: m.trabajo } : null;
      case 'ajuste': {
        // hasOwnProperty y no AJUSTES[m.clave] a secas: una clave como
        // 'constructor' o '__proto__' trae algo del prototipo, y validar tiene
        // que descartarla, no reventar al llamarle .includes.
        if (!Object.prototype.hasOwnProperty.call(AJUSTES, m.clave)) return null;
        const permitidos = AJUSTES[m.clave];
        if (!permitidos.includes(m.valor)) return null;
        return { tipo: 'ajuste', clave: m.clave, valor: m.valor };
      }
      default:
        return null;
    }
  };

  // --- Iconos -----------------------------------------------------------------
  // Cada pieza de los iconos del panel (motor.js) empieza por una letra que dice
  // la forma; detras van sus numeros separados por espacios:
  //   C cx cy r            circulo
  //   R x y ancho alto r   rectangulo
  //   F ...                trazado relleno
  //   ...                  trazado normal
  // Se quita UNA letra, no dos: con dos, la primera coordenada perdia su primer
  // digito y 'C6 18 3' salia con cx vacio (el circulo se iba al borde).
  const formaIcono = (d) => {
    if (d[0] === 'C') {
      const [cx, cy, r] = d.slice(1).split(' ');
      return { forma: 'circle', atributos: { cx, cy, r } };
    }
    if (d[0] === 'R') {
      const [x, y, ancho, alto, r] = d.slice(1).split(' ');
      return { forma: 'rect', atributos: { x, y, width: ancho, height: alto, rx: r } };
    }
    if (d[0] === 'F') return { forma: 'path', atributos: { d: d.slice(1) }, relleno: true };
    return { forma: 'path', atributos: { d } };
  };

  // --- yt-dlp ---------------------------------------------------------------
  // Marcas al principio de cada linea que nos interesa: el resto de la salida de
  // yt-dlp (avisos, [youtube] ...) se ignora salvo los ERROR:.
  const MARCA = '@@zd ';
  const PLANTILLA_PROGRESO = MARCA + 'P %(progress.downloaded_bytes)s %(progress.total_bytes,progress.total_bytes_estimate)s %(progress.speed)s %(progress.eta)s';

  // Nombre del archivo. Para la musica, "Artista - Cancion" cuando YouTube Music
  // trae los metadatos de la pista, y el titulo a secas cuando no (un video normal
  // ya suele llevar el artista en el titulo). yt-dlp limpia lo que no vale en un
  // nombre de archivo de Windows.
  const PLANTILLA_AUDIO = '%(artist&{} - |)s%(track,title)s.%(ext)s';
  const PLANTILLA_VIDEO = '%(title)s.%(ext)s';

  // Recorta la portada a cuadrado (las miniaturas de YouTube son 16:9 con bandas)
  // y la pasa a JPEG, que es lo que entienden todas las etiquetas de MP3.
  const RECORTE_PORTADA = 'ThumbnailsConvertor+ffmpeg_o:-c:v mjpeg -qmin 1 -qscale:v 2 -vf crop="\'if(gt(ih,iw),iw,ih)\':\'if(gt(iw,ih),ih,iw)\'"';

  // Las opciones comunes a leer una playlist y a bajar.
  const comunes = (o) => {
    const a = [];
    if (o.js && o.js.ruta) a.push('--js-runtimes', o.js.nombre + ':' + o.js.ruta);
    if (o.cookies) a.push('--cookies-from-browser', 'firefox:' + o.cookies);
    return a;
  };

  // La linea que lee que trae una playlist, sin bajar nada.
  const argumentosLista = (lista, o) => {
    if (!esIdLista(lista)) throw new Error('lista no valida');
    return [
      // Sin la configuracion del usuario, por lo mismo que en `argumentos`.
      '--ignore-config', '--no-update', '--no-colors', '--encoding', 'utf-8', '--retries', '5',
      '--flat-playlist', '-I', '1:' + LIMITES.porLista,
      '--print', MARCA + 'V %(.{id,title,channel,uploader,playlist_title,playlist_count})j',
      ...comunes(o),
      '--',
      lista.startsWith('MPREb_') ? 'https://music.youtube.com/browse/' + lista : 'https://www.youtube.com/playlist?list=' + lista,
    ];
  };

  // De las lineas leidas, que hay que bajar: sin repetidos y sin las borradas o
  // privadas. Dos videos distintos con el mismo titulo y canal darian el mismo archivo
  // (yt-dlp creeria que ya esta bajado): esos llevan el id en el nombre. En un album,
  // cada una lleva su numero de pista.
  const entradasDeLista = (lista, leidas) => {
    const vistos = new Set();
    const nombres = new Map();
    const clave = (e) => (e.autor + '\n' + e.titulo).toLowerCase();
    const buenas = leidas.filter((e) => {
      if (vistos.has(e.id) || /^\[(Private|Deleted) video\]$/.test(e.titulo)) return false;
      vistos.add(e.id);
      nombres.set(clave(e), (nombres.get(clave(e)) || 0) + 1);
      return true;
    });
    return buenas.map((e, i) => ({
      id: e.id,
      titulo: e.titulo || e.id,
      ...(esAlbum(lista) ? { pista: i + 1 } : {}),
      ...(nombres.get(clave(e)) > 1 ? { conId: true } : {}),
    }));
  };

  /**
   * La linea de yt-dlp para un trabajo.
   *   t.id        id de 11 caracteres (validado)
   *   t.modo      'audio' | 'video'
   *   t.pista     numero de pista, si es de un album
   *   t.conId     poner el id en el nombre del archivo
   *   o.calidad   'max' | '2160' | ... (video)
   *   o.audio     'mp3' | 'm4a'
   *   o.carpeta   donde va el archivo
   *   o.ffmpeg    carpeta de ffmpeg, o null si no hay
   *   o.js        { nombre: 'deno'|'node', ruta } para los retos de YouTube, o null
   *   o.cookies   ruta del perfil de Zen si se usa la sesion, o null
   *   o.temporal  carpeta para los trozos a medio bajar
   */
  const argumentos = (t, o) => {
    if (!esId(t.id) || !MODOS.includes(t.modo)) throw new Error('trabajo no valido');
    const a = [
      // Sin la configuracion del usuario: un yt-dlp.conf con --exec correria aqui.
      '--ignore-config',
      '--no-update',
      '--no-playlist',
      '--newline',
      '--no-colors',
      '--progress',
      '--no-mtime',
      '--windows-filenames',
      '--trim-filenames', '150',
      '--encoding', 'utf-8',
      '--concurrent-fragments', '4',
      '--retries', '5',
      '--fragment-retries', '5',
      '--progress-template', 'download:' + PLANTILLA_PROGRESO,
      '--print', 'before_dl:' + MARCA + 'T %(title)s',
      '--print', 'after_move:' + MARCA + 'F %(filepath)s',
      '-P', o.carpeta,
    ];
    if (o.temporal) a.push('-P', 'temp:' + o.temporal);
    if (o.ffmpeg) a.push('--ffmpeg-location', o.ffmpeg);
    a.push(...comunes(o));
    const pista = Number.isInteger(t.pista) && t.pista > 0 ? String(t.pista).padStart(2, '0') : '';
    const nombre = (plantilla) => (pista ? pista + ' - ' : '') + (t.conId ? plantilla.replace('.%(ext)s', ' [%(id)s].%(ext)s') : plantilla);
    if (pista) a.push('--parse-metadata', pista + ':%(meta_track)s');

    if (t.modo === 'audio') {
      a.push('-o', nombre(PLANTILLA_AUDIO));
      if (o.ffmpeg) {
        if (o.audio === 'm4a') {
          a.push('-f', 'ba[ext=m4a]/ba', '-x', '--audio-format', 'm4a');
        } else {
          a.push('-f', 'ba', '-x', '--audio-format', 'mp3', '--audio-quality', '0');
        }
        a.push('--embed-metadata', '--embed-thumbnail', '--convert-thumbnails', 'jpg', '--ppa', RECORTE_PORTADA);
      } else {
        // Sin ffmpeg no se convierte ni se etiqueta: el audio tal cual lo da YouTube.
        a.push('-f', 'ba[ext=m4a]/ba');
      }
    } else {
      a.push('-o', nombre(PLANTILLA_VIDEO));
      if (o.ffmpeg) {
        // Primero la resolucion, luego H.264 y AAC, que son los que abre cualquier
        // reproductor. Por encima de 1080p YouTube solo tiene VP9/AV1 y se usan esos.
        const res = o.calidad && o.calidad !== 'max' ? 'res:' + o.calidad : 'res';
        a.push('-S', res + ',vcodec:h264,acodec:m4a', '--merge-output-format', 'mp4', '--embed-metadata', '--embed-chapters');
      } else {
        // Sin ffmpeg no se puede juntar imagen y sonido: el mejor archivo que ya
        // venga con los dos.
        a.push('-f', 'b');
      }
    }
    a.push('--', 'https://www.youtube.com/watch?v=' + t.id);
    return a;
  };

  // Una linea de la salida. Devuelve { tipo, ... } o null si no interesa.
  const leerLinea = (linea) => {
    const l = String(linea).replace(/\r$/, '');
    if (l.startsWith(MARCA)) {
      const resto = l.slice(MARCA.length);
      const tipo = resto[0];
      const valor = resto.slice(2);
      if (tipo === 'T') return { tipo: 'titulo', titulo: valor.trim() };
      if (tipo === 'F') return { tipo: 'archivo', ruta: valor.trim() };
      if (tipo === 'V') {
        let e;
        try { e = JSON.parse(valor); } catch (x) { return null; }
        if (!e || !esId(e.id)) return null;
        return {
          tipo: 'entrada',
          id: e.id,
          titulo: limpiarTitulo(e.title),
          autor: limpiarTitulo(e.channel || e.uploader),
          // Los albumes llegan como "Album - Discovery".
          lista: limpiarTitulo(e.playlist_title).replace(/^Album - /, ''),
          total: Number.isInteger(e.playlist_count) ? e.playlist_count : 0,
        };
      }
      if (tipo === 'P') {
        const [bajado, total, velocidad, eta] = valor.trim().split(' ').map(Number);
        return {
          tipo: 'progreso',
          bajado: Number.isFinite(bajado) ? bajado : 0,
          total: Number.isFinite(total) && total > 0 ? total : 0,
          velocidad: Number.isFinite(velocidad) ? velocidad : 0,
          eta: Number.isFinite(eta) ? eta : null,
        };
      }
      return null;
    }
    if (/^ERROR:/.test(l)) return { tipo: 'error', texto: l.replace(/^ERROR:\s*/, '').slice(0, 500) };
    if (/^\[(ExtractAudio|Merger|VideoConvertor|EmbedThumbnail|Metadata|ThumbnailsConvertor|FixupM4a|FixupM3u8)\]/.test(l)) return { tipo: 'procesando' };
    return null;
  };

  // Que se le dice al usuario por cada error conocido de yt-dlp. `codigo` lo usa
  // el panel para ofrecer la salida (encender la sesion, por ejemplo).
  const explicarError = (texto) => {
    const t = String(texto || '');
    if (/rate.?limited|HTTP Error 429|try again later/i.test(t)) return { codigo: 'ritmo', en: 'YouTube is asking to slow down. Wait about an hour and try again.', es: 'YouTube pide ir más despacio. Espera alrededor de una hora y vuelve a intentarlo.' };
    if (/playlist (does not exist|is private)|playlist type is unviewable/i.test(t)) return { codigo: 'lista-privada', en: 'This playlist is private or does not exist. If it is yours, turn on "Use my YouTube session" and try again.', es: 'Esta lista es privada o no existe. Si es tuya, activa «Usar mi sesión de YouTube» y vuelve a intentarlo.' };
    if (/confirm you.?re not a bot|Sign in to confirm/i.test(t)) return { codigo: 'bot', en: 'YouTube asked to confirm you are not a bot. Turn on "Use my YouTube session" and try again.', es: 'YouTube pide confirmar que no eres un bot. Activa «Usar mi sesión de YouTube» y vuelve a intentarlo.' };
    if (/\bage\b|inappropriate for some users|confirm your age/i.test(t)) return { codigo: 'edad', en: 'This video is age-restricted. Turn on "Use my YouTube session" (signed in) and try again.', es: 'Este vídeo tiene restricción de edad. Activa «Usar mi sesión de YouTube» (con la cuenta iniciada) y vuelve a intentarlo.' };
    if (/members.only|Join this channel/i.test(t)) return { codigo: 'socios', en: 'Members-only video: it needs your session and a membership.', es: 'Vídeo solo para miembros: hace falta tu sesión y ser miembro.' };
    if (/Private video/i.test(t)) return { codigo: 'privado', en: 'This video is private.', es: 'Este vídeo es privado.' };
    if (/not available in your country|geo.?restrict/i.test(t)) return { codigo: 'pais', en: 'Not available in your country.', es: 'No está disponible en tu país.' };
    if (/live event will begin|is live|Premieres in/i.test(t)) return { codigo: 'directo', en: 'Live streams and premieres can be downloaded once they end.', es: 'Los directos y estrenos se pueden bajar cuando terminan.' };
    if (/ffmpeg|ffprobe/i.test(t)) return { codigo: 'ffmpeg', en: 'ffmpeg is missing or failed. Run the installer again.', es: 'Falta ffmpeg o falló. Vuelve a ejecutar el instalador.' };
    if (/HTTP Error 403|Requested format is not available|Unable to extract|nsig|signature/i.test(t)) return { codigo: 'ytdlp', en: 'YouTube changed something. Updating the downloader; try again in a minute.', es: 'YouTube cambió algo. Se está actualizando el descargador; inténtalo en un minuto.' };
    if (/Video unavailable|has been removed/i.test(t)) return { codigo: 'no-existe', en: 'This video is unavailable.', es: 'Este vídeo no está disponible.' };
    if (/timed out|getaddrinfo|Connection|Network/i.test(t)) return { codigo: 'red', en: 'Network problem. Check your connection and try again.', es: 'Problema de red. Revisa la conexión y vuelve a intentarlo.' };
    return { codigo: 'otro', en: 'The download failed: ' + t.slice(0, 160), es: 'La descarga falló: ' + t.slice(0, 160) };
  };

  // Lleva la cuenta del progreso de un trabajo con varias partes (en video, la
  // imagen y luego el sonido, cada una con su propio 0-100 %). La imagen pesa casi
  // todo: se le da el 90 % de la barra.
  const progreso = (estado, p, modo, conFfmpeg) => {
    const e = estado || { parte: 0, ultimo: 0, total: 0 };
    if (p.total && e.total && (p.total !== e.total) && p.bajado < e.ultimo) e.parte++;
    else if (p.bajado < e.ultimo * 0.5) e.parte++;
    e.ultimo = p.bajado;
    e.total = p.total;
    const frac = p.total ? Math.min(1, p.bajado / p.total) : 0;
    let pct;
    if (modo === 'video' && conFfmpeg) pct = e.parte === 0 ? frac * 90 : 90 + Math.min(1, frac) * 9;
    else pct = frac * 99;
    e.pct = Math.max(e.pct || 0, Math.round(pct * 10) / 10);
    return e;
  };

  return {
    LIMITES, MODOS, CALIDADES, FORMATOS_AUDIO, AJUSTES, MARCA,
    esId, esIdTrabajo, esIdLista, idDeUrl, idDeLista, nombreCarpeta, validar, formaIcono,
    argumentos, argumentosLista, entradasDeLista, leerLinea, explicarError, progreso,
  };
});
