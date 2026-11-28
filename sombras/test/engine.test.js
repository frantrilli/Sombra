import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearPartida, enviarAccion, resolverNoche, empezarVotacion, votar, resolverVotacion, vistaPara, jugador, vivos } from '../src/engine.js';
import { accionBot, votoBot } from '../src/bots.js';
import { composicionPara, ROLES } from '../src/roles.js';

const jugadores = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'J' + i, isBot: true }));

test('composición tiene el tamaño correcto y siempre un Demonio Mayor', () => {
  for (let n = 5; n <= 12; n++) {
    const c = composicionPara(n);
    assert.equal(c.length, n);
    assert.ok(c.includes('demonio_mayor'));
  }
});

test('la vista de un jugador no filtra roles ajenos', () => {
  const g = crearPartida(jugadores(8));
  const hab = g.players.find((p) => p.roleId === 'habitante' || p.roleId === 'vidente');
  const v = vistaPara(g, hab.id);
  for (const p of v.jugadores) if (p.id !== hab.id) assert.equal(p.conocido, null);
});

test('la Sacerdotisa salva a la víctima', () => {
  const g = crearPartida(jugadores(5), () => 0.1);
  const mayor = g.players.find((p) => p.roleId === 'demonio_mayor');
  const sac = g.players.find((p) => p.roleId === 'sacerdotisa');
  const victima = g.players.find((p) => p.roleId === 'habitante');
  for (const p of g.players) enviarAccion(g, p.id, { skip: true });
  g.nightActions = {};
  assert.ok(enviarAccion(g, mayor.id, { target: victima.id }));
  assert.ok(enviarAccion(g, sac.id, { target: victima.id }));
  const r = resolverNoche(g);
  assert.equal(r.salvado, true);
  assert.ok(victima.alive);
});

test('ejecutar al Demonio Mayor hace ganar al pueblo', () => {
  const g = crearPartida(jugadores(6));
  g.phase = 'day';
  empezarVotacion(g);
  const mayor = g.players.find((p) => p.roleId === 'demonio_mayor');
  for (const p of vivos(g)) votar(g, p.id, p.id === mayor.id ? null : mayor.id);
  resolverVotacion(g);
  assert.equal(g.winner, 'pueblo');
});

test('1000 partidas solo con bots terminan siempre', () => {
  const res = { pueblo: 0, demonios: 0 };
  for (let k = 0; k < 1000; k++) {
    const g = crearPartida(jugadores(5 + (k % 8)));
    let guard = 0;
    while (!g.winner && guard++ < 50) {
      for (const p of vivos(g)) enviarAccion(g, p.id, accionBot(g, p.id) || { skip: true });
      resolverNoche(g);
      if (g.winner) break;
      empezarVotacion(g);
      for (const p of vivos(g)) votar(g, p.id, votoBot(g, p.id));
      resolverVotacion(g);
    }
    assert.ok(g.winner, 'la partida terminó');
    res[g.winner]++;
  }
  console.log('Victorias en 1000 partidas de bots:', res);
});

test('el Médico resucita a un muerto una sola vez', () => {
  const comp = ['demonio_mayor', 'demonio_menor', 'medico', 'vidente', 'habitante', 'habitante'];
  const g = crearPartida(jugadores(6), Math.random, comp);
  const muerto = g.players.find((p) => p.roleId === 'vidente');
  const med = g.players.find((p) => p.roleId === 'medico');
  muerto.alive = false;
  g.round = 2;
  for (const p of vivos(g)) enviarAccion(g, p.id, p.id === med.id ? { target: muerto.id } : { skip: true });
  resolverNoche(g);
  assert.ok(muerto.alive);
  assert.equal(g.usos[med.id], true);
});
