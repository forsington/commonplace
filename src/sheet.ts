/**
 * Lettering for the map. Each piece of text is drawn once on a small canvas,
 * copied to one large texture, and from then on is a rectangle that the
 * graphics card places. All names in a frame go out in a single draw call.
 */
import { NoWebGL2 } from './failure';

const SIDE = 4096;
const FLOATS = 14;

const VERT = `#version 300 es
layout(location=0) in vec2 centre;
layout(location=1) in vec3 shape;
layout(location=2) in vec4 where;
layout(location=3) in vec4 colour;
layout(location=4) in float halo;
uniform vec2 screen;
out vec2 uv;
out vec4 ink;
out float edge;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 q = corner * 2.0 - 1.0;
  vec2 across = shape.xy;
  vec2 down = normalize(vec2(-across.y, across.x)) * shape.z;
  vec2 p = (centre + across * q.x + down * q.y) / screen * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  uv = mix(where.xy, where.zw, corner);
  ink = colour;
  edge = halo;
}`;

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D sheet;
uniform vec3 paper;
in vec2 uv;
in vec4 ink;
in float edge;
out vec4 o;
void main() {
  vec2 t = texture(sheet, uv).rg;
  o = vec4(ink.rgb * t.r + paper * t.g * edge, t.r + t.g * edge) * ink.a;
}`;

/** A drawing kept on the sheet; sizes are in device pixels. */
export interface Stamp {
  u: number;
  v: number;
  w: number;
  h: number;
}

/** Fills a row from left to right, then starts the next one below it. */
export class Shelves {
  private x = 0;
  private y = 0;
  private row = 0;
  constructor(readonly side: number) {}

  /** A free place of this size, or null when the sheet is full. */
  take(w: number, h: number): { x: number; y: number } | null {
    if (w > this.side) return null;
    if (this.x + w > this.side) {
      this.y += this.row;
      this.x = this.row = 0;
    }
    if (this.y + h > this.side) return null;
    const at = { x: this.x, y: this.y };
    this.x += w;
    this.row = Math.max(this.row, h);
    return at;
  }

  reset() {
    this.x = this.y = this.row = 0;
  }
}

export type Rgb = [number, number, number];

export class Sheet {
  private gl: WebGL2RenderingContext;
  private prog!: WebGLProgram;
  private vao!: WebGLVertexArrayObject;
  private screenAt: WebGLUniformLocation | null = null;
  private held = new Map<string, Stamp>();
  private shelves = new Shelves(SIDE);
  private list = new Float32Array(FLOATS * 2048);
  private n = 0;
  private pen: CanvasRenderingContext2D;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private paper: Rgb,
  ) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true });
    if (!gl) throw new NoWebGL2('This browser has no WebGL2.');
    this.gl = gl;
    this.pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    this.setup();
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => {
      this.setup();
      canvas.dispatchEvent(new Event('redraw'));
    });
  }

  private setup() {
    const gl = this.gl;
    this.clear();
    this.prog = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      gl.attachShader(this.prog, s);
    }
    gl.linkProgram(this.prog);
    gl.useProgram(this.prog);
    this.screenAt = gl.getUniformLocation(this.prog, 'screen');
    gl.uniform3f(gl.getUniformLocation(this.prog, 'paper'), ...this.paper);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG8, SIDE, SIDE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, this.list.byteLength, gl.DYNAMIC_DRAW);
    let at = 0;
    [2, 3, 4, 4, 1].forEach((size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, FLOATS * 4, at);
      gl.vertexAttribDivisor(i, 1);
      at += size * 4;
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Forget every drawing. */
  clear() {
    this.held.clear();
    this.shelves.reset();
  }

  has(key: string) {
    return this.held.has(key);
  }

  /**
   * The drawing kept under a name, made on first use. `paint` draws the letters
   * in red and their dark edge in green, in device pixels.
   */
  stamp(key: string, w: number, h: number, paint: (c: CanvasRenderingContext2D) => void): Stamp {
    const old = this.held.get(key);
    if (old) return old;
    w = Math.ceil(w);
    h = Math.ceil(h);
    let at = this.shelves.take(w + 2, h + 2);
    if (!at) {
      // Full: send what is waiting, then start again from an empty sheet.
      this.flush();
      this.clear();
      at = this.shelves.take(w + 2, h + 2)!;
    }
    const { pen, gl } = this;
    if (pen.canvas.width < w + 2 || pen.canvas.height < h + 2) {
      pen.canvas.width = Math.max(pen.canvas.width, w + 2);
      pen.canvas.height = Math.max(pen.canvas.height, h + 2);
    }
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, w + 2, h + 2);
    pen.translate(1, 1);
    paint(pen);
    const px = pen.getImageData(0, 0, w + 2, h + 2).data;
    const rg = new Uint8Array((w + 2) * (h + 2) * 2);
    for (let i = 0, j = 0; i < px.length; i += 4, j += 2) {
      const a = px[i + 3] / 255;
      rg[j] = px[i] * a;
      rg[j + 1] = px[i + 1] * a;
    }
    gl.texSubImage2D(gl.TEXTURE_2D, 0, at.x, at.y, w + 2, h + 2, gl.RG, gl.UNSIGNED_BYTE, rg);
    const s = { u: at.x + 1, v: at.y + 1, w, h };
    this.held.set(key, s);
    return s;
  }

  begin(w: number, h: number) {
    const gl = this.gl;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.uniform2f(this.screenAt, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.n = 0;
  }

  /** Put a drawing down: centre, half width as a vector (so it can turn), half height. */
  put(s: Stamp, x: number, y: number, ax: number, ay: number, half: number, colour: Rgb, alpha: number, halo = 0) {
    if ((this.n + 1) * FLOATS > this.list.length) this.flush();
    this.list.set([x, y, ax, ay, half, s.u / SIDE, s.v / SIDE, (s.u + s.w) / SIDE, (s.v + s.h) / SIDE, ...colour, alpha, halo], this.n * FLOATS);
    this.n++;
  }

  flush() {
    if (!this.n) return;
    const gl = this.gl;
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.list, 0, this.n * FLOATS);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n);
    this.n = 0;
  }
}
