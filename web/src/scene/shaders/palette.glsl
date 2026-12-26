// Every colour of the two drawings. A name that starts with SKY_ or PAPER_ is a token of DESIGN.md:
// tests/tokens.test.ts checks that both have the same value.

// Screens store colours on a curve. Light only adds up correctly in linear values, so each colour is
// converted here, and the last line of each drawing converts back.
#define COLOUR(rgb) pow(vec3(float((rgb >> 16) & 255), float((rgb >> 8) & 255), float(rgb & 255)) / 255.0, vec3(2.2))

// The sky, from far away to the sun.
const vec3 SKY_NIGHT = COLOUR(0x061347);
const vec3 SKY_DEEP = COLOUR(0x0A1D66);
const vec3 SKY_BLUE = COLOUR(0x1C4FB4);
const vec3 SKY_AIR = COLOUR(0x5E9DC4);
const vec3 SKY_STRAW = COLOUR(0xE6CFA0);
const vec3 SKY_GLOW = COLOUR(0xFF9E4F);
const vec3 SKY_CORE = COLOUR(0xFFF0CC);

// The same steps when the sun is high.
const vec3 DAY_DEEP = COLOUR(0x1238A6);
const vec3 DAY_BLUE = COLOUR(0x2E74D8);
const vec3 DAY_AIR = COLOUR(0x86C3E0);
const vec3 DAY_STRAW = COLOUR(0xF3E6BE);
const vec3 DAY_GLOW = COLOUR(0xFFD07A);

const vec3 ENGRAVER_INK = COLOUR(0x061350);

const vec3 ROCK_LOW = COLOUR(0x14429F);
const vec3 ROCK_HIGH = COLOUR(0x1C56B8);
const vec3 CREST_LIGHT = COLOUR(0xFFD9A0);
const vec3 NEAR_SHORE = COLOUR(0x08205F);

const vec3 WATER_FAR = COLOUR(0x0F5C86);
const vec3 WATER_NEAR = COLOUR(0x07205F);
const vec3 WATER_CALM = COLOUR(0x0A2F86);
const vec3 SPARK_FAR = COLOUR(0xFFE9BC);
const vec3 SPARK_NEAR = COLOUR(0xFFA75A);
const vec3 SUN_PATH = COLOUR(0xD9813F);

const vec3 PAPER_SHADE = COLOUR(0xBAC3D2);
const vec3 WARM_SHADE = COLOUR(0xDDD0BA);
const vec3 THICK_DIM = COLOUR(0xEDB479);
const vec3 THICK_BRIGHT = COLOUR(0xF6DCA9);
const vec3 THIN_DIM = COLOUR(0xFFDDA6);
const vec3 THIN_BRIGHT = COLOUR(0xFFF8E6);
const vec3 RIM = COLOUR(0xFFA95C);
