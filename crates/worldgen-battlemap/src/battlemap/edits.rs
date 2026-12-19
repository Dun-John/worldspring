//! Edits made by hand to a generated chunk: objects cleared and objects put down.

use super::*;

/// Objects put down and taken away by hand (`Edits::objects`, `Edits::cleared`): generated
/// objects matching a clear go, then those put down in this chunk (by their centre) are added.
pub(super) fn apply_edits(c: &mut Chunk, e: &crate::world::Edits, ox: f64, oy: f64) {
    use crate::world::ObjKind;
    let chunk_ft = SQ as f64 * SQUARE_FT;
    if !e.cleared.is_empty() {
        let reach = |cl: &crate::world::Clear| cl.r.unwrap_or(0.25 * SQUARE_FT);
        let near: Vec<&crate::world::Clear> = e
            .cleared
            .values()
            .filter(|cl| {
                let r = reach(cl);
                cl.x + r >= ox && cl.x - r < ox + chunk_ft && cl.y + r >= oy && cl.y - r < oy + chunk_ft
            })
            .collect();
        if !near.is_empty() {
            c.objects.retain(|o| {
                let (x, y) = (ox + o.x as f64 * SQUARE_FT, oy + o.y as f64 * SQUARE_FT);
                let kind = o.kind as u16;
                !near.iter().any(|cl| {
                    let d2 = (x - cl.x) * (x - cl.x) + (y - cl.y) * (y - cl.y);
                    let r = reach(cl);
                    match cl.kind {
                        Some(k) => k == kind && d2 <= r * r,
                        None => cl.r.is_some() && d2 <= r * r && (cl.kinds.is_empty() || cl.kinds.contains(&kind)),
                    }
                })
            });
        }
    }
    for p in e.objects.values() {
        if p.x < ox || p.y < oy || p.x >= ox + chunk_ft || p.y >= oy + chunk_ft {
            continue;
        }
        let (x, y) = (((p.x - ox) / SQUARE_FT) as f32, ((p.y - oy) / SQUARE_FT) as f32);
        let scale = if p.scale.is_finite() { p.scale.clamp(0.1, 10.0) } else { 1.0 };
        let rot = if p.rot.is_finite() { p.rot } else { 0.0 };
        let mut o = Object { kind: Kind::Crate, variant: p.variant, x, y, rot, scale, sprite: 0, turned: p.turned };
        match &p.kind {
            ObjKind::Builtin(k) => match kind_of(*k) {
                Some(k) => o.kind = k,
                None => continue,
            },
            ObjKind::Sprite(_) => {
                let Some(id) = p.kind.sprite() else { continue };
                let at = match c.sprites.iter().position(|s| s.asset == id) {
                    Some(i) => i,
                    None => {
                        let m = e.sprites.get(id).cloned().unwrap_or_default();
                        let name = if m.name.is_empty() { "custom object".to_string() } else { m.name.clone() };
                        let info = KindInfo {
                            id: SPRITE_KIND + c.sprites.len() as u16,
                            name: "custom object",
                            radius: (m.size.clamp(0.1, 40.0) / 2.0),
                            blocks_move: m.blocks_move,
                            blocks_sight: m.blocks_sight,
                            cover: m.cover.min(3),
                            difficult: m.difficult,
                            height_ft: m.height_ft.max(0.0),
                            hazard: None,
                            feature: true,
                        };
                        c.sprites.push(ChunkSprite { asset: id.to_string(), name, info });
                        c.sprites.len() - 1
                    }
                };
                o.sprite = at as u16 + 1;
            }
        }
        c.objects.push(o);
    }
}

pub(super) fn retier(c: &mut Chunk, sea: f64) {
    for k in 0..c.height.len() {
        c.tier[k] = crate::core::floor((c.height[k] as f64 - sea) / TIER_FT) as i16;
    }
}
