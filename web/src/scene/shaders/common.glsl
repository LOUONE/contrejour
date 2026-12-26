// What the world and the paper share. This program runs once for each pixel, all of them at the same
// time, and answers one question: what colour is this pixel? Lengths are CSS pixels, and y goes down,
// as in the page.

uniform vec2 uWindow;      // Size of the window.
uniform float uPixelRatio; // Pixels of the canvas in one CSS pixel.
uniform vec2 uSun;         // Centre of the sun, in the window.
uniform float uHorizon;    // Where the lake starts, from the top of the window.
uniform float uRise;       // 0 in the night, 1 once the sun is up.
uniform float uAll;        // 1 when the light fills the whole sheet.

out vec4 outColour;

// This pixel, in a canvas of this height. WebGL counts y from the bottom.
vec2 pixelFromTopLeft(float canvasHeight) {
  return vec2(gl_FragCoord.x / uPixelRatio, canvasHeight - gl_FragCoord.y / uPixelRatio);
}

// A number between 0 and 1 that looks random, but is always the same for the same place.
float randomAt(vec2 place) {
  place = fract(place * vec2(123.34, 456.21));
  place += dot(place, place + 45.32);
  return fract(place.x * place.y);
}

// Random values on a grid, joined smoothly: soft bumps, about one per unit.
float noise(vec2 place) {
  vec2 cell = floor(place);
  vec2 inside = fract(place);
  inside = inside * inside * (3.0 - 2.0 * inside);
  float top = mix(randomAt(cell), randomAt(cell + vec2(1, 0)), inside.x);
  float bottom = mix(randomAt(cell + vec2(0, 1)), randomAt(cell + vec2(1, 1)), inside.x);
  return mix(top, bottom, inside.y);
}

// The same random values, joined by flat triangles: facets with straight edges, like cut rock.
float facets(vec2 place) {
  vec2 cell = floor(place);
  vec2 inside = fract(place);
  float near = randomAt(cell);
  float far = randomAt(cell + vec2(1, 1));
  if (inside.x > inside.y) {
    float corner = randomAt(cell + vec2(1, 0));
    return near + inside.x * (corner - near) + inside.y * (far - corner);
  }
  float corner = randomAt(cell + vec2(0, 1));
  return near + inside.y * (corner - near) + inside.x * (far - corner);
}

// Four layers of noise, each twice as fine and half as strong: clouds, or the pulp of paper.
float layeredNoise(vec2 place) {
  float strength = 0.5;
  float sum = 0.0;
  for (int i = 0; i < 4; i++) {
    sum += strength * noise(place);
    place = place * 2.03 + 17.1;
    strength *= 0.5;
  }
  return sum;
}

// A bump: 1 at the middle, and nearly 0 at twice this width. The product also accepts a negative
// `away`, where pow() is not defined.
float bump(float away, float width) {
  float x = away / width;
  return exp(-x * x);
}

// Colours above the limit are pressed together instead of cut, so the sun keeps some shape.
vec3 softenHighlights(vec3 colour, float limit) {
  return colour / (1.0 + max(vec3(0.0), colour - limit));
}

// Back to the curve of the screen. The grain hides the steps that a smooth gradient would show.
vec3 toScreen(vec3 colour) {
  return pow(clamp(colour, 0.0, 1.0), vec3(1.0 / 2.2));
}

float grain(vec2 place) {
  return randomAt(place) - 0.5;
}
