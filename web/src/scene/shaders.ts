import common from './shaders/common.glsl?raw';
import crest from './shaders/crest.glsl?raw';
import lake from './shaders/lake.glsl?raw';
import land from './shaders/land.glsl?raw';
import light from './shaders/light.glsl?raw';
import palette from './shaders/palette.glsl?raw';
import paper from './shaders/paper.glsl?raw';
import sky from './shaders/sky.glsl?raw';
import world from './shaders/world.glsl?raw';

/** Phones may use 16 bits by default, which is not enough for a place on the page or for a colour. */
const START = `#version 300 es
precision highp float;
precision highp int;
`;

/** GLSL has no import: a program is one text, and each part can only use what comes before it. */
const program = (...parts: string[]) => START + parts.join('\n');

export const WORLD = program(palette, common, crest, light, sky, land, lake, world);
export const PAPER = program(palette, common, crest, paper);
