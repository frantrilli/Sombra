# Susurros de la Médium: voces de hombre y mujer que llegan "del más allá".
# Mezcla, para cada respuesta (malo, bueno, traidor):
#   - murmullo de muertos de fondo (siempre)
#   - llantos y lamentos (solo malo y traidor)
#   - la frase susurrada por una mujer y por un hombre, desfasadas y a cada lado
#   - eco con repeticiones y una cola de reverberación larga
# Entrada: una carpeta con  mujer_<tipo>.mp3, hombre_<tipo>.mp3, murmullo.mp3, lamento.mp3
# Uso: python3 tools/susurros_mas_alla.py <carpeta_entrada> [carpeta_salida]
import os, sys, subprocess, tempfile
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

SR = 44100
TIPOS = ('malo', 'bueno', 'traidor')
rng = np.random.default_rng(7)


def leer(p):
    crudo = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'],
                           capture_output=True, check=True).stdout
    return np.frombuffer(crudo, dtype=np.float32).astype(np.float64)


def filtro(x, tipo, f):
    return sosfilt(butter(4, f, tipo, fs=SR, output='sos'), x)


def fundido(x, ent=0.4, sal=0.8):
    x = x.copy()
    a, b = int(ent * SR), int(sal * SR)
    x[:a] *= np.linspace(0, 1, a)
    x[-b:] *= np.linspace(1, 0, b)
    return x


def tramo(x, dur):
    n = int(dur * SR)
    while len(x) < n:
        x = np.concatenate([x, x])
    i = rng.integers(0, len(x) - n + 1)
    return x[i:i + n]


def recortar_silencio(x, umbral=0.01):
    idx = np.nonzero(np.abs(x) > umbral * np.max(np.abs(x)))[0]
    return x[max(idx[0] - 2000, 0):idx[-1] + 4000] if len(idx) else x


def eco(est, taps=((0.21, 0.5), (0.43, 0.33), (0.71, 0.2), (1.05, 0.12)), cola=3.2, humedo=0.45):
    """Eco de ultratumba: repeticiones que se alternan de lado y una cola de reverberación larga."""
    izq, der = est
    sal_i, sal_d = izq.copy(), der.copy()
    extra = int((max(t for t, _ in taps) + cola) * SR)
    sal_i = np.pad(sal_i, (0, extra)); sal_d = np.pad(sal_d, (0, extra))
    for k, (t, g) in enumerate(taps):
        d = int(t * SR)
        src = filtro(izq if k % 2 else der, 'lowpass', 3200 - 500 * k)
        (sal_i if k % 2 == 0 else sal_d)[d:d + len(src)] += g * src
    n = int(cola * SR)
    env = np.exp(-np.linspace(0, 6, n))
    ir_i = rng.standard_normal(n) * env; ir_d = rng.standard_normal(n) * env
    ir_i /= np.sqrt(np.sum(ir_i ** 2)); ir_d /= np.sqrt(np.sum(ir_d ** 2))
    rev_i = fftconvolve(filtro(sal_i, 'lowpass', 4000), ir_i)[:len(sal_i)]
    rev_d = fftconvolve(filtro(sal_d, 'lowpass', 4000), ir_d)[:len(sal_d)]
    return np.stack([(1 - humedo) * sal_i + humedo * rev_i, (1 - humedo) * sal_d + humedo * rev_d])


def paneo(x, p):  # p: -1 izquierda, 1 derecha
    return np.stack([x * np.sqrt((1 - p) / 2), x * np.sqrt((1 + p) / 2)])


def poner(lienzo, est, t0, g):
    i = int(t0 * SR)
    n = min(est.shape[1], lienzo.shape[1] - i)
    lienzo[:, i:i + n] += g * est[:, :n]


def rms(x):
    return np.sqrt(np.mean(x ** 2)) + 1e-9


def mezclar(entrada, tipo):
    mujer = recortar_silencio(leer(os.path.join(entrada, f'mujer_{tipo}.mp3')))
    hombre = recortar_silencio(leer(os.path.join(entrada, f'hombre_{tipo}.mp3')))
    mujer /= rms(mujer); hombre /= rms(hombre)
    voces = max(len(mujer), len(hombre) + int(0.35 * SR)) / SR
    dur = voces + 4.5
    lienzo = np.zeros((2, int(dur * SR)))

    # Las dos voces, una a cada lado, la del hombre entra un poco después y más grave de timbre.
    sec = np.zeros((2, int((voces + 0.1) * SR)))
    poner(sec, paneo(filtro(mujer, 'highpass', 180), -0.45), 0.0, 0.11)
    poner(sec, paneo(filtro(hombre, 'highpass', 90), 0.45), 0.35, 0.11)
    poner(lienzo, eco(sec), 1.0, 1.0)

    # Murmullo de los muertos de fondo, lejano y oscuro.
    murm = filtro(filtro(tramo(leer(os.path.join(entrada, 'murmullo.mp3')), dur), 'lowpass', 2600), 'highpass', 120)
    murm = fundido(murm / rms(murm), 1.2, 2.0)
    poner(lienzo, eco(np.stack([murm, np.roll(murm, 9000)]), cola=2.5, humedo=0.5), 0, 0.022)

    # Llantos y lamentos, solo cuando la respuesta es mala.
    if tipo in ('malo', 'traidor'):
        lam = filtro(tramo(leer(os.path.join(entrada, 'lamento.mp3')), dur - 0.5), 'lowpass', 3500)
        lam = fundido(lam / rms(lam), 1.5, 2.0)
        poner(lienzo, eco(np.stack([np.roll(lam, 6000), lam]), cola=2.8, humedo=0.55), 0.5, 0.03)

    pico = np.max(np.abs(lienzo))
    lienzo = lienzo / pico * 0.8
    n = int(2.0 * SR)
    lienzo[:, -n:] *= np.linspace(1, 0, n)
    return lienzo


def guardar(est, ruta):
    with tempfile.NamedTemporaryFile(suffix='.f32') as f:
        f.write(est.T.astype(np.float32).tobytes()); f.flush()
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', f.name,
                        '-codec:a', 'libmp3lame', '-b:a', '112k', ruta], check=True)


if __name__ == '__main__':
    entrada = sys.argv[1]
    salida = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'sonidos')
    for t in TIPOS:
        if not os.path.exists(os.path.join(entrada, f'mujer_{t}.mp3')):
            print('falta', t); continue
        ruta = os.path.join(salida, f'susurro_{t}.mp3')
        guardar(mezclar(entrada, t), ruta)
        print('listo', ruta)
