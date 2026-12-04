#version 300 es
// Sea lane: a ribbon along the lane's line, its corners mitred on the CPU (world-space unit
// normals scaled by the mitre), widened here to a screen-pixel size (the dashes are drawn in the
// fragment shader).

in vec2 aP;    // point (ft from the layer's origin)
in vec2 aN;    // mitred normal (ft-free: unit length times the mitre factor, side included)
in vec3 aInfo; // (side -1/+1, distance along the line ft, width factor by trade)
in vec2 aEnd;  // distances along the line to the port ends (ft; far off at a junction)

out float vLat;
out float vS;
flat out float vHalf;
out vec2 vEnd;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform float uWidth; // line width (px) for the zoom

void main() {
    mat3 m = uWorldTransformMatrix * uTransformMatrix;
    vec2 p = (m * vec3(aP, 1.0)).xy;
    // The normal turned with the view (a similarity: its scale divided out).
    vec2 nt = (m * vec3(aN, 0.0)).xy;
    float nl = length(nt);
    float k = length(aN);
    vec2 n = nl > 1e-12 ? nt / nl * k : vec2(0.0);
    float hw = 0.5 * uWidth * aInfo.z;
    // The pad holds the line, its halo and the anti-aliasing.
    float pad = hw + 2.0;
    vLat = aInfo.x * pad;
    vS = aInfo.y;
    vEnd = aEnd;
    vHalf = hw;
    gl_Position = vec4((uProjectionMatrix * vec3(p + n * pad, 1.0)).xy, 0.0, 1.0);
}
