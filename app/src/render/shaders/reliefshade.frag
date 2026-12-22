#version 300 es
// The relief's cast shadows and darkened hollows, as the tint the map is multiplied by
// (`ReliefShade`). The light is the hillshade's, from the north-west.
in vec2 vUV;
in vec2 vLocal;
out vec4 finalColor;
// Heights (ft over a base), one texel `uTexelFt` of ground across; green under 1 where no tile is loaded.
uniform highp sampler2D uHeight;
uniform vec2 uSize;
uniform float uTexelFt;
// How far the sun's rays drop per foot of ground, over the zoom's exaggeration.
uniform float uSun;
uniform float uShadow;
uniform float uHollow;

const vec2 TO_SUN = vec2(-0.70710678);
const vec3 SHADOW_TINT = vec3(0.50, 0.54, 0.68);
const vec3 HOLLOW_TINT = vec3(0.58, 0.56, 0.60);

// The ground at a texel, `own` where none is loaded.
float at(vec2 px, float own) {
    vec2 t = textureLod(uHeight, px / uSize, 0.0).rg;
    return t.g > 0.99 ? t.r : own;
}

void main() {
    vec2 p = vUV * uSize;
    vec2 here = textureLod(uHeight, vUV, 0.0).rg;
    float h = here.r;
    if (here.g < 0.99) {
        finalColor = vec4(1.0);
        return;
    }
    // How far the ground stands over the ray to the sun, in texels of its drop: a soft edge, softer
    // the farther off the ground that casts it.
    float drop = uSun * uTexelFt;
    float dark = 0.0;
    float d = 1.5;
    for (int i = 0; i < 16; i++) {
        float over = (at(p + TO_SUN * d, h) - h) / drop - d;
        dark = max(dark, smoothstep(0.0, 1.5 + 0.22 * d, over));
        d *= 1.235;
    }
    // Hollows: ground under the mean of the ground round it, the ground towards the sun counting
    // most (a bluff's sunny foot stays light).
    float near = 0.0, far = 0.0;
    for (int i = 0; i < 8; i++) {
        float a = 0.785398 * float(i) + 0.39;
        vec2 v = vec2(cos(a), sin(a));
        float k = 1.0 + 0.85 * dot(v, TO_SUN);
        near += k * clamp(at(p + v * 4.0, h) - h, -4.0 * drop, 8.0 * drop);
        far += k * clamp(at(p + v * 11.0, h) - h, -11.0 * drop, 22.0 * drop);
    }
    float hollow = max(0.0, near) / (32.0 * drop) + max(0.0, far) / (88.0 * drop);
    hollow = 1.0 - exp(-1.2 * hollow);
    // Ground turned from the sun is dark by the hillshade already, and rock by its own shade: most of
    // the light left there stays.
    float turned = (at(p + TO_SUN, h) - at(p - TO_SUN, h)) / (2.0 * drop);
    float keep = 1.0 - 0.8 * smoothstep(0.35, 1.0, turned);
    dark *= keep;
    hollow *= keep;
    vec3 tint = mix(vec3(1.0), SHADOW_TINT, dark * uShadow) * mix(vec3(1.0), HOLLOW_TINT, hollow * uHollow);
    finalColor = vec4(tint, 1.0);
}
