# Sombras sobre la Ciudad — prototipo online

Juego de roles ocultos gótico. Cada jugador entra desde su celular (en horizontal) o su compu, y se pueden sumar bots.
"Sombras sobre la Ciudad" es un nombre provisorio.

## Cómo probarlo en tu compu

1. Instalá Node.js (versión LTS) desde https://nodejs.org
2. Descomprimí esta carpeta, abrí una terminal adentro y ejecutá:
   ```
   npm install
   npm start
   ```
3. Abrí http://localhost:3000 en el navegador.
4. Para que se sumen amigos de tu misma red Wi-Fi: averiguá la IP de tu compu (en Windows, `ipconfig`; en Mac, Preferencias > Red)
   y que entren a `http://TU-IP:3000` desde el celular.

## Cómo publicarlo para jugar por internet (gratis)

1. Subí esta carpeta a un repositorio de GitHub (sin `node_modules`).
2. En https://render.com creá un "Web Service" conectado a ese repositorio.
   - Build command: `npm install`
   - Start command: `npm start`
3. Render te da un enlace tipo `https://sombras.onrender.com`. Ese enlace se comparte con los jugadores.
   En el plan gratis el servidor se duerme si nadie lo usa y tarda unos 30 segundos en despertar.

## Cómo se juega

- Una persona crea la sala y comparte el código de 4 letras (o el enlace).
- El anfitrión puede sumar bots, elegir los personajes con + y −, y ver el **medidor de balance**.
- Con "Sortear todo" o "Completar lo que falta" el juego elige personajes al azar buscando el balance elegido
  (a favor de los demonios, equilibrado o a favor del pueblo).
- Noche: cada uno usa su habilidad en secreto. Los demonios tienen un chat propio.
- Día: se debate en el chat; cuando todos tocan "Listo para votar", se vota. El ejecutado no muestra su carta.
- Gana el pueblo cuando no queda ningún demonio vivo. Ganan los demonios si igualan en número a los del pueblo vivos (se apaga con `victoriaPorParidad` en `src/engine.js`).

## Estructura

| Archivo | Qué hace |
| --- | --- |
| `src/roles.js` | Roles, textos, pesos del medidor de balance y reglas de composición. Para balancear, se toca acá. |
| `src/engine.js` | Motor de reglas puro (noche, votación, victoria, qué ve cada jugador). |
| `src/bots.js` | Cómo deciden y hablan los bots. |
| `server.js` | Salas online, temporizadores y bots. Guarda los secretos: cada jugador solo recibe lo suyo. |
| `public/` | Pantallas (HTML, CSS, JS) e ilustraciones. |
| `test/` | Pruebas: `npm test` simula 1000 partidas de bots. |
| `public/sonido.js` | Efectos de sonido y botón para silenciar. |
| `public/assets/sonidos/` | Los sonidos en .mp3. Para cambiar uno, reemplazá el archivo con el mismo nombre. |
| `tools/sonidos.py` | Vuelve a generar los sonidos sintetizados (`python3 tools/sonidos.py`, necesita numpy, scipy y ffmpeg). |
| `tools/voces_gemini.py` | Graba frases de vecinos con acento porteño usando Gemini TTS (lee `GEMINI_API_KEY` del `.env`). Las grabaciones quedan en `tools/voces/`. |
| `tools/multitud_voces.py` | Mezcla esas voces en las multitudes de la plaza (`multitud_dia`, `multitud_enojo`, `murmullo_desaparecido`, `plaza_victoria`). Necesita ffmpeg con rubberband. |

Tiempos de cada fase: `TIEMPOS` al principio de `server.js` (noche 45 s, día 150 s, votación 40 s).

## Sobre el medidor de balance

Los pesos salen de 160.000 partidas simuladas entre bots con composiciones al azar.
La escala se ajustó para que la composición automática quede cerca del 50 %.
Los bots deducen peor que las personas, así que el medidor es una guía: cuando haya partidas reales conviene recalcularlo.
