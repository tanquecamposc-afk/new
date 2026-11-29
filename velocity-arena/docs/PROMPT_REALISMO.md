# Prompt de la fase 1.3 — que se sienta como el juego real del género

> Escrito antes de implementar, a partir de una investigación del juego de referencia.
> Todo con nombres, textos y arte propios. Nada se marca como hecho sin prueba real.

## Qué dice la investigación
- La física de VELOCITY ARENA ya usa los valores de referencia del género (cancha, gravedad,
  velocidad máxima, supersónico, turbo, saltos, 33 de turbo en el saque, 6 almohadillas
  grandes y 28 pequeñas). Lo que falta para que se sienta "como el real" es todo lo que rodea
  a la conducción.
- Puntos de referencia (wiki de la comunidad, valores habituales): gol 100, asistencia 50,
  parada 50, parada épica 75, tiro a puerta 10, centro 10, despeje 20; bonus de 20 por gol
  aéreo o lejano y 25 por gol en prórroga o triplete; la demolición no da puntos.
- Cámara: los jugadores de PC usan FOV ~110, distancia ~270, altura ~100, ángulo −4/−5,
  rigidez ~0,45 y velocidad de giro 4–5. Los ajustes van de FOV 60–110, altura 40–200,
  ángulo −45–0, distancia 100–400, rigidez 0–1 y giro 1–10.
- Ritmo del partido: saque al empezar, tras cada gol y al empezar la prórroga; la prórroga
  termina con el siguiente gol; repetición del gol antes del saque (se puede saltar).

## Qué construir
1. **Sistema de puntos y estadísticas** por jugador (puntos, goles, asistencias, paradas,
   tiros) con avisos en pantalla ("Tiro a puerta +10", "¡Parada épica! +75"…), marcador
   completo con Tab y tabla final con MVP. También en línea.
2. **Repetición del gol** con cámara de retransmisión y cámara lenta al final; se salta
   saltando.
3. **Prórroga** con reloj que cuenta hacia arriba (+0:23).
4. **Onda expansiva del gol** que empuja a los coches cercanos.
5. **Chat rápido** (teclas 1–5) que ven todos en la sala; los bots también lo usan.
6. **Ajustes de cámara** completos con valores por defecto de jugador de PC e indicador de
   cámara de balón.
7. **Entrenamiento libre**: cancha vacía, turbo infinito, R para recolocar balón y coche.
8. **Ambiente sonoro**: público de fondo y rugido en los goles.

## Pruebas
Detección de tiros, paradas, asistencias y despejes con jugadas preparadas; MVP correcto;
repetición que empieza, muestra la jugada y se salta; reloj de prórroga; chat rápido entre dos
pestañas; ajustes de cámara aplicados y guardados; entrenamiento libre con R; regresión completa.
