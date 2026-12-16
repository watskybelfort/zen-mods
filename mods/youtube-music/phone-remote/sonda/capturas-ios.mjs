// Recorrido de capturas de la pagina del movil a 390x844 (oscuro, o claro si la copia de
// Zen Mezcla arranca con layout.css.prefers-color-scheme.content-override = 1).
// La copia de Zen Remoto (9345) pone YouTube Music y el servidor; la de Zen Mezcla (9344),
// perfil limpio y SIN la capa de cristal, hace de iPhone en su primera pestana: una pestana
// de fondo no avanza las transiciones y la capa acrilica deja los fondos transparentes.
// La ventana de la copia 9344 tiene que estar restaurada (detras, sin foco): minimizada no pinta.
//   node mods/youtube-music/phone-remote/sonda/capturas-ios.mjs [carpeta] 
import fs from 'node:fs'; import path from 'node:path';
import {abrir} from './lib.mjs';
const dir=path.join(process.env.TEMP,'remsonda',process.argv[2]||'despues'); fs.mkdirSync(dir,{recursive:true});
const d=(ms)=>new Promise(r=>setTimeout(r,ms));
const z=await abrir();
const m=await abrir(9344);
try{
 const ok=await z.ev(`!!document.querySelector('.zr-boton')&&!!document.querySelector('video')&&document.querySelector('video').currentTime>1`).catch(()=>false);
 if(!ok){await z.s('browsingContext.navigate',{context:z.ctx,url:'https://music.youtube.com/watch?v=dQw4w9WgXcQ',wait:'interactive'});
  for(let i=0;i<40;i++){await d(1500);if(await z.ev(`!!document.querySelector('.zr-boton')&&!!document.querySelector('video')&&document.querySelector('video').currentTime>1`))break;}}
 await z.ev(`document.querySelector('#movie_player').playVideo()`);
 await z.ev(`document.querySelector('.zr-panel') && document.querySelector('.zr-panel').hidden && document.querySelector('.zr-boton').click()`);
 await d(1500);
 const codigo=(await z.ev(`document.querySelector('.zr-codigo').textContent`)).replace(/\D/g,'');
 const tab=m.ctx;
 await m.s('browsingContext.setViewport',{context:tab,viewport:{width:390,height:844},devicePixelRatio:2});
 const ev=async(code)=>{const r=await m.s('script.evaluate',{expression:code,target:{context:tab},awaitPromise:true,resultOwnership:'none'});if(r.type==='exception')throw new Error(r.exceptionDetails.text+' '+code.slice(0,60));return r.result?.value};
 const foto=async(n)=>{await d(700);const r=await m.s('browsingContext.captureScreenshot',{context:tab});fs.writeFileSync(path.join(dir,n+'.png'),Buffer.from(r.data,'base64'));console.log('captura',n)};
 const quieto=`(()=>{window.__err=[];addEventListener('error',e=>__err.push(String(e.message)));addEventListener('unhandledrejection',e=>__err.push('promesa '+String(e.reason)));})()`;
 // emparejar primero (sin cookie)
 await m.s('browsingContext.navigate',{context:tab,url:`http://127.0.0.1:8643/`,wait:'complete'});
 await d(1500); await ev(quieto); await foto('0-emparejar');
 await m.s('browsingContext.navigate',{context:tab,url:`http://127.0.0.1:8643/?e=1#c=${codigo}`,wait:'complete'});
 await d(3500); await ev(quieto);
 await foto('1-inicio');
 await ev(`window.scrollTo(0,400)`); await d(300); await foto('2-inicio-desplazado');
 await ev(`window.scrollTo(0,0)`);
 await ev(`document.getElementById('mini-abrir').click()`); await d(1200); await foto('3-sonando');
 await z.ev(`document.querySelector('#movie_player').pauseVideo()`); await d(2000); await foto('4-sonando-pausa');
 await z.ev(`document.querySelector('#movie_player').playVideo()`);
 await ev(`document.getElementById('cerrar-sonando').click()`);
 await ev(`document.querySelector('[data-vista=buscar]').click()`);
 await ev(`(()=>{const q=document.getElementById('q');q.value='bad bunny';document.getElementById('form-buscar').requestSubmit();})()`);
 await d(4000); await foto('5-buscar');
 await ev(`(()=>{const b=[...document.querySelectorAll('#resultados .fila-cuerpo')].find(x=>/Álbum|Album/.test(x.textContent));b&&b.click()})()`);
 await d(4000); await foto('6-album');
 await ev(`window.scrollTo(0,500)`); await d(300); await foto('7-album-desplazado');
 await ev(`document.querySelector('#pagina .fila .icono-boton').click()`); await d(600); await foto('8-menu');
 await ev(`document.getElementById('hoja-cancelar').click()`);
 await ev(`document.querySelector('[data-vista=cola]').click()`); await d(3000); await foto('9-cola');
 await ev(`document.querySelector('[data-vista=biblioteca]').click()`); await d(3000); await foto('10-biblioteca');
 await ev(`document.getElementById('mini-abrir').click()`); await d(800);
 await ev(`document.getElementById('b-letra').click()`); await d(3000); await foto('11-letra');
 console.log('errores',await ev(`JSON.stringify(__err)`));
 await z.ev(`document.querySelector('.zr-boton').click()`);
}catch(e){console.log('ERR',e.message)}
await z.fin();await m.fin();
