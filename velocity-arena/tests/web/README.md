# Pruebas de la versión web (Playwright + Chromium)

Requieren Playwright con Chromium y una copia local de three.js 0.147.0 en
`/tmp/claude-0/threepkg/package` (la ruta `PKG` de cada script; ajústala a tu equipo).
Se sirven con la misma política de seguridad (CSP) que el visor de Claude.

| Script | Qué comprueba |
|---|---|
| `stability.js <dir>` | cuenta atrás, reloj, goles, prórroga, regla de 0 s, misma física a 30/60/120/144 FPS, pausa, reinicio y fugas en 35 partidas |
| `physics.js` | balón a velocidad máxima contra paredes, goles a máxima velocidad, 10 min de bots 3v3 (NaN, salidas, atascos) |
| `netlag.js <dir> <ida y vuelta ms> <variación ms> <pérdida 0-1>` | dos pestañas con red simulada: predicción, reloj, eventos de gol, reinicio del anfitrión (`NORENDER=1` para medir solo la red) |
| `prof.js <out.json> <preset> <segundos> <jugadores por equipo>` | perfil: FPS, fotogramas, llamadas de dibujo, triángulos, basura, diseño/estilo |
| `soak.js <minutos> <out.json>` | sesión larga con partidas seguidas en todos los modos y mapas |
| `ranked.js`, `mapsmodes.js` | competitivo, mapas, modos y coches |
| `econ.js <dir>` | **fase 1.7**: catálogo (todo obtenible, precios por rareza), XP del pase al terminar una partida, subir de nivel, reclamar gratis/premium/todo, premium con créditos de prueba, sin duplicados, tienda (secciones, rotación UTC, inspección de coche/decoración animada/llantas/turbo/explosión, compra con confirmación, saldo insuficiente, doble clic, precios falsos), desafíos (entrenamiento no cuenta, reclamar una vez), persistencia, migración v2→v3 y guardado manipulado |
| `progression.js <dir>` | controles, recompensas de partida, reasignar teclas, tienda, garaje, ruleta, pase y persistencia con la interfaz real |
| `multiplayer.js <dir>` | salas con dos pestañas (sala simulada sobre BroadcastChannel): unirse, sincronía de modo/mapa, coche del invitado, cosméticos en ambos sentidos (decoración, estela de ruedas, colores), marcador |
| `padnav.js` | menús con mando simulado (cruceta, A, B, LB/RB, Start) y con flechas del teclado |
| `navfit.js <dir>` | barra superior sin pestañas ocultas de 1024 a 1920 px y menús de la fase 1.7 en un iPhone 13 sin desbordes |
| `menuleak.js` | abre y cierra tienda, inspección, garaje (13 pestañas) y pase 9 veces: geometrías y texturas estables |
| `qa.js <dir>` | recorrido de todas las secciones en escritorio y móvil buscando paneles que se salen, errores de consola y botones que no vuelven |

Notas: el render por software va a ~1 FPS en los menús con la escena 3D detrás, así que los scripts
pulsan los botones desde el DOM (mismo manejador que un clic) en vez de esperar a que Playwright vea
el botón «estable». Los FPS absolutos de este entorno no representan un equipo con GPU.
