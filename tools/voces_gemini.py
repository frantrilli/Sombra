# Genera voces reales con Gemini TTS (Google AI Studio) para las multitudes y el grito.
# Lee la clave de GEMINI_API_KEY en el archivo .env del proyecto (nunca la escribas en el código).
# Uso: python3 tools/voces_gemini.py [carpeta]   (por defecto tools/voces; no repite los archivos que ya existen)
import json, sys, os, time, base64, wave, random, urllib.request, urllib.error

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELO = 'gemini-2.5-flash-preview-tts'
MUJERES = ['Kore', 'Leda', 'Aoede', 'Callirrhoe', 'Autonoe', 'Despina', 'Erinome', 'Laomedeia', 'Achernar', 'Gacrux', 'Pulcherrima', 'Vindemiatrix', 'Sulafat', 'Zephyr']
HOMBRES = ['Puck', 'Charon', 'Fenrir', 'Orus', 'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Algenib', 'Rasalgethi', 'Alnilam', 'Schedar', 'Achird', 'Sadaltager']


def clave():
    k = os.environ.get('GEMINI_API_KEY')
    if k: return k
    for l in open(os.path.join(R, '.env')):
        if l.startswith('GEMINI_API_KEY='): return l.split('=', 1)[1].strip()
    sys.exit('Falta GEMINI_API_KEY en .env')


def tts(texto, salida, voces):
    if len(voces) == 1:
        sc = {'voiceConfig': {'prebuiltVoiceConfig': {'voiceName': voces[0][1]}}}
    else:
        sc = {'multiSpeakerVoiceConfig': {'speakerVoiceConfigs': [{'speaker': s, 'voiceConfig': {'prebuiltVoiceConfig': {'voiceName': v}}} for s, v in voces]}}
    body = {'contents': [{'parts': [{'text': texto}]}], 'generationConfig': {'responseModalities': ['AUDIO'], 'speechConfig': sc}}
    for intento in range(6):
        req = urllib.request.Request(f'https://generativelanguage.googleapis.com/v1beta/models/{MODELO}:generateContent',
                                     data=json.dumps(body).encode(), headers={'Content-Type': 'application/json', 'x-goog-api-key': clave()})
        try:
            r = json.load(urllib.request.urlopen(req, timeout=240))
            d = base64.b64decode(r['candidates'][0]['content']['parts'][0]['inlineData']['data'])
            with wave.open(salida, 'wb') as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(d)
            print('ok', os.path.basename(salida), round(len(d) / 48000, 1), 's', flush=True)
            return True
        except urllib.error.HTTPError as e:
            msg = e.read().decode()[:300]
            print('error', e.code, msg, flush=True)
            if e.code in (429, 500, 503): time.sleep(20 * (intento + 1)); continue
            return False
        except Exception as e:  # respuesta sin audio o corte de red
            print('error', e, flush=True); time.sleep(10)
    return False


ESCENAS = {
    'preocupado': ('Read this as a hushed, frightened conversation between neighbors in a dark town square at dawn. '
                   'They speak Rioplatense Spanish from Buenos Aires, quietly, nervously, sometimes whispering:', [
        '¿Viste lo que pasó anoche?', 'Dicen que la encontraron en la calle del cementerio.', 'No puede ser, si ayer la vi en el mercado.',
        'Yo ya no duermo tranquila.', '¿Y si es alguno de nosotros?', 'Bajá la voz, que te pueden escuchar.', 'Tenía marcas... como de garras.',
        'Mi hermano dice que vio una sombra en el techo.', 'No confío en nadie, ¿me entendés?', '¿Dónde estabas vos anoche?', 'En mi casa, como todos.',
        'Esto va a terminar mal.', 'Pobre familia...', 'Hay que hacer algo, che.', 'Nadie vio nada, nadie sabe nada.',
        'Desapareció así, de un día para el otro.', 'Dicen que la niebla se lo llevó.', 'Ay, Dios mío...', 'Mirá cómo nos miran.',
        '¿Escuchaste los gritos?', 'Yo cerré todo con llave y aun así...', 'No digas nombres acá.']),
    'enojado': ('Read this as a heated argument in a crowded town square, people shouting over each other, angry and accusing. '
                'Rioplatense Spanish from Buenos Aires, loud and furious:', [
        '¡Fue él, yo lo vi!', '¡Mentira! ¡Vos estás protegiendo a alguien!', '¡A la horca, ya!', '¡No nos vamos a quedar de brazos cruzados!',
        '¡Basta de excusas!', '¿Por qué no dijiste nada antes, eh?', '¡Ese tipo es un demonio, te lo digo yo!', '¡Votemos de una vez!',
        '¡Estás loco, yo soy inocente!', '¡Que hable, que hable!', '¡No le crean nada!', '¡Hay que terminar con esto hoy!',
        '¡Callate vos!', '¡Siempre aparece cuando hay un muerto!', '¡Yo no tengo nada que ver!']),
    'victoria': ('Read this as townspeople at a public hanging who just discovered the hanged man was a demon. They shout in shock and furious triumph, '
                 'gasping and yelling, not happy, horrified and angry at the same time. Rioplatense Spanish from Buenos Aires:', [
        '¡¿Viste?! ¡Era un demonio!', '¡No lo puedo creer!', '¡Lo sabía, lo sabía!', '¡Que se pudra en el infierno!', '¡Dios mío, tiene cuernos!',
        '¡Mirá, mirá lo que era!', '¡Uno menos, maldito!', '¡Y vivía al lado mío!', '¡Hay más, seguro que hay más!', '¡Ahhh!', '¡Asqueroso!']),
}
GRITO = ('Perform this as a woman who just found a dead body in the street at dawn: a long, terrified scream of pure horror, then gasping sobs. '
         'Not words, just the scream: ¡Aaaaaaaaaaaah! ... ¡Aaaaaaah!')


def generar(carpeta):
    os.makedirs(carpeta, exist_ok=True)
    rnd = random.Random(5)
    mujeres, hombres = MUJERES[:], HOMBRES[:]
    rnd.shuffle(mujeres); rnd.shuffle(hombres)
    tandas = {'preocupado': 4, 'enojado': 4, 'victoria': 3}
    for animo, cant in tandas.items():
        intro, frases = ESCENAS[animo]
        for k in range(cant):
            salida = os.path.join(carpeta, f'{animo}_{k}.wav')
            if os.path.exists(salida): continue
            a, b = mujeres.pop(), hombres.pop()
            if not mujeres: mujeres = MUJERES[:]; rnd.shuffle(mujeres)
            if not hombres: hombres = HOMBRES[:]; rnd.shuffle(hombres)
            lineas = rnd.sample(frases, min(10, len(frases)))
            texto = intro + '\n' + '\n'.join(f'{"Ana" if i % 2 == 0 else "Beto"}: {l}' for i, l in enumerate(lineas))
            tts(texto, salida, [('Ana', a), ('Beto', b)])
    for k, voz in enumerate(['Leda', 'Achernar']):
        salida = os.path.join(carpeta, f'grito_{k}.wav')
        if not os.path.exists(salida): tts(GRITO, salida, [('x', voz)])


if __name__ == '__main__':
    generar(sys.argv[1] if len(sys.argv) > 1 else os.path.join(R, 'tools', 'voces'))
