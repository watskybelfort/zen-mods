/* Pruebas de la logica de Zen Mini, sin navegador: donde cae la ventana, que linea de la
 * letra toca, el contraste del fondo y las escalas de volumen.
 *
 *   node dev/tools/probar-mini.mjs
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const mod = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'mods/youtube-music/mini-player')
const leer = (f) => readFileSync(join(mod, f), 'utf8')
const caja = vm.createContext({})
vm.runInContext(leer('nativo/ventana.js'), caja)
const P = caja.ZenMiniPuro
const trozo = /\/\/ <puro>([\s\S]*?)\/\/ <\/puro>/.exec(leer('nativo/proceso.js'))[1]
const V = vm.runInNewContext(`(() => { ${trozo}; return { tope, curva, escalaDe, visible, deCola, deBusqueda } })()`)

let mal = 0
const es = (que, sale, espera) => {
  const bien = JSON.stringify(sale) === JSON.stringify(espera)
  if (!bien) mal++
  console.log(`${bien ? 'bien ' : 'MAL  '} ${que}${bien ? '' : `\n       sale ${JSON.stringify(sale)}, se esperaba ${JSON.stringify(espera)}`}`)
}

// --- Donde
const p = { x: 0, y: 0, w: 1920, h: 1040 }
es('abajo a la derecha crece hacia arriba', P.encajar({ x: 1576, y: 696, w: 320, h: 320 }, 320, 560, p), { x: 1576, y: 456, w: 320, h: 560 })
es('arriba a la izquierda crece hacia abajo', P.encajar({ x: 24, y: 24, w: 320, h: 320 }, 320, 560, p), { x: 24, y: 24, w: 320, h: 560 })
es('y vuelve al mismo sitio', P.encajar({ x: 1576, y: 456, w: 320, h: 560 }, 320, 320, p), { x: 1576, y: 696, w: 320, h: 320 })
es('un sitio de un monitor que ya no esta vuelve a la pantalla', P.encajar({ x: 4000, y: -900, w: 320, h: 320 }, 320, 320, p), { x: 1600, y: 0, w: 320, h: 320 })
es('en un monitor a la izquierda se queda en el', P.encajar({ x: -500, y: 100, w: 320, h: 320 }, 320, 320, { ...p, x: -1920 }).x, -500)

// --- La letra
const l = [{ i: 5 }, { i: 10 }, { i: 10 }, { i: 20 }]
es('la linea que toca', [0, 5, 9.9, 10, 19, 99].map((t) => P.linea(l, t)), [-1, 0, 0, 2, 2, 3])
es('sin letra', P.linea([], 3), -1)
es('el tiempo', [P.reloj(65.9), P.reloj(3725), P.reloj(-3), P.reloj(NaN)], ['1:05', '1:02:05', '0:00', '0:00'])

// --- La portada
es('la mayor, y las de Google a 720', P.arte([{ src: 'https://lh3.googleusercontent.com/a=w60-h60', sizes: '60x60' }, { src: 'https://lh3.googleusercontent.com/a=w226-h226-l90', sizes: '226x226' }]), 'https://lh3.googleusercontent.com/a=w720-h720-l90')
es('blob: y data: se ignoran', P.arte([{ src: 'blob:x' }, { src: 'data:image/png;base64,AA' }]), '')
const luz = (c) => { const f = (x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
const contraste = (c) => 1.05 / (luz(P.oscurecer([...c, 255])) + 0.05)
es('blanco sobre cualquier portada: 5:1 o mas', [[255, 255, 255], [255, 230, 0], [0, 255, 90], [255, 60, 60]].every((c) => contraste(c) >= 5), true)
es('lo oscuro no se toca', P.oscurecer([20, 20, 30, 255]), [20, 20, 30, 255])

// --- Volumen
es('barra vieja: lo que marca', V.visible('vieja', 45, 16, 'curva'), 45)
es('barra nueva recien cargada: escala curva', V.escalaDe('nueva', 45, 16), 'curva')
es('barra nueva arrastrada: escala lineal', V.escalaDe('nueva', 60, 60, 'curva'), 'lineal')
es('valores raros', [V.tope(-4), V.tope(400), V.tope('x')], [0, 100, 0])

es('el altavoz dice cuanto suena', [0, 1, 33, 34, 66, 67, 100].map((v) => P.nivel(v)), ['mudo', 'bajo', 'bajo', 'medio', 'medio', 'alto', 'alto'])

// --- La cola
const r = { videoId: 'abc', title: { runs: [{ text: 'Take ' }, { text: 'On Me' }] }, longBylineText: { runs: [{ text: 'a-ha' }, { text: ' • ' }, { text: '1985' }] }, lengthText: { runs: [{ text: '4:04' }] }, thumbnail: { thumbnails: [{ url: 'https://x/60', width: 60 }, { url: 'https://x/120', width: 120 }] }, navigationEndpoint: { watchEndpoint: { videoId: 'abc' } } }
const fila = { titulo: 'Take On Me', artista: 'a-ha', dur: '4:04', img: 'https://x/120', video: 'abc', ep: { watchEndpoint: { videoId: 'abc' } } }
es('una cancion de la cola', V.deCola({ playlistPanelVideoRenderer: r }), fila)
es('envuelta (audio y video)', V.deCola({ playlistPanelVideoWrapperRenderer: { primaryRenderer: { playlistPanelVideoRenderer: r } } }), fila)
es('lo que no es una cancion', [V.deCola({}), V.deCola(null), V.deCola({ automixPreviewVideoRenderer: {} })], [null, null, null])
es('sin datos y con imagen rara', V.deCola({ playlistPanelVideoRenderer: { thumbnail: { thumbnails: [{ url: 'javascript:1', width: 200 }] } } }), { titulo: '', artista: '', dur: '', img: '', video: '', ep: null })

// --- El buscador
const col = (...runs) => ({ musicResponsiveListItemFlexColumnRenderer: { text: { runs } } })
const hallada = (video, ...sub) => ({ musicResponsiveListItemRenderer: { flexColumns: [col({ text: 'Around ' , navigationEndpoint: { watchEndpoint: { videoId: video, watchEndpointMusicSupportedConfigs: { watchEndpointMusicConfig: { musicVideoType: 'MUSIC_VIDEO_TYPE_ATV' } } } } }, { text: 'the World' }), col(...sub.map((text) => ({ text })))], thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: 'https://x/60', width: 60 }, { url: 'https://x/120', width: 120 }] } } } } })
const res = (...x) => ({ contents: { tabs: [{ musicShelfRenderer: { contents: x } }] } })
es('un resultado', V.deBusqueda(res(hallada('K0HSD_i2DvA', 'Daft Punk', ' • ', 'Homework', ' • ', '7:10'))), [{ titulo: 'Around the World', artista: 'Daft Punk', dur: '7:10', img: 'https://x/120', video: 'K0HSD_i2DvA', clase: 'MUSIC_VIDEO_TYPE_ATV' }])
es('sin duracion no se inventa', V.deBusqueda(res(hallada('K0HSD_i2DvA', 'Daft Punk', ' • ', 'Homework')))[0].dur, '')
es('lo que no se puede poner no sale', [V.deBusqueda(res(hallada('malo', 'x'), {})), V.deBusqueda(null), V.deBusqueda({})], [[], [], []])
es('veinte como mucho', V.deBusqueda(res(...Array(30).fill(hallada('K0HSD_i2DvA', 'x')))).length, 20)

// --- Los dos idiomas dicen lo mismo
const en = JSON.parse(leer('preferences.json'))
const esp = JSON.parse(leer('preferences.es.json'))
const forma = (x) => x.map(({ property, type, defaultValue }) => [property, type, defaultValue])
es('preferencias iguales en los dos idiomas', forma(esp), forma(en))
es('cada preferencia tiene su valor de fabrica', en.every((x) => leer('nativo/config-prefs.js').includes(`pref('${x.property}', ${x.defaultValue});`)), true)

console.log(mal ? `\n${mal} fallos` : '\nTodo bien')
process.exitCode = mal ? 1 : 0
