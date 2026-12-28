//! v63 countryside: where a settlement's haystacks stand on the battlemap. Not strewn over its
//! fields: one to three in a stack yard at the back of some crofts, two or three at a farmstead's
//! (a manor's) yard corner, and on some pastures and fallows a cluster of two or three inside the
//! field by its gate (where it comes nearest a lane or a road, else by the farmstead it touches),
//! to the side of the way in. None on arable, in orchards or copses, or out on wild ground; a field
//! touching no lane or farmstead has none. Each keyed by its place (world ft), so a chunk's share
//! never depends on which chunk asks.
//!
//! 0.68: also what stands about a farmyard among the fields (`dress`: a hen house and its hens, ricks, a cart, a
//! trough, pigs in the pen), the herds out on the pastures and a scarecrow in some of the crops, keyed the same way.

use crate::core::rng::{hash3, unit};
use crate::battle::Kind;
use crate::town::Layout;
use crate::town::farmyard;
use crate::town::fields::{Crop, FieldUse};
use crate::town::geom::{add, bbox, boxes_meet, centroid, contains, dist, grow, lerp, mul, outline_dist, seg_dist, sub};
use crate::town::village::PlotKind;

type P = [f64; 2];

/// How near a lane or a road a field's gate is looked for (ft), as `town::rural`'s gate.
const GATE_WAY_FT: f64 = 45.0;
/// How near a farmstead (a croft, a yard, a building) a field without a gate keeps its hay (ft).
const FARMSTEAD_FT: f64 = 15.0;
/// A village lane's width (ft; `town::village`'s).
const LANE_W: f64 = 10.0;
/// A stack's room from its plot's outline (ft).
const EDGE_FT: f64 = 5.0;

fn key(p: P, salt: i64) -> u64 {
    hash3(0x4a75_7ac5, crate::core::round(p[0]) as i64, crate::core::round(p[1]) as i64, salt)
}

fn unit_v(v: P) -> P {
    let l = crate::core::sqrt(v[0] * v[0] + v[1] * v[1]).max(1e-9);
    [v[0] / l, v[1] / l]
}

/// The haystacks of layout `l` whose middle lies in `rect` (world ft): middle, rotation, scale (a
/// big rick about 8 ft across, the rest about 5-6 ft).
pub(super) fn stacks(l: &Layout, biome: crate::t0::biome::Biome, rect: [f64; 4], out: &mut Vec<(P, f32, f32)>) {
    let near = [rect[0] - 300.0, rect[1] - 300.0, rect[2] + 300.0, rect[3] + 300.0];
    let hits = |poly: &[P]| {
        let b = bbox(poly);
        b[0] <= near[2] && near[0] <= b[2] && b[1] <= near[3] && near[1] <= b[3]
    };
    let inside = |p: P| p[0] >= rect[0] && p[0] < rect[2] && p[1] >= rect[1] && p[1] < rect[3];
    // The buildings a stack keeps 6 ft clear of: those whose box, 7 ft wider, meets `rect` (only
    // stacks inside it are kept) and, for each `p`, holds it (farther ones are more than 6 ft off).
    let blds: Vec<(&[P], [f64; 4])> = l.buildings.iter().map(|b| (&b.poly[..], grow(bbox(&b.poly), 7.0))).filter(|&(_, bb)| boxes_meet(bb, rect)).collect();
    let in_building = |p: P| blds.iter().any(|&(poly, bb)| p[0] >= bb[0] && p[0] <= bb[2] && p[1] >= bb[1] && p[1] <= bb[3] && (contains(poly, p) || outline_dist(poly, p) < 6.0));
    let mut put = |pts: &[(P, f64)], seed: u64, plot: &[P], keep: &dyn Fn(P) -> bool| {
        for (j, &(p, scale)) in pts.iter().enumerate() {
            if !contains(plot, p) || outline_dist(plot, p) < EDGE_FT || in_building(p) || !keep(p) {
                continue;
            }
            if inside(p) {
                let rot = unit(seed ^ (j as u64 + 1) * 0x9e37) * std::f64::consts::TAU;
                out.push((p, rot as f32, scale as f32));
            }
        }
    };
    // A group of `n` along `t` from `at` (a step of about 8 ft, jittered across by `n_in`), the
    // first the big one when `big`.
    let group = |at: P, t: P, n_in: P, n: usize, big: bool, seed: u64| -> Vec<(P, f64)> {
        (0..n)
            .map(|j| {
                let h = seed.rotate_left(7 * j as u32 + 3);
                let along = 8.0 * j as f64 + 1.5 * (unit(h) - 0.5);
                let across = 3.0 * (unit(h ^ 0x51) - 0.5);
                let scale = if big && j == 0 { 1.0 + 0.1 * unit(h ^ 0x77) } else { 0.65 + 0.12 * unit(h ^ 0x77) };
                (add(at, add(mul(t, along), mul(n_in, across))), scale)
            })
            .collect()
    };

    // Stack yards: at the back of some crofts, in a manor's yard's far corner.
    for p in l.crofts.iter().filter(|p| p.pts.len() >= 4 && hits(&p.pts)) {
        let c = centroid(&p.pts);
        let h = key(c, 1);
        match p.kind {
            PlotKind::Croft => {
                // (Not on a garden or among an orchard's trees.)
                if unit(h) >= 0.6 || crate::town::village::tilled(l, p, biome).is_some() {
                    continue;
                }
                // (Its front is `pts[0]`-`pts[1]`, its back `pts[3]`-`pts[2]`.)
                let (b0, b1) = (p.pts[3], p.pts[2]);
                let t = unit_v(sub(b1, b0));
                let n_in = unit_v(sub(c, lerp(b0, b1, 0.5)));
                let r = unit(h ^ 0x3);
                let n = if r < 0.4 { 1 } else if r < 0.8 { 2 } else { 3 };
                let room = dist(b0, b1) - 2.0 * EDGE_FT - 8.0 * (n as f64 - 1.0);
                if room <= 0.0 {
                    continue;
                }
                let start = add(add(b0, mul(t, EDGE_FT + 1.0 + room * unit(h ^ 0x5))), mul(n_in, 9.0));
                put(&group(start, t, n_in, n, unit(h ^ 0x9) < 0.5, h), h, &p.pts, &|_| true);
            }
            PlotKind::ManorYard | PlotKind::Farmyard => {
                if unit(h) >= 0.8 {
                    continue;
                }
                // (The corner farthest from the yard's buildings.)
                let homes: Vec<P> = l.buildings.iter().map(|b| centroid(&b.poly)).filter(|&q| contains(&p.pts, q)).collect();
                let far = |q: P| homes.iter().map(|&m| dist(q, m)).fold(f64::MAX, f64::min);
                let Some(&corner) = p.pts.iter().max_by(|a, b| far(**a).total_cmp(&far(**b))) else { continue };
                let n_in = unit_v(sub(c, corner));
                let at = add(corner, mul(n_in, 13.0));
                let t = [-n_in[1], n_in[0]];
                let n = 2 + (unit(h ^ 0x3) < 0.5) as usize;
                put(&group(sub(at, mul(t, 4.0 * (n as f64 - 1.0))), t, n_in, n, true, h), h, &p.pts, &|_| true);
            }
            _ => {}
        }
    }

    // Hay by a pasture's or a fallow's gate.
    let ways: Vec<(P, P, f64)> = l
        .roads
        .iter()
        .flat_map(|(pts, _, w)| pts.windows(2).map(move |q| (q[0], q[1], 0.5 * w)))
        .chain(l.streets.iter().flat_map(|st| st.windows(2).map(|q| (q[0], q[1], 0.5 * LANE_W))))
        .chain(l.tracks.iter().flat_map(|t| t.windows(2).map(|q| (q[0], q[1], 1.5))))
        .collect();
    for (i, f) in l.fields.iter().enumerate() {
        let Some(info) = l.field_info.get(i) else { continue };
        if !matches!(info.kind, FieldUse::Pasture | FieldUse::Fallow) || f.len() < 3 || !hits(f) {
            continue;
        }
        let c = centroid(f);
        let h = key(c, 2);
        // (A farmyard's stacks are in it: `dress`.)
        if unit(h) >= 0.55 || farmyard::on_field(l, i).is_some() {
            continue;
        }
        // The outline's nearest point to a lane or a road (every 4 ft along it), else to a farmstead.
        let n = f.len();
        let fb = bbox(f);
        let by = |a: P, b: P, m: f64| a[0].min(b[0]) - m <= fb[2] && fb[0] <= a[0].max(b[0]) + m && a[1].min(b[1]) - m <= fb[3] && fb[1] <= a[1].max(b[1]) + m;
        let mine: Vec<(P, P, f64)> = ways.iter().copied().filter(|&(a, b, half)| by(a, b, half + GATE_WAY_FT)).collect();
        let homes: Vec<&Vec<P>> = l.crofts.iter().map(|p| &p.pts).chain(l.buildings.iter().map(|b| &b.poly)).filter(|p| p.iter().any(|q| by(*q, *q, FARMSTEAD_FT))).collect();
        let mut gate: Option<(f64, P, usize)> = None;
        let mut home: Option<(f64, P, usize)> = None;
        for k in 0..n {
            let (a, b) = (f[k], f[(k + 1) % n]);
            let m = (dist(a, b) / 4.0).ceil().max(1.0) as usize;
            for j in 0..=m {
                let p = lerp(a, b, j as f64 / m as f64);
                for &(s, e, half) in &mine {
                    let d = seg_dist(p, s, e) - half;
                    if d < GATE_WAY_FT && gate.is_none_or(|g| d < g.0) {
                        gate = Some((d, p, k));
                    }
                }
                for poly in &homes {
                    let d = if contains(poly, p) { 0.0 } else { outline_dist(poly, p) };
                    if d < FARMSTEAD_FT && home.is_none_or(|g| d < g.0) {
                        home = Some((d, p, k));
                    }
                }
            }
        }
        let Some((_, g, k)) = gate.or(home) else { continue };
        let t = unit_v(sub(f[(k + 1) % n], f[k]));
        let mut n_in = [-t[1], t[0]];
        if !contains(f, add(g, mul(n_in, 2.0))) {
            n_in = [t[1], -t[0]];
        }
        // To one side of the way in (off the gate's gap), 12 ft in.
        let count = 2 + (unit(h ^ 0x3) < 0.4) as usize;
        let side = if unit(h ^ 0x5) < 0.5 { 1.0 } else { -1.0 };
        let t = mul(t, side);
        let at = add(g, add(mul(n_in, 12.0), mul(t, 13.0)));
        let copse = crate::town::rural::copse(l, i);
        let keep = |p: P| copse.is_none_or(|(cc, r)| dist(p, cc) > r + 8.0);
        put(&group(at, t, n_in, count, unit(h ^ 0x9) < 0.6, h), h, f, &keep);
    }
}

/// Something of a farm's: what, where (world ft), which way it is turned, how big, which look.
pub(super) struct Prop {
    pub kind: Kind,
    pub at: P,
    pub rot: f32,
    pub scale: f32,
    pub variant: u8,
}

/// The share of the pastures with stock out on them.
const GRAZED: f64 = 0.62;
/// The share of the sown fields with a scarecrow (flax, no bird's food, has none).
const SCARECROWS: f64 = 0.12;
/// The least field worth one (sq ft).
const SCARECROW_SQFT: f64 = 8_000.0;

/// What farmyards hold, what grazes the pastures and what guards the crops of `l`, with their middles in `rect`.
pub(super) fn dress(l: &Layout, rect: [f64; 4], out: &mut Vec<Prop>) {
    let inside = |p: P| p[0] >= rect[0] && p[0] < rect[2] && p[1] >= rect[1] && p[1] < rect[3];
    let mut put = |kind: Kind, at: P, rot: f64, scale: f64, h: u64| {
        if inside(at) {
            out.push(Prop { kind, at, rot: rot as f32, scale: scale as f32, variant: (h >> 44) as u8 & 15 });
        }
    };
    for y in l.farmyards.iter().filter(|y| boxes_meet(bbox(&y.outline()), rect)) {
        let h = y.key;
        let roll = |k: i64| unit(hash3(h, k, 0, 0xfa));
        let face = libm::atan2(y.along[1], y.along[0]);
        // (The hen house at the far end from the pen, its flock before it.)
        put(Kind::ChickenCoop, y.at(-45.0, 41.0), face, 1.0, h);
        for j in 0..2 + (roll(1) < 0.6) as i64 {
            put(Kind::Hens, y.at(-46.0 + 13.0 * j as f64 + 5.0 * roll(20 + j), 15.0 + 11.0 * roll(30 + j)), roll(40 + j) * std::f64::consts::TAU, 0.9 + 0.2 * roll(50 + j), hash3(h, j, 1, 2));
        }
        // (A cart by the barn's doors, a trough by the pen, ricks behind the gate's far side.)
        if roll(2) < 0.75 {
            put(Kind::Cart, y.at(-19.0 + 6.0 * roll(3), 17.0), face + 0.5 * (roll(4) - 0.5), 1.0, h.rotate_left(9));
        }
        put(Kind::WaterTrough, y.at(23.0, 23.0), face, 0.9, h.rotate_left(5));
        for j in 0..1 + (roll(5) < 0.7) as i64 {
            put(Kind::Haystack, y.at(39.0 + 9.0 * j as f64, 10.0 + 2.0 * roll(60 + j)), roll(70 + j) * std::f64::consts::TAU, if j == 0 { 1.0 } else { 0.72 }, hash3(h, j, 3, 2));
        }
        if roll(6) < 0.6 {
            put(Kind::RefuseHeap, y.at(22.0, 45.0), roll(7) * std::f64::consts::TAU, 0.8, h.rotate_left(17));
        }
        // (The pen: pigs, else goats, else a horse.)
        let (kind, n) = if roll(8) < 0.6 { (Kind::Pig, 3 + (roll(9) * 3.0) as i64) } else if roll(8) < 0.85 { (Kind::Goat, 3) } else { (Kind::Horse, 1) };
        for j in 0..n {
            let (u, v) = (34.0 + 8.0 * (j % 3) as f64 + 3.0 * (roll(80 + j) - 0.5), 35.0 + 12.0 * (j / 3) as f64 + 5.0 * (roll(90 + j) - 0.5) + if n <= 3 { 6.0 } else { 0.0 });
            put(kind, y.at(u, v), roll(100 + j) * std::f64::consts::TAU, if kind == Kind::Pig && j > 1 { 0.75 } else { 1.0 }, hash3(h, j, 4, 2));
        }
    }
    // Scarecrows: out in the crop, well in from its edges, off the tracks, a copse and a farmyard.
    for (i, f) in l.fields.iter().enumerate() {
        let Some(info) = l.field_info.get(i) else { continue };
        if info.kind != FieldUse::Arable || info.crop == Crop::Flax || f.len() < 3 || !boxes_meet(bbox(f), rect) {
            continue;
        }
        let h = key(centroid(f), 6);
        let roll = |k: i64| unit(hash3(h, k, 0, 0xfc));
        let sq = crate::town::geom::area(f).abs();
        if roll(1) >= SCARECROWS || sq < SCARECROW_SQFT {
            continue;
        }
        let b = bbox(f);
        let copse = crate::town::rural::copse(l, i);
        let yard = farmyard::on_field(l, i).map(|y| y.outline());
        let free = |p: P| {
            contains(f, p)
                && outline_dist(f, p) > 18.0
                && copse.is_none_or(|(cc, r)| dist(p, cc) > r + 12.0)
                && yard.is_none_or(|o| !contains(&o, p) && outline_dist(&o, p) > 15.0)
                && !l.tracks.iter().flat_map(|t| t.windows(2)).any(|s| seg_dist(p, s[0], s[1]) < 12.0)
        };
        let spot = (0..12).map(|t| [b[0] + (b[2] - b[0]) * roll(100 + 2 * t), b[1] + (b[3] - b[1]) * roll(101 + 2 * t)]).find(|&p| free(p));
        if let Some(p) = spot {
            put(Kind::Scarecrow, p, roll(2) * std::f64::consts::TAU, 0.95 + 0.1 * roll(3), h);
        }
    }
    // (The buildings a beast keeps off: those by the fields here, found once.)
    let grazing = |i: usize, f: &[P]| f.len() >= 3 && l.field_info.get(i).is_some_and(|x| matches!(x.kind, FieldUse::Pasture | FieldUse::Fallow)) && boxes_meet(bbox(f), rect);
    let wide = l.fields.iter().enumerate().filter(|(i, f)| grazing(*i, f)).map(|(_, f)| bbox(f)).reduce(|a, b| [a[0].min(b[0]), a[1].min(b[1]), a[2].max(b[2]), a[3].max(b[3])]);
    let Some(wide) = wide else { return };
    let built: Vec<(&[P], [f64; 4])> = l.buildings.iter().map(|b| (&b.poly[..], grow(bbox(&b.poly), 6.0))).filter(|b| boxes_meet(b.1, wide)).collect();
    // Herds: one kind to a field, loose groups drifting the same way as they graze; a few beasts gleaning a fallow.
    for (i, f) in l.fields.iter().enumerate() {
        let Some(info) = l.field_info.get(i) else { continue };
        if !grazing(i, f) {
            continue;
        }
        let c = centroid(f);
        let h = key(c, 5);
        let roll = |k: i64| unit(hash3(h, k, 0, 0xfb));
        let sq = crate::town::geom::area(f).abs();
        if roll(1) >= if info.kind == FieldUse::Pasture { GRAZED } else { 0.18 } || sq < 6_000.0 {
            continue;
        }
        // (Dry-walled ground is sheep's and goats', the rest cattle's as much.)
        let walled = info.bound == crate::town::fields::FieldBound::Wall;
        let r = roll(2) * if walled { 0.75 } else { 1.0 };
        let (kind, most, per, apart) = if r < 0.42 {
            (Kind::Sheep, 22.0, 5_500.0, 7.5)
        } else if r < 0.5 {
            (Kind::Goat, 9.0, 9_000.0, 9.0)
        } else if r < 0.88 {
            (Kind::Cow, 12.0, 9_000.0, 13.0)
        } else if r < 0.96 {
            (Kind::Horse, 5.0, 16_000.0, 17.0)
        } else {
            (Kind::Pig, 8.0, 8_000.0, 8.0)
        };
        let n = (sq / per * (0.6 + 0.8 * roll(3))).clamp(2.0, most) as i64;
        let groups = 1 + (n > 5) as i64 + (n > 12) as i64;
        let b = bbox(f);
        let copse = crate::town::rural::copse(l, i);
        let yard = farmyard::on_field(l, i).map(|y| y.outline());
        let free = |p: P| contains(f, p) && outline_dist(f, p) > 8.0 && copse.is_none_or(|(cc, r)| dist(p, cc) > r + 5.0) && yard.is_none_or(|o| !contains(&o, p) && outline_dist(&o, p) > 7.0) && !built.iter().any(|(b, bb)| p[0] >= bb[0] && p[0] <= bb[2] && p[1] >= bb[1] && p[1] <= bb[3] && (contains(b, p) || outline_dist(b, p) < 6.0));
        let way = roll(4) * std::f64::consts::TAU;
        let mut had: Vec<P> = Vec::new();
        for g in 0..groups {
            // (A group's middle: the first free of a few places in the field's box.)
            let Some(m) = (0..12).map(|t| [b[0] + (b[2] - b[0]) * roll(1000 + 40 * g + 2 * t), b[1] + (b[3] - b[1]) * roll(1001 + 40 * g + 2 * t)]).find(|&p| free(p)) else { continue };
            let mine = n / groups + (g < n % groups) as i64;
            let wide = apart * (1.1 + crate::core::sqrt(mine as f64));
            for j in 0..mine {
                let spot = (0..6).map(|t| {
                    let k = 2000 + 600 * g + 14 * j + 2 * t;
                    let (a, d) = (roll(k) * std::f64::consts::TAU, wide * crate::core::sqrt(roll(k + 1)));
                    add(m, [d * libm::cos(a), d * libm::sin(a)])
                });
                let Some(p) = spot.into_iter().find(|&p| free(p) && had.iter().all(|&q| dist(p, q) > apart)) else { continue };
                had.push(p);
                let s = hash3(h, g, j, 6);
                let turn = if unit(s) < 0.7 { way + 1.1 * (unit(s ^ 5) - 0.5) } else { unit(s ^ 5) * std::f64::consts::TAU };
                // (Now and then a young one.)
                let scale = if unit(s ^ 9) < 0.18 { 0.68 } else { 0.94 + 0.12 * unit(s ^ 7) };
                put(kind, p, turn, scale, s);
            }
        }
    }
}
