// Actualiza data/jornada.json con el boleto real de La Quiniela en venta.
// Fuentes públicas gratuitas, sin clave:
//  - casasdeapuestas.io/quiniela/ : boleto en orden, equipos y día/hora, cuotas 1/X/2.
//  - laranadetrespatas.com/la-quiniela : porcentajes de casas 1/X/2, porcentajes jugados
//    por la gente en LAE y goles del Pleno al 15.
//  - statsbrain.ai : clasificación y forma (últimos 5) de Primera y Segunda, sin clave.
// Si algo falla o no parsea, sale sin tocar el JSON anterior y sin fallar el workflow.
import { writeFileSync, mkdirSync } from 'node:fs';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const URL_CASAS = 'https://www.casasdeapuestas.io/quiniela/';
const URL_RANA = 'https://www.laranadetrespatas.com/la-quiniela';
const URL_TABLAS = [
  { division: 'Primera', url: 'https://statsbrain.ai/es/liga/la-liga-spain-564' },
  { division: 'Segunda', url: 'https://statsbrain.ai/es/liga/la-liga-2-spain-567' }
];

async function descargar(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'es-ES,es;q=0.9' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(url + ' -> HTTP ' + r.status);
  const buf = await r.arrayBuffer();
  const cs = (r.headers.get('content-type') || '').match(/charset=([\w-]+)/i)?.[1] || 'utf-8';
  let html = new TextDecoder(cs).decode(buf);
  if (html.includes('\uFFFD')) html = new TextDecoder('iso-8859-1').decode(buf);
  return html;
}
function texto(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&#0?39;|&apos;/gi, "'").replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ');
}
const MESES = { ene: 0, feb: 1, mar: 2, abr: 3, may: 4, jun: 5, jul: 6, ago: 7, sep: 8, oct: 9, nov: 10, dic: 11 };
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES_TXT = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// Año del partido: el que lo deja entre 3 días atrás y 12 días adelante desde hoy.
function fechaPartido(dia, mes, hora, minuto) {
  const hoy = new Date();
  for (const y of [hoy.getFullYear(), hoy.getFullYear() + 1, hoy.getFullYear() - 1]) {
    const d = new Date(Date.UTC(y, mes, dia, hora, minuto));
    const diff = (d - hoy) / 86400000;
    if (diff >= -3 && diff <= 12) return { y, mes, dia, hora, minuto, utc: d };
  }
  throw new Error('Fecha fuera de ventana: ' + dia + '/' + (mes + 1));
}
function isoMadrid(f) {
  // Hora peninsular: UTC+1 en invierno, UTC+2 en verano (regla UE aproximada).
  const verano = f.mes >= 3 && f.mes <= 9;
  const off = verano ? '+02:00' : '+01:00';
  const p = n => String(n).padStart(2, '0');
  return `${f.y}-${p(f.mes + 1)}-${p(f.dia)}T${p(f.hora)}:${p(f.minuto)}:00${off}`;
}
function etiquetaFecha(f) {
  const dow = new Date(Date.UTC(f.y, f.mes, f.dia)).getUTCDay();
  const p = n => String(n).padStart(2, '0');
  return `${DIAS[dow]} ${f.dia} · ${p(f.hora)}:${p(f.minuto)}`;
}

// --- casasdeapuestas.io: tabla del boleto (nº, partido, competición, día y hora) y cuotas ---
function parseCasas(html) {
  const t = texto(html);
  const mj = t.match(/Jornada\s+(\d+)\s+de La Quiniela/i) || t.match(/Quiniela:\s*Pron[óo]sticos y Resultados de la Jornada\s+(\d+)/i);
  if (!mj) throw new Error('casasdeapuestas: no se encontró el número de jornada');
  const jornada = +mj[1];
  const partidos = [];
  // Solo la tabla del boleto: entre su cabecera y el aviso de cierre.
  const ini = t.indexOf('Nº Partido');
  const fin = t.indexOf('El boleto cierra', ini);
  const tabla = ini >= 0 && fin > ini ? t.slice(ini, fin) : t;
  const re = /(?<![\d.])(1[0-5]|[1-9])(?![\d.])\s+([A-ZÁÉÍÓÚÑ][^|\d]{2,60}?)\s+-\s+([A-ZÁÉÍÓÚÑ][^|\d]{2,60}?)\s+(?:LaLiga|Segunda|Primera|Copa|Champions|Europa|Liga|Serie A|Premier|Bundesliga|Ligue)[^0-9]{0,30}?(?:lun|mar|mi[ée]|jue|vie|s[áa]b|dom)\.?\s+(\d{1,2})\/(\d{1,2}),?\s+(\d{1,2}):(\d{2})/gi;
  let m;
  while ((m = re.exec(tabla)) && partidos.length < 15) {
    const n = +m[1];
    if (n !== partidos.length + 1) continue;
    const f = fechaPartido(+m[4], +m[5] - 1, +m[6], +m[7]);
    partidos.push({ local: m[2].trim(), visitante: m[3].trim(), fecha: etiquetaFecha(f), fechaISO: isoMadrid(f), _f: f });
  }
  if (partidos.length !== 15) throw new Error('casasdeapuestas: solo ' + partidos.length + ' partidos del boleto');
  // Cuotas 1/X/2 de la segunda tabla, en orden de casilla.
  const cuotas = [];
  const iniC = t.indexOf('Nº Partido 1 X 2');
  const tablaC = iniC >= 0 ? t.slice(iniC, iniC + 4000) : t;
  const reC = /(?<![\d.])(1[0-5]|[1-9])(?![\d.])\s+[^\d]{2,70}?\s+vs\s+[^\d]{2,70}?\s+(\d{1,2}[.,]\d{2,3})\s+(\d{1,2}[.,]\d{2,3})\s+(\d{1,2}[.,]\d{2,3})/gi;
  while ((m = reC.exec(tablaC)) && cuotas.length < 15) {
    if (+m[1] !== cuotas.length + 1) continue;
    cuotas.push([m[2], m[3], m[4]].map(x => parseFloat(x.replace(',', '.'))));
  }
  return { jornada, partidos, cuotas: cuotas.length === 15 ? cuotas : null };
}

// --- laranadetrespatas.com: porcentajes de casas y goles del Pleno ---
function parseRana(html) {
  const t = texto(html);
  const mj = t.match(/Porcentajes de la jornada\s+(\d+)\s+de La Quiniela/i);
  if (!mj) throw new Error('laranadetrespatas: no se encontró la jornada');
  const probs = [], lae = [];
  const ini = t.indexOf('LAE 1 / X / 2');
  const fin = t.indexOf('Pleno al 15', ini);
  const tabla = ini >= 0 && fin > ini ? t.slice(ini, fin) : t;
  const re = /(?<![\d.])(1[0-4]|[1-9])(?![\d.])\s+[^\d]{2,60}?\s+(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s*\/\s*(\d{1,3})\s*\/\s*(\d{1,3})/g;
  let m;
  while ((m = re.exec(tabla)) && probs.length < 14) {
    if (+m[1] !== probs.length + 1) continue;
    const p = [+m[2], +m[3], +m[4]];
    if (p.some(x => x < 1 || x > 99) || p.reduce((a, b) => a + b, 0) < 90 || p.reduce((a, b) => a + b, 0) > 110) continue;
    probs.push(p);
    const l = [+m[5], +m[6], +m[7]];
    lae.push(l.reduce((a, b) => a + b, 0) >= 90 && l.reduce((a, b) => a + b, 0) <= 110 ? l : null);
  }
  if (probs.length !== 14) throw new Error('laranadetrespatas: solo ' + probs.length + ' filas de porcentajes');
  // Pleno: dos filas "EQUIPO Local/Visitante g0 g1 g2 gM lae/lae/lae/lae"
  const goles = [], golesLae = [];
  const reG = /\b(Local|Visitante)\s+(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s*\/\s*(\d{1,3})\s*\/\s*(\d{1,3})\s*\/\s*(\d{1,3})/g;
  while ((m = reG.exec(t)) && goles.length < 2) {
    const g = [+m[2], +m[3], +m[4], +m[5]];
    if (g.reduce((a, b) => a + b, 0) < 90 || g.reduce((a, b) => a + b, 0) > 110) continue;
    goles.push(g);
    const gl = [+m[6], +m[7], +m[8], +m[9]];
    golesLae.push(gl.reduce((a, b) => a + b, 0) >= 90 && gl.reduce((a, b) => a + b, 0) <= 110 ? gl : null);
  }
  if (goles.length !== 2) throw new Error('laranadetrespatas: no se parsearon los goles del Pleno');
  return { jornada: +mj[1], probs, lae, golesLocal: goles[0], golesVisitante: goles[1], golesLaeLocal: golesLae[0], golesLaeVisitante: golesLae[1] };
}


// --- statsbrain.ai: clasificación y forma (últimos 5) ---
function normalizaNombre(n) {
  return n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(fc|cf|cd|ud|rcd|rc|sd|ca|ce|de|la|el)\b/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}
const ALIAS = { 'atletico madrid': 'atletico de madrid', 'athletic bilbao': 'athletic club', 'betis': 'real betis', 'celta': 'celta vigo', 'deportivo': 'deportivo a coruna', 'alaves': 'deportivo alaves', 'oviedo': 'real oviedo', 'valladolid': 'real valladolid', 'barcelona': 'barcelona', 'espanol': 'espanyol' };
function parseTabla(html, division) {
  const t = texto(html);
  const ini = t.indexOf('Forma');
  const tabla = ini >= 0 ? t.slice(ini, ini + 6000) : t;
  const equipos = new Map();
  const re = /(?<![\d.])([1-9]|1\d|2[0-2])(?![\d.])\s+([A-ZÁÉÍÓÚÑ][^\d]{2,40}?)\s+(\d{1,2})\s+\d{1,2}\s+\d{1,2}\s+\d{1,2}\s+\d{1,3}:\d{1,3}\s+(\d{1,3})\s+([GEP](?:\s[GEP]){9})\b/g;
  let m;
  while ((m = re.exec(tabla))) {
    const pos = +m[1];
    if (equipos.size && pos !== equipos.size + 1) continue;
    const nombre = m[2].trim();
    equipos.set(normalizaNombre(nombre), { division, pos, pj: +m[3], pts: +m[4], forma: m[5].split(' ').filter((_, i) => i % 2 === 0).join('') });
    if (equipos.size >= 22) break;
  }
  if (equipos.size < 18) throw new Error('statsbrain ' + division + ': solo ' + equipos.size + ' equipos');
  return equipos;
}
async function descargarTablas() {
  const todas = new Map();
  for (const { division, url } of URL_TABLAS) {
    try {
      const equipos = parseTabla(await descargar(url), division);
      for (const [k, v] of equipos) if (!todas.has(k)) todas.set(k, v);
      console.log('Tabla', division, ':', equipos.size, 'equipos');
    } catch (e) { console.log('Sin tabla de', division, '(' + e.message + ')'); }
  }
  return todas.size ? todas : null;
}
function infoEquipo(tablas, nombre) {
  if (!tablas) return null;
  const clave = normalizaNombre(nombre);
  return tablas.get(clave) || tablas.get(ALIAS[clave]) || null;
}

function probDesdeCuotas(c) {
  const inv = c.map(x => 1 / x), s = inv.reduce((a, b) => a + b, 0);
  return inv.map(x => Math.round(x / s * 100));
}
// Goles del Pleno estimados si falta la fuente de porcentajes: Poisson ajustado a la prob. 1/X/2.
function golesDesdeProb(pr) {
  let mejor = null;
  for (let lh = 0.2; lh <= 3.6; lh += 0.05) for (let la = 0.2; la <= 3.6; la += 0.05) {
    let p = [0, 0, 0];
    const pois = (l, k) => Math.exp(-l) * Math.pow(l, k) / [1, 1, 2, 6, 24, 120, 720, 5040, 40320][k];
    for (let h = 0; h <= 8; h++) for (let a = 0; a <= 8; a++) p[h > a ? 0 : h === a ? 1 : 2] += pois(lh, h) * pois(la, a);
    const err = p.reduce((s, x, i) => s + (x - pr[i] / 100) ** 2, 0);
    if (!mejor || err < mejor.err) mejor = { err, lh, la };
  }
  const dist = l => {
    const pois = k => Math.exp(-l) * Math.pow(l, k) / [1, 1, 2, 6, 24, 120][k];
    return [0, 1, 2, 3].map(k => Math.round((k < 3 ? pois(k) : 1 - pois(0) - pois(1) - pois(2)) * 100));
  };
  return [dist(mejor.lh), dist(mejor.la)];
}

async function main() {
  const casas = parseCasas(await descargar(URL_CASAS));
  let rana = null;
  try {
    rana = parseRana(await descargar(URL_RANA));
    if (rana.jornada !== casas.jornada) { console.log('Jornadas distintas entre fuentes; se usan cuotas.'); rana = null; }
  } catch (e) { console.log('Sin porcentajes de La Rana (' + e.message + '); se usan cuotas.'); }
  if (!rana && !casas.cuotas) throw new Error('Ni porcentajes ni cuotas disponibles');
  const tablas = await descargarTablas();

  const partidos = casas.partidos.map((p, i) => {
    const base = { local: p.local, visitante: p.visitante, fecha: p.fecha, fechaISO: p.fechaISO };
    const info = { infoLocal: infoEquipo(tablas, p.local), infoVisitante: infoEquipo(tablas, p.visitante) };
    if (i < 14) return { ...base, prob: rana ? rana.probs[i] : probDesdeCuotas(casas.cuotas[i]), lae: rana ? rana.lae[i] : null, ...info, pleno: false };
    const goles = rana ? [rana.golesLocal, rana.golesVisitante]
      : golesDesdeProb(probDesdeCuotas(casas.cuotas[14]));
    return { ...base, pleno: true, golesLocal: goles[0], golesVisitante: goles[1],
      golesLaeLocal: rana ? rana.golesLaeLocal : null, golesLaeVisitante: rana ? rana.golesLaeVisitante : null, ...info };
  });
  const fechas = casas.partidos.map(p => p._f).sort((a, b) => a.utc - b.utc);
  const ini = fechas[0], fin = fechas[fechas.length - 1];
  const rango = ini.mes === fin.mes && ini.y === fin.y
    ? `${ini.dia}–${fin.dia} ${MESES_TXT[ini.mes]} ${ini.y}`
    : `${ini.dia} ${MESES_TXT[ini.mes]} – ${fin.dia} ${MESES_TXT[fin.mes]} ${fin.y}`;
  const temporada = ini.mes >= 6 ? ini.y : ini.y - 1;
  const datos = {
    id: `jornada-${casas.jornada}-${temporada}-${String((temporada + 1) % 100).padStart(2, '0')}`,
    ejemplo: false,
    jornada: `Jornada ${casas.jornada} · ${rango}`,
    fuente: 'Boleto oficial de La Quiniela en venta. Probabilidades de casas de apuestas, porcentajes jugados en LAE y clasificación/forma de Primera y Segunda.',
    actualizado: new Date().toISOString(),
    cierre: isoMadrid(ini),
    partidos
  };
  mkdirSync('data', { recursive: true });
  writeFileSync('data/jornada.json', JSON.stringify(datos, null, 1) + '\n');
  console.log('data/jornada.json actualizado:', datos.jornada, '| cierre', datos.cierre);
}

main().catch(e => {
  console.log('Actualización omitida, se conserva el JSON anterior:', e.message);
  process.exit(0);
});
