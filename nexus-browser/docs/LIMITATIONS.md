# Limitaciones y errores conocidos

## Del motor (Electron sobre Chromium)
- **Extensiones**: Electron implementa un subconjunto de la API de extensiones de Chrome. Funcionan bien las de content scripts, almacenamiento y DevTools; muchas que dependen de `chrome.tabs`/`chrome.windows` completos, acciones de barra o la Chrome Web Store no. No se instalan `.crx` ni desde la tienda.
- **Widevine/DRM**: no incluido (Netflix y similares no reproducirán contenido protegido). Requiere una compilación con Castlabs ECS y licencia.
- **Inicio de sesión de Google**: Google puede rechazar navegadores embebidos en algunos flujos aunque el user-agent sea de Chrome.
- **Sincronización** entre dispositivos: no existe.

## De la implementación actual
- **Traducción de página completa** usa el servicio web de Google Translate (se envía la URL a Google; el botón lo deja claro). La traducción con IA funciona por selección o por página desde el panel.
- **Protección contra sitios maliciosos** usa listas locales (incluida + URLhaus al actualizar), no Google Safe Browsing (requiere clave y acuerdo de API). Cobertura menor que Chrome.
- **Listas de filtros**: la lista incluida es básica (~110 reglas) para funcionar sin conexión; pulsa «Actualizar ahora» para EasyList/EasyPrivacy completas. No hay actualización periódica automática todavía.
- **Monitor de red**: tiempos detallados, IP y TLS solo para solicitudes hechas con el panel técnico abierto (CDP). Sin el panel se registran método, estado, cabeceras y duración.
- **Terminal**: basada en tuberías (sin PTY): programas interactivos a pantalla completa (vim, top) no funcionan.
- **Gestor de contraseñas**: detecta formularios clásicos; formularios de varios pasos (usuario y contraseña en pantallas distintas) pueden no ofrecer guardado. El autorrelleno se lanza desde el panel de información del sitio (candado → «Rellenar»); aún no hay icono dentro del campo.
- **Sin llavero en Linux**: las contraseñas y claves se cifran con una clave local (aviso visible); instala GNOME Keyring o KWallet.
- **Buscar en la página** puede devolver 0 coincidencias un instante justo tras cambiar el zoom; volver a pulsar Enter lo corrige.
- **Arrastrar pestañas entre ventanas** no está implementado (usa «Mover a una ventana nueva»).
- **Imprimir/guardar como PDF** usa el diálogo del sistema.
- **Windows/macOS**: configurados y el código es multiplataforma, pero solo se compiló y probó en Linux. La barra de título personalizada en Windows/Linux usa botones propios; en macOS se usan los nativos.
- **Firma de código**: los binarios no están firmados (SmartScreen/Gatekeeper avisarán).

## Del entorno de desarrollo
Las pruebas se ejecutaron sin acceso general a Internet (ver `TESTING.md`). Las integraciones con servicios externos reales (fuentes de investigación, proveedores de IA, actualizaciones de listas) no se verificaron contra esos servicios.
