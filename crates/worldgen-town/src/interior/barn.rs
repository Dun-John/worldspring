//! A field barn's inside (`town::farmyard`; its id `fb:<x>:<y>`, the world foot its middle stands on): a threshing floor
//! behind the doors, stalls one side of it and the hay bay the other, a ladder up to a hayloft open over the floor's
//! front. Made when it is asked for, as every interior is; nothing of it is in the map's own data.

use super::*;
use crate::town::farmyard::Farmyard;

/// The loft's height above the ground (ft), under a 14 ft ridge.
const LOFT_FT: f32 = 8.0;

/// The inside of the barn `id`, if one stands there.
pub(super) fn generate(world: &World, t0: &T0, id: &str) -> Option<Interior> {
    let y = town::farmyard::by_id(world, t0, id)?;
    Some(build(world, t0, &y))
}

fn build(world: &World, t0: &T0, y: &Farmyard) -> Interior {
    let c = y.barn();
    let mut rng = Pcg32::new(hash3(world.stream("interior.barn"), y.key as i64, 0, 0), 71);
    // The grid along its front, row 0 behind it; its axes turn as every grid's do.
    let (along, inward) = (geom::unit(sub(c[1], c[0])), geom::unit(sub(c[3], c[0])));
    let u = if along[0] * inward[1] - along[1] * inward[0] > 0.0 { along } else { mul(along, -1.0) };
    let v = [-u[1], u[0]];
    let nx = crate::core::round(geom::dist(c[0], c[1]) / SQUARE_FT) as usize;
    let ny = crate::core::round(geom::dist(c[0], c[3]) / SQUARE_FT) as usize;
    let mid = geom::centroid(&c);
    let origin = sub(mid, add(mul(u, 0.5 * nx as f64 * SQUARE_FT), mul(v, 0.5 * ny as f64 * SQUARE_FT)));

    // Three bays: the threshing floor in the middle (two squares wide, three where the barn is an odd number long).
    let floor = 2 + nx % 2;
    let (f0, f1) = ((nx - floor) / 2, (nx + floor) / 2);
    let hay_first = rng.next_f64() < 0.5;
    // (The ladder at the back of the hay bay, by the floor.)
    let stairs = [if hay_first { f0 - 1 } else { f1 }, ny - 1, 1, 1];
    let bay = |i: usize| if i < f0 { 0 } else if i < f1 { 1 } else { 2 };
    let room = |kind| Room { kind, squares: 0, raise_ft: 0.0, center: [0.0; 2], shape: 0 };
    let (left, right) = if hay_first { ("hay mow", "stables") } else { ("stables", "hay mow") };
    let hints = Hints { front: Some((1, vec![(0, f0 + floor / 2, 0)])), ..Default::default() };

    let lattice = world.geom.spacing_ft(world.geom.first_refine_level.saturating_sub(1));
    let pad = (t0.ground_at(mid[0], mid[1], lattice) + crate::lod::bluffs::Over::points(world, t0, &[mid]).at(mid[0], mid[1])) as f32;
    let pad = pad + crate::ground::shift_at(&world.file.edits, t0, mid, pad);
    let mut levels = Vec::new();
    for (z, name) in [(0i8, "Barn floor"), (1, "Hayloft")] {
        let (mut rooms, cells): (Vec<Room>, Vec<i16>) = if z == 0 {
            (vec![room(left), room("threshing floor"), room(right)], (0..nx * ny).map(|k| bay(k % nx)).collect())
        } else {
            // (The loft runs along the back over the threshing floor.)
            (vec![room("hayloft"), room(OPEN_BELOW)], (0..nx * ny).map(|k| (bay(k % nx) == 1 && k / nx + 2 < ny) as i16).collect())
        };
        finish_rooms(&mut rooms, &cells, nx);
        let mut lvl = connect_with(cells, rooms, nx, ny, stairs, 0, z == 0, None, &|_, _| true, (z == 0).then_some(&hints), &mut rng);
        windows(&mut lvl, nx, ny, z == 0);
        lvl.z = z;
        lvl.name = name.to_string();
        lvl.elevation_ft = pad + LOFT_FT * z as f32;
        furnish(&mut lvl, nx, ny, stairs, None, &[], &mut rng);
        levels.push(lvl);
    }
    Interior {
        id: y.id(),
        settlement: town::farmyard::nearest(t0, mid),
        building: 0,
        name: None,
        theme: None,
        stone: 0,
        look: 0,
        function: "Barn",
        origin,
        axis: u,
        across: v,
        nx,
        ny,
        levels,
        entry_level: 0,
        stairs,
        sprites: Vec::new(),
        outlines: Vec::new(),
        yard: Vec::new(),
        roof: None,
    }
}
