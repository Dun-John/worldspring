#version 300 es
// Terrain tile, ink-and-parchment cartographic style:
// biome tint (with ecotone blending) × zoom-adaptive NW hillshade, water with depth and coast
// ripple lines, beaches, map symbols (forest canopy, conifers, marsh, sand, tufts, scree),
// slope hachures, ink contours and coastline, paper grain.
//
// uTex:  f16 (h - uBase, dh/dx, dh/dy, water - uBase) per sample.
// uBio:  u8 (primary biome, secondary biome, blend, coast distance sqrt-encoded) per sample.
// uTundra: tundra's ground texture (`tundraTexture.ts`: heather, grass shade, -, grass light),
//        repeating every TUNDRA_CELLS pattern cells. (Its snow is drawn on battlemaps only.)
// Symbol patterns live in two world-anchored octaves (uPat0/uPat1: origin mod 256 in cells,
// cells per tile) blended by uPatMix, so they stay put while panning and zooming.

in vec2 vUV;
in vec2 vLocal;

out vec4 finalColor;

uniform highp sampler2D uTex;
uniform highp sampler2D uBio;
uniform highp sampler2D uTundra;
// Hashes and noise worked out once (`groundTables.ts`): the lattices of `groundTone`'s octaves, and the marks' cells.
uniform highp sampler2D uBroad;
uniform highp sampler2D uMid;
uniform highp sampler2D uFine;
uniform highp sampler2D uMarks;

// Per tile.
uniform float uBase;
uniform float uAlpha;
uniform vec2 uMapEnd;
uniform vec2 uGrainOrigin;
uniform float uTilePx;
uniform vec4 uPat0;
uniform vec4 uPat1;
// The ground's patches (`groundTone`): the tile's corner in cells of TONE_FT, mod 1024, and cells a tile.
uniform vec3 uTone;
// Up to four active volcanoes' craters near the tile: [i] (x, y, lava radius, scorch radius) in tile
// units (lava radius 0 ends the list), [4 + i] (edge phase, 0, 0, 0).
uniform vec4 uCraters[8];
// The parts a tile or a zoom can do without, compiled out (`TileLayer`'s lean programs: Direct3D
// runs a part behind a uniform that is 0 all the same): LAVA the craters, FOREST the woods' tufts
// (uForestAlpha 0), PATTERN the symbols and hachures (uPatAlpha 0), SYMBOLS the symbols (uSymAlpha 0),
// CLIFFS the faces, scarp strokes, rims and feet (a tile of gentle, even ground: `TileLayer`'s `gentle`).
#ifndef LAVA
#define LAVA 1
#endif
#ifndef FOREST
#define FOREST 1
#endif
#ifndef PATTERN
#define PATTERN 1
#endif
#ifndef SYMBOLS
#define SYMBOLS 1
#endif
#ifndef CLIFFS
#define CLIFFS 1
#endif
// Each only at the zooms it shows (`TileLayer` `shows`): MARKS open ground's marks, HILLS the strokes down
// hillsides, TONE the ground's patches, AFAR the shoreline as drawn from far out.
#ifndef MARKS
#define MARKS 1
#endif
#ifndef HILLS
#define HILLS 1
#endif
#ifndef TONE
#define TONE 1
#endif
#ifndef AFAR
#define AFAR 1
#endif

// Per frame.
uniform float uExag;
uniform float uSea;
uniform float uContour;
uniform float uIndexEvery;
uniform float uFtPerPx;
uniform float uPatMix;
uniform float uPatAlpha;
uniform float uSymAlpha;
// Paper grain's strength by zoom (gone at region and continent zoom).
uniform float uGrainAlpha;
// Forest tufts' strength by zoom (gone as the battlemap's trees come in).
uniform float uForestAlpha;
// The woods' area tint by zoom (0 close in; `render/palette.ts`).
uniform float uForestTint;

const vec3 INK = vec3(0.20, 0.18, 0.16);
const vec3 CONTOUR_INK = vec3(0.42, 0.33, 0.24);
// Contours trace the ground smoothed over about this many pixels.
const float CONTOUR_SMOOTH_PX = 32.0;
const vec3 SAND = vec3(0.90, 0.85, 0.68);
const float SAMPLES = 257.0;
// Cliff faces, as the battlemap's (`ground.frag`): the grade they start at and three matte tones
// by the way the face looks (lit from the upper left).
const float CLIFF_T = 1.2;
const vec3 ROCK_LIT = vec3(0.58, 0.53, 0.45);
const vec3 ROCK_MID = vec3(0.45, 0.41, 0.36);
const vec3 ROCK_SHADE = vec3(0.33, 0.30, 0.27);
const float COAST_ENCODE_FT = 250000.0;

// (The same table in Rust, `t0::sample` MAP_RGB, and `render/palette.ts`.)
const vec3 PALETTE[19] = vec3[19](
    vec3(0.54, 0.63, 0.66), // ocean
    vec3(0.62, 0.72, 0.74), // lake
    vec3(0.95, 0.95, 0.93), // ice
    vec3(0.78, 0.80, 0.68), // tundra (painted grass with heather: see `tundraTone`)
    vec3(0.74, 0.71, 0.64), // alpine
    vec3(0.45, 0.54, 0.38), // taiga
    vec3(0.50, 0.60, 0.37), // temperate forest
    vec3(0.42, 0.55, 0.35), // temperate rainforest
    vec3(0.70, 0.76, 0.53), // grassland
    vec3(0.78, 0.77, 0.58), // steppe
    vec3(0.84, 0.79, 0.66), // cold desert
    vec3(0.90, 0.82, 0.63), // hot desert
    vec3(0.79, 0.76, 0.52), // savanna
    vec3(0.36, 0.52, 0.29), // jungle
    vec3(0.49, 0.59, 0.50), // swamp
    vec3(0.53, 0.48, 0.45), // volcanic
    vec3(0.93, 0.91, 0.86), // salt flat
    vec3(0.60, 0.57, 0.58), // blighted woods
    vec3(0.60, 0.56, 0.51)  // ashlands
);

// Symbol per biome: 0 none, 4 marsh, 5 sand, 7 tufts, 8 scree. No tree symbols: trees are the
// battlemap's (its sprites); on the map the woods are their area tint alone.
const int SYMBOL[19] = int[19](0, 0, 0, 7, 8, 0, 0, 0, 7, 7, 5, 5, 0, 0, 4, 5, 0, 0, 8);
// Woods per biome: 0 none, 1 conifer (taiga), 2 leafy (temperate, rainforest, blighted), 3 jungle.
// (0, 0, 0, 0, 0, 1, 2, 2, 0, 0, 0, 0, 0, 3, 0, 0, 0, 2, 0; two bits each. A const array read at a changing index,
// as this and `OPEN` were, cost over a millisecond a frame on the reference laptop.)
int woodOf(int b) { return int(((b < 16 ? 201368576u : 8u) >> uint(2 * (b & 15))) & 3u); }
// Per wood kind (none, conifer, leafy, jungle): tuft density.
const float TUFTS[4] = float[4](0.0, 0.3, 0.26, 0.4);
// Open ground's drawn marks per biome: 0 none, 4 grass (short blades), 5 stones, 6 reeds over water lines (marsh).
// (0, 0, 0, 4, 5, 0, 0, 0, 4, 4, 5, 0, 4, 0, 6, 5, 0, 0, 5; three bits each.)
int openOf(int b) { return int((b < 10 ? 604002304u >> uint(3 * b) : 84074757u >> uint(3 * (b - 10))) & 7u); }
// Stony ground, a bit a biome: `openOf` 5, and tundra.
const int STONY = 295960;
const vec3 TUNDRA_PALE = vec3(0.88, 0.89, 0.80);
const vec3 HEATHER_DAB = vec3(0.78, 0.72, 0.74);
// Tundra: `uTundra` repeats every this many pattern cells (a divisor of 256: seamless where the
// pattern origin wraps).
const float TUNDRA_CELLS = 16.0;

float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

vec2 hash22(vec2 p) {
    float a = hash21(p);
    return vec2(a, hash21(p + a * 17.0));
}

float pnoise(vec2 p, float period) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(mod(i, period));
    float b = hash21(mod(i + vec2(1.0, 0.0), period));
    float c = hash21(mod(i + vec2(0.0, 1.0), period));
    float d = hash21(mod(i + vec2(1.0, 1.0), period));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// `pnoise` over a lattice made beforehand, blended by the sampler.
float latticeAt(highp sampler2D lattice, vec2 p, float period) {
    vec2 f = fract(p);
    return textureLod(lattice, (floor(p) + 0.5 + f * f * (3.0 - 2.0 * f)) / period, 0.0).r;
}

// The ground's own unevenness, fixed to the world: lush and dry patches a mile or more across,
// broken by smaller ones (each octave left out where it would be a few pixels wide). -1 lush .. 1 dry.
float groundTone(vec2 q, float ftPerPx) {
    float mid = 1.0 - smoothstep(50.0, 160.0, ftPerPx), fine = 1.0 - smoothstep(12.0, 40.0, ftPerPx);
    float v = 1.1 * (latticeAt(uBroad, q / 16.0, 64.0) - 0.5);
    if (mid > 0.0) v += 0.8 * mid * (latticeAt(uMid, q / 4.0 + 0.37, 256.0) - 0.5);
    if (fine > 0.0) v += 0.45 * fine * (latticeAt(uFine, q + 0.71, 1024.0) - 0.5);
    return clamp(v * 1.5, -1.0, 1.0);
}

float segment(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h);
}

// Map symbol at pattern coordinate p (cells): its ink coverage.
float symbol(vec2 p, int kind, float aa) {
    vec2 c = mod(floor(p), 256.0);
    vec2 f = fract(p);
    vec2 h = hash22(c);
    vec2 o = 0.5 + (h - 0.5) * 0.45;
    vec2 d = f - o;
    if (kind == 4) {
        if (h.x > 0.6) return 0.0;
        float l = segment(f, vec2(0.25, o.y), vec2(0.75, o.y));
        l = min(l, segment(f, vec2(0.35, o.y + 0.16), vec2(0.65, o.y + 0.16)));
        return 1.0 - smoothstep(0.0, aa, l);
    }
    if (kind == 5) {
        if (h.x > 0.35) return 0.0;
        return 1.0 - smoothstep(0.06 - aa, 0.06, length(d));
    }
    if (kind == 7) {
        if (h.x > 0.06) return 0.0;
        float l = min(segment(d, vec2(-0.1, 0.08), vec2(-0.04, -0.08)), segment(d, vec2(0.0, 0.08), vec2(0.0, -0.1)));
        l = min(l, segment(d, vec2(0.1, 0.08), vec2(0.04, -0.08)));
        return 1.0 - smoothstep(0.0, aa, l);
    }
    if (kind == 8) {
        if (h.x > 0.45) return 0.0;
        float a = h.y * 6.2831;
        vec2 dir = vec2(cos(a), sin(a)) * 0.12;
        return 1.0 - smoothstep(0.0, aa, segment(d, -dir, dir));
    }
    return 0.0;
}

// Tundra: pale frosted grass, faintly painted by the ground texture `d` (`uTundra`, both pattern
// octaves crossfaded like the symbols): lit humps, shaded tussocks, the odd heather dab.
vec3 tundraTone(vec3 col, vec4 d) {
    vec3 grass = mix(col, TUNDRA_PALE, 0.45);
    grass *= 1.0 + 0.06 * d.a - 0.10 * d.g;
    return mix(grass, grass * (HEATHER_DAB / TUNDRA_PALE), 0.3 * d.r);
}
// Forest tufts (Roadmap 7 item 197), in a world-anchored pattern octave `q` (cells, the
// symbol octave scaled by a power of two; hashes mod `per`, its 256-cell wrap, so tiles agree);
// `aa` is cells per pixel. Returns a tint factor around 1.

// A mark's line, about 0.9 px wide, `l` from its middle; and where in its cell `q` is from the mark's middle
// (back from the 45-deg lattice to the screen's axes: the marks stand upright).
float markInk(float l, float aa) {
    float w = aa * 0.45;
    return 1.0 - 0.24 * (1.0 - smoothstep(w, w + aa, l));
}
vec2 markAt(vec2 q, vec2 h) {
    return mat2(0.5, 0.5, -0.5, 0.5) * (fract(q) - (0.5 + (h - 0.5) * 0.5)) * 1.4142;
}

// Tufts: a short drawn mark in some cells: a scallop (leafy), a caret (conifer), a double scallop
// (jungle). (Apart from `openMark`: a branch not taken is run all the same, so the woods would pay for both.)
// (`h`: the cell's `hash22`.)
float tuft(vec2 q, vec2 h, float aa, int kind, float dens) {
    if (h.x > dens) return 1.0;
    vec2 d = markAt(q, h);
    float l;
    if (kind == 1) {
        l = min(segment(d, vec2(-0.13, 0.07), vec2(0.0, -0.1)), segment(d, vec2(0.13, 0.07), vec2(0.0, -0.1)));
    } else if (kind == 3) {
        vec2 a = d - vec2(-0.1, 0.03), b = d - vec2(0.1, 0.03);
        l = min(a.y < 0.0 ? abs(length(a) - 0.1) : length(vec2(abs(a.x) - 0.1, a.y)), b.y < 0.0 ? abs(length(b) - 0.1) : length(vec2(abs(b.x) - 0.1, b.y)));
    } else {
        vec2 a = d - vec2(0.0, 0.05);
        l = a.y < 0.0 ? abs(length(a) - 0.15) : length(vec2(abs(a.x) - 0.15, a.y));
    }
    return markInk(l, aa);
}

#if FOREST && MARKS
// Open ground's marks (`openOf`), standing alone and drawn larger: grass blades, reeds over water lines, a stone.
// (`h`: the cell's `hash22`.)
float openMark(vec2 q, vec2 h, float aa, int kind, float dens) {
    if (h.x > dens) return 1.0;
    vec2 d = markAt(q, h) / 1.55;
    float l;
    if (kind == 4) {
        l = min(segment(d, vec2(-0.13, 0.07), vec2(-0.17, -0.04)), min(segment(d, vec2(-0.02, 0.08), vec2(0.0, -0.1)), segment(d, vec2(0.1, 0.07), vec2(0.16, -0.05))));
    } else if (kind == 6) {
        l = min(min(segment(d, vec2(-0.2, 0.06), vec2(0.2, 0.06)), segment(d, vec2(-0.1, 0.13), vec2(0.12, 0.13))), min(segment(d, vec2(-0.05, 0.06), vec2(-0.07, -0.09)), segment(d, vec2(0.04, 0.06), vec2(0.06, -0.12))));
    } else {
        // (A stone's lit side left open: its lower right and foot drawn.)
        float r = 0.07 + 0.08 * h.y;
        l = d.x + d.y > -0.05 ? abs(length(d * vec2(1.0, 1.35)) - r) : 1.0;
    }
    return markInk(l * 1.55, aa);
}
#endif

// Lava lakes (the same functions in ground.frag: keep the two copies alike, so the far map and the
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

// Scorched rock round a lake, t 0 at its shore to 1 at the ring's outer edge: burnt brown-grey,
// lighter outward.
vec3 scorchLook(float t) {
    return mix(vec3(0.30, 0.21, 0.16), vec3(0.45, 0.39, 0.33), t);
}

void main() {
    if (vLocal.x > uMapEnd.x || vLocal.y > uMapEnd.y) discard;
    vec4 t = texture(uTex, vUV);
    float h = uBase + t.r;
    float water = uBase + t.a;
    vec2 g = t.gb;
    float depth = water - h;
    bool wet = depth > 0.0;

    ivec2 texel = ivec2(clamp(floor(vUV * SAMPLES), 0.0, SAMPLES - 1.0));
    vec4 bio = texelFetch(uBio, texel, 0);
    int b1 = int(bio.r * 255.0 + 0.5);
    int b2 = int(bio.g * 255.0 + 0.5);
    // Dry ground whose coarse cell was water (sub-cell coastlines): borrow a land biome.
    if (b1 <= 1) b1 = b2 > 1 ? b2 : 8;
    if (b2 <= 1) b2 = b1;
    float blend = bio.b;
    float coastEnc = texture(uBio, vUV).a;
    float coastFt = coastEnc * coastEnc * COAST_ENCODE_FT;

    float slope = length(g);
    // How the grade changes per pixel (taken here, in uniform flow): the cliffs' top and foot.
    // (Along the samples' axes: on the screen's own buffer y runs up the map, on a texture down.)
    vec2 dslope = vec2(dFdx(slope), dFdy(slope) * sign(dFdy(vLocal.y)));
    // Pattern coordinates (cells) of both octaves, and their screen gradients (taken here, outside
    // any branch, for the tundra texture's reads under one).
    vec2 p0 = uPat0.xy + vLocal * uPat0.z;
    vec2 p1 = uPat1.xy + vLocal * uPat1.z;
    vec2 lx = dFdx(vLocal);
    vec2 ly = dFdy(vLocal);
    vec3 col;
    if (wet) {
        // (Pale by the coast only: a shoal far out is no lighter than the open sea.)
        float d = max(clamp(depth / 6000.0, 0.0, 1.0), 0.3 * smoothstep(20000.0, 160000.0, coastFt));
        col = mix(vec3(0.70, 0.78, 0.77), vec3(0.52, 0.62, 0.66), sqrt(d));
    } else {
        col = mix(PALETTE[b1], PALETTE[b2], blend * 0.5);
#if TONE
        // Lush hollows and dry, thin-soiled slopes (none on ice or salt; gone by region zoom).
        // (Gone too as the battlemap starts to fade in, from 0.62 ft a pixel: both draw there, the dearest frames of all.)
        float toned = smoothstep(0.62, 1.2, uFtPerPx) * (1.0 - smoothstep(110.0, 300.0, uFtPerPx));
        if (toned > 0.0 && b1 != 2 && b1 != 16) {
            float dry = clamp(groundTone(uTone.xy + vLocal * uTone.z, uFtPerPx) + 0.7 * smoothstep(0.1, 0.45, slope), -1.0, 1.0);
            col *= mix(vec3(1.0), dry > 0.0 ? vec3(1.06, 1.02, 0.94) : vec3(0.90, 0.96, 0.90), toned * abs(dry));
        }
#endif
        // Tundra: its painted grass (`tundraTone`).
        float moor = (b1 == 3 ? 1.0 - blend * 0.5 : 0.0) + (b2 == 3 ? blend * 0.5 : 0.0);
        if (moor > 0.0) {
            float k0 = uPat0.z / TUNDRA_CELLS, k1 = uPat1.z / TUNDRA_CELLS;
            vec4 d = mix(textureGrad(uTundra, p0 / TUNDRA_CELLS, lx * k0, ly * k0), textureGrad(uTundra, p1 / TUNDRA_CELLS, lx * k1, ly * k1), uPatMix);
            col = mix(col, tundraTone(col, d), moor);
        }
#if FOREST && MARKS
        // Open ground: a few drawn marks, gathered in patches with bare ground between.
        int o1 = openOf(b1), o2 = openOf(b2);
        float open = (o1 != 0 ? 1.0 - blend * 0.5 : 0.0) + (o2 != 0 ? blend * 0.5 : 0.0);
        float openA = open > 0.4 ? uForestAlpha * smoothstep(0.4, 0.9, open) * smoothstep(5.0, 12.0, uFtPerPx) * (1.0 - smoothstep(250.0, 420.0, uFtPerPx)) : 0.0;
        if (openA > 0.0) {
            const float S = 0.5;
            const float per = 256.0 * S;
            mat2 diag = mat2(1.0, -1.0, 1.0, 1.0);
            float lw = (abs(lx.x) + abs(ly.x)) * S * 1.4142;
            int ok = o1 != 0 ? o1 : o2;
            float t = 1.0;
            for (int k = 0; k < 2; k++) {
                float part = k == 0 ? 1.0 - uPatMix : uPatMix;
                if (part < 0.02) continue;
                vec2 q = diag * (k == 0 ? p0 : p1) * S;
                vec4 cell = texelFetch(uMarks, ivec2(mod(floor(q), per)), 0);
                float keep = clamp((part * 1.1 - 0.05 - cell.x) * 20.0, 0.0, 1.0);
                float patchy = ok == 6 ? 1.0 : smoothstep(0.56, 0.7, cell.y);
                if (keep > 0.0 && patchy > 0.0) t = min(t, mix(1.0, openMark(q, cell.zw, lw * (k == 0 ? uPat0.z : uPat1.z), ok, (ok == 6 ? 0.6 : 0.5) * patchy), keep));
            }
            col *= mix(1.0, t, openA * (ok == 5 ? 0.8 : ok == 6 ? 1.5 : 1.1));
        }
#endif
        // Woods: hatched tufts, feathered by the biome blend.
        int w1 = woodOf(b1), w2 = woodOf(b2);
        float wood = (w1 != 0 ? 1.0 - blend * 0.5 : 0.0) + (w2 != 0 ? blend * 0.5 : 0.0);
#if FOREST
        if (uForestAlpha > 0.0 && wood > 0.0) {
            float fa = uForestAlpha * smoothstep(0.15, 0.6, wood);
            int wk = w1 != 0 ? w1 : w2;
            int wk2 = w2 != 0 ? w2 : w1;
            float m = uPatMix;
            float tex0 = 1.0, tex1 = 1.0;
            // Marks (cells 1.4 of a symbol cell) dropped cell by cell across the octave crossfade, as the
            // symbols are. The lattice is turned 45 deg (so rows don't line up with the screen) by an
            // integer matrix: a 256-cell wrap of the origin is a whole number of periods `per`, so
            // tiles agree.
            const float S = 0.5;
            const float per = 256.0 * S;
            mat2 diag = mat2(1.0, -1.0, 1.0, 1.0);
            vec2 q0 = diag * p0 * S, q1 = diag * p1 * S;
            float a0 = (abs(lx.x) + abs(ly.x)) * uPat0.z * S * 1.4142, a1 = (abs(lx.x) + abs(ly.x)) * uPat1.z * S * 1.4142;
            float dn = mix(TUFTS[wk], TUFTS[wk2], blend * 0.5);
            if (m < 0.98) {
                vec2 c0 = mod(floor(q0), per);
                vec4 cell = texelFetch(uMarks, ivec2(c0), 0);
                float keep = clamp(((1.0 - m) * 1.1 - 0.05 - cell.x) * 20.0, 0.0, 1.0);
                if (keep > 0.0) tex0 = mix(1.0, tuft(q0, cell.zw, a0, hash21(c0 + 7.0) < blend * 0.5 ? wk2 : wk, dn), keep);
            }
            if (m > 0.02) {
                vec2 c1 = mod(floor(q1), per);
                vec4 cell = texelFetch(uMarks, ivec2(c1), 0);
                float keep = clamp((m * 1.1 - 0.05 - cell.x) * 20.0, 0.0, 1.0);
                if (keep > 0.0) tex1 = mix(1.0, tuft(q1, cell.zw, a1, hash21(c1 + 7.0) < blend * 0.5 ? wk2 : wk, dn), keep);
            }
            // Each octave's marks where its own are (darker of the two wins).
            float t = abs(tex0 - 1.0) > abs(tex1 - 1.0) ? tex0 : tex1;
            col *= mix(1.0, t, fa * smoothstep(0.3, 0.7, wood));
            // The woods' edge, a darker fringe where they give way to open ground.
            col *= 1.0 - 0.13 * fa * (1.0 - smoothstep(0.0, 0.22, abs(wood - 0.55)));
            // The woods' area tint, which the tufts' fine hatch averages away when zoomed out.
            col *= 1.0 - uForestTint * smoothstep(0.3, 0.7, wood);
        }
#endif
        float above = h - water;
        bool beachy = b1 != 2 && b1 != 3 && b1 != 5 && b1 != 14;
        if (beachy && uFtPerPx < 600.0 && above < 6.0 && slope < 0.08) col = mix(col, SAND, 1.0 - smoothstep(3.0, 6.0, above));
    }

    // Cliffs and escarpments (Roadmap 7 items 169-170). Close in, where a riser is many pixels wide,
    // its face is drawn as the battlemap's: matte rock by the way it looks, an inked lip where the
    // grade crosses CLIFF_T going over the rim (convex) with a lit rim under it, and a long shadow
    // past its foot (concave), all from the grade's change per pixel (no extra height taps).
    // Rubble lies along the foot. Farther out (the region) a rock band is a pixel or two wide and
    // floats as a dark smudge: there the scarp is hatched, short ink strokes down the fall line,
    // bolder where it is steeper, and its hillshade is tempered, so a run tapers off into the
    // slope's shading. Close in the strokes hatch the slopes beside a face.
    float fill = 1.0 - smoothstep(16.0, 40.0, uFtPerPx);
#if CLIFFS
    float cliff = wet ? 0.0 : smoothstep(0.9, 1.3, slope) * fill;
#else
    float cliff = 0.0;
#endif
    float dsl = length(dslope);
    vec2 up = g / max(slope, 1e-6);
    // Far out, risers are the only natural ground steeper than ~0.3 (mountainsides stay under it at
    // those levels), and a riser a pixel or two wide changes grade sharply from pixel to pixel; so
    // at every zoom the strokes keep to sharp grade changes (a face's sides), not to an even steep
    // slope (a hill raised by hand, which keeps the plain hillshade).
#if CLIFFS
    float scarp = wet ? 0.0 : smoothstep(mix(0.25, 0.4, fill), mix(0.45, 1.0, fill), slope) * mix(smoothstep(0.08, 0.25, dsl / max(slope, 0.05)), smoothstep(0.02, 0.08, dsl), fill) * (1.0 - cliff);
#else
    float scarp = 0.0;
#endif

    // Hillshade, normalized so flat ground is 1.0; light from the north-west. (On a hatched scarp
    // the exaggerated grade is held to a moderate one: the strokes carry it.)
    vec2 ge = g * uExag;
    float gl = length(ge);
    ge *= mix(1.0, min(1.0, 0.35 / max(gl, 1e-6)), smoothstep(0.24, 0.4, slope) * (1.0 - fill));
    vec3 n = normalize(vec3(-ge, 1.0));
    vec3 L = normalize(vec3(-1.0, -1.0, 1.3));
    float lambert = dot(n, L) / L.z;
    float shade = wet ? mix(1.0, lambert, 0.1) : lambert;
    // (Rough stony ground's fine grain is held back through the middle zooms, where it would be all there is.)
    float stony = float((STONY >> b1) & 1) * (1.0 - 0.5 * blend) + float((STONY >> b2) & 1) * 0.5 * blend;
    col *= clamp(mix(1.0, shade, 0.85 - 0.15 * stony * smoothstep(3.0, 8.0, uFtPerPx) * (1.0 - smoothstep(24.0, 80.0, uFtPerPx)) * (1.0 - smoothstep(0.25, 0.5, slope))), 0.42, 1.25);

#if CLIFFS
    if (!wet) {
        float facing = dot(-up, vec2(-0.7071));
        float away = smoothstep(0.14, 0.26, -facing);
        vec3 rock = mix(mix(ROCK_MID, ROCK_LIT, smoothstep(0.14, 0.26, facing)), ROCK_SHADE, away);
        float ds = dot(dslope, up) / max(dsl, 1e-6);
        if (cliff > 0.0) {
            // Ledges across the face where the bands between are wide enough to see: each a pale tread
            // over an ink lip, the face under it in its shade, wavering along the cliff, some left out.
            // (A band's height doubles as the face steepens or the view draws back, so the ledges of a
            // wider spacing are a subset of a closer one's.)
            float iv = 20.0 * exp2(max(0.0, ceil(log2(max(slope, 1.0) * uFtPerPx * 5.0 / 20.0))));
            vec2 gp = uGrainOrigin + vLocal * uTilePx;
            float tl = (h - uSea) / iv + 0.5 * pnoise(gp / 16.0, 32.0) + 0.2 * pnoise(gp / 6.4, 80.0);
            float run = max(slope * uFtPerPx / iv, 1e-3);
            float over = fract(tl) / run, under = (1.0 - fract(tl)) / run;
            float kLo = step(0.3, hash21(vec2(floor(tl), 7.0))), kHi = step(0.3, hash21(vec2(floor(tl) + 1.0, 7.0)));
            rock *= 1.0 + 0.08 * (floor(hash21(vec2(floor(tl), 3.0)) * 2.999) - 1.0);
            rock = mix(rock, rock * 0.76, (1.0 - smoothstep(0.5, 3.0, under)) * kHi);
            rock = mix(rock, ROCK_LIT * 1.1, (1.0 - smoothstep(1.4, 2.2, over)) * kLo * 0.8);
            rock = mix(rock, INK, (1.0 - smoothstep(0.4, 1.2, over)) * kLo * 0.7);
        }
        col = mix(col, rock, cliff * 0.95);
        // One stroke per 6.4-px cell (a whole number of cells per 512-px grain period, so tiles
        // agree), jittered, along the fall line: hatching on a scarp, and cracks in about a third of
        // the cells of a face.
        float strokes = max(scarp, cliff);
        if (strokes > 0.0) {
            col *= 1.0 - mix(0.2, 0.14, fill) * scarp * (0.4 + 0.6 * away);
            vec2 gc = (uGrainOrigin + vLocal * uTilePx) / 6.4;
            vec2 cc = mod(floor(gc), 80.0);
            vec2 v = fract(gc) - 0.5 - (vec2(hash21(cc), hash21(cc + 17.0)) - 0.5) * 0.3;
            float along = abs(dot(v, up)), across = abs(dot(v, vec2(-up.y, up.x)));
            float wid = mix(0.05, 0.13, scarp), len = mix(0.2, 0.42, strokes);
            float tick = (1.0 - smoothstep(wid, wid + 0.16, across)) * (1.0 - smoothstep(len, len + 0.16, along));
            col = mix(col, INK, tick * max(scarp * mix(0.16, 0.66, fill), cliff * 0.55 * step(0.76, hash21(cc + 41.0))));
        }
        if (dsl > 1e-3 && fill > 0.0) {
            float gap = abs(slope - CLIFF_T) / dsl;
            float sharp = smoothstep(0.04, 0.2, dsl) * fill;
            if (ds < 0.0) {
                float over = smoothstep(0.3, 0.7, -ds) * sharp;
                col = mix(col, INK, (1.0 - smoothstep(1.2, 2.2, gap)) * 0.9 * over);
                // The face's lit rim just under the lip.
                if (slope > CLIFF_T) col = mix(col, ROCK_LIT * 1.1, (smoothstep(1.8, 2.6, gap) - smoothstep(4.0, 6.0, gap)) * 0.7 * over);
            } else if (slope < CLIFF_T) {
                // The foot's shadow, deeper and longer below a face turned from the light.
                float reach = mix(6.0, 12.0, away);
                col *= 1.0 - mix(0.3, 0.42, away) * (1.0 - smoothstep(0.0, reach, gap)) * smoothstep(0.3, 0.7, ds) * sharp;
                // Rubble along it: small stones, lit from the upper left, thinning out from the face.
                vec2 gc = (uGrainOrigin + vLocal * uTilePx) / 4.0;
                vec2 cc = mod(floor(gc), 128.0);
                float hs = hash21(cc + 5.0);
                float near = (1.0 - smoothstep(2.0, 12.0, gap)) * smoothstep(0.3, 0.7, ds) * sharp;
                if (hs < 0.55 * near) {
                    float r = mix(0.24, 0.42, hash21(cc + 23.0));
                    vec2 v = (fract(gc) - 0.5 - (vec2(hash21(cc), hash21(cc + 17.0)) - 0.5) * 0.16) / r;
                    float dist = length(v);
                    vec3 st = mix(ROCK_SHADE, ROCK_LIT * 1.12, smoothstep(-0.3, 0.5, dot(v, vec2(-0.7071))));
                    st = mix(st, INK, smoothstep(0.65, 1.0, dist) * 0.7);
                    col = mix(col, st, 1.0 - smoothstep(0.85, 1.2, dist));
                }
            }
        }
    }
#endif

#if FOREST && HILLS
    // Hillsides: short strokes down the fall line on the slopes turned from the light, one a cell of the
    // tufts' lattice, longer and bolder the steeper it is (from region zoom out to the continent).
    float hill = wet ? 0.0 : smoothstep(0.35, 0.95, slope * uExag) * smoothstep(-0.25, 0.35, dot(up, vec2(0.7071))) * smoothstep(24.0, 60.0, uFtPerPx) * (1.0 - smoothstep(2500.0, 5000.0, uFtPerPx)) * (1.0 - scarp);
    if (hill > 0.02) {
        float t = 0.0;
        for (int k = 0; k < 2; k++) {
            float part = k == 0 ? 1.0 - uPatMix : uPatMix;
            if (part < 0.02) continue;
            vec2 q = (k == 0 ? p0 : p1) * 1.0;
            vec2 c = mod(floor(q), 256.0);
            float keep = clamp((part * 1.1 - 0.05 - hash21(c + 5.3)) * 20.0, 0.0, 1.0) * step(hash21(c + 29.0), 0.35 + 0.65 * hill);
            if (keep <= 0.0) continue;
            float aa = (abs(lx.x) + abs(ly.x)) * (k == 0 ? uPat0.z : uPat1.z);
            vec2 v = fract(q) - 0.5 - (vec2(hash21(c), hash21(c + 17.0)) - 0.5) * 0.5;
            float along = abs(dot(v, up)), across = abs(dot(v, vec2(-up.y, up.x)));
            float len = mix(0.12, 0.4, hill);
            t = max(t, keep * (1.0 - smoothstep(aa * 0.45, aa * 1.4, across)) * (1.0 - smoothstep(len, len + aa, along)));
        }
        col = mix(col, INK, t * mix(0.16, 0.42, hill));
    }
#endif

    // Map symbols, blended across two octaves; ecotones dither between the two biomes.
#if PATTERN
    if (!wet && uPatAlpha > 0.0) {
        float aa0 = max(fwidth(p0.x), 1e-4);
        float aa1 = max(fwidth(p1.x), 1e-4);
        // Far zoom: the symbols are gone (uSymAlpha 0), so none of their work is done (uniform branch);
        // nor where neither biome has a symbol (the woods: no tree symbols on the map).
        float mixin = max(0.0, blend - 0.55) * 0.9;
#if SYMBOLS
        if (uSymAlpha > 0.0 && (SYMBOL[b1] != 0 || (mixin > 0.0 && SYMBOL[b2] != 0))) {
            // Symbol lattices turned ~20 deg so rows don't line up with the screen. The matrix entries are
            // multiples of 1/256, so a 256-cell shift of the origin stays a whole-cell shift (no tile seams).
            mat2 turn = mat2(0.9375, -0.34375, 0.34375, 0.9375);
            vec2 r0 = turn * p0;
            vec2 r1 = turn * p1;
            vec2 c0 = mod(floor(r0), 256.0);
            vec2 c1 = mod(floor(r1), 256.0);
            // Ecotones: only strong blends (`mixin`) scatter the neighbouring biome's symbols.
            // Each octave is only evaluated when the crossfade needs it (uniform branch). The crossfade
            // drops whole symbols cell by cell instead of fading them, so neither octave shows as ghosts;
            // the finer octave is drawn over the coarser one.
            float s0 = 0.0;
            float s1 = 0.0;
            if (uPatMix < 0.98) {
                s0 = symbol(r0, SYMBOL[hash21(c0 + 7.0) < mixin ? b2 : b1], aa0);
                s0 *= clamp(((1.0 - uPatMix) * 1.1 - 0.05 - hash21(c0 + 13.1)) * 20.0, 0.0, 1.0);
            }
            if (uPatMix > 0.02) {
                s1 = symbol(r1, SYMBOL[hash21(c1 + 7.0) < mixin ? b2 : b1], aa1);
                s1 *= clamp((uPatMix * 1.1 - 0.05 - hash21(c1 + 13.1)) * 20.0, 0.0, 1.0);
            }
            float ink = max(s0, s1) * uSymAlpha;
            col = mix(col, INK, min(ink * 0.75, 0.9));
        }
#endif

        // Hachures: fine strokes down steep slopes (strokes follow the fall line). Where the fall line
        // turns fast (round a small steep hill) the strokes, measured across it from the pattern's
        // origin, crowd into rows of dots: there they fade out (`fa`: their rate per pixel, about
        // 1 to 1.4 times `aa0 * 2.2` on an even slope).
        float steep = smoothstep(0.35, 1.2, slope * uExag);
        vec2 dir = normalize(g + 1e-9);
        float across = dot(p0 * 2.2, vec2(-dir.y, dir.x));
        float fa = fwidth(across);
        if (steep > 0.0) {
            float line = 1.0 - smoothstep(0.0, aa0 * 2.2, abs(fract(across) - 0.5) - 0.34);
            col = mix(col, INK, line * steep * 0.28 * uPatAlpha * (1.0 - cliff) * (1.0 - scarp) * (1.0 - smoothstep(2.5, 4.0, fa / (aa0 * 2.2))));
        }
    }
#elif !CLIFFS
    // Never taken (a program without the patterns draws only where uPatAlpha is 0), but with neither
    // this branch nor the cliffs' between the hillshade and the contours Direct3D compiles the two
    // into other arithmetic: about one view in ten then has a pixel a level off the whole shader's.
    if (uPatAlpha > 0.0) col = INK;
#endif

    // (Contours, below: derivatives taken outside the branch: `wet` differs between neighbouring pixels.)
    vec2 st = vUV * SAMPLES;
    vec2 tpp = fwidth(st);
    // Contours on land; fade out where they would crowd closer than a few pixels.
    // Only where the ground slopes in the samples: level ground at a contour height (a plateau's
    // top) has d ~ 0 everywhere, and the height's f16 rounding per tile or a hair of float noise
    // must not ink it across. (fw never 0: smoothstep's edges must not meet.)
    if (!wet && uContour > 0.0) {
        // They follow the ground low-passed over ~CONTOUR_SMOOTH_PX: the map tiles' fine relief
        // (biome factors, patches) would wind them into small loops. Eight bilinear taps, a square's
        // corners and a smaller diamond (at most 16 samples across); at a tile's edge back to the samples themselves, which
        // its neighbour shares, so the lines meet across it.
        float hd = min(CONTOUR_SMOOTH_PX * 0.5 * max(tpp.x, tpp.y), 8.0);
        vec2 lo = vec2(0.5 / SAMPLES), hi = vec2(1.0 - 0.5 / SAMPLES);
        float ha = 0.7 * hd;
        float hs = 0.125 * (textureLod(uTex, clamp((st + vec2(hd, hd)) / SAMPLES, lo, hi), 0.0).r + textureLod(uTex, clamp((st + vec2(-hd, hd)) / SAMPLES, lo, hi), 0.0).r
            + textureLod(uTex, clamp((st + vec2(hd, -hd)) / SAMPLES, lo, hi), 0.0).r + textureLod(uTex, clamp((st + vec2(-hd, -hd)) / SAMPLES, lo, hi), 0.0).r
            + textureLod(uTex, clamp((st + vec2(ha, 0.0)) / SAMPLES, lo, hi), 0.0).r + textureLod(uTex, clamp((st + vec2(-ha, 0.0)) / SAMPLES, lo, hi), 0.0).r
            + textureLod(uTex, clamp((st + vec2(0.0, ha)) / SAMPLES, lo, hi), 0.0).r + textureLod(uTex, clamp((st + vec2(0.0, -ha)) / SAMPLES, lo, hi), 0.0).r);
        vec2 ed = min(st - 0.5, SAMPLES - 0.5 - st);
        float hc = mix(h, uBase + hs, clamp(min(ed.x, ed.y) / (hd + 1.0), 0.0, 1.0));
        float f = (hc - uSea) / uContour;
        float fw = max(fwidth(f), 1e-6);
        float d = abs(fract(f + 0.5) - 0.5);
        float isIndex = mod(floor(f + 0.5), uIndexEvery) < 0.5 ? 1.0 : 0.0;
        float w = mix(0.5, 0.9, isIndex);
        float line = 1.0 - smoothstep(w * fw, (w + 1.0) * fw, d);
        float room = 1.0 - smoothstep(0.12, 0.3, fw);
        // (None along the shore itself, which has its own line.)
        float sloped = smoothstep(5e-5, 2e-4, slope) * step(0.5, abs(floor(f + 0.5)));
        col = mix(col, CONTOUR_INK, line * room * sloped * mix(0.13, 0.30, isIndex) * mix(0.6, 1.3, smoothstep(0.06, 0.3, slope)) * (1.0 - 0.8 * cliff));
    }

    // Coast ripples: evenly spaced ink lines offshore (sea only).
    if (wet && coastFt > 0.0) {
        float r = coastFt / uFtPerPx / 6.0;
        float fr = max(fwidth(r), 1e-4);
        float line = 1.0 - smoothstep(0.35 * fr, 1.1 * fr, abs(fract(r + 0.5) - 0.5));
        // (Gone closer in, where the coast's distance, a value a map cell, would step along it.)
        col = mix(col, INK, line * (1.0 - smoothstep(1.5, 2.5, r)) * step(0.5, r) * 0.22 * smoothstep(400.0, 1000.0, uFtPerPx));
    }

    // Shoreline ink (sea and lakes). Width comes from the terrain's own slope: the water
    // surface is flat, and its field has jumps where it ends that must not draw lines.
    // A shoal that never reaches the surface has no shore: on the sea side, only near a coast
    // (lakes are land to the coast distance, so their shores stay). Out at sea, an island's
    // line is all on its dry side, twice as wide.
    float offshore = smoothstep(9000.0, 18000.0, coastFt);
    // (None on dead level ground at the water's own height, a lake's shelf: all of it would be the line.)
    float rise = fwidth(h);
    float fwh = max(rise, 1e-4) * (wet ? 1.0 : 1.0 + offshore);
    float shore = (1.0 - smoothstep(0.6, 1.6, abs(depth) / fwh)) * (1.0 - smoothstep(1500.0, 3000.0, abs(depth))) * smoothstep(5e-5, 3e-4, rise);
    if (wet) shore *= 1.0 - offshore;
#if AFAR
    // (From afar the ground climbs hundreds of feet a pixel and that line breaks up: there it is where
    // the four points round the pixel are part wet, part dry.)
    float afar = smoothstep(250.0, 500.0, uFtPerPx);
    if (afar > 0.0) {
        vec2 r = tpp / SAMPLES;
        vec2 lo = vec2(0.5 / SAMPLES), hi = vec2(1.0 - 0.5 / SAMPLES);
        float n = 0.0;
        for (int k = 0; k < 4; k++) {
            vec2 q = textureLod(uTex, clamp(vUV + r * vec2(float(k & 1) * 2.0 - 1.0, float(k >> 1) * 2.0 - 1.0), lo, hi), 0.0).ra;
            n += step(q.x, q.y);
        }
        shore = mix(shore, min(1.0, 1.4 * (1.0 - abs(0.5 * n - 1.0))), afar);
    }
#endif
    col = mix(col, INK, shore * 0.9);

    // Active craters: a lava lake in a ring of scorched rock with a warm glow round it, never
    // smaller than a few pixels so it reads at continent zoom (uniform loop: tiles without one
    // skip it).
#if LAVA
    if (!wet) {
        float px = 1.0 / uTilePx;
        for (int i = 0; i < 4; i++) {
            vec4 c = uCraters[i];
            if (c.z <= 0.0) break;
            vec2 v = vLocal - c.xy;
            float d = length(v);
            // (A glow round it that matters only while it is small.)
            float rg = 1.2 * c.w + 6.0 * px;
            if (d > rg) continue;
            float a = atan(v.y, v.x);
            float ph = uCraters[4 + i].x;
            float rl = max(c.z * craterEdge(a, ph), 2.5 * px);
            float rs = max(c.w * craterEdge(a, ph + 0.5), rl + 1.5 * px);
            col = mix(col, vec3(0.95, 0.52, 0.22), 0.35 * (1.0 - smoothstep(rs, rg, d)) * (1.0 - smoothstep(4.0, 30.0, c.w * uTilePx)));
            float fade = max(0.12 * (rs - rl), px);
            col = mix(col, scorchLook(clamp((d - rl) / (rs - rl), 0.0, 1.0)), 1.0 - smoothstep(rs - fade, rs, d));
            vec3 lava = lavaLook(v / c.z, (rl - d) * uFtPerPx * uTilePx, uFtPerPx, c.z * uTilePx);
            col = mix(col, lava, 1.0 - smoothstep(rl - 0.5 * px, rl + 0.5 * px, d));
        }
    }
#endif

    // Paper grain (periodic over 512 px), faded out by zoom (uniform branch).
    if (uGrainAlpha > 0.0) {
        vec2 gp = uGrainOrigin + vLocal * uTilePx;
        col *= mix(1.0, 0.96 + 0.06 * pnoise(gp * 0.25, 128.0), uGrainAlpha);
    }

    finalColor = vec4(col * uAlpha, uAlpha);
}
