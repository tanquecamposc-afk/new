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
