// The sheet: laid paper with the sun behind it. Thin places let more light through than thick ones.

uniform vec2 uSheet;       // Size of the sheet.
uniform vec2 uOrigin;      // Its top left corner, in the window.
uniform sampler2D uMark;   // The watermark, white on black, as wide as the sheet.
uniform float uMarkHeight; // Height of the blank margin that holds it, at the bottom.

// The clouds you see in a sheet held against the light.
float pulpAt(vec2 p) {
  return layeredNoise(p / 26.0) * 0.6 + layeredNoise(p / 7.0) * 0.4 - 0.48;
}

// The mould leaves close fine lines.
float wiresAt(vec2 p) {
  return 0.5 * cos(p.y * 6.2832 / 3.2);
}

// 0 for the average paper, more where it is thin.
float thinness(vec2 p, float pulp) {
  float level = noise(vec2(p.x / 9.0, p.y / 1.6) + layeredNoise(p / 40.0) * 8.0);
  float upright = noise(vec2(p.x / 1.7, p.y / 11.0) + layeredNoise(p / 50.0) * 7.0);
  float fibres = (level + upright) * 0.5;
  // The wires of the mould are tied every 58 pixels, and the paper is thicker there.
  float ties = bump(mod(p.x - 20.0, 58.0) - 29.0, 1.1);
  return pulp * 0.75 + (fibres - 0.5) * 0.16 + wiresAt(p) * 0.07 - ties * 0.10;
}

float watermark(vec2 p) {
  float down = (p.y - uSheet.y + uMarkHeight) / uMarkHeight;
  return down < 0.0 ? 0.0 : texture(uMark, vec2(p.x / uSheet.x, down)).r;
}

// The side you see without the sun behind it: cool, and a little warmer near the light.
vec3 unlitPaper(vec2 p, float pulp, float warmth) {
  vec3 colour = mix(PAPER_SHADE, WARM_SHADE, warmth) * 1.03;
  colour *= 1.0 + pulp * 0.10 + wiresAt(p) * 0.02;
  return colour * mix(0.62, 1.0, uRise);
}

// The Alps and the lake, seen through the sheet: soft, because the paper spreads the light.
float landscapeShadow(vec2 p) {
  vec2 place = placeInLand(p + uOrigin);
  float mountain = smoothstep(-0.018, 0.012, crestHeight(place.x) - abs(place.y));
  float lake = smoothstep(0.012, -0.012, place.y);
  return mountain * mix(0.15, 0.08, lake) + lake * 0.06;
}

// A letter is folded in three: a dark crease, light above it and a soft shadow below.
float folds(vec2 p) {
  float shade = 1.0;
  for (int i = 1; i < 3; i++) {
    float away = p.y - uSheet.y * float(i) / 3.0;
    shade *= 1.0 - 0.16 * bump(away, 1.3) + 0.07 * bump(away - 4.0, 5.0) - 0.05 * bump(away + 7.0, 9.0);
  }
  return shade;
}

void main() {
  vec2 p = pixelFromTopLeft(uSheet.y);
  float fromSun = length(p - (uSun - uOrigin));

  // Three lights around the sun: the bright centre, the round that shows the truths, and a faint one.
  float centre = exp(-pow(fromSun / 74.0, 2.4)) * uRise;
  float glow = mix(exp(-pow(fromSun / 235.0, 2.2)), 1.0, uAll * 0.86) * uRise;
  float wide = mix(exp(-fromSun / 300.0) * uRise, 1.0, uAll);

  float pulp = pulpAt(p);
  float through = clamp(0.5 + thinness(p, pulp) * 1.05, 0.0, 1.0);
  float near = smoothstep(0.1, 0.95, glow);
  vec3 lit = mix(mix(THICK_DIM, THICK_BRIGHT, near), mix(THIN_DIM, THIN_BRIGHT, near), through);

  vec3 colour = mix(unlitPaper(p, pulp, wide), lit, smoothstep(0.02, 0.72, glow));
  colour = mix(colour, vec3(1.0, 0.985, 0.94), centre * (0.55 + 0.4 * through) * (1.0 - 0.45 * uAll));
  colour = mix(colour, vec3(1.0, 0.98, 0.92), watermark(p) * 0.55 * smoothstep(0.15, 0.7, glow));
  colour += RIM * wide * (1.0 - glow) * 0.10;

  // The sun is brighter than the shadow.
  colour *= 1.0 - landscapeShadow(p) * (1.0 - 0.6 * glow);
  colour *= folds(p);
  // The cut edge catches the light.
  vec2 toEdge = min(p, uSheet - p);
  colour *= 1.0 + 0.12 * exp(-min(toEdge.x, toEdge.y) / 1.6);

  outColour = vec4(toScreen(softenHighlights(colour, 0.9)) + grain(p * 2.1) * 0.022, 1.0);
}
