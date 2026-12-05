// Tutorial animado: explica lo esencial, avanza solo cuando el jugador toca "Siguiente".
(function () {
  const R = (n) => `assets/roles/${n}.jpg`;
  const T = 'assets/tutorial/';
  const dorso = '<div class="tu-dorso"></div>';
  const ESCENAS = [
    {
      titulo: 'Sombras sobre la Ciudad',
      relato: 'Dicen que algo camina entre nosotros. Tiene nuestra cara, nuestra voz… y hambre.',
      claro: [
        'Hay <b>demonios escondidos</b> entre los habitantes de la ciudad.',
        'Unos juegan para el <b class="bueno">pueblo</b> y otros para los <b class="malo">demonios</b>.',
        'El pueblo tiene que descubrirlos antes de que sea tarde.',
      ],
      escena: `<div class="tu-foto paneo" style="background-image:url(${T}pueblo.jpg)"></div><div class="tu-niebla"></div>`,
      sonido: 'tutorial1',
    },
    {
      titulo: 'Tu carta secreta',
      relato: 'Al comenzar, cada alma recibe una carta. Nadie debe verla.',
      claro: [
        'Cada jugador recibe un <b>personaje secreto</b> y un bando.',
        'No sabés quién es quién. <b>Solo los demonios se conocen entre ellos.</b>',
        'Algunos personajes tienen habilidades. Tu carta te dice cuál es la tuya.',
      ],
      escena: `<div class="tu-mano">
        <div class="tu-carta c1">${dorso}</div><div class="tu-carta c2">${dorso}</div>
        <div class="tu-carta c3"><div class="giro"><div class="cara"><img src="${R('habitante')}"></div>${dorso}</div></div>
        <div class="tu-carta c4">${dorso}</div><div class="tu-carta c5">${dorso}</div></div>`,
      sonido: 'tutorial2',
    },
    {
      titulo: 'Cae la noche',
      relato: 'Las puertas se cierran. Las velas se apagan. Algo araña la madera.',
      claro: [
        'De noche, <b>los demonios eligen en secreto a una víctima</b>: no hablan, cada uno ve a quién marca el otro hasta que coinciden.',
        'Mientras tanto, algunos del pueblo usan sus habilidades: proteger, investigar, vigilar…',
        'Si no tenés nada que hacer, solo tocás <b>Listo</b>.',
      ],
      escena: `<div class="tu-zarpazo"><div class="tu-acerca"><div class="tu-foto apagada" style="background-image:url(${T}muerte.jpg)"></div>
        <div class="tu-foto herida" style="background-image:url(${T}muerte.jpg)"></div></div></div><div class="tu-destello"></div>`,
      sonido: 'tutorial3',
    },
    {
      titulo: 'El amanecer',
      relato: 'Con la primera luz, la ciudad cuenta a sus muertos… y a los que no volvieron.',
      claro: [
        'El narrador cuenta qué pasó durante la noche.',
        'Si alguien <b>aparece muerto</b>, se revela su personaje, con marcas de demonio.',
        'Si alguien <b>desaparece</b>, nadie sabe quién era. Quizás vuelva de la niebla.',
      ],
      sonido: 'tutorial4',
      escena: `<div class="tu-foto" style="background-image:url(${T}ciudad-noche.jpg)"></div><div class="tu-alba"></div>
        <div class="tu-muerto"><img src="${R('vidente')}"><div class="rastro"></div><span>Marcas de demonio</span></div>
        <img class="tu-cartel" src="assets/cartel_m.webp" alt="Desaparecido">`,
    },
    {
      titulo: 'Los desaparecidos',
      relato: 'La niebla no siempre mata. A veces se lleva a alguien… y lo devuelve.',
      claro: [
        'A veces la víctima de los demonios <b>no muere: desaparece</b>. Nadie sabe qué personaje era.',
        'En la niebla <b>no habla, no vota ni usa su habilidad</b>, y nadie puede atacarlo.',
        '<b>Vuelve al amanecer, tres noches después</b>, sin recordar nada y con su mismo personaje.',
        'Pero <b>si queda un solo demonio</b>, cualquiera que vuelva puede volver <b>corrompido</b>, convertido en demonio. Le pasa a uno solo, en secreto.',
        'Si la partida termina antes, <b>no vuelve</b>, pero gana o pierde con su bando.',
      ],
      escena: `<div class="tu-foto paneo" style="background-image:url(${T}cartel.jpg)"></div><div class="tu-niebla"></div>`,
      sonido: 'tutorial_niebla',
    },
    {
      titulo: 'El día',
      relato: 'Todos se miran. Todos sospechan. Y alguno de ellos miente.',
      claro: [
        'De día, <b>todos debaten en el chat</b>: qué vieron, de quién sospechan.',
        'Mentir está permitido. Los demonios van a intentar pasar por inocentes.',
        'Cuando están listos, empieza la votación.',
      ],
      escena: `<div class="tu-charla">
        <p class="b1">“Anoche vi a Tomás cerca del cementerio…”</p>
        <p class="b2">“¡Mentira! Yo estaba en mi casa.”</p>
        <p class="b3">“¿Y por qué tenías barro en las botas?”</p></div>`,
      sonido: 'tutorial5',
    },
    {
      titulo: 'La plaza',
      relato: 'La soga espera. El pueblo decide quién sube al cadalso.',
      claro: [
        'Cada uno vota a quién ejecutar. <b>El más votado muere</b>. Si hay empate, nadie.',
        'Si era un demonio, <b>se revela</b>. Si no, solo se sabe que <b>no era un demonio</b>.',
        'Equivocarse cuesta caro: un inocente menos.',
      ],
      escena: `<div class="tu-plaza"></div>
        <img class="tu-horca" src="${T}horca.webp" alt="">`,
      sonido: 'tutorial6',
    },
    {
      titulo: 'El final',
      relato: 'Tarde o temprano, la ciudad será libre… o será de ellos.',
      claro: [
        '<b class="bueno">El pueblo gana</b> cuando no queda ningún demonio vivo.',
        '<b class="malo">Los demonios ganan</b> cuando ya son tantos como los del pueblo que siguen vivos.',
        'Los muertos no vuelven a jugar, pero pueden mirar y hablar entre ellos.',
      ],
      escena: `<div class="tu-foto paneo final" style="background-image:url(${T}final.jpg)"></div><div class="tu-niebla"></div>`,
      sonido: 'tutorial7',
    },
    {
      titulo: '¿Te animás?',
      relato: 'La noche ya cae sobre la ciudad. Tu carta te espera.',
      claro: [
        'Tocá a un jugador para elegirlo y después confirmá.',
        'Tocá tu carta para taparla si alguien mira tu pantalla.',
        'Mirá el reloj arriba: cada fase tiene su tiempo.',
      ],
      escena: `<div class="tu-foto paneo inverso" style="background-image:url(${T}pueblo.jpg)"></div><div class="tu-niebla"></div>`,
      sonido: 'tutorial8',
      ultima: true,
    },
  ];

  // ---------- Personajes: el catálogo viene de src/roles.js (el mismo que usa el servidor) ----------
  let ROLES = null;
  const esperaRoles = import('./src/roles.js').then((m) => { ROLES = m.ROLES; return ROLES; }).catch(() => null);
  const imgRol = (id) => R(ROLES[id].img);
  const DESDE_DIEZ = { demonio_mayor: true, acolito: true, misterioso: true };
  const EN_PAUSA = { loco: true }; // igual que src/roles.js
  function fichaHTML(id, { bloqueado = false } = {}) {
    const r = ROLES[id];
    const malo = r.team === 'demonios';
    return `<div class="fi-img" style="background-image:url(${imgRol(id)})"></div>
      <div class="fi-texto">
        <span class="fi-bando ${malo ? 'malo' : 'bueno'}">${malo ? 'Bando de los demonios' : r.team === 'misterio' ? 'Bando: lo decide una carta' : 'Bando del pueblo'}</span>
        <h2>${r.name}</h2>
        <p class="fi-desc">${r.desc}</p>
        ${EN_PAUSA[id] ? '<p class="fi-nota aviso">En pausa: todavía no se puede elegir en las partidas.</p>' : ''}
        ${DESDE_DIEZ[id] ? `<p class="fi-nota${bloqueado ? ' aviso' : ''}">Solo aparece en partidas de 10 jugadores o más.</p>` : ''}
      </div>`;
  }

  // Ficha emergente: la usa la pantalla de selección de personajes (en el celular no hay cursor para leer el detalle)
  const ficha = document.createElement('div');
  ficha.id = 'ficha';
  ficha.className = 'oculto';
  ficha.innerHTML = '<div class="fi-caja"><div class="fi-cuerpo" id="fiCuerpo"></div><button class="btn grande fi-ok" id="fiOk">Entendido</button><button class="tu-cerrar" id="fiCerrar" aria-label="Cerrar">✕</button></div>';
  document.getElementById('stage').appendChild(ficha);
  const cerrarFicha = () => ficha.classList.add('oculto');
  ficha.onclick = (ev) => { if (ev.target === ficha) cerrarFicha(); };
  window.mostrarFicha = async (id, opciones) => {
    if (!ROLES) await esperaRoles;
    if (!ROLES?.[id]) return;
    document.getElementById('fiCuerpo').innerHTML = fichaHTML(id, opciones);
    ficha.classList.remove('oculto');
    window.Sonido?.tocar('carta');
  };

  const caja = document.createElement('div');
  caja.id = 'tutorial';
  caja.className = 'oculto';
  caja.innerHTML = `<div class="tu-panel">
    <div class="tu-pestanas">
      <button data-p="mecanicas" class="activa">Cómo se juega</button>
      <button data-p="roles">Personajes</button>
    </div>
    <div class="tu-cuerpo" id="tuMecanicas">
    <div class="tu-escena" id="tuEscena"></div>
    <div class="tu-texto">
      <div class="tu-paso" id="tuPaso"></div>
      <h2 id="tuTitulo"></h2>
      <p class="tu-relato" id="tuRelato"></p>
      <ul class="tu-claro" id="tuClaro"></ul>
      <div class="tu-botones">
        <button class="btn sec" id="tuAtras">Atrás</button>
        <button class="btn grande" id="tuSig">Siguiente</button>
      </div>
      <div class="tu-puntos" id="tuPuntos"></div>
    </div>
    </div>
    <div class="tu-cuerpo oculto" id="tuRoles">
      <div class="tu-lista" id="tuLista"></div>
      <div class="tu-ficha" id="tuFicha"></div>
    </div>
    <button class="tu-cerrar" id="tuCerrar" aria-label="Cerrar">✕</button>
  </div>`;
  document.getElementById('stage').appendChild(caja);
  const $ = (id) => document.getElementById(id);
  let i = 0;

  function pintar() {
    const e = ESCENAS[i];
    $('tuPaso').textContent = `${i + 1} de ${ESCENAS.length}`;
    $('tuTitulo').textContent = e.titulo;
    $('tuRelato').textContent = e.relato;
    $('tuClaro').innerHTML = e.claro.map((t) => `<li>${t}</li>`).join('');
    $('tuClaro').classList.toggle('denso', e.claro.length > 3);
    $('tuClaro').classList.toggle('muy-denso', e.claro.length > 4);
    $('tuEscena').innerHTML = e.escena; // al reemplazar el contenido, las animaciones arrancan de nuevo
    $('tuEscena').className = 'tu-escena esc-' + i;
    window.Sonido?.detenerTodo();
    if (e.sonido) window.Sonido?.tocar(e.sonido);
    const texto = document.querySelector('#tutorial .tu-texto');
    texto.classList.remove('entra'); void texto.offsetWidth; texto.classList.add('entra');
    $('tuAtras').style.visibility = i === 0 ? 'hidden' : 'visible';
    $('tuSig').textContent = e.ultima ? 'Empezar a jugar' : 'Siguiente';
    $('tuPuntos').innerHTML = ESCENAS.map((_, k) => `<i class="${k === i ? 'activo' : ''}"></i>`).join('');
  }
  const cerrar = () => { caja.classList.add('oculto'); window.Sonido?.detenerTodo(); };

  // ---------- Pestaña Personajes ----------
  let pestana = 'mecanicas';
  let elegido = null;
  const oidas = new Set(); // personajes cuya frase ya sonó en esta visita al tutorial
  async function pintarRoles() {
    if (!ROLES) { $('tuLista').innerHTML = '<p class="tu-cargando">Cargando personajes…</p>'; await esperaRoles; }
    if (!ROLES) { $('tuLista').innerHTML = '<p class="tu-cargando">No se pudieron cargar los personajes.</p>'; return; }
    const ids = Object.keys(ROLES);
    elegido = elegido || ids[0];
    const grupo = (team, titulo) => `<h3 class="${team === 'demonios' ? 'malo' : 'bueno'}">${titulo}</h3>` +
      ids.filter((id) => ROLES[id].team === team).map((id) =>
        `<button class="tu-rol ${team} ${id === elegido ? 'activo' : ''}" data-id="${id}" style="background-image:url(${imgRol(id)})"><span>${ROLES[id].name}</span></button>`).join('');
    $('tuLista').innerHTML = grupo('demonios', 'Demonios') + grupo('pueblo', 'Pueblo') + grupo('misterio', 'Misterio');
    $('tuLista').querySelectorAll('.tu-rol').forEach((b) => {
      b.onclick = () => {
        elegido = b.dataset.id;
        const S = window.Sonido;
        // la frase del personaje suena solo la primera vez que se lo elige
        const voz = S?.tiene('rol_' + elegido) && !oidas.has(elegido);
        if (voz) { oidas.add(elegido); S.detenerTodo(); }
        S?.tocar('carta');
        if (voz) S.tocar('rol_' + elegido, 0.2, 1);
        pintarRoles();
      };
    });
    const f = $('tuFicha');
    f.innerHTML = fichaHTML(elegido);
    f.classList.remove('entra'); void f.offsetWidth; f.classList.add('entra');
  }
  function cambiarPestana(p) {
    pestana = p;
    caja.querySelectorAll('.tu-pestanas button').forEach((b) => b.classList.toggle('activa', b.dataset.p === p));
    $('tuMecanicas').classList.toggle('oculto', p !== 'mecanicas');
    $('tuRoles').classList.toggle('oculto', p !== 'roles');
    if (p === 'roles') { window.Sonido?.detenerTodo(); pintarRoles(); } else pintar();
  }
  caja.querySelectorAll('.tu-pestanas button').forEach((b) => { b.onclick = () => { if (b.dataset.p !== pestana) cambiarPestana(b.dataset.p); }; });
  $('tuSig').onclick = () => { if (i < ESCENAS.length - 1) { i++; pintar(); } else cerrar(); };
  $('tuAtras').onclick = () => { if (i > 0) { i--; pintar(); } };
  $('tuCerrar').onclick = cerrar;
  document.addEventListener('keydown', (ev) => {
    if (!ficha.classList.contains('oculto')) { if (ev.key === 'Escape' || ev.key === 'Enter') cerrarFicha(); return; }
    if (caja.classList.contains('oculto')) return;
    if (ev.key === 'Escape') return cerrar();
    if (pestana !== 'mecanicas') return;
    if (ev.key === 'ArrowRight' || ev.key === 'Enter') $('tuSig').click();
    if (ev.key === 'ArrowLeft') $('tuAtras').click();
    if (ev.key === 'Escape') cerrar();
  });
  $('fiOk').onclick = cerrarFicha;
  $('fiCerrar').onclick = cerrarFicha;
  window.abrirTutorial = (p = 'mecanicas') => { i = 0; oidas.clear(); caja.classList.remove('oculto'); cambiarPestana(p); };
  const b = document.getElementById('btnTutorial');
  if (b) b.onclick = () => window.abrirTutorial();
})();
