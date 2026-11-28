// Cliente: solo muestra lo que manda el servidor y envía las elecciones del jugador.
const socket = io();
const $ = (id) => document.getElementById(id);
const img = (nombre) => `assets/roles/${nombre}.jpg`;

let playerId = localStorage.getItem('playerId');
if (!playerId) { playerId = 'p_' + Math.random().toString(36).slice(2, 11); localStorage.setItem('playerId', playerId); }
$('nombre').value = localStorage.getItem('nombre') || '';
const params = new URLSearchParams(location.search);
if (params.get('sala')) $('codigo').value = params.get('sala').toUpperCase();

let estado = null;
let seleccion = null;
let canal = 'todos';
let ultimoAnuncio = null;
let chatVisto = {};
let anuncioTimer = null;

// ---------- Escalado 16:9 ----------
function escalar() {
  const s = Math.min(innerWidth / 1280, innerHeight / 720);
  $('stage').style.transform = `translate(-50%, -50%) scale(${s})`;
}
addEventListener('resize', escalar);
escalar();

function pantallaCompleta() {
  const el = document.documentElement;
  if (matchMedia('(pointer: coarse)').matches && el.requestFullscreen && !document.fullscreenElement) {
    el.requestFullscreen().then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
  }
}

function mostrar(id) {
  document.querySelectorAll('.pantalla').forEach((s) => s.classList.toggle('activa', s.id === id));
}
function toast(msg) {
  $('toast').textContent = msg;
  $('toast').classList.remove('oculto');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => $('toast').classList.add('oculto'), 3500);
}

// Cartas decorativas en el inicio
['vidente', 'demonio_mayor_3', 'cazador', 'acolito'].forEach((n, i) => {
  const im = document.createElement('img');
  im.src = img(n);
  im.style.left = 40 + i * 120 + 'px';
  im.style.top = 40 + (i % 2) * 120 + 'px';
  im.style.transform = `rotate(${(i - 1.5) * 6}deg)`;
  $('inicioCartas').appendChild(im);
});

// ---------- Inicio ----------
function nombre() {
  const n = $('nombre').value.trim();
  if (!n) { toast('Escribí tu nombre.'); return null; }
  localStorage.setItem('nombre', n);
  return n;
}
$('btnCrear').onclick = () => { const n = nombre(); if (n) { pantallaCompleta(); socket.emit('crear', { name: n, playerId }); } };
$('btnUnirse').onclick = () => {
  const n = nombre(); const code = $('codigo').value.trim().toUpperCase();
  if (!n) return; if (code.length !== 4) return toast('El código tiene 4 letras.');
  pantallaCompleta();
  socket.emit('unirse', { code, name: n, playerId });
};

// ---------- Lobby ----------
$('btnBot').onclick = () => socket.emit('agregar_bot');
$('btnEmpezar').onclick = () => socket.emit('empezar');
$('btnCopiar').onclick = () => {
  const url = `${location.origin}/?sala=${estado.code}`;
  navigator.clipboard?.writeText(url).then(() => toast('Enlace copiado.'), () => toast(url));
};
const salir = () => { socket.emit('salir'); localStorage.removeItem('sala'); estado = null; history.replaceState(null, '', '/'); mostrar('inicio'); $('fin').classList.add('oculto'); };
$('btnSalir').onclick = salir;
$('btnFinSalir').onclick = salir;
$('btnRevancha').onclick = () => socket.emit('revancha');

let objetivo = 'equilibrado';
document.querySelectorAll('#objetivos button').forEach((b) => b.onclick = () => { objetivo = b.dataset.obj; pintarLobby(); });
$('btnSortear').onclick = () => socket.emit('rol_azar', { objetivo, mantener: false });
$('btnCompletar').onclick = () => socket.emit('rol_azar', { objetivo, mantener: true });
$('btnVaciar').onclick = () => socket.emit('rol_vaciar');

function pintarLobby() {
  const soyHost = estado.hostId === estado.me;
  const comp = estado.composicion;
  $('lobbyCodigo').textContent = estado.code;
  const n = estado.lobby.length;
  $('lobbyCuenta').textContent = `Jugadores (${n}/12)`;
  $('btnBot').classList.toggle('oculto', !soyHost);
  $('btnEmpezar').classList.toggle('oculto', !soyHost);
  $('compControles').classList.toggle('oculto', !soyHost);
  $('btnBot').disabled = n >= 12;
  $('btnEmpezar').disabled = !!comp.error;
  $('lobbyAyuda').textContent = comp.error || (soyHost ? 'Todo listo para empezar.' : 'Esperando a que el anfitrión empiece la partida…');
  $('lobbyAyuda').classList.toggle('error', !!comp.error);
  $('lobbyLista').innerHTML = '';
  for (const p of estado.lobby) {
    const li = document.createElement('li');
    const tags = [p.isBot ? 'BOT' : '', p.id === estado.hostId ? 'anfitrión' : '', !p.connected ? 'desconectado' : ''].filter(Boolean).join(' · ');
    li.innerHTML = `<span>${esc(p.name)}<span class="tag">${tags}</span></span>`;
    if (soyHost && p.id !== estado.me) {
      const b = document.createElement('button'); b.className = 'quitar'; b.textContent = '✕'; b.title = 'Quitar';
      b.onclick = () => socket.emit('quitar', { id: p.id });
      li.appendChild(b);
    }
    $('lobbyLista').appendChild(li);
  }
  // Composición y medidor
  const malos = comp.lista.filter((r) => estado.roles[r].team === 'demonios').length;
  $('compCuenta').textContent = `${comp.lista.length}/${n} · ${malos} demonio${malos === 1 ? '' : 's'} y ${comp.lista.length - malos} del pueblo`;
  $('compModo').textContent = comp.auto ? 'Se ajusta solo al sumar jugadores' : 'Elegidos a mano';
  const vacio = comp.lista.length === 0;
  $('balanceTexto').textContent = vacio ? 'Sin personajes' : `${comp.etiqueta} · el pueblo gana ~${comp.pueblo}%`;
  $('balanceMarca').style.left = (vacio ? 50 : comp.pueblo) + '%';
  document.querySelectorAll('#objetivos button').forEach((b) => b.classList.toggle('activo', b.dataset.obj === objetivo));
  const grid = $('compGrid');
  grid.innerHTML = '';
  for (const [id, r] of Object.entries(estado.roles)) {
    const cant = comp.lista.filter((x) => x === id).length;
    const d = document.createElement('div');
    d.className = `rol ${r.team} ${cant ? 'activo' : ''}`;
    d.style.backgroundImage = `url(${img(id === 'demonio_mayor' ? 'demonio_mayor_3' : r.img)})`;
    d.title = r.desc;
    d.innerHTML = `<span class="bando ${r.team === 'demonios' ? 'malo' : 'bueno'}">${r.team === 'demonios' ? 'Demonio' : 'Pueblo'}</span>
      <div class="rol-pie"><div class="rol-nombre">${r.name}</div><div class="rol-ctl">${soyHost ? '<button data-d="-1">−</button>' : ''}<span>${cant}</span>${soyHost ? '<button data-d="1">+</button>' : ''}</div></div>`;
    d.querySelectorAll('button').forEach((b) => b.onclick = () => socket.emit('rol_cambiar', { roleId: id, delta: +b.dataset.d }));
    grid.appendChild(d);
  }
}

// ---------- Juego ----------
$('miCarta').onclick = () => $('miCarta').classList.toggle('tapada');

const FASES = { night: 'Noche', day: 'Día', vote: 'Votación', end: 'Fin' };

function pintarJuego() {
  const g = estado.game;
  const yo = g.yo;
  document.body.classList.toggle('noche', g.phase === 'night');
  document.body.classList.toggle('dia', g.phase !== 'night');

  // Carta
  $('miImg').src = img(yo.role.img);
  $('miRol').textContent = yo.role.name;
  $('miEquipo').textContent = yo.role.team === 'demonios' ? 'Bando: Demonios' : 'Bando: Pueblo';
  $('miEquipo').className = 'equipo-' + yo.role.team;
  $('miDesc').textContent = yo.alive ? yo.role.desc : 'Estás muerto/a. Podés seguir mirando y hablar con los otros muertos.';
  const enJuego = estado.composicion.lista.map((r) => estado.roles[r].name);
  $('misNotas').innerHTML = yo.privado.map((t) => `<p>• ${esc(t)}</p>`).join('') +
    `<p style="color:var(--tenue)">En esta partida: ${esc(enJuego.join(', '))}.</p>`;

  $('fase').textContent = `${FASES[g.phase]} ${g.phase !== 'end' ? g.round : ''}`;

  // Mesa
  const mesa = $('mesa');
  mesa.classList.toggle('muchos', g.jugadores.length > 8);
  mesa.innerHTML = '';
  const acc = g.accion;
  const elegibles = new Set(
    g.phase === 'night' && acc?.targets ? acc.targets :
    g.phase === 'vote' && yo.alive && g.miVoto === undefined ? g.jugadores.filter((p) => p.alive && p.id !== yo.id).map((p) => p.id) : []
  );
  if (seleccion && !elegibles.has(seleccion)) seleccion = null;
  const votosPrevios = {};
  if (g.phase === 'day' && g.ultimosVotos) for (const t of Object.values(g.ultimosVotos)) if (t) votosPrevios[t] = (votosPrevios[t] || 0) + 1;

  for (const p of g.jugadores) {
    const d = document.createElement('div');
    d.className = 'silla' + (p.id === yo.id ? ' yo' : '') + (!p.alive ? ' muerto' : '') + (elegibles.has(p.id) ? ' elegible' : '') + (seleccion === p.id ? ' elegida' : '');
    let info = '';
    if (p.conocido) {
      if (p.conocido === 'malo') info = '<span class="malo">Malo</span>';
      else if (p.conocido === 'bueno') info = '<span class="bueno">Bueno</span>';
      else if (p.id !== yo.id) info = `<span class="${estado.roles[p.conocido].team === 'demonios' ? 'malo' : 'bueno'}">${estado.roles[p.conocido].name}</span>`;
    }
    if (yo.pista?.includes(p.id) && !info) info = '<span style="color:#d8c79f">¿bueno o malo?</span>';
    if (!p.alive) info = info || 'muerto/a';
    const inicial = esc(p.name[0].toUpperCase());
    d.innerHTML = `<div class="avatar">${p.isBot ? '⚙' : inicial}</div><div class="nombre">${esc(p.name)}${p.id === yo.id ? ' (vos)' : ''}</div><div class="info">${info}</div>` +
      (p.listo && p.alive ? '<span class="listo">✓</span>' : '') +
      (votosPrevios[p.id] ? `<span class="votos">${votosPrevios[p.id]} votos</span>` : '');
    if (elegibles.has(p.id)) d.onclick = () => { seleccion = p.id; pintarJuego(); };
    mesa.appendChild(d);
  }

  pintarAccion();
  pintarChat();

  if (g.anuncio && g.anuncio !== ultimoAnuncio) {
    ultimoAnuncio = g.anuncio;
    if (g.phase !== 'end') mostrarAnuncio(g.anuncio);
  }
  if (g.phase === 'end') pintarFin(); else $('fin').classList.add('oculto');
}

function boton(texto, fn, clase = '') {
  const b = document.createElement('button');
  b.className = 'btn ' + clase; b.textContent = texto; b.onclick = fn;
  $('accionBotones').appendChild(b);
  return b;
}

function pintarAccion() {
  const g = estado.game;
  const yo = g.yo;
  $('accionBotones').innerHTML = '';
  const nombreDe = (id) => g.jugadores.find((p) => p.id === id)?.name;
  let t = '';
  if (!yo.alive) t = 'Estás fuera de la partida. Mirá cómo sigue y charlá con los muertos.';
  else if (g.phase === 'night') {
    const a = g.accion;
    if (g.accionEnviada || !a) t = 'Listo. Esperá a que termine la noche…';
    else if (a.type === 'none') { t = a.prompt; boton('Listo', () => socket.emit('accion', { skip: true })); }
    else if (a.type === 'rewind') {
      t = a.prompt;
      boton('Usar el reloj', () => socket.emit('accion', { use: true }));
      boton('Esta noche no', () => socket.emit('accion', { use: false }), 'sec');
    } else {
      t = a.prompt + (seleccion ? ` Elegiste a ${nombreDe(seleccion)}.` : ' Tocá a un jugador.');
      const b = boton('Confirmar', () => { socket.emit('accion', { target: seleccion }); seleccion = null; });
      b.disabled = !seleccion;
      if (a.optional) boton('No hacer nada', () => socket.emit('accion', { skip: true }), 'sec');
    }
  } else if (g.phase === 'day') {
    const listo = estado.listosDia.includes(yo.id);
    t = 'Debatan en el chat: ¿quién es el Demonio Mayor? Cuando estén todos listos, se vota.';
    const b = boton(listo ? 'Esperando a los demás…' : 'Listo para votar', () => socket.emit('listo_dia'));
    b.disabled = listo;
  } else if (g.phase === 'vote') {
    if (g.miVoto !== undefined) t = g.miVoto ? `Votaste a ${nombreDe(g.miVoto)}. Esperando al resto…` : 'Te abstuviste. Esperando al resto…';
    else {
      t = 'Votá a quién ejecutar.' + (seleccion ? ` Elegiste a ${nombreDe(seleccion)}.` : ' Tocá a un jugador.');
      const b = boton('Votar', () => { socket.emit('votar', { target: seleccion }); seleccion = null; });
      b.disabled = !seleccion;
      boton('Abstenerme', () => socket.emit('votar', { target: null }), 'sec');
    }
  }
  $('accionTexto').textContent = t;
}

function pintarChat() {
  const disponibles = [...new Set(estado.chat.map((m) => m.canal).concat('todos'))];
  const g = estado.game;
  if (g && g.yo && (g.yo.role.team === 'demonios' && g.yo.roleId !== 'acolito')) disponibles.includes('demonios') || disponibles.push('demonios');
  if (g && !g.yo.alive) disponibles.includes('muertos') || disponibles.push('muertos');
  if (!disponibles.includes(canal)) canal = 'todos';
  const etiquetas = { todos: 'Pueblo', demonios: 'Demonios', muertos: 'Más allá' };
  $('tabs').innerHTML = '';
  for (const c of ['todos', 'demonios', 'muertos'].filter((c) => disponibles.includes(c))) {
    const b = document.createElement('button');
    const cant = estado.chat.filter((m) => m.canal === c).length;
    b.textContent = etiquetas[c];
    b.className = (c === canal ? 'activa' : '') + (c !== canal && cant > (chatVisto[c] || 0) ? ' nuevo' : '');
    b.onclick = () => { canal = c; pintarChat(); };
    $('tabs').appendChild(b);
  }
  const lista = $('chatLista');
  const abajo = lista.scrollTop + lista.clientHeight >= lista.scrollHeight - 30;
  const msgs = estado.chat.filter((m) => m.canal === canal);
  chatVisto[canal] = msgs.length;
  lista.innerHTML = msgs.map((m) => m.sistema ? `<p class="sistema">${esc(m.text)}</p>` : `<p><b>${esc(m.name)}:</b> ${esc(m.text)}</p>`).join('');
  if (abajo) lista.scrollTop = lista.scrollHeight;
  const bloqueado = g && g.phase === 'night' && canal === 'todos' && g.yo.alive;
  $('chatInput').disabled = bloqueado;
  $('chatInput').placeholder = bloqueado ? 'De noche el pueblo duerme…' : 'Escribí…';
}
$('chatForm').onsubmit = (e) => {
  e.preventDefault();
  const text = $('chatInput').value.trim();
  if (!text) return;
  socket.emit('chat', { text, canal });
  $('chatInput').value = '';
};

function mostrarAnuncio(texto) {
  $('anuncioTexto').textContent = texto;
  $('anuncio').classList.remove('oculto');
  clearTimeout(anuncioTimer);
  anuncioTimer = setTimeout(() => $('anuncio').classList.add('oculto'), 4000);
}
$('anuncio').onclick = () => $('anuncio').classList.add('oculto');

function pintarFin() {
  const g = estado.game;
  $('finTitulo').textContent = g.anuncio;
  $('finRoles').innerHTML = g.jugadores.map((p) => {
    const r = estado.roles[p.conocido];
    return `<div class="mini ${p.alive ? '' : 'muerto'}"><img src="${img(p.img)}"><b>${esc(p.name)}</b><span class="${r.team === 'demonios' ? 'malo' : 'bueno'}">${r.name}</span></div>`;
  }).join('');
  $('btnRevancha').classList.toggle('oculto', estado.hostId !== estado.me);
  $('fin').classList.remove('oculto');
}

// Reloj
setInterval(() => {
  if (!estado?.deadline) { $('reloj').textContent = ''; return; }
  const s = Math.max(0, Math.ceil((estado.deadline - Date.now()) / 1000));
  $('reloj').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  $('reloj').classList.toggle('urgente', s <= 10);
}, 250);

// ---------- Red ----------
socket.on('connect', () => {
  const sala = localStorage.getItem('sala');
  if (sala) socket.emit('reanudar', { code: sala, playerId });
});
socket.on('sin_sala', () => { localStorage.removeItem('sala'); mostrar('inicio'); });
socket.on('expulsado', () => { localStorage.removeItem('sala'); estado = null; mostrar('inicio'); toast('El anfitrión te sacó de la sala.'); });
socket.on('error_msg', toast);
socket.on('estado', (s) => {
  const fasePrev = estado?.game?.phase;
  estado = s;
  localStorage.setItem('sala', s.code);
  history.replaceState(null, '', `/?sala=${s.code}`);
  if (!s.game) { mostrar('lobby'); pintarLobby(); $('fin').classList.add('oculto'); ultimoAnuncio = null; return; }
  if (fasePrev !== s.game.phase) seleccion = null;
  if (!fasePrev && s.game) $('miCarta').classList.remove('tapada');
  mostrar('juego');
  pintarJuego();
});

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
mostrar('inicio');
