/* Pruebas de la logica de Zen Isla, sin navegador: el muelle, el avance conjunto de
 * varias descargas, que aviso manda, donde se coloca y que es un anuncio.
 *
 *   node dev/tools/probar-isla.mjs
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const leer = (f) => readFileSync(join(raiz, 'mods/appearance/island', f), 'utf8')

// Sin `window`, ventana.js solo publica su parte pura.
const caja = vm.createContext({})
vm.runInContext(leer('nativo/ventana.js'), caja)
const P = caja.ZenIslaPuro

let mal = 0
const es = (que, sale, espera) => {
  const bien = JSON.stringify(sale) === JSON.stringify(espera)
  if (!bien) mal++
  console.log(`${bien ? 'bien ' : 'MAL  '} ${que}${bien ? '' : `\n       sale ${JSON.stringify(sale)}, se esperaba ${JSON.stringify(espera)}`}`)
}

// --- Muelle
const puntos = (m) => m.easing.slice(7, -1).split(',').map(Number)
const con = puntos(P.muelle(400, 0.26))
const sin = puntos(P.muelle(260, 0))
es('el muelle empieza en 0 y acaba en 1', [con[0], con.at(-1), sin[0], sin.at(-1)], [0, 1, 0, 1])
es('con rebote se pasa, y poco', Math.max(...con) > 1.01 && Math.max(...con) < 1.15, true)
es('sin rebote no se pasa ni retrocede', sin.every((x, i) => x <= 1 && (!i || x >= sin[i - 1])), true)
es('no da un salto al final', Math.abs(con.at(-2) - 1) < 0.005 && Math.abs(sin.at(-2) - 1) < 0.005, true)

// --- Descargas a la vez
const va = (o) => ({ estado: 'va', velocidad: 0, ...o })
const r = (l) => P.resumen(l)
es('dos con tamano pesan por bytes', r([va({ total: 100, bajado: 100 }), va({ total: 900, bajado: 0 })]).pct, 10)
es('la que termina sigue contando', r([{ estado: 'bien', total: 100 }, va({ total: 100, bajado: 50 })]).pct, 75)
es('una de Zen y una de yt-dlp, a partes iguales', r([va({ total: 100, bajado: 20, pct: 20 }), va({ pct: 60 })]).pct, 40)
es('si no se sabe el tamano, no se inventa', r([va({ total: 0, pct: null }), va({ total: 100, bajado: 50, pct: 50 })]).pct, null)
es('no llega a 100 antes de tiempo', r([va({ total: 1000, bajado: 999 })]).pct, 99)
es('la fallida no frena el avance', r([{ estado: 'error', pct: 3 }, va({ total: 100, bajado: 80 })]).pct, 80)
es('falta lo que la mas lenta', r([va({ total: 100, bajado: 0, velocidad: 10 }), va({ total: 100, bajado: 0, velocidad: 50 })]).eta, 10)
es('sin velocidad no hay tiempo', r([va({ total: 100, bajado: 0 })]).eta, null)
es('al terminar: cuantas y ninguna en marcha', (({ n, van, hechas }) => ({ n, van, hechas }))(r([{ estado: 'bien', total: 1 }, { estado: 'error' }])), { n: 2, van: 0, hechas: 1 })
es('sin tareas no revienta', r([]).pct, null)

// --- Quien manda
const a = (clave, prioridad) => ({ clave, prioridad })
es('la cancion va por delante del avance', P.elegir([a('musica', 2), a('descargas', 1)]).clave, 'musica')
es('el final de la descarga va por delante de todo', P.elegir([a('descargas', 3), a('musica', 2)]).clave, 'descargas')
es('sin avisos, nada', P.elegir([]), null)

// --- Donde
const hoja = { x: 715, y: 9, width: 700, height: 983 }
es('en la hoja activa y bajo su cabecera', P.sitio(hoja, { x: 715, y: 9, width: 700, height: 34 }), { x: 1065, y: 51, max: 676 })
es('sin cabecera, arriba de la hoja', P.sitio(hoja, null).y, 19)
es('con la cabecera plegada, igual', P.sitio(hoja, { x: 715, y: 9, width: 700, height: 0 }).y, 19)

// --- La app encima
const app = { x: -1500, y: 0, width: 800, height: 600 }
es('la app tapa el sitio de la isla, tambien en un monitor a la izquierda', P.cubre(app, { x: -1000, y: 40 }), true)
es('la app al lado no lo tapa', P.cubre(app, { x: 300, y: 40 }), false)

// --- Anuncios y tiempo
es('titulos que son un anuncio', ['Advertisement', ' anuncio ', 'Spotify', 'Spotify Ad'].every(P.tituloDeAnuncio), true)
es('canciones que lo parecen', ['El anuncio', 'Publicidad enganosa', 'Spotify Sessions', ''].some(P.tituloDeAnuncio), false)
es('el tiempo', [P.reloj(65.9), P.reloj(3725), P.reloj(-3), P.reloj(NaN)], ['1:05', '1:02:05', '0:00', '0:00'])

// --- Los dos idiomas dicen lo mismo
const en = JSON.parse(leer('preferences.json'))
const esp = JSON.parse(leer('preferences.es.json'))
const forma = (l) => l.map(({ property, type, defaultValue }) => [property, type, defaultValue])
es('preferencias iguales en los dos idiomas', forma(esp), forma(en))
es('cada preferencia tiene su valor de fabrica', en.every((p) => leer('nativo/config-prefs.js').includes(`pref('${p.property}', ${p.defaultValue});`)), true)

console.log(mal ? `\n${mal} fallos` : '\nTodo bien')
process.exitCode = mal ? 1 : 0
