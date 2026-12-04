#version 300 es
// Sea lane: a thin inked dashed route (short round-ended dashes in sepia) with a hairline pale
// halo. The dash period is a power of two in feet along the line blended with the next one up,
// so the dashes keep their place while panning and part or fill in smoothly while zooming (a
// screen-pixel period would slide along the line).

in float vLat;
in float vS;
flat in float vHalf;

out vec4 finalColor;

uniform float uPpf;
uniform float uAlpha;
uniform float uPeriodPx;
uniform vec3 uInk;
uniform vec3 uHalo;
uniform float uDuty;     // the dash's share of the period

const float HALO_W = 0.7;  // halo width beyond the ink (px)
const float HALO_A = 0.4;  // halo strength

// Distance (px) to the nearest dash's core segment (round ends), for a period in feet.
float dashDist(float s, float period) {
    float pPx = period * uPpf;
    float x = (fract(s / period) - 0.5) * pPx;
    float half_len = max(0.0, 0.5 * uDuty * pPx - vHalf);
    return length(vec2(max(0.0, abs(x) - half_len), vLat));
}

void main() {
    float u = log2(uPeriodPx / uPpf);
    float k = floor(u);
    float p0 = exp2(k);
    float t = smoothstep(0.0, 1.0, u - k);
    float d0 = dashDist(vS, p0);
    float d1 = dashDist(vS, 2.0 * p0);
    float ink = mix(clamp(vHalf + 0.5 - d0, 0.0, 1.0), clamp(vHalf + 0.5 - d1, 0.0, 1.0), t);
    float halo = mix(clamp(vHalf + HALO_W + 0.5 - d0, 0.0, 1.0), clamp(vHalf + HALO_W + 0.5 - d1, 0.0, 1.0), t) * HALO_A;
    float a = max(ink, halo) * uAlpha;
    if (a <= 0.002) discard;
    vec3 col = mix(uHalo, uInk, ink / max(ink, halo));
    finalColor = vec4(col * a, a);
}
