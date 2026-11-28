// Bots (CPU): eligen acciones y votos con lo que saben, igual que un jugador.
import { ROLES } from './roles.js';
import { accionNocturna, jugador, vivos } from './engine.js';

const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];
const esMaloBot = (p) => ROLES[p.roleId].team === 'demonios';

function sospechosos(g, bot) {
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
  if (a.type === 'rewind') return { use: g.round >= 2 && rng() < 0.35 };
  if (a.type === 'kill') {
    // seguir al compañero que ya eligió, si lo hay
    const yaElegido = Object.entries(g.nightActions).find(([pid, act]) => act.type === 'kill' && pid !== id);
    if (yaElegido && rng() < 0.8) return { target: yaElegido[1].target };
    return { target: pick(a.targets, rng) };
  }
  if (a.type === 'inspect') {
    const sinMirar = a.targets.filter((t) => !bot.conocidos[t]);
    return { target: pick(sinMirar.length ? sinMirar : a.targets, rng) };
  }
  if (a.type === 'protect') {
    const conf = confiables(g, bot).filter((t) => a.targets.includes(t));
    return { target: conf.length && rng() < 0.5 ? pick(conf, rng) : pick(a.targets, rng) };
  }
  if (a.type === 'revive') {
    const conf = confiables(g, bot).filter((t) => a.targets.includes(t));
    if (conf.length) return { target: conf[0] };
    return rng() < 0.5 ? { target: pick(a.targets, rng) } : { skip: true };
  }
  if (a.type === 'exorcise') {
    const sos = sospechosos(g, bot).filter((t) => a.targets.includes(t));
    if (sos.length) return { target: sos[0] };
    if (bot.pista && rng() < 0.4) {
      const opciones = bot.pista.filter((t) => a.targets.includes(t));
      if (opciones.length) return { target: pick(opciones, rng) };
    }
    if (g.round >= 3 && rng() < 0.3) return { target: pick(a.targets.filter((t) => !confiables(g, bot).includes(t)), rng) || pick(a.targets, rng) };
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
    if (sos.length) return { texto: pick([`Estoy segura: ${nombre(sos[0])} es uno de ellos.`, `${nombre(sos[0])}... vi la oscuridad en sus ojos. Votemos por ahí.`], rng), acusa: sos[0], fuerte: true };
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
  return { texto: pick([`${t.name} está demasiado callado/a. No me cierra.`, `Sospecho de ${t.name}.`, `¿Y ${t.name}? Nadie habla de ${t.name}.`], rng), acusa: t.id };
}
