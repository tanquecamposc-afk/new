# Fase 1.7 — resultado: Velocity Pass, tienda, cosméticos, economía y progresión

Especificación previa: `PROMPT_PASE_TIENDA.md`. Catálogo completo (generado desde el juego):
`CATALOGO.md` (`node tools/web/catalogo.js > docs/CATALOGO.md`).
Solo se modificó la **versión web** (`web/index.html`). **La versión Godot no se tocó** en esta fase
(ni en la 1.5 ni en la 1.6): sigue con su propio sistema y no tiene pase, tienda ni cosméticos nuevos.

## Qué hay ahora

### Velocity Pass · Temporada 1 «Ignición»
- 100 niveles con pista gratuita y premium; niveles extra después del 100 (créditos). Hitos en 1, 10 … 100.
- Pantalla de escenario: cabecera con nivel, barra de XP, días restantes y estadísticas de la temporada
  (porcentaje y recompensas reclamadas), placa con la recompensa seleccionada (rareza, tipo, vista
  previa en el coche o en la tarjeta de jugador, «Ver explosión», «Escuchar motor») y pista horizontal
  con miniaturas reales. Estados distintos para bloqueado, disponible, reclamado y «necesita premium».
- Reclamar uno a uno o «Reclamar todo»; animación de recompensa; presentación propia del nivel 100.
- Premium por 1.000 CR **virtuales** (sin pagos reales). Incluye los niveles ya alcanzados.
- Navegación con ratón, teclado (flechas, Intro), mando (cruceta, A, B, LB/RB) y táctil.
- XP solo de partidas terminadas (≥ 60 s; las clasificatorias siempre cuentan) y una sola vez por
  partida; abandonar o el entrenamiento libre no dan XP. Desafíos dan XP al reclamarlos.

### Tienda
- Secciones: Destacados, Diario (6, uno con −25 %), Semanal (coche con −15 % y 3 más), Paquetes,
  Colección Ignición, Catálogo por categoría e Historial de créditos. Cuentas atrás a medianoche UTC
  y al lunes UTC; la rotación sale de la fecha UTC (igual al recargar, nunca negativa).
- Inspección con el coche real del juego: girar arrastrando, zoom con rueda o pellizco, turbo, ruedas
  girando, explosión de gol, color secundario para decoraciones y tarjeta de jugador.
- Compra en dos pasos (confirmar en 5 s), validación de id, precio (catálogo o rotación del día),
  saldo y propiedad, bloqueo de doble clic, historial de transacciones y equipar al momento.

### Cosméticos (183 + 5 paquetes, todos originales y sin efecto en la física)
Decoraciones procedurales sobre la carrocería (19, 8 animadas por shader), pinturas (13),
acentos (11), llantas con acabado propio (19: cromo, carbono, neón, holográfico, energía…), turbos
(27, con comportamiento de partículas propio), explosiones de gol (16), estelas de ruedas (7),
motores (5), estandartes (13), avatares (18), títulos (17), marcos (8) y 10 coches. 8 rarezas:
Común … Mítico y Exclusivo de temporada. Todos se pueden conseguir (prueba automática).

### Garaje, desafíos, perfil, resultados y menú
- Garaje con 13 categorías, búsqueda, filtro de rareza, todo/míos/favoritos/recientes, 3 preajustes
  (Mayús + clic guarda), color principal (tonos del equipo) y secundario, vista 3D girable.
- Desafíos diarios (3), semanales (5) y de temporada (10) con progreso, tiempo restante, recompensa y
  reclamación manual. El progreso solo cuenta con estadísticas de partidas terminadas.
- Perfil con tarjeta de jugador, estadísticas, rangos e historial. Resultados con desglose de XP,
  barras animadas (nivel, pase, desafíos), nuevos niveles del pase y botón para saltar animaciones.
- Menú principal como centro: Jugar, Competitivo, Pase, Tienda, Garaje, Desafíos, Perfil, Ajustes
  (Entrenamiento y Con amigos están dentro de Jugar). Distintivos de recompensas pendientes.
- Cosméticos sincronizados en línea (coche, decoración, colores, llantas, turbo, estela, explosión).

## Economía (valores en el código, editables)
Precio = base de la rareza × multiplicador del tipo (ver `CATALOGO.md`). Partida: 60–150 CR + 25 por
gol (+50 MVP, +25 % clasificatoria). XP de partida: resultado 180–300, goles 50, asistencias 40,
paradas 40, tiros 10, tiempo hasta 300, MVP 100.

Modelo (partida de 5 min, mitad victorias, 1 gol, 1 parada; desafíos diarios y semanales hechos):

| Jugador | XP/semana | CR/semana | Semanas hasta el nivel 100 (temporada: 13) |
|---|---|---|---|
| Diario (4 partidas/día) | ~35.800 | ~8.700 | ~5,6 |
| Casual (4 partidas, 3 días) | ~20.700 | ~5.100 | ~9,6 |
| Mínimo (2 partidas, 2 días) | ~14.400 | ~3.700 | ~13,9 (llega a ~93) |

Con 1.000 XP por nivel el casual terminaba en ~5 semanas: se subió a 2.000 (y 2.500 los extra).
La tienda completa vale 39.210 CR; un objeto legendario (1.000 CR) son ~9 partidas.
La pista premium devuelve 6.440 CR (más que su precio) y la gratuita 7.250 CR y 32 objetos.

## Pruebas ejecutadas (resultados reales, `tests/web/`)
Chromium + Playwright con la misma CSP que el visor y render por software (sin GPU).

| Prueba | Resultado |
|---|---|
| `econ.js` — pase, tienda, economía, desafíos, persistencia, migración, guardado manipulado | 30/30 |
| `progression.js` — controles, recompensas, teclas, tienda, garaje, ruleta, pase, persistencia | 22/22 |
| `ranked.js` — competitivo, rangos, temporada, desafío diario, paquete y explosión propia | 23/23 |
| `stability.js` — cuenta atrás, reloj, prórroga, regla de 0 s, FPS 30–144, pausa, reinicio, 35 partidas | 15/15 |
| `physics.js` — balón a máxima velocidad, goles, 10 min de bots | 7/7 |
| `mapsmodes.js` — 5 mapas, 5 modos (gravedad lunar 2,50×), coches nuevos | 19/19 |
| `multiplayer.js` — dos pestañas: sala, modo/mapa, cosméticos en ambos sentidos, marcador | todo OK (predicción 4,5 cm) |
| `padnav.js` — menús con mando simulado y flechas | 12/12 |
| `navfit.js` / `gtab.js` — barra superior 1024–1920 px, móvil sin desbordes, pestañas del garaje | OK |
| `menuleak.js` — tienda, inspección, garaje y pase ×9 | sin fugas |
| `qa.js` — todas las secciones en escritorio y iPhone 13 | sin incidencias (solo avisos del render por software) |

## Límites conocidos y lo que no está
- **Godot**: sin cambios en esta fase. El pase, la tienda y los cosméticos solo existen en la web.
- **Economía no segura**: el progreso se guarda en el navegador (o en la nube privada del artefacto);
  no hay servidor que valide compras ni recompensas. Se sanea al cargar, pero se puede manipular.
- **Hora de la tienda**: la rotación usa la fecha UTC del dispositivo, no un servidor.
- **Torneos, logros y paquetes de entrenamiento**: no existen; no hay botones ni desafíos de ellos.
- **Animaciones de victoria** como recompensa: no implementadas.
- **Multijugador por internet**: probado con dos pestañas y una sala simulada, no entre equipos reales.
- **Rendimiento con GPU**: no medido aquí; los FPS de la tabla son de render por software.
- El mando se probó con un mando simulado, no con uno físico.
