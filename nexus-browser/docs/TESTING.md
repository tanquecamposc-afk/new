# Pruebas y resultados

Última ejecución: entorno Linux en contenedor (Xvfb, 4 núcleos, sin GPU), Electron 45.5 / Chromium 156.

| Suite | Resultado |
|---|---|
| `npm run typecheck` | ✅ sin errores |
| `npm run test:unit` (vitest) | ✅ 50/50 |
| `npm run test:e2e` (Playwright + Electron) | ✅ 23/23 |
| Binario empaquetado (`release/linux-unpacked`) | ✅ arranca; el actualizador contacta con GitHub Releases |

## Qué cubren las pruebas E2E
Lanzan NEXUS real contra servidores locales (HTTP, HTTPS con certificado autofirmado, PDF generado, descargas, formulario de login y un proveedor de IA simulado compatible con OpenAI en streaming):

- Navegación por la barra unificada, historial, búsquedas y bloqueo de `javascript:`.
- Bloqueo de `doubleclick.net` y `google-analytics.com`, ocultación cosmética.
- Aislamiento: las páginas web no ven `window.nexus`/`require` ni navegan a `nexus://`.
- Cabeceras DNT/GPC y user-agent sin «Electron».
- 6 pestañas simultáneas, cierre, reapertura, reordenación, atajo `Ctrl+T`.
- Grupos, fijar, silenciar, duplicar; pantalla dividida; zoom; buscar en la página.
- Marcadores con carpetas y prevención de ciclos.
- Certificado inválido → alerta → excepción explícita.
- Sitio malicioso → página de bloqueo.
- Descarga normal y ejecutable en cuarentena hasta confirmar.
- Permiso de geolocalización: barra, bloqueo y persistencia.
- Contraseña: oferta al enviar el formulario, cifrado y revelado.
- Suspensión/reactivación conservando la URL y recuperación tras matar el proceso.
- Modo técnico: red con cabeceras, cookies (leer/borrar), auditoría, rendimiento, DNS, API.
- IA: extracción HTML y PDF, rechazo sin consentimiento, streaming, modal de consentimiento, respuesta sin duplicados.
- Las 10 páginas internas se renderizan sin errores.
- Ventana privada sin historial y con cookies aisladas.
- Reinicio: sesión (pestañas, grupos, fijadas, carga diferida), ajustes y marcadores persisten.
- Perfiles con cookies e historial aislados.
- Cero errores de JavaScript en la interfaz durante toda la sesión.

## Rendimiento (`npm run test:perf`)
| Métrica | Valor |
|---|---|
| Arranque hasta interfaz utilizable | 0,96 s |
| Memoria base (interfaz + nueva pestaña) | 619 MB |
| Con 10 pestañas cargadas | 1 530 MB |
| Tras suspender las 10 | 647 MB (−883 MB) |
| Reactivar una pestaña suspendida | 188 ms |

## Fallos encontrados y corregidos durante la verificación
1. Filtros cosméticos genéricos no se aplicaban → ahora se leen clases/ids del DOM en un mundo aislado.
2. Atajos no funcionaban con eventos de entrada sintéticos sobre la interfaz → manejador adicional en la UI.
3. **Seguridad**: ejecutables pequeños terminaban de descargarse antes de pausarse → cuarentena real.
4. Sugerencias ocultaban un marcador si había una pestaña con la misma URL.
5. `safeStorage` no disponible sin llavero → respaldo AES-256-GCM con aviso.
6. Respuestas de IA duplicadas por fragmentos de streaming tardíos → la respuesta final es autoritativa.
7. Páginas sin fondo propio se veían con el fondo oscuro del tema → blanco como en Chromium.
8. Sugerencias antiguas al enfocar la barra; servicio de red sin `--no-sandbox` como root; pestañas del panel técnico desbordadas; proceso de interfaz etiquetado como «Pestaña».

## Limitación del entorno de pruebas
La red del contenedor solo permitía hosts concretos, por lo que la navegación se probó contra servidores locales. Las fuentes de investigación (Wikipedia, arXiv, etc.), la descarga de listas EasyList y los proveedores de IA reales usan las mismas rutas de red ya probadas, pero no se verificaron contra los servicios reales aquí; sus parsers tienen pruebas unitarias con respuestas reales de ejemplo.
