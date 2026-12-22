#!/usr/bin/env node
// ===========================================================================
// Zen Motion al cerrar pestanas: tiempos, tope del rebote y cuando se aparta.
// ---------------------------------------------------------------------------
// Corre mods/appearance/motion/nativo/ventana.js dentro de una ventana de
// mentira (node:vm), sin navegador. Lo que se ve de verdad se mide en una copia
// (dev/tools/copia.mjs).
//
//   node dev/tools/probar-motion.mjs
// ===========================================================================
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import * as z from '../../installer/lib/zen.mjs'

const CODIGO = fs.readFileSync(path.join(z.RAIZ_REPO, 'mods', 'appearance', 'motion', 'nativo', 'ventana.js'), 'utf8')

function ventana({ modo = 'soft', reducido = false, modActivo = true, x = 1400 } = {}) {
  const oyentes = {}, cuadros = [], animadas = []
  const nodo = (y, attrs = []) => ({
    y, label: 'Pestana', isConnected: true, closing: false, attrs: new Set(attrs), parentNode: {},
    hasAttribute(a) { return this.attrs.has(a) }, setAttribute(a) { this.attrs.add(a) }, removeAttribute(a) { this.attrs.delete(a) },
    querySelector: () => null,
    animate(k, t) { const a = { cancelada: false, cancel() { this.cancelada = true; this.oncancel?.() } }; animadas.push({ el: this, k, t, a }); return a },
  })
  const crear = () => ({
    ...nodo(0), hijos: [], style: {},
    append(...h) { for (const e of h) { e.padre = this; this.hijos.push(e) } },
    remove() { const h = this.padre.hijos; h.splice(h.indexOf(this), 1) },
    get childElementCount() { return this.hijos.length },
  })
  const barra = crear()
  const w = {
    innerWidth: 1600, innerHeight: 1000, gReduceMotion: reducido, gNavToolbox: barra, performance: { now: () => w.ahora }, ahora: 0,
    matchMedia: () => ({ matches: reducido }),
    requestAnimationFrame: (f) => cuadros.push(f),
    addEventListener: (t, f) => { oyentes[t] = f },
    windowUtils: { getBoundsWithoutFlushing: (e) => (e.y === undefined || e === barra || !e.isConnected && e.sinCaja ? { left: 0, top: 0, right: 0, bottom: 1000, width: 200, height: 1000 } : { left: x, right: x + 176, top: e.y, bottom: e.y + 40, width: 176, height: 40 }) },
    document: { hidden: false, getElementById: () => (modActivo ? {} : null), documentElement: { hasAttribute: () => true }, createElementNS: crear },
    Services: { prefs: { getStringPref: () => modo, getBoolPref: (_, d) => d }, console: { logStringMessage: (m) => { throw new Error(m) } } },
    gZenWorkspaces: { activeScrollbox: { sinCaja: true } },
  }
  w.window = w
  const items = Array.from({ length: 15 }, (_, i) => nodo(100 + i * 40))
  w.gBrowser = { tabContainer: { get ariaFocusableItems() { return items.filter((t) => !t.closing) } } }
  vm.runInNewContext(CODIGO, w)
  return {
    w, items, animadas, barra, nodo,
    cerrar(t, detail = {}) { t.closing = true; oyentes.TabClose({ target: t, detail }) },
    cuadro() { for (const f of cuadros.splice(0)) f() },
    olas: () => animadas.filter((a) => a.k.some((f) => 'translate' in f)),
  }
}

const pruebas = {
  'el rebote no pasa de 5px y la ola entera acaba antes de 600 ms'() {
    const v = ventana(); v.cerrar(v.items[0]); v.cuadro()
    assert.equal(v.olas().length, 12)
    for (const { k, t } of v.olas()) {
      for (const f of k) assert.ok(Math.abs(parseFloat(f.translate.split(' ')[1])) <= 5)
      assert.ok(t.delay + t.duration + 17 < 600, `${t.delay + t.duration} ms`)
      assert.equal(t.fill, undefined)
    }
  },
  'solo rebotan las de debajo'() {
    const v = ventana(); v.cerrar(v.items[10]); v.cuadro()
    assert.deepEqual(v.olas().map((a) => a.el.y), v.items.slice(11).map((t) => t.y))
  },
  'en suave no se crea ninguna ficha; con caida, una, y se limpia al acabar'() {
    const s = ventana(); s.cerrar(s.items[0]); s.cuadro(); assert.equal(s.barra.hijos.length, 0)
    const c = ventana({ modo: 'fall' }); c.cerrar(c.items[0]); c.cuadro()
    assert.equal(c.barra.hijos.length, 1); assert.equal(c.barra.hijos[0].hijos.length, 1)
    assert.ok(c.items[0].hasAttribute('zen-motion-fuera'))
    c.animadas.find((a) => a.el === c.barra.hijos[0].hijos[0]).a.onfinish()
    assert.equal(c.barra.hijos.length, 0); assert.ok(!c.items[0].hasAttribute('zen-motion-fuera'))
  },
  'cuatro a la vez si, cinco no, tampoco repartidas en 100 ms'() {
    const a = ventana({ modo: 'fall' }); for (let i = 0; i < 4; i++) a.cerrar(a.items[i]); a.cuadro()
    assert.ok(a.olas().length); assert.equal(a.barra.hijos[0].hijos.length, 3)
    const b = ventana(); for (let i = 0; i < 5; i++) b.cerrar(b.items[i]); b.cuadro(); assert.equal(b.animadas.length, 0)
    const c = ventana(); for (let i = 0; i < 3; i++) c.cerrar(c.items[i]); c.cuadro(); c.w.ahora = 50
    c.cerrar(c.items[3]); c.cerrar(c.items[4]); c.cuadro(); assert.ok(c.olas().every((o) => o.a.cancelada))
  },
  'al cerrar otra a media ola, la anterior se cancela en vez de sumarse'() {
    const v = ventana(); v.cerrar(v.items[0]); v.cuadro(); v.w.ahora = 240; v.cerrar(v.items[1]); v.cuadro()
    for (const t of v.items.slice(2, 12)) assert.equal(v.olas().filter((o) => o.el === t && !o.a.cancelada).length, 1)
  },
  'no anima: apagado, mod quitado, movimiento reducido, otra ventana, sin animacion de Zen, barra escondida'() {
    for (const o of [{ modo: 'off' }, { modActivo: false }, { reducido: true }, { x: 1599 }]) { const v = ventana({ modo: 'fall', ...o }); v.cerrar(v.items[0]); v.cuadro(); assert.equal(v.animadas.length, 0, JSON.stringify(o)) }
    const m = ventana(); m.cerrar(m.items[0], { adoptedBy: {} }); m.cuadro(); assert.equal(m.animadas.length, 0)
    const q = ventana(); q.cerrar(q.items[0]); q.items[0].isConnected = false; q.cuadro(); assert.equal(q.animadas.length, 0)
    const e = ventana(); e.items[0].setAttribute('zen-essential'); e.cerrar(e.items[0]); e.cuadro(); assert.equal(e.animadas.length, 0)
  },
}

z.principal(() => {
  let mal = 0
  for (const [nombre, fn] of Object.entries(pruebas)) {
    try { fn(); console.log(`ok     ${nombre}`) } catch (e) { mal++; console.log(`FALLA  ${nombre}\n       ${e.message}`) }
  }
  if (mal) process.exitCode = 1
  console.log(mal ? `\n${mal} pruebas fallan.` : '\nTodo bien.')
})
