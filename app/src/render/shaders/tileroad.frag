#version 300 es
// Road capsule: an ink line at map scale; once the bed is a few px wide, a packed-earth or
// paved band with inked edges.

in vec2 vP;
flat in vec2 vSA;
flat in vec2 vSB;
flat in float vHalf;
flat in float vClass;
flat in float vFade;
flat in float vBed;

out vec4 finalColor;

flat in float vPpf;

uniform float uAlpha;

const vec3 INK = vec3(0.36, 0.22, 0.14);
const vec3 INK_TRACK = vec3(0.50, 0.36, 0.24);
// (Flat, in the tone of the battlemap's cobbles seen whole (`ground.frag` `cobbles`), whose stand-in it is until they are
// built: a pattern of its own here would change as they come in.)
const vec3 PAVED = vec3(0.60, 0.56, 0.47);
const vec3 EARTH = vec3(0.64, 0.52, 0.36);

void main() {
    vec2 pa = vP - vSA;
    vec2 ba = vSB - vSA;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
    float d = length(pa - ba * h);
    float cover = 1.0 - smoothstep(vHalf - 0.5, vHalf + 0.5, d);
    bool street = vClass > 2.5;
    bool paved = vClass < 0.5 || street;
    // (From the city zooms out a street is a pale line between the roofs, a main street paler, as on
    // a printed town plan; a main street inks again once the town is a speck.)
    float ftpx = 1.0 / vPpf;
    vec3 pale = vClass > 3.5 ? mix(vec3(0.88, 0.85, 0.76), INK, smoothstep(40.0, 120.0, ftpx)) : vec3(0.76, 0.72, 0.63);
    vec3 line = street ? pale : (vClass > 1.5 ? INK_TRACK : INK);
    // Bed: surface in the middle, ink along the edges (town streets meet blocks, no ink).
    vec3 surface = paved ? PAVED : EARTH;
    // (0.68 cities: a town's streets pale against its blocks' ground on the plan, a main street paler, down to
    // the paving's own tone by the battlemap's zoom.)
    if (street && vClass < 4.5) surface = mix(vClass > 3.5 ? vec3(0.84, 0.80, 0.70) : vec3(0.79, 0.75, 0.66), PAVED, smoothstep(0.55, 1.1, vPpf));
    // Edge ink along the sides only: a capsule's round ends would draw a seam across the
    // neighbouring segment (a lane of many segments looked like a chain of beads).
    float raw = dot(pa, ba) / max(dot(ba, ba), 1e-6);
    float lat = abs(pa.x * ba.y - pa.y * ba.x) / max(length(ba), 1e-6);
    float edge = (street || raw < 0.0 || raw > 1.0) ? 0.0 : smoothstep(vHalf - 1.4, vHalf - 0.6, lat);
    vec3 bed = mix(surface, INK, edge * 0.8);
    vec3 col = mix(line, bed, vBed);
    float a = cover * vFade * uAlpha * mix(0.9, 1.0, vBed);
    // A ferry's line: dashes of track ink across the water.
    if (vClass > 4.5) {
        float s = dot(pa, ba) / max(length(ba), 1e-6);
        float dash = step(0.45, fract(s / max(6.0, 4.0 * vHalf)));
        col = INK_TRACK;
        a = cover * vFade * uAlpha * 0.95 * dash;
    }
    if (a <= 0.001) discard;
    finalColor = vec4(col * a, a);
}
