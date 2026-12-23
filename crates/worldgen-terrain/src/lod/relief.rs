//! The hills and hollows between the T0 grid's cells (0.68): spurs, knolls and side valleys half a
//! mile to two miles across, one closed form of world position that everything standing on the land
//! reads alike: map tiles, battlemaps, road routes and beds, town plans.
//!
//! The height is never negative and fades to nothing at standing water, so shores stay where the
//! water grid draws them and rivers (whose levels are settled on the bare T0 surface) run in the
//! hollows it leaves. How tall it stands is a grid (`amp`): the land's own relief, its biome, slow
//! stretches of hill country and plain, less along rivers.

use crate::core::noise::{Gradient, smoothstep};
use crate::core::rng;
use crate::t0::{T0, biome::Biome, hydro::DRY};

const MI: f64 = 5280.0;
/// Wavelengths (ft): the valleys between the hills, the swells along their tops, the gullies
/// down their flanks, the rills down those, and the last roughness.
const VALLEYS: f64 = 9_500.0;
const KNOLLS: f64 = 4_300.0;
const GULLIES: f64 = 1_900.0;
const RILLS: f64 = 800.0;
const ROUGH: f64 = 900.0;
/// How deep the gullies and rills cut, over the hills' height.
const GULLY_DEEP: f64 = 0.2;
const RILL_DEEP: f64 = 0.07;
/// How far from a river its valley runs before the hills stand whole (ft, at its middling width).
const VALLEY_FT: f64 = 3_400.0;
const VALLEY_MAX_FT: f64 = 6_500.0;
/// The field is worked out on a world lattice at most this fine (ft), and interpolated below it.
const LATTICE_FT: f64 = 160.0;
/// Their broad shape is worked out on one this fine for the levels between.
const BROAD_FT: f64 = 640.0;
/// The hills' mean height, over the most they stand.
const MIDDLING: f64 = 0.45;
/// Coarser samples than this see none of their form.
pub const MAX_SPACING_FT: f64 = 5_000.0;

#[derive(Clone, Debug, Default)]
pub struct Relief {
    /// This field's own number in this process (`Node::of`; a clone is the same field), from 1.
    id: u32,
    seed: u64,
    /// The world's ruggedness it was made with.
    pub strength: f64,
    /// The way the hills lean (unit): steep on this side, long on the other.
    lean: [f64; 2],
    w: usize,
    h: usize,
    cell: f64,
    /// Height (ft) at each T0 cell; empty: none.
    amp: Vec<f32>,
    /// Cells with standing water in or beside them.
    shore: Vec<bool>,
    /// The rivers' lines (x0, y0, x1, y1 ft, width) by the cells whose hills they can lower: each
    /// cell's run in `lines` ends where the next one's starts.
    first: Vec<u32>,
    lines: Vec<Line>,
}

/// How much of the relief a biome's ground keeps.
fn keeps(b: Biome) -> f64 {
    match b {
        Biome::Ocean | Biome::Lake => 0.0,
        Biome::SaltFlat => 0.04,
        Biome::Swamp => 0.1,
        Biome::Ice => 0.5,
        Biome::Steppe | Biome::Savanna | Biome::Tundra => 0.75,
        _ => 1.0,
    }
}

/// A river's line: from where, how far on, over the square of its length; half the river's width;
/// how wide its valley is for its size.
#[derive(Clone, Copy, Debug, Default)]
struct Line {
    from: [f32; 2],
    on: [f32; 2],
    per: f32,
    half: f32,
    wide: f32,
}

impl Line {
    fn new(l: &[f32; 5]) -> Line {
        let on = [l[2] - l[0], l[3] - l[1]];
        let w = l[4] as f64;
        Line { from: [l[0], l[1]], on, per: 1.0 / (on[0] * on[0] + on[1] * on[1]).max(1e-6), half: 0.5 * l[4], wide: (0.55 + 0.9 * smoothstep(40.0, 700.0, w)) as f32 }
    }

    /// The square of how far (ft) (x, y) lies from it.
    #[inline]
    fn away2(&self, x: f64, y: f64) -> f64 {
        let (px, py) = (x - self.from[0] as f64, y - self.from[1] as f64);
        let (dx, dy) = (self.on[0] as f64, self.on[1] as f64);
        let t = ((px * dx + py * dy) * self.per as f64).clamp(0.0, 1.0);
        let (ex, ey) = (dx * t - px, dy * t - py);
        ex * ex + ey * ey
    }
}

/// A node of the lattice worked out before: whose (`Relief::id`), which, its height.
#[derive(Clone, Copy)]
struct Node {
    of: u32,
    at: [i32; 2],
    h: f64,
}

/// How many are kept: ground 7.7 miles across.
const KEPT: usize = 1 << 16;

thread_local! {
    static NODES: std::cell::RefCell<Vec<Node>> = const { std::cell::RefCell::new(Vec::new()) };
}

/// The hills of the last tiles made (`Relief::tile_grid`): about 270 KB each.
const GRIDS_KEPT: usize = 24;
type GridKey = (u32, u64, u64, u64, usize);
type KeptGrid = (GridKey, Option<std::rc::Rc<Vec<f32>>>);

thread_local! {
    static GRIDS: std::cell::RefCell<std::collections::VecDeque<KeptGrid>> = const { std::cell::RefCell::new(std::collections::VecDeque::new()) };
}

/// The field's noises (`Relief::noise`).
pub type Noise = [Gradient; 8];

impl Relief {
    /// From the T0 grids and the world's rivers. `strength`: its ruggedness.
    pub fn new(t0: &T0, rivers: &super::rivers::RiverNet, strength: f64) -> Relief {
        let (w, h) = (t0.height.w, t0.height.h);
        let seed = rng::hash2(t0.land_seed(), 0x7e11, 0);
        let a = std::f64::consts::TAU * rng::unit(rng::hash2(seed, 1, 0));
        static MADE: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(1);
        let mut out = Relief { id: MADE.fetch_add(1, std::sync::atomic::Ordering::Relaxed), seed, strength, lean: [libm::cos(a), libm::sin(a)], w, h, cell: t0.cell_ft, amp: Vec::new(), shore: Vec::new(), first: Vec::new(), lines: Vec::new() };
        if strength <= 0.0 || w < 3 || h < 3 {
            return out;
        }
        let wet: Vec<bool> = (0..w * h).map(|k| t0.water.data[k] > DRY && t0.water.data[k] >= t0.height.data[k]).collect();
        let strength = libm::pow(strength, 0.8).min(1.8);
        let (mut country, mut patch) = (Gradient::new(seed ^ 0x11), Gradient::new(seed ^ 0x12));
        let mut amp = vec![0f32; w * h];
        let mut shore = vec![false; w * h];
        for j in 0..h {
            for i in 0..w {
                let k = j * w + i;
                if wet[k] {
                    shore[k] = true;
                    continue;
                }
                let (i0, i1, j0, j1) = (i.saturating_sub(1), (i + 1).min(w - 1), j.saturating_sub(1), (j + 1).min(h - 1));
                let (mut lo, mut hi) = (f32::MAX, f32::MIN);
                for y in j0..=j1 {
                    for x in i0..=i1 {
                        let q = y * w + x;
                        shore[k] |= t0.water.data[q] > DRY;
                        if !wet[q] {
                            (lo, hi) = (lo.min(t0.height.data[q]), hi.max(t0.height.data[q]));
                        }
                    }
                }
                let b = t0.biome.data[k];
                let t = 0.5 * ((b >> 16) & 0xff) as f64 / 255.0;
                let (p, q) = (keeps(Biome::from_u8(b as u8)), keeps(Biome::from_u8((b >> 8) as u8)));
                let keep = p + (q - p) * t;
                let (x, y) = (i as f64 * t0.cell_ft, j as f64 * t0.cell_ft);
                let n = country.at(x / (45.0 * MI), y / (45.0 * MI)) + 0.6 * patch.at(x / (14.0 * MI), y / (14.0 * MI));
                let local = (hi - lo) as f64 * (6_194.0 / t0.cell_ft).min(3.0);
                // (Plain, rolling or hill country; and the mountains' own spurs.)
                let hills = 80.0 + 400.0 * smoothstep(-0.25, 0.5, n);
                let tall = hills * (1.0 + 0.6 * smoothstep(100.0, 700.0, local)) + 0.22 * local;
                amp[k] = (keep * strength * tall.min(900.0)) as f32;
            }
        }
        // The rivers' lines, by cell.
        let far = VALLEY_MAX_FT + 0.71 * t0.cell_ft;
        let mut by: Vec<(u32, Line)> = Vec::new();
        for line in rivers.valley_lines() {
            for c in line.chunks(2).map(|c| c[0]).chain(line.last().copied()).collect::<Vec<_>>().windows(2) {
                let (a, b) = (c[0], c[1]);
                let l = Line::new(&[a[0], a[1], b[0], b[1], 0.5 * (a[3] + b[3])]);
                if a[0] == b[0] && a[1] == b[1] {
                    continue;
                }
                let span = |p: f32, q: f32, n: usize| {
                    let (lo, hi) = ((p.min(q) as f64 - far) / t0.cell_ft + 0.5, (p.max(q) as f64 + far) / t0.cell_ft - 0.5);
                    (lo.max(0.0) as usize, (hi.max(0.0) as usize).min(n - 1))
                };
                let ((i0, i1), (j0, j1)) = (span(a[0], b[0], w), span(a[1], b[1], h));
                for j in j0..=j1 {
                    for i in i0..=i1 {
                        let (x, y) = ((i as f64 + 0.5) * t0.cell_ft, (j as f64 + 0.5) * t0.cell_ft);
                        if l.away2(x, y) < far * far {
                            by.push(((j * w + i) as u32, l));
                        }
                    }
                }
            }
        }
        // (Counted into their cells.)
        let mut first = vec![0u32; w * h + 1];
        for b in &by {
            first[b.0 as usize + 1] += 1;
        }
        for k in 0..w * h {
            first[k + 1] += first[k];
        }
        let mut at = first.clone();
        let mut lines = vec![Line::default(); by.len()];
        for (k, l) in by {
            lines[at[k as usize] as usize] = l;
            at[k as usize] += 1;
        }
        (out.first, out.lines) = (first, lines);
        out.amp = amp;
        out.shore = shore;
        out
    }

    pub fn is_empty(&self) -> bool {
        self.amp.is_empty()
    }

    /// The most it can stand at (x, y): `amp` through a quadratic spline over the nine cells round it.
    #[inline]
    fn tall(&self, x: f64, y: f64) -> f64 {
        let (u, v) = ((x / self.cell).clamp(0.0, (self.w - 1) as f64), (y / self.cell).clamp(0.0, (self.h - 1) as f64));
        let (i, j) = (((u + 0.5) as usize).clamp(1, self.w - 2), ((v + 0.5) as usize).clamp(1, self.h - 2));
        let spline = |f: f64| {
            let f = f.clamp(-0.5, 0.5);
            [0.5 * (0.5 - f) * (0.5 - f), 0.75 - f * f, 0.5 * (0.5 + f) * (0.5 + f)]
        };
        let (a, b) = (spline(u - i as f64), spline(v - j as f64));
        let mut s = 0.0;
        for (q, wy) in b.iter().enumerate() {
            let at = (j + q - 1) * self.w + i - 1;
            let r = &self.amp[at..at + 3];
            s += wy * (a[0] * r[0] as f64 + a[1] * r[1] as f64 + a[2] * r[2] as f64);
        }
        s
    }

    /// Its height (ft) at (x, y), as samples `s` ft apart can show it (0: all of it).
    pub fn at(&self, t0: &T0, x: f64, y: f64, s: f64) -> f64 {
        if self.amp.is_empty() {
            return 0.0;
        }
        if s >= LATTICE_FT {
            return self.at_with(t0, &mut self.noise(), x, y, s);
        }
        // (As `grid` has it: from the lattice's nodes, so towns stand on the tiles' own ground.)
        let (u, v) = (x / LATTICE_FT, y / LATTICE_FT);
        let (fu, fv) = (crate::core::floor(u), crate::core::floor(v));
        let (wu, wv) = (crate::t0::catmull_rom(u - fu), crate::t0::catmull_rom(v - fv));
        let (i, j) = (fu as i32 - 1, fv as i32 - 1);
        NODES.with_borrow_mut(|nodes| {
            if nodes.is_empty() {
                nodes.resize(KEPT, Node { of: 0, at: [0; 2], h: 0.0 });
            }
            let mut h = 0.0;
            for (b, wy) in wv.iter().enumerate() {
                let mut line = 0.0;
                for (a, wx) in wu.iter().enumerate() {
                    line += wx * self.node(t0, nodes, [i + a as i32, j + b as i32]);
                }
                h += wy * line;
            }
            h.max(0.0)
        })
    }

    /// The lattice's node `at`, kept from call to call.
    #[inline]
    fn node(&self, t0: &T0, nodes: &mut [Node], at: [i32; 2]) -> f64 {
        // (Neighbours apart in the table: 256 a row, 256 rows.)
        let n = &mut nodes[((at[1] & 255) << 8 | (at[0] & 255)) as usize];
        if n.of != self.id || n.at != at {
            let h = self.at_with(t0, &mut self.noise(), at[0] as f64 * LATTICE_FT, at[1] as f64 * LATTICE_FT, 0.0);
            *n = Node { of: self.id, at, h };
        }
        n.h
    }

    /// The field's noises, for a scan (`at_with`: the same values, their cells kept from point to point).
    pub fn noise(&self) -> Noise {
        std::array::from_fn(|k| Gradient::new(self.seed ^ [1, 2, 3, 3, 4, 5, 6, 0x51][k]))
    }

    /// `at` in a scan over a grid.
    pub fn at_with(&self, t0: &T0, noise: &mut Noise, x: f64, y: f64, s: f64) -> f64 {
        if self.amp.is_empty() {
            return 0.0;
        }
        let tall = self.tall(x, y);
        let stand = self.stand(t0, noise, x, y, s, tall);
        if stand <= 0.0 {
            return 0.0;
        }
        // (Samples too far apart to show the hills stand at their middling height: the land keeps its
        // level from zoom to zoom.)
        // (Low hills sooner than mountains: a few samples across, they'd read as a grain on the plains.)
        let sharp = smoothstep(260.0, 620.0, tall);
        let low = smoothstep(500.0, 1_800.0, s);
        let seen = (1.0 - smoothstep(2_000.0, MAX_SPACING_FT, s)) * (1.0 - low * (1.0 - sharp));
        if seen <= 0.0 {
            return stand * MIDDLING;
        }
        let cut = s < GULLIES / 3.0;
        let broad = self.broad(noise, x, y, sharp, cut);
        stand * (MIDDLING + seen * (self.cuts(noise, &broad, x, y, s) - MIDDLING))
    }

    /// How high the hills can stand at (x, y): `tall` there, down to nothing by the water and on the
    /// rivers' valley floors.
    #[inline]
    fn stand(&self, t0: &T0, noise: &mut Noise, x: f64, y: f64, s: f64, tall: f64) -> f64 {
        if tall < 0.5 {
            return 0.0;
        }
        // Nothing at the water's edge, all of it some way up the shore.
        let (i, j) = ((crate::core::floor(x / self.cell).max(0.0) as usize).min(self.w - 1), (crate::core::floor(y / self.cell).max(0.0) as usize).min(self.h - 1));
        let mut dry = 1.0;
        if self.shore[j * self.w + i] {
            dry = 1.0 - smoothstep(0.02, 0.46, t0.sample_lake(x, y).1);
            if dry <= 0.0 {
                return 0.0;
            }
        }
        // Down to the rivers' valley floors, wide by great rivers and in some reaches, close in others.
        let k = j * self.w + i;
        let lines = &self.lines[self.first[k] as usize..self.first[k + 1] as usize];
        let mut open = 1.0;
        if !lines.is_empty() {
            let wide = libm::exp2(1.1 * noise[7].at(x / 7_300.0, y / 7_300.0));
            // (Its sides wander: no arc or fold where one reach's ends.)
            // (Finer than samples 2,000 ft apart show.)
            let (x, y) = if s >= 2_000.0 { (x, y) } else { (x + 1_100.0 * noise[5].at(x / 3_100.0, y / 3_100.0), y + 1_100.0 * noise[5].at(y / 3_100.0 + 71.3, x / 3_100.0 - 38.9)) };
            // (The nearest, over how far each one's valley reaches.)
            let mut near = 1.0f64;
            for l in lines {
                let reach = (VALLEY_FT * wide * l.wide as f64).min(VALLEY_MAX_FT);
                let most = near * reach + l.half as f64;
                let d2 = l.away2(x, y);
                if d2 < most * most {
                    near = (crate::core::sqrt(d2) - l.half as f64) / reach;
                }
            }
            open = smoothstep(0.04, 1.0, near);
        }
        tall * dry * open
    }

    /// The form's broad shape: its height, 0 (a valley's floor) to about 1; with `cut`, how it rises (a
    /// rise of its whole height in so many ft), and how far aside its cuts are bent and its hills lean (ft).
    /// `sharp`: how far it is mountains' (0..1).
    ///
    /// The great valleys run where a noise crosses nothing: a net of winding, joined lines. The hills
    /// between are cut by gullies that run down their own slope, spurs between them, and by smaller
    /// ones down the sides of those: as water cuts them, so none closes on itself.
    #[inline]
    fn broad(&self, noise: &mut Noise, x0: f64, y0: f64, sharp: f64, cut: bool) -> [f64; 7] {
        let (x, y) = (x0, y0);
        // The floor flat, the flank steepest half way up, the crest round (or keener).
        let rise = |n: f64| {
            // (Under 1 however far the noise runs: no crest is cut off flat.)
            let u = crate::core::fabs(n) / 0.6;
            let t = 1.12 * u / crate::core::sqrt(1.0 + u * u);
            // (Mountains' crests keener; no floor folds.)
            let round = t * t * (3.0 - 2.0 * t);
            round + sharp * 0.5 * t * t * (t - round)
        };
        // Bent courses, and one flank steeper than the other.
        let (bx, by) = (noise[0].at((0.8 * x + 0.6 * y) / 8_900.0, (0.8 * y - 0.6 * x) / 8_900.0), noise[1].at((0.6 * x - 0.8 * y) / 8_900.0, (0.6 * y + 0.8 * x) / 8_900.0));
        let (x, y) = (x + 2_300.0 * bx, y + 2_300.0 * by);
        let lie = rise(noise[2].at(x / VALLEYS, y / VALLEYS));
        let (px, py) = (x + self.lean[0] * 1_200.0 * lie, y + self.lean[1] * 1_200.0 * lie);
        let mut hill = |x: f64, y: f64| rise(noise[3].at(x / VALLEYS, y / VALLEYS)) * (0.78 + 0.5 * noise[4].at((0.8 * x + 0.6 * y) / KNOLLS, (0.8 * y - 0.6 * x) / KNOLLS));
        let v = hill(px, py);
        const E: f64 = 260.0;
        let (gx, gy) = if cut { ((hill(px + E, py) - v) / E, (hill(px, py + E) - v) / E) } else { (0.0, 0.0) };
        [v, gx, gy, x - x0, y - y0, px - x0, py - y0]
    }

    /// `broad` at (x, y) cut by its gullies and rills, as samples `s` ft apart can show them.
    #[inline]
    fn cuts(&self, noise: &mut Noise, broad: &[f64; 7], x: f64, y: f64, s: f64) -> f64 {
        let seen = |wl: f64| 1.0 - smoothstep(wl / 7.0, wl / 3.0, s);
        let [mut v, mut gx, mut gy, bx, by, lx, ly] = *broad;
        let (gullies, rills) = (seen(GULLIES), seen(RILLS));
        if gullies <= 0.0 {
            return v;
        }
        let (px, py) = (x + lx, y + ly);
        let (x, y) = (x + bx, y + by);
        // (None on a flat floor or a level top, whose slope runs no way.)
        let steep = |gx: f64, gy: f64, wl: f64| smoothstep(0.05, 0.55, crate::core::sqrt(gx * gx + gy * gy) * wl);
        let k = gullies * steep(gx, gy, GULLIES) * smoothstep(0.02, 0.3, v);
        if k > 0.0 {
            let (c, d) = self.combed(0x61, x, y, GULLIES, gx, gy);
            v += k * GULLY_DEEP * (c - 0.15);
            if rills > 0.0 {
                // (Down the gullies' own sides.)
                (gx, gy) = (gx + k * GULLY_DEEP * d[0], gy + k * GULLY_DEEP * d[1]);
                let k = rills * steep(gx, gy, RILLS) * smoothstep(0.02, 0.3, v);
                v += k * RILL_DEEP * (self.combed(0x62, x, y, RILLS, gx, gy).0 - 0.15);
            }
        }
        let rough = seen(ROUGH);
        if rough > 0.0 {
            v += rough * 0.03 * (0.3 + 0.7 * v) * (1.0 + noise[6].at((0.8 * py - 0.6 * px) / ROUGH, (0.6 * py + 0.8 * px) / ROUGH));
        }
        v.max(0.0)
    }

    /// Ridges (1) and furrows (-1) `wl` ft apart running down the slope (gx, gy), and which way they
    /// rise at (x, y) (per ft). Each cell of a lattice combs the ground about it from a point of its
    /// own, blended with its neighbours: lines part and join as the slope turns.
    #[inline]
    fn combed(&self, salt: u64, x: f64, y: f64, wl: f64, gx: f64, gy: f64) -> (f64, [f64; 2]) {
        let l = crate::core::sqrt(gx * gx + gy * gy).max(1e-12);
        let across = [-gy / l, gx / l];
        let size = 1.1 * wl;
        let (u, v) = (x / size, y / size);
        let (i, j) = (crate::core::floor(u), crate::core::floor(v));
        let (mut sum, mut turn, mut all) = (0.0, 0.0, 0.0);
        for dj in -1..=1 {
            for di in -1..=1 {
                let (ci, cj) = (i + di as f64, j + dj as f64);
                let h = rng::hash2(self.seed ^ salt, ci as i64, cj as i64);
                let (ex, ey) = (u - ci - 0.2 - 0.6 * (h & 0xffff) as f64 / 65_536.0, v - cj - 0.2 - 0.6 * (h >> 16 & 0xffff) as f64 / 65_536.0);
                let w = 1.0 - (ex * ex + ey * ey) / 1.44;
                if w <= 0.0 {
                    continue;
                }
                let w = w * w;
                // (A wave of parabolas: smooth, and no sine to work out.)
                let t = (ex * across[0] + ey * across[1]) * size / wl;
                let f = t - crate::core::round(t);
                let a = crate::core::fabs(f);
                let (c, d) = if a < 0.25 { (1.0 - 16.0 * a * a, -32.0 * a) } else { (16.0 * (0.5 - a) * (0.5 - a) - 1.0, -32.0 * (0.5 - a)) };
                sum += w * c;
                turn += w * if f < 0.0 { -d } else { d };
                all += w;
            }
        }
        if all <= 1e-9 {
            return (0.0, [0.0; 2]);
        }
        let d = turn / all / wl;
        (sum / all, [d * across[0], d * across[1]])
    }

    /// `grid` over all of a tile's samples, kept a while: its children take it off again.
    pub fn tile_grid(&self, t0: &T0, origin: [f64; 2], s: f64, w: usize) -> Option<std::rc::Rc<Vec<f32>>> {
        if self.amp.is_empty() {
            return None;
        }
        let key = (self.id, s.to_bits(), origin[0].to_bits(), origin[1].to_bits(), w);
        if let Some(hit) = GRIDS.with_borrow(|g| g.iter().find(|g| g.0 == key).map(|g| g.1.clone())) {
            return hit;
        }
        let made = self.grid(t0, origin, s, w, 0..w, 0..w).map(std::rc::Rc::new);
        GRIDS.with_borrow_mut(|g| {
            if g.len() >= GRIDS_KEPT {
                g.pop_front();
            }
            g.push_back((key, made.clone()));
        });
        made
    }

    /// The same if it is still kept.
    pub fn kept_grid(&self, origin: [f64; 2], s: f64, w: usize) -> Option<Option<std::rc::Rc<Vec<f32>>>> {
        let key = (self.id, s.to_bits(), origin[0].to_bits(), origin[1].to_bits(), w);
        GRIDS.with_borrow(|g| g.iter().find(|g| g.0 == key).map(|g| g.1.clone()))
    }

    /// Its height at the samples (i, j) of a `w` × `w` grid from `origin` (ft), `s` ft apart, for i
    /// in `is` and j in `js` (0 elsewhere). None: nothing there.
    pub fn grid(&self, t0: &T0, origin: [f64; 2], s: f64, w: usize, is: std::ops::Range<usize>, js: std::ops::Range<usize>) -> Option<Vec<f32>> {
        if self.amp.is_empty() || is.is_empty() || js.is_empty() {
            return None;
        }
        let mut out = vec![0f32; w * w];
        if s >= LATTICE_FT {
            if s < BROAD_FT {
                return self.fine_grid(t0, origin, s, w, is, js);
            }
            let mut any = false;
            let mut noise = self.noise();
            for j in js {
                let y = origin[1] + j as f64 * s;
                for i in is.clone() {
                    let h = self.at_with(t0, &mut noise, origin[0] + i as f64 * s, y, s);
                    any |= h > 0.0;
                    out[j * w + i] = h as f32;
                }
            }
            return any.then_some(out);
        }
        // From the lattice's nodes (world positions: any tile's agree), Catmull-Rom between.
        let l = LATTICE_FT;
        let (i0, nw, cols) = axis(origin[0], &is, s, l);
        let (j0, nh, rows) = axis(origin[1], &js, s, l);
        let mut noise = self.noise();
        let nodes: Vec<f64> = (0..nh as i64).flat_map(|j| (0..nw as i64).map(move |i| (i, j))).map(|(i, j)| self.at_with(t0, &mut noise, (i0 + i) as f64 * l, (j0 + j) as f64 * l, s)).collect();
        if nodes.iter().all(|&h| h == 0.0) {
            return None;
        }
        let mut line = vec![0f64; nw];
        for (j, (r, wv)) in js.zip(&rows) {
            for (i, v) in line.iter_mut().enumerate() {
                *v = (0..4).map(|b| wv[b] * nodes[(r + b) * nw + i]).sum();
            }
            for (i, (c, wu)) in is.clone().zip(&cols) {
                out[j * w + i] = (0..4).map(|a| wu[a] * line[c + a]).sum::<f64>().max(0.0) as f32;
            }
        }
        Some(out)
    }

    /// `grid` for samples between the two lattices: the broad shape from nodes `BROAD_FT` apart (world
    /// positions again), its cuts worked out at every sample.
    fn fine_grid(&self, t0: &T0, origin: [f64; 2], s: f64, w: usize, is: std::ops::Range<usize>, js: std::ops::Range<usize>) -> Option<Vec<f32>> {
        let mut noise = self.noise();
        let (i0, nw, cols) = axis(origin[0], &is, s, BROAD_FT);
        let (j0, nh, rows) = axis(origin[1], &js, s, BROAD_FT);
        let mut any = false;
        let mut nodes = vec![[0f64; 8]; nw * nh];
        for (k, n) in nodes.iter_mut().enumerate() {
            let (x, y) = ((i0 + (k % nw) as i64) as f64 * BROAD_FT, (j0 + (k / nw) as i64) as f64 * BROAD_FT);
            let tall = self.tall(x, y);
            n[7] = self.stand(t0, &mut noise, x, y, s, tall);
            any |= n[7] > 0.0;
            n[..7].copy_from_slice(&self.broad(&mut noise, x, y, smoothstep(260.0, 620.0, tall), true));
        }
        if !any {
            return None;
        }
        let mut out = vec![0f32; w * w];
        let mut line = vec![[0f64; 8]; nw];
        for (j, (r, wv)) in js.zip(&rows) {
            for (i, v) in line.iter_mut().enumerate() {
                *v = std::array::from_fn(|q| (0..4).map(|b| wv[b] * nodes[(r + b) * nw + i][q]).sum());
            }
            let y = origin[1] + j as f64 * s;
            for (i, (c, wu)) in is.clone().zip(&cols) {
                let stand = (0..4).map(|a| wu[a] * line[c + a][7]).sum::<f64>();
                if stand > 0.0 {
                    let broad: [f64; 7] = std::array::from_fn(|q| (0..4).map(|a| wu[a] * line[c + a][q]).sum());
                    out[j * w + i] = (stand * self.cuts(&mut noise, &broad, origin[0] + i as f64 * s, y, s)) as f32;
                }
            }
        }
        Some(out)
    }
}

/// Samples `r` along a line from `o` (ft), `s` ft apart, on a lattice of nodes `l` ft apart: the first
/// node wanted, how many, and each sample's first of four with their weights.
#[allow(clippy::type_complexity)]
fn axis(o: f64, r: &std::ops::Range<usize>, s: f64, l: f64) -> (i64, usize, Vec<(usize, [f64; 4])>) {
    let first = crate::core::floor((o + r.start as f64 * s) / l) as i64 - 1;
    let last = crate::core::floor((o + (r.end - 1) as f64 * s) / l) as i64 + 2;
    let at = r
        .clone()
        .map(|i| {
            let u = (o + i as f64 * s) / l;
            let f = crate::core::floor(u);
            ((f as i64 - 1 - first) as usize, crate::t0::catmull_rom(u - f))
        })
        .collect();
    (first, (last - first + 1) as usize, at)
}
