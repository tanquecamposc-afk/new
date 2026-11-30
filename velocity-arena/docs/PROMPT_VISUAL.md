# Prompt de la fase 1.5 — calidad visual, coches, portada y errores visuales

> Prompt del usuario (resumido). No añadir contenido: mejorar la calidad visual y arreglar errores.

Prioridad, en este orden:
1. **Errores visuales**: el coche se vuelve transparente al girar (causa real, no ocultarlo),
   parpadeos, recortes, mallas que desaparecen, sombras, UI.
2. **Coches**: materiales (pintura, cristal, faros, pilotos, neumáticos, llantas), detalles y
   que cada uno se distinga.
3. **Portada**: presentación tipo juego real, coche protagonista, fondo cinematográfico,
   tipografía, jerarquía, animaciones y respuesta al pasar el ratón.
4. **Efectos y mapas**: turbo, humo, chispas, impactos, goles, ambiente de cada estadio.
5. **Rendimiento** y ajustes gráficos (Bajo / Medio / Alto / Ultra / Competitivo).

Conservar todo lo que funciona (competitivo, salas, mapas, modos, 10 coches, móvil).
Verificar con capturas reales del juego antes y después; nada se da por hecho sin verlo.

## Diagnóstico inicial (capturas en movimiento)
- **Transparencia al girar**: la cámara se movía con un resorte en línea recta hacia su punto
  ideal; al girar rápido esa línea cruzaba el coche y la cámara quedaba dentro de la carrocería
  (se veía hueco). Además el cristal era doble cara sin escribir profundidad (orden variable).
- La cámara salía de la cancha a través de paredes y techo al conducir por ellas.
