# Prompt de la fase 1.4 — competitivo completo, mapas, modos y más coches

> Escrito antes de implementar. Todo original (nombres, diseños, arte). Nada se marca como
> hecho sin prueba real.

## 1. Competitivo como en el género
- **Listas separadas** con su propio rango: Duelo (1v1), Dobles (2v2) y Estándar (3v3).
- **Temporada** con nombre y fecha de fin; **recompensas de temporada** que se desbloquean
  con 10 victorias en cada rango (no basta con llegar, hay que ganar ahí).
- **Pantalla de enfrentamiento** antes del partido (equipos, rangos y mapa) y **barra de
  progreso animada** del rango después.
- **Racha** de victorias o derrotas, aviso de **ascenso** al estar cerca del siguiente rango y
  de **descenso** al estar a punto de bajar.
- **Historial** de las últimas 10 clasificatorias (resultado, marcador, PR, mapa).
- El mapa de cada clasificatoria es aleatorio, como en el juego real.

## 2. Mapas (misma cancha y física, ambiente distinto)
Estadio Central (noche/día), Puerto Neón (ciudad nocturna de neón), Cúpula Glaciar (nieve
y hielo, con nieve cayendo), Cañón Solar (atardecer en el desierto) y Bóveda Abisal (cúpula
bajo el agua). Cada uno cambia césped, cielo, niebla, gradas, luces, decorado y partículas.
Se eligen en partidas libres y salas, y el anfitrión envía el mapa a los invitados.

## 3. Modos
- **Fútbol**: el normal.
- **Caos**: potenciadores aleatorios cada 10 s (imán, puñetazo, congelar balón, muelle,
  balón pesado, gancho).
- **Buscador**: tras cada toque, el balón busca solo la portería rival y acelera con cada toque.
- **Balón gigante**: balón grande y ligero.
- **Gravedad lunar**: gravedad baja y vuelos largos.
Todos funcionan contra bots y en salas con amigos (el modo viaja con el estado).

## 4. Más coches
Cuatro diseños nuevos y originales con la carrocería continua (guardabarros, cabina y detalles
sobre la superficie), cada uno con una silueta distinta y la hitbox de una familia existente.
Se reduce el peso de los modelos para que la página siga por debajo del límite de 16 MB.

## 5. Pruebas
Rango independiente por lista; recompensa de temporada a las 10 victorias en un rango, una
sola vez; historial; cada mapa se aplica y se ve; cada modo cambia el comportamiento que
promete (mediciones); modo y mapa sincronizados en sala; coches nuevos cargan con la CSP del
visor; regresión completa.
