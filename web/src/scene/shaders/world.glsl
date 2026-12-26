// The world behind the page. First the colours, then the text bands, then the engraving.

// The luminance that a cream text on the sky needs behind it. DESIGN.md gives the contrasts.
const float MAX_BEHIND_TEXT = 0.10;

uniform float uFold; // On a phone, where the visible part of the window ends. 0 on a wide screen.

float luminance(vec3 colour) {
  return dot(colour, vec3(0.2126, 0.7152, 0.0722));
}

Layer aboveTheLake(vec2 p) {
  Layer scene = Layer(skyAt(p), skyLine(p), 0.0);
  drawClouds(scene, p);
  drawSun(scene, p);
  drawLand(scene, p, 0.0);
  drawBoat(scene, p, 0.0);
  return scene;
}

// How much ink this pixel gets. Lines are thick in the dark and thin in the light, like on a stamp.
// `spread` is how many lines pass in one pixel.
float engravedInk(Layer scene, float brightness, float spread) {
  float fromLine = abs(fract(scene.line) - 0.5) * 2.0;
  float width = mix(0.70, 0.14, smoothstep(0.08, 0.90, brightness)) + scene.width;
  float softness = clamp(spread * 1.6, 0.02, 0.8);
  float ink = 1.0 - smoothstep(width - softness, width + softness, fromLine);
  // Lines too fine for the screen would shimmer: replace them with their average.
  float visible = 1.0 - smoothstep(0.45, 0.95, spread * 2.0);
  return 0.66 * mix(width, ink, visible);
}

void main() {
  vec2 p = pixelFromTopLeft(uWindow.y);
  behindText = textAt(p);
  Layer scene = Layer(vec3(0.0), 0.0, 0.0);
  if (p.y < uHorizon) scene = aboveTheLake(p);
  else scene = lakeAt(p);

  vec3 colour = softenHighlights(scene.colour * mix(0.34, 1.0, uRise), 0.86);

  // The promise to the text: never brighter than this, wherever the sun is.
  float limit = mix(1.0, MAX_BEHIND_TEXT, behindText);
  float light = luminance(colour);
  colour *= min(1.0, limit / max(light, 1e-4));
  light = min(light, limit);

  float brightness = pow(clamp(light, 0.0, 1.0), 1.0 / 2.2);
  vec3 ink = mix(colour * vec3(0.34, 0.40, 0.56), ENGRAVER_INK, 0.25);
  colour = mix(colour, ink, engravedInk(scene, brightness, fwidth(scene.line)));
  // No lines on the sun itself.
  colour = mix(colour, scene.colour, smoothstep(0.80, 1.0, brightness) * 0.6);

  // Safari on a phone shows its bars over the plain colour of the page, and cuts the landscape there.
  // So the landscape comes out of the night, and goes back to it.
  if (uFold > 0.0) {
    float away = min(p.y, (uFold - p.y) * 0.8);
    colour = mix(SKY_NIGHT, colour, smoothstep(0.0, 90.0, away));
  }

  // Behind a text the grain only darkens, or some pixels would break the promise.
  outColour = vec4(toScreen(colour) + (grain(p * 1.7 + 3.1) - 0.5 * behindText) * 0.03, 1.0);
}
