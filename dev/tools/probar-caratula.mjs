/* Pruebas de Zen Caratula, sin navegador: el contraste del fondo, el color, que
 * imagen se elige, los pasos de la rueda y las dos escalas de volumen de YouTube Music.
 *
 *   node dev/tools/probar-caratula.mjs
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'mods', 'youtube-music', 'living-cover', 'nativo');
const puro = (f, nombres) => {
  const m = /\/\/ <puro>([\s\S]*?)\/\/ <\/puro>/.exec(readFileSync(join(dir, f), 'utf8'));
  if (!m) throw new Error(`${f} ya no tiene su bloque <puro>`);
  return new Function(`'use strict';${m[1]}\nreturn { ${nombres} };`)();
};
const V = puro('ventana.js', 'luz, fondoLegible, acento, elegirArte, videoDeArte, pasosDeRueda');
const P = puro('proceso.js', 'curva, alReves, partida, destino');

let mal = 0;
const es = (que, ok, dato = '') => { if (!ok) mal++; console.log(`${ok ? 'BIEN' : 'MAL '}  ${que}${dato === '' ? '' : '  ' + JSON.stringify(dato)}`); };
const igual = (que, a, b) => es(que, JSON.stringify(a) === JSON.stringify(b), a);

// --- Contraste: el artista y los tiempos van en blanco al 78 % -----------------
const N = 32;
const pintar = (f) => { const p = new Uint8ClampedArray(N * N * 4); for (let i = 0; i < N * N; i++) p.set([...f(i % N, (i / N) | 0), 255], i * 4); return p; };
const peor = (p) => {
  let min = 99;
  for (let i = 0; i < p.length; i += 4) {
    const t = [0, 1, 2].map((c) => 255 * 0.78 + p[i + c] * 0.22);
    min = Math.min(min, (V.luz(...t) + 0.05) / (V.luz(p[i], p[i + 1], p[i + 2]) + 0.05));
  }
  return +min.toFixed(2);
};
const PORTADAS = {
  blanca: () => [255, 255, 255], negra: () => [0, 0, 0], amarilla: () => [255, 255, 0], cian: () => [0, 255, 255],
  roja: () => [255, 0, 0], azul: () => [0, 0, 255], cuadros: (x, y) => ((x >> 3) + (y >> 3)) % 2 ? [255, 255, 255] : [0, 0, 0],
  franjas: (x) => (x < 11 ? [0, 255, 255] : x < 22 ? [255, 255, 255] : [255, 0, 255]),
};
for (const [k, f] of Object.entries(PORTADAS)) { const c = peor(V.fondoLegible(pintar(f), N)); es(`contraste sobre portada ${k} >= 4.5`, c >= 4.5, c); }
{
  const p = V.fondoLegible(pintar(PORTADAS.cuadros), N);
  let salto = 0;
  for (let y = 0; y < N; y++) for (let x = 1; x < N; x++) salto = Math.max(salto, Math.abs(p[(y * N + x) * 4] - p[(y * N + x - 1) * 4]));
  es('el fondo no deja cuadricula: vecinos a 6 niveles como mucho', salto <= 6, salto);
}
igual('color: el mas vivo', V.acento([10, 10, 10, 255, 250, 60, 40, 255, 200, 200, 210, 255]), [250, 60, 40]);
igual('color: una portada en gris da blanco suave', V.acento([10, 10, 10, 255, 200, 200, 205, 255]), [232, 232, 238]);

// --- Que imagen ------------------------------------------------------------------
igual('la mayor, y las de Google a 544', V.elegirArte([{ src: 'https://yt3.googleusercontent.com/a=w226-h226-l90-rj', sizes: '226x226' }, { src: 'https://yt3.googleusercontent.com/a=w60-h60-l90-rj', sizes: '60x60' }]), 'https://yt3.googleusercontent.com/a=w544-h544-l90-rj');
igual('blob:, data: y chrome: se ignoran', V.elegirArte([{ src: 'blob:https://x/1' }, { src: 'data:image/png;base64,AA' }, { src: 'chrome://x' }]), '');
igual('sin portada', V.elegirArte(undefined), '');
igual('el video de una miniatura', V.videoDeArte('https://i.ytimg.com/vi/ztDJpnQrpLA/mqdefault.jpg?sqp=x'), 'ztDJpnQrpLA');
igual('una portada de album no lleva video', V.videoDeArte('https://yt3.googleusercontent.com/a=w544-h544'), '');

// --- La rueda ----------------------------------------------------------------------
igual('raton, tres lineas por muesca: un paso', V.pasosDeRueda(0, 1, 3), { pasos: -1, resto: 0 });
igual('raton, hacia arriba: sube', V.pasosDeRueda(0, 1, -1).pasos, 1);
{
  let resto = 0; let n = 0;
  for (let i = 0; i < 20; i++) { const r = V.pasosDeRueda(resto, 0, 8); resto = r.resto; n += r.pasos; }
  igual('trackpad: 160 pixeles son cuatro pasos', n, -4);
}
igual('al cambiar de sentido no arrastra lo acumulado', V.pasosDeRueda(0.9, 0, -4), { pasos: 0, resto: -0.1 });

// --- Volumen -------------------------------------------------------------------------
for (const [v, api] of [[80, 55], [65, 34], [60, 29], [45, 16], [42, 15], [5, 1], [0, 0], [100, 100]]) es(`curva de YouTube Music: ${v} -> ${api}`, Math.abs(P.curva(v) - api) <= 1, P.curva(v));
es('la curva se deshace', [5, 30, 60, 95].every((v) => Math.abs(P.alReves(P.curva(v)) - v) <= 3));
igual('un paso son cinco puntos', P.destino(100, false, -1), { v: 95, mudo: false, cambia: true });
igual('no baja de cero', P.destino(3, false, -4).v, 0);
igual('no pasa de cien, y no molesta a la pagina', P.destino(100, false, 1), { v: 100, mudo: false, cambia: false });
igual('subir en silencio lo quita', P.destino(40, true, 1), { v: 45, mudo: false, cambia: true });
igual('bajar en silencio no hace nada', P.destino(40, true, -1), { v: 40, mudo: true, cambia: false });
igual('barra vieja: manda el deslizador', P.partida({ barra: 'vieja', deslizador: 42, api: 15 }).desde, 42);
igual('barra nueva recien cargada: escala curva', P.partida({ barra: 'nueva', deslizador: 45, api: 16 }), { desde: 45, escala: 'curva' });
igual('barra nueva arrastrada: escala lineal', P.partida({ barra: 'nueva', deslizador: 60, api: 60, antes: { escala: 'curva', v: 50 } }), { desde: 60, escala: 'lineal' });
igual('volumen movido por otro: manda lo que suena', P.partida({ barra: 'nueva', deslizador: 50, api: 30, antes: { escala: 'lineal', v: 50 } }), { desde: 30, escala: 'lineal' });
igual('barra nueva en silencio (se pinta a cero): sigue donde estaba', P.partida({ barra: 'nueva', deslizador: 0, api: 14, antes: { escala: 'curva', v: 40 } }), { desde: 40, escala: 'curva' });
igual('sin barra: el reproductor', P.partida({ barra: null, deslizador: 0, api: 70 }), { desde: 70, escala: 'lineal' });

console.log(mal ? `\n${mal} mal` : '\nTodo bien');
process.exit(mal ? 1 : 0);
