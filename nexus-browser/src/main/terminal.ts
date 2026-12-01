// Terminal integrada: desactivada por defecto, requiere activación en ajustes y confirmación explícita.
import { dialog, type BrowserWindow } from 'electron';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import os from 'node:os';

interface Term {
  proc: ChildProcessWithoutNullStreams;
  send: (channel: string, payload: unknown) => void;
}

const terms = new Map<string, Term>();
let counter = 0;

export async function startTerminal(win: BrowserWindow, send: (channel: string, payload: unknown) => void, enabled: boolean): Promise<string> {
  if (!enabled) throw new Error('La terminal está desactivada. Actívala en Configuración → Developer & Technical Mode.');
  const shell = process.platform === 'win32' ? process.env.COMSPEC || 'powershell.exe' : process.env.SHELL || '/bin/bash';
  const r = await dialog.showMessageBox(win, {
    type: 'warning',
    buttons: ['Abrir terminal', 'Cancelar'],
    defaultId: 1,
    cancelId: 1,
    title: 'Permiso de terminal',
    message: 'NEXUS va a abrir una terminal con los permisos de tu usuario.',
    detail: `Shell: ${shell}\nDirectorio: ${os.homedir()}\n\nLos comandos que ejecutes pueden modificar archivos de tu equipo. Ninguna página web puede usar esta terminal.`,
  });
  if (r.response !== 0) throw new Error('Permiso denegado por el usuario');
  const id = `term-${++counter}`;
  const args = process.platform === 'win32' ? [] : ['-i'];
  const proc = spawn(shell, args, {
    cwd: os.homedir(),
    env: { ...process.env, TERM: 'dumb', PS1: '$ ' },
    stdio: 'pipe',
  });
  const t: Term = { proc, send };
  terms.set(id, t);
  const out = (stream: 'stdout' | 'stderr') => (d: Buffer) => send('terminal:data', { id, stream, data: d.toString('utf8') });
  proc.stdout.on('data', out('stdout'));
  proc.stderr.on('data', out('stderr'));
  proc.on('exit', (code) => {
    send('terminal:exit', { id, code });
    terms.delete(id);
  });
  proc.on('error', (e) => send('terminal:data', { id, stream: 'stderr', data: `\n[error] ${e.message}\n` }));
  return id;
}

export function terminalInput(id: string, data: string) {
  const t = terms.get(id);
  if (!t) return false;
  t.proc.stdin.write(data);
  return true;
}

export function killTerminal(id: string) {
  const t = terms.get(id);
  if (!t) return false;
  t.proc.kill();
  terms.delete(id);
  return true;
}

export function killAllTerminals() {
  for (const [id] of terms) killTerminal(id);
}
