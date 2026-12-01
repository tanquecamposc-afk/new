// Reglas de seguridad puras (sin dependencias de Electron) para poder probarlas.

const EXECUTABLE_EXT = [
  'exe', 'msi', 'msix', 'msp', 'bat', 'cmd', 'com', 'scr', 'pif', 'cpl', 'hta', 'jar', 'js', 'jse', 'vbs', 'vbe',
  'wsf', 'wsh', 'ps1', 'psm1', 'reg', 'lnk', 'inf', 'dll', 'sys', 'apk', 'appx', 'dmg', 'pkg', 'app', 'command',
  'sh', 'run', 'bin', 'deb', 'rpm', 'appimage', 'elf', 'iso', 'img', 'vhd', 'vhdx', 'xll', 'docm', 'xlsm', 'pptm',
];
const ARCHIVE_EXT = ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'cab'];

export interface DownloadRisk {
  level: 'safe' | 'warn' | 'dangerous';
  reason: string | null;
}

export function fileExtension(filename: string): string {
  const name = filename.toLowerCase().trim();
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1) : '';
}

/** Evalúa el riesgo de un archivo descargado según su nombre, origen y tipo MIME. */
export function assessDownload(filename: string, sourceUrl: string, mime = ''): DownloadRisk {
  const ext = fileExtension(filename);
  const lower = filename.toLowerCase();
  // Doble extensión engañosa: "factura.pdf.exe"
  const doubleExt = /\.(pdf|docx?|xlsx?|jpe?g|png|txt|mp3|mp4)\.(exe|scr|bat|cmd|js|vbs|com|pif)$/i.test(lower);
  if (doubleExt) return { level: 'dangerous', reason: 'El archivo usa una doble extensión engañosa (posible malware disfrazado).' };
  // Caracteres de control de dirección (RTLO) usados para ocultar la extensión real
  if (/[‮‭‎‏]/.test(filename)) return { level: 'dangerous', reason: 'El nombre contiene caracteres que invierten el texto para ocultar la extensión real.' };
  let insecure = false;
  try {
    insecure = new URL(sourceUrl).protocol === 'http:';
  } catch {
    /* blob:, data: ... */
  }
  if (EXECUTABLE_EXT.includes(ext) || mime === 'application/x-msdownload' || mime === 'application/x-executable') {
    return {
      level: insecure ? 'dangerous' : 'warn',
      reason: insecure
        ? 'Archivo ejecutable descargado por una conexión no cifrada (HTTP): podría haber sido manipulado.'
        : 'Este tipo de archivo puede ejecutar código en tu equipo. Ábrelo solo si confías en el origen.',
    };
  }
  if (ARCHIVE_EXT.includes(ext) && insecure) {
    return { level: 'warn', reason: 'Archivo comprimido descargado por HTTP sin cifrar.' };
  }
  return { level: 'safe', reason: null };
}

/** Nombre de archivo seguro (sin rutas ni caracteres reservados). */
export function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 200);
  const reserved = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;
  return !cleaned || reserved.test(cleaned) ? `descarga_${cleaned || 'archivo'}` : cleaned;
}

/** Hosts maliciosos conocidos de prueba + utilidades para listas de bloqueo. */
export const BUILTIN_MALICIOUS_HOSTS = [
  'malware.testing.google.test',
  'testsafebrowsing.appspot.com',
  'phishing.nexus-browser.test',
  'malware.nexus-browser.test',
];

export function parseHostsList(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const l = line.replace(/#.*$/, '').trim();
    if (!l) continue;
    const parts = l.split(/\s+/);
    const host = (parts.length > 1 ? parts[1] : parts[0]).toLowerCase();
    if (host && host !== 'localhost' && /^[a-z0-9.-]+$/.test(host) && host.includes('.')) out.push(host);
  }
  return out;
}

/** Comprueba si el host o alguno de sus dominios padre está en el conjunto. */
export function hostInSet(host: string, set: Set<string>): boolean {
  let h = host.toLowerCase();
  while (h.includes('.')) {
    if (set.has(h)) return true;
    h = h.slice(h.indexOf('.') + 1);
  }
  return set.has(h);
}

/** Permisos web que el usuario puede gestionar. */
export const PERMISSION_LABELS: Record<string, string> = {
  media: 'Cámara y/o micrófono',
  geolocation: 'Ubicación',
  notifications: 'Notificaciones',
  'clipboard-read': 'Leer el portapapeles',
  'clipboard-sanitized-write': 'Escribir en el portapapeles',
  midi: 'Dispositivos MIDI',
  midiSysex: 'MIDI (acceso completo)',
  pointerLock: 'Bloqueo del puntero',
  fullscreen: 'Pantalla completa',
  openExternal: 'Abrir aplicaciones externas',
  'display-capture': 'Capturar la pantalla',
  'idle-detection': 'Detectar inactividad',
  'window-management': 'Gestionar ventanas',
  'storage-access': 'Acceso a almacenamiento de terceros',
  'top-level-storage-access': 'Acceso a almacenamiento',
  'speaker-selection': 'Selección de altavoz',
  hid: 'Dispositivos HID',
  serial: 'Puertos serie',
  usb: 'Dispositivos USB',
  bluetooth: 'Bluetooth',
  keyboardLock: 'Bloqueo de teclado',
  fileSystem: 'Sistema de archivos',
};

/** Permisos que se conceden sin preguntar (inocuos o ya mediados por gesto del usuario). */
export const AUTO_GRANTED_PERMISSIONS = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock']);
