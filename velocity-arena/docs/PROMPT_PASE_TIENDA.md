# Fase 1.7 — Velocity Pass, tienda, cosméticos, economía y progresión

> Escrito antes de implementar, a partir del prompt del usuario. Todo original (nombres, diseños,
> efectos); el juego de referencia solo sirve como listón de calidad y de funciones.
> Moneda virtual únicamente (créditos «CR»), sin pagos reales ni cajas aleatorias de pago.

## Auditoría de partida (lo que ya existía)
- Catálogo de 59 artículos: 10 coches, 9 pinturas, 9 acentos, 8 llantas, 12 estelas de turbo,
  6 explosiones de gol, 3 packs y 2 potenciadores de progresión.
- Pase de 30 niveles (una sola pista), XP de cuenta compartida, desafíos diarios (3 al día),
  ruleta diaria, tienda con ofertas del día, coche de la semana y packs.
- Garaje con 6 categorías, sin miniaturas reales (muestras de color), sin filtros ni favoritos.
- Pantalla de resultados con CR/XP y rango; sin desglose de XP ni progreso del pase animado.
- Sin historial de transacciones; compras sin bloqueo contra doble clic.

## Diseño
### Rarezas
Común · Poco común · Raro · Épico · Legendario · Exótico · Mítico · Exclusivo de temporada.
### Precios (parámetros editables, `PRICE_BY_RARITY` × multiplicador por tipo)
Común 150 · Poco común 200 · Raro 350 · Épico 600 · Legendario 1.000 · Exótico 1.600 · Mítico 2.200.
Coches ×1,8; explosiones ×1,2; llantas ×0,9; acentos ×0,6; tarjeta de jugador ×0,5.
Pase premium: 1.000 CR.
### Ingresos (para no exigir grind)
Partida: 60–150 CR + 25 por gol (+25 % clasificatoria). Desafíos diarios 100–250 CR, semanales
400–700 CR, de temporada 1.000–2.500 CR. Pista gratuita del pase: créditos en la mayoría de niveles.
Una hora de juego (≈12 partidas) da ≈1.200–1.800 CR: un objeto legendario por hora, uno mítico en
≈1,5–2 h. La pista premium devuelve más créditos de los que cuesta si se completa.
### Velocity Pass (Temporada 1 · Ignición)
- 100 niveles, 1.000 XP por nivel; después del 100, niveles extra cada 1.500 XP con créditos.
  **Revisado tras medir (ver `FASE_1_7.md`): 2.000 XP por nivel y 2.500 por nivel extra**, porque con 1.000
  un jugador casual terminaba el pase en 5 de las 13 semanas de la temporada.
- Pista gratuita y pista premium; hitos en los niveles 1, 10, 20 … 100; el nivel 100 tiene un
  conjunto exclusivo «Ignición» con presentación propia.
- XP de partida con desglose (resultado, goles, asistencias, paradas, tiros, tiempo, MVP),
  desafíos diarios, semanales y de temporada. Solo partidas terminadas (≥60 s); una vez por partida.
### Cosméticos nuevos
Decoraciones procedurales sobre la carrocería (sin UV, en el espacio del coche, con animadas en
shader), turbos con comportamiento propio de partículas, explosiones de gol nuevas, llantas con
acabados (cromo, carbono, neón, holográfico, energía…), estelas de ruedas, sonidos de motor y
tarjeta de jugador (estandarte, avatar, título, marco). Colores principal (tonos del equipo) y
secundario libres.
### Tienda
Destacado, diario, semanal, paquetes, colección de temporada y catálogo por categoría. Rotación
por fecha UTC (igual para todos, no cambia al recargar). Inspección con el coche real: girar,
acercar, turbo, ruedas y explosión de gol. Compra validada, sin doble clic, con historial.
### Garaje, desafíos, perfil y resultados
Garaje con todas las categorías, miniaturas reales, filtros por rareza, búsqueda, favoritos,
recientes, preajustes y colores. Pantalla de desafíos (diario/semanal/temporada) con reclamación.
Perfil con tarjeta de jugador, estadísticas e historial de créditos. Resultados con desglose de XP,
barras animadas (nivel, pase, desafíos) y recompensas desbloqueadas que se pueden equipar.

## Límites conocidos (honestos)
- El guardado es del navegador o de la nube privada del artefacto; no hay servidor que valide la
  economía: es un juego de pruebas, no una economía de producción.
- La rotación de la tienda se calcula con la fecha del dispositivo (UTC), no con un servidor.
- No hay torneos todavía: no se añaden botones ni desafíos de torneos que no funcionen.
