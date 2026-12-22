#!/usr/bin/env node
/* Pruebas de la deteccion de webs claras (la marca `zen-lienzo`), sin navegador.
 *
 * Glass Toggle y Dark Mode deciden con el mismo codigo, pero cada uno lleva su copia
 * porque se instalan por separado. Aqui se comprueba que las dos son la misma, que
 * las cuentas salen con un DOM de mentira y que cada caso pide lo que toca.
 *
 *   node dev/tools/probar-lienzo.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const leer = (r) => fs.readFileSync(path.join(raiz, 'mods', 'appearance', r), 'utf8').replaceAll('\r\n', '\n')
const bloque = (t) => t.slice(t.indexOf('// <medida-texto>'), t.indexOf('// </medida-texto>'))

let mal = 0
const comprobar = (nombre, ok, detalle = '') => { console.log(`${ok ? 'ok    ' : 'FALLA '} ${nombre}${ok ? '' : ' ' + detalle}`); if (!ok) mal++ }

const suyo = bloque(leer('glass-toggle/nativo/proceso.js'))
comprobar('Glass Toggle y Dark Mode miden con el mismo codigo', suyo.length > 1000 && suyo === bloque(leer('dark-mode/nativo/proceso.js')))

const { CODIGO_TEXTO, quePide } = vm.runInNewContext(`(() => {${suyo}\nreturn { CODIGO_TEXTO, quePide } })()`)

// --- Un DOM minimo -------------------------------------------------------------
// Cada texto: { color, fondo, imagen }. Todos cuelgan de un <body> transparente.
const medir = (textos, marcas = [], fondoHtml = 'rgba(0, 0, 0, 0)') => {
  const nada = { backgroundColor: 'rgba(0, 0, 0, 0)', backgroundImage: 'none', opacity: '1', color: 'rgb(0, 0, 0)' }
  const html = { estilo: { ...nada, backgroundColor: fondoHtml }, hasAttribute: (a) => marcas.includes(a), parentElement: null }
  const body = { estilo: nada, parentElement: html }
  const nodos = textos.map((t) => ({
    data: 'un texto',
    parentElement: {
      tagName: 'P', parentElement: body, checkVisibility: () => true,
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 }),
      estilo: { ...nada, color: t.color, backgroundColor: t.fondo || nada.backgroundColor, backgroundImage: t.imagen || 'none' },
    },
  }))
  return vm.runInNewContext(CODIGO_TEXTO + ';medirTexto()', {
    document: { documentElement: html, body, createTreeWalker: () => { let i = 0; return { nextNode: () => nodos[i++] || null } } },
    getComputedStyle: (el) => el.estilo, innerWidth: 1000, innerHeight: 800,
  })
}
const veces = (n, t) => Array.from({ length: n }, () => t)
const negro = { color: 'rgb(17, 17, 17)' }
const claro = { color: 'rgb(238, 238, 238)' }
const pide = (...a) => quePide(medir(...a), 1)
const igual = (nombre, sale, espera) => comprobar(nombre, sale === espera, `-> ${JSON.stringify(sale)}, se esperaba ${JSON.stringify(espera)}`)

igual('texto negro sobre el cristal: lienzo', pide(veces(5, negro)), 'lienzo')
igual('texto claro: se queda el cristal', pide(veces(5, claro)), '')
igual('npm, 6 de 58 oscuros: se queda el cristal', pide([...veces(6, negro), ...veces(52, claro)]), '')
igual('El Tiempo, gris 85: lienzo', pide(veces(5, { color: 'rgb(85, 85, 85)' })), 'lienzo')
igual('mozilla.org, mitad y mitad: su propio fondo', pide([...veces(2, negro), ...veces(2, claro)]), 'propio')
igual('un solo texto oscuro: su propio fondo, no blanco a ciegas', pide([negro]), 'propio')
igual('texto sobre tarjeta blanca o imagen: nada que decidir', pide([{ ...negro, fondo: 'rgb(255, 255, 255)' }, { ...negro, imagen: 'url(x)' }]), null)
igual('a medio cargar se piden mas textos', quePide(medir(veces(3, negro)), 4), null)
igual('letra oscura traslucida tambien cuenta', pide(veces(3, { color: 'rgba(0, 0, 0, 0.75)' })), 'lienzo')
igual('oklch oscuro', pide(veces(3, { color: 'oklch(0.3 0.01 107)' })), 'lienzo')
igual('color(srgb) claro', pide(veces(3, { color: 'color(srgb 0.9 0.9 0.9)' })), '')
// Con la marca puesta el fondo de <html> es nuestro: hay que poder echarse atras.
const blanco = 'rgb(255, 255, 255)'
igual('con el lienzo puesto y la web aun clara, se queda', pide(veces(5, negro), ['zen-lienzo'], blanco), 'lienzo')
igual('con el lienzo puesto y la web ya oscura, se quita', pide(veces(5, claro), ['zen-lienzo'], blanco), '')
igual('fondo de respaldo oscuro en web clara: lienzo', pide(veces(5, negro), ['zen-fondo-respaldo'], 'rgb(17, 17, 17)'), 'lienzo')
igual('un <html> con fondo propio no es cristal', pide(veces(5, negro), [], blanco), null)
comprobar('cuenta lo que va sobre claro (captcha en un iframe)', medir(veces(3, { ...negro, fondo: 'rgb(249, 249, 249)' })).sobreClaro === 3)

// --- La marca en los dos lados ---------------------------------------------------
const css = leer('acrylic-glass/web/90-exclusions.css')
comprobar('90-exclusions.css pinta el lienzo', /html\[zen-lienzo=''\][^{]*\{\s*background-color: Canvas !important/.test(css))
comprobar('45-emergentes.css se aparta con lienzo', !/html:not\(\[zen-sin-cristal\]\)\)/.test(leer('acrylic-glass/web/45-emergentes.css')))

console.log(mal ? `\n${mal} fallo(s)` : '\nTodo bien')
process.exit(mal ? 1 : 0)
