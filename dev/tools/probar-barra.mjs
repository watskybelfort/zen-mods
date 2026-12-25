/* Pruebas de los botones en la barra de YouTube Music, sin navegador.
 *
 * YouTube Music sortea dos barras y los cuatro mods ponen su boton en la que
 * toque. El trozo que decide donde (BarraYT) va repetido en los cuatro, porque
 * cada uno se instala suelto y en su propia caja. Aqui se comprueba:
 *
 *   1. Que las cuatro copias son iguales: arreglar solo una es el fallo tipico.
 *   2. Que el orden es siempre el mismo llegue quien llegue primero, en las dos.
 *   3. Que ningun mod vuelve a mirar solo la barra de siempre.
 *
 *   node dev/tools/probar-barra.mjs
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'mods', 'youtube-music');
const leer = (f) => readFileSync(join(raiz, f), 'utf8').replace(/\r\n/g, '\n');
const COPIAS = {
  letra: 'live-lyrics/src/89-barra.js',
  descargas: 'downloader/nativo/motor.js',
  mezcla: 'crossfade/nativo/motor.js',
  remoto: 'phone-remote/nativo/motor.js',
};

let bien = 0;
let mal = 0;
const prueba = (nombre, fn) => {
  try { fn(); bien++; } catch (e) { mal++; console.log(`  FALLA  ${nombre}\n         ${e.message}`); }
};
const igual = (a, b, msg = '') => { if (a !== b) throw new Error(`${msg} esperaba ${JSON.stringify(b)}, llego ${JSON.stringify(a)}`); };

const bloque = (archivo) => {
  const m = leer(archivo).match(/\/\* === BARRA COMUN \(inicio\)[\s\S]*?BARRA COMUN \(fin\) =+ \*\//);
  if (!m) throw new Error(`${archivo}: no esta el trozo comun`);
  return m[0].split('\n').map((l) => l.trim()).join('\n');
};
const comun = bloque(COPIAS.letra);
for (const [mod, archivo] of Object.entries(COPIAS)) {
  prueba(`la copia de ${mod} es igual`, () => { if (bloque(archivo) !== comun) throw new Error(`${archivo} no coincide con ${COPIAS.letra}`); });
}

// --- Un DOM de mentira con lo justo -------------------------------------------
const elemento = (id) => ({ id, dataset: {}, parentElement: null });
const montar = (barra) => {
  const hijos = barra === 'nueva' ? ['cc', 'volumen', 'menu'] : ['volumen', 'menu', 'cerrar'];
  const caja = {
    children: hijos.map(elemento),
    get firstElementChild() { return this.children[0]; },
    querySelector() { return this.children.find((e) => e.id === 'menu') || null; },
    insertBefore(n, ref) {
      this.children = this.children.filter((x) => x !== n);
      const i = ref ? this.children.indexOf(ref) : this.children.length;
      if (i < 0) throw new Error('la referencia no esta en la barra');
      this.children.splice(i, 0, n);
      n.parentElement = this;
    },
  };
  const estilos = {};
  const document = {
    querySelector: (sel) => ((barra === 'nueva') === sel.includes('ytmusic-miniplayer') ? caja : null),
    getElementById: (id) => estilos[id] || null,
    createElement: () => ({}),
    head: { appendChild: (e) => { if (estilos[e.id]) throw new Error('la hoja se puso dos veces'); estilos[e.id] = e; } },
  };
  const BarraYT = new Function('document', `${comun}\nreturn BarraYT;`)(document);
  return { caja, BarraYT, orden: () => caja.children.map((e) => e.id).join(' ') };
};

const permutar = (l) => (l.length < 2 ? [l] : l.flatMap((x, i) => permutar([...l.slice(0, i), ...l.slice(i + 1)]).map((r) => [x, ...r])));
const NOMBRES = ['letra', 'descargas', 'mezcla', 'remoto'];
for (const [barra, esperado] of [
  ['vieja', 'volumen letra descargas mezcla remoto menu cerrar'],
  ['nueva', 'cc volumen letra descargas mezcla remoto menu'],
]) {
  prueba(`barra ${barra}: mismo orden en las 24 llegadas posibles`, () => {
    for (const p of permutar([1, 2, 3, 4])) {
      const { BarraYT, orden } = montar(barra);
      for (const n of p) BarraYT.poner(elemento(NOMBRES[n - 1]), n);
      igual(orden(), esperado, p.join());
    }
  });
  prueba(`barra ${barra}: repasar no mueve nada y sin menu tambien entra`, () => {
    const { BarraYT, caja, orden } = montar(barra);
    const b = elemento('mezcla');
    BarraYT.poner(b, 3);
    const antes = orden();
    caja.insertBefore = () => { throw new Error('volvio a insertar'); };
    igual(BarraYT.poner(b, 3), true);
    igual(orden(), antes);
    const otra = montar(barra);
    otra.caja.children = otra.caja.children.filter((e) => e.id !== 'menu');
    igual(otra.BarraYT.poner(elemento('mezcla'), 3), true);
  });
}
prueba('si la pagina cambia de barra, el boton se muda', () => {
  const a = montar('vieja');
  const b = montar('nueva');
  const boton = elemento('letra');
  a.BarraYT.poner(boton, 1);
  b.BarraYT.poner(boton, 1);
  igual(b.orden(), 'cc volumen letra menu');
});

prueba('con las dos barras de siempre a la vez, va a la de abajo y no a la oculta', () => {
  for (const [mod, archivo] of [...Object.entries(COPIAS), ['letra (puntos)', 'live-lyrics/src/10-puntos.js'], ['caratula', 'living-cover/nativo/proceso.js'], ['mini', 'mini-player/nativo/proceso.js'], ['sintonia', 'obs-now-playing/nativo/proceso.js']]) {
    const suelto = leer(archivo).match(/(?:querySelector\(|sel: \[|\bq\()'ytmusic-player-bar(?!:not\(#top-player-bar\))/);
    if (suelto) throw new Error(`${mod}: ${suelto[0]} puede dar con #top-player-bar`);
  }
});

// --- Que nadie vuelva a mirar solo la barra de siempre ----------------------------
const PIEZAS = [
  ['remoto', COPIAS.remoto, ['ytmusic-miniplayer', '.ytmusicTrackInfoTitle', '.ytmusicTrackInfoBylineItem', 'like-button-view-model button', '.ytmusicPlayerControlsShuffleButton', '.ytmusicPlayerControlsRepeatButton', '.ytmusicPlayerControlsNextButton', '.ytMusicMiniPlayerMuteButton']],
  ['letra', 'live-lyrics/src/10-puntos.js', ['.ytMusicMiniPlayerRightSection', '.ytMusicMiniPlayerMenuButton', '.ytmusicTrackInfoTitle', '.ytmusicTrackInfoBylineItem']],
  ['mezcla', COPIAS.mezcla, ['getState().queue.repeatMode']],
];
for (const [mod, archivo, piezas] of PIEZAS) {
  prueba(`${mod}: conoce la barra nueva`, () => {
    const t = leer(archivo);
    const faltan = piezas.filter((p) => !t.includes(p));
    if (faltan.length) throw new Error(`faltan ${faltan.join(', ')}`);
  });
}

console.log(`${bien} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
