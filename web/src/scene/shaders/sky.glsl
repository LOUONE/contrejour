// The sky, its clouds and the sun.

// What is drawn at one pixel. The scene is engraved: `line` counts the engraved lines, so each whole
// number is one line, and `width` makes the lines of a material thicker or thinner.
struct Layer {
  vec3 colour;
  float line;
  float width;
};

vec3 skyAt(vec2 p) {
  float light = sunlight(p);
  vec3 colour = skyColour(clamp(light, 0.0, 1.0), daylight());
  float high = smoothstep(0.35, 1.15, heightInSky(p));
  float dark = 1.0 - smoothstep(0.3, 0.7, light);
  return mix(colour, SKY_NIGHT, high * 0.62 * dark);
}

// The lines of the sky are nearly level, and bend around the sun.
float skyLine(vec2 p) {
  float away = length(p - uSun) / (uWindow.y * 0.16);
  float bend = 22.0 * exp(-away * away * 0.5) * clamp((p.y - uSun.y) / 60.0, -1.0, 1.0);
  return (p.y - bend + 3.0 * sin(p.x / 210.0 + p.y / 130.0)) / 5.2;
}

void drawCloud(inout Layer scene, vec2 p, vec2 centre, vec2 radius, float id) {
  vec2 away = p - centre;
  if (abs(away.y) > radius.y * 1.6 || abs(away.x) > radius.x * 1.05) return;

  // Flat below, with bumps above. `outside` is negative in the cloud and 0 on its edge.
  float bumps = layeredNoise(vec2(p.x / (radius.y * 2.6), p.y / (radius.y * 1.1)) + id * 13.7);
  vec2 place = away / radius;
  float arch = 1.0 - place.x * place.x;
  float outside = place.y < 0.0
    ? -place.y - (arch * (0.62 + 0.75 * bumps) - 0.18)
    : place.y - (arch * 0.30 + 0.10 * bumps - 0.05);
  float cover = 1.0 - smoothstep(-0.05, 0.02, outside);
  if (cover <= 0.0) return;

  // The side that looks at the sun has a bright edge.
  float light = sunlight(p);
  float edge = smoothstep(-0.42, -0.02, outside);
  vec2 outwards = normalize(vec2(place.x * 0.5, place.y) + 1e-3);
  float facing = clamp(dot(outwards, normalize(uSun - p)) * 0.6 + 0.5, 0.0, 1.0);
  vec3 body = skyColour(clamp(light * 0.72 - 0.03, 0.0, 1.0), daylight()) * 0.80;
  vec3 bright = skyColour(clamp(light * 1.05 + 0.24, 0.0, 0.97), daylight());

  scene.colour = mix(scene.colour, mix(body, bright, edge * facing * 0.9), cover);
  if (cover > 0.5) {
    float curve = radius.y * 0.9 * place.x * place.x * sign(place.y + 0.2);
    scene.line = (p.y + curve + bumps * 9.0) / 5.2;
  }
}

// One row of clouds that drifts with the time. Each cell of the row holds one cloud.
void drawCloudRow(inout Layer scene, vec2 p, float row, float cell, float height, float thickness, float drift) {
  float unit = uWindow.y;
  float x = p.x + row * 397.0 + drift + unit * 0.12;
  float id = floor(x / cell);
  float a = randomAt(vec2(id, row * 5.0 + 1.0));
  float b = randomAt(vec2(id, row * 5.0 + 2.0));
  vec2 centre = vec2(
    (id + 0.5 + (a - 0.5) * 0.3) * cell - (x - p.x),
    uHorizon * height + (b - 0.5) * uHorizon * 0.05
  );
  vec2 radius = vec2(cell * (0.27 + 0.17 * b), unit * thickness * (0.7 + 0.6 * a));
  drawCloud(scene, p, centre, radius, id + row * 31.0);
}

// Hodler's clouds in rows: smaller and closer together towards the horizon.
void drawClouds(inout Layer scene, vec2 p) {
  float unit = uWindow.y;
  drawCloudRow(scene, p, 0.0, unit * 1.02, 0.15, 0.052, uTime * 1.6);
  drawCloudRow(scene, p, 1.0, unit * 0.52, 0.56, 0.022, uTime * 1.2);
  drawCloudRow(scene, p, 2.0, unit * 0.30, 0.80, 0.012, uTime * 0.8);
}

void drawSun(inout Layer scene, vec2 p) {
  float radius = uWindow.y * 0.05;
  float disc = 1.0 - smoothstep(radius - 1.0, radius + 1.0, length(p - uSun));
  scene.colour = mix(scene.colour, vec3(1.3, 1.2, 0.98), disc);
}
