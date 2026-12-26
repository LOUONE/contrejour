// The Alps, the near shore, and one boat.

uniform float uBoat; // Where the boat is, from the left of the window. Negative when there is no room.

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

    highest = max(highest, peakHeight(i, x));

    // From each top a crooked spur comes down, and parts the light face from the dark one.
    float drop = peak.y - up;
    float lean = (randomAt(vec2(id, 8.0)) - 0.5) * 0.9;
    float bend = (facets(vec2(up * 40.0 + id * 9.0, id)) - 0.5) * 0.030 * smoothstep(0.0, 0.03, drop);
    float fromSpur = away - lean * drop - bend;
    if (up < peak.y + 0.004 && abs(fromSpur) < ridge.toSpur) {
      ridge.toSpur = abs(fromSpur);
      ridge.side = sign(fromSpur);
    }
  }
  float teeth = (facets(vec2(x * 52.0, 1.0)) - 0.5) * 0.016 + (facets(vec2(x * 140.0, 5.0)) - 0.5) * 0.007;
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
  vec3 snowColour = brightColour(light * 0.85 + 0.26, 0.6);
  colour = mix(colour, snowColour, snow * mix(0.10, 0.80, lit * smoothstep(0.25, 0.6, roughness + 0.12)));

  // Haze at the foot, and a thread of light along the crest.
  colour = mix(colour, air, 0.55 * exp(-up * 30.0));
  return colour + CREST_LIGHT * exp(-(ridge.height - up) * 380.0) * smoothstep(0.2, 0.7, light) * 0.8;
}

// `blur` softens the outlines, for the reflection. A reflection does not bring its own lines.
void drawLand(inout Layer scene, vec2 p, float blur) {
  vec2 place = placeInLand(p);
  float x = place.x;
  float up = place.y;
  if (up > 0.2) return;
  float light = sunlight(vec2(p.x, uHorizon - 4.0));
  float edge = 0.0008 + blur;

  Ridge ridge = farRidge(x, up);
  float cover = smoothstep(-edge, edge, ridge.height - up);
  if (cover > 0.0) {
    float sunSide = sign(p.x - uSun.x);
    float lit = ridge.side * sunSide < 0.0 ? 1.0 : 0.0;
    // Smaller faces, turned the other way, away from the spur.
    float smallFace = step(0.55, facets(vec2(x * 34.0 + ridge.side * up * 40.0, up * 26.0)));
    lit = mix(lit, 1.0 - lit, smallFace * smoothstep(0.012, 0.03, ridge.toSpur));
    float roughness = facets(vec2(x * 30.0 + ridge.side * up * 60.0, up * 46.0));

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

// How far this place is inside a triangle, in pixels. Negative outside. The corners go clockwise.
float insideTriangle(vec2 p, vec2 a, vec2 b, vec2 c) {
  vec2 ab = normalize(b - a), bc = normalize(c - b), ca = normalize(a - c);
  float first = ab.x * (p.y - a.y) - ab.y * (p.x - a.x);
  float second = bc.x * (p.y - b.y) - bc.y * (p.x - b.x);
  float third = ca.x * (p.y - c.y) - ca.y * (p.x - c.x);
  return min(first, min(second, third));
}

// A barque of Lake Geneva, with its two lateen sails. They carried the stones that built the city.
void drawBoat(inout Layer scene, vec2 p, float blur) {
  if (uBoat < 0.0) return;
  float size = uWindow.y / 900.0;
  // From the middle of the hull, on the water. y goes down, as everywhere.
  vec2 q = vec2(p.x - uBoat - uTime * 0.6, p.y - uHorizon - 5.0 * size) / size;
  if (abs(q.x) > 42.0 || q.y < -70.0 || q.y > 5.0) return;

  float edge = 0.7 + blur * 60.0;
  // Each sail hangs from a long yard, low in front and high behind. The wind rounds its back.
  float round = 0.0022 * (q.y + 34.0) * (q.y + 34.0) - 3.0;
  float front = insideTriangle(q, vec2(-36.0, -8.0), vec2(-6.0, -52.0), vec2(-9.0 - round, -8.0));
  float back = insideTriangle(q, vec2(-7.0, -9.0), vec2(25.0, -66.0), vec2(22.0 - round, -9.0));
  // The hull is low in the middle, and rises at both ends.
  float deck = -4.0 - 0.0042 * q.x * q.x;
  float hull = min(min(q.y - deck, 2.5 - q.y), 33.0 - abs(q.x) - max(q.y + 4.0, 0.0) * 1.2);

  // The sun shines through the cloth, like through the letter. The front sail is in the shade of the other.
  float light = sunlight(vec2(p.x, uHorizon - 30.0));
  vec3 cloth = brightColour(light * 0.8 + 0.20, daylight());
  scene.colour = mix(scene.colour, cloth * 0.80, smoothstep(-edge, edge, front));
  scene.colour = mix(scene.colour, cloth, smoothstep(-edge, edge, back));
  scene.colour = mix(scene.colour, NEAR_SHORE * 0.6, smoothstep(-edge, edge, hull));
}
