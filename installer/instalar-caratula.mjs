#!/usr/bin/env node
// Instala la pieza nativa de Zen Caratula (el CSS va con instalar.mjs).
//   node installer/instalar-caratula.mjs [--solo-perfil | --solo-instalacion | --desinstalar]
import * as z from './lib/zen.mjs'
import { instalarSimple } from './lib/nativo.mjs'

z.principal(() => instalarSimple({
  nombre: 'Zen Caratula',
  carpeta: 'youtube-music/living-cover',
  dirPerfil: 'zen-caratula',
  nombrePrefs: 'zen-caratula.js',
  piezas: ['proceso.js', 'ventana.js'],
  idCss: 'zen-caratula',
}))
