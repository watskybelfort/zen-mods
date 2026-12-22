#!/usr/bin/env node
// Instala la pieza nativa de Zen Motion (el CSS va con instalar.mjs).
//   node installer/instalar-motion.mjs [--solo-perfil | --solo-instalacion | --desinstalar]
import * as z from './lib/zen.mjs'
import { instalarSimple } from './lib/nativo.mjs'

z.principal(() => instalarSimple({
  nombre: 'Zen Motion',
  carpeta: 'appearance/motion',
  dirPerfil: 'zen-motion',
  nombrePrefs: 'zen-motion.js',
  piezas: ['ventana.js'],
  idCss: 'zen-motion-local',
}))
