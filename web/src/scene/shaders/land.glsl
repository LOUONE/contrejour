// The Alps and the near shore, as shapes seen from the front. Lengths here are shares of the height of
// the window: `x` goes right, `up` is the height over the lake.

uniform float uAnchor; // Moves the mountains sideways, so that the high ones stay in view.

const int PEAK_COUNT = 17;
// Where each peak is, and how high.
const vec2 PEAKS[PEAK_COUNT] = vec2[PEAK_COUNT](
  vec2(-0.62, 0.075), vec2(-0.40, 0.110), vec2(-0.24, 0.082), vec2(-0.05, 0.118),
  vec2(0.12, 0.088), vec2(0.30, 0.050), vec2(0.52, 0.028), vec2(0.74, 0.030),
  vec2(0.90, 0.066), vec2(1.03, 0.108), vec2(1.15, 0.096), vec2(1.235, 0.158),
  vec2(1.30, 0.146), vec2(1.355, 0.166), vec2(1.43, 0.138), vec2(1.56, 0.104),
  vec2(1.78, 0.128)
);

struct Ridge {
  float height;  // Of the crest, at this x.
  float side;    // Of the nearest spur: -1 is its left face, 1 its right face.
  float toSpur;  // Distance to this spur.
};

Ridge farRidge(float x, float up) {
  Ridge ridge = Ridge(0.0, 1.0, 1000.0);
  float highest = 0.0;
  for (int i = 0; i < PEAK_COUNT; i++) {
    float id = float(i);
    vec2 peak = PEAKS[i];
    float away = x - peak.x;

    // A peak goes down steeply, then more and more gently. The crest is the highest one here.
    float reach = abs(away) / (0.135 + 0.05 * randomAt(vec2(id, 4.0)));
    float slope = reach > 1.0 ? 0.0 : peak.y * (1.0 - 0.86 * pow(min(reach, 1.0), 0.9));
    highest = max(highest, slope);

    // From each top a crooked spur comes down, and parts the light face from the dark one.
    float drop = peak.y - up;
    float lean = (randomAt(vec2(id, 8.0)) - 0.5) * 0.9;
    float bend = (noise(vec2(up * 34.0 + id * 9.0, 3.0)) - 0.5) * 0.022 * smoothstep(0.0, 0.03, drop);
    float fromSpur = away - lean * drop - bend;
    if (up < peak.y + 0.004 && abs(fromSpur) < ridge.toSpur) {
      ridge.toSpur = abs(fromSpur);
      ridge.side = sign(fromSpur);
    }
  }
  float teeth = (noise(vec2(x * 52.0, 1.0)) - 0.5) * 0.014 + (noise(vec2(x * 140.0, 5.0)) - 0.5) * 0.006;
  ridge.height = max(highest + teeth * smoothstep(0.0, 0.05, highest), 0.012);
  return ridge;
}

float nearShoreHeight(float x) {
  float hills = 0.052 * smoothstep(1.35, 1.75, x) + 0.050 * smoothstep(0.10, -0.35, x);
  return 0.010 + hills + 0.013 * noise(vec2(x * 9.0, 2.0)) + 0.006 * noise(vec2(x * 41.0, 6.0));
}

vec3 rockColour(Ridge ridge, float x, float up, float light, float roughness, float lit) {
  vec3 air = skyColour(clamp(light * 0.60 + 0.10, 0.0, 1.0), 0.45);
  vec3 colour = mix(mix(ROCK_LOW, ROCK_HIGH, up * 5.0), air, 0.26);
  colour *= mix(0.70, 1.22, lit) * (0.86 + 0.28 * roughness);

  float snow = smoothstep(0.050, 0.115, up + (roughness - 0.5) * 0.05);
  vec3 snowColour = skyColour(clamp(light * 0.85 + 0.26, 0.0, 0.95), 0.6);
  colour = mix(colour, snowColour, snow * mix(0.10, 0.80, lit * smoothstep(0.25, 0.6, roughness + 0.12)));

  // Haze at the foot, and a thread of light along the crest.
  colour = mix(colour, air, 0.55 * exp(-up * 30.0));
  return colour + CREST_LIGHT * exp(-(ridge.height - up) * 380.0) * smoothstep(0.2, 0.7, light) * 0.8;
}

// `blur` softens the outlines, for the reflection. A reflection does not bring its own lines.
void drawLand(inout Layer scene, vec2 p, float blur) {
  float up = (uHorizon - p.y) / uWindow.y;
  if (up > 0.2) return;
  float x = (p.x - uWindow.x * 0.5) / uWindow.y + uAnchor;
  float light = sunlight(vec2(p.x, uHorizon - 4.0));
  float edge = 0.0008 + blur;

  Ridge ridge = farRidge(x, up);
  float cover = smoothstep(-edge, edge, ridge.height - up);
  if (cover > 0.0) {
    float sunSide = sign(p.x - uSun.x);
    float lit = ridge.side * sunSide < 0.0 ? 1.0 : 0.0;
    // Smaller faces, turned the other way, away from the spur.
    float smallFace = step(0.52, noise(vec2(x * 24.0 + ridge.side * up * 30.0, up * 30.0)));
    lit = mix(lit, 1.0 - lit, smallFace * smoothstep(0.012, 0.03, ridge.toSpur));
    float roughness = noise(vec2(x * 30.0 + ridge.side * up * 60.0, up * 46.0));

    scene.colour = mix(scene.colour, rockColour(ridge, x, up, light, roughness, lit), cover);
    if (cover > 0.5 && blur == 0.0) {
      scene.line = (p.y * 0.70 + ridge.side * p.x * 0.70 + roughness * 5.0) / 4.6;
      scene.width = lit > 0.5 ? -0.06 : 0.10;
    }
  }

  cover = smoothstep(-edge, edge, nearShoreHeight(x) - up);
  if (cover > 0.0) {
    vec3 colour = mix(NEAR_SHORE, skyColour(clamp(light * 0.5, 0.0, 1.0), 0.3), 0.16);
    colour *= 0.85 + 0.4 * noise(vec2(x * 50.0, up * 90.0));
    scene.colour = mix(scene.colour, colour, cover);
    if (cover > 0.5 && blur == 0.0) {
      scene.line = (p.y + 3.0 * noise(vec2(p.x / 14.0, p.y / 5.0))) / 3.8;
      scene.width = 0.05;
    }
  }
}
