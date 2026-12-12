import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Hero: a solid white headline over a faint drifting dust field (WebGL), sparse behind the copy on the
 * left and richer to the right, leaning toward the pointer. The headline is ordinary DOM text, so its
 * animations (the redacted word) are plain CSS and stay perfectly smooth. Without WebGL the field is
 * simply absent; with prefers-reduced-motion it is a single still frame.
 */

const VERT = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

const FRAG = `
precision highp float;
uniform vec2 r;
uniform float t;
uniform vec2 m;
uniform float dpr;
uniform float seed;

float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),u.x),u.y);
}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*noise(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}

void main(){
  vec2 uv=gl_FragCoord.xy/r.y;
  vec2 p=uv*vec2(1.6,2.4);
  float s=t*.05;
  vec2 q=vec2(fbm(p+vec2(0.,s)),fbm(p+vec2(5.2,1.3)-s));
  vec2 pull=(m-vec2(.5))*vec2(r.x/r.y,1.);
  vec2 w=p+1.9*q+pull*.7*exp(-2.2*length(uv-m*vec2(r.x/r.y,1.)));
  float f=fbm(w+vec2(s*1.4,-s*.8));
  float d=abs(fract(f*7.)-.5);
  float ribbon=1.-smoothstep(.02,.2,d);
  vec2 n=gl_FragCoord.xy/r;
  vec2 cell=floor(gl_FragCoord.xy/max(1.,dpr*.8));
  float g=hash(cell+seed);
  // Sparse on the left where the copy sits, richer to the right.
  float dust=step(g,ribbon*smoothstep(.12,.42,f)*(.015+.24*smoothstep(.5,1.,n.x)));
  gl_FragColor=vec4(vec3(dust*.7),1.);
}`;

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader');
  return sh;
}

export function HeroType({ title, before, after }: { title: ReactNode; before?: ReactNode; after?: ReactNode }) {
  const host = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = canvas.current!;
    const h = host.current!;
    const ctx = c.getContext('webgl', { antialias: false, alpha: false });
    if (!ctx) return;
    let prog: WebGLProgram;
    try {
      prog = ctx.createProgram()!;
      ctx.attachShader(prog, compile(ctx, ctx.VERTEX_SHADER, VERT));
      ctx.attachShader(prog, compile(ctx, ctx.FRAGMENT_SHADER, FRAG));
      ctx.linkProgram(prog);
      if (!ctx.getProgramParameter(prog, ctx.LINK_STATUS)) throw new Error('link');
    } catch {
      return;
    }
    ctx.useProgram(prog);
    const buf = ctx.createBuffer();
    ctx.bindBuffer(ctx.ARRAY_BUFFER, buf);
    ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), ctx.STATIC_DRAW);
    const loc = ctx.getAttribLocation(prog, 'a');
    ctx.enableVertexAttribArray(loc);
    ctx.vertexAttribPointer(loc, 2, ctx.FLOAT, false, 0, 0);
    const u = (n: string) => ctx.getUniformLocation(prog, n);
    const uR = u('r'), uT = u('t'), uM = u('m'), uD = u('dpr'), uS = u('seed');

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = () => {
      const b = h.getBoundingClientRect();
      c.width = Math.max(1, Math.round(b.width * dpr));
      c.height = Math.max(1, Math.round(b.height * dpr));
      ctx.viewport(0, 0, c.width, c.height);
    };
    const ro = new ResizeObserver(size);
    ro.observe(h);
    size();

    const target = { x: 0.62, y: 0.55 };
    const pos = { ...target };
    const onMove = (e: PointerEvent) => {
      const b = c.getBoundingClientRect();
      target.x = (e.clientX - b.left) / b.width;
      target.y = 1 - (e.clientY - b.top) / b.height;
    };
    const onLeave = () => Object.assign(target, { x: 0.62, y: 0.55 });
    h.addEventListener('pointermove', onMove);
    h.addEventListener('pointerleave', onLeave);

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let time = 9.1;
    let last = performance.now();
    let frame = 0;
    let raf = 0;
    let visible = true;
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      time += dt;
      pos.x += (target.x - pos.x) * 0.07;
      pos.y += (target.y - pos.y) * 0.07;
      ctx.uniform2f(uR, c.width, c.height);
      ctx.uniform1f(uT, time);
      ctx.uniform2f(uM, pos.x, pos.y);
      ctx.uniform1f(uD, dpr);
      ctx.uniform1f(uS, still ? 0 : (frame++ % 24) * 7.13);
      ctx.drawArrays(ctx.TRIANGLES, 0, 3);
      if (!still && visible) raf = requestAnimationFrame(draw);
    };
    // Pause off-screen: no work while the visitor reads further down.
    const io = new IntersectionObserver(([e]) => {
      const was = visible;
      visible = !!e?.isIntersecting;
      if (visible && !was && !still) {
        last = performance.now();
        raf = requestAnimationFrame(draw);
      }
    });
    io.observe(h);
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      h.removeEventListener('pointermove', onMove);
      h.removeEventListener('pointerleave', onLeave);
      ctx.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, []);

  return (
    <section id="top" ref={host} className="hero ht">
      <canvas ref={canvas} className="ht-canvas" aria-hidden="true" />
      <div className="wrap hero-in">
        {before}
        <h1 className="ht-title">{title}</h1>
        {after}
      </div>
    </section>
  );
}
