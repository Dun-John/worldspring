#version 300 es
// Flat watabou-style fills with a faint paper grain, and the outlines of buildings and blocks
// inked along their real edges (distance to them in px from the triangle's edge coordinates),
// once buildings are a few pixels across.

in vec4 vColor;
in vec2 vTile;
in vec3 vEdge;

out vec4 finalColor;

uniform float uAlpha;
uniform float uPpf;

const vec3 INK = vec3(0.17, 0.14, 0.11);
/** Outline width inside the edge (px). */
const float LINE_PX = 0.9;
/** The paper a far town's fills lean toward. */
const vec3 PAPER = vec3(0.86, 0.81, 0.70);
/** `tileroad.frag`'s: a street's tone close in. */
const vec3 PAVED = vec3(0.60, 0.56, 0.47);

float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

void main() {
    float grain = 0.97 + 0.06 * hash21(floor(gl_FragCoord.xy * 0.5));
    vec3 px = vEdge / max(fwidth(vEdge), vec3(1e-5));
    float d = min(px.x, min(px.y, px.z));
    // (Outlines once buildings are several pixels across: from the city zooms out a town's fills are
    // lifted toward the paper instead, so its streets read between them, not a dark mass.)
    // (A field is known by its fill's alpha, 0.72 or 0.42 and up to 0.04 over, which nothing else has, `tileGeometry`: many times a
    // building's size, so its bound is drawn from farther out, else pasture is lost in the land and the crops
    // lie strewn about.)
    float over = vColor.a - (vColor.a > 0.6 ? 0.72 : 0.42);
    bool field = over > -0.006 && over < 0.046;
    float ink = (1.0 - smoothstep(LINE_PX - 0.5, LINE_PX + 0.5, d)) * (field ? smoothstep(0.03, 0.13, uPpf) : smoothstep(0.07, 0.2, uPpf));
    float far = 1.0 - smoothstep(0.09, 0.22, uPpf);
    // (A square, by its alpha, 0.98: pale on the plan, its battlemap's paving close in, as the streets are.)
    bool square = abs(vColor.a - 0.98) < 0.005;
    vec3 tone = square ? mix(vColor.rgb, PAVED, smoothstep(0.55, 1.1, uPpf)) : vColor.rgb;
    float a = (square ? 1.0 : max(vColor.a, ink)) * uAlpha;
    if (a <= 0.001) discard;
    // (A field's bound a hedge's dark green, a dry-stone wall's grey or a fence's brown, not ink.)
    vec3 bound = over < 0.01 ? vColor.rgb * vec3(0.40, 0.52, 0.36) : over < 0.03 ? vec3(0.47, 0.46, 0.43) : vec3(0.47, 0.35, 0.22);
    vec3 line = field ? bound : INK;
    vec3 col = mix(mix(tone, PAPER, 0.2 * far) * grain, line, ink);
    finalColor = vec4(col * a, a);
}
