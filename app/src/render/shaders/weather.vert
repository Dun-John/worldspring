#version 300 es
// The weather's tint and mist: one quad over the screen (stage px, `uSize`).

in vec2 aP; // 0..1 across the quad

out vec2 vP; // stage px

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform vec2 uSize;

void main() {
    vP = aP * uSize;
    mat3 m = uWorldTransformMatrix * uTransformMatrix;
    gl_Position = vec4((uProjectionMatrix * m * vec3(vP, 1.0)).xy, 0.0, 1.0);
}
