import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  crearPartida, enviarAccion, jugador, resolverNoche, empezarVotacion, votar, resolverVotacion, resolverDisparo,
  vistaPara, vivos, CONFIG,
} from '../src/engine.js';
import { accionBot, votoBot } from '../src/bots.js';
import { composicionPara, composicionAleatoria, validarComposicion, REGLAS } from '../src/roles.js';

const jugadores = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'J' + i, isBot: true }));
const rol = (g, r) => g.players.find((p) => p.roleId === r);
const nocheCon = (g, acciones) => {
  for (const p of vivos(g)) enviarAccion(g, p.id, acciones[p.id] || { skip: true });
  return resolverNoche(g, () => 0.99); // 0.99: la víctima muere (no desaparece)
};
const ejecutar = (g, objetivo) => {
  g.phase = 'day'; empezarVotacion(g);
  for (const p of vivos(g)) votar(g, p.id, p.id === objetivo ? null : objetivo);
  return resolverVotacion(g);
};
const tipoAccion = (g, id) => { g.phase = 'night'; g.nightActions = {}; return vistaPara(g, id).accion.type; };
const accionActual = (g, id) => vistaPara(g, id).accion?.type;

test('composición automática y aleatoria válidas para 5 a 12 jugadores', () => {
  for (let n = 5; n <= 12; n++) {
    assert.equal(validarComposicion(composicionPara(n), n), null, `n=${n}`);
    for (let k = 0; k < 50; k++) assert.equal(validarComposicion(composicionAleatoria(n), n), null);
  }
});

test('el Demonio Rey no entra por debajo de 10 jugadores', () => {
  const c9 = ['demonio_mayor', 'demonio_menor', 'vidente', 'sacerdotisa', 'habitante', 'habitante', 'habitante', 'habitante', 'habitante'];
  assert.ok(validarComposicion(c9, 9));
  assert.equal(validarComposicion([...c9, 'habitante'], 10), null);
  assert.ok(validarComposicion(['acolito', 'demonio_menor', 'vidente', 'habitante', 'habitante', 'habitante'], 6), 'Acólito sin Rey no vale');
  for (let k = 0; k < 200; k++) assert.ok(!composicionAleatoria(9).includes('demonio_mayor'));
  assert.ok(Array.from({ length: 200 }, () => composicionAleatoria(10)).some((c) => c.includes('demonio_mayor')));
  assert.equal(REGLAS.minJugadoresRey, 10);
});

test('la vista de un jugador no filtra roles ajenos', () => {
  const g = crearPartida(jugadores(8));
  const hab = g.players.find((p) => p.roleId === 'habitante' || p.roleId === 'vidente');
  for (const p of vistaPara(g, hab.id).jugadores) if (p.id !== hab.id) assert.equal(p.conocido, null);
});

test('la Sacerdotisa salva a la víctima', () => {
  const g = crearPartida(jugadores(5), Math.random, ['demonio_menor', 'sacerdotisa', 'vidente', 'habitante', 'habitante']);
  const v = rol(g, 'habitante');
  nocheCon(g, { [rol(g, 'demonio_menor').id]: { target: v.id }, [rol(g, 'sacerdotisa').id]: { target: v.id } });
  assert.ok(v.alive);
});

test('Doble sacrificio: en las noches 3, 6 y 9 el Rey suma una segunda víctima después del acuerdo', () => {
  const comp = ['demonio_mayor', 'demonio_menor', 'sacerdotisa', 'vidente', ...Array(6).fill('habitante')];
  const g = crearPartida(jugadores(10), Math.random, comp);
  const rey = rol(g, 'demonio_mayor'), menor = rol(g, 'demonio_menor');
  const [a, b] = g.players.filter((p) => p.roleId === 'habitante');
  for (const r of [1, 2, 4, 5, 7, 3, 6, 9]) { g.round = r; assert.equal(tipoAccion(g, rey.id), 'kill', `noche ${r}: primero se marca en grupo`); }
  g.round = 3;
  enviarAccion(g, rey.id, { target: a.id });
  enviarAccion(g, menor.id, { target: a.id });
  assert.equal(accionActual(g, menor.id), undefined, 'el Menor ya terminó');
  assert.equal(accionActual(g, rey.id), 'kill_extra', 'ahora el Rey elige su segunda víctima');
  assert.equal(enviarAccion(g, rey.id, { target: a.id }), false, 'no puede repetir víctima');
  g.round = 4;
  assert.equal(accionActual(g, rey.id), undefined, 'fuera del Doble sacrificio, el acuerdo cierra la noche del Rey');
  g.round = 3;
  nocheCon(g, { [rey.id]: { target: b.id }, [rol(g, 'sacerdotisa').id]: { target: a.id } });
  assert.ok(a.alive, 'la Sacerdotisa protege a una');
  assert.ok(!b.alive, 'la otra víctima cae');
});

test('los demonios marcan a la vista, pueden cambiar y cierran cuando coinciden', () => {
  const comp = ['demonio_menor', 'demonio_menor', 'vidente', 'habitante', 'habitante', 'habitante', 'habitante', 'habitante'];
  const g = crearPartida(jugadores(8), Math.random, comp);
  const [d1, d2] = g.players.filter((p) => p.roleId === 'demonio_menor');
  const [a, b] = g.players.filter((p) => p.roleId === 'habitante');
  enviarAccion(g, d1.id, { target: a.id });
  assert.deepEqual(vistaPara(g, d2.id).marcasDemonios, { [d1.id]: a.id }, 'el compañero ve la marca');
  assert.equal(vistaPara(g, a.id).marcasDemonios, null, 'el pueblo no ve nada');
  enviarAccion(g, d2.id, { target: b.id });
  assert.ok(!g.nightActions[d1.id] && !g.nightActions[d2.id], 'sin acuerdo sigue abierto');
  enviarAccion(g, d1.id, { target: b.id });
  assert.equal(g.nightActions[d1.id]?.target, b.id, 'coinciden: queda elegida');
  assert.equal(g.nightActions[d2.id]?.target, b.id);
});

test('si se acaba el tiempo sin acuerdo, gana la marca más votada (o el desempate)', () => {
  const comp = ['demonio_menor', 'demonio_menor', 'vidente', 'habitante', 'habitante', 'habitante', 'habitante', 'habitante'];
  const g = crearPartida(jugadores(8), Math.random, comp);
  const [d1, d2] = g.players.filter((p) => p.roleId === 'demonio_menor');
  const [a, b] = g.players.filter((p) => p.roleId === 'habitante');
  enviarAccion(g, d1.id, { target: a.id });
  enviarAccion(g, d2.id, { target: b.id });
  resolverNoche(g, () => 0.99);
  assert.equal([a, b].filter((p) => !p.alive).length, 1, 'muere exactamente una de las dos marcadas');
});

test('sucesión: si muere el Rey, un Demonio Menor lo reemplaza sin segundo ataque', () => {
  const comp = ['demonio_mayor', 'demonio_menor', 'vidente', ...Array(7).fill('habitante')];
  const g = crearPartida(jugadores(10), Math.random, comp);
  const rey = rol(g, 'demonio_mayor');
  const menor = rol(g, 'demonio_menor');
  ejecutar(g, rey.id);
  assert.equal(g.winner, null);
  assert.equal(g.reyId, menor.id);
  assert.match(menor.privado.at(-1), /Demonio Rey/);
  g.round = 3;
  assert.equal(tipoAccion(g, menor.id), 'kill', 'el sucesor no hereda el Doble sacrificio');
  assert.equal(CONFIG.sucesorHeredaSegundoAtaque, false);
});

test('el pueblo gana cuando no queda ningún demonio', () => {
  const g = crearPartida(jugadores(6), Math.random, ['demonio_menor', 'vidente', 'sacerdotisa', 'habitante', 'habitante', 'habitante']);
  ejecutar(g, rol(g, 'demonio_menor').id);
  assert.equal(g.winner, 'pueblo');
});

test('exorcismo: solo después de la primera baja, un uso, el demonio se revela', () => {
  const comp = ['demonio_menor', 'demonio_menor', 'exorcista', 'vidente', 'habitante', 'habitante', 'habitante'];
  const g = crearPartida(jugadores(7), Math.random, comp);
  const ex = rol(g, 'exorcista');
  assert.equal(tipoAccion(g, ex.id), 'none', 'todavía no hubo bajas');
  g.huboBaja = true;
  tipoAccion(g, ex.id);
  const d1 = rol(g, 'demonio_menor');
  nocheCon(g, { [ex.id]: { target: d1.id } });
  assert.ok(!d1.alive);
  assert.equal(d1.revelado, true);
  assert.equal(vistaPara(g, ex.id).jugadores.find((p) => p.id === d1.id).revelado, 'demonio_menor');
  assert.equal(tipoAccion(g, ex.id), 'none', 'un solo uso');
});

test('el Cazador ejecutado dispara: su víctima muere y se revela, sin cadena', () => {
  const comp = ['demonio_menor', 'demonio_menor', 'cazador', 'vidente', 'habitante', 'habitante', 'habitante'];
  const g = crearPartida(jugadores(7), Math.random, comp);
  const caz = rol(g, 'cazador');
  const d = rol(g, 'demonio_menor');
  ejecutar(g, caz.id);
  assert.equal(g.phase, 'shot');
  assert.equal(vistaPara(g, caz.id).accion.type, 'shoot');
  assert.ok(enviarAccion(g, caz.id, { target: d.id }));
  resolverDisparo(g);
  assert.ok(!d.alive);
  assert.equal(d.revelado, true);
  assert.equal(caz.revelado, true);
  assert.equal(g.phase, 'night');
});

test('el disparo del Cazador se resuelve antes de la victoria', () => {
  const g = crearPartida(jugadores(5), Math.random, ['demonio_menor', 'cazador', 'vidente', 'habitante', 'habitante']);
  const caz = rol(g, 'cazador');
  ejecutar(g, caz.id);
  assert.equal(g.winner, null);
  enviarAccion(g, caz.id, { target: rol(g, 'demonio_menor').id });
  resolverDisparo(g);
  assert.equal(g.winner, 'pueblo');
});

test('el Médico salva a su paciente si lo atacan, una sola vez', () => {
  const g = crearPartida(jugadores(6), Math.random, ['demonio_menor', 'demonio_menor', 'medico', 'vidente', 'habitante', 'habitante']);
  const v = rol(g, 'vidente');
  const med = rol(g, 'medico');
  const acc = { [med.id]: { target: v.id } };
  for (const d of g.players.filter((p) => p.roleId === 'demonio_menor')) acc[d.id] = { target: v.id };
  nocheCon(g, acc);
  assert.ok(v.alive);
  assert.equal(g.usos[med.id], true);
  assert.match(med.privado.at(-1), /no es un demonio/);
});

test('el Detective compara a dos jugadores', () => {
  const g = crearPartida(jugadores(6), Math.random, ['demonio_menor', 'demonio_menor', 'detective', 'vidente', 'habitante', 'habitante']);
  const det = rol(g, 'detective');
  nocheCon(g, { [det.id]: { targets: [rol(g, 'demonio_menor').id, rol(g, 'vidente').id] } });
  assert.match(det.privado.at(-1), /DISTINTOS/);
});

test('ejecutar a un inocente no revela su rol; empate no ejecuta', () => {
  const g = crearPartida(jugadores(7), Math.random, ['demonio_menor', 'vidente', 'sacerdotisa', 'habitante', 'habitante', 'habitante', 'habitante']);
  const inocente = rol(g, 'vidente');
  ejecutar(g, inocente.id);
  assert.equal(inocente.revelado, false);
  const [a, b] = vivos(g);
  g.phase = 'day'; empezarVotacion(g);
  vivos(g).forEach((p, i) => votar(g, p.id, i % 2 ? a.id : b.id)); // 6 vivos: 3 a 3
  assert.equal(resolverVotacion(g), null);
  assert.equal(vivos(g).length, 6);
});

test('1000 partidas de bots terminan siempre', () => {
  for (let k = 0; k < 1000; k++) {
    const n = 5 + (k % 8);
    const g = crearPartida(jugadores(n), Math.random, composicionAleatoria(n));
    let guard = 0;
    while (!g.winner && guard++ < 60) {
      for (const p of vivos(g)) enviarAccion(g, p.id, accionBot(g, p.id) || { skip: true });
      resolverNoche(g);
      if (g.winner) break;
      empezarVotacion(g);
      for (const p of vivos(g)) votar(g, p.id, votoBot(g, p.id));
      resolverVotacion(g);
      if (g.phase === 'shot') { enviarAccion(g, g.cazadorPendiente, accionBot(g, g.cazadorPendiente) || { skip: true }); resolverDisparo(g); }
    }
    assert.ok(g.winner, 'la partida terminó');
  }
});

test('si la Sacerdotisa ya protege, el Médico no gasta su frasco', () => {
  const g = crearPartida(jugadores(6), Math.random, ['demonio_menor', 'sacerdotisa', 'medico', 'vidente', 'habitante', 'habitante']);
  const v = rol(g, 'vidente');
  const med = rol(g, 'medico');
  nocheCon(g, { [rol(g, 'demonio_menor').id]: { target: v.id }, [rol(g, 'sacerdotisa').id]: { target: v.id }, [med.id]: { target: v.id } });
  assert.ok(v.alive);
  assert.ok(!g.usos[med.id]);
});

test('el Exorcista atacado esa misma noche igual completa su ritual', () => {
  const g = crearPartida(jugadores(7), Math.random, ['demonio_menor', 'demonio_menor', 'exorcista', 'vidente', 'habitante', 'habitante', 'habitante']);
  const ex = rol(g, 'exorcista');
  g.huboBaja = true;
  const [d1, d2] = g.players.filter((p) => p.roleId === 'demonio_menor');
  nocheCon(g, { [ex.id]: { target: d1.id }, [d1.id]: { target: ex.id }, [d2.id]: { target: ex.id } });
  assert.ok(!ex.alive);
  assert.ok(!d1.alive, 'el demonio exorcizado cae igual');
});

test('la Médium consulta a los muertos una noche sí y una no, y el Acólito no la engaña', () => {
  const comp = ['demonio_mayor', 'demonio_menor', 'acolito', 'vidente', ...Array(6).fill('habitante')];
  const g = crearPartida(jugadores(10), Math.random, comp);
  const v = rol(g, 'vidente');
  assert.equal(tipoAccion(g, v.id), 'none', 'noche 1: todavía no');
  g.round = 2;
  assert.equal(tipoAccion(g, v.id), 'inspect', 'noche 2: pregunta');
  g.round = 3;
  assert.equal(tipoAccion(g, v.id), 'none', 'noche 3: los muertos callan');
  g.round = 4;
  tipoAccion(g, v.id);
  const aco = rol(g, 'acolito');
  nocheCon(g, { [v.id]: { target: aco.id } });
  assert.equal(v.conocidos[aco.id], 'malo');
  assert.equal(v.susurro.tipo, 'traidor');
  assert.equal(v.susurro.ronda, 4, 'el susurro se escucha esa misma noche, al preguntar');
  assert.equal(v.susurro.id, aco.id);
  assert.match(v.privado.at(-1), /traidor/);
  assert.equal(vistaPara(g, v.id).yo.susurro.tipo, 'traidor');
  assert.equal(vistaPara(g, aco.id).yo.susurro, null, 'nadie más escucha a los muertos');
});

test('el Médico elige un paciente fijo: lo cuida noches después, no salva a un demonio ni frena la niebla', () => {
  const comp = ['demonio_menor', 'demonio_menor', 'medico', 'vidente', 'habitante', 'habitante', 'habitante'];
  // noche 1: elige a la Vidente; nadie la ataca
  let g = crearPartida(jugadores(7), Math.random, comp);
  let med = rol(g, 'medico'), v = rol(g, 'vidente');
  const demonios = (gg) => gg.players.filter((p) => p.roleId === 'demonio_menor');
  const hab = g.players.find((p) => p.roleId === 'habitante');
  const a1 = { [med.id]: { target: v.id } };
  for (const d of demonios(g)) a1[d.id] = { target: hab.id };
  nocheCon(g, a1);
  assert.equal(g.pacientes[med.id], v.id);
  assert.equal(tipoAccion(g, med.id), 'none', 'ya no vuelve a elegir');
  // noche 2: atacan a la Vidente y el frasco la salva sin que el Médico haga nada
  g.round = 2;
  const a2 = {};
  for (const d of demonios(g)) a2[d.id] = { target: v.id };
  nocheCon(g, a2);
  assert.ok(v.alive);
  assert.equal(g.usos[med.id], true);
  // si el paciente es un demonio, el cuidado no sirve
  g = crearPartida(jugadores(7), Math.random, comp);
  med = rol(g, 'medico');
  const [d1, d2] = demonios(g);
  const otro = g.players.find((p) => p.roleId === 'habitante');
  nocheCon(g, { [med.id]: { target: d1.id }, [d1.id]: { target: otro.id }, [d2.id]: { target: otro.id } });
  assert.equal(g.pacientes[med.id], d1.id);
  assert.ok(!otro.alive, 'el frasco solo cuida al paciente');
  assert.ok(!g.usos[med.id], 'con un demonio de paciente, el frasco nunca se usa');
  // si la niebla se lo lleva, el Médico no puede evitarlo y conserva el frasco
  g = crearPartida(jugadores(7), Math.random, comp);
  med = rol(g, 'medico'); v = rol(g, 'vidente');
  const a3 = { [med.id]: { target: v.id } };
  for (const d of demonios(g)) a3[d.id] = { target: v.id };
  for (const p of vivos(g)) enviarAccion(g, p.id, a3[p.id] || { skip: true });
  resolverNoche(g, () => 0.01);
  assert.ok(v.desaparecido);
  assert.ok(!g.usos[med.id]);
});

test('si el Médico salva al Acólito, lo ve como "no demonio" y no como bueno', () => {
  const comp = ['demonio_mayor', 'demonio_menor', 'acolito', 'medico', 'vidente', 'sacerdotisa', 'habitante', 'habitante', 'habitante', 'habitante'];
  const g = crearPartida(jugadores(10), Math.random, comp);
  const med = rol(g, 'medico'), aco = rol(g, 'acolito');
  const acc = { [med.id]: { target: aco.id }, [rol(g, 'demonio_mayor').id]: { target: aco.id }, [rol(g, 'demonio_menor').id]: { target: aco.id } };
  nocheCon(g, acc);
  assert.ok(aco.alive);
  assert.equal(med.conocidos[aco.id], 'no_demonio');
  assert.equal(vistaPara(g, med.id).jugadores.find((p) => p.id === aco.id).conocido, 'no_demonio');
});

test('el susurro de la Médium usa el género del demonio', () => {
  const comp = ['demonio_menor', 'vidente', 'sacerdotisa', 'habitante', 'habitante'];
  const js = jugadores(5).map((j, i) => ({ ...j, genero: 'f' }));
  const g = crearPartida(js, Math.random, comp);
  g.round = 2;
  const v = rol(g, 'vidente'), d = rol(g, 'demonio_menor');
  nocheCon(g, { [v.id]: { target: d.id } });
  assert.match(v.privado.at(-1), /ella me mató/);
});

test('el Acólito ejecutado se revela como traidor, con la imagen de las marcas', () => {
  const comp = ['demonio_mayor', 'demonio_menor', 'acolito', 'vidente', 'sacerdotisa', 'habitante', 'habitante', 'habitante', 'habitante', 'habitante'];
  const g = crearPartida(jugadores(10), Math.random, comp);
  const aco = rol(g, 'acolito');
  ejecutar(g, aco.id);
  assert.ok(!aco.alive && aco.revelado);
  assert.match(g.anuncio, /Acólito Satánico/);
  const otro = vivos(g)[0].id;
  const v = vistaPara(g, otro);
  assert.equal(v.jugadores.find((p) => p.id === aco.id).revelado, 'acolito');
  assert.equal(v.jugadores.find((p) => p.id === aco.id).imgRevelada, 'acolito_muerte');
  assert.equal(v.amanecer.eventos[0].img, 'acolito_muerte');
});

test('el Viajero ejecutado se revela: reloj, nota y nadie lo conocía', () => {
  const comp = ['demonio_menor', 'demonio_menor', 'viajero', 'vidente', 'sacerdotisa', 'habitante', 'habitante', 'habitante'];
  const g = crearPartida(jugadores(8), Math.random, comp);
  const via = rol(g, 'viajero');
  ejecutar(g, via.id);
  assert.ok(!via.alive && via.revelado);
  assert.match(g.anuncio, /Viajero del Tiempo/);
  const v = vistaPara(g, vivos(g)[0].id);
  assert.equal(v.jugadores.find((p) => p.id === via.id).imgRevelada, 'viajero_muerte');
  assert.equal(v.amanecer.eventos[0].img, 'viajero_muerte');
});

test('el Habitante Loco cree ser otro personaje, su poder no hace nada y se revela al morir', () => {
  const comp = ['demonio_menor', 'loco', 'vidente', 'habitante', 'habitante'];
  const g = crearPartida(jugadores(5), Math.random, comp);
  const loco = rol(g, 'loco'), d = rol(g, 'demonio_menor'), v = rol(g, 'habitante');
  assert.ok(loco.rolFalso && loco.rolFalso !== 'vidente', 'elige un personaje que no está en juego');
  loco.rolFalso = 'sacerdotisa';
  // se ve como Sacerdotisa
  const mia = vistaPara(g, loco.id);
  assert.equal(mia.yo.roleId, 'sacerdotisa');
  assert.equal(mia.accion.type, 'protect');
  assert.equal(mia.jugadores.find((p) => p.id === loco.id).conocido, 'sacerdotisa');
  // "protege" a la víctima, pero muere igual
  nocheCon(g, { [loco.id]: { target: v.id }, [d.id]: { target: v.id } });
  assert.ok(!v.alive, 'la protección del Loco no tiene efecto');
  // al ejecutarlo se revela, con lo que creía ser
  ejecutar(g, loco.id);
  assert.ok(!loco.alive && loco.revelado);
  assert.match(g.anuncio, /Habitante Loco/);
  const otra = vistaPara(g, d.id);
  assert.equal(otra.jugadores.find((p) => p.id === loco.id).revelado, 'loco');
  assert.equal(otra.jugadores.find((p) => p.id === loco.id).creia, 'sacerdotisa');
  assert.equal(otra.amanecer.eventos[0].creia, 'sacerdotisa');
  assert.equal(vistaPara(g, loco.id).yo.roleId, 'loco', 'muerto, ya sabe la verdad');
  assert.match(loco.privado.at(-1), /Habitante Loco/);
});

test('Hombre Misterioso: elige una carta, se vuelve Viajero o Acólito y, si es Acólito, ve al Rey', () => {
  const comp = ['demonio_mayor', 'demonio_menor', 'misterioso', 'vidente', 'sacerdotisa', 'habitante', 'habitante', 'habitante', 'habitante', 'habitante'];
  for (const carta of [0, 1]) {
    const g = crearPartida(jugadores(10), Math.random, comp);
    const m = rol(g, 'misterioso'), rey = rol(g, 'demonio_mayor');
    const otro = rol(g, 'vidente');
    assert.equal(vistaPara(g, m.id).accion.type, 'destino');
    assert.equal(vistaPara(g, otro.id).jugadores.find((p) => p.id === m.id).conocido, null, 'nadie sabe nada');
    const esperado = m.cartas[carta];
    enviarAccion(g, m.id, { carta });
    assert.equal(m.roleId, esperado);
    assert.equal(vistaPara(g, m.id).yo.destino.rol, esperado);
    if (esperado === 'acolito') assert.equal(m.conocidos[rey.id], 'demonio_mayor', 'el Acólito ve al Rey');
    else assert.equal(vistaPara(g, m.id).accion.type, 'rewind', 'el Viajero ya puede usar su reloj');
  }
  assert.match(validarComposicion([...comp.slice(0, 9), 'viajero'], 10) || '', /Viajero/);
});

test('Hombre Misterioso que no elige a tiempo: el destino elige por él', () => {
  const comp = ['demonio_mayor', 'demonio_menor', 'misterioso', 'vidente', 'sacerdotisa', 'habitante', 'habitante', 'habitante', 'habitante', 'habitante'];
  const g = crearPartida(jugadores(10), Math.random, comp);
  const m = rol(g, 'misterioso');
  resolverNoche(g, () => 0.99);
  assert.ok(['viajero', 'acolito'].includes(m.roleId));
});

test('el Loco que se cree Acólito ve un Rey falso, no ve al Loco en la lista y al morir muestra marcas de tinta', () => {
  const comp = ['demonio_mayor', 'demonio_menor', 'loco', 'vidente', 'sacerdotisa', 'exorcista', 'cazador', 'sepulturero', 'viejo', 'medico'];
  let g, loco;
  for (let i = 0; i < 300 && loco?.rolFalso !== 'acolito'; i++) { g = crearPartida(jugadores(10), Math.random, comp); loco = rol(g, 'loco'); }
  assert.equal(loco.rolFalso, 'acolito');
  const [amo] = Object.entries(loco.conocidos).filter(([, v]) => v === 'demonio_mayor');
  assert.ok(amo && jugador(g, amo[0]).roleId !== 'demonio_mayor' && jugador(g, amo[0]).roleId !== 'demonio_menor', 'su "Rey" es un inocente');
  const v = vistaPara(g, loco.id);
  assert.equal(v.yo.roleId, 'acolito');
  assert.ok(v.yo.composicion.includes('acolito') && !v.yo.composicion.includes('loco'), 'no ve al Loco en la lista');
  assert.equal(vistaPara(g, rol(g, 'vidente').id).yo.composicion, null);
  ejecutar(g, loco.id);
  assert.match(g.anuncio, /tinta/);
  assert.equal(vistaPara(g, rol(g, 'vidente').id).jugadores.find((p) => p.id === loco.id).imgRevelada, 'loco_acolito_muerte');
});

test('sin Demonio Rey, el Loco nunca se cree Acólito', () => {
  const comp = ['demonio_menor', 'loco', 'vidente', 'sacerdotisa', 'exorcista', 'cazador', 'sepulturero', 'viejo', 'medico', 'detective'];
  for (let i = 0; i < 200; i++) assert.notEqual(rol(crearPartida(jugadores(10), Math.random, comp), 'loco').rolFalso, 'acolito');
});

test('la Médium y el Detective saben el resultado apenas actúan, todavía de noche', () => {
  const comp = ['demonio_mayor', 'demonio_menor', 'vidente', 'detective', ...Array(6).fill('habitante')];
  const g = crearPartida(jugadores(10), Math.random, comp);
  g.round = 2;
  const v = rol(g, 'vidente'), d = rol(g, 'detective'), dem = rol(g, 'demonio_menor'), hab = rol(g, 'habitante');
  accionActual(g, v.id); accionActual(g, d.id);
  assert.ok(enviarAccion(g, v.id, { target: dem.id }));
  assert.equal(g.phase, 'night');
  assert.equal(v.conocidos[dem.id], 'malo');
  assert.equal(vistaPara(g, v.id).yo.susurro.tipo, 'malo');
  assert.ok(enviarAccion(g, d.id, { targets: [dem.id, hab.id] }));
  assert.deepEqual(vistaPara(g, d.id).yo.comparaciones.at(-1), { x: dem.id, y: hab.id, igual: false, ronda: 2 });
  const notas = d.privado.length;
  resolverNoche(g, Math.random);
  assert.equal(d.privado.filter((t) => /bandos DISTINTOS/.test(t)).length, 1, 'no se repite al amanecer');
  assert.ok(d.privado.length >= notas);
});

test('Repetir partida: nadie repite su personaje si se puede', () => {
  const jugadores = Array.from({ length: 12 }, (_, i) => ({ id: 'p' + i, name: 'J' + i }));
  for (let vuelta = 0; vuelta < 50; vuelta++) {
    const a = crearPartida(jugadores);
    const antes = Object.fromEntries(a.players.map((p) => [p.id, p.roleId]));
    const b = crearPartida(jugadores, Math.random, a.composicion, antes);
    assert.equal(b.players.filter((p) => antes[p.id] === p.roleId).length, 0);
    assert.deepEqual([...b.composicion].sort(), [...a.composicion].sort());
  }
});

test('Niebla: el desaparecido ve cuántas noches le faltan para volver', () => {
  const jugadores = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, name: 'J' + i }));
  const g = crearPartida(jugadores);
  const t = g.players.find((p) => p.roleId !== 'demonio_mayor' && p.roleId !== 'demonio_menor');
  // desaparece en la noche 1: a la mañana le faltan 3 noches, la noche 4 es la última
  Object.assign(t, { alive: false, desaparecido: true, desaparecidoEn: 1 });
  g.phase = 'day';
  assert.equal(vistaPara(g, t.id).yo.vuelveEn, 3);
  g.round = 2; g.phase = 'night';
  assert.equal(vistaPara(g, t.id).yo.vuelveEn, 3);
  g.phase = 'day';
  assert.equal(vistaPara(g, t.id).yo.vuelveEn, 2);
  g.round = 4; g.phase = 'night';
  assert.equal(vistaPara(g, t.id).yo.vuelveEn, 1);
});

test('Niebla: con un solo demonio, el que vuelve puede volver corrompido (una vez)', () => {
  const jugadores = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, name: 'J' + i }));
  for (const [tiro, espera] of [[0.1, true], [0.9, false]]) {
    const g = crearPartida(jugadores);
    const dem = g.players.filter((p) => p.roleId === 'demonio_mayor' || p.roleId === 'demonio_menor');
    dem.slice(1).forEach((d) => { d.alive = false; });
    const t = g.players.find((p) => p.alive && !dem.includes(p) && p.roleId !== 'acolito');
    Object.assign(t, { alive: false, desaparecido: true, desaparecidoEn: 1 });
    g.round = 4;
    for (const p of vivos(g)) g.nightActions[p.id] = { type: 'none' };
    resolverNoche(g, () => tiro);
    assert.equal(t.alive, true);
    assert.equal(t.roleId === 'demonio_menor', espera);
    assert.equal(!!g.corrupcionTirada, espera); // si no salió, la niebla sigue tentando al próximo que vuelva
    if (espera) assert.equal(dem[0].conocidos[t.id], 'demonio_menor');
    assert.equal(t.regreso?.ronda, 4); // vio la prueba de la niebla, salga como salga
    assert.equal(t.regreso.corrompido, espera);
  }
});
