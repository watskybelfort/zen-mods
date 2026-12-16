// Casos de "mezclar al elegir" contra el reproductor real, en la copia (ver copia.sh).
// PUERTO=9347 para una copia del perfil real (con sesion: ahi YouTube Music no llama a pause()).
//   node mods/youtube-music/crossfade/sonda/elegir.mjs [caso ...]   sin casos, todos
import {abrir} from './lib.mjs';
const z=await abrir(Number(process.env.PUERTO||9344)); const d=ms=>new Promise(r=>setTimeout(r,ms));
const solo=process.argv.slice(2);
const leer=async()=>JSON.parse(await z.ev(`(()=>{const v=document.querySelector('video')||{},m=document.querySelector('#movie_player')||{className:'',getVideoData:()=>({})},e=window.__zenMezcla?__zenMezcla.estado():{ganancias:{}};return JSON.stringify({fase:e.fase,g:e.ganancias||{},som:window.__zenMezcla?__zenMezcla.sombra():{},ct:+(v.currentTime||0).toFixed(2),dur:v.duration,p:v.paused,vol:+(v.volume||0).toFixed(3),ad:m.className.includes('ad-showing'),id:m.getVideoData().video_id})})()`));
const reg=async()=>JSON.parse(await z.ev(`JSON.stringify(__zenMezcla.registro())`));
const elegir=()=>z.ev(`(()=>{const q=[...document.querySelectorAll('#side-panel ytmusic-player-queue-item')];const i=q.findIndex(e=>/playing|paused/.test(e.getAttribute('play-button-state')||''));const it=q.slice(i+1).find(e=>(e.getAttribute('play-button-state')||'default')==='default')||q.find((e,k)=>k!==i&&(e.getAttribute('play-button-state')||'default')==='default');(it.querySelector('ytmusic-play-button-renderer')||it).click()})()`);
const siguiente=()=>z.ev(`document.querySelector('ytmusic-player-bar .next-button').click()`);
const esperarQue=async(f,ms=60000)=>{const t=Date.now();let s;while(Date.now()-t<ms){s=await leer();if(f(s))return s;await d(250)}return s};
const sana=async(nombre)=>{ // tras el caso: suena la nueva, ganancias en reposo
  const s=await esperarQue(x=>x.fase==='reposo'&&!x.p&&!x.ad&&x.g.m===1&&x.g.t===0,25000);
  const a=s.ct; await d(1500); const b=await leer();
  const ok=s.fase==='reposo'&&s.g.m===1&&s.g.t===0&&b.ct>a+1&&!b.p;
  console.log(ok?'  BIEN':'  MAL ', nombre, JSON.stringify({fase:b.fase,g:b.g,ct:b.ct,p:b.p,id:b.id}));
  return ok;
};
const lista=()=>esperarQue(x=>!x.ad&&!x.p&&x.som.lista&&x.dur>60&&x.fase==='reposo',90000);
const notas=async(desde,k)=>(await reg()).filter(x=>x.t>desde&&(!k||k.includes(x.k)));
const ahora=async()=>JSON.parse(await z.ev('Math.round(performance.now())'));
const casos={
 async basico(){await lista();const t=await ahora();await elegir();await esperarQue(x=>x.fase==='fundiendo',8000);const n=await notas(t,['al elegir','fundido']);console.log('  ',JSON.stringify(n));return n.some(x=>x.k==='fundido')&&await sana('basico');},
 async pausado(){await lista();await z.ev(`document.querySelector('#movie_player').pauseVideo()`);await d(800);const t=await ahora();await elegir();await d(2500);const n=await notas(t,['al elegir','fundido']);console.log('  ',JSON.stringify(n));return !n.some(x=>x.k==='fundido')&&await sana('pausado');},
 async recien(){await lista();await elegir();await esperarQue(x=>x.fase==='reposo'&&x.ct>0.3&&!x.p,20000);const t=await ahora();await elegir();await d(2000);const n=await notas(t,['al elegir','fundido']);console.log('  ',JSON.stringify(n));return await sana('recien empezada');},
 async enFundido(){await lista();await elegir();await esperarQue(x=>x.fase==='fundiendo',20000);await d(1500);const t=await ahora();await siguiente();await d(1500);const n=await notas(t,['al elegir','corte','fundido','fin','descarte','rescate']);console.log('  ',JSON.stringify(n),JSON.stringify(await leer()));return n.some(x=>x.k==='corte')&&await sana('durante el fundido');},
 async volumen(){await z.ev(`document.querySelector('#movie_player').setVolume(40)`);await elegir();await d(500);const s=await esperarQue(x=>x.som.lista&&x.fase==='reposo'&&!x.ad&&x.ct>3,60000);console.log('   volumen',s.vol,'sombra',JSON.stringify(s.som));const t=await ahora();await elegir();await d(1500);const n=await notas(t,['al elegir']);console.log('  ',JSON.stringify(n));const g=n.find(x=>x.ganancia)?.ganancia;await z.ev(`document.querySelector('#movie_player').setVolume(100)`);const ok=Math.abs(g-s.som.ganancia)<0.05;console.log(ok?'  BIEN':'  MAL ','ganancia = la medida',g,s.som.ganancia);return ok&&await sana('volumen');},
 async volumenDespues(){await lista();const s0=await leer();await z.ev(`document.querySelector('#movie_player').setVolume(50)`);await d(300);const s=await leer();const t=await ahora();await elegir();await d(1200);await esperarQue(x=>x.fase==='fundiendo',8000);const n=await notas(t);console.log('   notas',JSON.stringify(n).slice(0,600));const g=n.find(x=>x.k==='al elegir'&&x.ganancia)?.ganancia;const esp=s0.som.ganancia*s.vol/s0.som.volumen;console.log('   vol',s0.vol,'->',s.vol,'ganancia',g,'esperada',esp.toFixed(4));await z.ev(`document.querySelector('#movie_player').setVolume(100)`);return Math.abs(g-esp)<0.02&&await sana('volumen cambiado tras alinear');},
 async siguiente(){await lista();const t=await ahora();await siguiente();await esperarQue(x=>x.fase==='fundiendo',8000);const n=await notas(t,['al elegir','fundido']);console.log('  ',JSON.stringify(n));return n.some(x=>x.k==='al elegir'&&x.ganancia)&&await sana('boton siguiente');},
 async salto(){await lista();await z.ev(`document.querySelector('#movie_player').seekTo(document.querySelector('video').currentTime+20,true)`);await d(600);const s=await leer();console.log('   tras salto sombra',JSON.stringify(s.som));const t=await ahora();await elegir();await d(1500);const n=await notas(t,['al elegir','fundido','sombra']);console.log('  ',JSON.stringify(n));return await sana('elegir justo tras un salto');},
 async apagado(){await lista();await z.ev(`(()=>{document.querySelector('.zm-boton').click();const c=document.querySelectorAll('.zm-panel input[type=checkbox]')[1];c.click();document.querySelector('.zm-boton').click();return c.checked})()`);const t=await ahora();await elegir();await d(1500);const n=await notas(t,['al elegir','fundido']);console.log('  ',JSON.stringify(n));await z.ev(`(()=>{document.querySelector('.zm-boton').click();const c=document.querySelectorAll('.zm-panel input[type=checkbox]')[1];c.click();document.querySelector('.zm-boton').click();return c.checked})()`);return !n.some(x=>x.k==='fundido')&&await sana('interruptor apagado');},
 async alFinal(){await lista();await z.ev(`document.querySelector('video').playbackRate=8`);await esperarQue(x=>x.ct>=x.dur-40,90000);await z.ev(`document.querySelector('video').playbackRate=1`);const s=await esperarQue(x=>x.fase==='alineada',40000);console.log('   fase',s.fase,s.ct,'/',s.dur);const t=await ahora();await elegir();await esperarQue(x=>x.fase==='fundiendo',8000);const n=await notas(t,['al elegir','fundido','corte','descarte','rescate']);console.log('  ',JSON.stringify(n));return s.fase==='alineada'&&n.some(x=>x.k==='fundido')&&await sana('elegir con el final ya alineado');},
 async natural(){await lista();await z.ev(`document.querySelector('video').playbackRate=8`);await esperarQue(x=>x.ct>=x.dur-35,90000);await z.ev(`document.querySelector('video').playbackRate=1`);const t=await ahora();const s=await esperarQue(x=>x.fase==='fundiendo',60000);const n=await notas(t,['relevo','fundido','descarte','rescate','cola','alineacion']);console.log('  ',JSON.stringify(n),JSON.stringify(s));return s.fase==='fundiendo'&&n.some(x=>x.k==='relevo')&&await sana('mezcla del final');},
 async pausaReanuda(){await lista();await z.ev(`document.querySelector('#movie_player').pauseVideo()`);await d(1000);await z.ev(`document.querySelector('#movie_player').playVideo()`);const s=await esperarQue(x=>x.som.lista,20000);console.log('   sombra vuelve',s.som.lista);const t=await ahora();await elegir();await esperarQue(x=>x.fase==='fundiendo',8000);const n=await notas(t,['al elegir','fundido']);console.log('  ',JSON.stringify(n));return s.som.lista&&n.some(x=>x.k==='fundido')&&await sana('tras pausa y reanudar');},
};
try{
 if(!process.env.SIN_NAVEGAR) await z.s('browsingContext.navigate',{context:z.ctx,url:'https://music.youtube.com/watch?v=dQw4w9WgXcQ',wait:'interactive'});
 await esperarQue(x=>!x.ad&&x.ct>1,90000);
 await z.ev(`__zenMezcla.medirEmpalmes(true)`);
 let bien=0,mal=0;
 for(const [k,f] of Object.entries(casos)){ if(solo.length&&!solo.includes(k))continue; console.log('== '+k); let ok=false; try{ok=await f()}catch(e){console.log('  EXC',e.message)} ok?bien++:mal++; }
 console.log(`\n${bien} bien, ${mal} mal`);
 console.log('empalmes',await z.ev(`JSON.stringify(__zenMezcla.empalmes())`));
 const r=await reg(); console.log('errores',JSON.stringify(r.filter(x=>['error','rescate','descarte'].includes(x.k))));
}catch(e){console.log('ERR',e.message)}
await z.fin();
