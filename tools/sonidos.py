# Genera los efectos de sonido del juego por síntesis (sin grabaciones de terceros).
# Uso: python3 tools/sonidos.py  ->  public/assets/sonidos/*.mp3
# Si después conseguís grabaciones reales, alcanza con reemplazar el .mp3 con el mismo nombre.
import os, subprocess, tempfile, wave
import numpy as np
from scipy import signal

SR = 44100
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(R, 'public', 'assets', 'sonidos')
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)

# ---------- utilidades ----------
def t(d): return np.arange(int(d * SR)) / SR
def ruido(d): return rng.standard_normal(int(d * SR))
def bp(x, lo, hi, orden=2):
    sos = signal.butter(orden, [max(lo, 20) / (SR / 2), min(hi, SR / 2 - 100) / (SR / 2)], 'bandpass', output='sos')
    return signal.sosfilt(sos, x)
def lp(x, f, orden=2): return signal.sosfilt(signal.butter(orden, f / (SR / 2), 'low', output='sos'), x)
def hp(x, f, orden=2): return signal.sosfilt(signal.butter(orden, f / (SR / 2), 'high', output='sos'), x)
def env(n, a=0.01, r=0.1):
    e = np.ones(n); na, nr = int(a * SR), int(r * SR)
    if na: e[:na] = np.linspace(0, 1, na)
    if nr: e[-nr:] *= np.linspace(1, 0, nr)
    return e
def dec(n, tau): return np.exp(-np.arange(n) / (tau * SR))
def norm(x, pico=0.9): m = np.max(np.abs(x)); return x * (pico / m) if m > 0 else x
def mezclar(largo, *partes):
    out = np.zeros(int(largo * SR))
    for x, ini, g in partes:
        i = int(ini * SR); x = x[: max(0, len(out) - i)]
        out[i:i + len(x)] += g * x
    return out
def reverb(x, dur=2.2, humedo=0.35, oscuro=4000):
    n = int(dur * SR)
    ir = rng.standard_normal(n) * np.exp(-np.arange(n) / (dur / 6.9 * SR))
    ir = lp(ir, oscuro); ir[:int(0.01 * SR)] *= np.linspace(0, 1, int(0.01 * SR))
    ir /= np.sqrt(np.sum(ir ** 2))
    seco = np.concatenate([x, np.zeros(n)])
    w = signal.fftconvolve(x, ir)[: len(seco)]
    w = np.pad(w, (0, len(seco) - len(w)))
    return seco * (1 - humedo) + w * humedo * 0.6
def recortar_cola(x, umbral=1e-4):
    idx = np.where(np.abs(x) > umbral * np.max(np.abs(x)))[0]
    return x[: idx[-1] + int(0.05 * SR)] if len(idx) else x
def guardar(nombre, x, pico=0.85, cola=True, fade=0.03, carpeta=None):
    if cola: x = recortar_cola(x)
    x = norm(x, pico)
    n = int(fade * SR)
    if n and len(x) > 2 * n: x[-n:] *= np.linspace(1, 0, n)
    pcm = (np.clip(x, -1, 1) * 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f: tmp = f.name
    with wave.open(tmp, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', tmp, '-ac', '1', '-b:a', '96k', os.path.join(carpeta or OUT, nombre + '.mp3')], check=True)
    os.remove(tmp)
    print(f'{nombre}: {len(x) / SR:.1f} s')

# ---------- voces (formantes) ----------
VOCALES = {'a': (730, 1090, 2440), 'e': (530, 1840, 2480), 'i': (300, 2200, 2950), 'o': (570, 840, 2410), 'u': (330, 870, 2240)}
CONS = [(2500, 7000), (3500, 8000), (1500, 4000), (900, 2500)]  # s, sh, t/k, f/j

def fuente_glotal(f0):
    fase = np.cumsum(f0 / SR)
    saw = 2 * (fase % 1) - 1
    return lp(saw, 4000)
def formantes(x, vocal, escala=1.0, anchos=(90, 110, 170)):
    y = np.zeros_like(x)
    for k, (f, bw) in enumerate(zip(VOCALES[vocal], anchos)):
        f *= escala
        y += bp(x, f - bw, f + bw) * (1.0, 0.6, 0.25)[k]
    return y
def silaba(f0_base, escala, dur, enojo=0.0, vocal=None):
    vocal = vocal or rng.choice(list(VOCALES))
    n = int(dur * SR)
    contorno = f0_base * (1 + (0.12 + 0.25 * enojo) * np.sin(np.linspace(rng.uniform(0, 3), rng.uniform(3, 6), n)))
    contorno *= 1 + 0.01 * rng.standard_normal(n).cumsum() / np.sqrt(n)
    src = fuente_glotal(contorno) + 0.08 * rng.standard_normal(n)
    v = formantes(src, vocal, escala) * env(n, 0.025, dur * 0.4)
    if enojo: v = np.tanh(v * (1 + 3 * enojo) / (np.max(np.abs(v)) + 1e-9))
    # consonante antes de la vocal
    if rng.random() < 0.7:
        lo, hi = CONS[rng.integers(len(CONS))]
        c = bp(ruido(rng.uniform(0.025, 0.05)), lo, hi) * 0.25
        c *= env(len(c), 0.005, 0.02)
        v = np.concatenate([c / (np.max(np.abs(c)) + 1e-9) * 0.09, v / (np.max(np.abs(v)) + 1e-9)])
    return v

def voz(duracion, mujer, enojo=0.0, tasa=4.5, distancia=1.0):
    f0 = rng.uniform(180, 240) if mujer else rng.uniform(95, 145)
    f0 *= 1 + 0.35 * enojo
    escala = 1.15 if mujer else 1.0
    out = np.zeros(int(duracion * SR) + SR)
    pos = rng.uniform(0, 1.2)
    while pos < duracion:
        for _ in range(rng.integers(3, 10)):  # una frase
            d = rng.uniform(0.6, 1.4) / tasa
            s = silaba(f0 * rng.uniform(0.9, 1.12), escala, d, enojo)
            i = int(pos * SR)
            if i + len(s) >= len(out): break
            out[i:i + len(s)] += s * rng.uniform(0.6, 1.0)
            pos += d * 0.85
        pos += rng.uniform(0.25, 1.2) / (1 + enojo)
    out = out[: int(duracion * SR)]
    return lp(out, 5000 / distancia) / distancia

def multitud(duracion, voces, enojados, tasa, nombre):
    total = np.zeros(int(duracion * SR))
    for k in range(voces):
        enojo = rng.uniform(0.5, 1.0) if k < enojados else rng.uniform(0, 0.15)
        dist = rng.uniform(1.0, 3.0) if k >= enojados else rng.uniform(0.9, 1.6)
        total += voz(duracion, rng.random() < 0.45, enojo, tasa * (1 + 0.4 * enojo), dist) * rng.uniform(0.5, 1.0)
    # rumor de fondo de mucha gente lejana
    fondo = bp(ruido(duracion), 150, 900) * 0.15
    fondo *= 1 + 0.4 * np.sin(2 * np.pi * 0.3 * t(duracion))
    total = norm(total) + fondo
    total *= env(len(total), 0.8, 1.6)
    guardar(nombre, reverb(total, 1.6, 0.3, 3500))

# ---------- efectos ----------
def grito(nombre, mujer=True):
    d = 1.9
    n = int(d * SR); tt = t(d)
    base = 520 if mujer else 260
    pico = 1150 if mujer else 560
    sube = np.clip(tt / 0.18, 0, 1)
    baja = np.clip((tt - 1.25) / 0.6, 0, 1)
    f0 = base + (pico - base) * sube - (pico - base) * 0.55 * baja
    f0 *= 1 + 0.03 * np.sin(2 * np.pi * 6.5 * tt) + 0.012 * rng.standard_normal(n).cumsum() / np.sqrt(n) * 8
    src = fuente_glotal(f0)
    src *= 1 + 0.35 * np.sin(np.cumsum(f0 / 2 / SR) * 2 * np.pi)  # aspereza (subarmónico)
    src += 0.25 * rng.standard_normal(n)
    v = formantes(src, 'a', 1.35 if mujer else 1.1, (160, 200, 300)) + 0.4 * formantes(src, 'e', 1.3, (200, 250, 300))
    v = np.tanh(3 * v / np.max(np.abs(v)))
    v *= env(n, 0.04, 0.5) * (1 - 0.2 * baja)
    v = lp(v, 4500)
    guardar(nombre, reverb(v, 2.6, 0.45, 3200))

def garras():
    partes = []
    for k in range(3):
        d = 0.2
        x = ruido(d)
        tt = t(d)
        textura = (signal.square(2 * np.pi * rng.uniform(70, 120) * tt, 0.2) + 1) / 2
        centro = np.linspace(5500, 2200, len(x))
        y = np.zeros_like(x)
        for j in range(4):
            seg = slice(j * len(x) // 4, (j + 1) * len(x) // 4)
            c = centro[seg].mean()
            y[seg] = bp(x, c * 0.6, c * 1.4)[seg]
        y *= textura * env(len(y), 0.01, 0.08)
        partes.append((y, 0.12 + k * 0.13, 1.0))
    golpe = lp(ruido(0.15), 300) * dec(int(0.15 * SR), 0.04)
    desgarro = bp(ruido(0.35), 800, 3000) * dec(int(0.35 * SR), 0.1) * 0.5
    x = mezclar(1.0, *partes, (norm(golpe), 0.0, 0.6), (norm(desgarro), 0.45, 0.4))
    guardar('garras', reverb(x, 0.8, 0.2))

def campana(nombre, f=196, golpes=3, separacion=2.3):
    parciales = [(0.5, 1.0, 4.0), (1.0, 0.8, 3.0), (1.19, 0.5, 2.0), (1.5, 0.35, 1.6), (2.0, 0.6, 1.4), (2.51, 0.25, 0.9), (3.01, 0.2, 0.7), (4.16, 0.12, 0.5), (5.43, 0.06, 0.3)]
    d = 5.0
    n = int(d * SR); tt = t(d)
    toque = np.zeros(n)
    for r, a, tau in parciales:
        toque += a * np.sin(2 * np.pi * f * r * tt + rng.uniform(0, 6)) * np.exp(-tt / tau)
    golpe = bp(ruido(0.03), 1000, 5000) * 0.4
    toque[: len(golpe)] += golpe
    x = mezclar(separacion * golpes + d, *[(toque, k * separacion, 1.0 if k == 0 else 0.85) for k in range(golpes)])
    guardar(nombre, reverb(x, 3.0, 0.35, 5000))

def carrillon():
    notas = [523.3, 659.3, 784.0, 1046.5, 784.0, 659.3, 784.0, 1046.5]
    d = 2.5; tt = t(d); partes = []
    for k, f in enumerate(notas):
        s = sum(a * np.sin(2 * np.pi * f * r * tt) * np.exp(-tt / tau) for r, a, tau in [(1, 1, 1.2), (2, 0.4, 0.6), (2.76, 0.2, 0.4), (5.4, 0.1, 0.2)])
        partes.append((s, k * 0.28, 0.7))
    campanon = sum(a * np.sin(2 * np.pi * 131 * r * t(5)) * np.exp(-t(5) / tau) for r, a, tau in [(0.5, 1, 3), (1, 0.8, 2.5), (1.19, 0.4, 1.5), (2, 0.5, 1.2), (2.5, 0.2, 0.8)])
    x = mezclar(7, *partes, (campanon, 0, 0.8), (campanon, 2.4, 0.7))
    guardar('victoria_pueblo', reverb(x, 3.0, 0.35, 6000))

def viento():
    d = 16.0; tt = t(d)
    x = lp(ruido(d), 900, 1)
    gust = 0.55 + 0.45 * np.sin(2 * np.pi * 0.07 * tt) * np.sin(2 * np.pi * 0.11 * tt + 1)
    y = bp(x, 120, 700) * gust
    silbido = np.zeros_like(tt)
    for c, ph in [(650, 0), (980, 2)]:
        f = c * (1 + 0.15 * np.sin(2 * np.pi * 0.05 * tt + ph))
        silbido += np.sin(np.cumsum(2 * np.pi * f / SR)) * (0.5 + 0.5 * np.sin(2 * np.pi * 0.09 * tt + ph)) ** 3
    y = norm(y) + 0.05 * silbido + 0.25 * norm(bp(ruido(d), 1500, 4000)) * gust ** 2 * 0.3
    # bucle sin cortes: fundido cruzado entre el final y el principio
    nf = int(2 * SR)
    y[:nf] = y[:nf] * np.linspace(0, 1, nf) + y[-nf:] * np.linspace(1, 0, nf)
    y = y[:-nf]
    guardar('viento', y, 0.6, cola=False, fade=0)

def lobo():
    d = 3.4; n = int(d * SR); tt = t(d)
    f0 = np.interp(tt, [0, 0.35, 1.6, 2.6, 3.4], [330, 560, 600, 520, 300])
    f0 *= 1 + 0.008 * np.sin(2 * np.pi * 5 * tt)
    fase = np.cumsum(2 * np.pi * f0 / SR)
    x = np.sin(fase) + 0.25 * np.sin(2 * fase) + 0.08 * np.sin(3 * fase)
    x *= env(n, 0.3, 1.0)
    x += 0.04 * bp(ruido(d), 500, 2500) * env(n, 0.3, 1.0)
    guardar('lobo', reverb(lp(x, 2500), 3.5, 0.55, 2500), 0.7)

def horca():
    # crujido de la soga y la trampilla que cae
    d = 1.0; n = int(d * SR)
    clicks = np.zeros(n); pos = 0
    while pos < n:
        clicks[pos] = rng.uniform(0.5, 1); pos += int(SR / rng.uniform(25, 70))
    cruj = bp(clicks, 300, 1100) * env(n, 0.2, 0.3)
    cruj = norm(cruj)
    golpe = lp(ruido(0.4), 160) * dec(int(0.4 * SR), 0.08)
    grave = np.sin(2 * np.pi * 52 * t(0.6)) * dec(int(0.6 * SR), 0.15)
    madera = bp(ruido(0.12), 900, 3500) * dec(int(0.12 * SR), 0.02)
    tension = bp(ruido(1.2), 200, 700) * dec(int(1.2 * SR), 0.4) * 0.3
    x = mezclar(3.2, (cruj, 0, 0.5), (norm(golpe), 1.1, 1.0), (norm(grave), 1.1, 0.9), (norm(madera), 1.1, 0.6), (norm(tension), 1.25, 0.6), (cruj[: int(0.6 * SR)], 1.6, 0.35))
    guardar('horca', reverb(x, 1.8, 0.3, 3000))

def desaparecer():
    d = 2.4; n = int(d * SR); tt = t(d)
    x = ruido(d); y = np.zeros(n)
    centro = np.interp(tt, [0, 1.0, 2.4], [300, 2400, 200])
    bloques = 24
    for j in range(bloques):
        seg = slice(j * n // bloques, (j + 1) * n // bloques)
        c = centro[seg].mean()
        y[seg] = bp(x, c * 0.7, c * 1.3)[seg]
    y *= np.sin(np.pi * tt / d) ** 2
    dron = (np.sin(2 * np.pi * 55 * tt) + np.sin(2 * np.pi * 56.5 * tt) + 0.5 * np.sin(2 * np.pi * 82.4 * tt)) * np.sin(np.pi * tt / d)
    rev = reverb(norm(y), 2.5, 0.6, 3000)
    rev = np.concatenate([rev[::-1][: int(0.8 * SR)], rev])  # eco invertido antes
    guardar('desaparecer', mezclar(len(rev) / SR, (rev, 0, 1.0), (norm(dron), 0.8, 0.35)))

def coro(f, d, vocal='a'):
    n = int(d * SR); tt = t(d)
    f0 = f * (1 + 0.006 * np.sin(2 * np.pi * rng.uniform(4.5, 5.5) * tt + rng.uniform(0, 6)))
    return formantes(fuente_glotal(f0) + 0.05 * rng.standard_normal(n), vocal, 1.1 if f > 200 else 1.0)

def exorcismo():
    d = 2.6
    voces = sum(norm(coro(f * rng.uniform(0.997, 1.003), d)) for f in [146.8, 220, 293.7, 349.2, 440, 587.3])
    voces *= np.linspace(0, 1, len(voces)) ** 2
    estallido = norm(bp(ruido(1.5), 500, 8000)) * dec(int(1.5 * SR), 0.35)
    boom = np.sin(2 * np.pi * 45 * t(1.5)) * dec(int(1.5 * SR), 0.4)
    brillo = sum(np.sin(2 * np.pi * f * t(2)) * dec(int(2 * SR), 0.6) for f in [1760, 2217, 2637, 3520])
    x = mezclar(5, (norm(voces), 0, 0.7), (estallido, 2.5, 0.8), (norm(boom), 2.5, 1.0), (norm(brillo), 2.5, 0.35))
    guardar('exorcismo', reverb(x, 3.0, 0.4, 6000))

def ballesta():
    f = 98; N = int(SR / f)
    buf = rng.uniform(-1, 1, N); out = np.zeros(int(0.6 * SR))
    for i in range(len(out)):
        out[i] = buf[i % N]
        buf[i % N] = 0.5 * (buf[i % N] + buf[(i + 1) % N]) * 0.993
    golpe = hp(ruido(0.02), 2000) * dec(int(0.02 * SR), 0.004)
    d = 0.35; n = int(d * SR); tt = t(d); x = ruido(d); y = np.zeros(n)
    for j in range(10):
        seg = slice(j * n // 10, (j + 1) * n // 10)
        c = np.interp(j, [0, 9], [3500, 900])
        y[seg] = bp(x, c * 0.7, c * 1.3)[seg]
    y *= np.sin(np.pi * tt / d)
    impacto = lp(ruido(0.15), 400) * dec(int(0.15 * SR), 0.03)
    x = mezclar(1.4, (norm(out), 0, 0.8), (norm(golpe), 0, 0.6), (norm(y), 0.05, 0.6), (norm(impacto), 0.42, 1.0))
    guardar('ballesta', reverb(x, 1.2, 0.2))

def campanita():
    d = 2.2; tt = t(d); partes = []
    for k, f in enumerate([1318.5, 1760, 2637]):
        s = sum(a * np.sin(2 * np.pi * f * r * tt) * np.exp(-tt / tau) for r, a, tau in [(1, 1, 0.9), (2.4, 0.3, 0.3), (3.9, 0.1, 0.15)])
        partes.append((s, k * 0.12, 0.6))
    guardar('proteger', reverb(mezclar(3, *partes), 2.0, 0.4, 7000), 0.6)

def vision():
    d = 2.2; tt = t(d)
    x = sum(np.sin(2 * np.pi * rng.uniform(1500, 4000) * tt + rng.uniform(0, 6)) * np.sin(np.pi * np.clip((tt - o) / 1.2, 0, 1)) ** 2 for o in rng.uniform(0, 0.9, 14))
    x += 0.3 * norm(bp(ruido(d), 4000, 9000)) * np.sin(np.pi * tt / d)
    pad = np.sin(2 * np.pi * 220 * tt) * 0.3 + np.sin(2 * np.pi * 330 * tt) * 0.2
    guardar('vision', reverb(norm(x) * 0.6 + pad * np.sin(np.pi * tt / d), 2.5, 0.5, 7000), 0.6)

def reloj():
    partes = []; pos = 0.0; paso = 0.32
    tic = bp(ruido(0.012), 2500, 6000) * dec(int(0.012 * SR), 0.002)
    while pos < 2.0:
        partes.append((norm(tic), pos, 0.8)); pos += paso; paso = max(0.04, paso * 0.85)
    x = mezclar(2.4, *partes)
    swell = norm(bp(ruido(2.0), 300, 3000)) * np.linspace(0, 1, int(2 * SR)) ** 3 * 0.4
    x[: len(swell)] += swell
    guardar('reloj', reverb(x, 1.5, 0.3), 0.6)

def burbujas():
    partes = []
    for k in range(9):
        d = rng.uniform(0.04, 0.08); tt = t(d)
        f = np.linspace(rng.uniform(300, 500), rng.uniform(800, 1400), len(tt))
        s = np.sin(np.cumsum(2 * np.pi * f / SR)) * np.sin(np.pi * tt / d)
        partes.append((s, rng.uniform(0, 1.1), rng.uniform(0.4, 0.8)))
    guardar('burbujas', reverb(mezclar(1.6, *partes), 0.8, 0.25), 0.55)

def pasos():
    partes = []
    for k in range(4):
        p = lp(ruido(0.09), 500) * dec(int(0.09 * SR), 0.02)
        p[: int(0.05 * SR)] += 0.2 * bp(ruido(0.05), 2000, 5000) * dec(int(0.05 * SR), 0.01)
        partes.append((norm(p), k * 0.38, 0.9 - 0.1 * k))
    hoja = norm(bp(ruido(0.3), 2000, 7000)) * env(int(0.3 * SR), 0.05, 0.2) * 0.3
    guardar('pasos', reverb(mezclar(2.0, *partes, (hoja, 1.55, 1.0)), 1.0, 0.2), 0.6)

def sello():
    g = lp(ruido(0.12), 250) * dec(int(0.12 * SR), 0.025)
    k = bp(ruido(0.05), 700, 2200) * dec(int(0.05 * SR), 0.008)
    guardar('sello', reverb(mezclar(0.4, (norm(g), 0, 1), (norm(k), 0, 0.5)), 0.6, 0.15), 0.7)

def latido():
    def golpe(f, g):
        d = 0.16; return np.sin(2 * np.pi * f * t(d)) * dec(int(d * SR), 0.045) * g
    x = mezclar(0.7, (golpe(55, 1), 0, 1), (golpe(48, 0.7), 0.24, 1))
    guardar('latido', lp(x, 200), 0.8)

def carta():
    d = 0.18; tt = t(d)
    x = hp(ruido(d), 1500) * np.sin(np.pi * tt / d) ** 2
    guardar('carta', x, 0.35)

def trueno_demonios():
    d = 6.0; n = int(d * SR); tt = t(d)
    crack = hp(ruido(0.3), 800) * dec(int(0.3 * SR), 0.05)
    rumble = lp(ruido(d), 120, 4) * (np.exp(-tt / 2.0)) * (1 + 0.5 * np.sin(2 * np.pi * 0.7 * tt))
    dron = sum(np.sin(2 * np.pi * f * tt) for f in [36.7, 55, 58.3]) * np.sin(np.pi * tt / d) * 0.3
    risa = np.zeros(n)  # carcajada grave: ráfagas de "ja" con formante o
    for k in range(7):
        s = silaba(85, 0.85, 0.14, 0.6, 'o'); i = int((2.0 + k * 0.19) * SR); risa[i:i + len(s)] += norm(s) * (1 - k * 0.08)
    x = mezclar(d, (norm(crack), 0, 0.8), (norm(rumble), 0, 1), (norm(dron), 0, 0.6), (lp(risa, 1800), 0, 0.55))
    guardar('victoria_demonios', reverb(x, 3.5, 0.45, 2500))


# ---------- multitudes (tres estilos para elegir) ----------
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import habla

ESTILOS = {
    'a': dict(nombre='Plaza lejana', voces=30, corte=2200, sala=(2.4, 0.5), tasa=4.5, susurros=0),
    'b': dict(nombre='Corrillos inquietos', voces=12, corte=4800, sala=(1.4, 0.28), tasa=4.6, susurros=0, fondo=14),
    'c': dict(nombre='Susurros y lamentos', voces=7, corte=3500, sala=(2.0, 0.4), tasa=4.0, susurros=9),
}

def _gente(e, dur, tension_de, intensidad=1.0, corte_extra=1.0):
    total = np.zeros(int(dur * SR))
    def sumar(x, g, corte):
        nonlocal total
        x = lp(x[: len(total)], corte)
        total[: len(x)] += g * x / (np.max(np.abs(x)) + 1e-9)
    for k in range(e['voces']):
        h = habla.Hablante(rng, rng.random() < 0.5, tension=tension_de(k))
        sumar(h.render(dur, e['tasa'], intensidad=intensidad), rng.uniform(0.45, 1.0), e['corte'] * corte_extra)
    for k in range(e.get('fondo', 0)):
        h = habla.Hablante(rng, rng.random() < 0.5, tension=tension_de(k) * 0.5)
        sumar(h.render(dur, e['tasa']), rng.uniform(0.15, 0.35), 1800)
    for k in range(e['susurros']):
        h = habla.Hablante(rng, rng.random() < 0.5, tension=tension_de(k) * 0.4, susurro=0.92)
        sumar(h.render(dur, 5.0, pausas=(0.2, 0.9)), rng.uniform(0.5, 0.9), 7000)
    return total

def _lamento(dur):
    """Quejidos y sollozos sueltos (estilo c)."""
    out = np.zeros(int(dur * SR))
    for ini in rng.uniform(0.5, dur - 1.5, 3):
        d = rng.uniform(0.6, 1.1); n = int(d * SR); tt = np.arange(n) / SR
        f0 = np.interp(tt, [0, d * 0.3, d], [rng.uniform(300, 380), rng.uniform(380, 450), rng.uniform(220, 280)])
        h = habla.Hablante(rng, True, susurro=0.3)
        formas = np.tile(np.array((600, 1000, 2700, 3600)) * 1.15, (n // habla.FRAME + 2, 1)).astype(float)
        amp = np.sin(np.pi * tt / d) * (0.7 + 0.3 * np.sin(2 * np.pi * 5.5 * tt))
        x = h._sintetizar(f0, amp, np.zeros(n), np.zeros(n, dtype=int), formas)
        i = int(ini * SR); out[i:i + n] += 0.5 * x[: len(out) - i]
    return out

def multitud_estilo(est, animo, dur):
    e = ESTILOS[est]
    if animo == 'preocupado':
        x = _gente(e, dur, lambda k: 0.55 if k < 2 else rng.uniform(0, 0.15))
    else:
        x = _gente(e, dur, lambda k: rng.uniform(0.55, 1.0) if k % 2 == 0 else rng.uniform(0.2, 0.5), 1.2, 1.2)
    x = hp(x, 160, 2)  # menos retumbe y más presencia de voces (filtro de fase cero, sin muescas)
    x = norm(x) + 0.9 * norm(signal.sosfiltfilt(signal.butter(2, [1200 / (SR / 2), 4500 / (SR / 2)], 'bandpass', output='sos'), x))
    if est == 'c': x = norm(x) + (0.5 if animo == 'preocupado' else 0.3) * norm(_lamento(dur))
    x = norm(x) + 0.12 * norm(bp(ruido(dur), 150, 900)) * (1 + 0.4 * np.sin(2 * np.pi * 0.3 * t(dur)))
    x *= env(len(x), 0.7, 1.4)
    return reverb(x, *e['sala'], 3500)

def exclamacion(mujer, vocal, dur, subida=1.4, grave=1.0):
    n = int(dur * SR); tt = np.arange(n) / SR
    base = (rng.uniform(260, 330) if mujer else rng.uniform(150, 200)) * grave
    f0 = base * np.interp(tt, [0, dur * 0.25, dur], [1.0, subida, subida * 0.8])
    h = habla.Hablante(rng, mujer, tension=1.0)
    destino = np.array(habla.VOCAL[vocal]) * h.escala * np.array([1.2, 1.05, 1, 1])
    formas = np.tile(destino, (n // habla.FRAME + 2, 1)).astype(float)
    amp = np.interp(tt, [0, 0.04, dur * 0.6, dur], [0, 1, 0.8, 0])
    return h._sintetizar(f0, amp, np.zeros(n), np.zeros(n, dtype=int), formas)

def victoria_plaza(est):
    """Cae un demonio en la horca: sorpresa, bronca y alivio a los gritos, nada alegre."""
    dur = 7.5
    partes = []
    # sorpresa: exclamaciones ahogadas
    for k in range(5):
        partes.append((norm(exclamacion(rng.random() < 0.5, 'o', rng.uniform(0.5, 0.8), 1.5)), rng.uniform(0.0, 0.6), rng.uniform(0.4, 0.7)))
    # gritos de triunfo con rabia
    for k in range(9):
        v = rng.choice(['a', 'e', 'o'])
        partes.append((norm(exclamacion(rng.random() < 0.4, v, rng.uniform(0.45, 0.9), rng.uniform(1.1, 1.35), rng.uniform(1.0, 1.25))), rng.uniform(0.8, 4.5), rng.uniform(0.5, 0.9)))
    gritos = mezclar(dur, *partes)
    base = multitud_estilo(est, 'enojado', dur)[: int(dur * SR)]
    base *= np.interp(np.arange(len(base)) / SR, [0, 0.8, 2.0, dur], [0.2, 0.6, 1.0, 0.8])
    x = norm(base) * 0.8 + reverb(norm(gritos), 1.6, 0.35, 4000)[: len(base)] * 0.9
    return x

def generar_multitudes(est, carpeta=None, sufijo=''):
    guardar('multitud_dia' + sufijo, multitud_estilo(est, 'preocupado', 7.0), carpeta=carpeta)
    guardar('multitud_enojo' + sufijo, multitud_estilo(est, 'enojado', 6.0), carpeta=carpeta)
    guardar('murmullo_desaparecido' + sufijo, multitud_estilo(est, 'preocupado', 5.0) * 0.8, 0.7, carpeta=carpeta)
    guardar('plaza_victoria' + sufijo, victoria_plaza(est), carpeta=carpeta)

def opciones(carpeta):
    os.makedirs(carpeta, exist_ok=True)
    for est, e in ESTILOS.items():
        a = multitud_estilo(est, 'preocupado', 6.0); b = multitud_estilo(est, 'enojado', 6.0)
        nf = int(1.5 * SR); ia = int(5.0 * SR)
        x = np.zeros(ia + len(b))
        x[: len(a)] += a * np.concatenate([np.ones(ia), np.linspace(1, 0, len(a) - ia)])[: len(a)]
        x[ia:] += b * np.concatenate([np.linspace(0, 1, nf), np.ones(len(b) - nf)])
        guardar(f'Murmullo opcion {est.upper()} - {e["nombre"]}', x, carpeta=carpeta)

def grito_horror_mujer():
    guardar('grito_horror', reverb(habla.grito_horror(rng), 2.4, 0.4, 3500))

def corte():
    """Zarpazo del tutorial (pág. 3): silbido del golpe, impacto seco y desgarro. Sin zumbidos (el de garras sonaba eléctrico)."""
    # silbido: ruido que barre de grave a agudo, como algo cortando el aire
    d = 0.22; x = ruido(d); n = len(x)
    y = np.zeros(n); pasos = 8
    for j in range(pasos):
        seg = slice(j * n // pasos, (j + 1) * n // pasos)
        c = 700 + 2600 * (j / pasos) ** 1.5
        y[seg] = bp(x, c * 0.7, c * 1.3)[seg]
    silbido = y * np.sin(np.linspace(0, np.pi, n)) ** 2
    # impacto: golpe grave con caída de tono + crujido corto
    di = 0.35; ti = t(di)
    f = 95 * np.exp(-ti / 0.08) + 45
    golpe = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-ti / 0.09)
    crujido = bp(ruido(di), 250, 1800) * np.exp(-ti / 0.035)
    # desgarro: tela y carne que se rasgan, con textura irregular (no periódica)
    dd = 0.3; td = t(dd)
    textura = np.clip(lp(np.abs(ruido(dd)), 60) * 6, 0, 1)
    desgarro = bp(ruido(dd), 1200, 4500) * textura * np.exp(-td / 0.09)
    x = mezclar(1.4, (norm(silbido), 0.0, 0.45), (norm(golpe), 0.2, 1.0), (norm(crujido), 0.2, 0.55), (norm(desgarro), 0.23, 0.35))
    guardar('corte', reverb(lp(x, 9000), 1.2, 0.18, 4500))

def campanas_catedral():
    """Final del tutorial (pág. 7): campanas grandes de catedral que repican y se superponen."""
    parciales = [(0.5, 1.0, 6.0), (1.0, 0.85, 4.5), (1.2, 0.55, 3.0), (1.5, 0.35, 2.4), (2.0, 0.6, 2.0), (2.52, 0.22, 1.2), (3.0, 0.18, 0.9), (4.2, 0.1, 0.6)]
    def toque(f, d=7.0):
        tt = t(d)
        x = sum(a * np.sin(2 * np.pi * f * r * tt + rng.uniform(0, 6)) * np.exp(-tt / tau) for r, a, tau in parciales)
        golpe = lp(bp(ruido(0.04), 400, 3000), 3000) * 0.5
        x[: len(golpe)] += golpe
        return x
    grande, media, chica = toque(110), toque(146.8), toque(196)
    # repique: la grande marca el pulso y las otras dos responden
    orden = [(grande, 0.0, 1.0), (media, 1.1, 0.8), (chica, 1.9, 0.7), (grande, 2.8, 0.95), (media, 3.7, 0.75), (chica, 4.4, 0.65), (grande, 5.4, 0.9)]
    x = mezclar(13.0, *orden)
    guardar('campanas_catedral', reverb(x, 4.5, 0.42, 4500))

if __name__ == '__main__':
    # python3 tools/sonidos.py                      -> todos los efectos sintetizados (las multitudes NO: usan voces reales,
    #                                                   ver tools/voces_gemini.py y tools/multitud_voces.py)
    # python3 tools/sonidos.py sinteticas [a|b|c]    -> además, las multitudes sintetizadas viejas (descartadas por Fran)
    # python3 tools/sonidos.py opciones <carpeta>    -> solo las 3 muestras de murmullo sintetizado
    if len(sys.argv) > 1 and sys.argv[1] == 'opciones':
        opciones(sys.argv[2]); sys.exit()
    if len(sys.argv) > 1 and sys.argv[1] == 'sinteticas':
        generar_multitudes(sys.argv[2] if len(sys.argv) > 2 else 'c')
    grito_horror_mujer()
    campana('campana_noche', f=130, golpes=4, separacion=2.6)
    garras(); campana('campana'); carrillon(); viento(); lobo(); horca(); desaparecer()
    exorcismo(); ballesta(); campanita(); vision(); reloj(); burbujas(); pasos(); sello(); latido(); carta()
    trueno_demonios()
    corte(); campanas_catedral()
