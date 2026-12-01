# NEXUS Browser

Navegador web de escritorio construido sobre **Chromium** (vía Electron 45 · Chromium 156) con interfaz propia en React + TypeScript. Navegación real, privacidad por defecto, herramientas técnicas profesionales y un asistente de IA opcional que nunca envía tus páginas sin permiso.

| | |
|---|---|
| **Navegación** | Barra unificada con autocompletado (historial, marcadores, pestañas abiertas, sugerencias del motor), pestañas verticales u horizontales, grupos con color, fijadas, arrastrar y soltar, pantalla dividida redimensionable, zoom, pantalla completa, buscar en la página, traducción, restauración de sesión, perfiles aislados, ventanas privadas, atajos configurables, paleta de comandos (Ctrl+K), extensiones de Chrome descomprimidas. |
| **Búsqueda** | Google, Bing, DuckDuckGo, Brave Search, Startpage, SearXNG y motores propios. Búsqueda avanzada (operadores, fecha, dominio, idioma, tipo de archivo; web, imágenes, vídeos, noticias, documentos, académico, código). Modo investigación profunda con 9 fuentes abiertas consultadas en paralelo, lectura de páginas y síntesis con referencias numeradas. |
| **Developer & Technical Mode** | DevTools de Chromium incrustadas, consola, monitor de red con cabeceras y tiempos (DNS/TCP/TLS/TTFB), exportación HAR, certificados TLS, DNS (sistema + DoH), cookies editables, rendimiento (TTFB, FCP, LCP, heap), CPU/memoria por pestaña, emulación de dispositivos, visor JSON, probador de APIs, editor HTML/CSS/JS con vista previa aislada, terminal con permiso explícito y diagnóstico pasivo de seguridad. |
| **Privacidad y seguridad** | Bloqueo de anuncios y rastreadores (motor Ghostery, sintaxis EasyList, filtros de red y cosméticos), cookies de terceros bloqueadas, DNS sobre HTTPS, actualización a HTTPS, DNT + GPC, proxy (sistema/manual/PAC), permisos por sitio, alertas de certificado inválido, bloqueo de sitios maliciosos, cuarentena de descargas peligrosas, contraseñas cifradas, borrado automático al salir, sandbox y aislamiento de sitios de Chromium intactos. |
| **IA** | Claude (SDK oficial de Anthropic), cualquier API compatible con OpenAI (OpenAI, OpenRouter, LM Studio, vLLM) u Ollama local. Resumir, explicar PDF, traducir, comparar pestañas, preguntas sobre pestañas abiertas, analizar código, notas, información clave, organizar, automatizaciones autorizadas. |
| **Centro de control** | RAM/CPU en tiempo real, procesos (suspender/finalizar), conexiones por host, rastreadores bloqueados, descargas activas, DNS, puntuación de privacidad, estadísticas de navegación. |
| **Personalización** | 6 temas + temas importables/descargables (JSON), modo claro/oscuro/sistema, color de acento, tipografía, densidad, posición de barras, herramientas visibles, fondo propio o WebGL animado, página de inicio, comportamiento de sesión. Todo persiste en SQLite. |

## Instalación

### Paquetes precompilados (Linux)

`npm run dist:linux` genera en `release/`:

- `NEXUS Browser-0.1.0.AppImage` — ejecutable portable (`chmod +x` y doble clic). Admite actualizaciones automáticas.
- `nexus-browser_0.1.0_amd64.deb` — `sudo apt install ./nexus-browser_0.1.0_amd64.deb`
- `nexus-browser-0.1.0.tar.gz` — descomprime y ejecuta `./nexus-browser`.

Windows (`npm run dist:win`, NSIS + zip) y macOS (`npm run dist:mac`, DMG) están configurados en `electron-builder.yml`; deben compilarse en su sistema operativo (o en CI) y, para distribución pública, firmarse.

### Desde el código fuente

Requisitos: Node.js 22+, npm 10+.

```bash
cd nexus-browser
```

```bash
npm install
```

```bash
npm start
```

> Si ejecutas como **root** (contenedores, CI), Chromium exige `--no-sandbox`: `npx electron . --no-sandbox`. NEXUS lo detecta y avisa; nunca navegues así de forma habitual.

## Scripts

| Comando | Acción |
|---|---|
| `npm start` | Compila y abre el navegador |
| `npm run typecheck` | Comprobación de tipos TypeScript |
| `npm run test:unit` | 50 pruebas unitarias (vitest) |
| `npm run test:e2e` | 23 pruebas E2E reales con Playwright + Electron (usa Xvfb automáticamente en Linux sin pantalla) |
| `npm run test:perf` | Mide arranque, memoria y suspensión |
| `npm run dist:linux` / `dist:win` / `dist:mac` | Empaquetado |

## Documentación

- [Arquitectura técnica](docs/ARCHITECTURE.md) — decisiones, estructura, modelo de seguridad, flujo de datos.
- [Manual de usuario](docs/USER_MANUAL.md)
- [Pruebas y resultados](docs/TESTING.md)
- [Limitaciones y errores conocidos](docs/LIMITATIONS.md)
- [Roadmap](docs/ROADMAP.md)

## Licencia

MIT.
