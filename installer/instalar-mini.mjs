#!/usr/bin/env node
// Instala la pieza nativa de Zen Mini (el CSS va con instalar.mjs).
//   node installer/instalar-mini.mjs [--solo-perfil | --solo-instalacion | --desinstalar]
import * as z from './lib/zen.mjs'
import { instalarSimple } from './lib/nativo.mjs'

z.principal(() => instalarSimple({
  nombre: 'Zen Mini',
  carpeta: 'youtube-music/mini-player',
  dirPerfil: 'zen-mini',
  nombrePrefs: 'zen-mini.js',
  piezas: ['proceso.js', 'ventana.js'],
  idCss: 'zen-mini',
}))
