// Bots (CPU): eligen acciones y votos con lo que saben, igual que un jugador.
import { ROLES } from './roles.js';
import { accionNocturna, jugador, vivos } from './engine.js';

const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];
const esMaloBot = (p) => ROLES[p.roleId].team === 'demonios';

// Bando conocido de alguien: por lo que sabe el bot o porque su rol se reveló en público.
function bandoConocido(g, bot, id) {
  if (id === bot.id) return ROLES[bot.roleId].team === 'demonios' ? 'malo' : 'bueno';
  const v = bot.conocidos[id];
  if (v === 'bueno' || v === 'malo') return v;
  if (ROLES[v]) return ROLES[v].team === 'demonios' ? 'malo' : 'bueno';
  const p = jugador(g, id);
  if (p?.revelado) return ROLES[p.roleId].team === 'demonios' ? 'malo' : 'bueno';
  return null;
}

// El Detective deduce con sus comparaciones: si conoce el bando de uno, sabe el del otro.
function deducirDetective(g, bot) {
  let cambio = true;
  while (cambio) {
    cambio = false;
    for (const { x, y, igual } of bot.comparaciones || []) {
      for (const [a, b] of [[x, y], [y, x]]) {
        const ba = bandoConocido(g, bot, a);
        if (ba && !bandoConocido(g, bot, b)) {
          bot.conocidos[b] = igual ? ba : ba === 'bueno' ? 'malo' : 'bueno';
          cambio = true;
        }
      }
    }
  }
}

function sospechosos(g, bot) {
  if (bot.comparaciones) deducirDetective(g, bot);
  return Object.entries(bot.conocidos)
    .filter(([id, v]) => (v === 'malo' || v === 'demonio_mayor' || v === 'demonio_menor') && jugador(g, id)?.alive)
    .map(([id]) => id);
}
function confiables(g, bot) {
  return Object.entries(bot.conocidos).filter(([, v]) => v === 'bueno' || (ROLES[v] && ROLES[v].team === 'pueblo')).map(([id]) => id);
}

export function accionBot(g, id, rng = Math.random) {
  const bot = jugador(g, id);
  const a = accionNocturna(g, id);
  if (!a) return null;
  if (a.type === 'none') return { skip: true };
  // el reloj: más probable en las noches de Doble sacrificio, que todos conocen
  if (a.type === 'rewind') return { use: g.round >= 2 && rng() < (g.round % 3 === 0 ? 0.7 : 0.3) };
  if (a.type === 'shoot') {
    const sos = sospechosos(g, bot).filter((t) => a.targets.includes(t) && t !== id);
    if (sos.length) return { target: sos[0] };
    const pista = (bot.pista || []).filter((t) => a.targets.includes(t));
    if (pista.length) return { target: pick(pista, rng) };
    return { target: pick(a.targets.filter((t) => t !== id), rng) };
  }
  if (a.type === 'kill_extra') return { target: pick(a.targets, rng) };
  if (a.type === 'destino') return { carta: rng() < 0.5 ? 0 : 1 };
  if (a.type === 'kill') {
    // las marcas de los compañeros se ven: el bot se suma a la de un humano, si no a la de otro compañero
    const marcas = Object.entries(g.eleccion || {}).filter(([pid, t]) => pid !== id && a.targets.includes(t));
    const humana = marcas.find(([pid]) => !jugador(g, pid)?.isBot);
    if (humana) return { target: humana[1] };
    const mia = g.eleccion?.[id];
    if (mia && a.targets.includes(mia) && !marcas.length) return { target: mia };
    if (marcas.length) return { target: marcas[0][1] };
    return { target: pick(a.targets, rng) };
  }
  if (a.type === 'compare') {
    // comparar a alguien de bando conocido con alguien desconocido rinde más
    deducirDetective(g, bot);
    const conocidos = a.targets.filter((t) => bandoConocido(g, bot, t));
    const desconocidos = a.targets.filter((t) => !bandoConocido(g, bot, t));
    if (conocidos.length && desconocidos.length) return { targets: [pick(conocidos, rng), pick(desconocidos, rng)] };
    const x = pick(a.targets, rng);
    return { targets: [x, pick(a.targets.filter((t) => t !== x), rng)] };
  }
  if (a.type === 'inspect') {
    const sinMirar = a.targets.filter((t) => !bot.conocidos[t]);
    return { target: pick(sinMirar.length ? sinMirar : a.targets, rng) };
  }
  if (a.type === 'protect') {
    const conf = confiables(g, bot).filter((t) => a.targets.includes(t));
    return { target: conf.length && rng() < 0.5 ? pick(conf, rng) : pick(a.targets, rng) };
  }
  if (a.type === 'heal') {
    const conf = confiables(g, bot).filter((t) => a.targets.includes(t));
    return { target: conf.length && rng() < 0.5 ? pick(conf, rng) : pick(a.targets, rng) };
  }
  if (a.type === 'exorcise') {
    const sos = sospechosos(g, bot).filter((t) => a.targets.includes(t));
    if (sos.length) return { target: sos[0] };
    if (bot.pista && rng() < 0.4) {
      const opciones = bot.pista.filter((t) => a.targets.includes(t));
      if (opciones.length) return { target: pick(opciones, rng) };
    }
    if (g.round >= 2 && rng() < 0.5) return { target: pick(a.targets.filter((t) => !confiables(g, bot).includes(t)), rng) || pick(a.targets, rng) };
    return { skip: true };
  }
  return { skip: true };
}

export function votoBot(g, id, acusaciones = {}, rng = Math.random) {
  const bot = jugador(g, id);
  const otros = vivos(g).filter((p) => p.id !== id);
  if (esMaloBot(bot)) {
    const demonios = Object.keys(bot.conocidos);
    const buenos = otros.filter((p) => !demonios.includes(p.id) && p.roleId !== 'demonio_mayor');
    // seguir la acusación más popular si no es un aliado
    const top = Object.entries(acusaciones).sort((a, b) => b[1] - a[1]).find(([t]) => buenos.some((p) => p.id === t));
    if (top && rng() < 0.6) return top[0];
    return buenos.length ? pick(buenos, rng).id : null;
  }
  const sos = sospechosos(g, bot);
  if (sos.length) return sos[0];
  const conf = confiables(g, bot);
  const candidatos = otros.filter((p) => !conf.includes(p.id));
  const top = Object.entries(acusaciones).sort((a, b) => b[1] - a[1]).find(([t]) => candidatos.some((p) => p.id === t));
  if (top && rng() < 0.75) return top[0];
  if (rng() < 0.15) return null;
  return candidatos.length ? pick(candidatos, rng).id : null;
}

// Frase para el chat de día. Devuelve {texto, acusa} o null.
export function charlaBot(g, id, rng = Math.random) {
  const bot = jugador(g, id);
  if (!bot.alive) return null;
  const otros = vivos(g).filter((p) => p.id !== id);
  const nombre = (pid) => jugador(g, pid).name;
  if (!esMaloBot(bot)) {
    const sos = sospechosos(g, bot);
    if (sos.length) return { texto: pick([`Estoy segur${bot.genero === 'f' ? 'a' : 'o'}: ${nombre(sos[0])} es uno de ellos.`, `${nombre(sos[0])}... vi la oscuridad en sus ojos. Votemos por ahí.`], rng), acusa: sos[0], fuerte: true };
    if (bot.pista && rng() < 0.5) {
      const [a, b] = bot.pista.filter((t) => jugador(g, t).alive);
      if (a && b) return { texto: `Esa noche vi algo raro entre ${nombre(a)} y ${nombre(b)}. Uno de los dos esconde algo.`, acusa: null };
    }
  }
  if (rng() < 0.35) return { texto: pick(['Yo estuve en casa toda la noche, lo juro.', 'No votemos apurados, que nos dividen.', 'Esta ciudad ya no es la misma...', 'Escuché pasos en el callejón anoche.', 'Alguien está mintiendo acá.'], rng), acusa: null };
  const aliados = Object.keys(bot.conocidos);
  const blancos = otros.filter((p) => !aliados.includes(p.id));
  if (!blancos.length) return null;
  const t = pick(blancos, rng);
  return { texto: pick([`${t.name} está demasiado callad${t.genero === 'f' ? 'a' : 'o'}. No me cierra.`, `Sospecho de ${t.name}.`, `¿Y ${t.name}? Nadie habla de ${t.name}.`], rng), acusa: t.id };
}
