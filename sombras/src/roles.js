// Catálogo de roles y composición por cantidad de jugadores.
// Cambiá estos datos para balancear sin tocar el motor.

export const ROLES = {
  demonio_mayor: {
    name: 'Demonio Mayor', team: 'demonios', img: 'demonio_mayor_1',
    desc: 'Líder de los demonios. Cada noche elige a la víctima junto a los Demonios Menores; si hay empate, decide él. Si muere, gana el pueblo.',
  },
  demonio_menor: {
    name: 'Demonio Menor', team: 'demonios', img: 'demonio_menor',
    desc: 'Se disfraza entre la gente. Cada noche vota la víctima junto al Demonio Mayor.',
  },
  acolito: {
    name: 'Acólito Satánico', team: 'demonios', img: 'acolito',
    desc: 'Sabés quién es el Demonio Mayor, pero los demonios no te conocen. La Vidente te ve como bueno. Ganás con los demonios.',
  },
  vidente: {
    name: 'Vidente Médium', team: 'pueblo', img: 'vidente',
    desc: 'Desde la segunda noche, elegís a alguien y descubrís si es bueno o malo.',
  },
  sacerdotisa: {
    name: 'Sacerdotisa', team: 'pueblo', img: 'sacerdotisa',
    desc: 'Cada noche protegés a una persona (podés ser vos). No podés repetir a la misma dos noches seguidas.',
  },
  cazador: {
    name: 'Cazador Exorcista', team: 'pueblo', img: 'cazador',
    desc: 'Una vez por partida, desde la segunda noche, exorcizás a alguien: si es demonio, muere. Si no, no pasa nada.',
  },
  sepulturero: {
    name: 'Sepulturero', team: 'pueblo', img: 'sepulturero',
    desc: 'Cada vez que alguien muere o es ejecutado, descubrís cuál era su rol.',
  },
  viejo: {
    name: 'Viejo Mendigo', team: 'pueblo', img: 'viejo',
    desc: 'Al comenzar recibís dos nombres: uno es bueno y el otro es malo, pero no sabés cuál.',
  },
  viajero: {
    name: 'Viajero del Tiempo', team: 'pueblo', img: 'viajero',
    desc: 'Una vez por partida, de noche, usás tu reloj: si alguien iba a morir esa noche, el tiempo retrocede y se salva.',
  },
  medico: {
    name: 'Médico de la Peste', team: 'pueblo', img: 'medico',
    desc: 'Una vez por partida, desde la segunda noche, usás tu frasco para devolver la vida a un jugador muerto.',
  },
  habitante: {
    name: 'Habitante', team: 'pueblo', img: 'habitante',
    desc: 'No tenés poderes. Observá, deducí, acusá y votá para encontrar al Demonio Mayor.',
  },
};

// Orden en que se agregan roles a medida que hay más jugadores (5 a 12).
const BASE = ['demonio_mayor', 'vidente', 'sacerdotisa', 'viejo', 'habitante']; // 5
const EXTRA = ['demonio_menor', 'cazador', 'acolito', 'sepulturero', 'viajero', 'demonio_menor', 'habitante']; // 6..12

export function composicionPara(n) {
  return [...BASE, ...EXTRA.slice(0, n - BASE.length)];
}

// ---------- Balance ----------
// Peso de cada rol en la probabilidad de que gane el pueblo (escala logística).
// Pesos estimados con 160.000 partidas simuladas entre bots y composiciones al azar.
// La constante se ajustó para que la composición automática quede cerca de 50 %.
// Cuando haya estadísticas de partidas reales, conviene recalcular estos números.
export const PESOS = {
  demonio_mayor: 0, demonio_menor: -0.874, acolito: -0.374,
  vidente: 0.853, sacerdotisa: 0.492, cazador: 0.451, sepulturero: 0.34,
  viejo: 0.311, viajero: 0.455, medico: 0.467, habitante: 0.323,
};
const CONSTANTE = -1.48;
// Cuántas copias de cada rol se permiten en una partida
export const MAXIMO = { demonio_mayor: 1, demonio_menor: 3, acolito: 1, vidente: 1, sacerdotisa: 1, cazador: 1, sepulturero: 1, viejo: 1, viajero: 1, medico: 1, habitante: 12 };
export const OBJETIVOS = { demonios: 0.35, equilibrado: 0.5, pueblo: 0.65 };

export function probabilidadPueblo(lista) {
  const z = CONSTANTE + lista.reduce((a, r) => a + (PESOS[r] || 0), 0);
  return 1 / (1 + Math.exp(-z));
}

export function etiquetaBalance(p) {
  if (p < 0.4) return 'Favorece a los demonios';
  if (p > 0.6) return 'Favorece al pueblo';
  return 'Equilibrado';
}

export const contarMalos = (lista) => lista.filter((r) => ROLES[r].team === 'demonios').length;

// Devuelve un texto de error o null si la composición se puede jugar con n jugadores.
export function validarComposicion(lista, n) {
  if (lista.length !== n) return `Elegiste ${lista.length} personajes para ${n} jugadores.`;
  const cuenta = (r) => lista.filter((x) => x === r).length;
  if (cuenta('demonio_mayor') !== 1) return 'Tiene que haber exactamente un Demonio Mayor.';
  for (const r of Object.keys(MAXIMO)) if (cuenta(r) > MAXIMO[r]) return `Máximo ${MAXIMO[r]} de ${ROLES[r].name}.`;
  if (contarMalos(lista) * 2 >= n) return 'Los demonios tienen que ser menos de la mitad.';
  return null;
}

// Completa (o rehace) la composición buscando el balance pedido, con algo de azar.
export function completarAlAzar(base, n, objetivo = 'equilibrado', rng = Math.random) {
  const meta = OBJETIVOS[objetivo] ?? 0.5;
  const inicial = base.length <= n && !validarParcial(base) ? base : [];
  const candidatos = [];
  for (let i = 0; i < 400; i++) {
    const c = [...inicial];
    if (!c.includes('demonio_mayor')) c.push('demonio_mayor');
    const pool = [];
    for (const r of Object.keys(MAXIMO)) {
      if (r === 'demonio_mayor' || r === 'habitante') continue;
      for (let k = c.filter((x) => x === r).length; k < MAXIMO[r]; k++) pool.push(r);
    }
    const mezcla = pool.sort(() => rng() - 0.5);
    for (const r of mezcla) {
      if (c.length >= n) break;
      if (rng() < 0.55) c.push(r);
    }
    while (c.length < n) c.push('habitante');
    if (validarComposicion(c, n)) continue;
    candidatos.push({ c, d: Math.abs(probabilidadPueblo(c) - meta) });
  }
  if (!candidatos.length) return composicionPara(n);
  candidatos.sort((a, b) => a.d - b.d);
  return candidatos[Math.floor(rng() * Math.min(5, candidatos.length))].c;
}

function validarParcial(lista) {
  const cuenta = (r) => lista.filter((x) => x === r).length;
  for (const r of Object.keys(MAXIMO)) if (cuenta(r) > MAXIMO[r]) return 'excede';
  return null;
}

export const ordenarComposicion = (lista) => {
  const orden = Object.keys(ROLES);
  return [...lista].sort((a, b) => orden.indexOf(a) - orden.indexOf(b));
};
