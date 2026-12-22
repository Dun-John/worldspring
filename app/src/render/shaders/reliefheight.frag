#version 300 es
// A map tile's ground for the relief light (`ReliefShade`): the height (ft) over `uRef`, water's
// surface where it stands over the ground; green 1 where a tile is loaded.
in vec2 vUV;
in vec2 vLocal;
out vec4 finalColor;
uniform highp sampler2D uTex;
uniform float uRise;
uniform vec2 uMapEnd;

void main() {
    if (vLocal.x > uMapEnd.x || vLocal.y > uMapEnd.y) discard;
    vec4 t = texture(uTex, vUV);
    finalColor = vec4(uRise + max(t.r, t.a), 1.0, 0.0, 1.0);
}
