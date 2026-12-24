#!/usr/bin/env node
// ===========================================================================
// Copias aisladas de Zen con TODOS los mods, para probar sin tocar el tuyo.
// ---------------------------------------------------------------------------
// Una sola build copiada en %TEMP%/zen-copias/app y un perfil en blanco por
// copia (%TEMP%/zen-copias/<n>), sin sesiones ni contrasenas. Cada numero lleva
// sus propios puertos, asi que pueden convivir varias y tambien tu Zen:
//
//   BiDi 9350+n   Marionette 2850+n   Remoto 8650+n   Sintonia 9470+n
//
// Por defecto va SIN VENTANA (--headless): pinta de verdad, tiene foco y no
// aparece en el escritorio. Con --con-ventana abre una de verdad, minimizada y
// detras de todo; hace falta para lo que depende de Windows (apps web, DWM).
//
//   node dev/tools/copia.mjs crear 1            build + perfil + todos los mods
//   node dev/tools/copia.mjs instalar 1         vuelve a copiar los mods (parada)
//   node dev/tools/copia.mjs arrancar 1 [url] [--con-ventana]
//   node dev/tools/copia.mjs js 1 <archivo.js>  evalua en el chrome (admite await)
//   node dev/tools/copia.mjs foto 1 <salida.png>   la ventana entera del navegador
//   node dev/tools/copia.mjs parar 1
//   node dev/tools/copia.mjs borrar 1
//
// En las paginas: node dev/tools/zen-agente.mjs --port <9350+n> ...
// El verificador: node dev/tools/probar-vivo.mjs --puerto <2850+n>
// ===========================================================================
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawn, spawnSync } from 'node:child_process'

import * as z from '../../installer/lib/zen.mjs'

const BASE = path.join(fs.realpathSync.native(os.tmpdir()), 'zen-copias')
const APP = path.join(BASE, 'app')
const NATIVOS = ['sin-cristal', 'modo-oscuro', 'inmersivo', 'letra', 'mezcla', 'remoto', 'descargas', 'sintonia', 'web-apps', 'caratula', 'isla', 'motion', 'mini']
const SIN_HACER = { caratula: 'youtube-music/living-cover', isla: 'appearance/island', motion: 'appearance/motion' }

const [orden, num, ...resto] = process.argv.slice(2)
const conVentana = resto.includes('--con-ventana')
const extra = resto.filter((a) => !a.startsWith('--'))
const n = Number(num)
if (!orden || !Number.isInteger(n) || n < 1 || n > 9) {
  console.error('Uso: node dev/tools/copia.mjs crear|instalar|arrancar|js|foto|parar|borrar <1-9> [...]')
  process.exit(1)
}
const PERFIL = path.join(BASE, String(n))
const PUERTO = { bidi: 9350 + n, marionette: 2850 + n, remoto: 8650 + n, sintonia: 9470 + n }
const dormir = (ms) => new Promise((r) => setTimeout(r, ms))

const correr = (script, args) => {
  const r = spawnSync(process.execPath, [path.join(z.RAIZ_REPO, 'installer', script), ...args], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`${script}: ${r.stdout}\n${r.stderr}`)
}

function copiarBuild() {
  const origen = z.resolverInstalacionZen()
  const id = (d) => { try { return /BuildID=(\d+)/.exec(fs.readFileSync(path.join(d, 'application.ini'), 'utf8'))[1] } catch { return null } }
  if (id(APP) === id(origen)) return
  fs.cpSync(origen, APP, { recursive: true, filter: (f) => path.basename(f) !== 'updated' })
  fs.mkdirSync(path.join(APP, 'distribution'), { recursive: true })
  fs.writeFileSync(path.join(APP, 'distribution', 'policies.json'), '{"policies":{"DisableAppUpdate":true}}')
}

function instalar() {
  // instalar.mjs toma el candado como senal de perfil abierto; aqui ya esta parado.
  for (const c of ['parent.lock', '.parentlock']) fs.rmSync(path.join(PERFIL, c), { force: true })
  // yt-dlp se aprovecha del perfil de verdad (solo los binarios) para no bajarlo.
  const bin = path.join(PERFIL, 'chrome', 'zen-descargas', 'bin')
  if (!fs.existsSync(bin)) {
    let mio = null
    try { mio = path.join(z.resolverPerfil(), 'chrome', 'zen-descargas', 'bin') } catch { /* sin perfil */ }
    if (mio && fs.existsSync(mio)) fs.cpSync(mio, bin, { recursive: true })
  }
  correr('instalar.mjs', ['--perfil', PERFIL, '--idioma', 'es'])
  for (const m of NATIVOS) {
    // Un mod a medio construir (sin su carpeta nativo/) no impide probar los demas.
    if (SIN_HACER[m] && !fs.existsSync(path.join(z.RAIZ_REPO, 'mods', ...SIN_HACER[m].split('/'), 'nativo', 'config-prefs.js'))) continue
    try {
      correr(`instalar-${m}.mjs`, ['--ruta-zen', APP, '--perfil', PERFIL, ...(m === 'descargas' && fs.existsSync(bin) ? ['--sin-bajar'] : [])])
    } catch (e) {
      if (!SIN_HACER[m]) throw e
      console.warn(`aviso: ${m} esta a medio hacer y no se instala`)
    }
  }
}

function escribirUserJs() {
  const bajadas = path.join(PERFIL, 'bajadas')
  fs.mkdirSync(bajadas, { recursive: true })
  const p = {
    'marionette.port': PUERTO.marionette, 'zen.remoto.puerto': PUERTO.remoto, 'zen.sintonia.puerto': PUERTO.sintonia,
    'browser.download.dir': bajadas, 'browser.download.folderList': 2,
    'media.volume_scale': '0.0', 'media.hardwaremediakeys.enabled': false,
    'media.autoplay.default': 0, 'media.autoplay.blocking_policy': 0, 'media.block-autoplay-until-in-foreground': false,
    // Sin esto, tras un par de caidas Zen se relanza solo en modo seguro, sin los mods.
    'toolkit.startup.max_resumed_crashes': -1,
    'dom.disable_beforeunload': true, 'browser.shell.checkDefaultBrowser': false, 'browser.aboutwelcome.enabled': false,
    'zen.welcome-screen.seen': true, 'datareporting.policy.dataSubmissionEnabled': false,
    'browser.sessionstore.resume_from_crash': false, 'browser.tabs.warnOnClose': false,
    'zen.descargas.avisos': false, 'zen.mods.idioma': 'es',
    // La disposicion en la que se usan los mods de verdad: barra a la derecha y oscuro.
    'zen.tabs.vertical.right-side': true, 'ui.systemUsesDarkTheme': 1,
  }
  fs.writeFileSync(path.join(PERFIL, 'user.js'), Object.entries(p).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n') + '\n')
}

/* Solo el Zen de ESTA copia: se reconoce por la ruta de su perfil. */
function pids() {
  const cs = `Get-CimInstance Win32_Process -Filter "Name='zen.exe'" | Where-Object { $_.CommandLine -like '*-profile*${PERFIL}"*' -or $_.CommandLine -like '*-profile ${PERFIL} *' } | ForEach-Object { $_.ProcessId }`
  return execFileSync('powershell.exe', ['-NoProfile', '-Command', cs], { encoding: 'utf8' }).split(/\s+/).filter(Boolean)
}

/* Zen se relanza a si mismo como «zen.exe» a secas (tras una caida, o al pedirle
   reiniciar), sin -profile en la linea de ordenes: pids() ya no lo ve y el perfil
   queda ocupado. Lo que no miente es el candado. Se le pregunta a Windows (Restart
   Manager) quien lo tiene abierto, y solo vale si ademas es la build de las copias:
   asi no se puede tocar ni otra copia ni el Zen de verdad. */
function pidsDelCandado() {
  const candado = path.join(PERFIL, 'parent.lock')
  try { fs.closeSync(fs.openSync(candado, 'r+')); return [] } catch (e) { if (e.code === 'ENOENT') return [] }
  const cs = `Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class RM {
  [StructLayout(LayoutKind.Sequential)] public struct U { public int Pid; public System.Runtime.InteropServices.ComTypes.FILETIME T; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct I { public U P;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string A; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string S;
    public int Tipo; public uint E; public uint Ses; [MarshalAs(UnmanagedType.Bool)] public bool R; }
  [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] static extern int RmStartSession(out uint h, int f, StringBuilder k);
  [DllImport("rstrtmgr.dll")] static extern int RmEndSession(uint h);
  [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] static extern int RmRegisterResources(uint h, uint n, string[] f, uint a, IntPtr b, uint c, IntPtr d);
  [DllImport("rstrtmgr.dll")] static extern int RmGetList(uint h, out uint faltan, ref uint n, [In, Out] I[] l, ref uint r);
  public static int[] Quien(string f) { uint h; if (RmStartSession(out h, 0, new StringBuilder(64)) != 0) return new int[0];
    try { RmRegisterResources(h, 1, new[] { f }, 0, IntPtr.Zero, 0, IntPtr.Zero); uint faltan, n = 16, r = 0; var l = new I[16];
      if (RmGetList(h, out faltan, ref n, l, ref r) != 0) return new int[0]; var s = new int[n]; for (int i = 0; i < n; i++) s[i] = l[i].P.Pid; return s; } finally { RmEndSession(h); } }
}
'@
foreach ($p in [RM]::Quien('${candado}')) { if ((Get-CimInstance Win32_Process -Filter "ProcessId=$p").ExecutablePath -eq '${path.join(APP, 'zen.exe')}') { $p } }`
  return execFileSync('powershell.exe', ['-NoProfile', '-Command', '-'], { input: `${cs}\n\n`, encoding: 'utf8' }).split(/\s+/).filter(Boolean)
}

async function parar() {
  const matar = (lista) => { for (const p of lista) spawnSync('taskkill', ['/PID', p, '/T', '/F'], { stdio: 'ignore' }) }
  matar(pids())
  for (let i = 0; i < 20 && pids().length; i++) await dormir(250)
  matar(pidsDelCandado())
  for (let i = 0; i < 20 && pidsDelCandado().length; i++) await dormir(250)
}

const abierto = (puerto) => new Promise((r) => {
  const s = net.connect(puerto, '127.0.0.1', () => { s.destroy(); r(true) })
  s.on('error', () => r(false))
})

const ATRAS = `Add-Type -Name U -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h,int c); [DllImport("user32.dll")] public static extern bool SetWindowPos(System.IntPtr h,System.IntPtr a,int x,int y,int w,int t,uint f);'; `

async function arrancar(url) {
  // La url NO va como argumento: Zen 1.27 abre los enlaces de fuera en una
  // ventana «Little Zen», sin barra lateral. Se carga despues, en la normal.
  await parar()
  escribirUserJs()
  const args = ['-no-remote', '-profile', PERFIL, '--marionette', '--remote-debugging-port', String(PUERTO.bidi), '--remote-allow-system-access']
  const env = { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' }
  if (conVentana) {
    const lista = args.map((a) => `'"${a}"'`).join(',')
    execFileSync('powershell.exe', ['-NoProfile', '-Command', `Start-Process -WindowStyle Minimized -FilePath '${path.join(APP, 'zen.exe')}' -ArgumentList ${lista}`], { env })
  } else {
    spawn(path.join(APP, 'zen.exe'), [...args, '--headless'], { env: { ...env, MOZ_HEADLESS_WIDTH: '1600', MOZ_HEADLESS_HEIGHT: '1000' }, detached: true, stdio: 'ignore' }).unref()
  }
  for (let i = 0; i < 120; i++) {
    if (await abierto(PUERTO.marionette) && await abierto(PUERTO.bidi)) break
    if (i === 119) throw new Error('La copia no abrio sus puertos en 60 s')
    await dormir(500)
  }
  if (conVentana) {
    // Minimizada no pinta: se restaura SIN activarla y se manda detras de todo.
    const h = pids().map((p) => `(Get-Process -Id ${p}).MainWindowHandle`).join(',')
    execFileSync('powershell.exe', ['-NoProfile', '-Command', `${ATRAS} foreach ($h in @(${h})) { if ($h -ne 0) { [W.U]::ShowWindow($h, 4) | Out-Null; [W.U]::SetWindowPos($h, [IntPtr]1, 0, 0, 0, 0, 0x13) | Out-Null } }`])
  }
  await conMarionette((l) => l('WebDriver:ExecuteAsyncScript', {
    script: `const [url, w, h, fin] = arguments; (async () => {
      let v; for (let i = 0; i < 100; i++) { v = Services.wm.getMostRecentWindow('navigator:browser'); if (v?.gBrowserInit?.delayedStartupFinished) break; await new Promise((r) => setTimeout(r, 100)); }
      if (Services.env.get('MOZ_HEADLESS')) v.resizeTo(w, h);
      if (url !== 'about:blank') v.gBrowser.selectedTab = v.gBrowser.addTrustedTab(url);
    })().then(fin, (e) => fin(String(e)));`,
    args: [url, 1600, 1000], sandbox: 'system', newSandbox: true,
  }))
  console.log(`copia ${n} en marcha${conVentana ? ' (con ventana, detras)' : ' (sin ventana)'}: ${JSON.stringify(PUERTO)}`)
}

/* Marionette: `<bytes>:<json>`; el servidor saluda primero. */
async function conMarionette(fn) {
  const s = net.connect(PUERTO.marionette, '127.0.0.1')
  let buf = Buffer.alloc(0); const cola = []; const listos = []
  const dar = (m) => (cola.length ? cola.shift()(m) : listos.push(m))
  const leer = () => (listos.length ? Promise.resolve(listos.shift()) : new Promise((r) => cola.push(r)))
  s.on('data', (d) => {
    buf = Buffer.concat([buf, d])
    for (;;) {
      const i = buf.indexOf(58); if (i < 0) return
      const l = Number(buf.toString('ascii', 0, i)); if (buf.length < i + 1 + l) return
      dar(JSON.parse(buf.toString('utf8', i + 1, i + 1 + l))); buf = buf.subarray(i + 1 + l)
    }
  })
  await new Promise((r, j) => { s.once('connect', r); s.once('error', () => j(new Error(`La copia ${n} no esta en marcha`))) })
  await leer()
  let id = 0
  const llamar = async (cmd, p = {}) => {
    const m = JSON.stringify([0, ++id, cmd, p])
    s.write(`${Buffer.byteLength(m)}:${m}`)
    const [, , err, res] = await leer()
    if (err) throw new Error(`${err.error}: ${err.message}`)
    return res
  }
  try {
    await llamar('WebDriver:NewSession', { capabilities: { alwaysMatch: { unhandledPromptBehavior: 'ignore' } } })
    await llamar('Marionette:SetContext', { value: 'chrome' })
    await llamar('WebDriver:SetTimeouts', { script: 55000 })
    return await fn(llamar)
  } finally {
    try { await llamar('WebDriver:DeleteSession') } catch { /* ya cerrada */ }
    s.destroy()
  }
}

z.principal(async () => {
  switch (orden) {
    case 'crear':
      await parar(); fs.mkdirSync(path.join(PERFIL, 'chrome'), { recursive: true })
      copiarBuild(); instalar(); escribirUserJs(); console.log(`copia ${n} lista en ${PERFIL}`); break
    case 'instalar': await parar(); instalar(); console.log(`mods reinstalados en la copia ${n}`); break
    case 'arrancar': await arrancar(extra[0] || 'about:blank'); break
    case 'parar': await parar(); console.log(`copia ${n} parada`); break
    case 'borrar': await parar(); fs.rmSync(PERFIL, { recursive: true, force: true }); console.log(`copia ${n} borrada`); break
    case 'js': {
      const codigo = fs.readFileSync(extra[0], 'utf8')
      const r = await conMarionette((l) => l('WebDriver:ExecuteAsyncScript', {
        script: `const fin = arguments[arguments.length - 1]; (async () => { ${codigo}\n })().then((v) => fin({ v }), (e) => fin({ e: String(e) + '\\n' + (e && e.stack) }));`,
        args: [], sandbox: 'system', newSandbox: true,
      }))
      if (r.value?.e) { console.error(r.value.e); process.exitCode = 1 } else console.log(typeof r.value?.v === 'string' ? r.value.v : JSON.stringify(r.value?.v, null, 2))
      break
    }
    case 'foto': {
      const r = await conMarionette((l) => l('WebDriver:TakeScreenshot', { full: false, hash: false }))
      fs.writeFileSync(extra[0], Buffer.from(r.value, 'base64')); console.log(extra[0]); break
    }
    default: throw new Error(`Orden desconocida: ${orden}`)
  }
})
