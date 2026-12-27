//! Packed bytes the payload carries: a keep piece's code, a roof, a roof's look.

use super::*;

/// A keep piece's code in the payload: 0 body, 1 round tower, 2 square tower, 3 forebuilding, 4
/// wing (its top, `town::keep_tops` with its donjon's end, in the high four bits).
pub(super) fn part_code(kind: crate::town::PartKind) -> u8 {
    use crate::town::PartKind as K;
    match kind {
        K::Body => 0,
        K::Tower { round: true } => 1,
        K::Tower { round: false } => 2,
        K::Forebuilding => 3,
        K::Wing => 4,
        K::Apse => APSE_PART,
    }
}

/// A flat roof's plan as a piece's points (`ROOF_PLAN_PART`): its grid's corner (chunk squares), the way
/// grid x runs, then the stairs and each thing standing on it (`ROOF_ITEMS`) as two whole numbers: x | y << 8,
/// and what | width << 4 | height << 8 | variant << 12 (the stairs' variant the stair house's door: its square
/// | its side << 1). Its domes aren't listed: the roof's own (`town::roof::domes`).
pub(super) fn roof_plan_points(p: &crate::interior::RoofPlan, origin: [f32; 2]) -> Vec<[f32; 2]> {
    let packed = |x: usize, y: usize, w: usize, h: usize, what: usize, v: usize| [(x.min(255) | y.min(255) << 8) as f32, (what | w.min(15) << 4 | h.min(15) << 8 | v.min(15) << 12) as f32];
    let [x, y, w, h] = p.stairs;
    let stairs = p.head.map_or(packed(x, y, w, h, 0, 0), |(k, side)| packed(x, y, w, h, 1, k | side << 1));
    let items = p.items.iter().filter_map(|it| {
        let what = ROOF_ITEMS.iter().position(|k| *k == it.kind)? + 2;
        Some(packed(it.x as usize, it.y as usize, it.w as usize, it.h as usize, what, it.variant.unwrap_or(0) as usize))
    });
    [origin, [p.axis[0] as f32, p.axis[1] as f32], stairs].into_iter().chain(items).collect()
}
