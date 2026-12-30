'use strict';
const VERSION='v10';
const SIG=['1','X','2'];
const EJEMPLO={
  ejemplo:true,
  jornada:'Jornada de ejemplo',
  fuente:'Datos de ejemplo: no se ha podido cargar la jornada publicada. Edita los partidos a mano o espera a la actualización automática.',
  actualizado:null,
  partidos:[
    ['Real Madrid','Getafe',1960,1680],['Barcelona','Espanyol',1940,1660],
    ['Atlético Madrid','Sevilla',1880,1740],['Athletic Club','Real Sociedad',1820,1790],
    ['Villarreal','Betis',1800,1785],['Valencia','Girona',1730,1760],
    ['Celta','Osasuna',1720,1710],['Mallorca','Rayo Vallecano',1700,1705],
    ['Alavés','Elche',1680,1650],['Levante','Oviedo',1660,1640],
    ['Deportivo','Racing Santander',1620,1630],['Málaga','Sporting Gijón',1600,1610],
    ['Almería','Granada',1615,1590],['Cádiz','Zaragoza',1580,1570],
    ['Valladolid','Leganés',1595,1585]
  ].map((p,i)=>({local:p[0],visitante:p[1],eloLocal:p[2],eloVisitante:p[3],fecha:null,pleno:i===14}))
};
let datos=null, boleto=null;

function poisson(lambda,k){let f=1;for(let i=2;i<=k;i++)f*=i;return Math.exp(-lambda)*Math.pow(lambda,k)/f;}
function probabilidades(p){
  if(Array.isArray(p.prob)&&p.prob.length===3&&p.prob.every(x=>isFinite(x)&&x>0)){const t=p.prob.reduce((a,b)=>a+b,0);let pr=p.prob.map(x=>x/t);
    // Ajuste menor por forma reciente y clasificación (las casas ya lo descuentan casi todo).
    let ajuste=0;
    const fp=f=>f?[...f].reduce((a,c)=>a+(c==='G'?3:c==='E'?1:0),0):null;
    const fl=fp(p.infoLocal&&p.infoLocal.forma),fv=fp(p.infoVisitante&&p.infoVisitante.forma);
    if(fl!==null&&fv!==null)ajuste+=(fl-fv)*0.004;
    if(p.infoLocal&&p.infoVisitante&&p.infoLocal.division===p.infoVisitante.division)
      ajuste+=(p.infoVisitante.pos-p.infoLocal.pos)*0.0012;
    ajuste=Math.max(-0.04,Math.min(0.04,ajuste));
    if(ajuste){pr=[Math.max(.01,pr[0]+ajuste),pr[1],Math.max(.01,pr[2]-ajuste)];
      const s2=pr[0]+pr[1]+pr[2];pr=pr.map(x=>x/s2);}
    return {pr,ajuste,pleno:[0,0],marcador:null};}
  if(p.golesLocal&&p.golesVisitante){
    const gl=p.golesLocal,gv=p.golesVisitante;
    return {pr:[0,0,0],pleno:[gl.indexOf(Math.max(...gl)),gv.indexOf(Math.max(...gv))],marcador:null};}
  const dif=((isFinite(p.eloLocal)?p.eloLocal:1500)+65)-(isFinite(p.eloVisitante)?p.eloVisitante:1500); // ventaja de casa
  const lh=Math.min(3.4,Math.max(.25,1.38*Math.exp(dif/650)));
  const la=Math.min(3.0,Math.max(.2,1.08*Math.exp(-dif/650)));
  let pr=[0,0,0];const marcadores=[];
  for(let h=0;h<=8;h++)for(let a=0;a<=8;a++){
    const q=poisson(lh,h)*poisson(la,a);
    pr[h>a?0:h===a?1:2]+=q;
    marcadores.push({h,a,q});
  }
  const s=pr[0]+pr[1]+pr[2];pr=pr.map(x=>x/s);
  marcadores.sort((x,y)=>y.q-x.q);
  const goles=[0,0,0,0],golesV=[0,0,0,0];
  for(let h=0;h<=8;h++)goles[Math.min(h,3)]+=poisson(lh,h);
  for(let a=0;a<=8;a++)golesV[Math.min(a,3)]+=poisson(la,a);
  const pleno=[goles.indexOf(Math.max(...goles)),golesV.indexOf(Math.max(...golesV))];
  return {pr,lh,la,pleno,marcador:marcadores[0]};
}
function generarBoleto(){
  const presupuesto=parseFloat(document.getElementById('presupuesto').value);
  const columnas=Math.round(presupuesto/0.75);
  const nDobles=Math.round(Math.log2(columnas));
  const probs=datos.partidos.slice(0,14).map(probabilidades);
  // Dobles en los partidos más inciertos: mayor probabilidad del segundo signo.
  const orden=probs.map((x,i)=>{
    const s=[...x.pr].sort((a,b)=>b-a);
    return {i,segundo:s[1],incertidumbre:1-s[0]};
  }).sort((a,b)=>b.segundo-a.segundo);
  const dobles=new Set(orden.slice(0,nDobles).map(x=>x.i));
  const seleccion=probs.map((x,i)=>{
    const lae=datos.partidos[i].lae;
    const idx=[0,1,2].sort((a,b)=>x.pr[b]-x.pr[a]);
    // Entre signos parecidos (a menos de 6 puntos), se cubre el menos jugado en LAE:
    // si sale, hay menos acertantes y paga más.
    const menosJugado=(cands,ref)=>{
      if(!lae)return ref;
      const parecidos=cands.filter(s=>x.pr[ref]-x.pr[s]<=0.06);
      const elegido=parecidos.reduce((mejor,s)=>lae[s]<lae[mejor]?s:mejor,ref);
      return lae[ref]-lae[elegido]>=10?elegido:ref;
    };
    const primero=menosJugado(idx,idx[0]);
    if(!dobles.has(i))return [primero];
    const resto=idx.filter(s=>s!==primero);
    const segundo=menosJugado(resto,resto[0]);
    return [primero,segundo].sort();
  });
  // Columnas resultantes
  let cols=[[]];
  seleccion.forEach(sel=>{
    const nuevas=[];
    cols.forEach(c=>sel.forEach(s=>nuevas.push([...c,s])));
    cols=nuevas;
  });
  const plenoP=probabilidades(datos.partidos[14]);
  boleto={presupuesto,columnas,probs,seleccion,cols,pleno:plenoP};
  return boleto;
}
function simular(){
  // Monte Carlo con semilla fija: probabilidad de que la mejor columna llegue a 10..14.
  let semilla=123456789;
  const rnd=()=>{semilla=(semilla*1103515245+12345)%2147483648;return semilla/2147483648;};
  const N=30000,cuenta=[0,0,0,0,0];
  for(let n=0;n<N;n++){
    const res=boleto.probs.map(x=>{const r=rnd();return r<x.pr[0]?0:r<x.pr[0]+x.pr[1]?1:2;});
    let mejor=0;
    boleto.cols.forEach(c=>{
      let ac=0;for(let i=0;i<14;i++)if(c[i]===res[i])ac++;
      if(ac>mejor)mejor=ac;
    });
    for(let k=10;k<=14;k++)if(mejor>=k)cuenta[k-10]++;
  }
  return cuenta.map(c=>c/N);
}
function textoBoleto(){
  const lineas=[`QUINIELA · ${datos.jornada}`,`Presupuesto: ${boleto.presupuesto.toFixed(2).replace('.',',')} € · ${boleto.columnas} columnas`,''];
  datos.partidos.slice(0,14).forEach((p,i)=>{
    const signos=boleto.seleccion[i].map(s=>SIG[s]).join('');
    const tipo=signos.length===1?'fijo':signos.length===2?'doble':'triple';
    lineas.push(`${String(i+1).padStart(2,' ')}. ${p.local} - ${p.visitante}: ${signos} (${tipo})`);
  });
  const pl=boleto.pleno.pleno.map(g=>g===3?'M':String(g)).join(' - ');
  const p15=datos.partidos[14];
  lineas.push(`15. ${p15.local} - ${p15.visitante}: Pleno al 15 ${pl}`);
  return lineas.join('\n');
}
function pct(x){return (x*100).toFixed(x<0.01?2:1).replace('.',',')+' %';}
function esc(s){return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));}
function guardar(){localStorage.setItem('quiniela-datos',JSON.stringify(datos));}
function renderCierre(){
  const el=document.getElementById('cierre-aviso');
  if(!el)return;
  const fechas=datos.partidos.map(p=>p.fechaISO||p.ts).filter(Boolean)
    .map(x=>typeof x==='number'?new Date(x*1000):new Date(x))
    .filter(d=>!isNaN(d)).sort((a,b)=>a-b);
  const cierre=datos.cierre?new Date(datos.cierre):fechas[0];
  if(cierre&&!isNaN(cierre)&&!datos.ejemplo){
    const cuando=cierre.toLocaleString('es-ES',{weekday:'long',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Madrid'});
    el.innerHTML=`⏰ <strong>Cierre de esta semana:</strong> apuesta <strong>antes del ${esc(cuando)}</strong>, que es cuando empieza el primer partido del boleto. La venta cierra poco antes; no lo dejes para el último minuto.`;
  }else{
    el.innerHTML=`⏰ <strong>Cierre semanal (orientativo):</strong> normalmente el <strong>viernes por la noche o el sábado a las 14:00</strong>, antes del primer partido del boleto. Cuando la app tenga los datos reales de la jornada, aquí verás el día y la hora exacta de esa semana.`;
  }
}
function render(){
  generarBoleto();
  renderCierre();
  document.getElementById('jornada-titulo').textContent=datos.jornada+(datos.ejemplo?' (ejemplo)':'');
  document.getElementById('fuente-datos').textContent=datos.fuente+(datos.actualizado?` Actualizado: ${new Date(datos.actualizado).toLocaleString('es-ES')}.`:'');
  const cont=document.getElementById('partidos');
  cont.innerHTML=datos.partidos.map((p,i)=>{
    const x=i<14?boleto.probs[i]:boleto.pleno;
    const elegidos=i<14?boleto.seleccion[i]:[];
    return `<div class="partido">
      <div class="p-cab"><span class="num">${i+1}</span><span class="equipos">${esc(p.local)} - ${esc(p.visitante)}${i===14?' · Pleno al 15':''}</span>${p.fecha?`<span class="fecha">${esc(p.fecha)}</span>`:''}</div>
      ${i===14&&p.golesLocal?`<p class="hint">Goles probables · ${esc(p.local)}: 0 ${p.golesLocal[0]} % · 1 ${p.golesLocal[1]} % · 2 ${p.golesLocal[2]} % · M ${p.golesLocal[3]} % &nbsp;|&nbsp; ${esc(p.visitante)}: 0 ${p.golesVisitante[0]} % · 1 ${p.golesVisitante[1]} % · 2 ${p.golesVisitante[2]} % · M ${p.golesVisitante[3]} %</p>${p.golesLaeLocal?`<p class="hint lae">Jugado por la gente (LAE) · ${esc(p.local)}: 0 ${p.golesLaeLocal[0]} % · 1 ${p.golesLaeLocal[1]} % · 2 ${p.golesLaeLocal[2]} % · M ${p.golesLaeLocal[3]} % &nbsp;|&nbsp; ${esc(p.visitante)}: 0 ${p.golesLaeVisitante[0]} % · 1 ${p.golesLaeVisitante[1]} % · 2 ${p.golesLaeVisitante[2]} % · M ${p.golesLaeVisitante[3]} %</p>`:''}`:`<div class="barras">${x.pr.map((q,s)=>`<div class="signo ${elegidos.includes(s)?'elegido':''}"><b>${SIG[s]}</b><span class="pct">${pct(q)}</span><div class="barra"><i style="width:${Math.round(q*100)}%"></i></div>${p.lae?`<span class="pct lae">gente ${p.lae[s]} %</span>`:''}</div>`).join('')}</div>`}
      ${p.infoLocal||p.infoVisitante?`<p class="hint info">${esc(p.local)}${p.infoLocal?` ${p.infoLocal.pos}.º de ${esc(p.infoLocal.division)} · ${p.infoLocal.pts} pts · últimos 5: ${esc(p.infoLocal.forma)}`:''} &nbsp;|&nbsp; ${esc(p.visitante)}${p.infoVisitante?` ${p.infoVisitante.pos}.º de ${esc(p.infoVisitante.division)} · ${p.infoVisitante.pts} pts · últimos 5: ${esc(p.infoVisitante.forma)}`:''}</p>`:''}
      <details><summary>Editar partido y fuerza</summary>
        <div class="editar">
          <label>Local<input data-i="${i}" data-campo="local" value="${esc(p.local)}"></label>
          <label>Visitante<input data-i="${i}" data-campo="visitante" value="${esc(p.visitante)}"></label>
          <label>Fuerza local (Elo)<input type="number" data-i="${i}" data-campo="eloLocal" value="${p.eloLocal}"></label>
          <label>Fuerza visitante (Elo)<input type="number" data-i="${i}" data-campo="eloVisitante" value="${p.eloVisitante}"></label>
        </div>
      </details>
    </div>`;
  }).join('');
  cont.querySelectorAll('input').forEach(inp=>inp.addEventListener('change',()=>{
    const p=datos.partidos[+inp.dataset.i];
    p[inp.dataset.campo]=inp.dataset.campo.startsWith('elo')?parseFloat(inp.value)||1500:inp.value;
    datos.ejemplo=false;guardar();render();
  }));
  const sim=simular();
  const pl=boleto.pleno.pleno.map(g=>g===3?'M':String(g)).join(' - ');
  document.getElementById('resultado').innerHTML=`
    <h2>Tu boleto de ${boleto.presupuesto.toFixed(2).replace('.',',')} €</h2>
    <p class="hint">${boleto.columnas} columnas · coste exacto ${boleto.presupuesto.toFixed(2).replace('.',',')} €. Dobles en los partidos más inciertos; un triple gastaría 3 columnas en un solo partido y cubriría menos que tres dobles.</p>
    <div class="boleto">${esc(textoBoleto())}</div>
    <table class="tabla"><tr><th>Mejor columna</th><th>Probabilidad estimada</th></tr>
    ${sim.map((q,k)=>`<tr><td>${10+k} aciertos o más</td><td>${pct(q)}</td></tr>`).join('')}
    <tr><td>Pleno al 15 recomendado</td><td>${pl}</td></tr></table>
    <p class="hint">Cómo se elige: probabilidades de las casas con un ajuste menor por forma reciente y clasificación. Debajo de cada signo, «gente» es el porcentaje que está jugando la gente en Loterías (LAE): entre dos signos parecidos se cubre el menos jugado, porque si sale hay menos acertantes y paga más. Estimación, no una promesa. Recuerda: solo el 55 % de lo recaudado va a premios.</p>`;
}
async function cargar(){
  let publicado=null;
  try{
    const r=await fetch('data/jornada.json',{cache:'no-store'});
    if(r.ok)publicado=await r.json();
  }catch(e){}
  let guardado=null;
  try{guardado=JSON.parse(localStorage.getItem('quiniela-datos'));}catch(e){}
  if(publicado&&guardado&&guardado.id===publicado.id&&guardado.partidos&&guardado.partidos.length===15)datos=guardado;
  else if(publicado)datos=publicado;
  else if(guardado&&guardado.partidos&&guardado.partidos.length===15&&!guardado.ejemplo)datos=guardado;
  else datos=JSON.parse(JSON.stringify(EJEMPLO));
  render();
}
document.getElementById('presupuesto').addEventListener('change',render);
document.getElementById('restablecer').addEventListener('click',async()=>{
  localStorage.removeItem('quiniela-datos');datos=null;await cargar();
});
document.getElementById('copiar').addEventListener('click',async ev=>{
  const btn=ev.currentTarget;
  try{
    await navigator.clipboard.writeText(textoBoleto());
  }catch(e){
    const ta=document.createElement('textarea');
    ta.value=textoBoleto();document.body.appendChild(ta);ta.select();
    document.execCommand('copy');ta.remove();
  }
  btn.textContent='✓ Copiado';btn.classList.add('ok');
  setTimeout(()=>{btn.textContent='📋 Copiar boleto';btn.classList.remove('ok');},2500);
});
document.querySelectorAll('.tabs button').forEach(b=>b.addEventListener('click',()=>{
  document.querySelectorAll('.tabs button').forEach(x=>x.classList.toggle('on',x===b));
  document.getElementById('view-boleto').classList.toggle('hidden',b.dataset.view!=='boleto');
  document.getElementById('view-gemini').classList.toggle('hidden',b.dataset.view!=='gemini');
}));
const keyInput=document.getElementById('gemini-key');
keyInput.value=localStorage.getItem('quiniela-gemini-key')||'';
document.getElementById('gemini-guardar').addEventListener('click',ev=>{
  localStorage.setItem('quiniela-gemini-key',keyInput.value.trim());
  ev.currentTarget.textContent='✓ Clave guardada en este móvil';
  setTimeout(()=>ev.currentTarget.textContent='Guardar clave',2500);
});
document.getElementById('gemini-explicar').addEventListener('click',async()=>{
  const salida=document.getElementById('gemini-salida');
  const key=(localStorage.getItem('quiniela-gemini-key')||keyInput.value).trim();
  if(!key){salida.textContent='Primero pega tu clave de Gemini y pulsa «Guardar clave». Sin clave, la app funciona igual.';return;}
  salida.textContent='Preguntando a Gemini…';
  const infoTxt=inf=>inf?`${inf.pos}.º de ${inf.division}, ${inf.pts} pts, últimos 5 ${inf.forma}`:'sin datos';
  const resumen=datos.partidos.slice(0,14).map((p,i)=>{
    const x=boleto.probs[i];
    return `${i+1}. ${p.local} (${infoTxt(p.infoLocal)}) - ${p.visitante} (${infoTxt(p.infoVisitante)}): probabilidad casas 1 ${pct(x.pr[0])}, X ${pct(x.pr[1])}, 2 ${pct(x.pr[2])}`+
      (p.lae?`; jugado por la gente en LAE 1 ${p.lae[0]} %, X ${p.lae[1]} %, 2 ${p.lae[2]} %`:'')+
      `; elegido ${boleto.seleccion[i].map(s=>SIG[s]).join('')}${boleto.seleccion[i].length===2?' (doble)':' (fijo)'}`;
  }).join('\n');
  const p15=datos.partidos[14];
  const plenoTxt=`15. Pleno al 15 ${p15.local} (${infoTxt(p15.infoLocal)}) - ${p15.visitante} (${infoTxt(p15.infoVisitante)}): elegido ${boleto.pleno.pleno.map(g=>g===3?'M':g).join('-')}`+
    (p15.golesLocal?`; goles probables local 0/1/2/M ${p15.golesLocal.join('/')}, visitante ${p15.golesVisitante.join('/')}`:'')+
    (p15.golesLaeLocal?`; jugado por la gente local ${p15.golesLaeLocal.join('/')}, visitante ${p15.golesLaeVisitante.join('/')}`:'');
  const prompt=`Explica en español llano y breve este boleto de quiniela ya hecho: por qué cada signo es fijo o doble según las probabilidades de las casas, el ajuste por forma y clasificación, y los porcentajes jugados por la gente en LAE (entre signos parecidos se cubre el menos jugado porque paga más si sale). No calcules ni propongas signos nuevos, no inventes datos que no estén aquí, no prometas premios y recuerda al final que la casa se queda el 45 %.\n\n${resumen}\n${plenoTxt}`;
  try{
    const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key='+encodeURIComponent(key),{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({contents:[{parts:[{text:prompt}]}]})
    });
    const j=await r.json();
    if(!r.ok)throw new Error((j.error&&j.error.message)||('HTTP '+r.status));
    salida.textContent=j.candidates[0].content.parts.map(p=>p.text).join('');
  }catch(e){salida.textContent='Gemini no ha respondido: '+e.message;}
});
if('serviceWorker' in navigator){
  let recargando=false;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(recargando)return;recargando=true;location.reload();
  });
  navigator.serviceWorker.register('sw.js').then(r=>r.update()).catch(()=>{});
}
const btnUpd=document.getElementById('update-btn');
if(btnUpd)btnUpd.addEventListener('click',async()=>{
  btnUpd.textContent='🔄 Actualizando…';
  try{
    const ks=await caches.keys();await Promise.all(ks.map(k=>caches.delete(k)));
    const regs=await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map(r=>r.unregister()));
  }catch(e){}
  location.reload();
});
const URL_OFICIAL='https://juegos.loteriasyapuestas.es/jugar/la-quiniela/apuesta?access=mobilegridcms';
const btnOficial=document.getElementById('oficial');
if(btnOficial&&/Android/i.test(navigator.userAgent)){
  // Salir de la PWA a Chrome con un intent VIEW/BROWSABLE completo.
  // Se pone como href del propio enlace (gesto directo del usuario), no con location.href:
  // dentro de la ventana interna de la app la web oficial se queda en blanco.
  btnOficial.href='intent://juegos.loteriasyapuestas.es/jugar/la-quiniela/apuesta?access=mobilegridcms#Intent;'
    +'action=android.intent.action.VIEW;'
    +'category=android.intent.category.BROWSABLE;'
    +'scheme=https;package=com.android.chrome;'
    +'S.browser_fallback_url='+encodeURIComponent(URL_OFICIAL)+';end';
  btnOficial.removeAttribute('target');
}
const btnCopiarEnlace=document.getElementById('copiar-enlace');
if(btnCopiarEnlace)btnCopiarEnlace.addEventListener('click',async()=>{
  try{
    await navigator.clipboard.writeText(URL_OFICIAL);
  }catch(e){
    const ta=document.createElement('textarea');
    ta.value=URL_OFICIAL;document.body.appendChild(ta);ta.select();
    document.execCommand('copy');ta.remove();
  }
  btnCopiarEnlace.textContent='✓ Enlace copiado: pégalo en Chrome';
  btnCopiarEnlace.classList.add('ok');
  setTimeout(()=>{btnCopiarEnlace.textContent='🔗 Copiar enlace oficial';btnCopiarEnlace.classList.remove('ok');},3000);
});
cargar();
