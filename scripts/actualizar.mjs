// Descarga Primera (140) y Segunda (141) de API-Football y genera data/jornada.json.
// La clave llega por el secret API_FOOTBALL_KEY de GitHub Actions; nunca va en el código.
import { writeFileSync, mkdirSync } from 'node:fs';

const key = process.env.API_FOOTBALL_KEY;
if (!key) {
  console.log('Sin secret API_FOOTBALL_KEY: se conservan los datos actuales.');
  process.exit(0);
}
const BASE = 'https://v3.football.api-sports.io';
async function api(path) {
  const r = await fetch(BASE + path, { headers: { 'x-apisports-key': key } });
  if (!r.ok) throw new Error(path + ' -> HTTP ' + r.status);
  const j = await r.json();
  if (j.errors && Object.keys(j.errors).length) throw new Error(path + ' -> ' + JSON.stringify(j.errors));
  return j.response || [];
}
const hoy = new Date();
const season = hoy.getMonth() >= 6 ? hoy.getFullYear() : hoy.getFullYear() - 1;

async function liga(id) {
  const [fixtures, standings] = await Promise.all([
    api(`/fixtures?league=${id}&season=${season}&next=20`),
    api(`/standings?league=${id}&season=${season}`)
  ]);
  const tabla = (standings[0]?.league?.standings?.[0]) || [];
  const fuerza = new Map();
  for (const t of tabla) {
    const jugados = Math.max(1, t.all.played || 1);
    const ppp = (t.points || 0) / jugados;                 // puntos por partido
    const dif = ((t.all.goals.for || 0) - (t.all.goals.against || 0)) / jugados;
    const forma = [...(t.form || '')].slice(-5)
      .reduce((s, c) => s + (c === 'W' ? 1 : c === 'D' ? 0.35 : -0.6), 0);
    // Elo aproximado desde clasificación, diferencia de goles y forma reciente.
    fuerza.set(t.team.id, Math.round(1500 + (ppp - 1.35) * 260 + dif * 90 + forma * 12));
  }
  return fixtures.map(f => ({
    local: f.teams.home.name,
    visitante: f.teams.away.name,
    eloLocal: fuerza.get(f.teams.home.id) ?? 1500,
    eloVisitante: fuerza.get(f.teams.away.id) ?? 1500,
    fecha: new Date(f.fixture.date).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' }),
    fechaISO: f.fixture.date,
    ts: f.fixture.timestamp
  })).sort((a, b) => a.ts - b.ts);
}

const [primera, segunda] = await Promise.all([liga(140), liga(141)]);
// Boleto probable: 10 de Primera + 4 de Segunda + Pleno al 15 de Segunda.
// SELAE elige el boleto oficial; en la app se puede editar si difiere.
const partidos = [...primera.slice(0, 10), ...segunda.slice(0, 5)]
  .map((p, i) => ({ local: p.local, visitante: p.visitante, eloLocal: p.eloLocal, eloVisitante: p.eloVisitante, fecha: p.fecha, fechaISO: p.fechaISO, pleno: i === 14 }));
if (partidos.length !== 15) throw new Error('No hay 15 partidos próximos: ' + partidos.length);
// Cierre orientativo: la venta cierra poco antes del primer partido del boleto.
const cierre = partidos.map(p => p.fechaISO).filter(Boolean).sort()[0] || null;
const datos = {
  ejemplo: false,
  jornada: 'Jornada de la semana',
  fuente: 'Datos de API-Football (Primera y Segunda). Boleto probable: confirma en la web oficial que coincide con el boleto de SELAE y edita lo que cambie.',
  actualizado: new Date().toISOString(),
  cierre,
  partidos
};
mkdirSync('data', { recursive: true });
writeFileSync('data/jornada.json', JSON.stringify(datos, null, 1) + '\n');
console.log('data/jornada.json generado con', partidos.length, 'partidos.');
