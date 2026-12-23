//! The world's lone castles: twenty to forty, set where a lord would guard something (a pass, a river
//! crossing, a coast, where two peoples meet) by a road through hilly country, on rock raised for
//! them (`lod::crags`). Placed last of the world's own sites, from a stream of their own, so nothing
//! else moves for them.

use super::T0;
use super::settle::{Poi, PoiKind, Settlement};
use crate::World;
use crate::core::geom::dist;
use crate::core::noise::smoothstep;
use crate::core::rng::{Pcg32, hash2, hash3, unit};
use crate::lod::crags::{self, Crag, CragKind};
use crate::lod::roads::{RoadCurve, RoadNet};

const MI: f64 = 5280.0;
/// A place looked at along the roads every so often (ft).
const LOOK: f64 = 2.5 * MI;
/// Lone castles stand this far apart (ft; nearer in a world with little hilly country), and from any
/// town.
const APART: [f64; 3] = [45.0 * MI, 28.0 * MI, 15.0 * MI];
const FROM_TOWN: f64 = 3.0 * MI;
/// Relief within four miles that makes hilly country (ft).
const HILLY: (f64, f64) = (180.0, 1_100.0);

/// What the placing needs besides the ground: all as it finally stands.
pub struct Around<'a> {
    pub settlements: &'a [Settlement],
    pub pois: &'a [Poi],
    pub roads: &'a RoadNet,
    pub rivers: &'a crate::lod::rivers::RiverNet,
    /// The roads' river crossings (ft).
    pub crossings: &'a [[f64; 2]],
    /// The stepped ground (`t0::landform`), by cell.
    pub stepped: &'a [f32],
}

/// The castles, after the other sites. `land`: the world's ground, without its roads and rivers.
pub fn place(world: &World, land: &T0, near: &Around) -> Vec<Poi> {
    let p = world.params();
    if p.poi_density <= 0.0 || super::landform::strength(p.ruggedness) <= 0.0 {
        return Vec::new();
    }
    let stream = world.stream("t0.castles");
    let want = ((20.0 + 0.12 * near.settlements.len() as f64).min(34.0) * p.poi_density).clamp(1.0, 40.0) as usize;
    // Every place along the roads, the best to guard first.
    let mut looked: Vec<(f64, usize, usize, f64)> = Vec::new();
    for (ri, r) in near.roads.roads.iter().enumerate() {
        let Some(&len) = r.s.last() else { continue };
        for k in 0..(len / LOOK) as usize {
            let key = hash3(stream, (r.pts[0][0] / 100.0) as i64, (r.pts[0][1] / 100.0) as i64, k as i64);
            let s = (k as f64 + unit(key)) * LOOK;
            let q = along(r, s);
            let v = worth(world, land, near, r, s, q);
            if v > 0.0 {
                looked.push((v + 0.7 * unit(hash2(key, 1, 0)), ri, k, s));
            }
        }
    }
    looked.sort_by(|a, b| b.0.total_cmp(&a.0).then((a.1, a.2).cmp(&(b.1, b.2))));
    let mut out: Vec<Poi> = Vec::new();
    // First those by water, up to one in five: lakes and the sea come near a road seldom.
    let by_water = shores(world, land, near, stream);
    let mut wet = 0;
    for &(_, ri, s) in &by_water {
        if wet >= want.div_ceil(5) {
            break;
        }
        let r = &near.roads.roads[ri];
        let q = along(r, s);
        if out.iter().any(|c| dist([c.x, c.y], q) < APART[1]) {
            continue;
        }
        let key = hash3(stream, (q[0] / 100.0) as i64, (q[1] / 100.0) as i64, 78);
        // (The first one of the great ones.)
        if let Some(c) = fit(world, land, near, r, s, wet == 0, true, key).or_else(|| fit(world, land, near, r, s, false, true, key)) {
            out.push(c);
            wet += 1;
        }
    }
    for (apart, &(_, ri, _, s)) in APART.iter().flat_map(|a| looked.iter().map(move |l| (*a, l))) {
        if out.len() >= want {
            break;
        }
        let r = &near.roads.roads[ri];
        let q = along(r, s);
        if out.iter().any(|c| dist([c.x, c.y], q) < apart) {
            continue;
        }
        // The first few are the great ones; the kind of castle its ground suits. (All rolled by
        // where it stands, not by its road's number or the castles before it: a town added elsewhere
        // moves none.)
        let great = out.iter().filter(|c| c.seed >> 16 & 15 >= crags::GREAT as u64).count() < 1 + want / 7;
        let key = hash3(stream, (q[0] / 100.0) as i64, (q[1] / 100.0) as i64, 77);
        if let Some(c) = fit(world, land, near, r, s, great, false, key) {
            out.push(c);
        }
    }
    out
}

/// Places along the roads with a lake or the sea near, in no order but their own (roll, road, ft along).
fn shores(world: &World, land: &T0, near: &Around, stream: u64) -> Vec<(f64, usize, f64)> {
    const EVERY: f64 = 0.4 * MI;
    let g = &world.geom;
    let edge = 3.0 * MI;
    let mut out: Vec<(f64, usize, f64)> = Vec::new();
    for (ri, r) in near.roads.roads.iter().enumerate() {
        let Some(&len) = r.s.last() else { continue };
        for k in 1..(len / EVERY) as usize {
            let s = k as f64 * EVERY;
            let (q, b) = (along(r, s), along(r, s + 200.0));
            if q[0] < edge || q[1] < edge || q[0] > g.map_w_ft - edge || q[1] > g.map_h_ft - edge {
                continue;
            }
            let l = dist(q, b).max(1e-9);
            let n = [-(b[1] - q[1]) / l, (b[0] - q[0]) / l];
            let wet = |d: f64| land.sample_lake(q[0] + d * n[0], q[1] + d * n[1]).1 >= 0.5;
            if !(1..=7).any(|k| wet(400.0 * k as f64) || wet(-400.0 * k as f64)) || near.settlements.iter().any(|t| dist([t.x, t.y], q) < FROM_TOWN + 0.5 * MI) {
                continue;
            }
            out.push((unit(hash3(stream, (q[0] / 100.0) as i64, (q[1] / 100.0) as i64, 79)), ri, s));
        }
    }
    out.sort_by(|a, b| a.0.total_cmp(&b.0).then((a.1, a.2 as i64).cmp(&(b.1, b.2 as i64))));
    out
}

/// The point `s` ft along a road's line.
fn along(r: &RoadCurve, s: f64) -> [f64; 2] {
    let k = r.s.partition_point(|&t| t <= s).clamp(1, r.s.len() - 1);
    let t = ((s - r.s[k - 1]) / (r.s[k] - r.s[k - 1]).max(1e-9)).clamp(0.0, 1.0);
    let (a, b) = (r.pts[k - 1], r.pts[k]);
    [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}

/// How well a castle at `s` ft along a road, `q`, would guard it: 0 where none should stand.
fn worth(world: &World, land: &T0, near: &Around, r: &RoadCurve, s: f64, q: [f64; 2]) -> f64 {
    let g = &world.geom;
    let edge = 3.0 * MI;
    if q[0] < edge || q[1] < edge || q[0] > g.map_w_ft - edge || q[1] > g.map_h_ft - edge {
        return 0.0;
    }
    let sea = world.params().sea_level_ft;
    let (mut lo, mut hi, mut wet) = (f64::MAX, f64::MIN, false);
    for k in 0..8 {
        let a = std::f64::consts::TAU * k as f64 / 8.0;
        let h = land.sample(q[0] + 4.0 * MI * libm::cos(a), q[1] + 4.0 * MI * libm::sin(a), 0.0);
        wet |= h < sea;
        (lo, hi) = (lo.min(h), hi.max(h));
    }
    let hilly = smoothstep(HILLY.0, HILLY.1, hi - lo.max(sea));
    if hilly <= 0.0 {
        return 0.0;
    }
    // (The two nearest settlements: too near one, or of two peoples.)
    let mut two = [(f64::MAX, 0u8); 2];
    for t in near.settlements {
        let d = dist([t.x, t.y], q);
        if d < two[0].0 {
            two = [(d, t.culture), two[0]];
        } else if d < two[1].0 {
            two[1] = (d, t.culture);
        }
    }
    if two[0].0 < FROM_TOWN + 0.5 * MI {
        return 0.0;
    }
    // A pass: the road falls away both ways along it, high ground to its sides.
    let here = land.sample(q[0], q[1], 0.0);
    let way = |d: f64| {
        let p = along(r, (s + d).clamp(0.0, *r.s.last().unwrap()));
        here - land.sample(p[0], p[1], 0.0)
    };
    let pass = smoothstep(40.0, 300.0, way(5.0 * MI).min(way(-5.0 * MI))) * smoothstep(100.0, 600.0, hi - here);
    let crossing = near.crossings.iter().map(|c| dist(*c, q)).fold(f64::MAX, f64::min);
    let ford = 1.0 - smoothstep(1.0 * MI, 3.0 * MI, crossing);
    let border = two[0].1 != two[1].1 && two[1].0 < 40.0 * MI;
    0.8 * hilly + 0.8 * pass + 0.6 * ford + if wet { 0.4 } else { 0.0 } + if border { 0.4 } else { 0.0 }
}

/// The kinds of castle the ground by a road suits, the first to try first: `relief` ft of it within a
/// mile, `wet` a lake or the sea near the road, `drop` how far the land falls to its low side. A steep
/// country's are its spires, ridges and holds, a gentle one's the ringed fortresses and abbeys; the old
/// patched castles stand anywhere.
fn suited(relief: f64, wet: bool, drop: f64, great: bool, key: u64) -> Vec<CragKind> {
    let steep = smoothstep(120.0, 500.0, relief);
    let gentle = 1.0 - smoothstep(150.0, 600.0, relief);
    let weight = |k: CragKind| match k {
        CragKind::Spire => 0.4 + 1.6 * steep,
        CragKind::Ridge => 0.5 + 1.5 * steep,
        CragKind::Twin => if wet { 7.0 } else { 2.2 * smoothstep(20.0, 160.0, drop) },
        CragKind::Face => 0.3 + 2.6 * steep,
        CragKind::Water => if wet { 9.0 } else { 0.0 },
        CragKind::Ringed => 0.4 + 1.1 * gentle + if great { 1.5 } else { 0.0 },
        CragKind::Abbey => 0.3 + 1.4 * gentle,
        CragKind::Patched => 1.0,
    };
    let mut out: Vec<(f64, CragKind)> = CragKind::ALL
        .into_iter()
        .filter(|k| weight(*k) > 0.0)
        // (Drawn without putting back, each as likely as its weight.)
        .map(|k| (-libm::log(unit(hash2(key, 0x6b69, k as i64)).max(1e-12)) / weight(k), k))
        .collect();
    out.sort_by(|a, b| a.0.total_cmp(&b.0).then((a.1 as u8).cmp(&(b.1 as u8))));
    out.into_iter().map(|k| k.1).collect()
}

/// How far from the road a lake or the sea is looked for (ft).
const SHORE: f64 = 2_600.0;

/// A castle by the road `r` at `s` ft along it, of the kind, on the side and of the size that fits.
fn fit(world: &World, land: &T0, near: &Around, r: &RoadCurve, s: f64, great: bool, by_water: bool, key: u64) -> Option<Poi> {
    let q = along(r, s);
    let len = *r.s.last()?;
    let (a, b) = (along(r, (s - 500.0).max(0.0)), along(r, (s + 500.0).min(len)));
    let l = dist(a, b).max(1e-9);
    let nrm = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    let mut rng = Pcg32::new(key, 9);
    let seed = rng.next_u32() as u64 | (rng.next_u32() as u64) << 32;
    // The side the land falls to first: the castle looks out over it. (A hold's cliff stands on the
    // other.)
    let here = land.sample(q[0], q[1], 0.0);
    let drop = |side: f64| land.sample(q[0] + side * nrm[0] * MI, q[1] + side * nrm[1] * MI, 0.0);
    let low = if drop(1.0) <= drop(-1.0) { 1.0 } else { -1.0 };
    let (mut lo, mut hi) = (here, here);
    for k in 0..8 {
        let a = std::f64::consts::TAU * k as f64 / 8.0;
        let h = land.sample(q[0] + MI * libm::cos(a), q[1] + MI * libm::sin(a), 0.0);
        (lo, hi) = (lo.min(h), hi.max(h));
    }
    // The ways to water near, the nearest first: how far off its shore is.
    let mut shores: Vec<(f64, f64)> = [1.0, -1.0]
        .iter()
        .flat_map(|side| [-0.7, -0.35, 0.0, 0.35, 0.7].map(|t| libm::atan2(side * nrm[1], side * nrm[0]) + t))
        .filter_map(|way| crags::shore(land, q, [libm::cos(way), libm::sin(way)], 0.0, SHORE, true).filter(|d| *d > 60.0).map(|d| (d, way)))
        .collect();
    shores.sort_by(|a, b| a.0.total_cmp(&b.0));
    let high = rng.next_f64();
    let small = rng.next_f64() * rng.next_f64();
    let causeway = crags::CAUSEWAY.0 + 150.0 * rng.next_f64();
    for kind in suited(hi - lo, !shores.is_empty(), here - drop(low), great, key) {
        if by_water && !matches!(kind, CragKind::Water | CragKind::Twin) {
            continue;
        }
        let mut rng = Pcg32::new(hash2(key, 0x7761, kind as i64), 9);
        for k in 0..4 {
            let size = if great { crags::GREAT + ((1.0 - small) * 4.99) as u8 } else { (small * crags::GREAT as f64) as u8 };
            let size = if great { size } else { size.saturating_sub(k as u8 * 2) };
            let high = high * (1.0 - 0.25 * k as f64);
            let mut ways: Vec<(Option<f64>, f64)> = Vec::new();
            if matches!(kind, CragKind::Water | CragKind::Twin) {
                ways.extend(shores.iter().map(|&(d, way)| (Some(d), way)));
            }
            if kind != CragKind::Water && !by_water {
                let first = if kind == CragKind::Face { -low } else { low };
                ways.extend([first, -first].map(|side| (None, libm::atan2(side * nrm[1], side * nrm[0]) + rng.range(-0.3, 0.3))));
            }
            for (shore, way) in ways {
                let seed = crags::pack(seed, kind, size, high, way);
                // (Its own rock says how far from the road it stands.)
                let mut poi = Poi { kind: PoiKind::Castle, x: q[0], y: q[1], seed, stroke: None, fall: None };
                let off = if let (CragKind::Water, Some(d)) = (kind, shore) {
                    d + causeway + 0.92 * crags::half(&poi)
                } else {
                    let Some(c) = Crag::without_bed(world, land, 0, &poi) else { continue };
                    let off = c.from_road();
                    match shore {
                        // (Its back on the shore: none where the road runs too near for the slope up.)
                        Some(d) => {
                            let at = d - c.ring[4][1] - 75.0;
                            if at < off {
                                continue;
                            }
                            at
                        }
                        None => off,
                    }
                };
                // (The way as its seed holds it.)
                let turn = std::f64::consts::TAU * (seed & 255) as f64 / 256.0;
                let up = [libm::cos(turn), libm::sin(turn)];
                (poi.x, poi.y) = (crate::core::round(q[0] + up[0] * off), crate::core::round(q[1] + up[1] * off));
                if Crag::without_bed(world, land, 0, &poi).is_some_and(|c| stands(world, land, near, &c)) && Crag::of(world, land, 0, &poi).is_some_and(|c| fits(world, land, near, &c)) {
                    return Some(poi);
                }
            }
        }
    }
    None
}

/// Whether a castle keeps off the map's edge, the towns and the sites, and one in the water has it all round: what
/// is quickly told, before `fits`.
fn stands(world: &World, land: &T0, near: &Around, c: &Crag) -> bool {
    let g = &world.geom;
    let r = c.reach() + 400.0;
    if c.at[0] - r < 0.0 || c.at[1] - r < 0.0 || c.at[0] + r > g.map_w_ft || c.at[1] + r > g.map_h_ft {
        return false;
    }
    if near.settlements.iter().any(|t| dist([t.x, t.y], c.at) < FROM_TOWN) || near.pois.iter().any(|p| dist([p.x, p.y], c.at) < r + 1_200.0) {
        return false;
    }
    // A water castle's walls stand in water all round, not too deep.
    if c.kind != CragKind::Water {
        return true;
    }
    let Some(level) = c.water else { return false };
    let lattice = g.spacing_ft(g.first_refine_level.saturating_sub(1));
    let edge = c.radius() + 35.0;
    (-c.brow - c.radius()) <= crags::CAUSEWAY.1
        && (0..32).all(|k| {
            let a = std::f64::consts::TAU * k as f64 / 32.0;
            [edge, 0.6 * edge].iter().all(|r| {
                let p = [c.at[0] + r * libm::cos(a), c.at[1] + r * libm::sin(a)];
                let (l, wet) = land.sample_lake(p[0], p[1]);
                // (Some way behind the wet line it is the shore's own bank.)
                wet >= 0.5 && (l as f64 - level).abs() < 0.5 && (1.0..70.0).contains(&(level - land.ground_at(p[0], p[1], lattice)))
            })
        })
}

/// Whether the rock of a castle that `stands` and the slope up to it leave everything else as it is, on dry ground.
fn fits(world: &World, land: &T0, near: &Around, c: &Crag) -> bool {
    let g = &world.geom;
    let r = c.reach() + 400.0;
    let rect = [c.at[0] - r, c.at[1] - r, c.at[0] + r, c.at[1] + r];
    // The ground slopes little, and the rock stands well over it all round.
    let lattice = g.spacing_ft(g.first_refine_level.saturating_sub(1));
    let round = c.radius() + 60.0;
    for k in 0..if c.kind == CragKind::Water { 0 } else { 12 } {
        let a = std::f64::consts::TAU * k as f64 / 12.0;
        let p = [c.at[0] + round * libm::cos(a), c.at[1] + round * libm::sin(a)];
        let up = c.level - land.ground_at(p[0], p[1], lattice);
        // (A hold's terrace is low: the land rises to its cliff.)
        let (least, most) = if c.kind == CragKind::Face { (0.3, 2.3) } else { (0.55, 1.7) };
        if up < least * c.rise || up > most * c.rise {
            return false;
        }
    }
    let over = |p: [f64; 2]| c.height(p[0], p[1]).max(c.bank.as_ref().map_or(0.0, |b| b.height(p[0], p[1])));
    let cell = land.cell_ft;
    let sea = world.params().sea_level_ft;
    let w = land.height.w;
    // A stronghold over water on the shore, all of its yards on dry land.
    let over_water = c.water.is_some();
    if c.kind != CragKind::Water && over_water && (0..32).any(|k| {
        let (a, r) = (std::f64::consts::TAU * k as f64 / 32.0, c.radius() + 25.0);
        let (u, v) = (r * libm::cos(a), r * libm::sin(a));
        let p = c.world(u, v.min(c.ring[4][1] + 25.0));
        land.sample_lake(p[0], p[1]).1 > 0.3
    }) {
        return false;
    }
    let dry = c.kind == CragKind::Water || (0..49).all(|k| {
        let p = [rect[0] + (k % 7) as f64 / 6.0 * 2.0 * r, rect[1] + (k / 7) as f64 / 6.0 * 2.0 * r];
        if over_water {
            return c.local(p)[1] > -c.radius() || land.sample_lake(p[0], p[1]).1 <= 0.02;
        }
        let i = ((p[0] / cell).round().max(0.0) as usize).min(w - 1) + ((p[1] / cell).round().max(0.0) as usize).min(land.height.h - 1) * w;
        land.sample_lake(p[0], p[1]).1 <= 0.02 && land.sample(p[0], p[1], 0.0) > sea + 12.0 && near.stepped.get(i).is_none_or(|&m| m < 0.02)
    });
    if !dry {
        return false;
    }
    // Rivers keep well off its yards and its slope; roads run on where it hardly lifts them.
    let yards = c.radius() + 300.0;
    for piece in crate::lod::rivers::pieces(near.rivers, rect, &|w| 0.5 * w, 120.0, cell) {
        if piece.pts.iter().any(|q| dist(q.p, c.at) < yards + 0.5 * q.w || over(q.p) > 0.0) {
            return false;
        }
    }
    for piece in crate::lod::roads::pieces(near.roads, rect, 0.0, 60.0) {
        if piece.pts.iter().any(|q| over(q.p) > 6.0 || dist(q.p, c.at) < yards) {
            return false;
        }
    }
    true
}

