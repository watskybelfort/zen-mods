/* Pruebas de la identidad del tema en Letra Viva, sin navegador.
 *
 * Dos fallos que en vivo se ven como "la letra es de otra cancion" y que duran
 * semanas, porque lo que se busca mal se guarda en cache:
 *
 *   - Al cambiar de cancion la URL va por delante del titulo, y durante un
 *     anuncio el titulo es el del anuncio. El filtro decide cuando fiarse.
 *   - Un adorno del titulo sin limpiar hace que LRCLIB no encuentre nada; y uno
 *     limpiado de mas trae la letra de otra grabacion.
 *
 *   node dev/tools/probar-tema.mjs
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const fuente = readFileSync(join(raiz, 'mods/youtube-music/live-lyrics/src/25-tema.js'), 'utf8');
const { limpiarTitulo, desdeByline, crearFiltroTema } = new Function(`${fuente}\nreturn { limpiarTitulo, desdeByline, crearFiltroTema };`)();

let bien = 0;
let mal = 0;
const ok = (nombre, condicion, detalle = '') => {
  if (condicion) { bien++; return; }
  mal++;
  console.log(`  FALLA  ${nombre}\n         ${detalle}`);
};

// --- Titulos ---------------------------------------------------------------
for (const [crudo, limpio] of [
  ['Hungry Eyes (Official HD Video)', 'Hungry Eyes'],
  ['Hungry Eyes (Official Video)', 'Hungry Eyes'],
  ['Little Bird [Official 4K Music Video]', 'Little Bird'],
  ['Cancion (Official Lyric Video)', 'Cancion'],
  ['Cancion (Video Oficial HD)', 'Cancion'],
  ['Cancion (Vídeo Oficial)', 'Cancion'],
  ['Cancion (Official Video) [4K]', 'Cancion'],
  ['Cancion (feat. Otro) [Official Video]', 'Cancion (feat. Otro)'],
  // Otra grabacion: el adorno se queda, para no traer la letra de estudio.
  ['Cancion (Official Live Video)', 'Cancion (Official Live Video)'],
  ['Cancion (Official Video - Live in Paris)', 'Cancion (Official Video - Live in Paris)'],
  ['Cancion (En Vivo - Video Oficial)', 'Cancion (En Vivo - Video Oficial)'],
  ['Cancion (Official Acoustic Video)', 'Cancion (Official Acoustic Video)'],
  ['Cancion (Official Remix Video)', 'Cancion (Official Remix Video)'],
  ['Cancion (Versión Acústica) (Video Oficial)', 'Cancion (Versión Acústica)'],
  // Y lo que no es adorno, ni tocarlo.
  ['Video Killed the Radio Star', 'Video Killed the Radio Star'],
  ['Official Girl', 'Official Girl'],
  ['Cancion (Official Girl)', 'Cancion (Official Girl)'],
]) ok(`titulo «${crudo}»`, limpiarTitulo(crudo) === limpio, `llego «${limpiarTitulo(crudo)}»`);

for (const [byline, album] of [
  ['Rick Astley • 1.8B views • 19M likes', ''],
  ['Taylor Swift • 1989 • 2014', '1989'],
  ['Daft Punk • Random Access Memories • 2013', 'Random Access Memories'],
]) ok(`byline «${byline}»`, desdeByline(byline).album === album, desdeByline(byline).album);

// --- El filtro -------------------------------------------------------------
/* Recorre una linea de tiempo como lo hace vigilar(): cada 100 ms mira lo que hay
   y anota lo que se avisa. Cada tramo dura hasta el `hasta` del siguiente. */
const tema = (id, titulo, artista = 'A') => ({ id, titulo, artista, firma: `${id}|${titulo}|${artista}` });
const correr = (tramos, actual = null) => {
  const filtro = crearFiltroTema();
  const avisos = [];
  let t = 0;
  if (actual) { // el tema en curso se anuncio con su propio id en el reproductor
    filtro.listo(actual, null, { ahora: -10000, idReproductor: actual.id });
    filtro.listo(actual, null, { ahora: -9000, idReproductor: actual.id });
  }
  for (const { dura, id, rep = '', anuncio = false } of tramos) {
    for (const fin = t + dura; t < fin; t += 100) {
      if (id && actual && id.firma === actual.firma) continue;
      if (filtro.listo(id, actual, { anuncio, idReproductor: rep, ahora: t })) { actual = id; avisos.push({ t, tema: id && id.firma }); }
    }
  }
  return avisos;
};
const son = (avisos, ...firmas) => avisos.map((a) => a.tema).join(' ; ') === firmas.join(' ; ');

let r = correr([{ dura: 1000, id: tema('v1', 'Uno'), rep: 'v1' }]);
ok('la primera cancion sale a los 300 ms', son(r, 'v1|Uno|A') && r[0].t === 300, JSON.stringify(r));

r = correr([
  { dura: 200, id: tema('v2', 'Uno'), rep: 'v1' },
  { dura: 3000, id: tema('v2', 'Dos', 'B'), rep: 'v2' },
], tema('v1', 'Uno'));
ok('la URL por delante del titulo: un solo aviso, y bueno', son(r, 'v2|Dos|B') && r[0].t === 500, JSON.stringify(r));

r = correr([
  { dura: 1500, id: tema('v2', 'Uno'), rep: 'v1' },
  { dura: 3000, id: tema('v2', 'Dos'), rep: 'v2' },
], tema('v1', 'Uno'));
ok('y aunque tarde segundo y medio', son(r, 'v2|Dos|A'), JSON.stringify(r));

r = correr([
  { dura: 15000, id: tema('v1', 'Compra esto', 'Marca'), rep: 'ad1', anuncio: true },
  { dura: 2000, id: tema('v1', 'Uno'), rep: 'v1' },
]);
ok('un anuncio previo no se busca', son(r, 'v1|Uno|A'), JSON.stringify(r));

r = correr([{ dura: 5000, id: tema('v2', 'Uno'), rep: 'v2' }], tema('v1', 'Uno'));
ok('dos pistas con el mismo nombre: tarda, pero sale', son(r, 'v2|Uno|A') && r[0].t === 2500, JSON.stringify(r));

r = correr([{ dura: 1000, id: tema('v2', 'Dos'), rep: 'omv2' }], tema('v1', 'Uno'));
ok('con el videoclip puesto el id del reproductor es otro, y no se espera', son(r, 'v2|Dos|A') && r[0].t === 300, JSON.stringify(r));

r = correr([{ dura: 1000, id: tema('v2', 'Dos') }], tema('v1', 'Uno'));
ok('sin id del reproductor (gestor de userscripts) tambien va', son(r, 'v2|Dos|A') && r[0].t === 300, JSON.stringify(r));

r = correr([{ dura: 1000, id: null }], tema('v1', 'Uno'));
ok('quedarse sin tema se dice al momento', r.length >= 1 && r[0].tema === null && r[0].t === 0, JSON.stringify(r));

console.log(`${bien} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
