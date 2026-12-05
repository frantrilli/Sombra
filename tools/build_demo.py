# Genera la carpeta demo/ (versión que corre solo en el navegador, vos contra bots)
import os, re, shutil
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(R, 'demo')
shutil.rmtree(D, ignore_errors=True)
os.makedirs(os.path.join(D, 'src'))
shutil.copytree(os.path.join(R, 'public/assets/roles'), os.path.join(D, 'assets/roles'))
shutil.copy(os.path.join(R, 'public/assets/fondo.jpg'), os.path.join(D, 'assets'))
shutil.copy(os.path.join(R, 'public/assets/plaza.jpg'), os.path.join(D, 'assets'))
shutil.copy(os.path.join(R, 'public/assets/icono-192.png'), os.path.join(D, 'assets'))
for _c in ('cartel_f.webp', 'cartel_m.webp'): shutil.copy(os.path.join(R, 'public/assets', _c), os.path.join(D, 'assets'))
for f in os.listdir(os.path.join(R, 'src')):
    shutil.copy(os.path.join(R, 'src', f), os.path.join(D, 'src'))
shutil.copy(os.path.join(R, 'public/style.css'), D)
shutil.copy(os.path.join(R, 'public/tutorial.js'), D)
shutil.copy(os.path.join(R, 'public/sonido.js'), D)
shutil.copytree(os.path.join(R, 'public/assets/sonidos'), os.path.join(D, 'assets/sonidos'))
shutil.copytree(os.path.join(R, 'public/assets/tutorial'), os.path.join(D, 'assets/tutorial'))
shutil.copytree(os.path.join(R, 'public/assets/reloj'), os.path.join(D, 'assets/reloj'))

s = open(os.path.join(R, 'server.js')).read()
s = re.sub(r"^import express.*\n|^import \{ createServer \}.*\n|^import \{ Server \}.*\n|^import \{ fileURLToPath \}.*\n|^import path .*\n", '', s, flags=re.M)
s = re.sub(r"^const __dirname.*\n|^const app = .*\n|^app\.(?:use|get).*\n|^const http = .*\n|^const io = new Server.*\n", '', s, flags=re.M)
s = re.sub(r"const PORT = .*\nhttp\.listen.*\n?", '', s)
s = s.replace("io.on('connection', (socket) => {", "export function conectar(socket) {")
i = s.rstrip().rfind('});')
s = s[:i] + '}' + s[i+3:]
old = "    rooms.set(room.code, room);\n    entrar(room, playerId, name, genero);"
assert old in s
s = s.replace(old, old + "\n    for (const n of NOMBRES_BOT.slice(0, 6)) room.players.push({ id: 'bot_' + n, name: n, isBot: true, genero: BOTS_F.has(n) ? 'f' : 'm' });\n    emitir(room);")
s = '''// Versión demo: el "servidor" corre dentro del navegador. Vos contra bots.
const clientes = new Map();
const io = { to: (id) => ({ emit: (ev, data) => clientes.get(id)?.(ev, data) }) };
''' + s + '''
export function crearSocketLocal() {
  const delCliente = {}, delServidor = {};
  const servidor = { id: 'local', data: {}, on: (ev, fn) => { delServidor[ev] = fn; }, emit: (ev, d) => setTimeout(() => delCliente[ev]?.(d)) };
  clientes.set('local', (ev, d) => setTimeout(() => delCliente[ev]?.(structuredClone(d))));
  conectar(servidor);
  return {
    on: (ev, fn) => { delCliente[ev] = fn; if (ev === 'connect') setTimeout(fn); },
    emit: (ev, d) => setTimeout(() => delServidor[ev]?.(d ?? {})),
  };
}
'''
s += '\n// Acceso para pruebas automáticas\nexport { rooms, avanzar, emitir, programar };\n'
open(os.path.join(D, 'demo-server.js'), 'w').write(s)

c = open(os.path.join(R, 'public/client.js')).read()
c = c.replace("const socket = io();", "const socket = window.socketLocal;").replace("localStorage.", "store.").replace("history.replaceState(", "(() => {})(")
open(os.path.join(D, 'client.js'), 'w').write(c)

h = open(os.path.join(R, 'public/index.html')).read()
h = h.replace('  <link rel="manifest" href="manifest.webmanifest">\n', '')
h = h.replace('viewport-fit=cover, ', '')
h = h.replace('<title>Sombras sobre la Ciudad</title>', '<title>Sombras sobre la Ciudad (demo)</title>')
h = h.replace('''  <script src="/socket.io/socket.io.js"></script>
  <script src="client.js"></script>''', '''  <script type="module">
    const mem = {};
    try { localStorage.setItem('_t', '1'); window.store = localStorage; }
    catch { window.store = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } }; }
    try { window.store.removeItem('sala'); } catch {}
    const { crearSocketLocal } = await import('./demo-server.js');
    window.socketLocal = crearSocketLocal();
    const s = document.createElement('script');
    s.src = 'client.js';
    document.body.appendChild(s);
  </script>''')
h = h.replace('antes de que la ciudad caiga.</p>', 'antes de que la ciudad caiga.</p>\n        <p class="sub" style="color:var(--oro)">Demo: jugás vos contra bots, sin servidor.</p>', 1)
h = h.replace('''        <div class="fila">
          <input id="codigo"''', '''        <div class="fila oculto">
          <input id="codigo"''')
h = h.replace('<div id="lobbyCompartir" class="compartir">', '<div id="lobbyCompartir" class="compartir oculto">')  # en la demo no hay a quién invitar
h = h.replace('>Crear sala</button>', '>Jugar contra bots</button>')
open(os.path.join(D, 'index.html'), 'w').write(h)
print('demo lista')
