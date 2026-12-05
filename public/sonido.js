// Efectos de sonido. Para cambiar un sonido, reemplazá el .mp3 con el mismo nombre en assets/sonidos/.
(function () {
  const BASE = 'assets/sonidos/';
  const ARCHIVOS = ['multitud_dia', 'multitud_enojo', 'murmullo_desaparecido', 'plaza_victoria', 'campana_noche', 'garras', 'campana', 'victoria_pueblo', 'victoria_demonios',
    'viento', 'lobo', 'horca', 'desaparecer', 'exorcismo', 'ballesta', 'proteger', 'vision', 'reloj', 'burbujas', 'pasos', 'sello', 'latido', 'carta', 'corte', 'campanas_catedral', 'grito_rey',
    'rugido_demonio', 'rugido_corto', 'grito_mujer', 'lamentos_vidente', 'muerte_acolito', 'risa_demonios', 'rayo'];
  // Voces grabadas (frase de cada personaje y susurros de la Médium). Se agregan cuando el archivo existe:
  // rol_<personaje>.mp3 y susurro_<malo|bueno|traidor>.mp3 en assets/sonidos/.
  const VOCES = ['detective_si', 'detective_no', 'rol_acolito', 'rol_cazador', 'rol_demonio_mayor', 'rol_demonio_menor', 'rol_detective', 'rol_exorcista', 'rol_habitante', 'rol_medico',
    'rol_sacerdotisa', 'rol_sepulturero', 'rol_viajero', 'rol_vidente', 'rol_viejo',
    'susurro_malo', 'susurro_bueno', 'susurro_traidor', 'gritos_traidor', 'rol_loco'];
  // Combinaciones: [archivo, retraso en segundos, volumen]
  const ESCENAS = {
    cae_noche: [['campana_noche', 0, 0.6], ['lobo', 4.0, 0.45]],
    tutorial1: [['viento', 0, 0.55], ['lobo', 1.6, 0.5]],
    tutorial2: [0.1, 0.3, 0.5, 0.7, 0.9].map((d) => ['carta', d, 0.7]).concat([['carta', 2.0, 1]]),
    tutorial_niebla: [['viento', 0, 0.45], ['murmullo_desaparecido', 0.8, 0.7]],
    tutorial3: [['campana_noche', 0, 0.35], ['viento', 0, 0.3], ['corte', 1.95, 1]],
    tutorial4: [['campana', 0, 0.5], ['grito_mujer', 1.0, 0.7], ['murmullo_desaparecido', 3.0, 0.6]],
    tutorial5: [['multitud_dia', 0.2, 0.9]],
    tutorial6: [['multitud_enojo', 0, 0.75], ['horca', 2.0, 1]],
    tutorial7: [['campanas_catedral', 0, 0.75]],
    tutorial8: [['campana_noche', 0, 0.5], ['viento', 0, 0.4], ['lobo', 3.5, 0.5]],
  };
  const guardado = {
    getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    setItem: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  };
  let silenciado = guardado.getItem('silencio') === '1';
  let ctx = null, master = null;
  const buffers = {}, activos = new Set(), bucles = {}, ultimo = {};

  function iniciar() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = silenciado ? 0 : 0.9;
    master.connect(ctx.destination);
    return true;
  }
  function cargar(n) {
    if (!buffers[n]) {
      buffers[n] = fetch(BASE + n + '.mp3').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('falta ' + n)))) // un audio que todavía no existe queda en silencio
        .then((b) => new Promise((ok, mal) => ctx.decodeAudioData(b, ok, mal))).catch(() => null);
    }
    return buffers[n];
  }
  async function sonar(n, retraso = 0, vol = 1, bucle = false) {
    if (!iniciar()) return null;
    const pedido = ctx.currentTime + retraso; // el retraso cuenta desde el pedido, no desde la carga
    const buf = await cargar(n);
    if (!buf) return null;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = bucle;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(master);
    const h = { src, g, n };
    activos.add(h);
    src.onended = () => activos.delete(h);
    src.start(Math.max(ctx.currentTime, pedido));
    return h;
  }
  function apagar(h, fundido = 0.4) {
    if (!h || !ctx) return;
    try {
      h.g.gain.cancelScheduledValues(ctx.currentTime);
      h.g.gain.setValueAtTime(h.g.gain.value, ctx.currentTime);
      h.g.gain.linearRampToValueAtTime(0, ctx.currentTime + fundido);
      h.src.stop(ctx.currentTime + fundido + 0.05);
    } catch {}
    activos.delete(h);
  }

  window.Sonido = {
    // tocar('garras') o una escena ('muerte_f'); evita repetir el mismo sonido en menos de 0,3 s
    tiene: (nombre) => ARCHIVOS.includes(nombre) || VOCES.includes(nombre) || !!ESCENAS[nombre],
    tocar(nombre, retraso = 0, vol = 1) {
      const ahora = performance.now();
      if (ultimo[nombre] && ahora - ultimo[nombre] < 300) return;
      ultimo[nombre] = ahora;
      const lista = ESCENAS[nombre] || [[nombre, 0, 1]];
      for (const [n, d, v] of lista) sonar(n, retraso + d, v * vol);
    },
    async bucle(nombre, vol = 0.4) {
      if (bucles[nombre]) return;
      bucles[nombre] = 'cargando';
      const h = await sonar(nombre, 0, 0, true);
      if (bucles[nombre] !== 'cargando' || !h) { apagar(h, 0.05); return; }
      bucles[nombre] = h;
      h.g.gain.setValueAtTime(0, ctx.currentTime);
      h.g.gain.linearRampToValueAtTime(vol, ctx.currentTime + 2);
    },
    detenerBucle(nombre, fundido = 1.5) {
      const h = bucles[nombre];
      delete bucles[nombre];
      if (h && h !== 'cargando') apagar(h, fundido);
    },
    detener(nombre, fundido = 0.6) { for (const h of [...activos]) if (h.n === nombre) apagar(h, fundido); },
    detenerTodo(fundido = 0.4) {
      for (const k of Object.keys(bucles)) delete bucles[k];
      for (const h of [...activos]) apagar(h, fundido);
    },
    get silenciado() { return silenciado; },
    alternar() {
      silenciado = !silenciado;
      guardado.setItem('silencio', silenciado ? '1' : '0');
      if (iniciar()) master.gain.setTargetAtTime(silenciado ? 0 : 0.9, ctx.currentTime, 0.05);
      pintarBoton();
    },
  };

  // Los navegadores solo dejan sonar después de un toque: ahí se activa y se precargan los sonidos
  const desbloquear = () => {
    if (!iniciar()) return;
    if (ctx.state === 'suspended') ctx.resume();
    ARCHIVOS.forEach(cargar);
    window.removeEventListener('pointerdown', desbloquear, true);
    window.removeEventListener('keydown', desbloquear, true);
  };
  window.addEventListener('pointerdown', desbloquear, true);
  window.addEventListener('keydown', desbloquear, true);

  const boton = document.createElement('button');
  boton.id = 'btnSonido';
  boton.onclick = (e) => { e.stopPropagation(); window.Sonido.alternar(); };
  function pintarBoton() {
    boton.textContent = silenciado ? '🔇' : '🔊';
    boton.title = silenciado ? 'Activar sonido' : 'Silenciar';
    boton.setAttribute('aria-label', boton.title);
  }
  pintarBoton();
  document.getElementById('stage').appendChild(boton);
})();
