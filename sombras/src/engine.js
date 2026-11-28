// Motor de reglas: lógica pura, sin red ni interfaz.
// Todo el estado secreto vive acá y en el servidor; los clientes solo reciben viewFor().

import { ROLES, composicionPara } from './roles.js';

export const MIN_JUGADORES = 5;
export const MAX_JUGADORES = 12;

const esDemonioReal = (p) => p.roleId === 'demonio_mayor' || p.roleId === 'demonio_menor';
const esMalo = (p) => ROLES[p.roleId].team === 'demonios';

function shuffle(arr, rng) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];

export function crearPartida(jugadores, rng = Math.random, composicion = null) {
  const n = jugadores.length;
  if (n < MIN_JUGADORES || n > MAX_JUGADORES) throw new Error(`Hacen falta entre ${MIN_JUGADORES} y ${MAX_JUGADORES} jugadores`);
  const roles = shuffle(composicion || composicionPara(n), rng);
  if (roles.length !== n) throw new Error('La cantidad de personajes no coincide con la de jugadores');
  const g = {
    round: 1,
    phase: 'night',
    formaMayor: 1 + Math.floor(rng() * 3), // una de las 3 ilustraciones del Demonio Mayor
    players: jugadores.map((j, i) => ({
      id: j.id, name: j.name, isBot: !!j.isBot,
      roleId: roles[i], alive: true,
      conocidos: {}, // id -> 'bueno' | 'malo' | roleId conocido
      privado: [],
    })),
    nightActions: {},
    votes: {},
    lastProtected: null,
    usos: {}, // id -> true si ya usó su habilidad única
    publico: [],
    winner: null,
    anuncio: null,
  };
  // Conocimiento inicial
  const demonios = g.players.filter(esDemonioReal);
  const mayor = g.players.find((p) => p.roleId === 'demonio_mayor');
  for (const d of demonios) {
    for (const o of demonios) if (o.id !== d.id) d.conocidos[o.id] = o.roleId;
    if (demonios.length > 1) d.privado.push('Tus compañeros demonios: ' + demonios.filter((o) => o.id !== d.id).map((o) => `${o.name} (${ROLES[o.roleId].name})`).join(', ') + '.');
  }
  for (const p of g.players) {
    if (p.roleId === 'acolito' && mayor) {
      p.conocidos[mayor.id] = 'demonio_mayor';
      p.privado.push(`Tu amo, el Demonio Mayor, es ${mayor.name}. Él no sabe quién sos.`);
    }
    if (p.roleId === 'viejo') {
      const buenos = g.players.filter((o) => o.id !== p.id && !esMalo(o));
      const malos = g.players.filter((o) => esMalo(o));
      const a = pick(buenos, rng), b = pick(malos, rng);
      const par = shuffle([a, b], rng);
      p.privado.push(`Viste algo aquella noche: entre ${par[0].name} y ${par[1].name}, uno es bueno y el otro es malo.`);
      p.pista = [par[0].id, par[1].id];
    }
  }
  g.publico.push('Cae la primera noche sobre la ciudad.');
  return g;
}

export const vivos = (g) => g.players.filter((p) => p.alive);
export const jugador = (g, id) => g.players.find((p) => p.id === id);

// Qué puede hacer un jugador esta noche
export function accionNocturna(g, id) {
  const p = jugador(g, id);
  if (!p || !p.alive || g.phase !== 'night') return null;
  const otros = vivos(g).filter((o) => o.id !== id).map((o) => o.id);
  switch (p.roleId) {
    case 'demonio_mayor':
    case 'demonio_menor':
      return { type: 'kill', prompt: 'Elegí a la víctima de esta noche.', targets: vivos(g).filter((o) => !esDemonioReal(o)).map((o) => o.id) };
    case 'vidente':
      if (g.round < 2) return { type: 'none', prompt: 'Tus visiones despiertan a partir de la segunda noche. Descansá.' };
      return { type: 'inspect', prompt: 'Elegí a quién mirar con tu don.', targets: otros };
    case 'sacerdotisa':
      return { type: 'protect', prompt: 'Elegí a quién proteger esta noche.', targets: vivos(g).map((o) => o.id).filter((x) => x !== g.lastProtected) };
    case 'cazador':
      if (g.usos[id]) return { type: 'none', prompt: 'Ya usaste tu exorcismo. Vigilá en silencio.' };
      if (g.round < 2) return { type: 'none', prompt: 'Tu cacería empieza la segunda noche.' };
      return { type: 'exorcise', optional: true, prompt: 'Podés exorcizar a alguien (una sola vez) o esperar.', targets: otros };
    case 'viajero':
      if (g.usos[id]) return { type: 'none', prompt: 'Tu reloj ya fue usado. Dormí.' };
      return { type: 'rewind', optional: true, prompt: '¿Usás el reloj esta noche? Si alguien muere, el tiempo retrocede y se salva. Solo una vez.' };
    case 'medico': {
      const muertos = g.players.filter((o) => !o.alive).map((o) => o.id);
      if (g.usos[id]) return { type: 'none', prompt: 'Tu frasco ya está vacío. Descansá.' };
      if (g.round < 2 || !muertos.length) return { type: 'none', prompt: 'Todavía no hay a quién curar. Descansá.' };
      return { type: 'revive', optional: true, prompt: 'Podés devolverle la vida a un muerto (una sola vez) o guardar el frasco.', targets: muertos };
    }
    default:
      return { type: 'none', prompt: 'La ciudad duerme. Tocá "Listo" para seguir.' };
  }
}

export function enviarAccion(g, id, accion) {
  const a = accionNocturna(g, id);
  if (!a) return false;
  if (a.type === 'none' || accion.skip) { g.nightActions[id] = { type: 'none' }; return true; }
  if (a.type === 'rewind') { g.nightActions[id] = { type: accion.use ? 'rewind' : 'none' }; return true; }
  if (!a.targets.includes(accion.target)) return false;
  g.nightActions[id] = { type: a.type, target: accion.target };
  return true;
}

export const pendientesNoche = (g) => vivos(g).filter((p) => !g.nightActions[p.id]);

export function resolverNoche(g, rng = Math.random) {
  const acts = g.nightActions;
  const byRole = (rid) => vivos(g).filter((p) => p.roleId === rid);
  // 1. Protecciones
  let protegido = null;
  for (const s of byRole('sacerdotisa')) if (acts[s.id]?.type === 'protect') protegido = acts[s.id].target;
  g.lastProtected = protegido;
  let reloj = false;
  for (const v of byRole('viajero')) if (acts[v.id]?.type === 'rewind') { reloj = true; g.usos[v.id] = true; }
  // 2. Investigación
  for (const v of byRole('vidente')) {
    const a = acts[v.id];
    if (a?.type === 'inspect') {
      const t = jugador(g, a.target);
      const malo = esDemonioReal(t); // el Acólito se ve como bueno
      v.conocidos[t.id] = malo ? 'malo' : 'bueno';
      v.privado.push(`Noche ${g.round}: tu visión dice que ${t.name} es ${malo ? 'MALO' : 'bueno'}.`);
    }
  }
  // 3. Ataque demoníaco (el Demonio Mayor desempata)
  const votos = {};
  let elegidoMayor = null;
  for (const d of vivos(g).filter(esDemonioReal)) {
    const a = acts[d.id];
    if (a?.type === 'kill') {
      votos[a.target] = (votos[a.target] || 0) + 1;
      if (d.roleId === 'demonio_mayor') elegidoMayor = a.target;
    }
  }
  let victima = null;
  const max = Math.max(0, ...Object.values(votos));
  const top = Object.keys(votos).filter((k) => votos[k] === max);
  if (top.length === 1) victima = top[0];
  else if (top.length > 1) victima = top.includes(elegidoMayor) ? elegidoMayor : pick(top, rng);
  const muertes = [];
  let salvado = false;
  if (victima) {
    if (victima === protegido || reloj) salvado = true;
    else muertes.push(victima);
  }
  // 4. Exorcismo
  for (const c of byRole('cazador')) {
    const a = acts[c.id];
    if (a?.type === 'exorcise') {
      g.usos[c.id] = true;
      const t = jugador(g, a.target);
      if (esDemonioReal(t)) {
        if (!muertes.includes(t.id)) muertes.push(t.id);
        c.privado.push(`Noche ${g.round}: ¡tu exorcismo sobre ${t.name} funcionó! Era un demonio.`);
      } else {
        c.privado.push(`Noche ${g.round}: exorcizaste a ${t.name}, pero no pasó nada. No era un demonio.`);
      }
    }
  }
  for (const id of muertes) jugador(g, id).alive = false;
  // 5. Resurrección (solo a quien ya estaba muerto antes de esta noche)
  const resucitados = [];
  for (const m of byRole('medico')) {
    const a = acts[m.id];
    if (a?.type === 'revive') {
      g.usos[m.id] = true;
      const t = jugador(g, a.target);
      if (!t.alive && !muertes.includes(t.id)) { t.alive = true; resucitados.push(t.name); }
    }
  }
  const nombres = muertes.map((id) => jugador(g, id).name);
  let texto;
  if (nombres.length) texto = `Amanece. ${nombres.join(' y ')} ${nombres.length > 1 ? 'aparecieron' : 'apareció'} sin vida.`;
  else if (salvado) texto = 'Amanece. Hubo un ataque, pero alguien fue salvado a tiempo.';
  else texto = 'Amanece. La noche fue tranquila.';
  if (resucitados.length) texto += ` Y un milagro: ${resucitados.join(' y ')} volvió de la tumba.`;
  g.publico.push(texto);
  g.anuncio = texto;
  avisarSepulturero(g, muertes);
  g.nightActions = {};
  if (!verificarVictoria(g)) { g.phase = 'day'; g.votes = {}; }
  return { muertes, salvado };
}

function avisarSepulturero(g, muertes) {
  for (const s of vivos(g).filter((p) => p.roleId === 'sepulturero')) {
    for (const id of muertes) {
      const t = jugador(g, id);
      s.conocidos[t.id] = t.roleId;
      s.privado.push(`Enterraste a ${t.name}: era ${ROLES[t.roleId].name}.`);
    }
  }
}

export function empezarVotacion(g) {
  if (g.phase === 'day') { g.phase = 'vote'; g.votes = {}; }
}

export function votar(g, id, target) {
  const p = jugador(g, id);
  if (g.phase !== 'vote' || !p?.alive) return false;
  if (target !== null && !(jugador(g, target)?.alive)) return false;
  g.votes[id] = target; // null = abstenerse
  return true;
}

export const pendientesVoto = (g) => vivos(g).filter((p) => !(p.id in g.votes));

export function resolverVotacion(g) {
  const cuenta = {};
  for (const t of Object.values(g.votes)) if (t) cuenta[t] = (cuenta[t] || 0) + 1;
  const max = Math.max(0, ...Object.values(cuenta));
  const top = Object.keys(cuenta).filter((k) => cuenta[k] === max);
  const detalle = vivos(g).map((p) => `${p.name} → ${g.votes[p.id] ? jugador(g, g.votes[p.id]).name : 'nadie'}`).join(' · ');
  let texto;
  let ejecutado = null;
  if (top.length === 1 && max > 0) {
    ejecutado = jugador(g, top[0]);
    ejecutado.alive = false;
    texto = `El pueblo decidió: ${ejecutado.name} fue ejecutado (${max} votos). Su carta se lleva el secreto a la tumba.`;
    avisarSepulturero(g, [ejecutado.id]);
  } else {
    texto = max === 0 ? 'Nadie fue votado. Nadie es ejecutado hoy.' : 'Empate. Nadie es ejecutado hoy.';
  }
  g.publico.push(`Votos: ${detalle}`);
  g.publico.push(texto);
  g.anuncio = texto;
  g.lastVotes = { ...g.votes };
  g.votes = {};
  if (!verificarVictoria(g)) {
    g.round += 1;
    g.phase = 'night';
    g.publico.push(`Cae la noche ${g.round}.`);
  }
  return ejecutado?.id ?? null;
}

export function verificarVictoria(g) {
  const mayor = g.players.find((p) => p.roleId === 'demonio_mayor');
  const v = vivos(g);
  const malos = v.filter(esMalo).length;
  const buenos = v.length - malos;
  if (mayor && !mayor.alive) g.winner = 'pueblo';
  else if (malos >= buenos) g.winner = 'demonios';
  if (g.winner) {
    g.phase = 'end';
    const t = g.winner === 'pueblo' ? '¡El Demonio Mayor cayó! Gana el pueblo.' : 'La oscuridad se apoderó de la ciudad. Ganan los demonios.';
    g.publico.push(t);
    g.anuncio = t;
  }
  return g.winner;
}

export function imagenDe(g, roleId) {
  return roleId === 'demonio_mayor' ? `demonio_mayor_${g.formaMayor}` : ROLES[roleId].img;
}

// Vista personalizada: solo lo que este jugador tiene derecho a ver.
export function vistaPara(g, id) {
  const yo = jugador(g, id);
  const fin = g.phase === 'end';
  return {
    phase: g.phase,
    round: g.round,
    winner: g.winner,
    anuncio: g.anuncio,
    publico: g.publico.slice(-30),
    yo: yo && {
      id: yo.id, alive: yo.alive, roleId: yo.roleId,
      role: { ...ROLES[yo.roleId], img: imagenDe(g, yo.roleId) },
      privado: yo.privado,
      pista: yo.pista || null,
    },
    accion: yo && !g.nightActions[id] ? accionNocturna(g, id) : null,
    accionEnviada: !!(yo && g.nightActions[id]),
    miVoto: yo && id in g.votes ? g.votes[id] : undefined,
    votaronCount: Object.keys(g.votes).length,
    ultimosVotos: g.lastVotes || null,
    jugadores: g.players.map((p) => ({
      id: p.id, name: p.name, isBot: p.isBot, alive: p.alive,
      conocido: fin ? p.roleId : (p.id === id ? p.roleId : yo?.conocidos[p.id] || null),
      img: fin ? imagenDe(g, p.roleId) : null,
      listo: g.phase === 'night' ? !!g.nightActions[p.id] : g.phase === 'vote' ? p.id in g.votes : false,
    })),
  };
}
