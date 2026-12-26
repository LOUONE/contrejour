// The light of the world: how much of the sun arrives at a place, and which colour that gives.

uniform vec4 uText[4];  // The bands that hold text: left, top, right, bottom.
uniform vec2 uFeather;  // Width of the soft edges of a band: at its sides, then above and below.
uniform float uTime;    // Seconds that only pass while the sun moves. Clouds drift and water ripples.

// 1 when a text lies on this pixel, 0 away from it. The world sets it once, before it draws.
float behindText = 0.0;

float textAt(vec2 p) {
  float most = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 band = uText[i];
    if (band.z <= band.x) continue; // Not used.
    vec2 outside = max(max(band.xy - p, p - band.zw), 0.0);
    most = max(most, 1.0 - smoothstep(0.06, 1.0, length(outside / uFeather)));
  }
  return most;
}

// Height of the sun over the horizon. 1 is the height of the window.
float sunHeight() {
  return (uHorizon - uSun.y) / uWindow.y;
}

float daylight() {
  return smoothstep(-0.02, 0.5, sunHeight());
}

// The one ramp of the identity. `amount` is 0 far from the sun and 1 on it. Orange never touches
// blue: straw and pale air are always between them.
vec3 skyColour(float amount, float day) {
  vec3 colour = mix(mix(SKY_DEEP, DAY_DEEP, day), mix(SKY_BLUE, DAY_BLUE, day), smoothstep(0.0, 0.22, amount));
  colour = mix(colour, mix(SKY_AIR, DAY_AIR, day), smoothstep(0.20, 0.42, amount));
  colour = mix(colour, mix(SKY_STRAW, DAY_STRAW, day), smoothstep(0.40, 0.60, amount));
  colour = mix(colour, mix(SKY_GLOW, DAY_GLOW, day), smoothstep(0.60, 0.80, amount));
  return mix(colour, SKY_CORE, smoothstep(0.82, 1.0, amount));
}

// The same ramp for snow and for the edges of clouds. Behind a text it stays blue: a dark straw on a
// blue sky looks like mud.
vec3 brightColour(float amount, float day) {
  return skyColour(clamp(amount, 0.0, mix(0.97, 0.27, behindText)), day);
}

// 0 at the horizon, 1 at the top of the window.
float heightInSky(vec2 p) {
  return clamp((uHorizon - p.y) / uHorizon, 0.0, 1.0);
}

float sunlightWithoutText(vec2 p) {
  vec2 away = (p - uSun) / uWindow.y;
  float low = 1.0 - smoothstep(0.0, 0.45, sunHeight());
  float height = heightInSky(p);

  // A round light, wider along the horizon when the sun is low.
  float reach = length(away * vec2(mix(0.95, 0.72, low), 1.1));
  float light = (1.02 + 0.25 * uAll) * exp(-reach * mix(2.9, 2.6, low) * (1.0 - 0.32 * uAll));
  // The thick air near the horizon takes the light too, more under the sun.
  light += 0.30 * exp(-height * 7.5) * exp(-away.x * away.x * 0.9) * mix(0.6, 1.0, low);
  light += 0.10 * exp(-height * 3.0);
  return light;
}

// How much sunlight arrives here. Behind a text it never goes far up the ramp, so the sky stays blue
// there. The approach to the limit is smooth, or a line would show.
float sunlight(vec2 p) {
  float light = sunlightWithoutText(p) * mix(0.45, 1.0, uRise);
  float limit = mix(1.1, 0.20, behindText);
  float bend = limit * 0.6;
  float rest = limit * 0.4;
  return light < bend ? light : bend + rest * (1.0 - exp(-(light - bend) / rest));
}
