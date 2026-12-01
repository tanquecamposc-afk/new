import { useEffect, useRef, useState } from 'react';
import { Clock, Gauge, Search, Settings as SettingsIcon, Telescope } from 'lucide-react';
import { api, useSettings } from '../api';
import type { HistoryEntry, SearchEngineDef } from '../../shared/types';
import { colorFor, hostLabel } from '../components/common';

// Fondo animado WebGL: campo de ondas suave. Se detiene si la pestaña no es visible
// o si el usuario prefiere menos movimiento; cae a CSS si WebGL no está disponible.
function WebGLBackground({ accent, accent2, bg }: { accent: string; accent2: string; bg: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const canvas = ref.current!;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl) {
      setFailed(true);
      return;
    }
    const vs = 'attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }';
    const fs = `precision mediump float;
      uniform vec2 r; uniform float t; uniform vec3 a; uniform vec3 b; uniform vec3 bg;
      float n(vec2 p){ return sin(p.x*1.7+t*.35)*cos(p.y*1.3-t*.27)+sin((p.x+p.y)*.9+t*.21); }
      void main(){
        vec2 uv = gl_FragCoord.xy / r.xy; vec2 p = (uv - .5) * vec2(r.x/r.y, 1.) * 3.;
        float v = n(p) + .5*n(p*1.9+3.1);
        float g1 = smoothstep(.9, -.6, length(uv - vec2(.18 + .06*sin(t*.11), .95)));
        float g2 = smoothstep(.95, -.5, length(uv - vec2(.88, .78 + .05*cos(t*.13))));
        float lines = smoothstep(.035, 0., abs(fract(v*1.4)-.5)-.47) * .10;
        vec3 col = bg + a*g1*.30 + b*g2*.22 + mix(a,b,uv.x)*lines*(1.-uv.y*.6);
        gl_FragColor = vec4(col, 1.);
      }`;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      setFailed(true);
      return;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const hex = (h: string) => {
      const n = parseInt(h.replace('#', '').slice(0, 6), 16);
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] as const;
    };
    gl.uniform3f(gl.getUniformLocation(prog, 'a'), ...hex(accent));
    gl.uniform3f(gl.getUniformLocation(prog, 'b'), ...hex(accent2));
    gl.uniform3f(gl.getUniformLocation(prog, 'bg'), ...hex(bg));
    const uR = gl.getUniformLocation(prog, 'r');
    const uT = gl.getUniformLocation(prog, 't');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.anim === 'off';
    let raf = 0;
    let lastFrame = 0;
    const start = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now - lastFrame < 33) return; // ~30 fps es suficiente para un fondo
      lastFrame = now;
      const dpr = Math.min(window.devicePixelRatio, 1.5) * 0.6; // resolución reducida: el desenfoque es intencional
      const w = Math.floor(innerWidth * dpr);
      const h = Math.floor(innerHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      gl.uniform2f(uR, w, h);
      gl.uniform1f(uT, reduce ? 12 : (now - start) / 1000);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (reduce) cancelAnimationFrame(raf);
    };
    const vis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(frame);
    };
    document.addEventListener('visibilitychange', vis);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', vis);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, [accent, accent2, bg]);
  if (failed) return <div className="bg-fallback" />;
  return <canvas ref={ref} className="bg" aria-hidden="true" />;
}

export default function NewTab() {
  const [settings, update] = useSettings();
  const [q, setQ] = useState('');
  const [top, setTop] = useState<HistoryEntry[]>([]);
  const [engines, setEngines] = useState<SearchEngineDef[]>([]);
  const [now, setNow] = useState(new Date());
  const [colors, setColors] = useState<{ a: string; b: string; bg: string } | null>(null);

  useEffect(() => {
    void api.invoke<HistoryEntry[]>('history:topSites', 8).then(setTop).catch(() => undefined);
    void api.invoke<SearchEngineDef[]>('engines:list').then(setEngines);
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!settings) return;
    requestAnimationFrame(() => {
      const cs = getComputedStyle(document.documentElement);
      setColors({ a: cs.getPropertyValue('--accent').trim(), b: cs.getPropertyValue('--accent-2').trim(), bg: cs.getPropertyValue('--bg').trim() });
    });
  }, [settings]);

  const engine = engines.find((e) => e.id === settings?.searchEngine);
  const go = (input: string) => input.trim() && void api.invoke('tab:navigate', null, input.trim());
  const hour = now.getHours();
  const greeting = hour < 6 ? 'Buenas noches' : hour < 13 ? 'Buenos días' : hour < 20 ? 'Buenas tardes' : 'Buenas noches';

  return (
    <div className="newtab">
      {settings?.newTabBackground ? (
        <div className="bg-img" style={{ backgroundImage: `url("${settings.newTabBackground.replace(/"/g, '')}")` }} />
      ) : settings?.webglBackground && colors ? (
        <WebGLBackground accent={colors.a} accent2={colors.b} bg={colors.bg} />
      ) : (
        <div className="bg-fallback" />
      )}
      <div className="inner">
        <div style={{ textAlign: 'center' }}>
          <div className="clock">{now.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}</div>
          <div className="muted" style={{ marginTop: 8 }}>{greeting} · {now.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
        </div>
        <form className="newtab-search glass" onSubmit={(e) => { e.preventDefault(); go(q); }}>
          <Search size={20} className="muted" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Busca con ${engine?.name ?? '…'} o escribe una dirección`} aria-label="Buscar o escribir dirección" />
          <select className="engine-select" value={settings?.searchEngine ?? ''} onChange={(e) => void update({ searchEngine: e.target.value })} aria-label="Motor de búsqueda">
            {engines.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </form>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button className="btn glass" onClick={() => void api.invoke('internal:open', 'research', q ? `?q=${encodeURIComponent(q)}` : '')}><Telescope size={14} />Investigación profunda</button>
          <button className="btn glass" onClick={() => void api.invoke('internal:open', 'control')}><Gauge size={14} />Centro de control</button>
          <button className="btn glass" onClick={() => void api.invoke('internal:open', 'history')}><Clock size={14} />Historial</button>
          <button className="btn glass" onClick={() => void api.invoke('internal:open', 'settings')}><SettingsIcon size={14} />Personalizar</button>
        </div>
        {top.length > 0 && (
          <div className="tiles">
            {top.map((h) => {
              const host = hostLabel(h.url);
              return (
                <a key={h.id} className="tile glass" href={h.url} onClick={(e) => { e.preventDefault(); go(h.url); }} title={h.title}>
                  <span className="tile-icon" style={{ color: colorFor(host) }}>{host[0]?.toUpperCase()}</span>
                  <span className="tile-name">{h.title || host}</span>
                </a>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
