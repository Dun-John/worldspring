//! Where an object's footprint falls on the chunk's squares.

use super::*;

/// Whether an object's footprint disc touches a square of the chunk for which `hit` holds.
pub(super) fn touches_square(o: &Object, hit: impl Fn(usize) -> bool) -> bool {
    let r = info(o.kind as u16).radius * o.scale;
    let span = |v: f32| ((v - r).max(0.0) as usize, ((v + r).max(0.0) as usize).min(SQ - 1));
    let ((x0, x1), (y0, y1)) = (span(o.x), span(o.y));
    (y0..=y1).any(|y| {
        (x0..=x1).any(|x| {
            let (dx, dy) = (o.x - o.x.clamp(x as f32, x as f32 + 1.0), o.y - o.y.clamp(y as f32, y as f32 + 1.0));
            dx * dx + dy * dy < r * r && hit(y * SQ + x)
        })
    })
}

/// Whether an object's footprint touches a wall or tower square (it would be drawn over them).
pub(super) fn on_wall(urban: &[u8], o: &Object) -> bool {
    touches_square(o, |k| matches!(urban[k], URBAN_WALL | URBAN_TOWER | URBAN_TOWER_FLOOR))
}
