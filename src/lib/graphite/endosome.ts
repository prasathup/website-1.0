/**
 * Draws the graphite endosome. One WebGL2 shader for every browser, sized in CSS
 * pixels, so the line looks the same at any display scaling. The motion comes from
 * motion.ts; the shader only turns shapes into pencil.
 */
import { innerScroller } from '../endosome-lens-scroll';
import { ovalGeometry } from '../oval';
import type { Geometry, Size } from '../oval';
import { EndosomeMotion, RING } from './motion';
import type { Frame } from './motion';

const SECTIONS = 6;
/** Beyond this many pixels the canvas is drawn a little softer instead of slower. */
const MAX_PIXELS = 5_000_000;

const VERTEX = `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform float uDpr;          // canvas pixels per CSS pixel
uniform vec2 uCentre;        // CSS px, y up
uniform float uUnit;         // CSS px per unit
uniform vec2 uSpread;
uniform vec4 uVesicle[3];    // at.xy, radius, tint
uniform vec4 uShape[3];      // strain.xy, gap, blend
uniform vec3 uPore[2];       // at.xy, half-width
uniform vec4 uRoot;          // tubule: starts at xy, grows along zw
uniform vec3 uSpill;         // how far each colour has lost its vesicle
uniform vec4 uTube;          // stump end, tail start, head, width
uniform vec4 uWaist;         // position, pinch, sway, blend
uniform vec3 uWave;          // time, size of the wave along the tubule, 1 when it is loose
uniform vec4 uPigment[2];    // at.xy, reach, strength
uniform vec3 uInk;
uniform vec3 uTint[3];
uniform vec4 uWeight;        // line, shading, colour, second stroke
uniform float uReveal;
uniform sampler2D uRing;
out vec4 outColor;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float smin(float a, float b, float k) {
  if (k < 0.002) return min(a, b);
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
// A soft drop: a circle whose radius is a little longer one way and shorter the other.
float drop(vec2 p, vec4 v, vec2 strain) {
  vec2 q = p - v.xy;
  float l = max(length(q), 1e-4);
  return l - v.z * (1.0 + dot(strain, vec2(q.x * q.x - q.y * q.y, 2.0 * q.x * q.y)) / (l * l));
}
// A piece of the tubule. It beads slightly along its length, as thin membrane tubes do under tension.
float tube(vec2 q, float from, float to) {
  float a = clamp(q.x, from, max(from, to));
  float w = uTube.w * (1.0 + 0.07 * sin(a * 30.0 - uWave.x * 2.6));
  float n = (a - uWaist.x) / 0.055;
  w *= 1.0 - uWaist.y * exp(-n * n);
  return length(vec2(q.x - a, q.y)) - w;
}
// How the hand holds the pencil at a place on an outline: pressure, wandering, and the second stroke.
// The hand wanders freely, but the pressure hardly changes: strong changes read as patches, not as drawing.
struct Hand { float press; float shift; float offset; float comes; };
Hand handAt(vec2 s) {
  return Hand(
    0.5 + 0.75 * (noise(s * 2.3 + 3.0) - 0.5) + 0.3 * (noise(s * 7.5 + 40.0) - 0.5),
    (noise(s * 7.0) - 0.5) * 1.2 + (noise(s * 2.6 + 23.0) - 0.5) * 2.2,
    1.4 + 7.0 * (noise(s * 1.7 + 31.0) - 0.3),
    0.3 + 0.7 * smoothstep(0.35, 0.7, noise(s * 1.6 + 11.0)));
}
float ringAt(float angle) {
  float x = fract(angle / 6.2831853) * ${RING}.0;
  int i = int(x);
  float a = texelFetch(uRing, ivec2(i % ${RING}, 0), 0).r;
  float b = texelFetch(uRing, ivec2((i + 1) % ${RING}, 0), 0).r;
  return mix(a, b, fract(x));
}

void main() {
  vec2 css = gl_FragCoord.xy / uDpr;
  vec2 p = (css - uCentre) / uUnit;

  float body = smin(length(p - uSpread) - 0.95, length(p + uSpread) - 0.95, 0.6);
  float v0 = drop(p, uVesicle[0], uShape[0].xy);
  float v1 = drop(p, uVesicle[1], uShape[1].xy);
  float v2 = uVesicle[2].z > 0.0 ? drop(p, uVesicle[2], uShape[2].xy) : 9.0;
  // The tubule in its own frame: x outwards from the membrane, y across, swaying in the middle.
  vec2 q = vec2(dot(p - uRoot.xy, uRoot.zw), dot(p - uRoot.xy, vec2(-uRoot.w, uRoot.z)));
  float stump = 9.0;
  if (uTube.w > 0.001 && abs(q.y) < 0.4 && q.x > -0.4) {
    float bend = sin(3.1416 * clamp(q.x / max(uTube.z, 0.05), 0.0, 1.0));
    float held = bend * (uWaist.z + uWave.y * sin(q.x * 15.0 - uWave.x * 3.4));
    // Loose, it swims: a slow wave runs from its tip to its tail.
    float swim = 0.03 * (sin((q.x - uTube.z) * 8.0 + uWave.x * 1.9) - sin(uWave.x * 1.9));
    q.y -= mix(held, swim, uWave.z);
    stump = tube(q, -0.12, uTube.x);
    v2 = smin(v2, tube(q, uTube.y, uTube.z), 0.07);
  }
  float nearest = min(min(v0, v1), min(v2, stump));

  // Most of the screen is blank paper: leave before any of the costly work.
  bool colour = (uPigment[0].w > 0.004 && distance(p, uPigment[0].xy) < uPigment[0].z * 2.2) ||
                (uPigment[1].w > 0.004 && distance(p, uPigment[1].xy) < uPigment[1].z * 2.2);
  // A wide join swells the outline, so look a little further out then.
  float reach = 0.14 + 0.4 * max(uShape[0].w, uShape[1].w);
  if (min(body, nearest) > reach || (body < -0.45 && nearest > reach && !colour)) { outColor = vec4(0.0); return; }

  float angle = atan(p.y, p.x);
  body -= ringAt(angle);
  // Touching is not yet fusing: the vesicle flattens against the membrane instead of sinking in.
  v0 = -smin(-v0, body - uShape[0].z, 0.03);
  v1 = -smin(-v1, body - uShape[1].z, 0.018);
  float d = body;
  if (uPore[0].z > 0.0) d = smin(d, distance(p, uPore[0].xy) - uPore[0].z, uShape[0].w);
  if (uPore[1].z > 0.0) d = smin(d, distance(p, uPore[1].xy) - uPore[1].z, uShape[1].w);
  d = smin(d, v0, uShape[0].w);
  d = smin(d, v1, uShape[1].w);
  d = smin(d, stump, uWaist.w);
  d = smin(d, v2, uShape[2].w);
  float px = d * uUnit;
  // Where two outlines melt together the distance flattens, and the line would swell into a dark spot there.
  float fromLine = px / clamp(length(vec2(dFdx(d), dFdy(d))) * uUnit * uDpr, 0.3, 1.0);

  // Paper: grain that breaks the line, and slanted strokes for shading. Both stay on the sheet.
  float grain = noise(css * 1.35) * 0.6 + noise(css * 2.7 + 17.0) * 0.4;
  float tooth = clamp((grain - 0.46) * 3.2, 0.0, 1.0);
  float across = dot(css, vec2(0.894, -0.447)), along = dot(css, vec2(0.447, 0.894));
  // Soft pencil strokes, few and of uneven width, with bare paper between them.
  float slant = noise(vec2(across * 0.34, along * 0.022)) * 0.7 + noise(vec2(across * 0.15 + 9.0, along * 0.012)) * 0.3;
  float hatch = smoothstep(0.5, 0.92, slant) * (1.0 - 0.3 * tooth);
  // Colour is rubbed in with a finger, so the strokes hardly show in it.
  float rubbed = 0.37 + 0.06 * hatch;

  // The line is drawn by hand: it wanders and is never quite one width. The changes belong to
  // each outline, so they travel with a moving vesicle instead of sliding through it.
  float small = min(v0, min(v1, v2));
  vec2 at = v0 == small ? uVesicle[0].xy : v1 == small ? uVesicle[1].xy : uVesicle[2].xy;
  float loop = smoothstep(-0.03, 0.03, body - small);
  Hand h = handAt(p);
  if (loop > 0.0) { // finer steps on a small loop, or it would be one pressure all round
    Hand o = handAt((p - at) * 2.4 + 60.0);
    h = Hand(mix(h.press, o.press, loop), mix(h.shift, o.shift, loop), mix(h.offset, o.offset, loop), mix(h.comes, o.comes, loop));
  }
  float press = h.press;
  float edge = (noise(css * 0.8 + 5.0) - 0.5) * 0.55; // the lead crumbles, so the edge is not clean
  float width = 0.42 + 0.5 * press + edge * 0.7;
  float aa = 0.55;
  float core = 1.0 - smoothstep(width - aa, width + aa, abs(fromLine + h.shift));
  // A second, thinner stroke beside it: stronger here, fainter there, but never quite gone.
  float loose = (1.0 - smoothstep(0.25, 1.05, abs(fromLine + h.offset))) * h.comes * uWeight.w;
  float soft = exp(-fromLine * fromLine / 11.0) * 0.11;
  float line = max(core * (0.55 + 0.4 * press), loose);
  line = (line + soft * (1.0 - line)) * (1.0 - 0.5 * tooth);

  // Someone drawing it: the pencil goes round once, starting at the upper left.
  float turn = fract((2.3 - angle) / 6.2831853);
  float drawn = smoothstep(0.0, 0.05, uReveal * 1.06 - turn);
  line *= drawn;

  // Shading under the membrane, stronger on the side away from the light.
  float inside = 1.0 - smoothstep(-2.0, 0.5, px);
  float away = 0.4 + 0.6 * smoothstep(-1.0, 1.0, dot(normalize(p + 1e-4), vec2(0.6, -0.8)));
  // Only the endosome is shaded; vesicles are too small to carry strokes.
  float own = 1.0 - smoothstep(-0.03, 0.03, body);
  float rim = inside * exp(min(px, 0.0) / 32.0) * away * hatch * mix(0.15, 1.0, own) * smoothstep(0.7, 1.0, uReveal);

  // Colour: first inside the vesicles, then released into the endosome.
  vec3 tint = vec3(0.0);
  float amount = 0.0;
  float full[3] = float[3](v0, v1, v2);
  for (int i = 0; i < 3; i++) {
    // Once the pore is open the colour has no edge of its own any more.
    float r = distance(p, uVesicle[i].xy) / max(uVesicle[i].z * (1.0 + 0.9 * uSpill[i]), 1e-3);
    // A breath of colour, strongest in the middle and gone before it reaches the membrane.
    float thick = i < 2 ? uVesicle[i].z : max(uTube.w, 0.02) * 1.3;
    float held = smoothstep(0.0, 1.0, -full[i] / thick) * 0.42;
    float a = mix(held, inside * exp(-r * r * 1.3) * 0.5, smoothstep(0.0, 0.25, uSpill[i])) * uVesicle[i].w;
    tint += uTint[i] * a; amount += a;
  }
  for (int i = 0; i < 2; i++) {
    float r = distance(p, uPigment[i].xy) / max(uPigment[i].z, 1e-3);
    float a = exp(-r * r * 1.6) * uPigment[i].w * inside * rubbed * 0.75;
    tint += uTint[i] * a; amount += a;
  }
  tint /= max(amount, 1e-4);
  amount = min(amount, 1.0) * uWeight.z;

  float ink = clamp(line * uWeight.x + rim * uWeight.y * (1.0 - line), 0.0, 1.0);
  float alpha = ink + amount * (1.0 - ink);
  outColor = vec4(uInk * ink + tint * amount * (1.0 - ink), alpha);
}`;

const isPhone = () => /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

type RGB = [number, number, number];

/** Reads any CSS colour, including variables, as numbers. */
function readColor(name: string): RGB {
  const probe = document.createElement('span');
  probe.style.color = `var(${name})`;
  document.body.append(probe);
  const parts = getComputedStyle(probe).color.match(/[\d.]+/g) ?? ['128', '128', '128'];
  probe.remove();
  return [Number(parts[0]) / 255, Number(parts[1]) / 255, Number(parts[2]) / 255];
}

export class GraphiteEndosome {
  private gl: WebGL2RenderingContext;
  private at: Record<string, WebGLUniformLocation | null> = {};
  private motion: EndosomeMotion;
  private geometry: Geometry = { unit: 300, spread: { x: 0.37, y: 0 } };
  private view: Size = { width: 1, height: 1 };
  private centre: [number, number] = [0, 0];
  private dpr = 1;
  private target = 0;
  private raf = 0;
  private last = 0;
  private drawnAt = 0;
  private lively = true;
  private reveal = 1;
  private still = window.matchMedia('(prefers-reduced-motion: reduce)');
  private stop = new AbortController();
  private bubble: HTMLElement | null = document.querySelector('.wave-bubble-container');
  private scroller: HTMLElement | null = document.querySelector('.content-wrapper');
  private watch: ResizeObserver;
  private themeWatch: MutationObserver;

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true });
    if (!gl) throw new Error('WebGL2 not available');
    this.gl = gl;
    this.build();
    this.readScroll();
    this.motion = new EndosomeMotion(this.target);
    if (document.documentElement.dataset['intro'] === 'hold') this.reveal = 0;

    const signal = this.stop.signal;
    const passive = { passive: true, signal };
    const onScroll = () => { this.readScroll(); this.wake(); };
    const onResize = () => { this.measure(); this.readScroll(); this.wake(); };
    window.addEventListener('scroll', onScroll, passive);
    this.scroller?.addEventListener('scroll', onScroll, passive);
    window.addEventListener('resize', onResize, passive);
    window.visualViewport?.addEventListener('resize', onResize, passive);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(this.raf); }, { signal });
    canvas.addEventListener('webglcontextrestored', () => { this.build(); this.measure(); this.readTheme(); this.start(); }, { signal });
    this.watch = new ResizeObserver(onResize);
    if (this.bubble) this.watch.observe(this.bubble);
    this.themeWatch = new MutationObserver(() => { this.readTheme(); this.wake(); });
    this.themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-look', 'data-intro'] });

    this.measure();
    this.motion.settle(this.target);
    this.readTheme();
    this.start();
  }

  private build(): void {
    const { gl } = this;
    const shader = (type: number, source: string) => {
      const s = gl.createShader(type);
      if (!s) throw new Error('No shader');
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'Shader failed');
      return s;
    };
    const program = gl.createProgram();
    if (!program) throw new Error('No program');
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program) ?? 'Link failed');
    gl.useProgram(program);
    for (const name of ['uDpr', 'uCentre', 'uUnit', 'uSpread', 'uVesicle', 'uShape', 'uPore', 'uRoot', 'uSpill', 'uTube', 'uWaist', 'uWave', 'uPigment', 'uInk', 'uTint', 'uWeight', 'uReveal', 'uRing']) {
      this.at[name] = gl.getUniformLocation(program, name);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.disable(gl.BLEND);
  }

  private measure(): void {
    const box = this.canvas.getBoundingClientRect();
    const width = box.width || window.innerWidth;
    const height = box.height || window.innerHeight;
    this.view = { width, height };
    this.dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (width * height)));
    const w = Math.round(width * this.dpr);
    const h = Math.round(height * this.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
    const bubble = this.bubble?.getBoundingClientRect();
    const phone = isPhone();
    const size = bubble && bubble.width > 0 ? bubble : { width: 800, height: 700, left: (width - 800) / 2, top: (height - 700) / 2 };
    this.centre = [size.left + size.width / 2 - box.left, size.top + size.height / 2 - box.top];
    this.geometry = ovalGeometry(size, this.view, phone);
    this.motion.setGeometry(this.geometry, this.view, this.centre, phone);
    const { gl } = this;
    gl.uniform1f(this.at['uDpr']!, this.dpr);
    gl.uniform2f(this.at['uCentre']!, this.centre[0], height - this.centre[1]);
    gl.uniform1f(this.at['uUnit']!, this.geometry.unit);
    gl.uniform2f(this.at['uSpread']!, this.geometry.spread.x, this.geometry.spread.y);
  }

  private readTheme(): void {
    const { gl } = this;
    const dark = document.documentElement.classList.contains('dark');
    gl.uniform3fv(this.at['uInk']!, readColor('--pencil'));
    gl.uniform3fv(this.at['uTint']!, [...readColor('--rainbow-bio'), ...readColor('--rainbow-journey'), ...readColor('--rainbow-notes')]);
    // Line, shading, colour, second stroke. On dark paper the pencil is much quieter.
    if (dark) gl.uniform4f(this.at['uWeight']!, 0.4, 0.13, 0.5, 0.3);
    else gl.uniform4f(this.at['uWeight']!, 0.78, 0.2, 0.55, 0.62);
  }

  private readScroll(): void {
    const inner = innerScroller();
    const top = inner ? inner.scrollTop : window.scrollY;
    const step = inner ? inner.clientHeight : window.innerHeight;
    const page = inner ? inner.scrollHeight : document.documentElement.scrollHeight;
    const most = Math.max(1, page - step, step * (SECTIONS - 1) * 0.9);
    this.target = Math.max(0, Math.min(1, top / most));
  }

  private wake(): void {
    this.lively = true;
  }

  private start(): void {
    cancelAnimationFrame(this.raf);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    this.raf = requestAnimationFrame(this.tick);
    // At rest only the slow breathing is left, and every second frame is enough for that.
    if (!this.lively && now - this.drawnAt < 30) return;
    const elapsed = Math.max(0, (now - this.last) / 1000);
    this.last = now;
    this.drawnAt = now;

    const intro = document.documentElement.dataset['intro'];
    if (intro === 'hold') {
      this.reveal = 0;
    } else if (this.reveal < 1) {
      this.reveal = this.still.matches ? 1 : Math.min(1, this.reveal + elapsed / 1.7);
    }

    if (this.still.matches) this.motion.settle(this.target);
    const frame = this.motion.step(this.target, this.still.matches ? 0 : elapsed);
    this.lively = frame.lively || this.reveal < 1;
    this.draw(frame);
  };

  private draw(frame: Frame): void {
    const { gl } = this;
    if (gl.isContextLost()) return;
    const { vesicles, tubule } = frame;
    gl.uniform4fv(this.at['uVesicle']!, vesicles.flatMap((v) => [...v.at, v.radius, v.tint]));
    gl.uniform4fv(this.at['uShape']!, vesicles.flatMap((v) => [...v.strain, v.gap, v.blend]));
    gl.uniform3fv(this.at['uPore']!, vesicles.slice(0, 2).flatMap((v) => [...v.poreAt, v.pore]));
    gl.uniform4fv(this.at['uRoot']!, [...frame.root.at, ...frame.root.out]);
    gl.uniform3fv(this.at['uSpill']!, vesicles.map((v) => v.spill));
    gl.uniform4f(this.at['uTube']!, tubule.stump, tubule.tail, tubule.head, tubule.width);
    gl.uniform4f(this.at['uWaist']!, tubule.waist, tubule.pinch, tubule.sway, tubule.blend);
    gl.uniform3f(this.at['uWave']!, frame.time, tubule.wave, tubule.loose);
    gl.uniform4fv(this.at['uPigment']!, frame.pigments.flatMap((q) => [...q.at, q.reach, q.strength]));
    // Ease the pencil in and out of its one turn around the membrane.
    const t = this.reveal;
    gl.uniform1f(this.at['uReveal']!, t * t * (3 - 2 * t));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, RING, 1, 0, gl.RED, gl.FLOAT, frame.ring);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.stop.abort();
    this.watch.disconnect();
    this.themeWatch.disconnect();
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
