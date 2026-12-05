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
let multi = [];
let canal = 'todos';
let ultimoAnuncio = null;
let chatVisto = {};
let anuncioTimer = null;
let escala = 1;
let enviandoHasta = 0;
let ultimoLatido = null; // bloquea botones mientras se envía una acción

// ---------- Escalado 16:9 ----------
function escalar() {
  const s = Math.min(innerWidth / 1280, innerHeight / 720);
  escala = s;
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
['vidente', 'demonio_rey', 'cazador', 'acolito'].forEach((n, i) => {
  const im = document.createElement('img');
  im.src = img(n);
  im.style.left = 40 + i * 120 + 'px';
  im.style.top = 40 + (i % 2) * 120 + 'px';
  im.style.transform = `rotate(${(i - 1.5) * 6}deg)`;
  $('inicioCartas').appendChild(im);
});

// ---------- Inicio ----------
let genero = localStorage.getItem('genero') || 'm';
function pintarGenero() { document.querySelectorAll('#genero button').forEach((b) => b.classList.toggle('activo', b.dataset.g === genero)); }
document.querySelectorAll('#genero button').forEach((b) => b.onclick = () => { genero = b.dataset.g; localStorage.setItem('genero', genero); pintarGenero(); });
pintarGenero();
function nombre() {
  const n = $('nombre').value.trim();
  if (!n) { toast('Escribí tu nombre.'); return null; }
  localStorage.setItem('nombre', n);
  return n;
}
$('btnCrear').onclick = () => { const n = nombre(); if (n) { pantallaCompleta(); socket.emit('crear', { name: n, playerId, genero }); } };
$('btnUnirse').onclick = () => {
  const n = nombre(); const code = $('codigo').value.trim().toUpperCase();
  if (!n) return; if (code.length !== 4) return toast('El código tiene 4 letras.');
  pantallaCompleta();
  socket.emit('unirse', { code, name: n, playerId, genero });
};

// ---------- Lobby ----------
$('btnBot').onclick = () => socket.emit('agregar_bot');
$('btnEmpezar').onclick = () => socket.emit('empezar');
// Compartir la sala: el código solo, o una invitación con el enlace directo (en el celular abre WhatsApp, etc.)
const copiar = (texto, ok) => (navigator.clipboard ? navigator.clipboard.writeText(texto).then(() => toast(ok), () => toast(texto)) : toast(texto));
$('btnCopiarCodigo').onclick = $('lobbyCodigo').onclick = () => copiar(estado.code, `Código ${estado.code} copiado.`);
$('btnCopiar').onclick = () => {
  const url = `${location.origin}/?sala=${estado.code}`;
  const text = `Sumate a mi partida de Sombras sobre la Ciudad. Código de la sala: ${estado.code}`;
  if (navigator.share) navigator.share({ title: 'Sombras sobre la Ciudad', text, url }).catch(() => {});
  else copiar(`${text}\n${url}`, 'Invitación copiada: pegala en WhatsApp o donde quieras.');
};
const salir = () => { socket.emit('salir'); localStorage.removeItem('sala'); estado = null; history.replaceState(null, '', '/'); mostrar('inicio'); $('fin').classList.add('oculto'); };
$('btnSalir').onclick = salir;
$('btnFinSalir').onclick = salir;
$('btnRevancha').onclick = () => socket.emit('revancha', { repetir: false });
$('btnRepetir').onclick = () => socket.emit('revancha', { repetir: true });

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
  const misterio = comp.lista.filter((r) => estado.roles[r].team === 'misterio').length;
  $('compCuenta').textContent = `${comp.lista.length}/${n} · ${malos} demonio${malos === 1 ? '' : 's'} y ${comp.lista.length - malos - misterio} del pueblo` + (misterio ? ` · ${misterio} misterio` : '');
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
    const enPausa = !!comp.enPausa?.[id] && !cant;
    const bloqueado = enPausa || ((id === 'demonio_mayor' || id === 'acolito' || id === 'misterioso') && n < 10 && !cant);
    d.className = `rol ${r.team} ${cant ? 'activo' : ''} ${bloqueado ? 'bloqueado' : ''}`;
    d.style.backgroundImage = `url(${img(r.img)})`;
    d.title = r.desc;
    d.innerHTML = `<span class="bando ${r.team === 'demonios' ? 'malo' : r.team === 'misterio' ? 'misterio' : 'bueno'}">${r.team === 'demonios' ? 'Demonio' : r.team === 'misterio' ? 'Misterio' : 'Pueblo'}</span>${bloqueado ? `<span class="candado">${enPausa ? 'En pausa' : 'Desde 10 jugadores'}</span>` : ''}
      <div class="rol-pie"><div class="rol-nombre">${r.name}</div><div class="rol-ctl">${soyHost ? '<button data-d="-1">−</button>' : ''}<span>${cant}</span>${soyHost ? '<button data-d="1">+</button>' : ''}</div></div>`;
    d.querySelectorAll('button').forEach((b) => { b.onclick = (ev) => { ev.stopPropagation(); socket.emit('rol_cambiar', { roleId: id, delta: +b.dataset.d }); }; if (bloqueado && b.dataset.d === '1') b.disabled = true; });
    d.insertAdjacentHTML('beforeend', '<span class="ver-ficha" aria-hidden="true">i</span>');
    d.onclick = () => window.mostrarFicha?.(id, { bloqueado, enPausa });
    grid.appendChild(d);
  }
}

// ---------- Juego ----------
$('miCarta').onclick = () => { $('miCarta').classList.toggle('tapada'); window.Sonido?.tocar('carta'); };

const FASES = { night: 'Noche', day: 'Día', vote: 'Votación', shot: 'El último disparo', end: 'Fin' };

function pintarJuego() {
  const g = estado.game;
  const yo = g.yo;
  document.body.classList.toggle('noche', g.phase === 'night');
  document.body.classList.toggle('dia', g.phase !== 'night');
  document.body.classList.toggle('votacion', g.phase === 'vote' || g.phase === 'shot');

  // Carta
  $('miImg').src = img(yo.role.img);
  $('miRol').textContent = yo.role.name;
  $('miEquipo').textContent = yo.role.team === 'demonios' ? 'Bando: Demonios' : yo.role.team === 'misterio' ? 'Bando: lo decide tu carta' : 'Bando: Pueblo';
  $('miEquipo').className = 'equipo-' + yo.role.team;
  if (yo.esRey) $('miEquipo').textContent += ' · Ahora sos el Demonio Rey';
  $('miDesc').textContent = yo.alive ? yo.role.desc : yo.desaparecido ? 'Estás desaparecid' + (g.jugadores.find((x) => x.id === yo.id)?.genero === 'f' ? 'a' : 'o') + '. ' + cuandoVuelvo(yo, g) : 'Estás muerto/a. Podés seguir mirando y hablar con los otros muertos.';
  const enJuego = (yo.composicion || estado.composicion.lista).map((r) => estado.roles[r].name);
  $('misNotas').innerHTML = yo.privado.map((t) => `<p>• ${esc(t)}</p>`).join('') +
    `<p style="color:var(--tenue)">En esta partida: ${esc(enJuego.join(', '))}.</p>`;

  $('fase').textContent = `${FASES[g.phase]} ${['night', 'day', 'vote'].includes(g.phase) ? g.round : ''}`;

  // Mesa
  const mesa = $('mesa');
  mesa.classList.toggle('muchos', g.jugadores.length > 8);
  mesa.innerHTML = '';
  const acc = g.accion;
  const elegibles = new Set(
    (g.phase === 'night' || g.phase === 'shot') && acc?.targets ? acc.targets :
    g.phase === 'vote' && yo.alive && g.miVoto === undefined ? g.jugadores.filter((p) => p.alive && p.id !== yo.id).map((p) => p.id) : []
  );
  if (seleccion && !elegibles.has(seleccion)) seleccion = null;
  multi = multi.filter((x) => elegibles.has(x));
  const esMulti = acc?.type === 'compare' || acc?.type === 'kill2';
  // demonios: quién marcó a quién esta noche (lo ven solo ellos)
  const marcadoPor = {};
  for (const [dem, t] of Object.entries(g.marcasDemonios || {})) (marcadoPor[t] ||= []).push(dem === yo.id ? 'vos' : g.jugadores.find((x) => x.id === dem)?.name || '?');
  const votosPrevios = {};
  if (g.phase === 'day' && g.ultimosVotos) for (const t of Object.values(g.ultimosVotos)) if (t) votosPrevios[t] = (votosPrevios[t] || 0) + 1;

  for (const p of g.jugadores) {
    const d = document.createElement('div');
    d.dataset.id = p.id;
    d.className = 'silla' + (p.id === yo.id ? ' yo' : '') + (p.estado === 'muerto' ? ' muerto' : '') + (p.estado === 'desaparecido' ? ' cartel' : '') +
      (p.revelado ? ' revelado' : '') + (elegibles.has(p.id) ? ' elegible' : '') + ((esMulti ? multi.includes(p.id) : seleccion === p.id) ? ' elegida' : '') +
      // marcas que solo ve quien usó la habilidad
      (g.phase === 'night' && protegidaNoche?.round === g.round && protegidaNoche.id === p.id && p.alive ? ' bendecida' : '') +
      (yo.roleId === 'medico' && yo.paciente === p.id && p.alive ? ' paciente' : '') +
      (yo.roleId === 'acolito' && p.conocido === 'demonio_mayor' && p.alive ? ' pentagrama' : '');
    const yoTxt = p.id === yo.id ? ' (vos)' : '';
    if (p.estado === 'desaparecido') {
      d.style.backgroundImage = `url(assets/cartel_${p.genero === 'f' ? 'f' : 'm'}.webp)`;
      d.innerHTML = `<div class="nombre">${esc(p.name)}${yoTxt}</div>`;
    } else {
      let info = '';
      if (p.conocido) {
        if (p.conocido === 'malo') info = '<span class="malo">Malo</span>';
        else if (p.conocido === 'bueno') info = '<span class="bueno">Bueno</span>';
        else if (p.conocido === 'no_demonio') info = '<span style="color:#d8c79f">No es demonio</span>';
        else if (p.id !== yo.id) info = `<span class="${estado.roles[p.conocido].team === 'demonios' ? 'malo' : 'bueno'}">${estado.roles[p.conocido].name}</span>`;
      }
      if (yo.pista?.includes(p.id) && !info) info = '<span style="color:#d8c79f">¿bueno o malo?</span>';
      let avatar = `<div class="avatar">${p.isBot ? '⚙' : esc(p.name[0].toUpperCase())}</div>`;
      if (p.estado === 'muerto') {
        if (p.revelado) {
          avatar = `<div class="avatar" style="background-image:url(${img(p.imgRevelada)})"></div>`;
          const fem = p.genero === 'f' ? 'a' : 'o';
          const causa = p.revelado === 'loco' && p.creia ? 'Creía ser ' + estado.roles[p.creia].name
            : p.causa === 'exorcismo' ? 'Exorcizad' + fem + ': era un demonio' : p.causa === 'disparo' ? 'Abatid' + fem + ' por el Cazador'
            : p.causa === 'ejecutado' ? (p.revelado === 'cazador' ? 'Ejecutad' + fem + '. Disparó antes de caer' : p.revelado === 'acolito' ? 'Ejecutad' + fem + ': era un traidor' : p.revelado === 'viajero' ? 'Ejecutad' + fem + '. Nadie l' + fem + ' conocía' : 'Ejecutad' + fem + ': era un demonio')
            : p.revelado === 'acolito' ? 'Marcas del pacto: traidor' : p.revelado === 'viajero' ? 'Marcas de demonio. Un reloj y una nota' : 'Marcas de demonio';
          info = `<span class="rol-muerto">${estado.roles[p.revelado].name}</span><span class="causa">${causa}</span>`;
        } else info = info || '<span class="causa">Ejecutad' + (p.genero === 'f' ? 'a' : 'o') + '. No era un demonio</span>';
      }
      const orden = acc?.type === 'kill2' && multi.includes(p.id) ? `<span class="orden">${multi.indexOf(p.id) === 0 ? 'Colectivo' : 'Personal'}</span>` : '';
      d.innerHTML = `${orden}${avatar}<div class="nombre">${esc(p.name)}${yoTxt}</div><div class="info">${info}</div>` +
        (p.listo && p.alive ? '<span class="listo">✓</span>' : '') +
        (marcadoPor[p.id] && p.alive ? `<span class="marca-dem">${marcadoPor[p.id].map(esc).join(', ')}</span>` : '') +
        (votosPrevios[p.id] ? `<span class="votos">${votosPrevios[p.id]} voto${votosPrevios[p.id] === 1 ? '' : 's'}</span>` : '') +
        (p.estado === 'muerto' && p.causa !== 'ejecutado' ? '<div class="sangre"></div>' : '');
    }
    if (elegibles.has(p.id)) d.onclick = () => {
      if (esMulti) multi = multi.includes(p.id) ? multi.filter((x) => x !== p.id) : [...multi, p.id].slice(-2);
      else seleccion = p.id;
      pintarJuego();
    };
    mesa.appendChild(d);
  }
  tableroDetective(mesa, yo, g);

  pintarAccion();
  pintarChat();

  // Al recibir la carta, el personaje se presenta con su frase (assets/sonidos/rol_<personaje>.mp3)
  if (!rolPresentado && g.yo) {
    rolPresentado = true;
    if (g.round === 1 && g.phase === 'night' && window.Sonido?.tiene('rol_' + g.yo.roleId)) window.Sonido.tocar('rol_' + g.yo.roleId, 1.8, 1);
  }
  if (g.yo?.destino && destinoVisto !== g.yo.destino.seq + ':' + g.yo.destino.rol) {
    destinoVisto = g.yo.destino.seq + ':' + g.yo.destino.rol;
    if (g.phase === 'night') mostrarDestino(g.yo.destino);
  }
  if (g.amanecer && g.amanecer.seq !== ultimoAnuncio) {
    ultimoAnuncio = g.amanecer.seq;
    if (g.phase !== 'end') mostrarAmanecer(g.amanecer);
  }
  efectosDeEstado(g); // después del anuncio: si se abrió, los efectos esperan a que lo cierren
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
  if (g.phase === 'shot') {
    const a = g.accion;
    const caz = nombreDe(g.cazadorPendiente);
    if (g.cazadorPendiente !== yo.id) t = `¡${caz} era el Cazador! Con la soga al cuello, levanta su ballesta y apunta…`;
    else if (g.accionEnviada || !a) t = 'Tu dedo aprieta el gatillo…';
    else {
      t = a.prompt + (seleccion ? ` Apuntás a ${nombreDe(seleccion)}.` : ' Tocá a un jugador.');
      const b = boton('Disparar', () => { enviarAccion({ target: seleccion }); seleccion = null; });
      b.disabled = !seleccion;
      boton('No disparar', () => enviarAccion({ skip: true }), 'sec');
    }
  } else if (!yo.alive) t = yo.desaparecido ? 'Te perdiste en la niebla. ' + cuandoVuelvo(yo, g) : 'Estás fuera de la partida. Mirá cómo sigue y charlá con los muertos.';
  else if (g.phase === 'night') {
    const a = g.accion;
    const ds = g.marcasDemonios;
    if ((g.accionEnviada || !a) && ds) {
      const elegida = Object.values(ds)[0];
      t = elegida ? `Quedó elegida ${nombreDe(elegida)}. Esperá a que termine la noche…` : 'Listo. Esperá a que termine la noche…';
    } else if (g.accionEnviada || !a) t = 'Listo. Esperá a que termine la noche…';
    else if (a.type === 'destino') {
      // Hombre Misterioso: dos cartas boca abajo
      t = a.prompt;
      boton('?', () => elegirDestino(0), 'carta-oculta');
      boton('?', () => elegirDestino(1), 'carta-oculta');
    } else if (a.marcar) {
      // marcar a la víctima a la vista de los compañeros; se puede cambiar hasta que coincidan
      const mia = ds?.[yo.id];
      const companeros = g.jugadores.filter((p) => p.alive && p.id !== yo.id && ['demonio_mayor', 'demonio_menor'].includes(p.conocido));
      const faltan = companeros.filter((p) => ds?.[p.id] !== mia || !mia);
      t = a.prompt + (mia ? ` Tu marca: ${nombreDe(mia)}.` : '') +
        (mia && faltan.length ? ` Esperando a ${faltan.map((p) => p.name).join(' y ')}.` : '') +
        (seleccion && seleccion !== mia ? ` Tocaste a ${nombreDe(seleccion)}.` : '');
      const b = boton(mia ? 'Cambiar mi marca' : 'Marcar', () => { enviarAccion({ target: seleccion }); seleccion = null; });
      b.disabled = !seleccion || seleccion === mia;
    } else if (a.type === 'none') { t = a.prompt; boton('Listo', () => enviarAccion({ skip: true })); }
    else if (a.type === 'rewind') {
      t = a.prompt;
      boton('Usar el reloj', () => enviarAccion({ use: true }));
      boton('Esta noche no', () => enviarAccion({ use: false }), 'sec');
    } else if (a.type === 'kill2') {
      t = a.prompt + (multi.length ? ` Colectivo: ${nombreDe(multi[0])}.` : '') + (multi[1] ? ` Personal: ${nombreDe(multi[1])}.` : '');
      const b = boton('Atacar', () => { enviarAccion({ targets: multi }); multi = []; });
      b.disabled = multi.length !== 2;
    } else if (a.type === 'compare') {
      t = a.prompt + (multi.length ? ` Elegiste a ${multi.map(nombreDe).join(' y ')}.` : ' Tocá a dos jugadores.');
      const b = boton('Comparar', () => { enviarAccion({ targets: multi }); multi = []; });
      b.disabled = multi.length !== 2;
    } else {
      t = a.prompt + (seleccion ? ` Elegiste a ${nombreDe(seleccion)}.` : ' Tocá a un jugador.');
      const b = boton('Confirmar', () => { enviarAccion({ target: seleccion }); seleccion = null; });
      b.disabled = !seleccion;
      if (a.optional) boton('No hacer nada', () => enviarAccion({ skip: true }), 'sec');
    }
  } else if (g.phase === 'day') {
    const listo = estado.listosDia.includes(yo.id);
    t = 'Debatan en el chat: ¿quiénes son los demonios? Cuando estén todos listos, se vota.';
    const b = boton(listo ? 'Esperando a los demás…' : 'Listo para votar', () => socket.emit('listo_dia'));
    b.disabled = listo;
  } else if (g.phase === 'vote') {
    if (g.miVoto !== undefined) t = g.miVoto ? `Votaste a ${nombreDe(g.miVoto)}. Esperando al resto…` : 'Te abstuviste. Esperando al resto…';
    else {
      t = 'Votá a quién ejecutar.' + (seleccion ? ` Elegiste a ${nombreDe(seleccion)}.` : ' Tocá a un jugador.');
      const b = boton('Votar', () => { window.Sonido?.tocar('sello'); socket.emit('votar', { target: seleccion }); seleccion = null; });
      b.disabled = !seleccion;
      boton('Abstenerme', () => { window.Sonido?.tocar('sello', 0, 0.5); socket.emit('votar', { target: null }); }, 'sec');
    }
  }
  $('accionTexto').textContent = t;
  if (Date.now() < enviandoHasta) document.querySelectorAll('#accionBotones .btn').forEach((b) => { b.disabled = true; });
}

function pintarChat() {
  const disponibles = [...new Set(estado.chat.map((m) => m.canal).concat('todos'))];
  const g = estado.game;
  if (g && !g.yo.alive && !g.yo.desaparecido) disponibles.includes('muertos') || disponibles.push('muertos');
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
  const enNiebla = g && g.phase !== 'end' && g.yo.desaparecido;
  const bloqueado = enNiebla || (g && g.phase === 'night' && canal === 'todos' && g.yo.alive);
  $('chatInput').disabled = bloqueado;
  $('chatInput').placeholder = enNiebla ? 'Perdido en la niebla: nadie te escucha…' : bloqueado ? 'De noche el pueblo duerme…' : 'Escribí…';
}
$('chatForm').onsubmit = (e) => {
  e.preventDefault();
  const text = $('chatInput').value.trim();
  if (!text) return;
  socket.emit('chat', { text, canal });
  $('chatInput').value = '';
};

// Narración del amanecer / veredicto con cartas de lo ocurrido
let rolPresentado = false;
function sonidoAmanecer(am) {
  const S = window.Sonido;
  if (!S) return;
  const tipos = new Set(am.eventos.map((e) => e.tipo));
  // La Médium escucha a los muertos responder su pregunta (solo ella)
  const su = estado.game.yo?.susurro;
  if (su && su.seq === am.seq && S.tiene('susurro_' + su.tipo)) S.tocar('susurro_' + su.tipo, 0.4, 1);
  if (am.tipo === 'amanecer') {
    S.tocar('campana', 0, 0.55);
    // cada muerto de la noche (hasta dos, con el Doble sacrificio) con su propio grito
    am.eventos.filter((e) => e.tipo === 'muerto').slice(0, 2).forEach((e, i) => sonidoMuerte(e, 1.0 + i * 1.8));
    const exo = am.eventos.find((e) => e.tipo === 'exorcizado');
    if (exo) {
      const t = tipos.has('muerto') ? 3.5 : 1.0;
      S.tocar('exorcismo', t);
      sonidoDemonioCae(exo, t + 0.6, true);
    }
    if (tipos.has('salvado') || tipos.has('regreso')) S.tocar('proteger', 1.0, 0.7);
    // desaparecidos (los de esta noche o los que siguen perdidos): solo el murmullo del pueblo
    const hayDesaparecidos = tipos.has('desaparecido') || estado.game.jugadores.some((p) => p.estado === 'desaparecido');
    if (hayDesaparecidos) S.tocar('murmullo_desaparecido', tipos.has('muerto') ? 3.8 : 1.2, 0.75);
    else S.tocar('multitud_dia', 4.0, 0.6);
    return;
  }
  if (am.tipo === 'veredicto') {
    const ej = am.eventos.find((e) => e.tipo === 'ejecutado');
    if (ej) S.tocar('horca');
    // cae un demonio: ruge y la plaza estalla entre bronca, sorpresa y alivio
    // solo los demonios de verdad rugen: el Acólito es humano y tiene su propia escena (marcas y gritos de traidor)
    const esDemonio = ['demonio_mayor', 'demonio_menor'].includes(ej?.roleId);
    if (ej?.roleId && !esDemonio) sonidoMuerte(ej, 0.8);
    else if (ej?.roleId) { sonidoDemonioCae(ej, 0.8); S.tocar('plaza_victoria', 2.6, 0.9); }
    return;
  }
  if (am.tipo === 'disparo') {
    S.tocar('ballesta', 0.2);
    const bal = am.eventos.find((e) => e.tipo === 'baleado');
    if (bal) {
      if (['demonio_mayor', 'demonio_menor'].includes(bal.roleId)) sonidoDemonioCae(bal, 0.8);
      else sonidoMuerte(bal, 0.8);
    }
  }
}

// Grito de quien muere: el Acólito tiene el suyo; para el resto, el grito de mujer
function sonidoMuerte(e, t) {
  const S = window.Sonido;
  if (e.roleId === 'acolito') {
    // descubren las marcas: muere el traidor, el pueblo se indigna y le grita
    S.tocar('muerte_acolito', t, 0.95);
    // la plaza llena de gente murmura de fondo durante toda la escena
    S.tocar('multitud_dia', Math.max(0, t - 0.3), 0.75);
    S.tocar('multitud_dia', t + 7.8, 0.6);
    S.tocar('grito_mujer', t + 0.4, 0.7);
    S.tocar('multitud_enojo', t + 0.9, 0.8);
    S.tocar('gritos_traidor', t + 1.4, 1);
  } else if (e.roleId === 'loco' && (e.creia === 'acolito' || e.creia === 'viajero')) {
    // el pueblo descubre que era todo inventado: grito y después un murmullo incómodo
    S.tocar('grito_mujer', t, 0.75);
    S.tocar('murmullo_desaparecido', t + 1.6, 0.8);
  } else if (e.roleId === 'viajero') {
    // grito, y después silencio raro: el tic tac del reloj y el pueblo murmurando sin entender
    S.tocar('grito_mujer', t, 0.75);
    S.tocar('reloj', t + 1.6, 0.85);
    S.tocar('murmullo_desaparecido', t + 2.2, 0.8);
  } else S.tocar('grito_mujer', t, 0.75);
}
// Un demonio cae: el Rey exorcizado aúlla, los demás rugen
function sonidoDemonioCae(e, t, exorcizado = false) {
  const S = window.Sonido;
  if (e.roleId === 'demonio_mayor' && exorcizado) S.tocar('grito_rey', t, 1);
  else {
    S.tocar('rugido_demonio', t, 0.9);
    setTimeout(() => S.detener('rugido_demonio', 1.5), (t + 7) * 1000); // largo: se apaga a los 7 s
  }
}

function mostrarAmanecer(am) {
  sonidoAmanecer(am);
  const cartas = am.eventos.filter((e) => e.id).map((e) => {
    const f = e.genero === 'f';
    // el Acólito muere: el pueblo descubre las marcas del pacto en su cuerpo
    if (e.roleId === 'acolito' && ['muerto', 'ejecutado', 'baleado'].includes(e.tipo)) {
      // dos cartas juntas: la del Acólito y, al lado, las marcas que lo delataron
      const carta = `<div class="evento carta-muerte"><img src="${img('acolito')}">${e.tipo === 'muerto' ? '<div class="rastro"></div>' : ''}${e.tipo === 'baleado' ? '<div class="virote"></div>' : ''}<div class="ev-pie"><div class="ev-nombre">${esc(e.name)}</div><div class="ev-rol">${esc(estado.roles[e.roleId].name)}</div><div class="ev-marca">¡Traidor${f ? 'a' : ''}!</div></div></div>`;
      const marcas = `<div class="evento carta-muerte carta-traidor"><img src="${img(e.img)}"><div class="ev-pie"><div class="ev-nombre">Descubiert${f ? 'a' : 'o'}</div><div class="ev-rol">Las marcas del pacto</div><div class="ev-marca">Pentagrama a fuego</div></div></div>`;
      return carta + marcas;
    }
    // el Habitante Loco muere: se descubre que sus poderes nunca existieron
    if (e.roleId === 'loco' && ['muerto', 'ejecutado', 'baleado'].includes(e.tipo)) {
      const creia = e.creia ? (['vidente', 'sacerdotisa'].includes(e.creia) ? 'la ' : 'el ') + estado.roles[e.creia].name : 'otro';
      const pie = (n, r, m) => `<div class="ev-pie"><div class="ev-nombre">${n}</div><div class="ev-rol">${r}</div><div class="ev-marca">${m}</div></div>`;
      const retrato = `<div class="evento carta-muerte carta-loco"><img src="${img('habitante_loco')}">${e.tipo === 'muerto' ? '<div class="rastro"></div>' : ''}${e.tipo === 'baleado' ? '<div class="virote"></div>' : ''}${pie(esc(e.name), esc(estado.roles[e.roleId].name), `Creía ser ${esc(creia)}`)}</div>`;
      // se creía el Acólito: las "marcas del pacto" eran de tinta
      if (e.creia === 'acolito') return retrato + `<div class="evento carta-muerte carta-loco v2 carta-falsa"><img src="${img(e.img)}">${pie('Al revisarl' + (f ? 'a' : 'o'), 'Marcas de tinta', 'Se corren con agua')}</div>`;
      // se creía el Viajero: un reloj de juguete y una nota que lo dice todo
      if (e.creia === 'viajero') return retrato.replace('carta-loco"', 'carta-loco carta-angosta"') +
        `<div class="evento carta-muerte carta-loco carta-angosta carta-objeto v2"><img src="${img('loco_reloj')}">${pie('En su muñeca', 'Un reloj de juguete', 'No marca la hora')}</div>` +
        `<div class="evento carta-muerte carta-loco carta-angosta carta-objeto v3"><img src="${img('loco_nota')}">${pie('En su bolsillo', 'Una nota', '«Soy un viajero del tiempo»')}</div>`;
      return `<div class="evento carta-muerte carta-loco"><img src="${img(e.img)}">${e.tipo === 'muerto' ? '<div class="rastro"></div>' : ''}${e.tipo === 'baleado' ? '<div class="virote"></div>' : ''}<div class="ev-pie"><div class="ev-nombre">${esc(e.name)}</div><div class="ev-rol">${esc(estado.roles[e.roleId].name)}</div><div class="ev-marca">Creía ser ${esc(creia)}</div></div></div>`;
    }
    // el Viajero muere: su retrato, el cuerpo, el reloj imposible y la nota que nadie entiende
    if (e.roleId === 'viajero' && ['muerto', 'ejecutado', 'baleado'].includes(e.tipo)) {
      const pie = (n, r, m) => `<div class="ev-pie"><div class="ev-nombre">${n}</div><div class="ev-rol">${r}</div><div class="ev-marca">${m}</div></div>`;
      return `<div class="evento carta-muerte carta-angosta"><img src="${img('viajero')}">${e.tipo === 'muerto' ? '<div class="rastro"></div>' : ''}${e.tipo === 'baleado' ? '<div class="virote"></div>' : ''}${pie(esc(e.name), esc(estado.roles[e.roleId].name), '¿De dónde vino?')}</div>`
        + `<div class="evento carta-muerte carta-viajero carta-angosta v2"><img src="${img(e.img)}">${pie('Forastero', 'Sin pasado', `Nadie l${f ? 'a' : 'o'} conocía`)}</div>`
        + `<div class="evento carta-muerte carta-viajero carta-angosta carta-objeto v3"><img src="${img('viajero_reloj')}">${pie('En su muñeca', 'Un reloj extraño', 'Gira hacia atrás')}</div>`
        + `<div class="evento carta-muerte carta-viajero carta-angosta carta-objeto v4"><img src="${img('viajero_nota')}">${pie('En su bolsillo', 'Una nota', 'Nadie la entiende')}</div>`;
    }
    if (e.tipo === 'desaparecido') return `<div class="evento cartel-foto"><img src="assets/cartel_${f ? 'f' : 'm'}.webp" alt="${f ? 'Desaparecida' : 'Desaparecido'}"><div class="cartel-texto"><span>Se busca a <b>${esc(e.name)}</b>,<br>vist${f ? 'a' : 'o'} por última vez anoche.</span></div></div>`;
    if (e.tipo === 'muerto' || e.tipo === 'exorcizado') return `<div class="evento carta-muerte${e.tipo === 'exorcizado' ? ' carta-exorcizada' : ''}"><img src="${img(e.img)}">${e.tipo === 'muerto' ? '<div class="rastro"></div>' : ''}<div class="ev-pie"><div class="ev-nombre">${esc(e.name)}</div><div class="ev-rol">${esc(estado.roles[e.roleId].name)}</div><div class="ev-marca">${e.tipo === 'exorcizado' ? '¡Era un demonio! Expulsado por el exorcismo' : 'Marcas de demonio'}</div></div>${e.tipo === 'exorcizado' ? '<div class="humo"><i></i><i></i><i></i><i></i></div>' : ''}</div>`;
    if (e.tipo === 'ejecutado' && e.roleId) return `<div class="evento carta-muerte"><img src="${img(e.img)}"><div class="rastro"></div><div class="ev-pie"><div class="ev-nombre">${esc(e.name)}</div><div class="ev-rol">${esc(estado.roles[e.roleId].name)}</div><div class="ev-marca">¡Era un demonio!</div></div></div>`;
    if (e.tipo === 'cazador') return `<div class="evento carta-muerte carta-cazador"><img src="${img(e.img)}"><div class="ev-pie"><div class="ev-nombre">${esc(e.name)}</div><div class="ev-rol">${esc(estado.roles[e.roleId].name)}</div><div class="ev-marca">Disparó antes de caer</div></div></div>`;
    if (e.tipo === 'baleado') return `<div class="evento carta-muerte carta-baleado"><img src="${img(e.img)}"><div class="virote"></div><div class="ev-pie"><div class="ev-nombre">${esc(e.name)}</div><div class="ev-rol">${esc(estado.roles[e.roleId].name)}</div><div class="ev-marca">${estado.roles[e.roleId].team === 'demonios' ? '¡Era un demonio!' : 'Atravesad' + (f ? 'a' : 'o') + ' por el virote'}</div></div></div>`;
    if (e.tipo === 'ejecutado' && e.roleId === 'cazador') return '';
    // ejecutado sin revelar: la horca vacía; nadie sabe qué era
    if (e.tipo === 'ejecutado') return `<div class="evento carta-muerte carta-ejecutado"><img src="${img('ejecutado')}"><div class="ev-pie"><div class="ev-nombre">${esc(e.name)}</div><div class="ev-rol">¿?</div><div class="ev-marca">${f ? 'Ejecutada' : 'Ejecutado'}. No era un demonio</div></div></div>`;
    return `<div class="evento carta-milagro"><div class="ev-nombre">${esc(e.name)}</div><div class="ev-marca">${e.tipo === 'regreso' ? 'Regresó de la niebla. No recuerda qué le pasó' : 'Volvió de la muerte'}</div></div>`;
  }).join('');
  const titulo = { noche: 'Cae la noche', amanecer: 'Amanecer', veredicto: 'El veredicto del pueblo', disparo: 'El último disparo', fin: '' }[am.tipo] || '';
  $('anuncioTexto').innerHTML = `<div class="an-titulo">${titulo}</div>${cartas ? `<div class="eventos">${cartas}</div>` : ''}` +
    `<p class="an-relato">${esc(am.texto)}</p>` + (am.despues ? `<p class="an-relato an-noche">${esc(am.despues)}</p>` : '') +
    '<p class="an-tocar">Tocá para continuar</p>';
  $('anuncio').className = 'tipo-' + am.tipo;
  clearTimeout(anuncioTimer); // ya no se cierra solo: el jugador lo cierra al tocar, para leer con calma
}
$('anuncio').onclick = () => {
  $('anuncio').classList.add('oculto');
  if (estado?.espera === 'leer') socket.emit('continuar'); // paso a paso: al terminar de leer, sigue la partida
  actualizarEspera();
  soltarFx();
};

// Fuera de la partida y sin humanos vivos: elegir cómo seguir mirando
function actualizarEspera() {
  const esp = estado?.game && estado.game.phase !== 'end' ? estado.espera : null;
  const anuncioAbierto = !$('anuncio').classList.contains('oculto');
  const yaRespondi = !!estado?.respondi; // con varios mirando, ya contesté y espero a los demás
  $('modoMuerto').classList.toggle('oculto', esp !== 'elegir' || anuncioAbierto || yaRespondi);
  $('pasoBarra').classList.toggle('oculto', esp !== 'leer' || anuncioAbierto || yaRespondi);
}
document.querySelectorAll('#modoMuerto .mm-op').forEach((b) => { b.onclick = () => { socket.emit('modo_muerto', { modo: b.dataset.modo }); $('modoMuerto').classList.add('oculto'); }; });
$('btnContinuar').onclick = () => { socket.emit('continuar'); $('pasoBarra').classList.add('oculto'); };
$('btnResumirResto').onclick = () => { socket.emit('modo_muerto', { modo: 'resumir' }); $('pasoBarra').classList.add('oculto'); };

// Pequeñas animaciones al usar una habilidad
function efecto(tipo, targetId) {
  const capa = document.createElement('div');
  capa.className = 'fx fx-' + tipo;
  const st = $('stage').getBoundingClientRect();
  const silla = targetId && document.querySelector(`.silla[data-id="${targetId}"]`);
  if (silla) {
    const r = silla.getBoundingClientRect();
    Object.assign(capa.style, { left: (r.left - st.left) / escala + 'px', top: (r.top - st.top) / escala + 'px', width: r.width / escala + 'px', height: r.height / escala + 'px' });
  } else Object.assign(capa.style, { left: '440px', top: '160px', width: '400px', height: '400px' });
  const dibujos = {
    kill: '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M18 8 L62 92"/><path d="M38 4 L80 90"/><path d="M58 6 L96 82"/></svg><div class="gotas"><i></i><i></i><i></i></div>',
    protect: '<div class="halo"></div><div class="plumas"><i></i><i></i><i></i><i></i></div>',
    cuernos: '<svg viewBox="0 0 100 100"><path class="cuerno" d="M30 62 Q14 40 22 12 Q30 34 44 50"/><path class="cuerno" d="M70 62 Q86 40 78 12 Q70 34 56 50"/><circle class="sello-demonio" cx="50" cy="62" r="20"/><path class="sello-demonio" d="M50 44 L58 72 L36 55 L64 55 L42 72 Z"/></svg><div class="brasas"><i></i><i></i><i></i><i></i><i></i></div>',
    pala: '<div class="tierra"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div><svg viewBox="0 0 100 100"><g class="pala"><line x1="62" y1="6" x2="44" y2="58"/><path d="M36 54 L54 60 L46 84 Q38 90 32 82 Z"/><line x1="56" y1="6" x2="70" y2="10"/></g></svg>',
    pista: '<div class="interrogante">?</div>',
    pentagrama: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40"/><path d="M50 12 L72 82 L14 38 L86 38 L28 82 Z"/></svg>',
    frasco: '<div class="brillo-verde"></div><div class="burbujas"><i></i><i></i><i></i><i></i><i></i></div>',
    track: '<svg viewBox="0 0 100 100"><circle class="lupa" cx="42" cy="42" r="24"/><line class="lupa" x1="60" y1="60" x2="88" y2="88"/></svg><div class="huellas"><i></i><i></i><i></i><i></i></div>',
    inspect: '<div class="espectros"><i></i><i></i><i></i><i></i></div><svg viewBox="0 0 100 60"><path class="ojo" d="M5 30 Q50 -10 95 30 Q50 70 5 30Z"/><circle cx="50" cy="30" r="12"/></svg>',
    exorcise: '<div class="cruz"></div><div class="destello"></div><div class="agua">' + '<i></i>'.repeat(10) + '</div>',
    rewind: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44"/><line class="aguja" x1="50" y1="50" x2="50" y2="14"/><line x1="50" y1="50" x2="72" y2="50"/></svg>',
    shoot: '<svg viewBox="0 0 100 100"><line class="virote-fx" x1="-40" y1="50" x2="70" y2="50"/><path class="punta" d="M70 42 L86 50 L70 58Z"/></svg><div class="gotas"><i></i><i></i><i></i></div>',
    heal: '<svg class="mascara" viewBox="0 0 100 100"><path d="M24 26 Q42 14 58 28 Q64 40 66 48 Q80 62 96 84 Q72 76 56 70 Q34 66 26 52 Q20 38 24 26 Z"/><circle cx="38" cy="36" r="7"/><circle cx="52" cy="40" r="6"/></svg><div class="burbujas"><i></i><i></i><i></i><i></i><i></i></div>',
  };
  capa.innerHTML = dibujos[tipo] || '';
  const sonidos = { kill: 'garras', protect: 'proteger', inspect: 'vision', exorcise: 'exorcismo', rewind: 'reloj', heal: 'burbujas', track: 'pasos', shoot: 'ballesta', frasco: 'burbujas' };
  if (sonidos[tipo]) window.Sonido?.tocar(sonidos[tipo]);
  // capas extra: el rugido del demonio al atacar y los lamentos de los muertos cuando pregunta la Médium
  if (tipo === 'kill' || tipo === 'cuernos') window.Sonido?.tocar('rugido_corto', 0.25, tipo === 'cuernos' ? 0.9 : 0.6);
  if (tipo === 'inspect') { window.Sonido?.tocar('lamentos_vidente', 0, 0.55); setTimeout(() => window.Sonido?.detener('lamentos_vidente', 2.5), 8000); }
  $('stage').appendChild(capa);
  // el reloj del Viajero tiñe toda la mesa de sepia: el tiempo retrocede
  if (tipo === 'rewind') { $('stage').classList.add('sepia'); setTimeout(() => $('stage').classList.remove('sepia'), 1900); }
  setTimeout(() => capa.remove(), 2800);
}

// Viajero del Tiempo: aparece su reloj, las agujas giran hacia atrás cada vez más rápido
// y el reloj se desarma pieza por pieza mientras el tiempo retrocede.
const PIEZAS_RELOJ = [[1, 0, -462, 373, 291], [2, -148, -348, 39, 37], [3, 150, -348, 40, 37], [4, 0, -278, 344, 91], [5, 254, -286, 27, 63], [6, -254, -285, 27, 62], [7, -259, 12, 138, 569], [8, 262, 12, 139, 569], [9, -2, 2, 501, 506], [10, 0, 0, 422, 426], [11, 324, -168, 54, 37], [12, -324, -165, 55, 38], [13, -374, 10, 97, 247], [14, 410, 9, 158, 218], [15, 544, 4, 73, 142], [16, -512, 12, 58, 76], [17, -448, 10, 15, 61], [18, -327, 190, 58, 37], [19, 326, 191, 56, 38], [20, 0, 284, 347, 95], [21, -258, 290, 27, 68], [22, 256, 290, 27, 67], [23, 0, 498, 382, 345]]; // [n, x e y del centro respecto de la esfera, ancho, alto] en el dibujo original
// La cuenta regresiva de la niebla, para el que está desaparecido
function cuandoVuelvo(yo, g) {
  const n = yo.vuelveEn;
  if (n == null) return 'Vas a volver en unas noches.';
  if (n <= 1) return g.phase === 'night' ? 'Esta es tu última noche en la niebla: volvés al amanecer.' : 'Te falta una sola noche: volvés con el próximo amanecer.';
  return `Faltan ${n} noches para que vuelvas.`;
}

function relojViajero() {
  const capa = document.createElement('div');
  capa.className = 'fx-reloj';
  const E = 0.455, K = 0.7, LEJOS = 1.75; // escala en pantalla, armado (piezas juntas) y desarmado
  const piezas = PIEZAS_RELOJ.map(([n, x, y, w, h], i) => {
    const giro = ((n * 47) % 140) - 70 + (x < 0 ? -40 : 40);
    return `<img class="pieza" src="assets/reloj/piezas/${String(n).padStart(2, '0')}.webp" style="width:${w * E}px;height:${h * E}px;` +
      `--x0:${x * E * K}px;--y0:${y * E * K}px;--x1:${x * E * LEJOS}px;--y1:${y * E * LEJOS + 60}px;--r:${giro}deg;z-index:${n === 9 || n === 10 ? 1 : 2};animation-delay:${4.7 + (i % 5) * 0.03}s" alt="">`;
  }).join('');
  capa.innerHTML = `<div class="reloj-velo"></div><div class="reloj-brillo"></div><div class="reloj-entero"><img class="reloj-cuerpo" src="assets/reloj/reloj.webp" alt="">` +
    `<img class="aguja h" src="assets/reloj/aguja_h.webp" alt=""><img class="aguja m" src="assets/reloj/aguja_m.webp" alt=""><img class="eje" src="assets/reloj/eje.webp" alt=""></div>` +
    `<div class="reloj-piezas">${piezas}</div><div class="reloj-destello"></div>`;
  $('stage').appendChild(capa);
  // arranca a color y se va tiñendo de sepia mientras las agujas retroceden; termina en sepia
  $('stage').classList.remove('sepia');
  $('stage').classList.add('sepia-reloj');
  const S = window.Sonido;
  S?.tocar('reloj', 0, 1);
  S?.tocar('reloj', 1.6, 0.85);
  S?.tocar('reloj', 3.0, 0.7);
  S?.tocar('rayo', 4.6, 1); // el reloj estalla y se desarma
  S?.tocar('desaparecer', 4.9, 0.6);
  setTimeout(() => { capa.remove(); $('stage').classList.remove('sepia-reloj'); }, 7400);
}

// Detective: su mesa es un tablero de investigación. Fotos clavadas de los que ya investigó,
// signos de pregunta sobre los que no, y cada noche queda su hilo rojo con una notita.
const HUELLA = `<svg class="huella" viewBox="0 0 40 48"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
  <path d="M20 44c-6-4-9-11-9-19a9 9 0 0118 0c0 4-1 7-3 10"/><path d="M20 40c-3-4-5-9-5-15a5 5 0 0110 0c0 3 0 5-1 7"/>
  <path d="M20 25v6"/><path d="M14 45c-6-5-10-12-10-20a16 16 0 0132 0c0 3-1 6-2 8"/><path d="M8 10a18 18 0 0124 0"/></g></svg>`;
function tableroDetective(mesa, yo, g) {
  // De noche la mesa es su tablero de corcho; de día ve la mesa como todos, solo con sus notitas abajo
  const esDet = yo.roleId === 'detective' && g.phase !== 'end';
  const noche = esDet && g.phase === 'night';
  const comps = esDet ? yo.comparaciones || [] : [];
  mesa.classList.toggle('tablero-det', noche);
  mesa.classList.toggle('con-fichas', comps.length > 0);
  if (!esDet) return;
  const nom = (id) => esc(g.jugadores.find((j) => j.id === id)?.name || '?');
  const fichas = () => comps.length && mesa.insertAdjacentHTML('beforeend', '<div class="det-fichas">' + comps.slice(-6).map((c, i) =>
    `<div class="det-ficha ${c.igual ? 'igual' : 'distinto'}" style="rotate:${[-3, 2, -1, 3, -2, 1][i]}deg"><span class="chincheta"></span>` +
    `<i>Noche ${c.ronda}</i>${nom(c.x)} ${c.igual ? '=' : '≠'} ${nom(c.y)}<b>${c.igual ? 'mismo bando' : 'bandos distintos'}</b></div>`).join('') + '</div>');
  if (!noche) { fichas(); return; }
  const vistos = new Set(comps.flatMap((c) => [c.x, c.y]));
  for (const silla of mesa.querySelectorAll('.silla')) {
    const id = silla.dataset.id;
    // un leve giro distinto para cada foto, siempre el mismo para la misma persona
    const giro = ([...id].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 7) - 3;
    silla.style.rotate = giro * 0.6 + 'deg';
    if (vistos.has(id)) { silla.classList.add('investigado'); silla.insertAdjacentHTML('beforeend', '<span class="chincheta"></span>' + HUELLA); }
    else if (id !== yo.id && !silla.classList.contains('muerto')) silla.insertAdjacentHTML('beforeend', '<span class="det-pregunta">?</span>');
  }
  if (!comps.length) { mesa.insertAdjacentHTML('beforeend', '<div class="det-papel p1">¿Quién miente?</div><div class="det-papel p2">Seguir las huellas…</div>'); return; }
  // los hilos de todas las noches, de chincheta a chincheta, colgando un poco como un hilo de verdad
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('det-hilos');
  svg.setAttribute('width', mesa.scrollWidth); svg.setAttribute('height', mesa.scrollHeight);
  const pin = (id) => { const el = mesa.querySelector(`.silla[data-id="${id}"]`); return el && [el.offsetLeft + el.offsetWidth / 2, el.offsetTop + 1]; };
  let html = '';
  for (const c of comps) {
    const p = pin(c.x), q = pin(c.y);
    if (!p || !q) continue;
    const cae = 26 + Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.12;
    html += `<path class="${c.igual ? 'igual' : 'distinto'}" d="M${p[0]} ${p[1]} Q${(p[0] + q[0]) / 2} ${Math.max(p[1], q[1]) + cae} ${q[0]} ${q[1]}"/>`;
  }
  svg.innerHTML = html;
  mesa.prepend(svg);
  fichas(); // el registro de la investigación: una notita de papel por noche, clavada abajo
}

// Detective: de noche, apenas compara, el resultado de la lupa. Si coinciden, un hilo rojo firme los une;
// si no, el hilo se tensa y se corta. Un cartel grande lo dice con palabras y el detective lo comenta.
function resultadoDetective(c) {
  const st = $('stage').getBoundingClientRect();
  const caja = (el) => { const r = el.getBoundingClientRect(); return { x: (r.left - st.left) / escala, y: (r.top - st.top) / escala, w: r.width / escala, h: r.height / escala }; };
  const sx = document.querySelector(`.silla[data-id="${c.x}"]`), sy = document.querySelector(`.silla[data-id="${c.y}"]`);
  if (!sx || !sy) return;
  const bx = caja(sx), by = caja(sy);
  const p = [bx.x + bx.w / 2, bx.y + bx.h / 2], q = [by.x + by.w / 2, by.y + by.h / 2];
  const m = [(p[0] + q[0]) / 2, Math.max(p[1], q[1]) + 45];
  const largo = Math.hypot(q[0] - p[0], q[1] - p[1]) * 1.4;
  const capa = document.createElement('div');
  capa.className = 'fx fx-detective ' + (c.igual ? 'si' : 'no');
  Object.assign(capa.style, { left: 0, top: 0, width: '1280px', height: '720px' });
  // el hilo entero, y (si no coinciden) sus dos mitades que saltan al cortarse
  const mitadA = `M${p[0]} ${p[1]} Q${(p[0] + m[0]) / 2} ${m[1]} ${m[0]} ${m[1] - 10}`;
  const mitadB = `M${q[0]} ${q[1]} Q${(q[0] + m[0]) / 2} ${m[1]} ${m[0]} ${m[1] - 10}`;
  capa.innerHTML = `<svg viewBox="0 0 1280 720">
    <path class="hilo" d="M${p[0]} ${p[1]} Q${m[0]} ${m[1]} ${q[0]} ${q[1]}" style="stroke-dasharray:${largo};stroke-dashoffset:${largo}"/>
    ${c.igual ? '' : `<path class="mitad a" d="${mitadA}"/><path class="mitad b" d="${mitadB}"/><circle class="chispa" cx="${m[0]}" cy="${m[1] - 10}" r="14"/>`}
    <circle class="chinche" cx="${p[0]}" cy="${p[1]}" r="9"/><circle class="chinche" cx="${q[0]}" cy="${q[1]}" r="9"/></svg>`;
  // cartel: debajo de las sillas, en el espacio libre de la mesa
  const centro = caja(document.querySelector('.col-centro'));
  const sillas = [...document.querySelectorAll('#mesa .silla')].map(caja);
  const abajo = Math.max(...sillas.map((b) => b.y + b.h));
  const panel = caja($('panelAccion')).y;
  const y = Math.min(Math.max(abajo + 14, 150), panel - 150);
  const nom = (id) => esc(estado.game.jugadores.find((j) => j.id === id)?.name || '?');
  const n1 = nom(c.x), n2 = nom(c.y);
  const cartel = document.createElement('div');
  cartel.className = 'det-cartel ' + (c.igual ? 'si' : 'no');
  Object.assign(cartel.style, { left: centro.x + centro.w / 2 + 'px', top: y + 'px' });
  cartel.innerHTML = c.igual
    ? `<div class="det-lupa">🔍</div><div class="det-titulo">¡Coinciden!</div><div class="det-sub">${n1} y ${n2} son del <b>mismo bando</b></div><div class="det-nota">Pero... ¿son humanos o demonios?</div>`
    : `<div class="det-lupa">🔍</div><div class="det-titulo">¡No coinciden!</div><div class="det-sub">${n1} y ${n2} son de <b>bandos distintos</b></div><div class="det-nota">Uno de los dos es un demonio... pero ¿quién?</div>`;
  const cerrar = () => { cartel.classList.add('sale'); capa.classList.add('sale'); setTimeout(() => { cartel.remove(); capa.remove(); }, 600); };
  cartel.onclick = cerrar;
  $('stage').appendChild(capa);
  $('stage').appendChild(cartel);
  [sx, sy].forEach((el) => { el.classList.add(c.igual ? 'det-si' : 'det-no'); setTimeout(() => el.classList.remove('det-si', 'det-no'), 9000); });
  const S = window.Sonido;
  S?.tocar('pasos', 0, 0.5);
  if (!c.igual) S?.tocar('corte', 1.9, 0.8); // el hilo se corta
  S?.tocar(c.igual ? 'detective_si' : 'detective_no', 2.3, 1);
  setTimeout(cerrar, 9000);
}

// Vidente: de noche, apenas pregunta, los muertos responden. Cartel grande con la respuesta y su susurro.
function resultadoVidente(su) {
  const st = $('stage').getBoundingClientRect();
  const caja = (el) => { const r = el.getBoundingClientRect(); return { x: (r.left - st.left) / escala, y: (r.top - st.top) / escala, w: r.width / escala, h: r.height / escala }; };
  const silla = document.querySelector(`.silla[data-id="${su.id}"]`);
  const j = estado.game.jugadores.find((p) => p.id === su.id);
  const nombre = esc(j?.name || '?'), f = j?.genero === 'f';
  const centro = caja(document.querySelector('.col-centro'));
  const sillas = [...document.querySelectorAll('#mesa .silla')].map(caja);
  const abajo = sillas.length ? Math.max(...sillas.map((b) => b.y + b.h)) : 200;
  const y = Math.min(Math.max(abajo + 14, 150), caja($('panelAccion')).y - 150);
  const textos = {
    bueno: ['¡Es bueno!', `Los muertos juran que ${nombre} es inocente`, '«Bueno... es inocente... protegelo»'],
    malo: ['¡Es malo!', `Los muertos señalan a ${nombre}: es un demonio`, `«Malo... demonio... ${f ? 'ella' : 'él'} me mató»`],
    traidor: ['¡Traidor!', `${nombre} es malo: sirve a los demonios sin serlo`, '«Malo... está con ellos... traidor»'],
  }[su.tipo];
  const cartel = document.createElement('div');
  cartel.className = 'det-cartel vid ' + (su.tipo === 'bueno' ? 'bueno' : 'no');
  Object.assign(cartel.style, { left: centro.x + centro.w / 2 + 'px', top: y + 'px' });
  cartel.innerHTML = `<div class="det-lupa">👁</div><div class="det-titulo">${textos[0]}</div><div class="det-sub">${textos[1]}</div><div class="det-nota">${textos[2]}</div>`;
  const cerrar = () => { cartel.classList.add('sale'); setTimeout(() => cartel.remove(), 600); };
  cartel.onclick = cerrar;
  $('stage').appendChild(cartel);
  if (silla) { silla.classList.add(su.tipo === 'bueno' ? 'vid-bueno' : 'det-no'); setTimeout(() => silla.classList.remove('vid-bueno', 'det-no'), 9000); }
  const S = window.Sonido;
  if (S?.tiene('susurro_' + su.tipo)) S.tocar('susurro_' + su.tipo, 1.4, 1);
  setTimeout(cerrar, 9000);
}

// Efectos que nacen del estado (llegan con el amanecer o al empezar): esperan a que se cierre el anuncio
let fxPendientes = [];
let fxVisto = {};
let protegidaNoche = null; // Sacerdotisa: a quién bendijo esta noche
function encolarFx(tipo, id) { fxPendientes.push([tipo, id]); soltarFx(); }
function soltarFx() {
  if (!$('anuncio').classList.contains('oculto') || !fxPendientes.length) return;
  const lote = fxPendientes;
  fxPendientes = [];
  lote.forEach(([t, id], i) => setTimeout(() => (t === 'detective' ? resultadoDetective(id) : t === 'vidente' ? resultadoVidente(id) : t === 'niebla' ? regresoNiebla(id) : efecto(t, id)), 400 + i * 700));
}
function efectosDeEstado(g) {
  const yo = g.yo;
  if (!yo || g.phase === 'end') return;
  const una = (k) => (fxVisto[k] ? false : (fxVisto[k] = true));
  // Viejo Mendigo: al empezar, los dos nombres de su pista tiemblan
  if (yo.pista && una('pista')) yo.pista.forEach((id) => encolarFx('pista', id));
  // Acólito: el pentagrama se enciende sobre su amo
  if (yo.roleId === 'acolito') {
    const rey = g.jugadores.find((p) => p.conocido === 'demonio_mayor' && p.alive);
    if (rey && una('penta')) encolarFx('pentagrama', rey.id);
  }
  // Vuelve de la niebla con un solo demonio en pie: la prueba de la niebla, solo en su pantalla
  if (yo.regreso?.ronda === g.round && g.phase !== 'night' && una('reg:' + yo.regreso.ronda)) encolarFx('niebla', yo.regreso);
  // Detective: el resultado de la lupa, en el momento en que compara
  const comp = yo.comparaciones?.at(-1);
  if (comp && comp.ronda === g.round && g.phase === 'night' && una('comp:' + comp.ronda)) encolarFx('detective', comp); // de noche, apenas compara
  // Vidente: la respuesta de los muertos, en el momento en que pregunta
  const su = yo.susurro;
  if (su?.ronda === g.round && g.phase === 'night' && una('sus:' + su.ronda)) encolarFx('vidente', su);
  // Médico: la noche en que el frasco salva a su paciente
  if (yo.frasco && una('frasco')) encolarFx('frasco', yo.frasco.id);
  // Sepulturero: tierra sobre cada muerto cuyo rol descubre
  if (yo.roleId === 'sepulturero' && yo.alive) {
    for (const p of g.jugadores) if (p.estado === 'muerto' && p.conocido && p.id !== yo.id && una('pala:' + p.id)) encolarFx('pala', p.id);
  }
}
function reiniciarFx() { fxPendientes = []; fxVisto = {}; protegidaNoche = null; }
// Hombre Misterioso: da vuelta la carta elegida y se entera de quién es
let destinoVisto = null;
function elegirDestino(i) {
  window.Sonido?.tocar('carta');
  enviarAccion({ carta: i });
}
function mostrarDestino(d) {
  const r = estado.roles[d.rol];
  const caja = document.createElement('div');
  caja.id = 'destino';
  caja.innerHTML = `<div class="destino-carta"><img src="${img(r.img)}"><div class="destino-pie"><div class="ev-nombre">Tu destino</div><div class="ev-rol">${esc(r.name)}</div>
    <div class="ev-marca">${r.team === 'demonios' ? 'Ganás con los demonios. Nadie más lo sabe.' : 'Ganás con el pueblo. Nadie más lo sabe.'}</div></div></div><p class="an-tocar">Tocá para seguir</p>`;
  caja.onclick = () => caja.remove();
  document.body.appendChild(caja);
  const S = window.Sonido;
  if (S?.tiene('rol_' + d.rol)) S.tocar('rol_' + d.rol, 0.9, 1);
}

// La prueba de la niebla: dura y suena exactamente igual salga limpio o corrompido,
// para que nadie pueda adivinar el resultado mirando de reojo otra pantalla.
function regresoNiebla(r) {
  const yo = estado.game.yo;
  const f = estado.game.jugadores.find((p) => p.id === yo.id)?.genero === 'f';
  const caja = document.createElement('div');
  caja.id = 'destino';
  caja.className = 'prueba-niebla';
  const pie = r.corrompido
    ? `<div class="ev-nombre">La niebla te corrompió</div><div class="ev-rol">${esc(yo.role.name)}</div><div class="ev-marca">Tu aliado es ${esc(r.aliado || '?')}. Ganás con los demonios. Nadie más lo sabe.</div>`
    : `<div class="ev-nombre">Volviste siendo vos</div><div class="ev-rol">${esc(yo.role.name)}</div><div class="ev-marca">La niebla no pudo con vos. Nadie sabe qué viste ahí adentro.</div>`;
  caja.innerHTML = `<p class="pn-titulo">Volvés de la niebla… ¿pero volvés entero${f ? 'a' : ''}?</p>` +
    `<div class="destino-carta"><img src="${img(yo.role.img)}" alt=""><div class="pn-bruma"><i></i><i></i><i></i></div><div class="destino-pie">${pie}</div></div>` +
    `<p class="an-tocar">Tocá para seguir</p>`;
  let listo = false;
  setTimeout(() => { listo = true; caja.classList.add('listo'); }, 5200);
  caja.onclick = () => { if (listo) caja.remove(); };
  document.body.appendChild(caja);
  const S = window.Sonido;
  S?.tocar('viento', 0, 0.7);
  S?.tocar('latido', 1.2, 0.9);
  S?.tocar('desaparecer', 3.6, 0.7);
}

function enviarAccion(datos) {
  const a = estado.game.accion;
  // evita doble toque mientras corre la animación
  enviandoHasta = Date.now() + 1500;
  document.querySelectorAll('#accionBotones .btn').forEach((b) => { b.disabled = true; });
  if (a && !datos.skip) {
    if (a.type === 'rewind') { if (datos.use) relojViajero(); }
    else if (a.type === 'kill_extra') efecto('cuernos', datos.target); // la segunda víctima, en persona
    else if (datos.targets) datos.targets.forEach((t) => efecto('track', t)); // enseguida llega el resultado: hilo rojo y cartel
    else {
      efecto(a.type, datos.target);
      if (a.type === 'protect') protegidaNoche = { id: datos.target, round: estado.game.round };
    }
  }
  const fase = estado.game.phase, ronda = estado.game.round;
  setTimeout(() => { if (estado?.game?.phase === fase && estado.game.round === ronda) socket.emit('accion', datos); }, a && !datos.skip && (datos.target || datos.targets || datos.use) ? 900 : 0);
}

let finSonado = false;
function pintarFin() {
  const g = estado.game;
  if (!finSonado) { finSonado = true; window.Sonido?.detenerTodo(1); window.Sonido?.tocar(g.winner === 'pueblo' ? 'victoria_pueblo' : 'victoria_demonios', 0.3, 0.8); if (g.winner === 'demonios') window.Sonido?.tocar('risa_demonios', 1.6, 0.9); }
  $('finTitulo').textContent = g.anuncio;
  $('finRoles').innerHTML = g.jugadores.map((p) => {
    const r = estado.roles[p.conocido];
    return `<div class="mini ${p.alive ? '' : 'muerto'}"><img src="${img(p.img)}"><b>${esc(p.name)}</b><span class="${r.team === 'demonios' ? 'malo' : 'bueno'}">${r.name}</span></div>`;
  }).join('');
  const soyHost = estado.hostId === estado.me;
  $('btnRevancha').classList.toggle('oculto', !soyHost);
  $('btnRepetir').classList.toggle('oculto', !soyHost);
  $('finEspera').classList.toggle('oculto', soyHost);
  $('fin').classList.remove('oculto');
}

// Reloj
setInterval(() => {
  if (!estado?.deadline) { $('reloj').textContent = ''; return; }
  const s = Math.max(0, Math.ceil((estado.deadline - Date.now()) / 1000));
  $('reloj').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  $('reloj').classList.toggle('urgente', s <= 10);
  const g = estado.game;
  if (g && s <= 10 && s > 0 && s !== ultimoLatido) {
    ultimoLatido = s;
    const yo = g.yo;
    const debe = (g.phase === 'night' && yo.alive && g.accion && !g.accionEnviada) || (g.phase === 'vote' && yo.alive && g.miVoto === undefined) ||
      (g.phase === 'shot' && g.cazadorPendiente === yo.id && !g.accionEnviada);
    if (debe) window.Sonido?.tocar('latido', 0, 0.8);
  }
}, 250);

// Ambiente de cada fase: viento y lobo de noche, murmullo en la plaza
function sonidosDeFase(antes, ahora) {
  const S = window.Sonido;
  if (!S) return;
  // al caer la noche: campanadas y lobo (si viene del veredicto, esperan a que pase el revuelo)
  if (ahora === 'night') { S.bucle('viento', 0.3); if (antes) S.tocar('cae_noche', antes === 'vote' || antes === 'shot' ? 4.5 : 0.5); }
  else S.detenerBucle('viento');
  if (!antes) return; // al reconectar no repetimos el murmullo
  if (ahora === 'vote') { S.detener('multitud_dia'); S.detener('murmullo_desaparecido'); S.tocar('multitud_enojo', 0, 0.6); }
  if (ahora === 'shot') S.detener('multitud_enojo', 1.5);
}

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
  if (!s.game) { document.body.classList.remove('noche', 'dia', 'votacion'); mostrar('lobby'); pintarLobby(); $('fin').classList.add('oculto'); ultimoAnuncio = null; rolPresentado = false; reiniciarFx(); return; }
  if (fasePrev !== s.game.phase) { seleccion = null; multi = []; enviandoHasta = 0; sonidosDeFase(fasePrev, s.game.phase); }
  if (s.game.phase !== 'end') finSonado = false;
  // "Repetir partida": arranca una nueva sin pasar por la sala
  if (fasePrev === 'end' && s.game.phase !== 'end') { rolPresentado = false; ultimoAnuncio = null; reiniciarFx(); $('miCarta').classList.remove('tapada'); $('anuncio').classList.add('oculto'); }
  if (!fasePrev && s.game) $('miCarta').classList.remove('tapada');
  mostrar('juego');
  pintarJuego();
  actualizarEspera();
});

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
mostrar('inicio');
