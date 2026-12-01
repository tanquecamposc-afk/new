// Almacén de credenciales y claves de API.
// - Preferente: safeStorage (Keychain en macOS, DPAPI en Windows, libsecret/KWallet en Linux).
// - Respaldo (Linux sin llavero): AES-256-GCM con una clave local aleatoria (archivo 0600).
//   Protege frente a la lectura casual de la base de datos, pero NO frente a quien tenga acceso a
//   tus archivos; la interfaz lo indica como protección débil.
import { app, safeStorage } from 'electron';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ProfileContext } from './profile';

const MARK_OS = 0x01;
const MARK_LOCAL = 0x02;

let localKey: Buffer | null = null;
function getLocalKey(): Buffer {
  if (localKey) return localKey;
  const file = path.join(app.getPath('userData'), 'vault.key');
  try {
    localKey = fs.readFileSync(file);
    if (localKey.length !== 32) throw new Error('clave inválida');
  } catch {
    localKey = randomBytes(32);
    fs.writeFileSync(file, localKey, { mode: 0o600 });
  }
  return localKey;
}

export function vaultStatus() {
  const available = safeStorage.isEncryptionAvailable();
  const backend = process.platform === 'linux' ? safeStorage.getSelectedStorageBackend() : process.platform === 'darwin' ? 'Keychain' : 'DPAPI';
  const weak = !available || backend === 'basic_text' || backend === 'unknown';
  return { available: true, osBacked: available && !weak, backend: available && !weak ? backend : 'clave local (sin llavero del sistema)', weak };
}

export function encrypt(text: string): Uint8Array {
  const st = vaultStatus();
  if (st.osBacked) return new Uint8Array(Buffer.concat([Buffer.from([MARK_OS]), safeStorage.encryptString(text)]));
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', getLocalKey(), iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return new Uint8Array(Buffer.concat([Buffer.from([MARK_LOCAL]), iv, c.getAuthTag(), enc]));
}

export function decrypt(data: Uint8Array): string {
  const buf = Buffer.from(data);
  if (buf[0] === MARK_LOCAL) {
    const iv = buf.subarray(1, 13);
    const tag = buf.subarray(13, 29);
    const d = createDecipheriv('aes-256-gcm', getLocalKey(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(buf.subarray(29)), d.final()]).toString('utf8');
  }
  if (buf[0] === MARK_OS) return safeStorage.decryptString(buf.subarray(1));
  return safeStorage.decryptString(buf); // formato sin marca
}

export function setApiKey(ctx: ProfileContext, provider: string, key: string | null) {
  ctx.store.setSecret(`ai:${provider}`, key ? encrypt(key.trim()) : null);
}

export function getApiKey(ctx: ProfileContext, provider: string): string | null {
  const v = ctx.store.getSecret(`ai:${provider}`);
  if (!v) return null;
  try {
    return decrypt(v);
  } catch {
    return null;
  }
}

export function listCredentials(ctx: ProfileContext, origin?: string) {
  return ctx.store.listCredentials(origin).map(({ secret: _s, ...rest }) => rest);
}

export function revealCredential(ctx: ProfileContext, id: number): string | null {
  const c = ctx.store.listCredentials().find((x) => x.id === id);
  if (!c) return null;
  try {
    return decrypt(c.secret);
  } catch {
    return null;
  }
}

export function saveCredential(ctx: ProfileContext, origin: string, username: string, password: string) {
  if (!/^https?:\/\//.test(origin)) throw new Error('Origen no válido');
  ctx.store.upsertCredential(new URL(origin).origin, username.slice(0, 300), encrypt(password));
}
