#!/usr/bin/env node
/* Pruebas de installer/blindar.mjs, sin navegador: un perfil de mentira con las
 * prefs que dejo una version anterior.
 *
 *   node dev/tools/probar-blindar.mjs
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'zen-blindar-'))
const J = 'javascript.options.'
const VIEJAS = ['ion', 'baselinejit', 'jit_trustedprincipals', 'blinterp', 'asmjs'].map((p) => J + p)

let mal = 0
const comprobar = (nombre, ok) => { console.log(`${ok ? 'ok    ' : 'FALLA '} ${nombre}`); if (!ok) mal++ }
const correr = (...args) => {
  const r = spawnSync(process.execPath, [path.join(raiz, 'installer', 'blindar.mjs'), '--perfil', perfil, ...args], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(r.stdout + r.stderr)
}
const prefs = () => new Map(fs.readFileSync(path.join(perfil, 'prefs.js'), 'utf8').split(/\r?\n/)
  .map((l) => /^user_pref\("([^"]+)", (.+)\);$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]))
const sembrar = () => fs.writeFileSync(path.join(perfil, 'prefs.js'),
  ['user_pref("mia.propia", 1);', ...VIEJAS.map((p) => `user_pref("${p}", ${p.endsWith('principals')});`)].join('\n') + '\n')

try {
  for (const nivel of ['balanced', 'strict', 'paranoid']) {
    sembrar(); correr('--nivel', nivel)
    const p = prefs()
    comprobar(`${nivel}: no queda ninguna pref retirada`, VIEJAS.every((v) => !p.has(v)))
    comprobar(`${nivel}: lo del usuario sigue`, p.get('mia.propia') === '1')
    comprobar(`${nivel}: sin JIT en las paginas ${nivel === 'balanced' ? 'no' : 'si'}`, p.has(J + 'other_processes_disable_jit') === (nivel !== 'balanced'))
    comprobar(`${nivel}: WebGPU apagado junto con WebGL`, p.get('dom.webgpu.enabled') === (nivel === 'paranoid' ? 'false' : undefined) && p.has('webgl.disabled') === (nivel === 'paranoid'))
  }
  correr('--nivel', 'balanced')
  comprobar('bajar de nivel quita lo del alto', !prefs().has('dom.webgpu.enabled') && !prefs().has(J + 'other_processes_disable_jit'))
  sembrar(); correr('--revertir')
  comprobar('revertir quita tambien las retiradas', prefs().size === 1)
} finally { fs.rmSync(perfil, { recursive: true, force: true }) }

console.log(mal ? `\n${mal} fallo(s)` : '\nTodo bien')
process.exit(mal ? 1 : 0)
