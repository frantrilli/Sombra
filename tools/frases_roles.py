# Frase de presentación de cada personaje (se escucha al recibir la carta) y susurros de la Médium.
# Graba con Gemini TTS (tools/voces_gemini.py) y procesa: demonios más graves, eco de iglesia, susurros en coro.
# Uso: python3 tools/frases_roles.py grabar [carpeta_crudos]   -> pide las grabaciones (no repite las que existen)
#      python3 tools/frases_roles.py mezclar [carpeta_crudos]  -> arma los mp3 en public/assets/voces
import os, sys, glob
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from voces_gemini import tts
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CRUDOS = os.path.join(R, 'tools', 'voces', 'roles')
SALIDA = os.path.join(R, 'public', 'assets', 'voces')

NEUTRO = 'Spanish (neutral Latin American), theatrical audio drama, gothic horror. '
FRASES = {
    'habitante': ('Leda', 'A frightened townswoman, praying in a trembling, hushed voice:', 'Espero que Dios nos salve antes de que sea demasiado tarde.'),
    'demonio_mayor': ('Charon', 'An ancient demon king, extremely deep, slow, cold and menacing, savoring every word, with a dark rasp:', 'No vine a conquistar este pueblo. Siempre me perteneció.'),
    'demonio_menor': ('Fenrir', 'A hungry demon hiding among people, raspy, sinister and hissing, slow and predatory:', 'Las sombras son mi refugio. Sus habitantes, mi alimento.'),
    'acolito': ('Enceladus', 'A fanatic cult servant, breathy and secretive, devoted and slightly unhinged, half whispering:', 'He esperado demasiado por esta noche. Mi señor pronto sabrá que estoy aquí.'),
    'vidente': ('Aoede', 'A mysterious medium in a trance, soft, ethereal and haunting, slow:', 'Los muertos no guardan silencio. Somos nosotros quienes hemos dejado de escucharlos.'),
    'sacerdotisa': ('Kore', 'A solemn priestess, calm and grave, like a prayer in a cathedral:', 'Que la luz nos encuentre unidos, porque la oscuridad ya nos ha encontrado.'),
    'exorcista': ('Iapetus', 'A grim exorcist priest, firm, determined and severe:', 'He visto lo que se esconde en la oscuridad. Y no pienso permitir que siga entre nosotros.'),
    'cazador': ('Algieba', 'A rugged hunter, low, cold and confident, few words:', 'No necesito saber qué son. Solo necesito que estén a mi alcance.'),
    'viejo': ('Rasalgethi', 'An old raving beggar, cracked old voice, eerie, with a nervous chuckle:', 'Me llaman loco porque hablo solo. Si supieran con quién hablo, correrían a esconderse.'),
    'viajero': ('Orus', 'A haunted time traveler, tired and grave, as if remembering a horror:', 'Ya he visto cómo termina esta historia. Mis ojos nunca habían visto algo tan atroz.'),
    'detective': ('Schedar', 'A sharp Victorian detective, calm, precise and suspicious:', 'Todos esconden algo. Mi trabajo es descubrir qué, antes de que sea demasiado tarde.'),
    'medico': ('Umbriel', 'A plague doctor behind a mask, calm, clinical and ominous, slow:', 'La enfermedad no siempre se manifiesta en el cuerpo. A veces, el mal ya está en el alma.'),
    'sepulturero': ('Sadaltager', 'An old gravedigger, very deep, slow and resigned, dry voice:', 'La tierra siempre termina reclamando lo que le pertenece.'),
}
SUSURRO = ('Several ghosts whispering to a medium at night, eerie breathy whispers, very slow, with long pauses, '
           'no normal voice, only whispering. Spanish:')
SUSURROS = {
    'malo': 'Malo... ... demonio... ... él me mató... ... malo...',
    'bueno': 'Bueno... ... es inocente... ... protegelo... ... bueno...',
    'traidor': 'Malo... ... está con ellos... ... traidor... ... malo...',
}


def grabar(carpeta):
    os.makedirs(carpeta, exist_ok=True)
    for rol, (voz, dir_, txt) in FRASES.items():
        p = os.path.join(carpeta, rol + '.wav')
        if not os.path.exists(p): tts(NEUTRO + dir_ + '\n' + txt, p, [('x', voz)])
    for k, (a, b) in {'malo': ('Achernar', 'Enceladus'), 'bueno': ('Sulafat', 'Umbriel'), 'traidor': ('Despina', 'Algenib')}.items():
        for voz in (a, b):
            p = os.path.join(carpeta, f'susurro_{k}_{voz}.wav')
            if not os.path.exists(p): tts(SUSURRO + '\n' + SUSURROS[k], p, [('x', voz)])


def mezclar(carpeta):
    import multitud_voces as M
    from sonidos import SR, hp, lp, reverb, guardar
    os.makedirs(SALIDA, exist_ok=True)
    for rol in FRASES:
        p = os.path.join(carpeta, rol + '.wav')
        if not os.path.exists(p): print('falta', rol); continue
        x = M.leer(p)
        x = x / (np.max(np.abs(x)) + 1e-9)
        if rol in ('demonio_mayor', 'demonio_menor'):
            grave = M.masculinizar(x, 0.72 if rol == 'demonio_mayor' else 0.82)
            sub = M.masculinizar(x, 0.5 if rol == 'demonio_mayor' else 0.62)
            n = min(len(grave), len(sub))
            x = grave[:n] + 0.45 * sub[:n]
            x = np.tanh(2.2 * x / (np.max(np.abs(x)) + 1e-9)) * 0.8  # un poco de aspereza
            x = reverb(hp(x, 50), dur=2.6, humedo=0.32, oscuro=3500)
        else:
            x = reverb(hp(x, 90), dur=1.8, humedo=0.18, oscuro=6000)
        guardar('rol_' + rol, x, pico=0.9, carpeta=SALIDA)
    for k in SUSURROS:
        capas = [M.leer(p) for p in sorted(glob.glob(os.path.join(carpeta, f'susurro_{k}_*.wav')))]
        if not capas: print('faltan susurros', k); continue
        largo = max(len(c) for c in capas) + int(0.6 * SR)
        x = np.zeros(largo)
        rng = np.random.default_rng(3)
        for c in capas:  # cada voz dos veces, desfasada y con otro tono, para que sea un coro de muertos
            for f, g in ((1.0, 0.8), (rng.uniform(0.86, 0.93), 0.45)):
                s = M.tono(c / (np.max(np.abs(c)) + 1e-9), f)
                M.colocar(x, s, rng.uniform(0, 0.35), g)
        x = reverb(hp(lp(x, 7000), 180), dur=3.2, humedo=0.45, oscuro=5000)
        guardar('susurro_' + k, x, pico=0.75, carpeta=SALIDA)


if __name__ == '__main__':
    modo = sys.argv[1] if len(sys.argv) > 1 else 'grabar'
    carpeta = sys.argv[2] if len(sys.argv) > 2 else CRUDOS
    grabar(carpeta) if modo == 'grabar' else mezclar(carpeta)
