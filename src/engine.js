// Motor de reglas: lógica pura, sin red ni interfaz.
// Todo el estado secreto vive acá y en el servidor; los clientes solo reciben vistaPara().
// Reglas según el GDD v0.5 (sección 9, "Reglas confirmadas").

import { ROLES, REGLAS, ROLES_FALSOS, composicionPara } from './roles.js';
import { N } from './narrador.js';

// Reglas configurables. Las marcadas "pendiente" en el GDD quedan como opción.
export const CONFIG = {
  probDesaparecer: 0.4,            // GDD 5.2
  nochesParaRegresar: 3,           // GDD 5.3
  cadaNochesSegundoAtaque: 3,      // GDD 9.2: noches 3, 6, 9...
  sucesorHeredaSegundoAtaque: false, // GDD 9.2: pendiente, desactivado
  victoriaPorParidad: true,
  corrupcionNiebla: 0.5,
  corrupcionHastaQueSalga: true,   // true: se tira con cada uno que vuelve hasta que alguno se corrompa           // con un solo demonio en pie, chance de que el próximo que vuelve de la niebla vuelva demonio (una vez por partida)
  cadaNochesMedium: 2,             // la Médium consulta a los muertos en las noches 2, 4, 6...       // GDD 9.7: decidido por simulación (ver plan): acorta el final sin mover el balance
};

export const MIN_JUGADORES = 5;
export const MAX_JUGADORES = 12;

export const esDemonioReal = (p) => p.roleId === 'demonio_mayor' || p.roleId === 'demonio_menor';
// El personaje que el jugador cree tener: el Habitante Loco ve uno falso hasta que muere
export const rolVisible = (p) => p.rolFalso || p.roleId;
const esLoco = (p) => p.roleId === 'loco';
// Al morir, el Loco se entera de la verdad
const despertarLoco = (p) => { if (esLoco(p)) p.privado.push(`Ahora lo sabés: nunca fuiste ${ROLES[p.rolFalso].name}. Eras el Habitante Loco, y tus poderes nunca existieron.`); };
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
const lo = (p) => (p.genero === 'f' ? 'la' : 'lo');

// evitar: { idJugador: personaje que tuvo en la partida anterior }. Al repetir una partida se reparte
// de modo que nadie repita su personaje (o los menos posibles, si hay muchos iguales, p. ej. Habitantes).
export function crearPartida(jugadores, rng = Math.random, composicion = null, evitar = null) {
  const n = jugadores.length;
  if (n < MIN_JUGADORES || n > MAX_JUGADORES) throw new Error(`Hacen falta entre ${MIN_JUGADORES} y ${MAX_JUGADORES} jugadores`);
  let roles = shuffle(composicion || composicionPara(n), rng);
  if (evitar) {
    const repetidos = (rs) => jugadores.filter((j, i) => evitar[j.id] === rs[i]).length;
    for (let k = 0, mejor = repetidos(roles); k < 400 && mejor > 0; k++) {
      const otro = shuffle(roles, rng), r = repetidos(otro);
      if (r < mejor) { roles = otro; mejor = r; }
    }
  }
  if (roles.length !== n) throw new Error('La cantidad de personajes no coincide con la de jugadores');
  const g = {
    round: 1,
    phase: 'night',
    formaMayor: 1 + Math.floor(rng() * 3), // ya no se usa: el Demonio Rey tiene una sola ilustración (se deja para no alterar las partidas con semilla)
    composicion: [...roles], // la de la partida, para mostrar "En esta partida" (el Loco ve la suya)
    players: jugadores.map((j, i) => ({
      id: j.id, name: j.name, isBot: !!j.isBot, genero: j.genero === 'f' ? 'f' : 'm',
      desaparecido: false, desaparecidoEn: null, causa: null, revelado: false,
      roleId: roles[i], alive: true,
      conocidos: {}, // id -> 'bueno' | 'malo' | roleId conocido
      privado: [],
    })),
    nightActions: {},
    eleccion: {},      // demonios: a quién marca cada uno esta noche (se ven entre ellos, sin chat)
    votes: {},
    lastProtected: null,
    usos: {},
    pacientes: {}, // Médico de la Peste: a quién cuida toda la partida
    huboBaja: false,   // ¿ya hubo una muerte o desaparición? (Exorcista)
    reyId: null,       // Demonio Rey actual (cambia con la sucesión)
    reyOriginalId: null,
    cazadorPendiente: null,
    disparo: undefined,
    publico: [],
    winner: null,
    anuncio: null,
    amanecer: null,
    seq: 0,
  };
  // El Habitante Loco cree ser otro personaje del pueblo, mejor uno que no esté en juego (así nadie lo contradice)
  for (const p of g.players.filter(esLoco)) {
    const posibles = ROLES_FALSOS.filter((r) => r !== 'acolito' || roles.includes('demonio_mayor'));
    const libres = posibles.filter((r) => !roles.includes(r));
    p.rolFalso = pick(libres.length ? libres : posibles.filter((r) => r !== 'acolito'), rng);
  }
  // Hombre Misterioso: dos cartas boca abajo, una de cada bando
  for (const p of g.players.filter((x) => x.roleId === 'misterioso')) {
    p.cartas = shuffle(['viajero', 'acolito'], rng);
    p.privado.push('Sos el Hombre Misterioso. Nadie te conoce y no conocés a nadie. Esta noche elegí una de las dos cartas: una te hace Viajero del Tiempo (pueblo) y la otra Acólito Satánico (demonios).');
  }
  const rey = g.players.find((p) => p.roleId === 'demonio_mayor');
  g.reyId = g.reyOriginalId = rey?.id ?? null;
  // Conocimiento inicial: los demonios se conocen entre sí
  const demonios = g.players.filter(esDemonioReal);
  for (const d of demonios) {
    for (const o of demonios) if (o.id !== d.id) d.conocidos[o.id] = o.roleId;
    if (demonios.length > 1) d.privado.push('Tus compañeros demonios: ' + demonios.filter((o) => o.id !== d.id).map((o) => `${o.name} (${ROLES[o.roleId].name})`).join(', ') + '.');
    if (!rey && d === demonios[0] && demonios.length > 1) { /* sin Rey: empate al azar */ }
  }
  if (rey) rey.privado.push(`Además del ataque colectivo, cada ${CONFIG.cadaNochesSegundoAtaque} noches elegís en persona una segunda víctima.`);
  for (const p of g.players) {
    if (p.roleId === 'acolito' && rey) {
      p.conocidos[rey.id] = 'demonio_mayor';
      p.privado.push(`Tu amo, el Demonio Rey, es ${rey.name}. Él no sabe quién sos.`);
    }
    if (p.rolFalso === 'acolito') {
      // un "amo" inventado: cualquiera que no sea demonio
      const falso = pick(g.players.filter((o) => o.id !== p.id && !esDemonioReal(o)), rng);
      p.conocidos[falso.id] = 'demonio_mayor';
      p.privado.push(`Tu amo, el Demonio Rey, es ${falso.name}. ${falso.genero === 'f' ? 'Ella' : 'Él'} no sabe quién sos.`);
    }
    if (p.rolFalso === 'viejo') {
      // un recuerdo inventado: dos personas cualquiera
      const par = shuffle(g.players.filter((o) => o.id !== p.id), rng).slice(0, 2);
      p.privado.push(`Viste algo aquella noche: entre ${par[0].name} y ${par[1].name}, uno es bueno y el otro es malo.`);
      p.pista = [par[0].id, par[1].id];
    }
    if (p.roleId === 'viejo') {
      const buenos = g.players.filter((o) => o.id !== p.id && !esMalo(o));
      const malos = g.players.filter((o) => esMalo(o));
      const par = shuffle([pick(buenos, rng), pick(malos, rng)], rng);
      p.privado.push(`Viste algo aquella noche: entre ${par[0].name} y ${par[1].name}, uno es bueno y el otro es malo.`);
      p.pista = [par[0].id, par[1].id];
    }
  }
  g.anuncio = N.primeraNoche(rng);
  g.publico.push(g.anuncio);
  g.amanecer = { seq: ++g.seq, tipo: 'noche', texto: g.anuncio, eventos: [] };
  return g;
}

export const vivos = (g) => g.players.filter((p) => p.alive);
export const jugador = (g, id) => g.players.find((p) => p.id === id);
const tieneSegundoAtaque = (g, id) =>
  id === g.reyId && g.round % CONFIG.cadaNochesSegundoAtaque === 0 && (id === g.reyOriginalId || CONFIG.sucesorHeredaSegundoAtaque);

// El Hombre Misterioso da vuelta su carta: desde ahora es ese personaje (solo él lo sabe)
function revelarDestino(g, p, rolId) {
  p.roleId = rolId;
  p.eraMisterioso = true;
  p.destino = { seq: g.seq, rol: rolId };
  p.privado.push(`Diste vuelta la carta: sos ${ROLES[rolId].name}. ${rolId === 'acolito' ? 'Ganás con los demonios.' : 'Ganás con el pueblo.'}`);
  const rey = jugador(g, g.reyId);
  if (rolId === 'acolito' && rey) {
    p.conocidos[rey.id] = 'demonio_mayor';
    p.privado.push(`Tu amo, el Demonio Rey, es ${rey.name}. Él no sabe quién sos.`);
  }
}

// Víctima acordada: todos los demonios vivos marcaron a la misma persona
export function acuerdoDemonios(g) {
  const ds = vivos(g).filter(esDemonioReal);
  if (!ds.length) return null;
  const t = g.eleccion?.[ds[0].id];
  return t && ds.every((d) => g.eleccion[d.id] === t) ? t : null;
}

// Qué puede hacer un jugador en la fase actual
export function accionNocturna(g, id) {
  const p = jugador(g, id);
  if (!p) return null;
  if (g.phase === 'shot') {
    if (id !== g.cazadorPendiente || g.disparo !== undefined) return null;
    return { type: 'shoot', optional: true, prompt: 'Te llevan a la horca. Antes de morir, apuntá: elegí a quién disparar.', targets: vivos(g).map((o) => o.id) };
  }
  if (!p.alive || g.phase !== 'night') return null;
  const otros = vivos(g).filter((o) => o.id !== id).map((o) => o.id);
  switch (rolVisible(p)) {
    case 'demonio_mayor':
    case 'demonio_menor': {
      const blancos = vivos(g).filter((o) => !esDemonioReal(o)).map((o) => o.id);
      const acuerdo = acuerdoDemonios(g);
      // Doble sacrificio: cuando el grupo ya eligió, el Rey suma en persona una segunda víctima
      if (acuerdo) {
        const resto = blancos.filter((b) => b !== acuerdo);
        if (tieneSegundoAtaque(g, id) && resto.length) return { type: 'kill_extra', prompt: `Noche de Doble sacrificio. Ya eligieron a ${jugador(g, acuerdo).name}. Ahora elegí en persona a tu segunda víctima.`, targets: resto };
        return null;
      }
      const solo = vivos(g).filter(esDemonioReal).length === 1;
      return { type: 'kill', marcar: true, prompt: solo ? 'Elegí a la víctima de esta noche.' : 'Marcá a la víctima. Tus compañeros ven tu marca y vos la de ellos: cuando todos marquen a la misma persona, queda elegida.' + (id === g.reyId ? ' Si se acaba el tiempo empatados, decidís vos.' : ''), targets: blancos };
    }
    case 'vidente':
      // Los muertos la guían una noche sí y una no: noches 2, 4, 6...
      if (g.round % CONFIG.cadaNochesMedium !== 0) return { type: 'none', prompt: g.round < CONFIG.cadaNochesMedium ? 'Los muertos todavía no te hablan. Esperá a la segunda noche.' : 'Esta noche los muertos callan. Mañana volverán a guiarte.' };
      return { type: 'inspect', prompt: 'Los muertos te rodean. Elegí por quién preguntarles.', targets: otros };
    case 'sacerdotisa':
      return { type: 'protect', prompt: 'Elegí a quién proteger esta noche.', targets: vivos(g).map((o) => o.id).filter((x) => x !== (esLoco(p) ? p.ultimaProteccion : g.lastProtected)) };
    case 'exorcista':
      if (g.usos[id]) return { type: 'none', prompt: 'Ya usaste tu exorcismo. Vigilá en silencio.' };
      if (!g.huboBaja) return { type: 'none', prompt: 'Tu ritual se despierta cuando la primera víctima caiga. Esperá.' };
      return { type: 'exorcise', optional: true, prompt: 'Podés exorcizar a alguien (una sola vez) o esperar.', targets: otros };
    case 'viajero':
      if (g.usos[id]) return { type: 'none', prompt: 'Tu reloj ya fue usado. Dormí.' };
      return { type: 'rewind', optional: true, prompt: '¿Usás el reloj esta noche? Si alguien muere, el tiempo retrocede y se salva. Solo una vez.' };
    case 'detective':
      return { type: 'compare', cantidad: 2, prompt: 'Elegí a dos jugadores para comparar con tu lupa.', targets: otros };
    case 'medico': {
      if (g.usos[id]) return { type: 'none', prompt: 'Tu frasco ya fue usado. Descansá.' };
      const pac = g.pacientes?.[id] && jugador(g, g.pacientes[id]);
      if (!pac) return { type: 'heal', prompt: 'Elegí a tu paciente: lo vas a cuidar toda la partida. Si los demonios lo atacan, tu frasco lo salva de morir (una sola vez).', targets: otros };
      if (pac.alive) return { type: 'none', prompt: `Velás por ${pac.name}. Si los demonios ${lo(pac)} atacan, tu frasco ${lo(pac)} salva.` };
      return { type: 'none', prompt: pac.desaparecido ? `${pac.name} se perdió en la niebla. Esperás que vuelva.` : `${pac.name} ya no necesita tus cuidados. Descansá.` };
    }
    case 'misterioso':
      return { type: 'destino', prompt: 'Dos cartas boca abajo. Una es el Viajero del Tiempo (pueblo) y la otra el Acólito Satánico (demonios). Elegí una: esa va a ser tu vida.' };
    case 'cazador':
      return { type: 'none', prompt: 'Dormís con la ballesta cargada junto a la cama. Si el pueblo te lleva a la horca, no te vas solo.' };
    default:
      return { type: 'none', prompt: 'La ciudad duerme. Tocá "Listo" para seguir.' };
  }
}

// Vidente (o el Loco que se cree vidente): los muertos contestan en el momento, de noche.
// Solo ella escucha el susurro. El Loco recibe una respuesta inventada.
function consultarVidente(g, v, tId) {
  if (v.susurro?.ronda === g.round) return; // una vez por noche
  const t = jugador(g, tId);
  let tipo;
  if (esLoco(v)) {
    const h = [...(tId + g.round + 'v')].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 11);
    tipo = h % 100 < 35 ? 'malo' : 'bueno';
  } else tipo = !esMalo(t) ? 'bueno' : t.roleId === 'acolito' ? 'traidor' : 'malo'; // el Acólito también es malo: lo llaman traidor
  const malo = tipo !== 'bueno';
  const susurro = { malo: `«Malo... demonio... ${t.genero === 'f' ? 'ella' : 'él'} me mató»`, traidor: '«Malo... está con ellos... traidor»', bueno: '«Bueno... es inocente... protegelo»' }[tipo];
  v.conocidos[t.id] = malo ? 'malo' : 'bueno';
  v.privado.push(`Noche ${g.round}: preguntaste por ${t.name} y los muertos susurraron: ${susurro}. ${t.name} es ${malo ? 'MALO' : 'bueno'}.`);
  v.susurro = { ronda: g.round, tipo, id: t.id };
}

// Detective (o el Loco que se cree detective): el resultado de la lupa se sabe en el momento,
// de noche, apenas compara. Solo él lo ve. El Loco recibe un resultado inventado.
function compararDetective(g, d, xId, yId) {
  if (d.comparaciones?.some((c) => c.ronda === g.round)) return; // una vez por noche
  const [x, y] = [jugador(g, xId), jugador(g, yId)];
  let igual;
  if (esLoco(d)) {
    const h = [...(xId + yId + g.round)].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);
    igual = h % 2 === 0;
  } else igual = esMalo(x) === esMalo(y);
  d.comparaciones = [...(d.comparaciones || []), { x: x.id, y: y.id, igual, ronda: g.round }];
  d.privado.push(`Noche ${g.round}: ${x.name} y ${y.name} son ${igual ? 'del MISMO bando' : 'de bandos DISTINTOS'}.`);
}

export function enviarAccion(g, id, accion) {
  const a = accionNocturna(g, id);
  if (!a) return false;
  if (a.type === 'shoot') {
    if (accion.skip) { g.disparo = null; return true; }
    if (!a.targets.includes(accion.target) || accion.target === id) return false;
    g.disparo = accion.target;
    return true;
  }
  if (a.type === 'destino') {
    const i = accion.carta === 1 ? 1 : 0;
    revelarDestino(g, jugador(g, id), jugador(g, id).cartas[i]);
    return true; // sigue la noche con su personaje nuevo
  }
  if (a.marcar) {
    // marcar (y cambiar de idea) hasta que todos coincidan; recién ahí queda cerrado
    if (!a.targets.includes(accion.target)) return false;
    g.eleccion[id] = accion.target;
    const acuerdo = acuerdoDemonios(g);
    if (acuerdo) for (const d of vivos(g).filter(esDemonioReal)) if (!accionNocturna(g, d.id)) g.nightActions[d.id] = { type: 'kill', target: acuerdo };
    return true;
  }
  if (a.type === 'kill_extra') {
    const acuerdo = acuerdoDemonios(g);
    if (accion.skip) { g.nightActions[id] = { type: 'kill', target: acuerdo }; return true; }
    if (!a.targets.includes(accion.target)) return false;
    g.nightActions[id] = { type: 'kill', target: acuerdo, segunda: accion.target };
    return true;
  }
  if (a.type === 'none' || accion.skip) { g.nightActions[id] = { type: 'none' }; return true; }
  if (a.type === 'rewind') { g.nightActions[id] = { type: accion.use ? 'rewind' : 'none' }; return true; }
  if (a.cantidad === 2) {
    const [x, y] = accion.targets || [];
    if (!x || !y || x === y || !a.targets.includes(x) || !a.targets.includes(y)) return false;
    g.nightActions[id] = a.type === 'kill2' ? { type: 'kill', target: x, segunda: y } : { type: a.type, targets: [x, y] };
    if (a.type === 'compare') compararDetective(g, jugador(g, id), x, y);
    return true;
  }
  if (!a.targets.includes(accion.target)) return false;
  g.nightActions[id] = { type: a.type, target: accion.target };
  if (a.type === 'inspect') consultarVidente(g, jugador(g, id), accion.target);
  return true;
}

export const pendientesNoche = (g) => vivos(g).filter((p) => !g.nightActions[p.id]);

// Sucesión aleatoria del Demonio Rey (GDD 9.3). No se anuncia en público.
function sucesion(g, rng) {
  const rey = jugador(g, g.reyId);
  if (!rey || rey.alive) return;
  const candidatos = vivos(g).filter((p) => p.roleId === 'demonio_menor');
  if (!candidatos.length) { g.reyId = null; return; }
  const nuevo = pick(candidatos, rng);
  g.reyId = nuevo.id;
  nuevo.privado.push(`${rey.name} cayó. La oscuridad te eligió: ahora sos el Demonio Rey y decidís los empates.`);
  for (const d of vivos(g).filter(esDemonioReal)) {
    if (d.id !== nuevo.id) d.privado.push(`${rey.name} cayó. El nuevo Demonio Rey es ${nuevo.name}.`);
  }
}

function desaparecer(g, t, eventos, rng = Math.random) {
  t.alive = false;
  g.huboBaja = true;
  t.desaparecido = true; t.desaparecidoEn = g.round;
  eventos.push({ tipo: 'desaparecido', id: t.id, texto: N.desaparecido(t, rng) });
}

function matarOdesaparecer(g, t, eventos, muertes, rng) {
  if (rng() < CONFIG.probDesaparecer) desaparecer(g, t, eventos, rng);
  else {
    t.alive = false;
    g.huboBaja = true;
    t.causa = 'demonio'; t.revelado = true; muertes.push(t.id);
    despertarLoco(t);
    eventos.push({ tipo: 'muerto', id: t.id, texto: t.roleId === 'acolito' ? N.muertoAcolito(t, rng) : t.roleId === 'viajero' ? N.muertoViajero(t, rng) : esLoco(t) ? N.muertoLoco(t, rng) : N.muerto(t, rng) });
  }
}

export function resolverNoche(g, rng = Math.random) {
  // el Hombre Misterioso que no eligió a tiempo: el destino elige por él
  for (const p of vivos(g).filter((x) => x.roleId === 'misterioso')) revelarDestino(g, p, pick(p.cartas, rng));
  const acts = g.nightActions;
  const byRole = (rid) => vivos(g).filter((p) => p.roleId === rid);
  // 1. Protecciones
  let protegido = null;
  for (const s of byRole('sacerdotisa')) if (acts[s.id]?.type === 'protect') protegido = acts[s.id].target;
  g.lastProtected = protegido;
  let reloj = false;
  for (const v of byRole('viajero')) if (acts[v.id]?.type === 'rewind') { reloj = true; g.usos[v.id] = true; }
  // 2. Información
  for (const v of byRole('vidente')) {
    const a = acts[v.id];
    if (a?.type === 'inspect') consultarVidente(g, v, a.target); // normalmente ya respondieron al preguntar
  }
  for (const d of byRole('detective')) {
    const a = acts[d.id];
    if (a?.type === 'compare') {
      compararDetective(g, d, ...a.targets); // normalmente ya se resolvió al comparar
    }
  }
  // El Habitante Loco "usa" su poder: no pasa nada, y lo que averigua es inventado
  for (const l of vivos(g).filter(esLoco)) {
    const a = acts[l.id];
    if (!a || a.type === 'none') continue;
    if (a.type === 'inspect') consultarVidente(g, l, a.target);
    else if (a.type === 'compare') {
      compararDetective(g, l, ...a.targets);
    } else if (a.type === 'protect') l.ultimaProteccion = a.target;
    else if (a.type === 'heal' && !g.pacientes?.[l.id]) {
      (g.pacientes ||= {})[l.id] = a.target;
      const t = jugador(g, a.target);
      l.privado.push(`Noche ${g.round}: elegiste a ${t.name} como paciente. ${lo(t) === 'la' ? 'La' : 'Lo'} vas a cuidar toda la partida.`);
    } else if (a.type === 'exorcise') {
      g.usos[l.id] = true;
      l.privado.push(`Noche ${g.round}: el ritual sobre ${jugador(g, a.target).name} no tuvo efecto. No sabés nada más.`);
    } else if (a.type === 'rewind') g.usos[l.id] = true;
  }
  // Quienes actúan esta noche, tomados antes de las muertes: el ataque y el
  // exorcismo son simultáneos (GDD 9.6), así que un Exorcista atacado igual completa su ritual.
  const exorcistas = byRole('exorcista');
  const medicos = byRole('medico');
  // El Médico elige a su paciente la primera vez y lo cuida toda la partida
  g.pacientes ||= {};
  for (const m of medicos) {
    const a = acts[m.id];
    if (a?.type === 'heal' && !g.pacientes[m.id]) {
      g.pacientes[m.id] = a.target;
      m.privado.push(`Noche ${g.round}: elegiste a ${jugador(g, a.target).name} como paciente. ${lo(jugador(g, a.target)) === 'la' ? 'La' : 'Lo'} vas a cuidar toda la partida.`);
    }
  }
  // 3. Ataque colectivo (voto secreto; el Rey desempata, sin Rey al azar)
  const votos = {};
  let eleccionRey = null;
  let segunda = null;
  for (const d of vivos(g).filter(esDemonioReal)) {
    // si se acabó el tiempo sin acuerdo, cuenta lo que tenía marcado cada uno
    const a = acts[d.id]?.type === 'kill' ? acts[d.id] : g.eleccion[d.id] ? { type: 'kill', target: g.eleccion[d.id] } : null;
    if (a) {
      votos[a.target] = (votos[a.target] || 0) + 1;
      if (d.id === g.reyId) { eleccionRey = a.target; segunda = a.segunda || null; }
    }
  }
  const max = Math.max(0, ...Object.values(votos));
  const top = Object.keys(votos).filter((k) => votos[k] === max);
  let colectiva = null;
  if (top.length === 1) colectiva = top[0];
  else if (top.length > 1) colectiva = top.includes(eleccionRey) ? eleccionRey : pick(top, rng);
  // Segundo ataque del Rey: distinto de la víctima colectiva, si no, se invalida
  if (segunda === colectiva || !jugador(g, segunda)?.alive) segunda = null;

  const muertes = [];
  const eventos = [];
  let salvados = 0;
  for (const victima of [colectiva, segunda].filter(Boolean)) {
    const t = jugador(g, victima);
    // Si la Sacerdotisa o el reloj ya la salvan, el Médico no gasta su frasco.
    // El frasco no sirve con un demonio, y no puede impedir que la niebla se lleve al paciente.
    const medico = victima !== protegido && !reloj && !esDemonioReal(t) && medicos.find((m) => !g.usos[m.id] && g.pacientes[m.id] === victima);
    if (victima === protegido || reloj) salvados++;
    else if (medico) {
      if (rng() < CONFIG.probDesaparecer) {
        desaparecer(g, t, eventos, rng);
        medico.privado.push(`Noche ${g.round}: los demonios atacaron a ${t.name}, pero la niebla ${lo(t)} envolvió antes de que llegaras. Tu frasco sigue lleno.`);
      } else {
        g.usos[medico.id] = true;
        medico.frascoSalvo = { seq: g.seq + 1, id: t.id }; // brillo verde al amanecer (solo el Médico)
        medico.conocidos[t.id] = 'no_demonio'; // puede ser el Acólito: solo se sabe que no es un demonio
        medico.privado.push(`Noche ${g.round}: los demonios atacaron a ${t.name} y llegaste a tiempo: ${lo(t)} salvaste con tu frasco. ${t.name} no es un demonio. Tu frasco quedó vacío.`);
        salvados++;
      }
    } else matarOdesaparecer(g, t, eventos, muertes, rng);
  }
  // 4. Exorcismo: el demonio exorcizado se revela (decisión del creador)
  for (const c of exorcistas) {
    const a = acts[c.id];
    if (a?.type === 'exorcise') {
      g.usos[c.id] = true;
      const t = jugador(g, a.target);
      if (esDemonioReal(t) && t.alive) {
        t.alive = false; t.causa = 'exorcismo'; t.revelado = true; g.huboBaja = true; muertes.push(t.id);
        eventos.push({ tipo: 'exorcizado', id: t.id, texto: N.exorcizado(t, rng) });
        c.conocidos[t.id] = t.roleId;
        c.privado.push(`Noche ${g.round}: ¡tu exorcismo funcionó! ${t.name} era ${ROLES[t.roleId].name}.`);
      } else {
        c.privado.push(`Noche ${g.round}: el ritual sobre ${t.name} no tuvo efecto. No sabés nada más.`);
      }
    }
  }
  // 5. Sucesión del Rey
  sucesion(g, rng);
  // 6. Regreso de desaparecidos
  const vuelven = [];
  for (const t of g.players) {
    if (t.desaparecido && g.round - t.desaparecidoEn >= CONFIG.nochesParaRegresar) {
      t.desaparecido = false; t.alive = true; t.desaparecidoEn = null;
      t.privado.push(`Noche ${g.round}: volviste de la niebla. No recordás nada de lo que te pasó.`);
      eventos.push({ tipo: 'regreso', id: t.id, texto: N.regreso(t, rng) });
      vuelven.push(t);
    } else if (t.desaparecido && t.desaparecidoEn < g.round) {
      const faltan = nochesParaVolver(g, t);
      t.privado.push(`Noche ${g.round}: seguís perdid${t.genero === 'f' ? 'a' : 'o'} en la niebla. ${faltan === 1 ? 'Falta una sola noche para que vuelvas.' : `Faltan ${faltan} noches para que vuelvas.`}`);
    }
  }
  // si vuelven varios el mismo amanecer, la niebla elige al azar a cuál tienta (sin contar al Acólito, que ya es malo)
  // Con un solo demonio en pie, todos los que vuelven pasan por la prueba de la niebla (la ven solo ellos),
  // salgan limpios o corrompidos, y aunque la corrupción ya haya pasado: así no se filtra nada.
  const prueba = vivos(g).filter(esDemonioReal).length === 1;
  const tentables = shuffle(vuelven.filter((t) => !esMalo(t)), rng);
  if (CONFIG.corrupcionHastaQueSalga) for (const t of tentables) corrupcion(g, t, rng); // de a uno: si uno se corrompe, el resto vuelve limpio
  else if (tentables.length) corrupcion(g, tentables[0], rng);
  if (prueba) for (const t of vuelven) t.regreso = { ronda: g.round, corrompido: t.corrompido === g.round, aliado: t.corrompido === g.round ? t.aliadoNiebla : null };
  if (!eventos.some((e) => ['muerto', 'desaparecido', 'exorcizado'].includes(e.tipo))) {
    eventos.unshift({ tipo: salvados ? 'salvado' : 'tranquila', texto: salvados ? N.salvado(rng) : N.tranquila(rng) });
  } else if (salvados) eventos.push({ tipo: 'salvado', texto: N.salvado(rng) });
  const texto = eventos.map((e) => e.texto).join(' ');
  g.publico.push(texto);
  g.anuncio = texto;
  g.amanecer = { seq: ++g.seq, tipo: 'amanecer', texto, eventos };
  avisarSepulturero(g, muertes, rng);
  g.nightActions = {};
  g.eleccion = {};
  if (!verificarVictoria(g)) { g.phase = 'day'; g.votes = {}; }
  return { muertes, salvados, eventos };
}

function avisarSepulturero(g, muertes, rng = Math.random) {
  // el Loco que se cree Sepulturero "reconoce" a los muertos... y se equivoca
  const enJuego = [...new Set(g.players.map((p) => p.roleId).filter((r) => r !== 'loco'))];
  for (const s of vivos(g).filter((p) => p.rolFalso === 'sepulturero')) {
    for (const id of muertes) {
      const t = jugador(g, id);
      const r = pick(enJuego, rng);
      s.conocidos[t.id] = r;
      s.privado.push(`Enterraste a ${t.name}: era ${ROLES[r].name}.`);
    }
  }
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

function caeLaNoche(g) {
  g.round += 1;
  g.phase = 'night';
  const t = N.noche(g.round, Math.random);
  g.publico.push(t);
  g.amanecer.despues = t;
}

export function resolverVotacion(g, rng = Math.random) {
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
    ejecutado.causa = 'ejecutado';
    g.huboBaja = true; // el Exorcista despierta con la primera muerte, sea cual sea
    if (esDemonioReal(ejecutado)) { ejecutado.revelado = true; texto = N.ejecutadoDemonio(ejecutado, max, rng); }
    // el Acólito tampoco es un demonio, pero al colgarlo descubren las marcas del pacto: se revela como traidor
    else if (ejecutado.roleId === 'acolito') { ejecutado.revelado = true; texto = N.ejecutadoAcolito(ejecutado, max, rng); }
    // el Viajero: al revisarle la ropa aparecen un reloj imposible y una nota que nadie entiende
    // el Habitante Loco: al morir se descubre que sus poderes nunca existieron
    else if (esLoco(ejecutado)) { ejecutado.revelado = true; despertarLoco(ejecutado); texto = N.ejecutadoLoco(ejecutado, max, rng); }
    else if (ejecutado.roleId === 'viajero') { ejecutado.revelado = true; texto = N.ejecutadoViajero(ejecutado, max, rng); }
    else texto = N.ejecutadoInocente(ejecutado, max, rng);
    avisarSepulturero(g, [ejecutado.id], rng);
  } else {
    texto = max === 0 ? N.nadie() : N.empate(rng);
  }
  g.publico.push(`Votos: ${detalle}`);
  g.publico.push(texto);
  g.anuncio = texto;
  g.amanecer = { seq: ++g.seq, tipo: 'veredicto', texto, eventos: ejecutado ? [{ tipo: 'ejecutado', id: ejecutado.id, texto }] : [] };
  g.lastVotes = { ...g.votes };
  g.votes = {};
  // El Cazador ejecutado dispara antes de comprobar la victoria (GDD 9.5)
  if (ejecutado?.roleId === 'cazador' && vivos(g).length > 0) {
    g.phase = 'shot';
    g.cazadorPendiente = ejecutado.id;
    g.disparo = undefined;
    return ejecutado.id;
  }
  sucesion(g, rng);
  if (!verificarVictoria(g)) caeLaNoche(g);
  return ejecutado?.id ?? null;
}

export function resolverDisparo(g, rng = Math.random) {
  if (g.phase !== 'shot') return;
  const cazador = jugador(g, g.cazadorPendiente);
  const t = g.disparo ? jugador(g, g.disparo) : null;
  cazador.revelado = true;
  const eventos = [{ tipo: 'cazador', id: cazador.id }];
  let texto;
  if (t && t.alive) {
    t.alive = false; t.causa = 'disparo'; t.revelado = true; g.huboBaja = true;
    despertarLoco(t);
    eventos.push({ tipo: 'baleado', id: t.id });
    texto = N.disparo(cazador, t, rng);
    avisarSepulturero(g, [t.id], rng);
  } else texto = N.sinDisparo(cazador, rng);
  g.publico.push(texto);
  g.anuncio = texto;
  g.amanecer = { seq: ++g.seq, tipo: 'disparo', texto, eventos: eventos.map((e) => ({ ...e, texto })) };
  g.cazadorPendiente = null;
  g.disparo = undefined;
  sucesion(g, rng);
  if (!verificarVictoria(g)) caeLaNoche(g);
}

// La niebla corrompe: si queda un solo demonio, el primero que vuelve puede volver siendo uno de ellos.
// Se tira una sola vez por partida y nadie se entera, salvo el nuevo demonio y su aliado.
function corrupcion(g, t, rng) {
  if (!CONFIG.corrupcionNiebla || g.corrupcionTirada || esMalo(t)) return;
  const demonios = vivos(g).filter(esDemonioReal);
  if (demonios.length !== 1) return;
  if (!CONFIG.corrupcionHastaQueSalga) g.corrupcionTirada = true;
  if (rng() >= CONFIG.corrupcionNiebla) return;
  g.corrupcionTirada = true;
  const [aliado] = demonios;
  t.roleId = 'demonio_menor'; t.rolFalso = null; t.corrompido = g.round; t.aliadoNiebla = aliado.name;
  t.conocidos[aliado.id] = aliado.roleId;
  aliado.conocidos[t.id] = 'demonio_menor';
  t.privado.push(`Pero algo volvió con vos. La niebla te corrompió: ahora sos un Demonio Menor. Tu aliado es ${aliado.name}. Ganás con los demonios.`);
  aliado.privado.push(`Noche ${g.round}: la niebla te devolvió un aliado. ${t.name} volvió corrompido: ahora es un Demonio Menor.`);
}

// Cuántos amaneceres faltan para que un desaparecido vuelva (de noche cuenta el amanecer de esta noche)
export const nochesParaVolver = (g, t) => t.desaparecidoEn + CONFIG.nochesParaRegresar - g.round + (g.phase === 'night' ? 1 : 0);

export function verificarVictoria(g) {
  const v = vivos(g);
  const demonios = v.filter(esDemonioReal).length;
  const malos = v.filter(esMalo).length;
  const buenos = v.length - malos; // los desaparecidos no cuentan como activos
  if (demonios === 0) g.winner = 'pueblo';
  else if (buenos === 0 || (CONFIG.victoriaPorParidad && malos >= buenos)) g.winner = 'demonios';
  if (g.winner) {
    g.phase = 'end';
    const t = g.winner === 'pueblo' ? N.ganaPueblo() : N.ganaDemonios(buenos);
    g.publico.push(t);
    g.anuncio = t;
    g.amanecer = { seq: ++g.seq, tipo: 'fin', texto: t, eventos: [] };
  }
  return g.winner;
}

export function imagenDe(g, roleId) {
  return ROLES[roleId].img;
}
// Imagen de un muerto revelado: el Acólito muestra las marcas del pacto en su cuerpo
const IMAGEN_MUERTE = { acolito: 'acolito_muerte', viajero: 'viajero_muerte' };
const imagenMuerte = (g, p) => (p.roleId === 'loco' ? (p.rolFalso === 'acolito' ? 'loco_acolito_muerte' : 'habitante_loco') : IMAGEN_MUERTE[p.roleId] || imagenDe(g, p.roleId));
const EVENTOS_MUERTE = new Set(['muerto', 'ejecutado', 'baleado']);

// Vista personalizada: solo lo que este jugador tiene derecho a ver.
export function vistaPara(g, id) {
  const yo = jugador(g, id);
  const fin = g.phase === 'end';
  // el Habitante Loco ve su personaje falso hasta que muere (o termina la partida)
  const miRol = yo && (fin || (yo.revelado && !yo.alive) ? yo.roleId : rolVisible(yo));
  return {
    phase: g.phase,
    round: g.round,
    winner: g.winner,
    anuncio: g.anuncio,
    amanecer: g.amanecer && {
      ...g.amanecer,
      eventos: g.amanecer.eventos.map((e) => {
        const t = e.id && jugador(g, e.id);
        const ver = t && (t.revelado || fin);
        return { ...e, name: t?.name, genero: t?.genero, roleId: ver ? t.roleId : null, creia: ver && t.rolFalso ? t.rolFalso : null, img: ver ? (EVENTOS_MUERTE.has(e.tipo) ? imagenMuerte(g, t) : imagenDe(g, t.roleId)) : null };
      }),
    },
    publico: g.publico.slice(-30),
    cazadorPendiente: g.cazadorPendiente,
    yo: yo && {
      id: yo.id, alive: yo.alive, roleId: miRol, desaparecido: yo.desaparecido, vuelveEn: yo.desaparecido ? nochesParaVolver(g, yo) : null,
      esRey: yo.id === g.reyId && yo.roleId !== 'demonio_mayor',
      role: { ...ROLES[miRol], img: imagenDe(g, miRol) },
      creia: miRol === 'loco' ? yo.rolFalso : null,
      // el Loco no puede ver "Habitante Loco" en la lista: ve su personaje falso en su lugar
      composicion: yo.rolFalso && miRol !== 'loco' && g.composicion ? g.composicion.map((r) => (r === 'loco' ? yo.rolFalso : r)) : null,
      privado: yo.privado,
      pista: yo.pista || null,
      susurro: yo.susurro || null,
      comparaciones: yo.comparaciones || null, // Detective: el resultado de su lupa se anima al amanecer
      destino: yo.destino || null,
      regreso: yo.regreso || null,
      paciente: g.pacientes?.[yo.id] || null,
      frasco: yo.frascoSalvo || null,
    },
    accion: yo && !g.nightActions[id] ? accionNocturna(g, id) : null,
    // los demonios ven en vivo a quién marca cada uno (reemplaza al chat de demonios)
    marcasDemonios: yo && esDemonioReal(yo) && g.phase === 'night' ? { ...g.eleccion } : null,
    accionEnviada: !!(yo && (g.nightActions[id] || (g.phase === 'shot' && g.cazadorPendiente === id && g.disparo !== undefined))),
    miVoto: yo && id in g.votes ? g.votes[id] : undefined,
    votaronCount: Object.keys(g.votes).length,
    ultimosVotos: g.lastVotes || null,
    jugadores: g.players.map((p) => ({
      id: p.id, name: p.name, isBot: p.isBot, alive: p.alive, genero: p.genero,
      estado: p.alive ? 'vivo' : p.desaparecido ? 'desaparecido' : 'muerto', causa: p.alive ? null : p.causa,
      revelado: p.revelado && !p.alive ? p.roleId : null, creia: p.revelado && !p.alive && p.rolFalso ? p.rolFalso : null, imgRevelada: p.revelado && !p.alive ? imagenMuerte(g, p) : null,
      conocido: fin ? p.roleId : (p.id === id ? miRol : yo?.conocidos[p.id] || null),
      img: fin ? imagenDe(g, p.roleId) : null,
      listo: g.phase === 'night' ? !!g.nightActions[p.id] : g.phase === 'vote' ? p.id in g.votes : false,
    })),
  };
}
