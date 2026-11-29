# Prompt de la fase 1.1 — modo competitivo, rangos, recompensas mejores y tienda nueva

> Escrito antes de implementar. Nada se marca como hecho sin prueba real.

## 0. Errores primero
Recorrer todos los menús y flujos (solo, sala, tienda, garaje, ruleta, pase, controles,
resultados, menú en partida) con Playwright en escritorio y móvil, registrar cada error de
consola o de flujo y corregirlo antes de añadir nada.

## 1. Bots con nivel de habilidad
La IA recibe un nivel 0–1 que cambia de verdad cómo juega: tiempo de reacción, precisión
de la predicción, error de puntería, uso de turbo, saltos y tiros aéreos.
Se verifica enfrentando bots de distinto nivel: el mejor debe ganar con claridad.

## 2. Modo competitivo
- Rangos: Bronce, Plata, Oro, Platino, Diamante y Campeón (I–III cada uno) y Leyenda.
  100 puntos de rango (PR) por división.
- Rivales: IA cuyo nivel depende de tu rango. Se elige la cola:
  **Normal** (rivales de tu nivel), **Difícil** (por encima: ganas más y pierdes menos),
  **Élite** (muy por encima). Se indica claramente que son rivales IA: emparejar con
  desconocidos necesita un servidor, y dentro de Claude solo hay salas con amigos.
- Puntos: victoria +18…+34 según la cola, derrota −12…−24, empate 0.
  3 partidas de posicionamiento con ganancias dobles.
- Abandonar una clasificatoria cuenta como derrota.
- Recompensas de rango (una vez, al alcanzar cada rango por primera vez): créditos y
  objetos exclusivos que no se venden en la tienda.

## 3. Recompensas mejores
- Pase de 30 niveles con curva más rápida al principio, recompensa en todos los niveles e
  hitos grandes cada 5 niveles.
- Desafíos diarios (3 al día, iguales para todos ese día): partidas, goles, victorias,
  demoliciones, toques aéreos, victorias clasificatorias. Dan XP y créditos.
- Nueva ranura cosmética: **explosión de gol** (se ve cuando marcas, también en línea).
- Más pinturas, estelas, acentos y llantas.

## 4. Tienda nueva
Pestañas por categoría, destacados con cuenta atrás hasta la próxima rotación, packs con
descuento, rareza visible y **probar antes de comprar** (el coche del menú lo muestra).

## 5. Pruebas
Errores de consola = 0 en todos los flujos; bots por nivel; subida y bajada de rango;
recompensa de rango una sola vez; abandono = derrota; desafíos se completan y pagan una vez;
explosión de gol visible; vista previa y compra de packs; regresión de multijugador y físicas.
