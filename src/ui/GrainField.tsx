import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Living grain field for the popup hero: domain-warped noise drawn as contour ribbons, stippled with film
 * grain, drifting slowly and bending toward the pointer. WebGL1, a single quad, no textures.
 *  - prefers-reduced-motion: one still frame.
 *  - `calm` (ThaiGuard switched off): slows to a near-stop and dims.
 *  - no WebGL: renders `fallback` (the static SVG grain).
 */

const VERT = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

const FRAG = `
precision highp float;
uniform vec2 r;      // canvas size, px
uniform float t;     // seconds (already scaled by speed)
uniform vec2 m;      // pointer 0..1, eased
uniform float dpr;
uniform float seed;  // per-frame grain seed

float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),u.x),u.y);
}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*noise(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}

void main(){
  vec2 uv=gl_FragCoord.xy/r.y;
  vec2 p=uv*vec2(1.5,2.2);
  float s=t*.045;
  vec2 q=vec2(fbm(p+vec2(0.,s)),fbm(p+vec2(5.2,1.3)-s));
  vec2 pull=(m-vec2(.5))*vec2(r.x/r.y,1.);
  vec2 w=p+1.9*q+pull*.55*exp(-2.5*length(uv-m*vec2(r.x/r.y,1.)));
  float f=fbm(w+vec2(s*1.4,-s*.8));
  float d=abs(fract(f*7.)-.5);                 // 0 at the middle of each contour ribbon
  float ribbon=1.-smoothstep(.02,.18,d);
  ribbon*=smoothstep(.12,.42,f);                 // leave the low valleys empty, for air
  // Keep the copy readable: sparse behind the text (bottom-left), richest at the top-right.
  vec2 n=gl_FragCoord.xy/r;
  float room=.06+.95*smoothstep(.3,.9,n.y)+.65*smoothstep(.4,1.,n.x)*smoothstep(.2,.45,n.y);
  room*=1.-.85*smoothstep(.8,.92,n.y)*smoothstep(.62,.8,n.x);  // clear patch behind the on/off switch
  room=clamp(room,0.,1.);
  vec2 cell=floor(gl_FragCoord.xy/max(1.,dpr*.85));
  float g=hash(cell+seed);
  float on=step(g,ribbon*room*.92);
  gl_FragColor=vec4(vec3(on),1.);
}`;

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader');
  return sh;
}

export function GrainField({ calm = false, fallback }: { calm?: boolean; fallback: ReactNode }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const calmRef = useRef(calm);
  const [failed, setFailed] = useState(false);
  calmRef.current = calm;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: true });
    if (!gl) {
      setFailed(true);
      return;
    }
    let prog: WebGLProgram;
    try {
      prog = gl.createProgram()!;
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
    } catch {
      setFailed(true);
      return;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    const uR = u('r'), uT = u('t'), uM = u('m'), uD = u('dpr'), uS = u('seed');

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      const { width, height } = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // Pointer: eased toward the target so the ribbons lean rather than jump.
    const target = { x: 0.72, y: 0.62 };
    const pos = { ...target };
    const host = canvas.parentElement ?? canvas;
    const onMove = (e: PointerEvent) => {
      const b = canvas.getBoundingClientRect();
      target.x = (e.clientX - b.left) / b.width;
      target.y = 1 - (e.clientY - b.top) / b.height;
    };
    const onLeave = () => Object.assign(target, { x: 0.72, y: 0.62 });
    host.addEventListener('pointermove', onMove);
    host.addEventListener('pointerleave', onLeave);

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let time = 7.3; // start mid-flow so the first frame is already composed
    let last = performance.now();
    let speed = calmRef.current ? 0.08 : 1;
    let frame = 0;
    let raf = 0;
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      speed += ((calmRef.current ? 0.08 : 1) - speed) * 0.04;
      time += dt * speed;
      pos.x += (target.x - pos.x) * 0.06;
      pos.y += (target.y - pos.y) * 0.06;
      gl.uniform2f(uR, canvas.width, canvas.height);
      gl.uniform1f(uT, time);
      gl.uniform2f(uM, pos.x, pos.y);
      gl.uniform1f(uD, dpr);
      gl.uniform1f(uS, still ? 0 : (frame++ % 24) * 7.13); // grain shimmers at ~12 fps-like steps
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!still) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, []);

  if (failed) return <>{fallback}</>;
  return <canvas ref={ref} className="grain" aria-hidden="true" />;
}

/** Counts up to `value` on first show (and eases between later changes). */
export function useCountUp(value: number, ms = 900): number {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(value);
      from.current = value;
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / ms);
      const e = 1 - (1 - k) ** 3;
      const v = Math.round(a + (value - a) * e);
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}
