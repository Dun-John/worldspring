//! What a chunk's settlements and layouts set out by name: ruins, statues, props, plaza features,
//! stalls, harbour things, dressing, park and bailey props and wells, each in the chunk holding it.

use super::*;

/// What `generate` collected to set out (world ft positions), borrowed for `place`.
pub(super) struct SetPieces<'a> {
    pub ox: f64,
    pub oy: f64,
    pub seed: u64,
    pub ruins: &'a [Vec<[f64; 2]>],
    pub statues: &'a [[f64; 2]],
    pub props: &'a [crate::town::Prop],
    pub features: &'a [([f64; 2], f64, PlazaFeature, f64)],
    pub stalls: &'a [([f64; 2], f32, Kind)],
    pub dock: &'a [([f64; 2], f32, Kind, u8, bool)],
    pub court_dressing: &'a [([f64; 2], f32, Kind, u8)],
    pub dressing: &'a [([f64; 2], f32, Kind, u8)],
    pub park_props: &'a [([f64; 2], f32, Kind, u8, f32)],
    pub bailey_props: &'a [([f64; 2], f32, Kind, u8, f32)],
    pub bailey_kind: &'a [u8],
    pub wells: &'a [[f64; 2]],
}

pub(super) fn place(chunk: &mut Chunk, s: &SetPieces) {
    let SetPieces { ox, oy, seed, ruins, statues, props, features, stalls, dock, court_dressing, dressing, park_props, bailey_props, bailey_kind, wells } = *s;
    // Ruins: broken wall segments along the old outlines, rubble inside. Keyed by world
    // position so a ruin across a chunk border breaks the same way in both chunks.
    let wseed = hash2(seed, 0x2a11, 5);
    for poly in ruins {
        let m = poly.len();
        for e in 0..m {
            let (a, b) = (poly[e], poly[(e + 1) % m]);
            let len = crate::town::geom::dist(a, b);
            let steps = (len / SQUARE_FT).floor().max(1.0) as usize;
            for s in 0..steps {
                let p = crate::town::geom::lerp(a, b, (s as f64 + 0.5) / steps as f64);
                let h = hash2(wseed, (p[0] * 2.0) as i64, (p[1] * 2.0) as i64);
                // Long runs survive, with breaches.
                let run = unit(hash2(wseed ^ 0x77, (p[0] / 20.0) as i64, (p[1] / 20.0) as i64));
                if run < 0.3 || unit(h) < 0.15 {
                    continue;
                }
                let (x, y) = ((p[0] - ox) / SQUARE_FT, (p[1] - oy) / SQUARE_FT);
                if x < 0.0 || y < 0.0 || x >= SQ as f64 || y >= SQ as f64 {
                    continue;
                }
                let rot = libm::atan2(b[1] - a[1], b[0] - a[0]) as f32;
                let variant = (h >> 20) as u8 & 7;
                chunk.objects.push(Object { kind: Kind::RuinWall, variant, x: x as f32, y: y as f32, rot, scale: 1.0, sprite: 0, turned: false });
            }
        }
        let c = crate::town::geom::centroid(poly);
        let h = hash2(wseed, (c[0] * 2.0) as i64, (c[1] * 2.0) as i64);
        let (x, y) = ((c[0] - ox) / SQUARE_FT, (c[1] - oy) / SQUARE_FT);
        if unit(h) < 0.7 && x >= 0.0 && y >= 0.0 && x < SQ as f64 && y < SQ as f64 {
            chunk.objects.push(Object { kind: Kind::RockPile, variant: (h >> 20) as u8 & 7, x: x as f32, y: y as f32, rot: 0.0, scale: 1.3, sprite: 0, turned: false });
        }
    }
    for st in statues {
        let (x, y) = ((st[0] - ox) / SQUARE_FT, (st[1] - oy) / SQUARE_FT);
        if x >= 0.0 && y >= 0.0 && x < SQ as f64 && y < SQ as f64 {
            chunk.objects.push(Object { kind: Kind::Statue, variant: 0, x: x as f32, y: y as f32, rot: 0.0, scale: 1.0, sprite: 0, turned: false });
        }
    }
    // A layout's own props: each in the chunk holding it, on dry ground off roads and roofs.
    for p in props {
        let (x, y) = ((p.at[0] - ox) / SQUARE_FT, (p.at[1] - oy) / SQUARE_FT);
        if x < 0.0 || y < 0.0 || x >= SQ as f64 || y >= SQ as f64 {
            continue;
        }
        let k = y as usize * SQ + x as usize;
        if chunk.building[k] != 0 || chunk.road_halo[(k / SQ + 1) * HS + k % SQ + 1] != 0 || chunk.water_level[k] > chunk.height[k] {
            continue;
        }
        chunk.objects.push(Object { kind: p.kind, variant: p.variant, x: x as f32, y: y as f32, rot: p.rot, scale: p.scale, sprite: 0, turned: false });
    }
    // Plaza features: drawn by every chunk the round reaches (the same shape in each, a pure
    // function of the global centre, so a fountain on a seam is whole); a planter's tree stands in
    // the chunk holding the centre.
    for &(fc, r, kind, ang) in features {
        let (x, y) = ((fc[0] - ox) / SQUARE_FT, (fc[1] - oy) / SQUARE_FT);
        // Drawn a little past the raised squares' centres, so the round covers them.
        let rv = (r + 2.0) / SQUARE_FT;
        // (The steps reach a square or so past the rim.)
        let reach = rv + 1.5;
        if x < -reach || y < -reach || x >= SQ as f64 + reach || y >= SQ as f64 + reach {
            continue;
        }
        let rim = [(x + rv * libm::cos(ang)) as f32, (y + rv * libm::sin(ang)) as f32];
        chunk.structures.push(VectorShape { kind: ShapeKind::Dais, size: kind as u8 as f32, pts: vec![[x as f32, y as f32], rim] });
        let inside = x >= 0.0 && y >= 0.0 && x < SQ as f64 && y < SQ as f64;
        if kind == PlazaFeature::Planter && inside {
            chunk.objects.push(Object { kind: Kind::TreeDeciduous, variant: (hash2(seed, x as i64, y as i64) >> 20) as u8 & 7, x: x as f32, y: y as f32, rot: 0.0, scale: PLANTER_TREE_SCALE, sprite: 0, turned: false });
        }
    }
    // The market: each stall in the chunk holding its centre, on open plaza ground.
    for &(p, rot, kind) in stalls {
        let (x, y) = ((p[0] - ox) / SQUARE_FT, (p[1] - oy) / SQUARE_FT);
        if x < 0.0 || y < 0.0 || x >= SQ as f64 || y >= SQ as f64 {
            continue;
        }
        let k = y as usize * SQ + x as usize;
        if chunk.urban[k] != URBAN_PLAZA || chunk.building[k] != 0 || chunk.road_halo[(k / SQ + 1) * HS + k % SQ + 1] != 0 || chunk.water_level[k] > chunk.height[k] {
            continue;
        }
        let h = hash2(seed ^ 0x5a11, (p[0] * 2.0) as i64, (p[1] * 2.0) as i64);
        // A stall's look is its awning and its goods, rolled apart (sixteen).
        let looks = if kind == Kind::MarketStall { 15 } else { 7 };
        let o = Object { kind, variant: (h >> 20) as u8 & looks, x: x as f32, y: y as f32, rot, scale: 1.0, sprite: 0, turned: false };
        // The plaza's margin keeps stalls off buildings; across a chunk edge the neighbour's
        // squares are plaza too.
        let r = info(kind as u16).radius;
        let near_building = (-1i32..=1).any(|dy| {
            (-1i32..=1).any(|dx| {
                let (i, j) = ((o.x + dx as f32 * r) as i32, (o.y + dy as f32 * r) as i32);
                i >= 0 && j >= 0 && (i as usize) < SQ && (j as usize) < SQ && chunk.building[j as usize * SQ + i as usize] != 0
            })
        });
        if !near_building {
            chunk.objects.push(o);
        }
    }
    // R5 M20: a harbour's things, each in the chunk holding it: boats and buoys on open water (never
    // on a deck), bollards and cranes on dry ground clear of roofs and of what stands there already
    // (a crane on a quay's paving only).
    for &(p, rot, kind, variant, afloat) in dock {
        let (x, y) = ((p[0] - ox) / SQUARE_FT, (p[1] - oy) / SQUARE_FT);
        if x < 0.0 || y < 0.0 || x >= SQ as f64 || y >= SQ as f64 {
            continue;
        }
        let k = y as usize * SQ + x as usize;
        let wet = chunk.water_level[k] > chunk.height[k];
        if chunk.building[k] != 0 || wet != afloat || (afloat && chunk.urban[k] == URBAN_DECK) || (kind == Kind::DockCrane && chunk.urban[k] != URBAN_PLAZA) {
            continue;
        }
        let r = info(kind as u16).radius;
        let clash = |o: &Object| {
            // (A crane's sills, not its jib's reach.)
            let own = if kind == Kind::DockCrane { 0.4 * r } else { r };
            let (dx, dy, rr) = (o.x - x as f32, o.y - y as f32, 0.8 * (own + chunk.info(o).radius * o.scale));
            dx * dx + dy * dy < rr * rr
        };
        if !afloat && chunk.objects.iter().any(clash) {
            continue;
        }
        if kind == Kind::DockCrane && (-1i32..=1).any(|dy| (-1i32..=1).any(|dx| {
            let (i, j) = (x as i32 + dx, y as i32 + dy);
            i >= 0 && j >= 0 && (i as usize) < SQ && (j as usize) < SQ && chunk.building[j as usize * SQ + i as usize] != 0
        })) {
            continue;
        }
        chunk.objects.push(Object { kind, variant, x: x as f32, y: y as f32, rot, scale: 1.0, sprite: 0, turned: false });
    }
    // What a square is dressed with: each in the chunk holding it, on open ground (paving, a lawn,
    // a street through the square), never on a roof, a road or the water (its layout keeps clear
    // of buildings); a market cross a little larger than its place, to read as a cross from afar.
    for &(p, rot, kind, variant) in court_dressing {
        let (x, y) = ((p[0] - ox) / SQUARE_FT, (p[1] - oy) / SQUARE_FT);
        if x >= 0.0 && y >= 0.0 && x < SQ as f64 && y < SQ as f64 {
            chunk.objects.push(Object { kind, variant, x: x as f32, y: y as f32, rot, scale: 1.0, sprite: 0, turned: false });
        }
    }
    for &(p, rot, kind, variant) in dressing {
        let (x, y) = ((p[0] - ox) / SQUARE_FT, (p[1] - oy) / SQUARE_FT);
        if x < 0.0 || y < 0.0 || x >= SQ as f64 || y >= SQ as f64 {
            continue;
        }
        let k = y as usize * SQ + x as usize;
        if chunk.building[k] != 0 || chunk.road_halo[(k / SQ + 1) * HS + k % SQ + 1] != 0 || chunk.water_level[k] > chunk.height[k] || !matches!(chunk.urban[k], URBAN_PLAZA | URBAN_STREET | URBAN_PARK | URBAN_GRAVEYARD) {
            continue;
        }
        let scale = if kind == Kind::MarketCross { MARKET_CROSS_SCALE } else { 1.0 };
        chunk.objects.push(Object { kind, variant, x: x as f32, y: y as f32, rot, scale, sprite: 0, turned: false });
    }
    // What a park sets out: each in the chunk holding it, on its lawn (what stands in a gravel round
    // or across a stream on the gravel or the water too, reeds in the water), never on a roof, a road
    // or reaching over a building.
    for &(p, rot, kind, variant, scale) in park_props {
        let (x, y) = ((p[0] - ox) / SQUARE_FT, (p[1] - oy) / SQUARE_FT);
        if x < 0.0 || y < 0.0 || x >= SQ as f64 || y >= SQ as f64 {
            continue;
        }
        let k = y as usize * SQ + x as usize;
        let wet_ok = matches!(kind, Kind::Reeds | Kind::Footbridge);
        let gravel_ok = matches!(kind, Kind::Fountain | Kind::GardenStatue | Kind::Footbridge | Kind::Lychgate);
        // (R5 towns: a cemetery's on its graveyard ground.)
        let lawn = chunk.urban[k] == URBAN_PARK || chunk.urban[k] == URBAN_GRAVEYARD || chunk.urban[k] == URBAN_YARD;
        if chunk.road_halo[(k / SQ + 1) * HS + k % SQ + 1] != 0 || (!wet_ok && chunk.water_level[k] > chunk.height[k]) || !(lawn || (gravel_ok && chunk.urban[k] == URBAN_PATH)) {
            continue;
        }
        // (Headstones stand square to their row: drawn at `rot`, as one turned by hand is.)
        let o = Object { kind, variant, x: x as f32, y: y as f32, rot, scale, sprite: 0, turned: kind == Kind::Headstone };
        if off_buildings(&*chunk, &o) {
            chunk.objects.push(o);
        }
    }
    // What a bailey is dressed with: each in the chunk holding it, on the bailey, off the roofs.
    for &(p, rot, kind, variant, scale) in bailey_props {
        let (x, y) = ((p[0] - ox) / SQUARE_FT, (p[1] - oy) / SQUARE_FT);
        if x < 0.0 || y < 0.0 || x >= SQ as f64 || y >= SQ as f64 {
            continue;
        }
        let k = y as usize * SQ + x as usize;
        if chunk.road_halo[(k / SQ + 1) * HS + k % SQ + 1] != 0 || chunk.water_level[k] > chunk.height[k] || chunk.urban[k] != URBAN_PLAZA || bailey_kind[(k / SQ + 1) * HS + k % SQ + 1] & 3 == 0 {
            continue;
        }
        let o = Object { kind, variant, x: x as f32, y: y as f32, rot, scale, sprite: 0, turned: false };
        if off_buildings(&*chunk, &o) {
            chunk.objects.push(o);
        }
    }
    // A well at the heart of every main square and village green.
    for &w in wells {
        let (i, j) = (((w[0] - ox) / SQUARE_FT).floor(), ((w[1] - oy) / SQUARE_FT).floor());
        if i >= 0.0 && j >= 0.0 && (i as usize) < SQ && (j as usize) < SQ {
            let k = j as usize * SQ + i as usize;
            if chunk.building[k] == 0 && chunk.water_level[k] <= chunk.height[k] {
                chunk.objects.push(Object { kind: Kind::Well, variant: 0, x: ((w[0] - ox) / SQUARE_FT) as f32, y: ((w[1] - oy) / SQUARE_FT) as f32, rot: 0.0, scale: 1.0, sprite: 0, turned: false });
            }
        }
    }
}
