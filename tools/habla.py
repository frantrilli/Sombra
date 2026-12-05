# Voces sintéticas para multitudes y gritos: un "idioma" inventado con sílabas parecidas
# al castellano, para que suene a gente hablando pero no se entienda nada.
import numpy as np
from scipy import signal

SR = 44100
FRAME = 220  # 5 ms

# Formantes (F1, F2, F3, F4) de voz masculina; las voces femeninas se escalan
VOCAL = {
    'a': (750, 1250, 2550, 3500), 'e': (480, 1850, 2550, 3500), 'i': (300, 2250, 2950, 3700),
    'o': (500, 900, 2500, 3400), 'u': (330, 800, 2400, 3300),
}
# Consonantes: (tipo, banda de ruido o formantes de nasal)
CONS = {
    's': ('fric', (4000, 9000)), 'j': ('fric', (1200, 3500)), 'f': ('fric', (1500, 6000)), 'sh': ('fric', (2200, 5500)),
    't': ('oclu', (2500, 6000)), 'k': ('oclu', (1500, 3500)), 'p': ('oclu', (600, 2000)), 'd': ('oclu', (2000, 4500)),
    'm': ('nasal', None), 'n': ('nasal', None), 'l': ('liq', None), 'r': ('liq', None),
}
LETRAS = list(CONS)


def resonador(F, B):
    r = np.exp(-np.pi * B / SR)
    a = [1.0, -2 * r * np.cos(2 * np.pi * F / SR), r * r]
    return [sum(a)], a  # ganancia unitaria en continua (cascada tipo Klatt)


def filtrar_formantes(x, pistas, anchos):
    """Cascada de resonadores con formantes que cambian cada 5 ms."""
    y = x
    for k in range(pistas.shape[1]):
        out = np.zeros_like(y)
        zi = np.zeros(2)
        for f in range(0, len(y), FRAME):
            b, a = resonador(pistas[min(f // FRAME, len(pistas) - 1), k], anchos[k])
            seg, zi = signal.lfilter(b, a, y[f:f + FRAME], zi=zi)
            out[f:f + FRAME] = seg
        y = out
    return y / (np.max(np.abs(y)) + 1e-9)


class Hablante:
    def __init__(self, rng, mujer, tono=1.0, tension=0.0, susurro=0.0):
        self.rng, self.mujer, self.tension, self.susurro = rng, mujer, tension, susurro
        self.f0 = (rng.uniform(185, 235) if mujer else rng.uniform(100, 140)) * tono
        self.escala = rng.uniform(1.12, 1.2) if mujer else rng.uniform(0.95, 1.05)

    def frase(self, nsil, tasa, pregunta=False, exclamacion=False):
        """Devuelve la lista de sílabas: (consonante, vocal, duración, tónica)."""
        r = self.rng
        sil = []
        for i in range(nsil):
            c = r.choice(LETRAS) if r.random() < 0.8 else None
            v = r.choice(list(VOCAL), p=[0.28, 0.26, 0.14, 0.22, 0.10])
            dur = r.uniform(0.75, 1.3) / tasa
            tonica = r.random() < 0.3 or i == nsil - 2
            if tonica: dur *= 1.3
            sil.append((c, v, dur, tonica))
        return sil

    def render(self, duracion, tasa=4.5, pausas=(0.3, 1.2), intensidad=1.0, inicio=None):
        r = self.rng
        n = int(duracion * SR)
        f0 = np.zeros(n); voz_amp = np.zeros(n); ruido_amp = np.zeros(n)
        formas = np.zeros((n // FRAME + 2, 4)); bandas = np.zeros(n, dtype=int)
        f_actual = np.array(VOCAL['e']) * self.escala
        pos = int((r.uniform(0, 1.0) if inicio is None else inicio) * SR)
        while pos < n:
            nsil = int(r.integers(3, 11))
            excl = r.random() < self.tension * 0.5
            preg = not excl and r.random() < 0.25
            sil = self.frase(nsil, tasa * (1 + 0.3 * self.tension), preg, excl)
            total = sum(s[2] for s in sil)
            t_frase = 0.0
            for i, (c, v, dur, tonica) in enumerate(sil):
                ns = int(dur * SR)
                if pos + ns >= n: break
                # entonación: declinación, picos en tónicas, final de pregunta o exclamación
                prog = t_frase / total
                base = self.f0 * (1.12 - 0.22 * prog) * (1 + 0.35 * self.tension)
                pico = (1.18 + 0.25 * self.tension) if tonica else 1.0
                if preg and i >= nsil - 2: pico *= 1.25
                if excl and i < 2: pico *= 1.3
                contorno = base * np.interp(np.linspace(0, 1, ns), [0, 0.4, 1], [1.0, pico, pico * 0.95])
                contorno *= 1 + 0.015 * np.sin(2 * np.pi * r.uniform(4, 6) * np.arange(ns) / SR)
                # consonante
                nc = 0
                if c:
                    tipo, banda = CONS[c]
                    nc = int((0.05 if tipo == 'fric' else 0.03) * SR)
                    seg = slice(pos, pos + nc)
                    if tipo in ('fric', 'oclu'):
                        bandas[seg] = LETRAS.index(c)
                        e = np.ones(nc) if tipo == 'fric' else np.exp(-np.arange(nc) / (0.006 * SR))
                        ruido_amp[seg] = e * (0.35 if tipo == 'fric' else 0.6)
                    else:  # nasal o líquida: sonora y suave
                        f0[seg] = contorno[:nc]; voz_amp[seg] = 0.35
                        destino = (np.array((260, 1100, 2400, 3300)) if tipo == 'nasal' else np.array((380, 1300, 2500, 3400))) * self.escala
                        formas[pos // FRAME:(pos + nc) // FRAME + 1] = destino
                        f_actual = destino
                # vocal con transición de formantes de 40 ms
                nv = ns - nc
                a = pos + nc
                destino = np.array(VOCAL[v]) * self.escala * (1 + 0.15 * self.tension * np.array([1, 0.3, 0, 0]))
                nfr = nv // FRAME + 1
                tr = min(nfr, 8)
                fr0 = a // FRAME
                for k in range(nfr):
                    w = min(1, (k + 1) / tr)
                    if fr0 + k < len(formas): formas[fr0 + k] = f_actual * (1 - w) + destino * w
                f_actual = destino
                f0[a:a + nv] = contorno[nc:nc + nv]
                amp = (1.0 if tonica else 0.75) * intensidad
                voz_amp[a:a + nv] = amp * np.sin(np.pi * np.linspace(0, 1, nv)) ** 0.6
                pos += ns
                t_frase += dur
            pos += int(r.uniform(*pausas) * SR / (1 + self.tension))
        # rellenar formantes faltantes
        for k in range(1, len(formas)):
            if not formas[k].any(): formas[k] = formas[k - 1]
        if not formas[0].any(): formas[0] = np.array(VOCAL['e']) * self.escala
        return self._sintetizar(f0, voz_amp, ruido_amp, bandas, formas)

    def _sintetizar(self, f0, voz_amp, ruido_amp, bandas, formas):
        r = self.rng
        n = len(f0)
        jitter = 1 + 0.01 * signal.lfilter([1], [1, -0.995], r.standard_normal(n)) / 30
        fase = np.cumsum(np.maximum(f0, 60) * jitter / SR)
        ph = fase % 1
        pulso = np.where(ph < 0.6, 0.5 * (1 - np.cos(np.pi * ph / 0.6)), np.cos(np.pi * (ph - 0.6) / 0.8))  # Rosenberg
        fuente = np.diff(pulso, prepend=0) * 40
        inclinacion = 1500 + 2500 * self.tension
        fuente = signal.lfilter(*signal.butter(1, inclinacion / (SR / 2)), fuente)
        respiro = r.standard_normal(n) * (0.08 + 0.4 * self.susurro) * (0.5 + 0.5 * (ph < 0.5))
        exc = (fuente * (1 - self.susurro) + respiro) * voz_amp
        anchos = (80 + 40 * self.susurro, 100, 150, 200)
        voz = filtrar_formantes(exc, formas, anchos)
        # consonantes de ruido
        ruido = np.zeros(n)
        if ruido_amp.any():
            blanco = r.standard_normal(n)
            for i, c in enumerate(LETRAS):
                tipo, banda = CONS[c]
                m = bandas == i
                if banda and m.any():
                    sos = signal.butter(2, [banda[0] / (SR / 2), min(banda[1], SR / 2 - 200) / (SR / 2)], 'bandpass', output='sos')
                    ruido[m] = signal.sosfilt(sos, blanco)[m]
            ruido *= ruido_amp
            ruido = ruido / (np.max(np.abs(ruido)) + 1e-9) * 0.12
        y = voz + ruido
        if self.tension > 0.5: y = np.tanh(2.2 * y) / np.tanh(2.2)
        return y


def grito_horror(rng, dur=3.4):
    """Mujer que descubre un cuerpo: inhala con espanto y grita, con quiebres de voz."""
    n = int(dur * SR); t = np.arange(n) / SR
    f0 = np.interp(t, [0, 0.35, 0.5, 1.6, 2.1, 2.3, 2.45, 3.0, 3.4], [0, 0, 900, 1250, 1050, 0, 1150, 1000, 700])
    f0 *= 1 + 0.035 * np.sin(2 * np.pi * 7 * t) + 0.02 * signal.lfilter([1], [1, -0.99], rng.standard_normal(n)) / 15
    # quiebres de voz: saltos breves de tono
    for q in rng.uniform(0.6, 2.0, 4):
        i = int(q * SR); f0[i:i + int(0.06 * SR)] *= rng.choice([0.75, 1.3])
    voz_amp = np.interp(t, [0, 0.48, 0.55, 1.9, 2.15, 2.3, 2.42, 2.5, 3.1, 3.4], [0, 0, 1, 0.9, 0.5, 0, 0, 0.9, 0.6, 0])
    h = Hablante(rng, True, tension=1.0)
    formas = np.tile(np.array((1000, 1650, 3000, 4000)), (n // FRAME + 2, 1)).astype(float)
    formas[:, 0] *= 1 + 0.05 * np.sin(np.linspace(0, 9, len(formas)))
    y = h._sintetizar(np.where(f0 > 0, f0, 200), voz_amp, np.zeros(n), np.zeros(n, dtype=int), formas)
    # inhalación de espanto antes del grito
    inh = np.zeros(n); a, b = int(0.05 * SR), int(0.42 * SR)
    inh[a:b] = rng.standard_normal(b - a) * np.sin(np.pi * np.linspace(0, 1, b - a)) ** 2
    inh = signal.sosfilt(signal.butter(2, [900 / (SR / 2), 4000 / (SR / 2)], 'bandpass', output='sos'), inh)
    inh2 = np.zeros(n); a, b = int(2.28 * SR), int(2.45 * SR)
    inh2[a:b] = rng.standard_normal(b - a) * np.sin(np.pi * np.linspace(0, 1, b - a))
    inh2 = signal.sosfilt(signal.butter(2, [900 / (SR / 2), 4000 / (SR / 2)], 'bandpass', output='sos'), inh2)
    y = y / (np.max(np.abs(y)) + 1e-9) + 0.35 * inh / (np.max(np.abs(inh)) + 1e-9) + 0.25 * inh2 / (np.max(np.abs(inh2)) + 1e-9)
    return y
