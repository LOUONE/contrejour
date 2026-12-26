// The crest of the Alps, seen from the front. The world draws it, and the paper shows its shadow. Lengths
// are shares of the height of the window: `x` goes right, `up` is the height over the lake.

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

// A peak goes down steeply, then more and more gently.
float peakHeight(int i, float x) {
  float reach = abs(x - PEAKS[i].x) / (0.135 + 0.05 * randomAt(vec2(float(i), 4.0)));
  return reach > 1.0 ? 0.0 : PEAKS[i].y * (1.0 - 0.86 * pow(min(reach, 1.0), 0.9));
}

float crestHeight(float x) {
  float highest = 0.0;
  for (int i = 0; i < PEAK_COUNT; i++) highest = max(highest, peakHeight(i, x));
  return highest;
}

// From the window to the measures of the mountains.
vec2 placeInLand(vec2 p) {
  return vec2((p.x - uWindow.x * 0.5) / uWindow.y + uAnchor, (uHorizon - p.y) / uWindow.y);
}
