// Servidor: salas online, temporizadores y bots. Es la autoridad: los secretos nunca salen de acá
// salvo lo que vistaPara() permite a cada jugador.
import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  crearPartida, enviarAccion, pendientesNoche, resolverNoche, empezarVotacion, votar,
  pendientesVoto, resolverVotacion, resolverDisparo, vistaPara, jugador, vivos, MIN_JUGADORES, MAX_JUGADORES,
  accionNocturna, esDemonioReal,
} from './src/engine.js';
import { ROLES, MAXIMO, EN_PAUSA, OBJETIVOS, probabilidadPueblo, etiquetaBalance, validarComposicion, completarAlAzar, ordenarComposicion } from './src/roles.js';
import { accionBot, votoBot, charlaBot } from './src/bots.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.static(path.join(__dirname, 'public')));
// El catálogo de personajes también lo usa el navegador (fichas y tutorial). No tiene secretos.
app.get('/src/roles.js', (req, res) => res.type('text/javascript').sendFile(path.join(__dirname, 'src', 'roles.js')));
app.get('/salud', (req, res) => res.send('ok')); // para que el hosting sepa que el servidor está vivo
const http = createServer(app);
const io = new Server(http);

const TIEMPOS = { night: 45, day: 150, vote: 40, shot: 25 }; // segundos
const NOMBRES_BOT = ['Edmund', 'Lucinda', 'Ambrose', 'Cordelia', 'Silas', 'Beatrix', 'Thaddeus', 'Ophelia', 'Barnaby', 'Mildred', 'Cornelius', 'Agatha'];
const BOTS_F = new Set(['Lucinda', 'Cordelia', 'Beatrix', 'Ophelia', 'Mildred', 'Agatha']);

// Un humano que se desconecta (pantalla bloqueada, cambio de app) conserva su lugar un rato.
// Pasada la gracia, su sombra (un bot) juega por él hasta que vuelva.
const GRACIA_MS = (+globalThis.process?.env?.GRACIA_S || 90) * 1000;
const ESPERA_MS = (+globalThis.process?.env?.ESPERA_S || 60) * 1000; // máximo que la partida espera a los que miran desde afuera
const LECTURA = 12; // segundos extra para leer el anuncio al empezar una fase

const rooms = new Map();
const rand = () => Math.random();

function nuevoCodigo() {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c;
  do c = Array.from({ length: 4 }, () => letras[Math.floor(Math.random() * letras.length)]).join('');
  while (rooms.has(c));
  return c;
}

const limpiar = (s, max) => String(s ?? '').replace(/[<>]/g, '').trim().slice(0, max);

function canalesDe(room, pid) {
  const g = room.game;
  if (!g) return ['todos'];
  const p = jugador(g, pid);
  if (!p) return ['todos'];
  const c = ['todos'];
  // los demonios ya no tienen chat: se coordinan viendo las marcas de cada uno sobre las sillas
  // los desaparecidos no están entre los muertos: no ven ni escriben en el Más allá
  if ((!p.alive && !p.desaparecido) || g.phase === 'end') c.push('muertos');
  return c;
}

// Mantiene la composición de personajes al día con la cantidad de jugadores
function sincronizar(room) {
  if (room.game) return;
  const n = room.players.length;
  if (room.auto && n >= MIN_JUGADORES && room.composicion.length !== n) room.composicion = completarAlAzar([], n, room.objetivo);
}

function infoComposicion(room) {
  const c = room.game ? room.composicionJugada : room.composicion;
  const p = probabilidadPueblo(c);
  return {
    lista: ordenarComposicion(c),
    pueblo: Math.round(p * 100),
    etiqueta: etiquetaBalance(p),
    error: room.game ? null : (room.players.length < MIN_JUGADORES ? `Hacen falta al menos ${MIN_JUGADORES} jugadores. Podés sumar bots.` : validarComposicion(c, room.players.length)),
    auto: room.auto,
    objetivo: room.objetivo,
    maximo: MAXIMO,
    enPausa: EN_PAUSA,
  };
}

function emitir(room) {
  sincronizar(room);
  const comp = infoComposicion(room);
  for (const p of room.players) {
    if (p.isBot || !p.socketId) continue;
    const canales = canalesDe(room, p.id);
    io.to(p.socketId).emit('estado', {
      code: room.code,
      hostId: room.hostId,
      me: p.id,
      tiempos: TIEMPOS,
      lobby: room.players.map((x) => ({ id: x.id, name: x.name, isBot: x.isBot, connected: x.isBot || x.connected })),
      game: room.game ? vistaPara(room.game, p.id) : null,
      deadline: room.deadline,
      espera: room.espera || null,
      respondi: !!(room.espera && room.respondieron?.has(p.id)),
      modoMuerto: room.modoMuerto || null,
      listosDia: [...room.listosDia],
      chat: room.chat.filter((m) => canales.includes(m.canal)).slice(-60),
      roles: ROLES,
      composicion: comp,
    });
  }
}

const ficha = (room, id) => room.players.find((x) => x.id === id);
// Humano conectado, o desconectado hace menos que la gracia: la partida lo sigue esperando
function humanoPresente(room, p) {
  const f = !p.isBot && ficha(room, p.id);
  return !!f && (f.connected || Date.now() - (f.desconectadoDesde || 0) < GRACIA_MS);
}
// Bots y humanos ausentes pasada la gracia: actúa la máquina
const juegaBot = (room, p) => p.isBot || !humanoPresente(room, p);
// Humanos que siguen en juego (vivos y presentes)
const humanosEnJuego = (room) => vivos(room.game).filter((p) => humanoPresente(room, p));
// Humanos conectados que miran desde afuera (muertos o perdidos en la niebla)
const espectadores = (room) => room.players.filter((f) => !f.isBot && f.connected && !jugador(room.game, f.id)?.alive);

// La sombra de un humano ausente hace lo que le toca en la fase actual
function actuarPorAusente(room, pid) {
  const g = room.game;
  const f = ficha(room, pid);
  const p = g && jugador(g, pid);
  if (!p || !f || f.connected || g.phase === 'end' || humanoPresente(room, p)) return;
  if (g.phase === 'shot') {
    if (g.cazadorPendiente === pid && g.disparo === undefined) enviarAccion(g, pid, accionBot(g, pid) || { skip: true });
  } else if (!p.alive) return;
  else if (g.phase === 'night' && !g.nightActions[pid]) { jugarNocheBot(g, pid); empujarDemonios(room); }
  else if (g.phase === 'vote' && !(pid in g.votes)) votar(g, pid, votoBot(g, pid, { ...room.acusaciones }));
  else if (g.phase === 'day') room.listosDia.add(pid);
  f.sombra = true;
  revisar(room);
}

// Termina la espera de los que miran desde afuera: cuando todos respondieron o se acabó el tiempo
function terminarEspera(room) {
  if (!room.game || !room.espera) return;
  if (room.espera === 'elegir' || Object.keys(room.elecciones).length) {
    room.modoMuerto = Object.values(room.elecciones).includes('paso') ? 'paso' : 'resumir';
  }
  room.espera = null;
  programar(room, room.game.phase);
}
function responderEspera(room, pid) {
  room.respondieron.add(pid);
  if (espectadores(room).every((f) => room.respondieron.has(f.id))) terminarEspera(room);
  else emitir(room);
}

function programar(room, fase) {
  clearTimeout(room.timer);
  room.botTimers.forEach(clearTimeout);
  room.botTimers = [];
  room.demoniosEnCamino = new Set();
  const g = room.game;
  // Sin humanos vivos, la partida espera (como mucho ESPERA_MS) a que elijan cómo seguir mirando o terminen de leer el anuncio
  if (room.espera) {
    room.deadline = Date.now() + ESPERA_MS;
    room.timer = setTimeout(() => terminarEspera(room), ESPERA_MS);
    emitir(room);
    return;
  }
  const enJuego = fase === 'shot' ? [jugador(g, g.cazadorPendiente)] : vivos(g);
  const humanosVivos = enJuego.filter((p) => humanoPresente(room, p));
  let segundos = humanosVivos.length ? TIEMPOS[fase] : 4; // si solo quedan bots, que vuele
  // Fase que abre con un anuncio nuevo: tiempo extra para leerlo con calma
  if (humanosVivos.length && g.amanecer?.seq !== room.seqLeido) segundos += LECTURA;
  room.seqLeido = g.amanecer?.seq;
  room.deadline = Date.now() + segundos * 1000;
  room.timer = setTimeout(() => avanzar(room, true), segundos * 1000);
  const bots = vivos(g).filter((p) => juegaBot(room, p));
  const delay = (a, b) => (humanosVivos.length ? a + rand() * (b - a) : 200 + rand() * 600);

  if (fase === 'night') {
    for (const b of bots) {
      room.botTimers.push(setTimeout(() => {
        if (g.phase !== 'night') return;
        jugarNocheBot(g, b.id);
        empujarDemonios(room);
        revisar(room);
      }, delay(2000, 9000)));
    }
  } else if (fase === 'day') {
    room.acusaciones = {};
    room.listosDia = new Set();
    for (const b of bots) {
      if (b.isBot && rand() < 0.75) { // la sombra de un ausente no habla por él
        room.botTimers.push(setTimeout(() => {
          if (g.phase !== 'day') return;
          const c = charlaBot(g, b.id);
          if (c) {
            if (c.acusa) room.acusaciones[c.acusa] = (room.acusaciones[c.acusa] || 0) + (c.fuerte ? 3 : 1);
            room.chat.push({ canal: 'todos', from: b.id, name: b.name, text: c.texto, t: Date.now() });
            emitir(room);
          }
        }, delay(3000, 40000)));
      }
      room.botTimers.push(setTimeout(() => { // los bots también se declaran listos para votar
        if (g.phase !== 'day') return;
        room.listosDia.add(b.id);
        revisar(room);
      }, delay(20000, 45000)));
    }
  } else if (fase === 'shot') {
    const c = jugador(g, g.cazadorPendiente);
    if (juegaBot(room, c)) {
      room.botTimers.push(setTimeout(() => {
        if (g.phase !== 'shot') return;
        enviarAccion(g, c.id, accionBot(g, c.id) || { skip: true });
        revisar(room);
      }, delay(4000, 8000)));
    }
  } else if (fase === 'vote') {
    for (const b of bots) {
      room.botTimers.push(setTimeout(() => {
        if (g.phase !== 'vote') return;
        const ac = { ...room.acusaciones };
        for (const t of Object.values(g.votes)) if (t) ac[t] = (ac[t] || 0) + 2;
        votar(g, b.id, votoBot(g, b.id, ac));
        revisar(room);
      }, delay(3000, 12000)));
    }
  }
  emitir(room);
}

// ¿Ya todos actuaron? Entonces avanzamos sin esperar el reloj.
// Bots demonios: cuando cambian las marcas, se acomodan a la de sus compañeros (o el Rey elige su segunda víctima)
// Un bot (o la sombra de un ausente) hace su jugada; si la jugada no cierra su noche
// (el Hombre Misterioso da vuelta su carta y después usa su personaje nuevo), sigue
function jugarNocheBot(g, id) {
  for (let k = 0; k < 3 && !g.nightActions[id] && accionNocturna(g, id); k++) {
    const a = accionNocturna(g, id);
    enviarAccion(g, id, accionBot(g, id) || { skip: true });
    if (a.marcar) break; // los demonios se acomodan en empujarDemonios
  }
}

function empujarDemonios(room) {
  const g = room.game;
  if (!g || g.phase !== 'night') return;
  room.demoniosEnCamino ||= new Set();
  for (const b of vivos(g).filter((p) => esDemonioReal(p) && juegaBot(room, p))) {
    if (g.nightActions[b.id] || room.demoniosEnCamino.has(b.id)) continue;
    const a = accionNocturna(g, b.id);
    if (!a) continue;
    const quiere = accionBot(g, b.id);
    if (a.marcar && quiere?.target === g.eleccion[b.id]) continue; // ya está donde quiere
    room.demoniosEnCamino.add(b.id);
    const humanos = humanosEnJuego(room).length > 0;
    room.botTimers.push(setTimeout(() => {
      room.demoniosEnCamino.delete(b.id);
      if (g.phase !== 'night' || g.nightActions[b.id]) return;
      enviarAccion(g, b.id, accionBot(g, b.id) || { skip: true });
      empujarDemonios(room);
      revisar(room);
    }, humanos ? 1500 + rand() * 2500 : 300));
  }
}

function revisar(room) {
  const g = room.game;
  if (!g) return;
  if (room.espera) return emitir(room); // esperando a los que miran: no se avanza
  // Todos cuentan: los desconectados en su gracia se esperan (hasta el reloj) y por los ausentes juega su sombra
  if (g.phase === 'night' && pendientesNoche(g).length === 0) {
    const falta = (room.pausaNocheHasta || 0) - Date.now();
    if (falta > 0) { clearTimeout(room.pausaTimer); room.pausaTimer = setTimeout(() => revisar(room), falta); return emitir(room); }
    return avanzar(room);
  }
  if (g.phase === 'vote' && pendientesVoto(g).length === 0) return avanzar(room);
  if (g.phase === 'shot' && g.disparo !== undefined) return avanzar(room);
  if (g.phase === 'day' && vivos(g).every((p) => room.listosDia.has(p.id))) return avanzar(room);
  emitir(room);
}

function avanzar(room) {
  const g = room.game;
  if (!g || g.phase === 'end') return;
  const antes = g.publico.length;
  const habiaHumanos = humanosEnJuego(room).length > 0;
  const seqAntes = g.amanecer?.seq;
  if (g.phase === 'night') resolverNoche(g);
  else if (g.phase === 'day') { empezarVotacion(g); g.publico.push('Comienza la votación.'); }
  else if (g.phase === 'vote') resolverVotacion(g);
  else if (g.phase === 'shot') resolverDisparo(g);
  for (const text of g.publico.slice(antes)) room.chat.push({ canal: 'todos', sistema: true, text, t: Date.now() });
  if (g.phase === 'end') {
    clearTimeout(room.timer);
    room.botTimers.forEach(clearTimeout);
    room.deadline = null;
    emitir(room);
    return;
  }
  // Cuando ya no queda ningún humano vivo: primero se elige cómo seguir (resumir o ver paso a paso);
  // en "paso a paso", después de cada anuncio la partida espera a que lo lean.
  const hayHumanos = room.players.some((p) => !p.isBot && p.connected);
  if (hayHumanos && !humanosEnJuego(room).length) {
    if (habiaHumanos && !room.modoMuerto) room.espera = 'elegir';
    else if (room.modoMuerto === 'paso' && g.amanecer?.seq !== seqAntes) room.espera = 'leer';
    if (room.espera) room.respondieron = new Set();
  }
  programar(room, g.phase);
}

function salaDe(socket) {
  const s = socket.data;
  return s.code ? rooms.get(s.code) : null;
}

io.on('connection', (socket) => {
  const error = (msg) => socket.emit('error_msg', msg);

  function entrar(room, playerId, name, genero) {
    let p = room.players.find((x) => x.id === playerId);
    if (!p) {
      if (room.game) return error('La partida ya empezó.');
      if (room.players.length >= MAX_JUGADORES) return error('La sala está llena.');
      p = { id: playerId, name, isBot: false, genero: genero === 'f' ? 'f' : 'm' };
      room.players.push(p);
    }
    if (genero) p.genero = genero === 'f' ? 'f' : 'm';
    p.socketId = socket.id;
    p.connected = true;
    p.desconectadoDesde = null;
    const yo = room.game && jugador(room.game, p.id);
    if (p.sombra && yo) yo.privado.push('Mientras no estabas, tu sombra jugó por vos. Revisá qué pasó.');
    p.sombra = false;
    socket.data = { code: room.code, playerId };
    emitir(room);
  }

  socket.on('crear', ({ name, playerId, genero }) => {
    name = limpiar(name, 16);
    if (!name || !playerId) return error('Escribí tu nombre.');
    const room = { code: nuevoCodigo(), hostId: playerId, players: [], game: null, chat: [], botTimers: [], listosDia: new Set(), acusaciones: {}, composicion: [], auto: true, objetivo: 'equilibrado' };
    rooms.set(room.code, room);
    entrar(room, playerId, name, genero);
  });

  socket.on('unirse', ({ code, name, playerId, genero }) => {
    const room = rooms.get(limpiar(code, 4).toUpperCase());
    name = limpiar(name, 16);
    if (!room) return error('No existe una sala con ese código.');
    if (!name || !playerId) return error('Escribí tu nombre.');
    if (room.players.some((x) => x.name.toLowerCase() === name.toLowerCase() && x.id !== playerId)) return error('Ese nombre ya está en uso en la sala.');
    entrar(room, playerId, name, genero);
  });

  socket.on('reanudar', ({ code, playerId }) => {
    const room = rooms.get(limpiar(code, 4).toUpperCase());
    if (!room || !room.players.some((x) => x.id === playerId)) return socket.emit('sin_sala');
    entrar(room, playerId);
    revisar(room);
  });

  socket.on('agregar_bot', () => {
    const room = salaDe(socket);
    if (!room || room.game || room.hostId !== socket.data.playerId) return;
    if (room.players.length >= MAX_JUGADORES) return error('La sala está llena.');
    const usados = new Set(room.players.map((p) => p.name));
    const name = NOMBRES_BOT.find((n) => !usados.has(n)) || 'Bot ' + room.players.length;
    room.players.push({ id: 'bot_' + Math.random().toString(36).slice(2, 9), name, isBot: true, genero: BOTS_F.has(name) ? 'f' : 'm' });
    emitir(room);
  });

  socket.on('quitar', ({ id }) => {
    const room = salaDe(socket);
    if (!room || room.game || room.hostId !== socket.data.playerId || id === room.hostId) return;
    const p = room.players.find((x) => x.id === id);
    room.players = room.players.filter((x) => x.id !== id);
    if (p?.socketId) io.to(p.socketId).emit('expulsado');
    emitir(room);
  });

  // Arranca una partida con los jugadores y personajes de la sala. Devuelve un error en texto si no se puede.
  function arrancar(room, evitar = null) {
    if (room.players.length < MIN_JUGADORES) return `Hacen falta al menos ${MIN_JUGADORES} jugadores. Podés sumar bots.`;
    const err = validarComposicion(room.composicion, room.players.length);
    if (err) return err;
    room.composicionJugada = [...room.composicion];
    room.modoMuerto = null; room.espera = null; room.elecciones = {}; room.respondieron = new Set(); room.seqLeido = null;
    room.game = crearPartida(room.players, Math.random, room.composicion, evitar);
    room.chat = [{ canal: 'todos', sistema: true, text: 'Comienza la partida. Mirá tu carta en secreto.', t: Date.now() }];
    programar(room, 'night');
    return null;
  }

  socket.on('empezar', () => {
    const room = salaDe(socket);
    if (!room || room.game || room.hostId !== socket.data.playerId) return;
    const err = arrancar(room);
    if (err) error(err);
  });

  const esHostEnLobby = () => { const r = salaDe(socket); return r && !r.game && r.hostId === socket.data.playerId ? r : null; };

  socket.on('rol_cambiar', ({ roleId, delta }) => {
    const room = esHostEnLobby();
    if (!room || !ROLES[roleId]) return;
    const c = room.composicion;
    const tiene = c.filter((r) => r === roleId).length;
    if (delta > 0) {
      if (EN_PAUSA[roleId]) return error(`${ROLES[roleId].name} está en pausa por ahora.`);
      if (tiene >= MAXIMO[roleId]) return error(`Máximo ${MAXIMO[roleId]} de ${ROLES[roleId].name}.`);
      if (c.length >= MAX_JUGADORES) return error('No entran más personajes.');
      c.push(roleId);
    } else if (tiene > 0) c.splice(c.indexOf(roleId), 1);
    room.auto = false;
    emitir(room);
  });

  socket.on('rol_azar', ({ objetivo, mantener }) => {
    const room = esHostEnLobby();
    if (!room) return;
    const n = Math.max(room.players.length, MIN_JUGADORES);
    room.objetivo = OBJETIVOS[objetivo] ? objetivo : 'equilibrado';
    room.composicion = completarAlAzar(mantener ? room.composicion : [], n, room.objetivo);
    room.auto = !mantener;
    emitir(room);
  });

  socket.on('rol_vaciar', () => {
    const room = esHostEnLobby();
    if (!room) return;
    room.composicion = [];
    room.auto = false;
    emitir(room);
  });

  socket.on('accion', (accion) => {
    const room = salaDe(socket);
    if (!room?.game) return;
    const antes = room.game.nightActions?.[socket.data.playerId];
    if (!enviarAccion(room.game, socket.data.playerId, accion || {})) return error('Acción no válida.');
    // el detective y la vidente ven su resultado en el momento: la noche espera a que lo lean antes de amanecer
    // y cualquier otra habilidad deja ver su animación (unos 3 s) antes de que amanezca
    const hecha = !antes && room.game.phase === 'night' && room.game.nightActions?.[socket.data.playerId];
    if (hecha) room.pausaNocheHasta = Math.max(room.pausaNocheHasta || 0, Date.now() + (['compare', 'inspect'].includes(hecha.type) ? 9500 : hecha.type === 'rewind' ? 7600 : hecha.type === 'none' ? 0 : 3200));
    empujarDemonios(room);
    revisar(room);
  });

  socket.on('listo_dia', () => {
    const room = salaDe(socket);
    const g = room?.game;
    if (!g || g.phase !== 'day' || !jugador(g, socket.data.playerId)?.alive) return;
    room.listosDia.add(socket.data.playerId);
    revisar(room);
  });

  socket.on('votar', ({ target }) => {
    const room = salaDe(socket);
    if (!room?.game) return;
    if (!votar(room.game, socket.data.playerId, target ?? null)) return error('Voto no válido.');
    revisar(room);
  });

  socket.on('chat', ({ text, canal }) => {
    const room = salaDe(socket);
    if (!room) return;
    text = limpiar(text, 200);
    if (!text) return;
    const pid = socket.data.playerId;
    const p = room.players.find((x) => x.id === pid);
    const g = room.game;
    canal = canalesDe(room, pid).includes(canal) ? canal : 'todos';
    if (g && g.phase !== 'end') {
      const yo = jugador(g, pid);
      if (yo.desaparecido) return error('Estás perdido en la niebla: nadie te escucha.');
      if (!yo.alive) canal = 'muertos';
      else if (canal === 'todos' && g.phase === 'night') return error('De noche el pueblo duerme: solo los demonios pueden hablar.');
    }
    room.chat.push({ canal, from: pid, name: p.name, text, t: Date.now() });
    if (room.chat.length > 300) room.chat.splice(0, 100);
    emitir(room);
  });

  // Al terminar: repetir = nueva partida ya mismo con los mismos jugadores, personajes y ajustes;
  // si no, se vuelve a la sala con todo lo elegido guardado.
  socket.on('revancha', ({ repetir = false } = {}) => {
    const room = salaDe(socket);
    if (!room || room.hostId !== socket.data.playerId || room.game?.phase !== 'end') return;
    // qué personaje tuvo cada uno, para no repetírselo si se repite la partida
    const anteriores = Object.fromEntries(room.game.players.map((p) => [p.id, p.roleId]));
    room.game = null;
    room.chat = [];
    room.deadline = null;
    const antes = room.players.length;
    room.players = room.players.filter((p) => p.isBot || p.connected);
    if (room.players.length !== antes && room.auto) room.composicion = completarAlAzar(room.composicion, room.players.length, room.objetivo);
    if (repetir) {
      const err = arrancar(room, anteriores);
      if (err) { emitir(room); return error(`No se pudo repetir: ${err}`); }
      return;
    }
    emitir(room);
  });

  // Jugador fuera de la partida: 'resumir' (todo rápido) o 'paso' (anuncio por anuncio, sin debate ni votación).
  // Solo vale mientras la partida espera a los que miran, y solo de alguien que ya no está en juego.
  // Con varios mirando, gana 'paso' si alguien lo pidió: nadie se pierde lo que quiere leer.
  const fueraDeJuego = (room) => room?.game && room.game.phase !== 'end' && room.espera && !jugador(room.game, socket.data.playerId)?.alive;
  socket.on('modo_muerto', ({ modo } = {}) => {
    const room = salaDe(socket);
    if (!fueraDeJuego(room) || !['resumir', 'paso'].includes(modo)) return;
    room.elecciones[socket.data.playerId] = modo;
    responderEspera(room, socket.data.playerId);
  });

  socket.on('continuar', () => {
    const room = salaDe(socket);
    if (!fueraDeJuego(room) || room.espera !== 'leer') return;
    responderEspera(room, socket.data.playerId);
  });

  socket.on('salir', () => {
    const room = salaDe(socket);
    if (!room) return;
    const pid = socket.data.playerId;
    if (!room.game) room.players = room.players.filter((x) => x.id !== pid);
    else {
      // se fue a propósito: sin gracia, su sombra juega desde ya
      const p = room.players.find((x) => x.id === pid);
      if (p) { p.connected = false; p.desconectadoDesde = Date.now() - GRACIA_MS; actuarPorAusente(room, pid); }
    }
    socket.data = {};
    cerrarSiVacia(room);
  });

  socket.on('disconnect', () => {
    const room = salaDe(socket);
    if (!room) return;
    const p = room.players.find((x) => x.id === socket.data.playerId);
    if (p && p.socketId === socket.id) {
      p.connected = false;
      p.desconectadoDesde = Date.now();
      if (room.game) setTimeout(() => actuarPorAusente(room, p.id), GRACIA_MS + 100);
      if (!room.game) setTimeout(() => {
        if (!p.connected && !room.game) { room.players = room.players.filter((x) => x !== p); cerrarSiVacia(room); }
      }, 20000);
    }
    cerrarSiVacia(room);
  });

  function cerrarSiVacia(room) {
    const humanos = room.players.filter((x) => !x.isBot);
    if (!humanos.some((x) => x.connected)) {
      setTimeout(() => {
        if (!room.players.some((x) => !x.isBot && x.connected)) {
          clearTimeout(room.timer); room.botTimers.forEach(clearTimeout); rooms.delete(room.code);
        }
      }, 5 * 60 * 1000);
    } else {
      if (!humanos.some((x) => x.id === room.hostId && x.connected)) room.hostId = humanos.find((x) => x.connected).id;
      emitir(room);
    }
  }
});

const PORT = process.env.PORT || 3000;
http.listen(PORT, () => console.log(`Servidor listo en http://localhost:${PORT}`));
