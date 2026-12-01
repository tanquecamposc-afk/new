# Arquitectura técnica de NEXUS Browser

## 1. Decisión de plataforma

| Opción | Ventajas | Inconvenientes | Decisión |
|---|---|---|---|
| **Fork de Chromium (C++)** | Control total (Brave, Opera, Arc) | Compilación de >100 GB, horas por build, equipos dedicados para seguir los parches de seguridad | Descartado: inviable de mantener con seguridad |
| **CEF / Qt WebEngine** | Chromium embebido | UI en C++/QML, menos productivo; Qt WebEngine va varias versiones detrás | Descartado |
| **Tauri / WebView del sistema** | Binarios pequeños | WebKitGTK/WebView2 distintos por SO, sin control de red ni extensiones; no es Chromium en Linux/macOS | Descartado |
| **Electron + `WebContentsView`** | Chromium estable actualizado cada 8 semanas, Node en el proceso principal, `session`/`webRequest`/CDP/extensiones, UI web | Mayor tamaño de binario; API de extensiones parcial | **Elegido** |

Versiones: Electron 45.5 (Chromium 156, Node 24), React 19, TypeScript 7, Vite 8, esbuild, SQLite integrado (`node:sqlite`, sin módulos nativos que recompilar), `@ghostery/adblocker`, `@anthropic-ai/sdk`, `pdfjs-dist`, `electron-updater`, `electron-builder`.

## 2. Procesos

```
┌──────────────────────── Proceso principal (Node) ────────────────────────┐
│ main.ts → arranque, sandbox, protocolo nexus://, certificados, ciclo vida │
│ main-actions.ts → perfiles y ventanas                                    │
│ profile.ts  → ProfileContext: session aislada + SQLite + webRequest       │
│ window.ts   → BrowserWindowController + Tab (WebContentsView por pestaña) │
│ ipc.ts      → API privilegiada (valida emisor: interfaz o nexus://)       │
│ adblock / dns / downloads / vault / ai / research / tech / terminal ...   │
└──────────────┬───────────────────────────────────────┬───────────────────┘
               │ IPC (contextBridge)                   │ IPC limitado
┌──────────────▼────────────┐         ┌────────────────▼──────────────────┐
│ Interfaz nexus://chrome/  │         │ Pestañas (renderer con sandbox)    │
│ React: pestañas, omnibox, │         │ preload web.ts: solo detecta envío │
│ paneles IA y técnico      │         │ de formularios de login. En páginas│
│                           │         │ nexus:// expone la API interna.    │
└───────────────────────────┘         └────────────────────────────────────┘
```

Cada ventana es un `BrowserWindow` cuya `webContents` es la interfaz; cada pestaña es una `WebContentsView` superpuesta en el rectángulo que la interfaz informa (`layout:set`). Los menús que solapan la página activan el **modo superposición**: se captura la página (`capturePage`), se oculta la vista y se muestra la captura bajo el menú, sin parpadeo.

## 3. Estructura

```
src/
  shared/      Lógica pura y tipos (URL, búsqueda, atajos, seguridad, HAR, auditoría, texto, marcadores)
  main/        Proceso principal (ver arriba)
  preload/     api.ts (contextBridge con lista blanca de eventos), ui.ts, web.ts
  renderer/    React: chrome/ (interfaz), pages/ (nexus://…), components/
resources/filters/  Listas base de anuncios y rastreadores (funcionan sin conexión)
tests/unit/    vitest: módulos puros, SQLite, parsers
tests/e2e/     Playwright + Electron contra servidores HTTP/HTTPS locales
```

## 4. Almacenamiento

Un archivo SQLite por perfil (`<userData>/profiles/<id>/nexus.db`, WAL) con migraciones versionadas: ajustes, historial + visitas, marcadores (árbol), descargas, sesión, permisos, credenciales, secretos, notas, extensiones, estadísticas de bloqueo, automatizaciones y peticiones API guardadas. Las ventanas privadas usan una base `:memory:` y una partición de sesión no persistente.

## 5. Modelo de seguridad

- **Sandbox y aislamiento** de Chromium activos (`app.enableSandbox()`, `contextIsolation`, sin `nodeIntegration`, `webSecurity`); no se desactiva ninguna protección del motor.
- **Superficie IPC**: todas las llamadas privilegiadas validan que el emisor sea la interfaz (`nexus://chrome/`, marco principal) o una página interna `nexus://`. Las páginas web no reciben `window.nexus`; el preload web solo envía `web:credentials` (origen tomado del marco, no del mensaje).
- **Páginas internas**: servidas por un manejador propio con protección contra path traversal y CSP estricta (`script-src 'self'`). Las páginas web no pueden navegar a `nexus://` ni incrustarlo.
- **Barra de direcciones**: bloquea `javascript:`/`data:` escritos (auto-XSS).
- **Certificados**: `setCertificateVerifyProc` conserva el veredicto de Chromium (`-3`); los errores muestran una alerta y solo continúan con excepción explícita ligada a host + huella, válida hasta cerrar.
- **Descargas**: los archivos de riesgo (ejecutables, doble extensión, RTLO, HTTP) se descargan a una carpeta de cuarentena y solo se mueven a Descargas tras confirmar.
- **Credenciales**: `safeStorage` (Keychain/DPAPI/libsecret). Sin llavero en Linux, AES-256-GCM con clave local 0600 y aviso de protección débil. La lista de contraseñas nunca expone secretos; el autorrelleno exige coincidencia exacta de origen.
- **Terminal**: desactivada por defecto, confirmación nativa cada vez, solo desde la interfaz.
- **IA**: consentimiento antes de enviar contenido a proveedores externos; el contenido se marca en el prompt como datos, no instrucciones.
- **Automatizaciones**: pasos validados (sin `eval`), lista blanca de dominios, confirmación nativa.

## 6. Red y privacidad

`webRequest` por sesión (un único manejador por evento): página maliciosa → `nexus://blocked`; HTTP → HTTPS (con recuperación); bloqueo de terceros con dos motores (anuncios/rastreadores); cabeceras DNT/GPC; eliminación de `Cookie`/`Set-Cookie` de terceros; registro de red por pestaña (máx. 1 500 entradas). Con el panel técnico abierto se adjunta CDP para tiempos detallados, IP remota y TLS. DoH se configura en el resolvedor de Chromium con `app.configureHostResolver`.

## 7. Rendimiento

- Restauración diferida: solo la pestaña activa se carga al iniciar.
- Suspensión inteligente (inactividad configurable o umbral de memoria) conservando el historial de navegación de la pestaña (`navigationHistory.restore`).
- `backgroundThrottling` en vistas ocultas; fondo WebGL a 30 fps, resolución reducida, pausado si la pestaña no es visible y desactivado con «reducir movimiento».
- Interfaz con carga diferida por página (code splitting), estado de ventana agrupado cada 50 ms.
- Recuperación: fallo del renderizador → pantalla de recuperación; la interfaz se recarga sola si su proceso cae.

Medido (Xvfb, 4 núcleos, sin GPU): interfaz lista en **0,96 s**; 10 pestañas → **1 530 MB**; tras suspenderlas **647 MB**; reactivar una pestaña **188 ms**.

## 8. Actualizaciones

`electron-updater` contra GitHub Releases (`publish` en `electron-builder.yml`). Comprobación 15 s tras el arranque; descarga e instalación solo con confirmación desde Configuración → Actualizaciones. Funciona en AppImage, NSIS y DMG; `.deb` se actualiza con apt.
