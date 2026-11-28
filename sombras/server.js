// Servidor: salas online, temporizadores y bots. Es la autoridad: los secretos nunca salen de acá
// salvo lo que vistaPara() permite a cada jugador.
import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  crearPartida, enviarAccion, pendientesNoche, resolverNoche, empezarVotacion, votar,
  pendientesVoto, resolverVotacion, vistaPara, jugador, vivos, MIN_JUGADORES, MAX_JUGADORES,
} from './src/engine.js';
import { ROLES, MAXIMO, OBJETIVOS, probabilidadPueblo, etiquetaBalance, validarComposicion, completarAlAzar, ordenarComposicion } from './src/roles.js';
import { accionBot, votoBot, charlaBot } from './src/bots.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.static(path.join(__dirname, 'public')));
const http = createServer(app);
const io = new Server(http);

const TIEMPOS = { night: 45, day: 150, vote: 40 }; // segundos
const NOMBRES_BOT = ['Edmund', 'Lucinda', 'Ambrose', 'Cordelia', 'Silas', 'Beatrix', 'Thaddeus', 'Ophelia', 'Barnaby', 'Mildred', 'Cornelius', 'Agatha'];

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
  if (p.roleId === 'demonio_mayor' || p.roleId === 'demonio_menor') c.push('demonios');
  if (!p.alive || g.phase === 'end') c.push('muertos');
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
      listosDia: [...room.listosDia],
      chat: room.chat.filter((m) => canales.includes(m.canal)).slice(-60),
      roles: ROLES,
      composicion: comp,
    });
  }
}

function programar(room, fase) {
  clearTimeout(room.timer);
  room.botTimers.forEach(clearTimeout);
  room.botTimers = [];
  const g = room.game;
  const humanosVivos = vivos(g).filter((p) => !p.isBot && room.players.find((x) => x.id === p.id)?.connected);
  const segundos = humanosVivos.length ? TIEMPOS[fase] : 4; // si solo quedan bots, que vuele
  room.deadline = Date.now() + segundos * 1000;
  room.timer = setTimeout(() => avanzar(room, true), segundos * 1000);
  const bots = vivos(g).filter((p) => p.isBot);
  const delay = (a, b) => (humanosVivos.length ? a + rand() * (b - a) : 200 + rand() * 600);

  if (fase === 'night') {
    for (const b of bots) {
      room.botTimers.push(setTimeout(() => {
        if (g.phase !== 'night') return;
        enviarAccion(g, b.id, accionBot(g, b.id) || { skip: true });
        revisar(room);
      }, delay(2000, 9000)));
    }
  } else if (fase === 'day') {
    room.acusaciones = {};
    room.listosDia = new Set();
    for (const b of bots) {
      if (rand() < 0.75) {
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
function revisar(room) {
  const g = room.game;
  if (!g) return;
  const conectado = (p) => p.isBot || room.players.find((x) => x.id === p.id)?.connected;
  if (g.phase === 'night' && pendientesNoche(g).filter(conectado).length === 0) return avanzar(room);
  if (g.phase === 'vote' && pendientesVoto(g).filter(conectado).length === 0) return avanzar(room);
  if (g.phase === 'day' && vivos(g).filter(conectado).every((p) => room.listosDia.has(p.id))) return avanzar(room);
  emitir(room);
}

function avanzar(room) {
  const g = room.game;
  if (!g || g.phase === 'end') return;
  const antes = g.publico.length;
  if (g.phase === 'night') resolverNoche(g);
  else if (g.phase === 'day') { empezarVotacion(g); g.publico.push('Comienza la votación.'); }
  else if (g.phase === 'vote') resolverVotacion(g);
  for (const text of g.publico.slice(antes)) room.chat.push({ canal: 'todos', sistema: true, text, t: Date.now() });
  if (g.phase === 'end') {
    clearTimeout(room.timer);
    room.botTimers.forEach(clearTimeout);
    room.deadline = null;
    emitir(room);
    return;
  }
  programar(room, g.phase);
}

function salaDe(socket) {
  const s = socket.data;
  return s.code ? rooms.get(s.code) : null;
}

io.on('connection', (socket) => {
  const error = (msg) => socket.emit('error_msg', msg);

  function entrar(room, playerId, name) {
    let p = room.players.find((x) => x.id === playerId);
    if (!p) {
      if (room.game) return error('La partida ya empezó.');
      if (room.players.length >= MAX_JUGADORES) return error('La sala está llena.');
      p = { id: playerId, name, isBot: false };
      room.players.push(p);
    }
    p.socketId = socket.id;
    p.connected = true;
    socket.data = { code: room.code, playerId };
    emitir(room);
  }

  socket.on('crear', ({ name, playerId }) => {
    name = limpiar(name, 16);
    if (!name || !playerId) return error('Escribí tu nombre.');
    const room = { code: nuevoCodigo(), hostId: playerId, players: [], game: null, chat: [], botTimers: [], listosDia: new Set(), acusaciones: {}, composicion: [], auto: true, objetivo: 'equilibrado' };
    rooms.set(room.code, room);
    entrar(room, playerId, name);
  });

  socket.on('unirse', ({ code, name, playerId }) => {
    const room = rooms.get(limpiar(code, 4).toUpperCase());
    name = limpiar(name, 16);
    if (!room) return error('No existe una sala con ese código.');
    if (!name || !playerId) return error('Escribí tu nombre.');
    if (room.players.some((x) => x.name.toLowerCase() === name.toLowerCase() && x.id !== playerId)) return error('Ese nombre ya está en uso en la sala.');
    entrar(room, playerId, name);
  });

  socket.on('reanudar', ({ code, playerId }) => {
    const room = rooms.get(code);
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
    room.players.push({ id: 'bot_' + Math.random().toString(36).slice(2, 9), name, isBot: true });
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

  socket.on('empezar', () => {
    const room = salaDe(socket);
    if (!room || room.game || room.hostId !== socket.data.playerId) return;
    if (room.players.length < MIN_JUGADORES) return error(`Hacen falta al menos ${MIN_JUGADORES} jugadores. Podés sumar bots.`);
    const err = validarComposicion(room.composicion, room.players.length);
    if (err) return error(err);
    room.composicionJugada = [...room.composicion];
    room.game = crearPartida(room.players, Math.random, room.composicion);
    room.chat = [{ canal: 'todos', sistema: true, text: 'Comienza la partida. Mirá tu carta en secreto.', t: Date.now() }];
    programar(room, 'night');
  });

  const esHostEnLobby = () => { const r = salaDe(socket); return r && !r.game && r.hostId === socket.data.playerId ? r : null; };

  socket.on('rol_cambiar', ({ roleId, delta }) => {
    const room = esHostEnLobby();
    if (!room || !ROLES[roleId]) return;
    const c = room.composicion;
    const tiene = c.filter((r) => r === roleId).length;
    if (delta > 0) {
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
    if (!enviarAccion(room.game, socket.data.playerId, accion || {})) return error('Acción no válida.');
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
      if (!yo.alive) canal = 'muertos';
      else if (canal === 'todos' && g.phase === 'night') return error('De noche el pueblo duerme: solo los demonios pueden hablar.');
    }
    room.chat.push({ canal, from: pid, name: p.name, text, t: Date.now() });
    if (room.chat.length > 300) room.chat.splice(0, 100);
    emitir(room);
  });

  socket.on('revancha', () => {
    const room = salaDe(socket);
    if (!room || room.hostId !== socket.data.playerId || room.game?.phase !== 'end') return;
    room.game = null;
    room.chat = [];
    room.deadline = null;
    room.players = room.players.filter((p) => p.isBot || p.connected);
    emitir(room);
  });

  socket.on('salir', () => {
    const room = salaDe(socket);
    if (!room) return;
    const pid = socket.data.playerId;
    if (!room.game) room.players = room.players.filter((x) => x.id !== pid);
    else { const p = room.players.find((x) => x.id === pid); if (p) p.connected = false; }
    socket.data = {};
    cerrarSiVacia(room);
  });

  socket.on('disconnect', () => {
    const room = salaDe(socket);
    if (!room) return;
    const p = room.players.find((x) => x.id === socket.data.playerId);
    if (p && p.socketId === socket.id) {
      p.connected = false;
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
