//! The swamp hag's hut (biome dressing, 0.67): a rare find of the battlemap (`battlemap::finds`) and
//! the one building that stands in no layout. Its place, footprint and door are a pure function of
//! the world's seed and its find cell, so the chunk that raises it and its interior (`h:<cx>:<cy>`)
//! agree without either reading the other: the chunk decides whether it stands (its ground), the
//! interior only how it is inside.

use super::*;
use crate::core::rng::hash2;

/// Side of a find's lattice cell (battlemap squares): one candidate a cell, jittered within it
/// (`battlemap::finds`).
pub const FIND_CELL: f64 = 40.0;
/// Half the hut's depth (ft), front to back, and half its width (along its front).
pub const HUT_HALF_D_FT: f64 = 7.5;
pub const HUT_HALF_W_FT: f64 = 10.0;
/// Its corners' reach from its middle (ft).
pub const HUT_R_FT: f64 = 12.5;
/// The layout number its interior is built as (none: `town::rng_key` falls back on the number).
const HUT_LAYOUT: u32 = u32::MAX;

/// A hut as it stands (world ft).
pub struct Hut {
    pub center: P,
    /// Its footprint: a rectangle, its front (a long side) square to `door`.
    pub poly: Vec<P>,
    /// The way its door faces (unit): toward its fire.
    pub door: P,
    /// Keys its interior's randomness.
    key: u64,
}

/// The finds' seed (`battlemap::finds`), from the battlemap's stream.
pub fn find_seed(world: &World) -> u64 {
    hash2(world.stream("battlemap"), 0xf1d5, 67)
}

/// Find cell (cx, cy)'s candidate as a hut (`fseed`: `find_seed`). Its middle is the cell's first
/// two draws, as every find's; the rest from a stream of its own.
pub fn hut(fseed: u64, cx: i64, cy: i64) -> Hut {
    let h = hash2(fseed, cx, cy);
    let mut rng = Pcg32::new(h, 11);
    let span = FIND_CELL * SQUARE_FT;
    let center = [(cx as f64 + 0.1 + 0.8 * rng.next_f64()) * span, (cy as f64 + 0.1 + 0.8 * rng.next_f64()) * span];
    let mut own = Pcg32::new(h, 12);
    let a = own.range(0.0, std::f64::consts::TAU);
    let u = [libm::cos(a), libm::sin(a)];
    let v = [-u[1], u[0]];
    let poly = [(-1.0, -1.0), (1.0, -1.0), (1.0, 1.0), (-1.0, 1.0)].iter().map(|&(a, b)| add(center, add(mul(u, a * HUT_HALF_D_FT), mul(v, b * HUT_HALF_W_FT)))).collect();
    Hut { center, poly, door: u, key: h }
}

/// The hut whose walls hold world point (x, y), if its cell's candidate were a hut (the battlemap
/// says whether one stands there): its id.
pub fn hut_at(world: &World, x: f64, y: f64) -> Option<String> {
    let span = FIND_CELL * SQUARE_FT;
    let (cx, cy) = (crate::core::floor(x / span) as i64, crate::core::floor(y / span) as i64);
    if cx < 0 || cy < 0 {
        return None;
    }
    let h = hut(find_seed(world), cx, cy);
    (geom::dist(h.center, [x, y]) <= HUT_R_FT + 1.0).then(|| format!("h:{cx}:{cy}"))
}

impl Hut {
    /// How far its walls are from its middle the way of angle `a` (radians; ft).
    pub fn wall_at(&self, a: f64) -> f64 {
        let d = a - libm::atan2(self.door[1], self.door[0]);
        (HUT_HALF_D_FT / libm::cos(d).abs().max(1e-9)).min(HUT_HALF_W_FT / libm::sin(d).abs().max(1e-9))
    }

    /// The hut as a building of a layout of its own: a hovel, thatched and hipped, its door toward its
    /// fire (the layout's middle far off that way, which a building's front faces with no street
    /// near). Its floor at the ground the world's map has there, or its water table's if higher.
    pub fn layout(&self, t0: &T0) -> (Layout, town::Building) {
        // (On a swamp's hummock: at least the water table's height there.)
        let n = self.poly.len() as f64;
        let ground = self.poly.iter().map(|q| t0.sample(q[0], q[1], 20.0)).sum::<f64>() / n;
        let water = self.poly.iter().map(|q| t0.sample_water(q[0], q[1]) as f64).sum::<f64>() / n;
        let pad_ft = ground.max(water) as f32;
        let b = town::Building {
            poly: self.poly.clone(),
            ward: town::catalog::Ward::Rural,
            func: None,
            residential: 0,
            name: Some("Hag's hut".into()),
            floors: 1,
            pad_ft,
            structure: Structure::Roofed,
            roof: None,
            tint: None,
            material: Some(town::roof::Material::Thatch as u8),
            shape: Some(town::roof::Shape::Hip as u8),
            shade: None,
            id: (self.key >> 40) as u32,
            parts: Vec::new(),
            keep: None,
            deck: None,
        };
        let mut l = Layout { site: true, ..Layout::empty(HUT_LAYOUT, add(self.center, mul(self.door, 1000.0)), 2.0 * HUT_R_FT, crate::t0::settle::Tier::Village) };
        l.roof_seed = self.key;
        l.buildings.push(b.clone());
        (l, b)
    }
}

/// The interior of the hut of find cell (cx, cy) (`h:<cx>:<cy>`).
pub fn interior(world: &World, t0: &T0, cx: usize, cy: usize) -> Interior {
    let (l, b) = hut(find_seed(world), cx as i64, cy as i64).layout(t0);
    let mut it = build(world, t0, &l, HUT_LAYOUT as usize, &b);
    it.id = format!("h:{cx}:{cy}");
    cauldron(&mut it);
    it
}

/// Puts a cauldron on the hut's floor: on a free square (no furniture, off the stairs and the doors'
/// squares), the one with the most open squares beside it (the stairs' among them) that leaves every
/// open square reachable.
fn cauldron(it: &mut Interior) {
    let (nx, ny, st) = (it.nx, it.ny, it.stairs);
    let lvl = &mut it.levels[it.entry_level];
    let marks: Vec<(bool, bool)> = (0..nx * ny)
        .map(|k| {
            let (x, y) = (k % nx, k / nx);
            let on = |ix: usize, iy: usize, w: usize, h: usize| x >= ix && x < ix + w && y >= iy && y < iy + h;
            (lvl.cells[k] >= 0 && !lvl.furniture.iter().any(|f| on(f.x as usize, f.y as usize, f.w as usize, f.h as usize)), !on(st[0], st[1], st[2], st[3]))
        })
        .collect();
    let (walk, free): (Vec<bool>, Vec<bool>) = marks.into_iter().map(|(w, off)| (w, w && off)).unzip();
    let by_door = |k: usize| {
        let (x, y) = ((k % nx) as f32, (k / nx) as f32);
        lvl.doors.iter().any(|d| {
            let m = [0.5 * (d.a[0] + d.b[0]), 0.5 * (d.a[1] + d.b[1])];
            m[0] >= x && m[0] <= x + 1.0 && m[1] >= y && m[1] <= y + 1.0
        })
    };
    let near = |k: usize| -> Vec<usize> {
        let (x, y) = (k % nx, k / nx);
        let mut v = Vec::new();
        if x > 0 { v.push(k - 1) }
        if x + 1 < nx { v.push(k + 1) }
        if y > 0 { v.push(k - nx) }
        if y + 1 < ny { v.push(k + nx) }
        v
    };
    // (Every free square but `c` reached from the first of them.)
    let whole = |c: usize| {
        let open: Vec<bool> = (0..nx * ny).map(|k| walk[k] && k != c).collect();
        let Some(s) = (0..nx * ny).find(|&k| open[k]) else { return false };
        let (mut seen, mut todo) = (vec![false; nx * ny], vec![s]);
        seen[s] = true;
        while let Some(k) = todo.pop() {
            for q in near(k) {
                if open[q] && !seen[q] {
                    seen[q] = true;
                    todo.push(q);
                }
            }
        }
        (0..nx * ny).all(|k| !open[k] || seen[k])
    };
    let mut spots: Vec<(usize, usize)> = (0..nx * ny).filter(|&k| free[k] && !by_door(k)).map(|k| (near(k).iter().filter(|&&q| walk[q]).count(), k)).collect();
    spots.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
    if let Some(&(_, k)) = spots.iter().find(|&&(_, k)| whole(k)) {
        super::furnish::push_item(&mut lvl.furniture, "cauldron", k % nx, k / nx);
    }
}
