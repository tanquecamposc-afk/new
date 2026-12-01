# Manual de usuario de NEXUS Browser

## Primeros pasos
- **Barra unificada**: escribe una dirección (`ejemplo.com`, `localhost:3000`) o una búsqueda. Flechas para elegir sugerencias, `Alt+Enter` abre en pestaña nueva, empieza con `?` para forzar búsqueda. El candado abre la información del sitio.
- **Pestañas**: barra lateral vertical (por defecto) u horizontal (Configuración → Apariencia). Arrastra para reordenar; clic central cierra; clic derecho para fijar, duplicar, silenciar, agrupar, abrir en pantalla dividida, suspender o mover a otra ventana.
- **Grupos**: clic derecho en una pestaña → «Añadir a un grupo nuevo». Clic en el grupo lo pliega; doble clic o clic derecho para renombrar, cambiar color, desagrupar o cerrarlo.
- **Pantalla dividida**: botón de columnas o `Ctrl+Shift+Y`. Arrastra el separador central.
- **Paleta de comandos**: `Ctrl+K` busca cualquier acción o pestaña.
- **Buscar en la página**: `Ctrl+F` (Enter / Shift+Enter para siguiente/anterior).

## Atajos principales
`Ctrl+T` nueva pestaña · `Ctrl+W` cerrar · `Ctrl+Shift+T` reabrir · `Ctrl+Tab` siguiente · `Ctrl+1…9` ir a pestaña · `Ctrl+L` barra de direcciones · `Ctrl+R`/`F5` recargar · `Alt+←/→` atrás/adelante · `Ctrl+=/-/0` zoom · `F11` pantalla completa · `Ctrl+D` marcador · `Ctrl+H` historial · `Ctrl+J` descargas · `Ctrl+Shift+N` ventana privada · `Alt+A` IA · `Ctrl+Shift+D` modo técnico · `F12` DevTools · `Shift+Esc` centro de control · `Ctrl+,` configuración. Todos se cambian en Configuración → Atajos.

## Búsqueda e investigación
- Elige motor en la nueva pestaña o en Configuración → Búsqueda; añade motores propios con `%s` en la URL.
- **Investigación → Búsqueda avanzada**: rellena los campos (frase exacta, excluir, sitio, tipo de archivo, idioma, fecha, tipo de contenido) y verás la consulta generada.
- **Investigación profunda**: consulta Web, Wikipedia, OpenAlex, arXiv, Crossref, GitHub, Stack Overflow y Hacker News a la vez. Marca resultados y pulsa «Sintetizar» o «Leer fuentes y sintetizar»: la IA responde citando [n] y la lista de referencias enlaza a cada fuente. «citado en N fuentes» indica corroboración. Guarda el resultado en Notas.

## Privacidad
- El **escudo** muestra cuántos anuncios/rastreadores se bloquearon; desactívalo por sitio si algo no funciona.
- Configuración → Privacidad: listas de filtros (pulsa «Actualizar ahora» para descargar EasyList/EasyPrivacy/URLhaus), DNS sobre HTTPS, proxy, cookies de terceros, HTTPS, borrado de datos y borrado automático al cerrar.
- **Ventana privada**: no guarda historial, cookies ni caché al cerrarse. **No te hace anónimo** frente a tu proveedor, tu red o los sitios.
- **Permisos**: cuando un sitio pide cámara, micrófono, ubicación o notificaciones aparece una barra: Permitir, Solo esta vez o Bloquear. Revócalos en la información del sitio o en Configuración → Permisos.
- **Descargas peligrosas** quedan en cuarentena hasta pulsar «Conservar».
- **Contraseñas**: NEXUS ofrece guardarlas al iniciar sesión; gestiónalas (ver, copiar, generar, borrar) en Contraseñas.

## Asistente de IA
1. Configuración → Inteligencia artificial: elige proveedor (Anthropic, compatible con OpenAI u Ollama local), modelo y clave de API (se guarda cifrada).
2. `Alt+A` abre el panel. Botones rápidos: Resumir, Explicar/PDF, Info clave, Traducir, Comparar pestañas, Analizar código, Generar notas, Organizar.
3. Elige qué pestañas usar como contexto con las etiquetas inferiores. Antes de enviar contenido a un servicio externo se muestra qué se enviará y debes autorizarlo.
4. Selecciona texto en una página → clic derecho → «Preguntar a la IA» o «Traducir selección».
5. **Automatizaciones**: define pasos (navegar, esperar, clic, rellenar, extraer) para dominios autorizados; cada ejecución pide confirmación.

## Developer & Technical Mode
`Ctrl+Shift+D` o el botón `</>`: Inspector (DevTools de Chromium), Consola, Red (filtros, detalle de cabeceras y tiempos, HAR), Seguridad (TLS), Cookies, Rendimiento, CPU/Memoria, DNS, Dispositivos, JSON, API, Editor, Terminal (actívala en Configuración) y Diagnóstico (solo para sitios propios o autorizados). Clic derecho → «Inspeccionar» abre el inspector sobre el elemento.

## Centro de control
`Shift+Esc`: CPU y memoria en vivo, procesos con acciones (suspender, finalizar, cerrar), estado de privacidad, DNS, conexiones por host, dominios más bloqueados y estadísticas de 14 días.

## Personalización
Configuración → Apariencia: tema y modo, acento, fuente y tamaño, densidad, distribución de pestañas, barra de marcadores, transparencias, animaciones, herramientas visibles y fondo de nueva pestaña. Importa temas `.json` o desde una URL https; el formato es:

```json
{ "name": "Mi tema", "mode": "dark", "colors": { "bg": "#0b0d12", "surface": "#12151c", "surface2": "#1a1e28", "border": "#262b38", "text": "#e8ebf2", "textDim": "#8b93a7", "accent": "#ff4fa3", "accent2": "#2fd4c4", "danger": "#ff5d6c", "success": "#3ddc97", "warning": "#ffb547" } }
```

## Perfiles y extensiones
- Configuración → Perfiles: crea perfiles (Trabajo, Estudios…). Cada uno tiene historial, cookies, contraseñas y extensiones separados y se abre en su propia ventana.
- Configuración → Extensiones: «Cargar extensión descomprimida» y elige la carpeta con `manifest.json`.

## Datos
Todo se guarda localmente: Linux `~/.config/NEXUS Browser/`, Windows `%APPDATA%\NEXUS Browser\`, macOS `~/Library/Application Support/NEXUS Browser/`.
