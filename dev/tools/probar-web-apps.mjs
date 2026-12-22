#!/usr/bin/env node
// ===========================================================================
// Zen Web Apps: donde acaban los botones de ventana y que ve Glance.
// ---------------------------------------------------------------------------
// Corre la pieza nativa en una ventana de mentira que imita lo que hace
// `_updateEvent` de Zen 1.27 con cada disposicion.
//
//   node dev/tools/probar-web-apps.mjs
// ===========================================================================
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import * as z from '../../installer/lib/zen.mjs'

const CODIGO = fs.readFileSync(path.join(z.RAIZ_REPO, 'mods', 'utilities', 'web-apps', 'nativo', 'ventana.js'), 'utf8')

function ventana({ app = true, compacto = false, destino = 'franja' } = {}) {
  const nodo = (id) => ({ id, padre: null, append(h) { h.padre = this }, contains(n) { for (let p = n; p; p = p.padre) if (p === this) return true; return false } })
  const [toolbox, barra, franja, botones] = ['navigator-toolbox', 'nav-bar', 'franja', 'botones'].map(nodo)
  const visto = []; let observador, fallo = false
  const prefs = { 'zen-web-apps.restore-top-bar': true }
  const g = {
    actualWindowButtons: botones,
    _updateEvent() {
      visto.push(this.hidesTabsToolbar)
      const unica = !this.hidesTabsToolbar;
      (unica ? toolbox : franja).append(barra);
      ({ toolbox, franja, barra })[unica ? 'toolbox' : destino].append(botones)
      if (fallo) throw new Error('fallo de Zen')
    },
  }
  // El mismo getter perezoso que ChromeUtils.defineLazyGetter: al leerse se cambia por su valor.
  Object.defineProperty(g, 'hidesTabsToolbar', { configurable: true, enumerable: true, get() { Object.defineProperty(g, 'hidesTabsToolbar', { value: false, writable: true, configurable: true }); return false } })
  g._updateEvent.call(g); visto.length = 0
  const w = {
    gZenVerticalTabsManager: g, gZenCompactModeManager: { preference: compacto }, setTimeout: (f) => f(), addEventListener() {},
    document: { documentElement: { hasAttribute: (a) => app && a === 'taskbartab' }, getElementById: (id) => ({ 'navigator-toolbox': toolbox, 'nav-bar': barra })[id] },
    Services: { prefs: { getBoolPref: (p) => prefs[p], addObserver: (_, o) => { observador = o }, removeObserver() {} }, console: { logStringMessage() {} } },
  }
  w.window = w
  vm.runInNewContext(CODIGO, w)
  return { g, romper() { fallo = true }, botones, barra, toolbox, visto, poner(v) { prefs['zen-web-apps.restore-top-bar'] = v; observador.observe() } }
}

const pruebas = {
  'los botones acaban en #nav-bar caigan donde caigan (barra a la izquierda y a la derecha)'() {
    for (const destino of ['franja', 'toolbox', 'barra']) assert.equal(ventana({ destino }).botones.padre.id, 'nav-bar', destino)
  },
  'hidesTabsToolbar es true solo durante la pasada: fuera, Glance ve su valor'() {
    const v = ventana(); assert.deepEqual(v.visto, [true]); assert.equal(v.g.hidesTabsToolbar, false)
    v.g._updateEvent(); assert.equal(v.g.hidesTabsToolbar, false)
  },
  'y se restaura tambien si la pasada de Zen lanza un error'() {
    const v = ventana(); v.romper()
    assert.throws(() => v.g._updateEvent(), /fallo de Zen/); assert.equal(v.g.hidesTabsToolbar, false)
  },
  'en compacto se respeta a Zen, salvo que meta los botones en la barra que se oculta'() {
    assert.equal(ventana({ compacto: true, destino: 'franja' }).botones.padre.id, 'franja')
    assert.equal(ventana({ compacto: true, destino: 'toolbox' }).botones.padre.id, 'nav-bar')
  },
  'el interruptor devuelve la disposicion de Zen y vuelve, sin reiniciar'() {
    const v = ventana(); v.poner(false); assert.equal(v.barra.padre, v.toolbox); assert.equal(v.botones.padre, v.toolbox)
    v.poner(true); assert.equal(v.barra.padre.id, 'franja'); assert.equal(v.botones.padre, v.barra)
  },
  'una ventana normal no se toca'() { const v = ventana({ app: false }); assert.deepEqual(v.visto, []); assert.equal(v.botones.padre, v.toolbox) },
}

z.principal(() => {
  let mal = 0
  for (const [nombre, fn] of Object.entries(pruebas)) {
    try { fn(); console.log(`ok     ${nombre}`) } catch (e) { mal++; console.log(`FALLA  ${nombre}\n       ${e.message}`) }
  }
  if (mal) process.exitCode = 1
  console.log(mal ? `\n${mal} pruebas fallan.` : '\nTodo bien.')
})
