#version 300 es
// Battlemap ground, painterly: mottled surfaces with organic square boundaries, hillshade,
// elevation drawn from the smooth height field (5-ft tier contours; cliff-steep ground painted
// as rock faces with an inked top edge and a cast shadow below), water with depth/ripples/inked
// shore, lava glow, flights of steps (treads square across their streets), and the 5-ft grid.
// Gameplay tiers stay per-square in the data.
//
// uData:    u8 (surface, edge bits, tier & 255, building; on a field its furrows) per square (texelFetch); edge bit 32
//           marks a park's pond or stream and the ground by it. (With uRim, that many squares round the chunk too.)
// uHeights: f16 (h - uBase, water - uBase) per square center, with a one-square halo ring
//           (130 × 130), so gradients at chunk edges use the neighbours' real heights.

in vec2 vUV;
in vec2 vLocal;

out vec4 finalColor;

uniform highp sampler2D uNoise;
uniform highp sampler2D uData;
uniform highp sampler2D uHeights;

uniform float uBase;
uniform float uAlpha;
uniform float uTime;
uniform float uGrid;
uniform float uPxPerSq;
uniform vec2 uNoiseOff;
uniform float uSea;
// Whether the chunk has a park's gravel (else its smoothing is skipped).
uniform float uGravel;
// The cobbles' tint: the settlement's stone (`stoneTone`).
uniform vec3 uStone;
// Whether the chunk has paving (else its soft edges are skipped).
uniform float uPaved;
// How many squares round the chunk uData holds too (`Chunk::rim`; 0: the chunk's own edge stands in).
uniform int uRim;
// Whether drawn lava lies near the chunk (`uLavaF` holds its field; else it is a blank, not sampled).
uniform float uLava;
uniform highp sampler2D uLavaF;
// LAVA 0: the variant for chunks with no drawn lava and no crater near (BattlemapLayer), its lava
// paths left out (with them in, Direct3D ran the whole shader slower, though no pixel took them).
#ifndef LAVA
#define LAVA 1
#endif

const float N = 128.0;
const vec3 INK = vec3(0.12, 0.10, 0.08);
// A swamp's murky water (teal-olive, darker than its mud): shallow, deep, and its duckweed.
const vec3 BOG = vec3(0.20, 0.29, 0.28);
const vec3 BOG_DEEP = vec3(0.11, 0.18, 0.19);
const vec3 SCUM = vec3(0.47, 0.50, 0.27);

const vec3 SURF[23] = vec3[23](
    vec3(0.44, 0.55, 0.29), // grass
    vec3(0.36, 0.42, 0.24), // forest floor
    vec3(0.64, 0.60, 0.36), // dry grass
    vec3(0.85, 0.76, 0.55), // sand
    vec3(0.91, 0.93, 0.96), // snow
    vec3(0.50, 0.49, 0.46), // rock
    vec3(0.33, 0.29, 0.21), // mud
    vec3(0.27, 0.25, 0.24), // ash
    vec3(0.89, 0.87, 0.83), // salt
    vec3(0.52, 0.42, 0.29), // dirt
    vec3(0.30, 0.50, 0.52), // shallow
    vec3(0.15, 0.29, 0.38), // deep
    vec3(1.00, 0.45, 0.10), // lava
    vec3(0.77, 0.87, 0.93), // ice
    vec3(0.66, 0.62, 0.55), // cobble
    vec3(0.60, 0.48, 0.33), // road (packed earth)
    vec3(0.55, 0.40, 0.25), // planks
    vec3(0.58, 0.50, 0.38), // under a building (roofs are drawn as vectors)
    vec3(0.66, 0.62, 0.36), // field
    vec3(0.62, 0.59, 0.53), // stairs (dressed stone)
    vec3(0.76, 0.71, 0.60), // gravel (a park's paths)
    vec3(0.53, 0.53, 0.37), // tundra grass (sedge and moss)
    vec3(0.37, 0.30, 0.24)  // scorched rock (round a lava lake; drawn graded by `scorchLook` near a crater)
);

// A field's colour by its crop, over SURF[18] (`town::fields::Crop`).
const vec3 CROP[6] = vec3[6](
    vec3(1.14, 1.02, 0.82), // wheat
    vec3(1.16, 1.12, 1.18), // barley
    vec3(0.74, 0.94, 0.80), // green corn
    vec3(0.60, 0.78, 0.68), // beans and roots
    vec3(0.80, 0.66, 0.74), // ploughed
    vec3(0.84, 0.99, 1.06)  // flax
);

// The nearest active crater: [0] (x, y, lava radius, scorch radius) in the chunk's squares (lava
// radius 0: none), [1] (edge phase, 0, 0, 0). Its lake and ring are drawn from their edges, not
// the squares (`BattlemapLayer`, `volcano::lava_at`).
uniform vec4 uCrater[2];

// Lava lakes (the same functions in terrain.frag: keep the two copies alike, so the far map and the
// battlemap draw one lake). A crater edge's radius (a share of its nominal one) at angle a round
// the centre: `volcano::crater_edge`, whose EDGE_WAVES these literals mirror.
float craterEdge(float a, float ph) {
    const float TAU = 6.2831853;
    return 1.0 + 0.08 * sin(3.0 * a + TAU * fract(ph)) + 0.05 * sin(5.0 * a + TAU * fract(ph + 0.618034))
        + 0.035 * sin(8.0 * a + TAU * fract(ph + 1.236068)) + 0.02 * sin(13.0 * a + TAU * fract(ph + 1.854102))
        + 0.01 * sin(21.0 * a + TAU * fract(ph + 2.472136));
}

float lavaHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

float lavaNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(lavaHash(i), lavaHash(i + vec2(1.0, 0.0)), f.x), mix(lavaHash(i + vec2(0.0, 1.0)), lavaHash(i + vec2(1.0, 1.0)), f.x), f.y);
}

// The lake at p (from its centre, in lava radii), e ft inside its shore, a pixel px ft, its radius
// rPx pixels: flat orange-red, a few big dark crust plates (cells a tenth of the radius) with a thin
// bright seam round each (none near the shore), a flat hot rim inside a thin dark crust line along
// the shore. Plates fade out when their cells are a few pixels (a small lake is a plain glowing spot).
vec3 lavaLook(vec2 p, float e, float px, float rPx) {
    vec2 c = p * 10.0;
    float cellPx = rPx / 10.0;
    float n = 0.8 * lavaNoise(c + 3.1) + 0.2 * lavaNoise(c * 1.9 + 7.7);
    float thr = 0.74 + 0.3 * (1.0 - smoothstep(15.0, 70.0, e));
    float pa = 0.4 / max(cellPx, 1.0);
    float plate = smoothstep(thr - pa, thr + pa, n);
    float seam = smoothstep(thr - 0.015 - pa, thr - 0.015 + pa, n) - plate;
    float pf = smoothstep(3.0, 8.0, cellPx);
    vec3 col = vec3(0.90, 0.36, 0.12);
    col = mix(col, vec3(1.0, 0.68, 0.26), 1.0 - smoothstep(7.0, 7.0 + max(px, 3.0), e));
    col = mix(col, vec3(0.38, 0.18, 0.12), plate * pf);
    col = mix(col, vec3(1.0, 0.76, 0.34), seam * pf * 0.9);
    float lw = max(1.2, 0.8 * px);
    return mix(col, vec3(0.24, 0.11, 0.07), 1.0 - smoothstep(lw, lw + px, e));
}

// Drawn lava's field at p (chunk squares; `battlemap::Chunk::lava_field`, bilinear between square
// centres, the same values in every chunk it reaches): (ft inside its shore, ft inside its scorched
// rock's outer edge), each within ±32. Sampled only where uLava is set.
const float LAVA_HALO = 5.0;
vec2 lavaField(vec2 p) {
    return texture(uLavaF, (p + LAVA_HALO) / (N + 2.0 * LAVA_HALO)).rg * 63.75 - 32.0;
}

// How deep in drawn lava p (chunk squares) lies, in squares, up to 6.
float lavaDepth(vec2 p) {
    return clamp(lavaField(p).x / 5.0, 0.0, 6.0);
}

// Drawn lava's crust plates at w (world squares, wrapped at 512 as the noise offset is) / q (the
// chunk's): cells of 8 squares, under half of them holding a plate, a lobed round 1.5 to 3 squares
// across its middle, kept 1.5 squares clear of the shore all round (its middle's depth, from the
// field, so a plate by a chunk's edge is the same in both), so a narrow
// river carries a few small ones or none and none spans it. (plate, thin hot seam round it).
vec2 lavaPlates(vec2 w, vec2 q, float aaSq) {
    vec2 cell = floor(w / 8.0);
    vec2 best = vec2(0.0);
    for (int k = 0; k < 9; k++) {
        vec2 cc = cell + vec2(float(k % 3 - 1), float(k / 3 - 1));
        vec2 id = mod(cc, 64.0);
        if (lavaHash(id * 1.7 + 11.0) > 0.45) continue;
        vec2 v = w - (cc + 0.2 + 0.6 * vec2(lavaHash(id + 3.3), lavaHash(id + 7.9))) * 8.0;
        float rMax = 1.5 + 1.5 * lavaHash(id + 5.1);
        float l = length(v);
        if (l > 1.3 * rMax + 0.4) continue;
        float r = min(rMax, lavaDepth(q - v) - 1.5);
        if (r < 0.8) continue;
        float a = atan(v.y, v.x);
        float ph = 6.2832 * lavaHash(id + 9.4);
        float e = r * (1.0 + 0.16 * sin(3.0 * a + ph) + 0.08 * sin(5.0 * a + 2.0 * ph)) - l;
        float plate = smoothstep(-aaSq, aaSq, e);
        best = max(best, vec2(plate, smoothstep(-0.2 - aaSq, -0.2 + aaSq, e) - plate));
    }
    return best;
}

// (Roadmap 7, 199) Lava drawn by hand (no crater's centre): `lavaLook`'s colours, its plates
// `lavaPlates`, e ft inside its shore (`lavaD`, from its field), a pixel px ft.
vec3 drawnLavaLook(vec2 w, vec2 q, float e, float px) {
    float aaSq = px / 5.0;
    vec2 ps = lavaPlates(w, q, aaSq);
    float plate = ps.x;
    float seam = ps.y;
    float pf = smoothstep(1.0, 3.0, 1.0 / max(aaSq, 1e-3));
    vec3 col = vec3(0.90, 0.36, 0.12);
    col = mix(col, vec3(1.0, 0.68, 0.26), 1.0 - smoothstep(3.5, 3.5 + max(px, 2.0), e));
    col = mix(col, vec3(0.38, 0.18, 0.12), plate * pf);
    col = mix(col, vec3(1.0, 0.76, 0.34), seam * pf * 0.9);
    float lw = max(1.0, 0.8 * px);
    return mix(col, vec3(0.24, 0.11, 0.07), 1.0 - smoothstep(lw, lw + px, e));
}

// Scorched rock round a lake, t 0 at its shore to 1 at the ring's outer edge: burnt brown-grey,
// lighter outward.
vec3 scorchLook(float t) {
    return mix(vec3(0.30, 0.21, 0.16), vec3(0.45, 0.39, 0.33), t);
}

// v63 countryside: the field square's furrows under the pixel (`town::fields::square_byte`: angle in
// 64ths of a half turn, mode << 6: 0 arable, 1 open-field strips, 2 fallow), set in main.
float gField = 0.0;


float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

// Value noise from the shared lattice texture (period 512): linear filtering at
// smoothstep-warped coordinates interpolates exactly like the smoothstep blend of 4 corners.
float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return texture(uNoise, (i + f + 0.5) / 512.0).r;
}

float fbm3(vec2 p) {
    return 0.55 * vnoise(p) + 0.3 * vnoise(p * 2.13 + 7.1) + 0.15 * vnoise(p * 4.37 + 3.3);
}

vec4 dataAt(ivec2 s) {
    vec4 d = texelFetch(uData, clamp(s + uRim, ivec2(0), ivec2(int(N) - 1 + 2 * uRim)), 0) * 255.0;
    // (A field's crop, `town::fields::Crop`, lies above its surface: moved above its furrows.)
    int r = int(d.r + 0.5);
    d.r = float(r & 31);
    d.a += float((r >> 5) * 256);
    return d;
}

// A swamp's water mark at square s (4th data byte 255 on natural ground and water, `battlePrep`; a
// building's id is at most 254, and its roof squares show a neighbour's ground), and the same only
// on its water squares.
vec2 swampAt(ivec2 s) {
    vec4 v = dataAt(s);
    int r = int(v.r + 0.5);
    float m = r <= 11 && v.a > 254.5 ? 1.0 : 0.0;
    return vec2(m, r >= 10 ? m : 0.0);
}

// The swamp mark at p (squares), bilinear between the four nearest square centres (raw: the caller
// sharpens it, so swamp water meets a river's along a wavering line, not a square-sized smudge);
// y: the mark of its water squares alone, which fades into a river's at a pool's mouth.
vec2 swampMurk(vec2 p) {
    vec2 c = p - 0.5;
    ivec2 i = ivec2(floor(c));
    vec2 f = c - floor(c);
    vec2 a = mix(swampAt(i), swampAt(i + ivec2(1, 0)), f.x);
    vec2 b = mix(swampAt(i + ivec2(0, 1)), swampAt(i + ivec2(1, 1)), f.x);
    return mix(a, b, f.y);
}

float tierDiff(float nb, float own) {
    return mod(nb - own + 128.0, 256.0) - 128.0;
}

vec2 heightsAt(vec2 q) {
    return texture(uHeights, (q + 1.0) / (N + 2.0)).rg + uBase;
}

// Road coverage (0..1) and mean kind (0 earth, 0.5 cobbles, 1 deck), bilinear.
vec2 roadAt(vec2 q) {
    vec2 r = texture(uHeights, (q + 1.0) / (N + 2.0)).ba;
    return vec2(r.x, r.y / max(r.x, 1e-3));
}

// One cobblestone, painted: v its surface's tilt (the way out from its middle, length 0 there to
// about 1 at its rim), hs its hash, joint the joint round it, aa a pixel in v. Three close flat
// tones (lit crescent on the NW, mid, shade crescent on the SE), no grain, each stone one of three
// value steps; the joint a mid-tone a step below the stone, never ink. About a third of the stones
// get a hand-drawn ink stroke on their SE rim, the rest none. Below about 25 px a square the
// crescents are a quarter and the joints a fifth softer, so the 5-ft grid wins over them.
vec3 stoneLook(vec3 col, vec2 v, float hs, float joint, float aa) {
    vec3 st = col * (0.955 + 0.045 * floor(hs * 2.999));
    float side = dot(v, vec2(-0.7071));
    float lit = smoothstep(0.42 - aa, 0.42 + aa, side);
    float shade = smoothstep(0.38 - aa, 0.38 + aa, -side);
    st *= 1.0 + (0.06 * lit - 0.12 * shade) * mix(0.75, 1.0, smoothstep(20.0, 25.0, uPxPerSq));
    joint *= mix(0.8, 1.0, smoothstep(20.0, 28.0, uPxPerSq));
    vec3 c = mix(st, col * 0.86, joint);
    float stroke = step(0.667, fract(hs * 13.7)) * smoothstep(0.2, 0.6, -side);
    return mix(c, INK, joint * stroke * 0.55);
}

// Cobbles (surface 14). Streets: round and oval stones of even size (0.85 to 1.15 times about half a
// square) in loose courses: rows offset by half a stone, gently wobbling, each stone an ellipse of its
// own radius, stretch and turn (near the course's line) round its jittered point (2 x 2 taps); the
// joints are the gaps between the ellipses (wider where three meet). Plazas and market squares (fan):
// segmental arcs ("Bogenpflaster"), fans 3.2 squares across laid in a scale pattern, six rows of
// rounded setts to a fan (their rows a little wider or narrower fan row by fan row, and hand-wobbled),
// short radial joints between the setts of a row; the rows soft tone steps, only every third arc a
// thin mid-dark line. Both lattices' periods divide the noise offset's
// 512 squares, so chunks meet seamlessly. Below a few px a stone the detail fades to the stones'
// mean, as it does by the paving's edge (fade 0 there).
// How much the stones show (0 flat paving), for the grid's weight.
float gStones = 0.0;

vec3 cobbles(vec3 col, vec2 w, bool fan, float fade) {
    vec3 flat_ = col * 0.95;
    float px = (fan ? 0.5333 : 0.5714) * uPxPerSq;
    // (Stones gone by ~5 px, so at town zoom the 5-ft grid reads over the paving.)
    float show = smoothstep(5.0, 10.0, px) * fade;
    gStones = show;
    if (show <= 0.0) return flat_;
    float jw = max(0.5, 0.035 * px);
    vec3 stone;
    if (fan) {
        // Fans' middles in rows half a fan apart, every other row offset by half; the point is in
        // the nearest fan of the row below it if that reaches it, else of its own row.
        vec2 p = w * 0.3125;
        float row = floor(p.y * 2.0) + 1.0;
        float off = 0.5 * mod(row, 2.0);
        vec2 c = vec2(floor(p.x - off + 0.5) + off, row * 0.5);
        // (The fans' round edges wobble by hand, a fiftieth of a fan.)
        float wob = vnoise(w * 1.3 + 7.0) - 0.5;
        float rim = 0.5 + 0.04 * wob;
        if (dot(p - c, p - c) > rim * rim) {
            row -= 1.0;
            off = 0.5 - off;
            c = vec2(floor(p.x - off + 0.5) + off, row * 0.5);
        }
        // The arcs are rings round the tip of the fan's visible part (half a fan below its middle,
        // where the two fans in front of it meet), so its round edge is an arc and its rings meet the
        // fans in front at their edges.
        vec2 o = p - c - vec2(0.0, 0.5);
        float len = length(o) + 1e-5;
        vec2 n = o / len;
        float rr = len * 6.0 * (0.9 + 0.2 * hash21(vec2(mod(row, 320.0), 5.0))) + wob * 0.5;
        float k = floor(rr);
        float fr = rr - k;
        float hf = hash21(mod(c * 2.0, 320.0));
        // Along the arc, in setts half again as long as a row is wide, offset row by row.
        float t = atan(o.x, -o.y) * (k + 0.5) / 1.5 + fract(hf * 7.0 + k * 0.37) * 2.0;
        float ft = fract(t);
        // A sett: joints only across the row (radial, softer under 25 px a square, so no fine
        // crosshatch with the grid); the rows part by a soft tone step, every third arc a thin
        // mid-dark line.
        float joint = (1.0 - smoothstep(jw - 0.5, jw + 0.5, min(ft, 1.0 - ft) * 1.5 * px)) * mix(0.6, 1.0, smoothstep(20.0, 28.0, uPxPerSq));
        vec2 v = vec2(-n.y, n.x) * (ft - 0.5) * 2.0 + n * (fr - 0.5) * 0.9;
        vec3 rowCol = col * (1.0 + 0.045 * (mod(k, 2.0) - 0.5));
        stone = stoneLook(rowCol, v, hash21(vec2(floor(t) + 31.0 * k, hf * 97.0)), joint, 2.0 / px);
        float ka = floor(rr + 0.5);
        float arc = step(2.5, mod(ka + 300.0, 3.0)) * (1.0 - smoothstep(0.3, 0.9, abs(rr - ka) * px));
        // The fan's round edge one of the lines, a little bolder.
        float edge = (rim - distance(p, c)) * 6.0 * px;
        arc = max(arc, 1.0 - smoothstep(jw, jw + 1.0, edge));
        stone = mix(stone, col * 0.72, arc * 0.85);
    } else {
        vec2 p = w * 1.75;
        float rb = floor(p.y - 0.5);
        float s1 = -9.0;
        float s2 = -9.0;
        vec2 v1 = vec2(0.0);
        float h1 = 0.0;
        for (int k = 0; k < 4; k++) {
            // Course r (every other one offset by half a stone), its two stones nearest the point.
            float r = rb + float(k >> 1);
            float off = 0.5 * mod(r, 2.0);
            vec2 c = vec2(floor(p.x - off - 0.5) + float(k & 1), r);
            float h = hash21(mod(c, 896.0));
            // (The course's wobble: a wave of 512 / 170 squares, so chunks still meet.)
            float cx = c.x + 0.5 + off;
            float wy = 0.12 * sin(cx * (2.0862 / 1.75) + 6.2832 * hash21(vec2(mod(r, 896.0), 3.0)));
            vec2 o = p - vec2(cx, r + 0.5 + wy) - (vec2(h, fract(h * 37.1)) - 0.5) * vec2(0.24, 0.1);
            // Its own turn (within 20 degrees of the course), stretch (oval up to 1.15 : 1) and
            // radius (0.43 to 0.58 a cell).
            float ang = (fract(h * 41.0) - 0.5) * 0.7;
            vec2 ax = vec2(cos(ang), sin(ang));
            float isx = 1.0 / (1.0 + 0.15 * fract(h * 7.3));
            vec2 m = vec2(dot(o, ax) * isx, dot(o, vec2(-ax.y, ax.x)));
            float rad = 0.5 * (0.85 + 0.3 * fract(h * 3.1));
            // How far inside its rim (negative outside it).
            float s = rad - length(m);
            if (s > s1) {
                s2 = s1;
                s1 = s;
                // The dome's tilt: the ellipse's own gradient, its length the way to the rim.
                v1 = (ax * (m.x * isx) + vec2(-ax.y, ax.x) * m.y) / rad;
                h1 = h;
            } else {
                s2 = max(s2, s);
            }
        }
        // Inside its own ellipse and off the joint with an overlapping neighbour, the corner between
        // the two rounded off.
        float a2 = 0.5 * (s1 - s2);
        float hk = max(0.12 - abs(s1 - a2), 0.0) / 0.12;
        float gap = min(s1, a2) - hk * hk * 0.03;
        float joint = 1.0 - smoothstep(jw - 0.5, jw + 0.5, gap * px);
        stone = stoneLook(col, v1, fract(h1 * 19.7), joint, 2.5 / px);
    }
    return mix(flat_, stone, show);
}

// Every surface but the cobbles.
vec3 groundColor(int s, vec2 w) {
    vec3 base = SURF[s];
    float m = fbm3(w * 0.45);
    float fine = vnoise(w * 3.1);
    vec3 col = base * (0.82 + 0.3 * m) * (0.94 + 0.12 * fine);
    if (s == 0 || s == 2 || s == 21) {
        // Grass: tufts of lighter and darker blades.
        float blades = vnoise(w * 7.0 + vec2(0.0, w.x * 0.3));
        col = mix(col, col * vec3(1.15, 1.18, 1.05), smoothstep(0.65, 0.9, blades) * 0.6);
        col = mix(col, col * 0.8, smoothstep(0.7, 0.95, vnoise(w * 5.3 + 11.0)) * 0.5);
    } else if (s == 1) {
        // Leaf litter.
        float litter = vnoise(w * 6.0);
        col = mix(col, vec3(0.46, 0.36, 0.20), smoothstep(0.7, 0.9, litter) * 0.6);
    } else if (s == 3) {
        // Sand ripples.
        col *= 0.95 + 0.07 * sin(w.x * 2.6 + w.y * 0.9 + 4.0 * vnoise(w * 0.4));
    } else if (s == 5) {
        // Rock: cracks.
        float c = abs(vnoise(w * 1.7) - 0.5);
        col = mix(col, col * 0.6, 1.0 - smoothstep(0.0, 0.035, c));
    } else if (s == 15) {
        // Packed earth with two worn cart ruts along the dominant direction of the grain.
        float rut = vnoise(w * vec2(0.8, 4.0)) * vnoise(w * vec2(4.0, 0.8));
        col = mix(col, col * 0.78, smoothstep(0.35, 0.6, rut) * 0.6);
        col = mix(col, vec3(0.46, 0.44, 0.40), smoothstep(0.82, 0.95, vnoise(w * 6.0)) * 0.5);
    } else if (s == 16) {
        // Deck planks with dark seams and nail heads.
        float p = w.y * 2.5;
        float seam = 1.0 - smoothstep(0.0, 0.08, min(fract(p), 1.0 - fract(p)));
        col *= 0.85 + 0.25 * hash21(vec2(floor(p), floor(w.x * 0.4 + hash21(vec2(floor(p), 3.0)) * 7.0)));
        col = mix(col, INK, seam * 0.7);
    } else if (s == 19) {
        // Dressed stone: coarse slabs with faint joints.
        vec2 c = w * vec2(1.1, 1.6);
        c.x += 0.5 * mod(floor(c.y), 2.0);
        vec2 g = fract(c) - 0.5;
        float slab = smoothstep(0.5, 0.44, max(abs(g.x), abs(g.y)));
        col = mix(col * 0.8, col * (0.94 + 0.12 * hash21(floor(c))), slab);
    } else if (s == 20) {
        // Gravel: fine pebbles, light and dark, a little raked.
        float peb = hash21(floor(w * 9.0));
        col = mix(col, col * (0.86 + 0.28 * peb), 0.55);
        col = mix(col, col * 0.84, smoothstep(0.6, 0.85, vnoise(w * 1.6)) * 0.35);
    } else if (s == 18) {
        // Crop rows along the field's furrows (v63 countryside); fallow rows faint, the ground
        // browner. (0.68: an open field's strips are fields of their own, `town::country`.)
        int fb = int(gField + 0.5);
        int mode = (fb >> 6) & 3;
        int crop = fb >> 8;
        // (0.68: corn gold, pale or green; beans dark; bare plough; flax.)
        if (mode != 2) col *= CROP[clamp(crop, 0, 5)];
        float ang = float(fb & 63) * (3.14159265 / 64.0);
        float across = dot(w, vec2(-sin(ang), cos(ang)));
        // (Two flat tones, ridge and furrow, a narrow soft step between: painted, not noise.)
        float row = abs(fract(across * 0.9 + 0.2 * vnoise(w * 0.3)) - 0.5);
        col = mix(col * (mode == 2 ? 0.95 : 0.9), col * 1.03, smoothstep(0.15, 0.31, row));
        if (mode == 2) {
            col = mix(col, vec3(0.56, 0.46, 0.33), 0.38);
        }
    } else if (s == 8) {
        // Salt crust polygons.
        float c = abs(vnoise(w * 2.2) - vnoise(w * 2.2 + 5.0));
        col = mix(col, col * 0.82, 1.0 - smoothstep(0.0, 0.05, c));
    }
    return col;
}

vec3 surfaceColor(int s, vec2 w, bool fan, float fade) {
    // Painted, not photo: only a faint wash of the ground's mottling, the city's tone.
    if (s == 14) return cobbles(SURF[14] * (0.94 + 0.1 * fbm3(w * 0.45)) * uStone, w, fan, fade);
    return groundColor(s, w);
}

// Flights of steps crossing the chunk: per axis (bottom, top) and (half width, start up the
// flight, tread depth, 0), in squares.
uniform vec4 uStairs[128];
uniform float uStairN;

// Roadmap 7 (177) steps, in the sprites' cartoon style: each tread a flat top tone with a lit nosing
// at its front (downhill) edge under a bold ink line, the riser above it a flat shaded band (lighter
// where it faces the upper-left light), in the props' palettes: dressed stone (`atlas` STONE) laid in
// a few broad blocks on a street's flight, timber (`atlas` WOOD) boards on a narrow footpath's (axis
// `w` 1). The flight's sides are the street's own edge; the 5-ft grid stays off it (`gStair`). Where the treads
// would crowd on screen they are drawn two, four... at a time, so a flight reads as steps at any
// zoom. Fades out where the ground is a cliff.
const vec3 STEP_STONE_TOP = vec3(0.64, 0.60, 0.54);
const vec3 STEP_STONE_LIT = vec3(0.80, 0.76, 0.68);
const vec3 STEP_STONE_RISE = vec3(0.45, 0.42, 0.38);
const vec3 STEP_WOOD_TOP = vec3(0.60, 0.46, 0.30);
const vec3 STEP_WOOD_LIT = vec3(0.74, 0.60, 0.40);
const vec3 STEP_WOOD_RISE = vec3(0.37, 0.26, 0.15);
// How much of the pixel the steps cover (the grid leaves it alone there).
float gStair = 0.0;
// How much of the pixel a flight's steps may cover, by the paving's soft edge (-1: not at one).
float gEdge = -1.0;
vec3 treads(vec3 col, vec2 q, float steep) {
    float best = 1e9;
    vec4 axis = vec4(0.0);
    vec4 more = vec4(0.0);
    for (int i = 0; i < 64; i++) {
        if (float(i) >= uStairN) break;
        vec4 a = uStairs[2 * i];
        vec4 m = uStairs[2 * i + 1];
        vec2 ba = a.zw - a.xy;
        float len = max(length(ba), 1e-4);
        vec2 u = ba / len;
        vec2 pa = q - a.xy;
        float t = dot(pa, u);
        // Outside the axis's ends or its width (a little slack for the warped squares).
        float out_ = max(max(-t, t - len), abs(pa.x * u.y - pa.y * u.x) - m.x);
        if (out_ < best) {
            best = out_;
            axis = a;
            more = m;
        }
    }
    if (best > 0.6) return col;
    vec2 u = normalize(axis.zw - axis.xy);
    vec2 pa = q - axis.xy;
    // Treads drawn n at a time (a power of two) so each is at least ~9 px deep on screen.
    float n = exp2(max(0.0, ceil(log2(9.0 / max(more.z * uPxPerSq, 0.1)))));
    float depth = more.z * n;
    float tAlong = dot(pa, u);
    float x = (more.y + tAlong) / depth;
    float fr = fract(x);
    float step_ = floor(x);
    float px = depth * uPxPerSq;
    float show = 1.0 - steep;
    float aa = 1.0 / max(px, 1.0);
    bool wood = more.w > 0.5;
    // The ground's light and shade under the flat tones (its hillshade, the edge's blend).
    float lum = dot(col, vec3(0.333));
    float shade = clamp(lum / dot(SURF[19], vec3(0.333)), 0.75, 1.2);
    vec3 top = wood ? STEP_WOOD_TOP : STEP_STONE_TOP;
    vec3 lit = wood ? STEP_WOOD_LIT : STEP_STONE_LIT;
    vec3 rise = wood ? STEP_WOOD_RISE : STEP_STONE_RISE;
    // A riser looks downhill: lighter where that faces the light (upper left).
    rise = mix(rise, mix(rise, top, 0.45), clamp(dot(-u, vec2(-0.7071)), 0.0, 1.0));
    // Across the flight: stone in broad blocks (about a square and a half, offset tread by tread),
    // timber as one board per tread, its grain a faint line along it.
    float across = (pa.x * u.y - pa.y * u.x);
    float bw = wood ? 1e3 : 1.6;
    float ab = across / bw + hash21(vec2(step_, 7.0));
    top *= 0.95 + 0.1 * hash21(vec2(step_, floor(ab)));
    // Front to back: nosing (lit), tread top, riser (shaded), with crisp edges.
    float nose = 1.0 - smoothstep(0.16 - aa, 0.16 + aa, fr);
    float riser = smoothstep(0.7 - aa, 0.7 + aa, fr);
    vec3 c = mix(mix(top, lit, nose), rise, riser) * shade;
    // A thin dark line where the tread meets the riser, and the block joints over the top only.
    float back = 1.0 - smoothstep(0.0, 1.2, abs(fr - 0.7) * px);
    c = mix(c, INK, back * 0.2);
    if (!wood) {
        float jd = min(fract(ab), 1.0 - fract(ab)) * bw * uPxPerSq;
        float joint = (1.0 - smoothstep(0.6, 1.4, jd)) * (1.0 - riser);
        c = mix(c, INK, joint * 0.4);
    } else {
        float grain = 1.0 - smoothstep(0.3, 1.0, abs(fr - 0.42) * px);
        c = mix(c, rise, grain * 0.35);
    }
    // The bold ink line at each tread's front edge: about a twentieth of the tread, 1-3 px.
    float d = min(fr, 1.0 - fr) * px;
    float hw = clamp(0.06 * px, 1.0, 3.0);
    float ink = 1.0 - smoothstep(hw - 0.5, hw + 0.5, d);
    c = mix(c, INK, ink * 0.9);
    // The flight's sides are the street's own edge (the paving's soft lap with the ground, the
    // darker rim beside it, no ink line): the steps stop where the paving does, `gEdge`. Where
    // there is no such edge (by a wall, say) they stop at the flight's width.
    float sideD = (abs(across) - more.x) * uPxPerSq;
    float inside = gEdge >= 0.0 ? gEdge : 1.0 - smoothstep(-0.5, 0.5, sideD);
    float endOut = max(-tAlong, tAlong - length(axis.zw - axis.xy));
    float k = show * (1.0 - smoothstep(0.0, 0.35, endOut)) * inside;
    gStair = k;
    return mix(col, c, k);
}

// Roadmap 7 (170) cliffs, in the sprites' cartoon style: a dark matte rock face in three tones by
// which way it looks (lit from the upper left), a few big bands down it (a pale ledge, an ink lip,
// a shaded band under it), bold cracks, a lit rim under an ink line along its top, a shadow at its
// foot and big loose stones on its scree (data bit 4: `battlemap::cliff`, where it is hard going).
const float CLIFF_T = 1.2;
const vec3 ROCK_LIT = vec3(0.60, 0.55, 0.47);
const vec3 ROCK_MID = vec3(0.45, 0.41, 0.36);
const vec3 ROCK_SHADE = vec3(0.33, 0.30, 0.27);

// The face: tones and ledges. up the uphill unit vector, face 0..1 how much is rock.
vec3 cliffFace(vec3 col, vec2 w, float h, vec2 up, float slope, float face, float aa) {
    float facing = dot(-up, vec2(-0.7071));
    float lit = smoothstep(0.2 - 0.06, 0.2 + 0.06, facing);
    float shd = smoothstep(0.2 - 0.06, 0.2 + 0.06, -facing);
    vec3 rock = mix(mix(ROCK_MID, ROCK_LIT, lit), ROCK_SHADE, shd);
    // Big bands down the face, three to five squares across (their height interval doubles with
    // the grade, so a steeper face's ledges are a subset of a gentler one's): each topped by a pale
    // ledge (a third to half a square wide, wavering) with an ink lip, the face under the lip in its
    // shade, each band one of three close value steps; about one ledge in four left out, each broken
    // off here and there along the cliff. Bold cracks down the fall line, a few squares apart.
    float ledges = smoothstep(1.0, 1.4, slope);
    if (ledges > 0.0) {
        float iv = 20.0 * exp2(max(0.0, ceil(log2(slope * 5.0 * 4.0 / 20.0))));
        float tl = (h - uSea + iv * (0.3 * vnoise(w * 0.05) + 0.1 * vnoise(w * 0.19) - 0.2)) / iv;
        float band = floor(tl);
        float fr = fract(tl);
        // Squares across one band, and the distances (squares) to its foot and top.
        float run = max(slope * 5.0 / iv, 1e-3);
        float above = fr / run, below = (1.0 - fr) / run;
        // Its foot is the lip of the ledge below (`band`), its top the lip of the one above, keyed by
        // height so every interval agrees on the ledges they share.
        float keyLo = floor(band * iv / 20.0 + 0.5), keyHi = floor((band + 1.0) * iv / 20.0 + 0.5);
        float onLo = step(0.33, hash21(vec2(keyLo, 7.0))) * smoothstep(0.38, 0.48, vnoise(w * 0.14 + keyLo * 1.7));
        float onHi = step(0.33, hash21(vec2(keyHi, 7.0))) * smoothstep(0.38, 0.48, vnoise(w * 0.14 + keyHi * 1.7));
        float lw = max(0.05, 1.4 * aa);
        float tread = 0.26 + 0.14 * vnoise(w * 0.3 + keyLo);
        rock *= 1.0 + ledges * 0.07 * (floor(hash21(vec2(band, 3.0)) * 2.999) - 1.0);
        // (Face under the upper lip in shade, darkest right under it.)
        rock = mix(rock, rock * 0.72, (1.0 - smoothstep(0.15, 0.75, below)) * onHi * ledges);
        // Cracks: a stroke every two to three squares across the face, in runs, darkest at the top.
        float across = dot(w, vec2(-up.y, up.x)) * 0.4 + 0.35 * vnoise(w * 0.3);
        float cw = max(0.06, 0.9 * aa);
        float crack = 1.0 - smoothstep(cw, cw + aa, abs(fract(across) - 0.5) * 2.5);
        float runs = smoothstep(0.42, 0.55, vnoise(vec2(floor(across) * 3.1, dot(w, up) * 0.4)));
        rock = mix(rock, rock * 0.58, crack * runs * ledges * (1.0 - onLo * step(above, tread + lw)));
        rock = mix(rock, ROCK_LIT * 1.06, (1.0 - smoothstep(tread, tread + aa, above)) * onLo * ledges);
        rock = mix(rock, INK, (1.0 - smoothstep(lw, lw + aa, above)) * onLo * ledges * 0.85);
    }
    return mix(col, rock, face);
}

// Scree: loose stones on its scree squares, a big one in about half the squares and small ones in
// their quarters (each inside its own square, so chunks need no neighbour), thinner away from the
// foot (fade 1 at it); NW crescent lit, SE shaded, inked, a soft shadow to the SE.
float screeStone(vec2 w, float cell, float rmin, float rmax, float density, float aa, out vec3 st, out float sh) {
    sh = 0.0;
    vec2 c = floor(w / cell);
    float hs = hash21(mod(c + cell * 101.0, 896.0));
    if (hs > density) return 0.0;
    vec2 ctr = (c + 0.5 + (vec2(hash21(mod(c + 31.0, 896.0)), hash21(mod(c + 57.0, 896.0))) - 0.5) * 0.12) * cell;
    float r = mix(rmin, rmax, fract(hs * 17.3));
    vec2 v = (w - ctr) / r;
    float px = aa / r;
    sh = 1.0 - smoothstep(0.75, 1.0, length(v - vec2(0.22)));
    float dist = length(v) * (1.0 + 0.1 * sin(atan(v.y, v.x) * 3.0 + hs * 40.0));
    float inside = 1.0 - smoothstep(1.0 - px, 1.0, dist);
    if (inside <= 0.0) return 0.0;
    st = mix(ROCK_MID, ROCK_LIT, step(0.5, fract(hs * 5.1)) * 0.6 + 0.3);
    float side = dot(v, vec2(-0.7071));
    st = mix(st, ROCK_LIT * 1.1, smoothstep(0.3 - px, 0.3 + px, side) * 0.8);
    st = mix(st, ROCK_SHADE, smoothstep(0.25 - px, 0.25 + px, -side));
    float lw = max(0.03, 0.9 * aa) / r;
    st = mix(st, INK, smoothstep(1.0 - lw - px, 1.0 - lw, dist));
    return inside;
}

vec3 scree(vec3 col, vec2 w, float fade, float aa) {
    vec3 st;
    float sh;
    float a = screeStone(w, 1.0, 0.3, 0.4, 0.45 + 0.4 * fade, aa, st, sh);
    col *= 1.0 - 0.3 * sh;
    if (a > 0.0) return mix(col, st, a);
    a = screeStone(w, 0.5, 0.12, 0.2, 0.3 + 0.35 * fade, aa, st, sh);
    col *= 1.0 - 0.3 * sh;
    return mix(col, st, a);
}

void main() {
    vec2 q = vLocal * N;
    vec2 w = q + uNoiseOff;
    float aa = 1.0 / max(uPxPerSq, 1.0);

    // Organic boundaries between surface types: warp the square lookup.
    vec2 warp = vec2(vnoise(w * 0.9), vnoise(w * 0.9 + 17.0)) - 0.5;
    ivec2 sw = ivec2(floor(q + warp * 0.7));
    vec4 dw = dataAt(sw);
    int surf = int(dw.r + 0.5);
    // A plaza or market square (bit 64): its cobbles laid in fans.
    bool plaza = (int(dw.g + 0.5) & 64) != 0;

    ivec2 sq = ivec2(floor(q));
    // On a flight of steps: its squares warped or not (so the treads end at their own inked sides,
    // not at the warped boundary).
    bool onStair = surf == 19 || int(dataAt(sq).r + 0.5) == 19;
    // Roads: smooth edges from filtered coverage instead of square steps.
    vec2 road = roadAt(q);
    float cov = road.x + (vnoise(w * 2.3) - 0.5) * 0.12;
    bool onRoad = cov > 0.5;
    // A cobbled road across a plaza is laid in its fans, no verge: no seams across the square.
    bool roadInPlaza = plaza && road.y >= 0.25 && road.y < 0.75;
    if (onRoad) {
        surf = road.y < 0.25 ? 15 : (road.y < 0.75 ? 14 : 16);
    } else if (((surf >= 14 && surf <= 16 || surf == 19) && road.x > 0.01) || (surf == 17 && dataAt(sq).a < 0.5)) {
        // Beside a road or building: the ground of a neighbouring square that is neither
        // (town streets and plazas away from roads keep their paving).
        int natural = 9;
        bool paved = false;
        for (int dy = -1; dy <= 1; dy++) {
            for (int dx = -1; dx <= 1; dx++) {
                int s = int(dataAt(sq + ivec2(dx, dy)).r + 0.5);
                if ((s < 14 || s == 18 || s == 21) && natural == 9) natural = s;
                paved = paved || s == 14 || s == 19;
            }
        }
        // In town the ground beside a road is the paved street, not dirt.
        surf = natural == 9 && paved ? 14 : natural;
    }
    // A park's gravel paths: smooth edges from the squares' bilinear coverage (as a road's), not
    // their steps; beside one, the ground of a neighbouring square that isn't gravel.
    float gravel = -1.0;
    if (!onRoad && uGravel > 0.5) {
        vec2 g = q - 0.5 + warp * 0.3;
        ivec2 gi = ivec2(floor(g));
        int s00 = int(dataAt(gi).r + 0.5);
        int s10 = int(dataAt(gi + ivec2(1, 0)).r + 0.5);
        int s01 = int(dataAt(gi + ivec2(0, 1)).r + 0.5);
        int s11 = int(dataAt(gi + ivec2(1, 1)).r + 0.5);
        vec4 on = vec4(s00 == 20, s10 == 20, s01 == 20, s11 == 20);
        if (dot(on, vec4(1.0)) > 0.0) {
            // (A tent 1.5 squares round over the 4 x 4 squares about the point: a slanting path's
            // steps smooth out.)
            float sum = 0.0;
            float wsum = 0.0;
            for (int j = -1; j <= 2; j++) {
                for (int i = -1; i <= 2; i++) {
                    vec2 dd = g - (vec2(gi + ivec2(i, j)) + 0.5) + 0.5;
                    float wt = max(0.0, 1.5 - abs(dd.x)) * max(0.0, 1.5 - abs(dd.y));
                    sum += wt * float(int(dataAt(gi + ivec2(i, j)).r + 0.5) == 20);
                    wsum += wt;
                }
            }
            gravel = sum / max(wsum, 1e-3) + (vnoise(w * 2.7) - 0.5) * 0.14;
            if (gravel > 0.5) {
                surf = 20;
            } else if (surf == 20) {
                surf = s00 != 20 ? s00 : (s10 != 20 ? s10 : (s01 != 20 ? s01 : s11));
            }
        }
    }
    // (Roadmap 7, 199) Lava drawn by hand (away from a crater): its shore from its field (`lavaField`,
    // smooth and the same across chunks), wobbling a little by the world's noise; lavaD: ft inside it
    // (drawn over the relief below; never on a bridge's deck or in water). Where the squares' warped
    // lookup gave lava past the shore: scorched rock, which the band below draws as it should be.
    float lavaD = -1e9;
    vec2 lf = vec2(-32.0);
    bool nearCrater = LAVA != 0 && uCrater[0].z > 0.0 && length(q - uCrater[0].xy) < 1.3 * uCrater[0].w;
    if (LAVA != 0 && uLava > 0.5 && !nearCrater) {
        lf = lavaField(q);
        if (lf.y > -20.0) {
            // An uneven hand-drawn shore: world-space swells (3-6 squares long, up to ~4 ft) and ripples
            // (~1 square, ~1.2 ft) displace the field's distances (the same shift for the shore and the
            // scorched band's edge, so the band keeps its width). The shift fades out where the field
            // clamps and is scaled by the local width (the deepest of four taps 2.5 squares round), so a
            // narrow river is only rippled, never pinched shut.
            float wmax = max(max(lf.x, lavaField(q + vec2(2.5, 0.0)).x), max(lavaField(q - vec2(2.5, 0.0)).x, max(lavaField(q + vec2(0.0, 2.5)).x, lavaField(q - vec2(0.0, 2.5)).x)));
            float wscale = clamp((wmax + 4.0) / 16.0, 0.15, 1.0);
            float taper = (1.0 - smoothstep(18.0, 28.0, -lf.y)) * (1.0 - smoothstep(18.0, 28.0, lf.x));
            float sw1 = vnoise(w * 0.19 + 13.0) + 0.5 * vnoise(w * 0.41 + 29.0) - 0.75;
            float rp = vnoise(w * 0.85 + 57.0) - 0.5;
            float disp = (sw1 * 8.0 + rp * 3.0) * wscale * taper;
            lf += disp;
        }
        if (lf.x > -4.0 && !(onRoad && road.y >= 0.75)) {
            float e = lf.x + (vnoise(w * 0.5 + 91.0) - 0.5) * 0.4;
            vec2 hq = heightsAt(q);
            if (hq.y <= hq.x) lavaD = e;
        }
        if (lavaD > 0.0) {
            surf = 12;
        } else if (surf == 12) {
            int s0 = int(dataAt(sq).r + 0.5);
            surf = s0 != 12 ? s0 : 22;
        }
    } else if (surf == 12 && !nearCrater) {
        surf = 22;
    }
    // Two natural grounds' edge, not the squares' steps: the pixel takes whichever of its own square's and
    // the heaviest other's weighs more over a tent on the 3 x 3 squares round it. (Only by such an edge, bit 128.)
    vec4 d = dataAt(sq);
    if (!onRoad && gravel < 0.0 && (int(d.g + 0.5) & 128) != 0 && (surf <= 9 || surf == 13 || surf == 21)) {
        vec2 g = q + warp * 0.6;
        ivec2 gi = ivec2(floor(g));
        int ss[9];
        float ws[9];
        int own = int(dataAt(gi).r + 0.5);
        int other = -1;
        float top = 0.0;
        for (int k = 0; k < 9; k++) {
            ivec2 c = gi + ivec2(k % 3 - 1, k / 3 - 1);
            vec2 t = max(1.45 - abs(g - vec2(c) - 0.5), 0.0);
            ss[k] = int(dataAt(c).r + 0.5);
            ws[k] = t.x * t.y;
            if (ss[k] != own && (ss[k] <= 9 || ss[k] == 13 || ss[k] == 21) && ws[k] > top) {
                top = ws[k];
                other = ss[k];
            }
        }
        if (own <= 9 || own == 13 || own == 21) {
            float sum = 0.0;
            for (int k = 0; k < 9; k++) sum += ss[k] == own ? ws[k] : (ss[k] == other ? -ws[k] : 0.0);
            surf = other >= 0 && sum + (vnoise(w * 1.9 + 23.0) - 0.5) * 0.7 < 0.0 ? other : own;
        }
    }
    // Paving's edges with the ground: soft and hand-wobbled from the 2 x 2 squares' bilinear
    // paving (as a gravel path's), not the warped lookup's square steps; between the paving and
    // a natural ground only, every other boundary as it was.
    // A field's edge with the ground round it (v63 countryside) the same way: crisp, a slight wobble
    // (the warp's), a rim of plain darker earth inside it (`frim`) for a headland.
    // (Only on squares by the paving's or a field's edge, bit 128: everywhere else this changes
    // nothing.)
    float pave = -1.0;
    float frim = 0.0;
    float fieldA = -1.0;
    int nat = 0;
    // (Not beside a town's cobbled street, 0.68: its line above is the edge.)
    bool byStreet = road.x > 0.02 && road.y > 0.25 && road.y < 0.75;
    if (!onRoad && !byStreet && uPaved > 0.5 && (int(d.g + 0.5) & 128) != 0 && gravel < 0.0 && (surf <= 9 || surf == 13 || surf == 14 || surf == 18 || surf == 19 || surf == 21)) {
        vec2 g = q - 0.5 + warp * 0.3;
        ivec2 gi = ivec2(floor(g));
        vec2 fg = g - floor(g);
        float sp = 0.0;
        float sn = 0.0;
        float best = 0.0;
        float sf = 0.0;
        float so = 0.0;
        float fbest = 0.0;
        float fa = 0.0;
        int oth = -1;
        nat = -1;
        bool fanHere = plaza;
        for (int k = 0; k < 4; k++) {
            vec4 dk = dataAt(gi + ivec2(k & 1, k >> 1));
            int s = int(dk.r + 0.5);
            float wt = ((k & 1) == 1 ? fg.x : 1.0 - fg.x) * ((k >> 1) == 1 ? fg.y : 1.0 - fg.y) + 1e-4;
            if (s == 14 || s == 19) {
                sp += wt;
                if (wt > best) {
                    best = wt;
                    fanHere = (int(dk.g + 0.5) & 64) != 0;
                }
            } else if (s <= 9 || s == 13 || s == 18 || s == 21) {
                sn += wt;
                if (nat < 0) nat = s;
                if (s == 18) {
                    sf += wt;
                    if (wt > fbest) {
                        fbest = wt;
                        fa = dk.a;
                    }
                } else {
                    so += wt;
                    if (oth < 0) oth = s;
                }
            }
        }
        if (sp > 0.0 && sn > 0.0) {
            pave = sp / (sp + sn) + (vnoise(w * 2.6 + 41.0) - 0.5) * 0.3;
            surf = pave > 0.5 ? 14 : nat;
            plaza = fanHere;
        } else if (sp > 0.0 && surf != 14) {
            // (Where the warped lookup reaches past the squares round the point, the same rule.)
            surf = 14;
            plaza = fanHere;
        } else if (sn > 0.0 && surf == 14) {
            surf = nat;
        } else if (sp == 0.0 && sf > 0.0 && so > 0.0) {
            float fc = sf / (sf + so) + warp.y * 0.14;
            surf = fc > 0.5 ? 18 : oth;
            fieldA = fa;
            frim = fc > 0.5 ? 1.0 - smoothstep(0.66, 0.8, fc) : 0.0;
        }
    }
    vec2 f = fract(q);
    gField = fieldA >= 0.0 ? fieldA : (int(dw.r + 0.5) == 18 ? dw.a : d.a);
    float own = d.b;
    vec2 hw = heightsAt(q);
    float h = hw.x;
    float depth = hw.y - h;
    // By a park's pond or stream (edge bit 32) the ground follows the water's edge, not the squares:
    // dry ground the warped lookup gave the water's bed takes the land's of its own square or one
    // round it (not a path's gravel, drawn smooth above); water it gave land takes the bed.
    if ((int(d.g + 0.5) & 32) != 0) {
        bool bed = surf == 10 || surf == 11;
        if (depth <= 0.0 && bed) {
            int land = int(d.r + 0.5);
            for (int k = 0; k < 9 && (land == 10 || land == 11 || land == 20); k++) {
                land = int(dataAt(sq + ivec2(k % 3 - 1, k / 3 - 1)).r + 0.5);
            }
            surf = land == 10 || land == 11 || land == 20 ? 0 : land;
        } else if (depth > 0.0 && !bed) {
            surf = 10;
        }
    }

    // (By the paving's edge its outer stones fade to their mean.)
    float band = pave >= 0.0 && surf == 14 ? 1.0 - smoothstep(0.5, 0.8, pave) : 0.0;
    bool fanned = surf == 14 && plaza && (!onRoad || roadInPlaza);
    vec3 col = surfaceColor(surf, w, fanned, 1.0 - band);
    // A swamp's own water and its shore (`swampMurk`, looked up only by water): its water murky
    // (below), its bed at the very edge a paler teal-olive rim, not a lake's blue; the natural
    // ground just outside its line dark wet mud.
    // (Sharpened to about a foot; `murkRaw` crossing 0.5 in water is where it meets a river's.)
    // (At a pool's mouth the murk fades out over half a square past that line, into the river.)
    vec2 murkR = depth > -2.0 ? swampMurk(q + warp * 0.5) : vec2(0.0);
    float murkRaw = murkR.x;
    float murk = smoothstep(0.4, 0.6, murkRaw);
    if (depth > 0.0 || surf == 10 || surf == 11) murk = max(murk, smoothstep(0.0, 0.5, murkR.y));
    float murkW = max(fwidth(murkRaw), 1e-4);
    if (murk > 0.0) {
        if (surf == 10 || surf == 11) col = mix(col, BOG * vec3(1.3, 1.34, 1.24), murk);
        else if (depth <= 0.0 && surf <= 11 && !onRoad) col *= 1.0 - 0.18 * murk * smoothstep(-1.5, -0.2, depth);
    }
    if (frim > 0.0) col = mix(col, SURF[18] * vec3(0.74, 0.68, 0.62), frim * 0.85);
    if (band > 0.0) {
        // The ground laps over the edge: soft (a pixel or so, never a stair), a few tufts of it
        // over the outer stones, a faint painted shade along the line.
        // (Crisp blobs, fewer further in, not a half-mixed fringe.)
        float tuft = smoothstep(0.0, 0.06, vnoise(w * 4.3 + 3.0) - 0.88 + 0.4 * band);
        float soft = 1.0 - smoothstep(0.5, 0.5 + max(1.5 * aa, 0.02), pave);
        col = mix(col, col * 0.88, band * band * (1.0 - tuft));
        col = mix(col, groundColor(nat, w), max(soft, tuft));
        gEdge = 1.0 - max(soft, tuft);
    } else if (pave >= 0.0 && surf == nat) {
        // The ground a shade darker along the paving's edge, a rim (as a sprite's) so the street's
        // outline reads from afar.
        col *= 1.0 - 0.09 * smoothstep(0.2, 0.5, pave);
    }
    // A flight's steps stop where the paving's edge does (its soft, tufted lap with the ground).
    if (onStair && pave >= 0.0) gEdge = surf != 14 ? 0.0 : (gEdge < 0.0 ? 1.0 : gEdge);
    // Worn verge: the road edge darkens slightly into the surrounding ground (a gravel path's
    // edge, a little).
    float verge = roadInPlaza ? 0.0 : smoothstep(0.3, 0.5, cov) * (1.0 - smoothstep(0.5, 0.62, cov));
    col = mix(col, col * 0.72, verge * 0.6);
    if (gravel > 0.0) col = mix(col, col * 0.8, smoothstep(0.3, 0.5, gravel) * (1.0 - smoothstep(0.5, 0.64, gravel)) * 0.7);

    // An active crater's scorched ring, drawn from its edges (smooth, not the squares'): graded
    // lighter outward, blending into the ground round it over its outer few squares. lavaE: how
    // far inside the lake's shore (squares; the lake is drawn over the relief below).
    float lavaE = -1e9;
    vec4 cr = uCrater[0];
    if (LAVA != 0 && cr.z > 0.0 && depth <= 0.0 && !onRoad && (surf <= 9 || surf == 12 || surf == 21 || surf == 22)) {
        vec2 v = q - cr.xy;
        float dd = length(v);
        if (dd < 1.25 * cr.w) {
            float a = atan(v.y, v.x);
            float rl = cr.z * craterEdge(a, uCrater[1].x);
            float rs = cr.w * craterEdge(a, uCrater[1].x + 0.5);
            lavaE = rl - dd;
            bool ring = surf == 12 || surf == 22;
            if (ring || dd < rs) {
                float fade = max(0.08 * (rs - rl), 3.0);
                float sc = 1.0 - smoothstep(rs - fade, rs, dd + (vnoise(w * 0.35) - 0.5) * fade * 0.8);
                vec3 under = col;
                if (ring && sc < 0.999) {
                    // (The ring's own square past its edge: the ground of a square two out that is
                    // neither, else the ring's outer tone.)
                    // (groundColor is called ONCE, after the loop: called inside it, Direct3D's
                    // compiler unrolled nine copies of it and took 20+ s to compile this shader.)
                    under = scorchLook(1.0);
                    int pick = -1;
                    for (int k = 0; k < 9; k++) {
                        int s = int(dataAt(sq + 2 * ivec2(k % 3 - 1, k / 3 - 1)).r + 0.5);
                        if (s <= 9 || s == 21) {
                            pick = s;
                            break;
                        }
                    }
                    if (pick >= 0) under = groundColor(pick, w);
                }
                vec3 burnt = scorchLook(clamp((dd - rl) / (rs - rl), 0.0, 1.0)) * (0.95 + 0.1 * vnoise(w * 0.12 + 9.0));
                col = mix(under, burnt, sc);
            }
        }
    }
    // (Roadmap 7, 199) Drawn lava's scorched rock, from its field (smooth, the same across chunks, not
    // the squares' steps): graded lighter outward from the shore, its outer edge wobbling by the
    // world's noise and fading into the ground over a square or so. Open ground only, as the
    // squares are: natural ground the generator left unburnt inside the band (a town's) stays. (A
    // field is burnt as the ground is: cut back to the band's edge.)
    if (LAVA != 0 && lavaE < -1e8 && uLava > 0.5 && lf.y > -8.0 && depth <= 0.0 && !onRoad && (surf <= 9 || surf == 12 || surf == 18 || surf == 21 || surf == 22) && !nearCrater) {
        float s = lf.y + (vnoise(w * 0.3 + 4.0) - 0.5) * 4.0 + (vnoise(w * 1.1 + 2.0) - 0.5) * 1.2;
        float m = smoothstep(-2.5, 2.5, s);
        bool ring = surf == 12 || surf == 22;
        if (!ring && m > 0.0) {
            ivec2 sc = clamp(sw, ivec2(0), ivec2(int(N) - 1));
            int s0 = int(dataAt(sc).r + 0.5);
            vec2 f0 = lavaField(vec2(sc) + 0.5);
            if ((s0 <= 9 || s0 == 21) && f0.y > 0.2) m = 0.0;
        }
        if (m > 0.0) {
            vec3 under = col;
            if (ring && m < 0.999) {
                // (The band's own square past its edge: the ground of a square two out that is
                // neither, else the band's outer tone.)
                // (groundColor once, after the loop: see the crater's above.)
                under = scorchLook(1.0);
                int pick = -1;
                for (int k = 0; k < 9; k++) {
                    int s2 = int(dataAt(sq + 2 * ivec2(k % 3 - 1, k / 3 - 1)).r + 0.5);
                    if (s2 <= 9 || s2 == 18 || s2 == 21) {
                        pick = s2;
                        break;
                    }
                }
                if (pick >= 0) under = groundColor(pick, w);
            }
            float t = clamp(-lf.x / max(lf.y - lf.x, 1.0), 0.0, 1.0);
            vec3 burnt = scorchLook(smoothstep(0.0, 0.9, t)) * (0.95 + 0.1 * vnoise(w * 0.12 + 9.0));
            col = mix(under, burnt, m);
        }
    }

    // Hillshade from square heights (NW light).
    float hx = heightsAt(q + vec2(0.5, 0.0)).x - heightsAt(q - vec2(0.5, 0.0)).x;
    float hy = heightsAt(q + vec2(0.0, 0.5)).x - heightsAt(q - vec2(0.0, 0.5)).x;
    // (Steps are level treads: their slope shades less.)
    float relief = onStair ? 0.5 : 1.6;
    vec3 n = normalize(vec3(-hx / 5.0 * relief, -hy / 5.0 * relief, 1.0));
    vec3 L = normalize(vec3(-1.0, -1.0, 1.4));
    // v63 underground: small closed relief (data bit 8, the edges' 128: `battlemap::soft_relief`,
    // `battlePrep`) is shaded soft: a narrower range, which gentle ground stays inside.
    // (The bit blended between square centres where it changes the look, past the soft range or on
    // steep ground: a per-square switch there drew hard-edged dark blocks on ridges.)
    float softW = float((int(d.g + 0.5) & 8) != 0);
    float hs = 0.35 + 0.65 * dot(n, L) / L.z;
    if (hs < 0.8 || hs > 1.12 || length(vec2(hx, hy)) > 2.0) {
        vec2 sg = q - 0.5;
        ivec2 si = ivec2(floor(sg));
        vec2 sf = smoothstep(0.0, 1.0, sg - floor(sg));
        vec4 sb = vec4(float((int(dataAt(si).g + 0.5) & 8) != 0), float((int(dataAt(si + ivec2(1, 0)).g + 0.5) & 8) != 0),
                       float((int(dataAt(si + ivec2(0, 1)).g + 0.5) & 8) != 0), float((int(dataAt(si + ivec2(1, 1)).g + 0.5) & 8) != 0));
        softW = mix(mix(sb.x, sb.y, sf.x), mix(sb.z, sb.w, sf.x), sf.y);
    }
    bool softRelief = softW > 0.5;
    col *= mix(clamp(hs, 0.45, 1.25), clamp(hs, 0.8, 1.12), softW);
    // Gentle rises (a grassland's 4-8 ft swells): their faces painted in two soft tones, the side
    // turned to the light a shade brighter, the far side a shade darker, meeting along the crest,
    // so the high ground reads at a glance. Only on gentle grades (cliffs and steep ground have
    // their own faces), never on water, steps, roads or plazas.
    {
        vec2 g2 = vec2(hx, hy) / 5.0;
        float sl = length(g2);
        float gentle = smoothstep(0.035, 0.09, sl) * (1.0 - smoothstep(0.3, 0.5, sl));
        if (gentle > 0.0 && !onStair && !onRoad && !fanned && hw.y - h <= 0.0) {
            float lit = dot(g2 / sl, vec2(0.7071));
            col *= 1.0 + gentle * (0.05 * smoothstep(0.05, 0.45, lit) - 0.07 * smoothstep(0.05, 0.45, -lit));
        }
    }

    // Water.
    if (depth > 0.0) {
        // (Past a swamp pool's mouth, where its murk fades out, the river reads deeper, so its pale
        // shallow margin doesn't draw a bright strip against the pool: `murkRaw` is 0 elsewhere.)
        float dRiv = depth + 8.0 * murkRaw * (1.0 - murk);
        float t = clamp(dRiv / 8.0, 0.0, 1.0);
        vec3 water = mix(vec3(0.42, 0.59, 0.60), vec3(0.24, 0.39, 0.45), sqrt(t));
        float rip = vnoise(w * 1.3 + vec2(uTime * 0.25, uTime * 0.15)) * vnoise(w * 2.1 - vec2(uTime * 0.2, 0.0));
        // A swamp's own water (`murk`): murky teal, darker where deeper, its ripples x0.7, a paler
        // rim inside its line, a few big rafts of duckweed toward the shores, and now and then a
        // short dull sheen streak lit from the upper left.
        if (murk > 0.0) {
            vec3 bog = mix(BOG, BOG_DEEP, sqrt(t));
            bog += vec3(0.05, 0.065, 0.045) * (1.0 - smoothstep(0.15, 1.0, depth));
            // (Duckweed: rafts clustered in the 3 ft by the shore, each with a darker core and a thin
            // soft ink rim so it floats; the small ones drop out when zoomed out, so no confetti.)
            float weed = 0.4 * vnoise(w * 0.33 + vec2(uTime * 0.01, 0.0)) + 0.6 * vnoise(w * 0.6 + 5.0);
            float ws = weed + 0.3 * (1.0 - smoothstep(0.3, 3.0, depth)) - 0.22 - 0.3 * (1.0 - smoothstep(0.25, 0.5, vnoise(w * 1.1 + 3.0)));
            float wfs = 0.6 * aa;
            float wth = 0.85 + 0.05 * (1.0 - smoothstep(10.0, 20.0, uPxPerSq));
            float scum = smoothstep(-0.7, 0.7, (ws - wth) / wfs) * smoothstep(0.2, 0.5, depth);
            float wrim = (1.0 - smoothstep(0.5, 1.8, abs(ws - wth) / wfs)) * smoothstep(0.2, 0.5, depth);
            bog = mix(bog, SCUM * mix(1.0, 0.8, smoothstep(wth + 0.03, wth + 0.12, ws)), scum * 0.65);
            bog = mix(bog, INK, wrim * 0.3 * smoothstep(12.0, 20.0, uPxPerSq));
            vec2 sd = vec2(dot(w, vec2(0.7071, -0.7071)) * 0.2, dot(w, vec2(0.7071)) * 0.45);
            bog += vec3(0.04, 0.05, 0.045) * smoothstep(0.82, 0.9, vnoise(sd + vec2(uTime * 0.02, 0.0))) * (1.0 - scum);
            water = mix(water, bog, murk);
            rip *= 1.0 - 0.3 * murk;
        }
        water += vec3(0.05, 0.06, 0.06) * smoothstep(0.35, 0.6, rip);
        col = mix(col, water, smoothstep(0.0, 0.6, dRiv) * 0.92 + 0.08);
    }
    // The bank: a strip of damp bare earth by the water's edge.
    else if (surf <= 9 && surf != 3 && surf != 4 && !onRoad) col = mix(col, vec3(0.40, 0.34, 0.24), 0.45 * smoothstep(-1.6, -0.2, depth + (vnoise(w * 1.4 + 61.0) - 0.5) * 0.8));
    // (None on dead level ground at the water's own height, a lake's shelf: all of it would be the line.)
    float rise = fwidth(h);
    float shore = (1.0 - smoothstep(0.0, 1.5, abs(depth) / max(rise, 1e-4))) * smoothstep(5e-5, 3e-4, rise);
    col = mix(col, INK, shore * 0.8 * step(-3.0, depth));
    // Where a swamp's water meets a river's: a faint ink line along the murk's edge.
    if (depth > 0.0 && murkRaw > 0.0) col = mix(col, INK, (1.0 - smoothstep(0.0, 1.5, abs(murkRaw - 0.5) / murkW)) * 0.28 * smoothstep(0.1, 0.4, depth));

    // Elevation from the smooth height field. Slope in ft per ft; gradient points uphill.
    vec2 grad = vec2(hx, hy) / 5.0;
    float slope = length(grad);
    // How the grade changes per square (screen derivatives taken here, in uniform flow).
    mat2 sqPerPx = mat2(dFdx(q), dFdy(q));
    vec2 dslope = inverse(transpose(sqPerPx)) * vec2(dFdx(slope), dFdy(slope));
    // Above a grade of 1.5 the 5-ft lines would crowd into a smear of ink (a 40-ft step in one
    // square is 8 of them): only every n-th is drawn, n doubling with the grade, so a cliff reads
    // as rock with a bold line or two.
    float stride = exp2(max(0.0, ceil(log2(slope / 1.5))));
    float t = (h - uSea) / (5.0 * stride);
    float fr = fract(t);
    // Horizontal distance (squares) to the nearest line drawn.
    float distSq = min(fr, 1.0 - fr) * 5.0 * stride / max(slope, 0.02) / 5.0;
    // (Steps are cut into whatever they climb, a citadel's rock too: never a cliff, no ledge across them.)
    float steep = onStair ? 0.0 : smoothstep(0.45, 0.8, slope);
    // (Soft relief: no face, and the gentle slopes' dashed contour; blended by `softW`.)
    float face = steep * (1.0 - softW);
    steep = face;
    if (depth <= 0.0) {
        vec2 up = grad / max(slope, 1e-4);
        bool shaped = onStair || fanned || onRoad || softRelief;
        if (face > 0.0 && !(onStair || fanned || onRoad)) col = cliffFace(col, w, h, up, slope, face, aa);
        // The face's top and foot: the line where the grade crosses CLIFF_T, from how fast the grade
        // changes there (convex: the top, inked; concave: the foot, its lower face and a square below
        // it shaded). No extra height taps: the grade's own change per square (`dslope`).
        float foot = 0.0;
        float ds = dot(dslope, up), dsl = length(dslope);
        if (dsl > 0.5 && !shaped) {
            float gap = abs(slope - CLIFF_T) / dsl;
            if (ds < 0.0) {
                float lw = max(0.05, 1.2 * aa);
                // (Faint where the top rounds over gently, so it never blots.)
                float over = smoothstep(0.5, 2.0, -ds);
                // The lit rim: the face's top edge under the line, and the brow a little above it.
                if (slope > CLIFF_T) col = mix(col, ROCK_LIT * 1.16, (smoothstep(lw, lw + 2.0 * aa, gap) - smoothstep(0.3, 0.3 + 3.0 * aa, gap)) * 0.55 * over * face);
                else col = mix(col, col * 1.1, 1.0 - smoothstep(0.35, 0.35 + aa, gap));
                col = mix(col, INK, (1.0 - smoothstep(lw, lw + aa * 1.3, gap)) * 0.9 * over);
            } else {
                // The foot: the face's lower part and a square and a half below it in shadow.
                foot = (1.0 - smoothstep(0.0, 1.6, gap)) * smoothstep(0.5, 2.0, ds);
                float away = clamp(0.5 - 0.5 * dot(-up, vec2(-0.7071)), 0.0, 1.0);
                col *= 1.0 - foot * mix(0.3, 0.46, away);
            }
        }
        if ((int(d.g + 0.5) & 4) != 0 && !shaped) col = scree(col, w, max(foot, 0.25), aa);
        // (Scree ground a little dusty, its edge wavering as other surfaces'.)
        if ((int(dw.g + 0.5) & 4) != 0 && !shaped) col = mix(col, ROCK_LIT * 0.85, 0.16);
        // Tier contour: bold ink on cliffs, a thin faint line on gentle slopes (on steps only the
        // cliff's: a contour would cut across the treads; on a plaza too, where a graded square's
        // straight contours read as seams across its fans).
        float lineW = mix(0.035, 0.07, steep);
        float line = 1.0 - smoothstep(lineW, lineW + aa * 1.3, distSq);
        // (None on ground all but flat: a town's level ground on a 5-ft line, tilted a hair, would
        // draw its contour as a long hatched strip across it.)
        // (A town's graded ground runs at a 2% grade: its contours too, Roadmap 7, 192.)
        line *= smoothstep(0.1, 0.22, slope);
        // (Faded out up the face, where its ledges and top line draw it instead.)
        float ledged = shaped ? 0.0 : smoothstep(0.6, 1.0, slope);
        col = mix(col, INK, line * mix(0.22, 0.85, steep) * (onStair || fanned ? steep : 1.0) * (1.0 - ledged));
        if (onStair) col = treads(col, q, steep);
    }

    // Lava (over the relief: a lake lies flat), from the crater's shore line (`lavaLook`, as the
    // far map's); without one, plain.
    if (lavaE > -0.5 * aa) {
        float m = 1.0 - smoothstep(-0.5 * aa, 0.5 * aa, -lavaE);
        col = mix(col, lavaLook((q - cr.xy) / cr.z, lavaE * 5.0, 5.0 * aa, cr.z * uPxPerSq), m);
    } else if (lavaD > -2.5 * aa) {
        // (Drawn by hand: lavaD ft in from its shore, from its field.)
        col = mix(col, drawnLavaLook(w, q, lavaD, 5.0 * aa), smoothstep(-2.5 * aa, 2.5 * aa, lavaD));
    } else if (surf == 12 && cr.z <= 0.0) {
        col = vec3(0.90, 0.36, 0.12);
    }

    // 5-ft grid.
    if (uGrid > 0.0) {
        vec2 g = min(f, 1.0 - f) * uPxPerSq;
        float line = 1.0 - smoothstep(0.4, 1.2, min(g.x, g.y));
        // Bolder over paving, so it reads over the stones' joints (cobbles: as far as their stones
        // show, flat paving as grass, so faded streets don't look tiled).
        bool hard = surf == 16 || surf == 19 || surf == 20;
        float wt = hard ? 0.36 : (surf == 14 ? mix(0.21, 0.38, gStones) : 0.21);
        col = mix(col, INK, line * wt * uGrid * (1.0 - gStair));
    }

    finalColor = vec4(col * uAlpha, uAlpha);
}
