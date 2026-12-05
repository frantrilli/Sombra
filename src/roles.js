// Catálogo de roles y composición por cantidad de jugadores.
// Cambiá estos datos para balancear sin tocar el motor.

export const ROLES = {
  demonio_mayor: {
    name: 'Demonio Rey', team: 'demonios', img: 'demonio_rey',
    desc: 'Líder de los demonios (solo con 10 jugadores o más). Marca a la víctima junto a los demás demonios; si se acaba el tiempo empatados, decide él. En las noches 3, 6, 9..., cuando el grupo ya eligió, suma en persona una segunda víctima. Si muere, un Demonio Menor ocupa su trono en secreto.',
  },
  demonio_menor: {
    name: 'Demonio Menor', team: 'demonios', img: 'demonio_menor',
    desc: 'Se disfraza entre la gente. Cada noche marca a la víctima junto a los demás demonios: no hay chat, pero ven en vivo a quién marca cada uno, y la víctima queda elegida cuando todos coinciden. Si el Rey cae, podés heredar su trono.',
  },
  acolito: {
    name: 'Acólito Satánico', team: 'demonios', img: 'acolito',
    desc: 'Sabés quién es el Demonio Rey, pero los demonios no te conocen. Los muertos no se dejan engañar: la Médium te ve como malo. El exorcismo no te afecta. Si morís, el pueblo descubre las marcas del pacto en tu piel y sabe que eras un traidor. Ganás con los demonios.',
  },
  vidente: {
    name: 'Vidente Médium', team: 'pueblo', img: 'vidente',
    desc: 'Los muertos te guían. Desde la segunda noche, una noche sí y una no, preguntás por alguien y sus susurros te dicen si es bueno o malo. Ni el Acólito puede engañarlos.',
  },
  sacerdotisa: {
    name: 'Sacerdotisa', team: 'pueblo', img: 'sacerdotisa',
    desc: 'Cada noche protegés a una persona (podés ser vos) de los demonios. No podés repetir a la misma dos noches seguidas.',
  },
  exorcista: {
    name: 'Exorcista', team: 'pueblo', img: 'exorcista',
    desc: 'Una vez por partida, después de la primera víctima, exorcizás a alguien de noche: si es un demonio, muere y se revela quién era. Si no, no pasa nada.',
  },
  cazador: {
    name: 'Cazador', team: 'pueblo', img: 'cazador',
    desc: 'Si el pueblo te ejecuta en la plaza, antes de morir disparás tu ballesta a quien quieras. Tu víctima muere y se revela su rol.',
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
    desc: 'Una vez por partida, de noche, usás tu reloj: si alguien iba a morir esa noche, el tiempo retrocede y se salva. Si morís, el pueblo encuentra tu reloj y una nota que nadie entiende, y descubre quién eras.',
  },
  detective: {
    name: 'Detective', team: 'pueblo', img: 'detective',
    desc: 'Cada noche comparás a dos jugadores con tu lupa: descubrís si son del mismo bando o de bandos distintos, sin saber cuál.',
  },
  medico: {
    name: 'Médico de la Peste', team: 'pueblo', img: 'medico',
    desc: 'La primera noche elegís a tu paciente y lo cuidás toda la partida. Si los demonios lo atacan, tu frasco lo salva de morir una vez y descubrís que no es un demonio. Si tu paciente es un demonio, tu cuidado no sirve, y si la niebla se lo lleva, no podés evitarlo.',
  },
  habitante: {
    name: 'Habitante', team: 'pueblo', img: 'habitante',
    desc: 'No tenés poderes. Observá, deducí, acusá y votá para encontrar a los demonios.',
  },
  misterioso: {
    name: 'Hombre Misterioso', team: 'misterio', img: 'misterioso',
    desc: 'Nadie te conoce y no conocés a nadie. La primera noche elegís una de dos cartas boca abajo: una te convierte en Viajero del Tiempo (pueblo) y la otra en Acólito Satánico (demonios).',
  },
  loco: {
    name: 'Habitante Loco', team: 'pueblo', img: 'habitante_loco',
    desc: 'Creés que sos otro personaje (del pueblo, o el Acólito) y jugás como tal, pero tus poderes no existen: tus acciones no tienen efecto y lo que "descubrís" puede ser mentira. No lo sabés hasta que morís. Ganás con el pueblo.',
  },
};
// Lo que el Habitante Loco puede creer que es (siempre un personaje del pueblo con poder)
// El Acólito solo si hay Demonio Rey en la partida (el Loco cree conocerlo: le muestran uno falso)
export const ROLES_FALSOS = ['vidente', 'sacerdotisa', 'exorcista', 'cazador', 'sepulturero', 'viejo', 'viajero', 'medico', 'detective', 'acolito'];

// Reglas de composición configurables (GDD 8.3 y 9.2)
export const REGLAS = { minJugadoresRey: 10 };

// Composición recomendada para cada cantidad de jugadores (5 a 12).
// Elegida con el modelo de balance para que quede lo más pareja posible.
// Con 7 no hay término medio: 1 demonio es fácil para el pueblo y 2 lo complica.
const AUTO = {
  5: ['demonio_menor', 'vidente', 'sacerdotisa', 'habitante', 'habitante'],
  6: ['demonio_menor', 'vidente', 'sacerdotisa', 'habitante', 'habitante', 'habitante'],
  7: ['demonio_menor', 'demonio_menor', 'vidente', 'sacerdotisa', 'exorcista', 'cazador', 'medico'],
  8: ['demonio_menor', 'demonio_menor', 'vidente', 'sacerdotisa', 'exorcista', 'cazador', 'medico', 'habitante'],
  9: ['demonio_menor', 'demonio_menor', 'vidente', 'sacerdotisa', 'exorcista', 'cazador', 'medico', 'detective', 'habitante'],
  10: ['demonio_mayor', 'demonio_menor', 'vidente', 'sacerdotisa', 'exorcista', 'cazador', 'medico', 'detective', 'habitante', 'habitante'],
  11: ['demonio_mayor', 'demonio_menor', 'acolito', 'vidente', 'sacerdotisa', 'exorcista', 'cazador', 'medico', 'detective', 'habitante', 'habitante'],
  12: ['demonio_mayor', 'demonio_menor', 'acolito', 'vidente', 'sacerdotisa', 'exorcista', 'cazador', 'medico', 'detective', 'viejo', 'habitante', 'habitante'],
};

export function composicionPara(n) {
  return [...(AUTO[n] || AUTO[5])];
}

// ---------- Balance ----------
// Peso de cada rol en la probabilidad de que gane el pueblo (escala logística).
// Pesos estimados con 160.000 partidas simuladas entre bots (reglas GDD v0.5).
// La constante se ajustó para que la composición automática quede cerca de 50 %.
// Vidente Médium: 0,95 → 0,85 al pasar a consultar una noche sí y una no (simulación del 29/11, ve al Acólito como malo).
// Cuando haya estadísticas de partidas reales, conviene recalcular estos números.
export const PESOS = {
  demonio_mayor: -1.651, demonio_menor: -1.456, acolito: -0.192,
  vidente: 0.85, sacerdotisa: 0.465, exorcista: 0.38, cazador: 0.442, sepulturero: 0.304,
  viejo: 0.316, viajero: 0.46, medico: 0.494, detective: 0.306, habitante: 0.292, loco: 0.292,
  misterioso: 0.134, // mitad Viajero, mitad Acólito (simulación del 29/11)
};
const CONSTANTE = -0.41;
// Cuántas copias de cada rol se permiten en una partida
export const MAXIMO = { demonio_mayor: 1, demonio_menor: 4, acolito: 1, vidente: 1, sacerdotisa: 1, exorcista: 1, cazador: 1, sepulturero: 1, viejo: 1, viajero: 1, medico: 1, detective: 1, loco: 0, misterioso: 1, habitante: 12 };
// Personajes en pausa: se ven en el tutorial y en el armado, pero no se pueden elegir todavía
export const EN_PAUSA = { loco: true };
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
  if (cuenta('demonio_mayor') + cuenta('demonio_menor') < 1) return 'Tiene que haber al menos un demonio.';
  if (cuenta('demonio_mayor') && n < REGLAS.minJugadoresRey) return `El Demonio Rey solo se puede incluir con ${REGLAS.minJugadoresRey} jugadores o más.`;
  if (cuenta('acolito') && !cuenta('demonio_mayor')) return 'El Acólito solo tiene sentido si hay un Demonio Rey.';
  if (cuenta('misterioso') && !cuenta('demonio_mayor')) return 'El Hombre Misterioso necesita un Demonio Rey (puede convertirse en Acólito).';
  if (cuenta('misterioso') && (cuenta('viajero') || cuenta('acolito'))) return 'El Hombre Misterioso no puede estar junto al Viajero del Tiempo ni al Acólito.';
  for (const r of Object.keys(MAXIMO)) if (cuenta(r) > MAXIMO[r]) return `Máximo ${MAXIMO[r]} de ${ROLES[r].name}.`;
  if (contarMalos(lista) * 2 >= n) return 'Los demonios tienen que ser menos de la mitad.';
  return null;
}

// Completa (o rehace) la composición buscando el balance pedido, con algo de azar.
// Composición al azar válida (sirve para el selector y para las simulaciones)
export function composicionAleatoria(n, rng = Math.random, base = []) {
  for (let intento = 0; intento < 200; intento++) {
    const c = [...base];
    if (n >= REGLAS.minJugadoresRey && !c.includes('demonio_mayor') && rng() < 0.5) c.push('demonio_mayor');
    const pool = [];
    for (const r of Object.keys(MAXIMO)) {
      if (r === 'demonio_mayor' || r === 'habitante') continue;
      if ((r === 'acolito' || r === 'misterioso') && !c.includes('demonio_mayor')) continue;
      for (let k = c.filter((x) => x === r).length; k < MAXIMO[r]; k++) pool.push(r);
    }
    for (const r of pool.sort(() => rng() - 0.5)) {
      if (c.length >= n) break;
      if (rng() < 0.5) c.push(r);
    }
    if (!c.some((r) => r === 'demonio_mayor' || r === 'demonio_menor')) {
      if (c.length >= n) continue;
      c.push('demonio_menor');
    }
    while (c.length < n) c.push('habitante');
    if (!validarComposicion(c, n)) return c;
  }
  return composicionPara(n);
}

// Completa (o rehace) la composición buscando el balance pedido, con algo de azar.
export function completarAlAzar(base, n, objetivo = 'equilibrado', rng = Math.random) {
  const meta = OBJETIVOS[objetivo] ?? 0.5;
  const inicial = base.length <= n && !validarParcial(base) ? base : [];
  const candidatos = [];
  for (let i = 0; i < 400; i++) {
    const c = composicionAleatoria(n, rng, inicial);
    candidatos.push({ c, d: Math.abs(probabilidadPueblo(c) - meta) });
  }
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
