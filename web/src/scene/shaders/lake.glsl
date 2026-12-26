// The lake: a mirror of the sky and the land, broken by ripples, with the path of the sun on it.

Layer lakeAt(vec2 p) {
  // 0 at the horizon, 1 at the bottom of the window. Ripples get larger as they come closer.
  float near = (p.y - uHorizon) / (uWindow.y - uHorizon);
  float rippleWidth = mix(46.0, 170.0, pow(near, 0.8));
  float row = log(1.0 + near * 9.0) * uWindow.y * 0.34;
  float large = noise(vec2(p.x / rippleWidth, row / 7.0 + uTime * 0.25));
  float medium = noise(vec2(p.x / (rippleWidth * 0.33) + 7.0, row / 2.6 - uTime * 0.45));
  float small = noise(vec2(p.x / (rippleWidth * 0.14), row / 1.5 + uTime * 0.8));

  // The place in the sky that this ripple shows.
  vec2 mirrored = vec2(
    p.x + (large - 0.5) * 30.0 * near,
    uHorizon - (p.y - uHorizon) * 0.92 - (large - 0.5) * 40.0 * near - (medium - 0.5) * 34.0 * near
  );
  mirrored.y = clamp(mirrored.y, 2.0, uHorizon - 1.5);

  // Water gives back less light than it gets, and less still when you look straight into it.
  float light = sunlight(mirrored) * mix(0.90, 0.52, pow(near, 0.6));
  Layer lake;
  lake.colour = skyColour(clamp(light, 0.0, 1.0), daylight() * 0.8);
  lake.line = 0.0;
  lake.width = 0.0;
  drawLand(lake, mirrored, 0.003 + 0.012 * near);
  drawBoat(lake, mirrored, 0.003 + 0.012 * near);
  lake.colour *= mix(vec3(0.74, 0.84, 0.90), vec3(0.42, 0.56, 0.74), smoothstep(0.0, 0.8, near));
  vec3 depth = mix(WATER_FAR, WATER_NEAR, smoothstep(0.0, 0.7, near));
  lake.colour = mix(lake.colour, depth, 0.18 * (1.0 - smoothstep(0.2, 0.6, light)));

  // Long bands of calm water.
  float calm = smoothstep(0.52, 0.70, noise(vec2(p.x / 620.0 + 3.0, row / 34.0)));
  lake.colour = mix(lake.colour, lake.colour * 0.62 + WATER_CALM * 0.35, calm * 0.7);

  // The path of the sun: a warm column under it, and sparks where a ripple is turned the right way.
  float fromSun = abs(p.x - uSun.x) / uWindow.y;
  // Behind a text it would turn brown, so it nearly goes out.
  float strength = (1.0 - smoothstep(0.1, 0.7, sunHeight()) * 0.45) * (1.0 - 0.9 * behindText);
  float path = exp(-pow(fromSun / (0.030 + 0.13 * pow(near, 0.85)), 1.7));
  float ripple = medium * 0.62 + small * 0.42 + large * 0.12;
  float spark = smoothstep(1.02 - 0.62 * path, 1.12 - 0.55 * path, ripple);
  vec3 sparkColour = mix(SPARK_FAR, SPARK_NEAR, smoothstep(0.1, 0.9, near));
  lake.colour = mix(lake.colour, sparkColour, spark * clamp(path * 1.35, 0.0, 1.0) * strength);
  lake.colour = mix(lake.colour, SUN_PATH, path * 0.30 * strength);

  lake.line = (row * 1.9 + (large - 0.5) * 7.0 + (medium - 0.5) * 2.0) / 9.0;
  lake.width = 0.03;
  return lake;
}
