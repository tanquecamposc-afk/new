# Fase 1.6 — rendimiento, fluidez y corrección de errores

> Prompt del usuario (resumido): no añadir contenido; investigar la causa real de lag, fallos del
> contador y mecánicas, medir antes y después, pruebas automáticas para cada error corregido.
> Versión publicada y prioritaria: la web (`web/index.html`). Godot no se tocó en esta fase.

## Cómo se midió
- Navegador Chromium real con Playwright, la misma política de seguridad (CSP) que el visor de Claude
  y render por software (SwiftShader, sin GPU). **Los FPS absolutos de este entorno no representan
  un PC con tarjeta gráfica**; sí son fiables los costes de CPU/JS, llamadas de dibujo, triángulos,
  basura generada, recálculos de estilo/diseño, fugas y el comportamiento lógico (reloj, física, red).
- Herramientas propias: `prof.js` (perfil de partida 3v3 de bots), `stability.js` (reloj, estados,
  reinicio, fugas), `physics.js` (balón, goles, 10 min de bots), `netlag.js` (dos pestañas con
  latencia, variación y pérdida simuladas), `soak.js` (sesión larga con partidas seguidas).

## Errores encontrados: causa raíz y solución

| # | Síntoma | Causa raíz | Solución | Prueba |
|---|---|---|---|---|
| 1 | Tirones en el primer gol / demolición y al empezar partida | Las explosiones y la portada **añadían y quitaban luces**; en three.js cambiar el número de luces recompila todos los shaders | Grupo fijo de luces para destellos (intensidad 0 en reposo); luces de la portada atenuadas, no quitadas; shaders precompilados al cargar | perfil: peor fotograma 2,7 s → 0,23 s |
| 2 | Recalcular estilos y diseño casi cada fotograma | El HUD reescribía marcador, reloj, velocímetro (HTML), red y pancarta cada fotograma; el marcador Tab escribía `hidden` cada fotograma | Escritura solo si cambia el valor | 275 → 19 diseños y 347 → 24 recálculos por partida medida |
| 3 | Fuga de memoria entre partidas | `endGame` y las reconstrucciones del garaje no liberaban materiales, llamas, sombras ni etiquetas | `disposeVisual` libera lo propio de cada coche (lo compartido del modelo se conserva) | 35 partidas seguidas: geometrías y texturas estables |
| 4 | Muchas llamadas de dibujo | 34 almohadillas × 4 mallas; ruedas de 6 mallas (24 por coche); todas las piezas proyectaban sombra | Almohadillas instanciadas (7 llamadas), rueda fusionada con material compartido (4 por coche), sombras solo de carrocería y neumáticos | Alto: 554 → menos de 300 llamadas |
| 5 | Exceso de triángulos | Público de ~9.700 personas en una sola malla siempre dibujada entera, con caras inferiores invisibles | 12 sectores con recorte por cámara; sin caras ocultas | ver tabla de medidas |
| 6 | Subidas de textura constantes | Cinta LED redibujada y subida a la GPU 15 veces por segundo | Se dibuja al cambiar el mensaje y se desplaza moviendo la textura | `drawLed` 0,12 → 0,005 ms/fotograma |
| 7 | Basura por fotograma | Partículas creaban listas al morir y subían el búfer entero; `Math.hypot` en el campo de distancias | Listas reutilizadas, subida parcial, `Math.sqrt` | 6,4 → 5,4 MB/s |
| 8 | La cuenta atrás duraba un tick de más | Error de coma flotante (3 − 360·(1/120) > 0) | Comparación con tolerancia | `stability.js` |
| 9 | Empate a 0:00 por gol hacía un saque normal antes de la prórroga | Al terminar el gol se miraba solo si había ganador | Transiciones explícitas `afterGoal` / `timeUp`; reloj que espera al toque en cada saque | `stability.js` |
| 10 | Eventos perdidos en línea (gol, demolición, fin) | Un único campo `ev` que el siguiente evento sobrescribía | Registro numerado de los últimos eventos en cada estado | `netlag.js` |
| 11 | **Al reiniciar el anfitrión, los invitados se congelaban** | El contador de ticks vuelve a 0 y el invitado descartaba estados «antiguos» | Identificador de partida; si cambia, se reinicia el flujo | `netlag.js` (falla en la versión publicada, pasa ahora) |
| 12 | Correcciones / teletransportes del coche propio en línea | El anfitrión aplicaba «la última entrada» cada tick sin saber a qué tick del invitado correspondía | Buffer de entradas numeradas (una por tick, en orden, con acuse) y reenvío de las 8 últimas | mediana 21,7 cm → 1,6 cm; máx. 1,0 m → 0,36 m |
| 13 | El reloj del invitado saltaba | Solo se actualizaba al llegar estados | Avanza localmente entre estados | desfase 0,07 s con 120 ms de latencia |
| 14 | Bots atascados contra el lateral de la portería | Apuntaban a través de la pared y nunca daban marcha atrás | Salir por la boca de la portería y maniobra de desatasco | 20 atascos de 8 s en 10 min → 0 |
| 15 | Salir de Duelo/Estándar desde el menú restaba PR a Dobles | `endGame` no pasaba la lista | Se pasa lista, marcador y mapa | revisión + `ranked.js` |
| 16 | La partida local seguía con el menú abierto | No existía pausa | Pausa en partidas locales (no en clasificatoria ni en línea) | `stability.js` |
| 17 | El invitado enviaba su entrada cada fotograma | Sin límite de envío | Máximo 60/s, pero inmediato si cambia la entrada | revisión |
| 18 | Equipos lentos | Sin adaptación | Resolución dinámica (baja hasta el 60 % si no llega a 50 FPS; desactivable) | revisión |

## Medidas antes y después
Ver `CHANGELOG.md` 1.6.0 (se rellenan con los valores reales medidos).
