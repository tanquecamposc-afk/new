# Changelog

## [1.7.0] — 2026-12-01 — Velocity Pass, tienda, cosméticos, economía y progresión
Especificación: `docs/PROMPT_PASE_TIENDA.md`. Resultado, economía y límites: `docs/FASE_1_7.md`.
Catálogo generado desde el juego: `docs/CATALOGO.md`. Solo versión web; Godot sin cambios.
### Añadido
- **Velocity Pass** de 100 niveles (gratis y premium por 1.000 CR virtuales), niveles extra tras el 100,
  hitos, presentación del nivel 100, reclamar uno o todos, estadísticas de temporada y vista previa
  real de cada recompensa (en el coche, en la tarjeta de jugador, explosión y sonido de motor).
- **Tienda** con destacado, diario, semanal, paquetes, colección Ignición, catálogo e historial;
  rotación por fecha UTC; inspección 3D con el coche real (girar, zoom, turbo, ruedas, explosión);
  compra en dos pasos con validación de id, precio, saldo y propiedad, y bloqueo de doble clic.
- **183 cosméticos originales** en 13 categorías y 8 rarezas: decoraciones procedurales (8 animadas
  por shader), llantas con acabados, turbos y explosiones con efectos propios, estelas de ruedas,
  motores, estandartes, avatares, títulos y marcos. Todos obtenibles; ninguno afecta a la física.
- **Garaje** con búsqueda, filtros, favoritos, recientes, preajustes y colores principal/secundario.
- **Desafíos** diarios, semanales y de temporada con reclamación manual; solo cuentan partidas terminadas.
- **Resultados** con desglose de XP y barras animadas (se pueden saltar); **perfil** con historial de créditos.
- Menús con **mando** (cruceta, A, B, LB/RB, Start) y con flechas del teclado.
- Cosméticos sincronizados en línea (decoración, colores, estela de ruedas, además de lo anterior).
### Corregido (respecto a la 1.6 publicada)
- Las llantas brillantes (Neón, Oro competitivo) habían perdido el brillo al fusionar las ruedas en la 1.6.
- En móvil, el garaje tapaba el coche entero; ahora el coche queda arriba y el panel abajo.
- El rótulo de fin de partida quedaba detrás del panel de resultados.
### Cambiado
- Pase a 2.000 XP por nivel: con 1.000 un jugador casual lo terminaba en 5 de las 13 semanas.
- La escena 3D del menú no se dibuja cuando la tienda, los desafíos o el perfil la tapan entera.
### Medidas (Chromium con render por software, sin GPU; partida 3v3 de bots, 45 s)
| | 1.6 | 1.7 |
|---|---|---|
| Competitivo: FPS / fotograma mediano | 8,4 / 116,7 ms | 7,8 / 116,7 ms |
| Competitivo: llamadas de dibujo / triángulos | 136 / 235 mil | 150 / 259 mil |
| Alto: FPS / fotograma mediano | 1,2 / 916,6 ms | 1,2 / 916,6 ms |
| Alto: llamadas de dibujo / triángulos | 240 / 864 mil | 221 / 851 mil |
| Memoria JS al final (Competitivo) | 49,8 MB | 45,1 MB |
| Tienda abierta (sin escena 3D detrás) | — | ~60 FPS frente a ~1,5 con la escena |
- Las diferencias de dibujo cambian de signo según el preset: los bots llevan coches y cosméticos al
  azar. Sin regresión medible en partida. Abrir y cerrar tienda, inspección, garaje y pase 9 veces:
  0 geometrías huérfanas nuevas, montón JS 33,4 → 33,9 MB, shaders y DOM estables.

## [1.6.0] — 2026-11-30 — rendimiento, fluidez y corrección de errores
Causas raíz y soluciones de cada error: `docs/PROMPT_RENDIMIENTO.md`. Pruebas: `tests/web/`.
### Corregido
- Tirones en el primer gol, demoliciones y al empezar partida: se añadían/quitaban luces y three.js
  recompilaba todos los shaders. Luces fijas atenuadas y shaders precompilados al cargar.
- Fuga de memoria entre partidas y en el garaje (materiales, llamas, sombras y etiquetas).
- El HUD reescribía la página cada fotograma (diseño y estilos recalculados sin parar).
- Reloj: la cuenta atrás duraba un tick de más; un gol del empate a 0:00 hacía un saque normal
  antes de la prórroga; el reloj ahora espera al toque en cada saque (como en el género).
- En línea: al reiniciar el anfitrión los invitados se quedaban congelados; un evento (gol,
  demolición, fin) podía tapar al anterior; el reloj del invitado saltaba.
- En línea: correcciones/teletransportes del coche propio. Buffer de entradas numeradas, una por
  tick, emparejadas por número aunque lleguen tarde.
- Bots atascados contra el lateral de la portería (20 casos en 10 min → 0).
- Salir de una clasificatoria de Duelo/Estándar restaba PR a Dobles.
- Las partidas locales no se pausaban con el menú abierto.
### Mejorado
- Almohadillas instanciadas, ruedas fusionadas (1 llamada por rueda), público por sectores con
  recorte por cámara, sombras solo de piezas visibles, cinta LED sin subidas de textura.
- Partículas sin basura y con subida parcial; campo de distancias más barato.
- Resolución dinámica (Ajustes) para mantener 50+ FPS en equipos modestos sin bajar la calidad.
### Medidas (Chromium con render por software, sin GPU; los FPS absolutos no son los de un PC real)
| | Antes | Después |
|---|---|---|
| Llamadas de dibujo (Alto, 3v3) | 554 | 210 |
| Llamadas de dibujo (Competitivo, 3v3) | 282 | 151 |
| Triángulos (Alto) | 970 mil | 832 mil |
| Peor fotograma (Competitivo) | 2.700 ms | 183 ms |
| 1 % bajo (Competitivo) | 1,2 FPS | 5,7 FPS |
| Variación de fotograma (Competitivo) | 143 ms | 20 ms |
| Envío de render por fotograma (JS) | 7,5 ms | 3,2 ms |
| Diseños de página / recálculos de estilo por medición | 275 / 347 | 32 / 39 |
| Basura generada | 6,3 MB/s | 4,9 MB/s |
| Red 120 ms ±40 ms 10 % pérdida: corrección mediana / máx. | 21,7 cm / 1,0 m (publicada) | 0–0,2 cm / 0,33 m |
| Red 200 ms ±80 ms 20 % pérdida: máx. | — | 0,83 m, sin teletransportes |
| Sesión de 20 min (3 partidas seguidas) | — | memoria 30 → 32,6 MB tras GC, sin errores |
- Coste: la carga inicial tarda 2–4 s más porque los shaders se compilan al cargar en lugar de
  en mitad de la partida.

## [1.5.0] — 2026-11-30 — calidad visual y errores visuales
Especificación previa: `docs/PROMPT_VISUAL.md`.
### Corregido
- **El coche se veía transparente al girar**: la cámara se movía en línea recta hacia su
  punto ideal y al girar atravesaba la carrocería. Ahora el resorte solo suaviza el punto
  seguido; la órbita se aplica después con distancia mínima (medido: nunca menos de 2,66 m
  con ajuste de 2,68 m).
- La cámara salía de la cancha por paredes y techo: ahora se desliza por la superficie
  (0 fotogramas fuera en la prueba).
- Cristal con orden de dibujado estable (escribe profundidad) y reflejos.
- **Colores lavados en todo el juego**: los colores hex se trataban como lineales; ahora se
  gestionan como sRGB (pintura, porterías, gradas y luces con su saturación real).
- **Llantas invisibles**: la tapa del neumático tapaba radios, llanta y freno. Neumático
  nuevo con perfil redondeado y centro hueco; radios más anchos.
### Mejorado
- Faros y pilotos con emisión real (más fuertes al frenar), núcleo del turbo que se enciende
  al usarlo, llama con núcleo blanco, neumático de goma, LED del buje más suave.
- **Portada tipo exposición**: escenario oscuro con anillo iluminado, luz principal y de
  contorno, ambiente de estudio, placa con el nombre del coche, viñeta y animaciones de
  entrada de los paneles (respetan «reducir movimiento»).
- Filtrado anisótropo al máximo que permita el dispositivo.
### Verificado
- Regresión completa en verde: competitivo, realismo, progresión, multijugador (con modo y
  mapa sincronizados), QA escritorio/móvil, aterrizaje 60/60 y prueba de cámara.

## [1.4.0] — 2026-11-29 — competitivo completo, mapas, modos y 4 coches nuevos
Especificación previa: `docs/PROMPT_MODOS_MAPAS.md`.
### Añadido
- **Competitivo por listas**: Duelo (1v1), Dobles (2v2) y Estándar (3v3), cada una con su
  propio rango, PR, máximo alcanzado, racha e **historial de las últimas 10** (resultado,
  marcador, PR y mapa). Los guardados antiguos pasan su rango a Dobles.
- **Temporada 1 · Ignición** con fecha de fin: 10 victorias siendo de un rango (o superior)
  desbloquean su recompensa de temporada (créditos + estela exclusiva «T1 …»), un nivel cada vez.
- **Pantalla de enfrentamiento** con emblemas de rango de cada jugador, media de los equipos y
  mapa; cuenta atrás antes de empezar. Búsqueda con reloj.
- **Resultado animado**: el PR cuenta hacia el valor final, la barra avanza, el emblema cambia
  al subir/bajar y aparece «¡ASCENSO!» o «DESCENSO».
- Avisos de **ascenso** (cerca del siguiente rango), **descenso** (a punto de bajar) y rachas.
- Cada clasificatoria se juega en un **mapa aleatorio**.
- **5 mapas**: Estadio Central, Puerto Neón, Cúpula Glaciar, Cañón Solar y Bóveda Abisal, con
  cielo, niebla, luz, césped, gradas, decorado y partículas (nieve, polvo, burbujas) propios.
- **5 modos**: Fútbol, Caos (6 potenciadores cada 10 s, tecla F / botón Y), Buscador (el balón
  busca la portería rival tras cada toque), Balón gigante y Gravedad lunar. Los bots usan los
  potenciadores. Modo y mapa viajan a los invitados en las salas.
- **4 coches nuevos**: Vortex (compacto rally), Halcón, Titán (pickup) y Mako (aleta dorsal),
  con la hitbox de una familia existente. Los modelos pesan la mitad que antes.
### Verificado (Playwright, con la CSP del visor)
- Competitivo 23/23, mapas y modos 19/19 (mediciones: radio del balón 2,0; caída 2,5 veces más
  lenta en lunar; cada potenciador con la tecla F real), modo y mapa sincronizados entre dos
  pestañas.

## [1.3.0] — 2026-11-29 — más parecido al juego real del género
Especificación previa e investigación: `docs/PROMPT_REALISMO.md`.
### Añadido
- **Puntos y estadísticas** por jugador con avisos en pantalla: gol 100 (+20 aéreo, +20
  lejano, +25 en prórroga, +25 triplete), asistencia 50, parada 50, parada épica 75, tiro a
  puerta 10, centro 10, despeje 20 (valores de referencia del género). Detección por
  trayectoria del balón antes y después de cada toque. También en línea.
- **Marcador completo** manteniendo Tab y tabla final con **MVP** (+50 CR si eres tú).
- **Repetición de cada gol** con cámara de retransmisión y cámara lenta en el remate;
  se salta con saltar o turbo.
- **Onda expansiva del gol** que lanza a los coches cercanos.
- **Prórroga** con reloj que cuenta hacia arriba (+0:23).
- **Chat rápido** con las teclas 1–5 visible para todos en la sala; los bots también comentan.
- **Ajustes de cámara** (FOV, distancia, altura, ángulo, rigidez, velocidad de giro) con los
  valores habituales de jugador de PC por defecto, e indicador de cámara de balón.
- **Entrenamiento libre**: cancha vacía, turbo infinito, R recoloca balón y coche.
- **Ambiente**: público de fondo y rugido en los goles. Los bots tienen nombre.
### Corregido
- La página no arrancaba si se cerraba durante una clasificatoria (variables leídas antes de
  declararse al aplicar la derrota por abandono).
- El primer mensaje de chat de cada jugador se descartaba como antiguo.

## [1.2.0] — 2026-11-29 — diseño general profesional
### Cambiado
- Interfaz rehecha con un sistema visual propio: barra superior fija (marca, secciones Jugar /
  Competitivo / Garaje / Tienda / Pase / Ajustes, y a la derecha rango, nivel y créditos),
  una sola columna de contenido y el coche del garaje visible a la derecha.
- Portada con tarjetas de modo (Competitivo, Con amigos, Contra bots) y franja «Hoy»
  (ruleta, desafíos, pase). Nueva página «Con amigos» (nombre, crear, unirse, salas abiertas).
- Tipografía: Saira Condensed para títulos y navegación, Chakra Petch para cifras, Inter para
  texto. Forma propia: esquinas achaflanadas de automovilismo en paneles, tarjetas y botones.
- Rareza como franja de color en cada artículo; pestañas inclinadas; HUD con marcador en
  trapecios de color de equipo; pantalla de carga con la marca.
- La barra superior se oculta en partida; en móvil pasa a dos filas con secciones deslizables.

## [1.1.0] — 2026-11-27 — competitivo, recompensas y tienda nueva
Especificación previa: `docs/PROMPT_COMPETITIVO.md`.
### Añadido
- **Modo competitivo**: rangos Bronce → Plata → Oro → Platino → Diamante → Campeón (I–III) y
  Leyenda, 100 PR por división, colas Normal / Difícil / Élite, 3 partidas de
  posicionamiento con puntos dobles, abandonar (salir o cerrar la pestaña) cuenta como
  derrota, recompensas exclusivas de rango (una vez). Rivales IA del nivel de tu rango.
- **IA con nivel de habilidad** (0–1): reacción, predicción, puntería, posicionamiento,
  turbo, esquives y tiros aéreos. Medido en 1 contra 1: 0,15 vs 0,95 → 3–27 goles;
  0,3 vs 0,6 → 9–14; 0,6 vs 0,9 → 13–19.
- **Desafíos diarios** (3 al día, iguales para todos) que pagan XP y créditos una vez.
- **Explosiones de gol** como nueva ranura (Clásica, Confeti, Glaciar, Supernova, Volcán,
  Campeón), visibles en línea. Pinturas Caramelo, Iridiscente, Platino y Leyenda; estelas
  Rayo, Infierno, Tóxico, Plata, Diamante y Leyenda; más acentos y llantas.
- **Tienda nueva**: pestañas, coche de la semana (−15 %), ofertas del día con cuenta atrás,
  packs con descuento y vista de detalle con **probar en el coche** antes de comprar.
### Cambiado
- Pase: curva más rápida al principio (400 XP el nivel 2), recompensa en todos los niveles
  y hitos grandes cada 5 (Supernova, Striker, Volcán, Caramelo + Infierno, Iridiscente,
  Nova GT + Cromo). Las clasificatorias dan +25 % de XP y créditos.
### Corregido
- En móvil todos los paneles se salían de la pantalla (faltaba `box-sizing: border-box`).
- En móvil la ayuda de teclado se mostraba como una columna estrecha encima del juego y el
  indicador de turbo tapaba los botones táctiles.
- En el garaje, los objetos exclusivos de rango mostraban el precio como "undefined".

## [1.0.0] — 2026-11-27 — controles Pro PC, 6 coches y progresión
Especificación previa: `docs/PROMPT_PROGRESION.md`.
### Añadido
- **Controles Pro PC** por defecto: clic derecho salta, clic izquierdo turbo, Shift derrape /
  giro aéreo libre, Q/E giro aéreo, Espacio cámara de balón. Esquema Clásico y reasignación de
  cada acción (teclas o botones del ratón), guardada en el navegador.
- **3 coches nuevos** generados en Blender: Striker (cuña agresiva), Specter (furtivo con
  aletas) y Nova GT (GT ancho). Usan las hitbox de los gratuitos: comprar no da ventaja.
- **Economía**: créditos (CR) y XP al terminar partidas de ≥ 60 s (más si ganas o marcas).
- **Tienda** con catálogo y 4 ofertas del día (−25 %, iguales para todos ese día).
- **Ruleta diaria** (una tirada por día local) y **pase de temporada** de 30 niveles con
  recompensas que se reclaman (créditos, cosméticos, potenciadores, Striker y Nova GT).
- **Garaje** con coche, pintura (metalizado, mate, satinado, perla, cromo), acento, llantas
  (incluidas de neón) y estela de turbo (incluida arcoíris). Se ven también en línea.
- **Bonus**: potenciador de XP +50 % y créditos ×2; solo aceleran la progresión.
- Guardado: navegador + copia en la cuenta (base de datos del artefacto) cuando el visor
  puede escribir; el guardado se sanea al cargar.
### Pruebas
- `progression.js` (Playwright, con la CSP del visor): 20/20 comprobaciones.
- Multijugador de 2 pestañas: el anfitrión ve el Striker y la estela arcoíris del invitado.

## [0.9.0] — 2026-11-27 — siempre de pie, bloom y controles
### Añadido
- **Asistente de aterrizaje** (web y Godot, `_upright_assist` en `car_body.gd`): cerca de una
  superficie (suelo, pared o rampa; < 0,6 s para tocarla y < 7 m) el coche gira para caer
  sobre las ruedas respecto a esa superficie. A más altura el control aéreo no cambia y no
  actúa durante un esquive. Si queda de techo o de lado 0,35 s, se endereza solo.
  Medido: 60/60 caídas aleatorias en la web y 40/40 en Godot acaban sobre las ruedas
  (antes 50/60, 8 de techo); de techo a ruedas en 1,3 s (antes no se recuperaba solo).
- Bloom (Medio/Alto/Ultra): escena HDR → UnrealBloomPass → sRGB; reflejos en la pintura,
  cromados y cristales de los coches (entorno PMREM generado en código, solo coches).
- Porterías cerradas: marco grueso con núcleo de luz del color del equipo y LED blanco,
  paredes interiores iluminadas, galones en el suelo. Haces de focos nocturnos.
### Cambiado
- Controles: **Shift salta**, **Espacio turbo** (mando sin cambios).
- Césped más vivo y mitades con tinte de equipo suave.
### Corregido
- Con bloom los marcadores se veían negros (z-fighting por precisión de profundidad):
  pantallas separadas del marco, plano cercano de la cámara 0,12 m y depth texture de 32 bits.
- Nota técnica: three r147 aplica el tone mapping también dentro de render targets; el pase
  final solo codifica a sRGB (aplicar ACES otra vez lavaba la imagen).

## [0.8.1] — 2026-11-27 — los coches no cargaban dentro de Claude
### Corregido
- En el visor de Claude los coches 3D nunca cargaban y se veía la caja de emergencia: el
  glTF JSON llevaba la geometría en una URL `data:` y la política de seguridad del visor
  bloquea esas peticiones ("Fetch API cannot load data:…"). Reproducido con una CSP
  equivalente en Chromium. Ahora los tres coches van incrustados en la página como GLB en
  base64 y se decodifican en memoria (`tools/embed_models.py`), sin ninguna petición.
- Si un coche no carga, la pantalla de carga muestra el error en vez de fallar en silencio.
- Cámara del garaje más cerca para ver el coche.
### Pruebas
- La prueba web ahora sirve la página con una CSP como la del visor (`connect-src 'self'`).

## [0.8.0] — 2026-11-26 — carrocerías de verdad
### Cambiado
- Los coches ya no son una caja con ruedas: nueva carrocería continua (`car_shell` en
  `tools/blender/build_fleet.py`) muestreada en 56 secciones a partir de curvas suaves de
  perfil lateral, planta, línea de hombro y techo. Capó, habitáculo y maletero son una sola
  superficie; el habitáculo se estrecha sobre la línea de hombro y lleva parabrisas, luna
  trasera y ventanillas integradas; guardabarros elevados sobre cada rueda (el capó baja
  entre ellos), pasos de rueda recortados con booleanas y aletines de carbono.
- Detalles colocados sobre la superficie real (faros rasgados, pilotos en cuchilla,
  splitter, canards, tomas, difusor, alerones). Diseños originales; hitboxes sin cambios.
- No se copian modelos de juegos comerciales: las referencias se usaron solo como nivel de calidad.

## [0.7.0] — 2026-11-25 — coches deportivos y estadio nuevo
### Cambiado
- Coches rediseñados (`tools/blender/build_fleet.py`): carrocería con secciones de aristas
  marcadas (pliegue de hombro, cintura de botella), morro en cuña, carrocería baja con pasos
  de rueda reales recortados con booleanas, techo pintado y ventanas tintadas, splitter con
  canards, faros rasgados, capó con abultamiento y rejillas, tomas laterales, difusor con
  aletas, escapes dobles. Velocity X con alerón cuello de cisne y toma en el techo; Bastion
  estilo rally-raid (barra de luces, snorkel, defensa, placa); Lancer con aletas de tiburón y
  alerón de doble plano. Mismas hitboxes que antes.
- Estadio web reconstruido: pared inferior sólida con paneles y color de equipo, vidrio con
  rejilla hexagonal animada, dos anillos de gradas escalonadas con asientos, palcos
  iluminados, público 3D instanciado que se balancea y salta con los goles, cubo marcador
  colgante y pantallas en los fondos con el marcador en vivo, techo con batería de focos,
  emblema central original y zonas de fondo hexagonales en el césped.
- Densidad de público por preset (Medio 55 %, Alto 85 %, Ultra 100 %; Bajo/Competitivo sin público).
### Corregido
- La cámara (muelle) se volvía inestable por debajo de ~10 FPS y podía meterse en la pared:
  ahora usa la solución exacta del muelle críticamente amortiguado.
### Herramientas
- `tools/glb_to_gltf_json.py`: convierte .glb a glTF JSON con buffer embebido (para la web).

## [0.6.0] — 2026-11-25 — versión web: gráficos, física y rendimiento
### Añadido
- Flota de 3 coches originales en Blender (`tools/blender/build_fleet.py`): **Velocity X**
  (equilibrado), **Bastion** (alto y compacto) y **Lancer** (largo y bajo), cada uno con su
  propia hitbox, inercia, posición y radio de ruedas en la física web. Garaje para elegir coche;
  el coche viaja en la presencia de la sala y el anfitrión lo aplica.
- Fluidez: física fija a 120 Hz con **interpolación de render** entre ticks; cámara con muelle
  críticamente amortiguado y giro con velocidad angular limitada; rutas calientes sin
  asignaciones (vectores temporales reutilizados); balón con subpasos anti-túnel.
- Efectos con partículas en pool: llama y partículas de turbo, estela supersónica, humo de
  neumáticos, marcas de derrape, chispas contra paredes, impacto del balón con onda,
  demolición, explosión de gol (partículas + onda + destello + sacudida de cámara).
- Estadio: césped 2048 con mapa de normales, costillas estructurales, anillos LED, porterías
  tubulares con red hexagonal, cinta LED animada, público animado, cubierta, torres de luz,
  skyline, sombras de contacto, ambiente noche/día/atardecer.
- Balón con paneles hexagonales y costuras emisivas que brillan con la velocidad.
- Presets gráficos Competitivo/Bajo/Medio/Alto/Ultra y medidor de rendimiento (F3):
  FPS medio, 1 % low, frame time, coste de física por tick, draw calls.
- Pantalla de carga con progreso y límite de 20 s.
### Corregido
- La carrocería del coche no se dibujaba en la versión web (se buscaba un Mesh "Body" y
  GLTFLoader crea un Group con hijos).

## [0.5.0] — 2026-11-25 — pasada de calidad
### Añadido
- Vehículo "Velocity X" v3 modelado en **Blender** con superficies de subdivisión
  (`tools/blender/build_car.py` → `assets/vehicles/velocity_x.glb`), pintura por equipo.
- Estadio: graderío continuo de 26 filas alrededor del campo con público por asiento,
  cinta LED animada, cubierta con tira de luz y pantallas gigantes.
- Iluminación: tonemapping AgX, SSAO, SSIL, SSR, niebla volumétrica nocturna, sonda de
  reflexión, luz ambiente neutra; césped con mapa de normales; cielo con estrellas finas.
- Repeticiones de gol (búfer de 7 s, cámara lenta, cámara cinematográfica) en partidas offline.
- Líneas de velocidad en supersónico (desactivadas con "reducir movimiento").
- Capturas con Forward+ real (Vulkan por software) mediante `tools/screenshot.tscn`.
### Corregido
- La herramienta de capturas no aplicaba el ambiente (se ejecutaba sin autoloads).

## [0.4.0] — 2026-11-25
### Añadido
- **Multijugador real**:
  - servidor dedicado autoritativo (`--server`) sobre ENet/UDP, simulación a 120 Hz y snapshots a 60 Hz;
  - los clientes envían solo entradas, con redundancia;
  - predicción del coche local con rebobinado y re-simulación, y suavizado visual;
  - sincronización de ticks por RTT;
  - salas con código `VA-XXXXXX` y contraseña, anfitrión, equipos, listo, espectadores y chat (texto y rápido);
  - navegador de salas, cola casual con conteo real y relleno con bots etiquetados;
  - reconexión con token (plaza reservada 60 s), LAN con descubrimiento UDP y host desde el juego;
  - simulador de latencia/jitter/pérdida, overlay de red (F4) y validación de todos los mensajes en el servidor.
- Menú EN LÍNEA, lobby y escena de partida online.
- Despliegue: `Dockerfile`, `docker-compose.yml`, `.env.example`, `server/start_server.sh`, `server/stop_server.sh`.
- Tests: 11 unitarios de red y un test de integración con 3 procesos reales en 3 condiciones de red.
- Visual: vehículo "Velocity X" v2 (pasos de rueda, llantas de radios, LED), césped mejorado, costillas estructurales, anillo LED, cielo nocturno estrellado y luces de relleno.
### Corregido
- Emojis que la fuente no podía mostrar, sustituidos por texto.

## [0.3.0] — 2026-11-24
### Añadido
- Proyecto Godot 4.4 `velocity-arena/` con arquitectura modular.
- Motor de física propio a 120 Hz: estadio SDF con paredes curvas, coche con
  suspensión por rayos, saltos variables, doble salto, esquives, cancelación,
  flip reset, control aéreo, derrape, turbo, supersónico, demoliciones, pads.
- Balón con giro, fricción, restitución y predicción de trayectoria.
- `MatchRules`: saque, reloj, regla de 0 s, prórroga, goles, asistencias,
  paradas, tiros, demoliciones, MVP.
- Registro de 33 modos (12 jugables: 1v1, 2v2, 3v3, 4v4, Rebote Extremo, Pelota
  de Playa, Velocidad Extrema, Baja Gravedad, Balón Gigante, Balón Mini, Balón
  Rastreador, Juego libre).
- Bots con 7 dificultades, roles de equipo, aéreos y recuperación.
- Estadio "Velocity Stadium" procedural (noche/día/atardecer), vehículo
  "Velocity X", efectos de partículas, audio sintetizado.
- Menú principal 3D, HUD, marcador, pausa, fin de partida, ajustes, ES/EN,
  perfil local con XP.
- 31 tests automáticos (135 comprobaciones) y herramienta de capturas con Xvfb.
