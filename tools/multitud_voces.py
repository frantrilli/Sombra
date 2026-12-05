# Arma las multitudes con voces reales (grabadas con tools/voces_gemini.py).
# Corta cada diálogo en frases, las superpone a distintas distancias y les pone eco de plaza.
# Uso: python3 tools/multitud_voces.py [carpeta_voces] [carpeta_salida]   (por defecto tools/voces y public/assets/sonidos)
import os, sys, glob, wave, subprocess, tempfile
import numpy as np
from scipy import signal
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sonidos as S
from sonidos import SR, lp, hp, reverb, norm, guardar

rng = np.random.default_rng(11)


def leer(p):
    with wave.open(p) as w:
        x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(float) / 32768
        sr = w.getframerate()
    return signal.resample_poly(x, 147, 80) if sr == 24000 else x


def frases(x, umbral_db=-38, silencio=0.22, minimo=0.35, maximo=4.5):
    """Corta en frases por los silencios."""
    h = int(0.02 * SR)
    rms = np.sqrt(np.convolve(x ** 2, np.ones(h) / h, 'same'))
    voz = rms > np.max(rms) * 10 ** (umbral_db / 20)
    trozos, ini, calla = [], None, 0
    for i in range(0, len(x), h):
        if voz[i]:
            if ini is None: ini = i
            calla = 0
        elif ini is not None:
            calla += h
            if calla >= silencio * SR:
                fin = i - calla + h
                if minimo * SR <= fin - ini <= maximo * SR: trozos.append(x[max(0, ini - h):fin + h])
                ini, calla = None, 0
    out = []
    for s in trozos:
        s = s.copy(); n = int(0.015 * SR)
        s[:n] *= np.linspace(0, 1, n); s[-n:] *= np.linspace(1, 0, n)
        out.append(s / (np.max(np.abs(s)) + 1e-9))
    return out


def tono(s, factor):
    """Cambia un poco el tono (y el ritmo) para que parezca otra persona."""
    if abs(factor - 1) < 0.01: return s
    return signal.resample(s, int(len(s) / factor))


def masculinizar(s, factor):
    """Baja el tono y el timbre sin cambiar la duración (rubberband de ffmpeg): suena como un hombre más grave."""
    with tempfile.TemporaryDirectory() as d:
        a, b = os.path.join(d, 'a.wav'), os.path.join(d, 'b.wav')
        with wave.open(a, 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(s, -1, 1) * 32767).astype(np.int16).tobytes())
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', a, '-af', f'rubberband=pitch={factor:.3f}:formant=shifted', b], check=True)
        with wave.open(b) as w: y = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(float) / 32768
    return y / (np.max(np.abs(y)) + 1e-9)


def colocar(lienzo, s, t0, g):
    i = int(t0 * SR)
    if i < 0: s, i = s[-i:], 0
    if i >= len(lienzo) or not len(s): return
    n = min(len(s), len(lienzo) - i)
    lienzo[i:i + n] += s[:n] * g


def plaza(banco, dur, cerca, lejos, g_cerca=(0.5, 0.85), g_lejos=(0.12, 0.3), fondo=None, oscuro=2600, banco_lejos=None, segundo=None):
    """cerca: frases claras en primer plano. lejos: murmullo de gente detrás.
    segundo: (banco, cantidad, ganancias) de voces intermedias, por ejemplo preocupados entre los enojados."""
    seco = np.zeros(int(dur * SR)); dist = np.zeros(int(dur * SR))
    banco_lejos = banco_lejos or banco
    for k in range(lejos):
        s = tono(banco_lejos[rng.integers(len(banco_lejos))], rng.uniform(0.88, 1.12))
        colocar(dist, s, rng.uniform(-0.5, dur - 0.3), rng.uniform(*g_lejos))
    dist = lp(hp(dist, 200), oscuro)
    huecos = np.linspace(0.1, dur - 1.2, cerca) + rng.uniform(-0.25, 0.25, cerca)
    for t0 in huecos:
        s = tono(banco[rng.integers(len(banco))], rng.uniform(0.96, 1.04))
        colocar(seco, s, max(0, t0), rng.uniform(*g_cerca))
    if segundo:
        b2, cant, g2 = segundo
        for k in range(cant):
            s = lp(tono(b2[rng.integers(len(b2))], rng.uniform(0.95, 1.05)), 4500)
            colocar(seco, s, rng.uniform(0, dur - 1), rng.uniform(*g2))
    largo = int((dur + 0.8) * SR)
    def ajustar(v): return np.pad(v, (0, max(0, largo - len(v))))[:largo]
    mezcla = ajustar(reverb(hp(seco, 120), dur=1.6, humedo=0.22, oscuro=6000)) + ajustar(reverb(dist, dur=2.4, humedo=0.5, oscuro=3000))
    if fondo is not None: mezcla += ajustar(fondo)
    n = int(0.5 * SR); mezcla[:n] *= np.linspace(0, 1, n)
    n = int(1.2 * SR); mezcla[-n:] *= np.linspace(1, 0, n) ** 1.5
    return mezcla


def susurro(banco, dur, cuantas):
    """Murmullo nervioso, bajito y apagado, como gente hablando entre dientes."""
    lienzo = np.zeros(int(dur * SR))
    for k in range(cuantas):
        s = tono(banco[rng.integers(len(banco))], rng.uniform(0.9, 1.08))
        colocar(lienzo, s, rng.uniform(-0.3, dur - 0.8), rng.uniform(0.25, 0.55))
    x = reverb(lp(hp(lienzo, 250), 3200), dur=2.0, humedo=0.4, oscuro=3500)[:int((dur + 0.6) * SR)]
    n = int(0.6 * SR); x[:n] *= np.linspace(0, 1, n)
    n = int(1.4 * SR); x[-n:] *= np.linspace(1, 0, n) ** 1.5
    return x


def main(voces, salida, grito=False):
    banco = {a: sum((frases(leer(p)) for p in sorted(glob.glob(os.path.join(voces, a + '_*.wav')))), [])
             for a in ('preocupado', 'enojado', 'victoria')}
    for a, b in banco.items(): print(a, len(b), 'frases')
    pre, enf, vic = banco['preocupado'], banco['enojado'], banco['victoria']
    # hombres: las mismas frases con voz más grave y otro timbre
    enf_h = [masculinizar(s, rng.uniform(0.72, 0.84)) for s in enf]
    pre_h = [masculinizar(s, rng.uniform(0.74, 0.86)) for s in pre[::2]]
    todos = pre + pre_h + enf[:8] + enf_h[:8]
    # plaza de día: preocupados adelante y un murmullo denso de mucha gente detrás
    fondo = plaza(todos, 8.0, cerca=0, lejos=90, g_lejos=(0.1, 0.24), oscuro=2200) * 0.9
    guardar('multitud_dia', plaza(pre + enf[:4], 8.0, cerca=6, lejos=50, banco_lejos=todos, fondo=fondo), pico=0.8, carpeta=salida)
    # debate: hombres y mujeres enojados adelante, algunos preocupados en el medio y la plaza agitada atrás
    fondo = plaza(enf + enf_h + pre_h, 7.0, cerca=0, lejos=70, g_lejos=(0.12, 0.28), oscuro=2600) * 0.85
    guardar('multitud_enojo', plaza(enf_h + enf_h + enf, 7.0, cerca=9, lejos=40, g_cerca=(0.6, 0.95), g_lejos=(0.15, 0.35), oscuro=3200,
                                    banco_lejos=enf + enf_h, fondo=fondo, segundo=(pre + pre_h, 5, (0.3, 0.5))), pico=0.85, carpeta=salida)
    guardar('murmullo_desaparecido', susurro(pre, 6.0, 16), pico=0.6, carpeta=salida)
    # victoria: sorpresa y triunfo con rabia, con la plaza enojada de fondo
    fondo = plaza(enf + enf_h, 7.5, cerca=0, lejos=40, g_lejos=(0.12, 0.28), oscuro=3000) * 0.8
    guardar('plaza_victoria', plaza(vic, 7.5, cerca=9, lejos=30, g_cerca=(0.6, 1.0), g_lejos=(0.15, 0.32), fondo=fondo, oscuro=3200),
            pico=0.88, carpeta=salida)
    # el grito de horror queda el sintetizado de tools/sonidos.py (Fran lo prefirió); con grito=True se arma el de voz real
    gritos = sorted(glob.glob(os.path.join(voces, 'grito_*.wav')))
    if grito and gritos:
        g = leer(gritos[0]); g = g[: int(6.5 * SR)]
        n = int(0.8 * SR); g[-n:] *= np.linspace(1, 0, n)
        guardar('grito_horror', reverb(hp(g, 150), dur=2.0, humedo=0.3, oscuro=7000), pico=0.9, carpeta=salida)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'voces'), sys.argv[2] if len(sys.argv) > 2 else S.OUT)
