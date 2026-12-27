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

/// A roof as packed: style (0 hip, 1 battlements, 2 cone) | (tint + 1) << 2 (0: picked) | what else
/// it shows << 5 (`town::roof::mark`).
pub(super) fn roof_byte(l: &crate::town::Layout, b: &crate::town::Building, battlements: bool) -> u8 {
    let style = if battlements {
        1
    } else if b.roof == Some(crate::town::RoofStyle::Cone) {
        2
    } else {
        0
    };
    let mark = if style == 0 { crate::town::roof::mark(l, b) as u8 } else { 0 };
    style | (b.tint.map_or(0, |t| t + 1) & 7) << 2 | mark << 5
}

/// A roof's look as packed (`town::roof::look`): material id | its street front << 4 (the side of its
/// footprint + 1, for a mark that hangs there, `town::roof::front`) | 0x80 a steppe home's yurt (R5 towns,
/// 115: its colour variant then its felt, `town::yurts::felt`), or on clay tile no round roof's the south's and
/// the dry lands' barrel tile (0.68 cities; the rest's flat scales), shape id | 0x10 smoke-darkened |
/// colour variant << 5, weathering 0-255.
pub(super) fn look_bytes(l: &crate::town::Layout, b: &crate::town::Building) -> [u8; 3] {
    let k = crate::town::roof::look(l, b);
    let yurt = k.shape == crate::town::roof::Shape::Round && b.poly.len() == crate::town::roof::ROUND_SIDES && crate::town::yurts::is_steppe_home(l, b);
    let barrel = k.material == crate::town::roof::Material::ClayTile && k.shape != crate::town::roof::Shape::Round && matches!(l.culture_of(b.id) % 5, 2 | 3);
    [k.material as u8 | crate::town::roof::front(l, b) << 4 | if yurt || barrel { 0x80 } else { 0 }, k.shape as u8 | if k.smoke { 0x10 } else { 0 } | k.shade << 5, k.wear]
}
