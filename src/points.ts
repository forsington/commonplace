/** The words as points of light, drawn in one call with WebGL2. */
import { LEAST, STEPS } from './crowd';
import { BAND } from './emphasis';
import { NoWebGL2 } from './failure';

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec2 pos;
layout(location=1) in float rarity;
layout(location=2) in uint flags;
layout(location=3) in uint crowd;
uniform vec2 centre;
uniform vec2 halfScreen;
uniform float k, dial, dpr, zoom, gain, front, sky;
out vec3 colour;
out float radius, reach, glow;

const vec3 TINT[5] = vec3[5](
  vec3(1.00, 0.85, 0.64),   // noun: warm white
  vec3(0.36, 0.64, 1.00),   // verb: blue
  vec3(1.00, 0.50, 0.24),   // adjective: orange
  vec3(0.34, 0.92, 0.66),   // adverb: green
  vec3(0.80, 0.56, 1.00)    // the small words: violet
);

void main() {
  vec2 p = (pos - centre) * k;
  gl_Position = vec4(p.x / halfScreen.x, -p.y / halfScreen.y, 0.0, 1.0);
  float t = (rarity - dial) / ${BAND.toFixed(3)};
  float lit = exp(-t * t);
  float near = smoothstep(0.0, 1.0, zoom);
  // Every word the light has reached shines by itself, a common one as a star and a rare one as dust. The band shines over them.
  float reached = smoothstep(front + 0.01, front - 0.03, rarity) * mix(1.0, sky, smoothstep(0.0, 0.1, abs(rarity - dial)));
  float star = 1.0 - smoothstep(0.02, 0.4, rarity);
  star *= star;
  // While only the core is lit, its few words shine larger.
  float few = star * reached * (1.0 - smoothstep(0.09, 0.45, front));
  float size = 1.8 * few + mix(1.0 + 1.9 * star * star * reached, 2.0, near) + lit * gain * mix(1.35, 2.6, near);
  float ground = mix(0.012, mix(0.3, 0.75, star), reached);
  float a = mix(ground, 0.2, near) + lit * mix(0.75, 0.95, near) * mix(gain, 1.0, near * 0.7);
  // On a small screen the same words share fewer pixels, so each gives less light.
  float small = clamp(pow(k / 900.0, 1.5), 0.3, 1.0);
  // Where common words crowd, their lights would add up to a white patch: there each is smaller and weaker.
  float full = exp2(float(crowd) / ${STEPS}.0) * ${LEAST}.0 * size * size / (k * k) * small;
  float room = 1.0 / (1.0 + 1.6 * max(0.0, full - 0.6));
  size *= mix(0.5, 1.0, room);
  // Past full light a point would lose its colour and turn white.
  a = min(a, 1.0) * small * mix(mix(0.6, 0.14, small), 1.0, room);
  radius = size * dpr * 0.5;
  // Below one device pixel, dim the point instead of shrinking it.
  if (radius < 0.6) { a *= radius / 0.6; radius = 0.6; }
  // The brightest have a soft glow around them.
  glow = max(star * reached, lit * min(gain, 1.0) * 0.5) * (1.0 - near) * room;
  reach = glow > 0.1 ? (5.0 + 17.0 * glow + 12.0 * few) * dpr : radius + 1.0;
  gl_PointSize = reach * 2.0;
  colour = TINT[min(int(flags & 7u), 4)] * a;
}`;

const FRAG = `#version 300 es
precision mediump float;
in vec3 colour;
in float radius, reach, glow;
out vec4 frag;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0 * reach;
  float halo = max(0.0, 1.0 - d / reach);
  frag = vec4(colour * (clamp(radius + 0.5 - d, 0.0, 1.0) + 0.075 * halo * halo * halo * step(0.1, glow)), 0.0);
}`;

export class Points {
  private gl: WebGL2RenderingContext;
  private prog!: WebGLProgram;
  private vao!: WebGLVertexArrayObject;
  private u: Record<string, WebGLUniformLocation | null> = {};

  constructor(
    readonly canvas: HTMLCanvasElement,
    private data: ArrayBuffer,
    private n: number,
    private paper: [number, number, number],
  ) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new NoWebGL2('This browser has no WebGL2.');
    this.gl = gl;
    this.setup();
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => {
      this.setup();
      canvas.dispatchEvent(new Event('redraw'));
    });
  }

  private setup() {
    const gl = this.gl;
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    this.prog = gl.createProgram()!;
    gl.attachShader(this.prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(this.prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(this.prog);
    for (const name of ['centre', 'halfScreen', 'k', 'dial', 'dpr', 'zoom', 'gain', 'front', 'sky']) this.u[name] = gl.getUniformLocation(this.prog, name);
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.UNSIGNED_SHORT, true, 8, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.UNSIGNED_BYTE, true, 8, 4);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribIPointer(2, 1, gl.UNSIGNED_BYTE, 8, 5);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribIPointer(3, 1, gl.UNSIGNED_BYTE, 8, 6);
  }

  draw(view: { x: number; y: number; k: number; width: number; height: number }, dial: number, dpr: number, zoom: number, gain: number, front: number, sky: number) {
    const gl = this.gl;
    const w = Math.round(view.width * dpr);
    const h = Math.round(view.height * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clearColor(...this.paper, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.uniform2f(this.u.centre, view.x, view.y);
    gl.uniform2f(this.u.halfScreen, view.width / 2, view.height / 2);
    gl.uniform1f(this.u.k, view.k);
    gl.uniform1f(this.u.dial, dial);
    gl.uniform1f(this.u.dpr, dpr);
    gl.uniform1f(this.u.zoom, zoom);
    gl.uniform1f(this.u.gain, gain);
    gl.uniform1f(this.u.front, front);
    gl.uniform1f(this.u.sky, sky);
    gl.drawArrays(gl.POINTS, 0, this.n);
  }
}
