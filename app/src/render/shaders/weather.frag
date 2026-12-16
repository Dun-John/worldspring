#version 300 es
// The weather's tint and its two sheets of mist in one pass: the colour a flat tint and then the
// two tiled sheets laid over it one after the other would give (premultiplied "over").
precision highp float;

in vec2 vP;
out vec4 fragColor;

uniform sampler2D uFog; // tileable mist (its alpha)
uniform vec4 uTint;     // rgb, alpha
uniform vec4 uMist;     // rgb, unused
uniform vec4 uSheet0;   // tile position (px), tile size (px)
uniform vec4 uSheet1;
uniform vec2 uMistA;    // each sheet's alpha

void main() {
    float a0 = texture(uFog, (vP - uSheet0.xy) / uSheet0.zw).a * uMistA.x;
    float a1 = texture(uFog, (vP - uSheet1.xy) / uSheet1.zw).a * uMistA.y;
    vec3 c = uTint.rgb * uTint.a;
    c = uMist.rgb * a0 + c * (1.0 - a0);
    c = uMist.rgb * a1 + c * (1.0 - a1);
    float a = 1.0 - (1.0 - uTint.a) * (1.0 - a0) * (1.0 - a1);
    fragColor = vec4(c, a);
}
