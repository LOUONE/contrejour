/**
 * Runs one of our two programs on the graphics card, for every pixel of a canvas. This is all the
 * WebGL there is: one triangle that covers the canvas, some numbers, and maybe one texture.
 */

export type Uniforms = Record<string, number | readonly number[]>;

/** The three corners of a triangle twice as large as the canvas, from their numbers 0, 1 and 2. */
const TRIANGLE = `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

const POLL_MS = 20;
const pause = () => new Promise((done) => setTimeout(done, POLL_MS));

/** The names of the programs that do the work of a graphics card, on Chromium, Linux and Windows. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

function hasNoGraphicsCard(gl: WebGL2RenderingContext): boolean {
  const names = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  return SOFTWARE.test(String(renderer));
}

export class Painter {
  readonly #canvas: HTMLCanvasElement;
  readonly #gl: WebGL2RenderingContext | null;
  readonly #fragment: string;
  readonly #onChange: () => void;
  readonly #listeners = new AbortController();
  #program: WebGLProgram | null = null;
  #places = new Map<string, { place: WebGLUniformLocation; type: number }>();

  /** Resolves after the first try, whether it worked or not. */
  readonly tried: Promise<void>;

  /** `onChange` is called when the painter starts or stops being ready. */
  constructor(canvas: HTMLCanvasElement, fragment: string, onChange: () => void) {
    this.#canvas = canvas;
    this.#fragment = fragment;
    this.#onChange = onChange;
    // Every pixel is opaque, but `alpha: false` leaves a black hole under the sheet in a Chromium that
    // has no graphics card: it believes that the sheet hides the landscape below it too.
    // Without a graphics card, the processor would do the work and the page could freeze for seconds.
    // The plain version is better there, so we ask for no WebGL at all, then check the answer.
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      failIfMajorPerformanceCaveat: true,
    });
    this.#gl = gl && hasNoGraphicsCard(gl) ? null : gl;

    // The system can take the graphics card back at any time, for example when a phone sleeps.
    const { signal } = this.#listeners;
    canvas.addEventListener(
      'webglcontextlost',
      (event) => {
        event.preventDefault(); // Without this, it never comes back.
        this.#program = null;
        onChange();
      },
      { signal },
    );
    canvas.addEventListener('webglcontextrestored', () => this.#prepare(), { signal });
    this.tried = this.#prepare();
  }

  get ready(): boolean {
    return this.#program !== null;
  }

  destroy(): void {
    this.#listeners.abort();
    this.#gl?.deleteProgram(this.#program);
    this.#program = null;
  }

  async #prepare(): Promise<void> {
    const program = await this.#compile();
    if (this.#listeners.signal.aborted) return;
    this.#program = program;
    if (program) this.#findUniforms(program);
    this.#onChange();
  }

  /** Can take a second on some machines, so it lets the page work in the meantime if it can. */
  async #compile(): Promise<WebGLProgram | null> {
    const gl = this.#gl;
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, TRIANGLE],
      [gl.FRAGMENT_SHADER, this.#fragment],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader); // It goes away with the program.
    }
    gl.linkProgram(program);

    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    if (parallel) {
      while (!gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) await pause();
    }
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
    gl.deleteProgram(program);
    return null;
  }

  #findUniforms(program: WebGLProgram): void {
    const gl = this.#gl;
    if (!gl) return;
    this.#places.clear();
    const count: number = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const uniform = gl.getActiveUniform(program, i);
      const place = uniform && gl.getUniformLocation(program, uniform.name);
      // An array is called uText[0].
      if (place) this.#places.set(uniform.name.replace('[0]', ''), { place, type: uniform.type });
    }
  }

  /** The texture is as large as this picture. There is only one, so it needs no name. */
  setTexture(picture: HTMLCanvasElement): void {
    const gl = this.#gl;
    if (!gl || !this.ready) return;
    const { TEXTURE_2D: target } = gl;
    gl.deleteTexture(gl.getParameter(gl.TEXTURE_BINDING_2D));
    gl.bindTexture(target, gl.createTexture());
    gl.texImage2D(target, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** `width` and `height` are in CSS pixels, `ratio` is how many pixels to draw in one of them. */
  draw(width: number, height: number, ratio: number, uniforms: Uniforms): void {
    const gl = this.#gl;
    if (!gl || !this.ready) return;
    const canvas = this.#canvas;
    const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
    // Writing a size clears the canvas, even when it is the same.
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    gl.viewport(0, 0, w, h);
    // biome-ignore lint/correctness/useHookAtTopLevel: useProgram belongs to WebGL, not to React.
    gl.useProgram(this.#program);
    for (const [name, value] of Object.entries(uniforms)) this.#set(name, value);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  #set(name: string, value: number | readonly number[]): void {
    const gl = this.#gl;
    const uniform = this.#places.get(name);
    if (!gl || !uniform) return; // The program does not use it.
    const numbers = typeof value === 'number' ? [value] : [...value];
    if (uniform.type === gl.FLOAT) gl.uniform1fv(uniform.place, numbers);
    if (uniform.type === gl.FLOAT_VEC2) gl.uniform2fv(uniform.place, numbers);
    if (uniform.type === gl.FLOAT_VEC4) gl.uniform4fv(uniform.place, numbers);
  }
}
