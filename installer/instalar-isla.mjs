#!/usr/bin/env node
// Instala la pieza nativa de Zen Isla (el CSS va con instalar.mjs).
//   node installer/instalar-isla.mjs [--solo-perfil | --solo-instalacion | --desinstalar]
import * as z from './lib/zen.mjs'
import { instalarSimple } from './lib/nativo.mjs'

z.principal(() => instalarSimple({
  nombre: 'Zen Isla',
  carpeta: 'appearance/island',
  dirPerfil: 'zen-isla',
  nombrePrefs: 'zen-isla.js',
  piezas: ['ventana.js'],
  idCss: 'zen-isla',
}))
