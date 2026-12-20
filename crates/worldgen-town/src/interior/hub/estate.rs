//! Older palaces, laid out as hall houses on `keep`'s zones with rooms of their own (noble estates
//! are Victorian houses: `villa`):
//! - an older palace (any city's but the capital's): a big keep without the defences, its great hall
//!   (a throne dais at its far end: `super::super::hall_styles`) with a guard room by the entrance in
//!   the service end, a guard room and a chapel off the dais end, the audience chamber (the presence
//!   chamber, where a keep has its great chamber) and the solar by the stair, a long gallery down the
//!   top storey's long wall, a treasury.

use super::{Kind, Kinds, Plan};

/// The rooms each upper floor must still have, in order (`Plan::pending`).
pub(super) fn pending(kind: Kind) -> Vec<&'static str> {
    let _ = kind;
    vec!["great chamber", "solar", "treasury"]
}

/// The dais end's rooms each side of the landing: the front side's, the far side's.
pub(super) fn dais_rooms(p: &Plan) -> (&'static str, &'static str) {
    let _ = p;
    ("guardroom", "chapel")
}

/// The service end's rooms across it (by weight), `w` squares across.
pub(super) fn service(kind: Kind, w: usize) -> Vec<(&'static str, f64)> {
    match (kind, w >= 7) {
        // (An older palace's guard room by the entrance, on the screens passage.)
        (Kind::OldPalace, true) => vec![("guardroom", 1.0), ("kitchen", 1.6), ("pantry", 1.0)],
        (Kind::OldPalace, false) => vec![("kitchen", 1.6), ("guardroom", 1.0)],
        (_, true) => vec![("buttery", 1.0), ("kitchen", 1.6), ("pantry", 1.0)],
        _ => vec![("kitchen", 1.6), ("buttery", 1.0)],
    }
}

/// The rooms beside a hall narrower than the body, by weight, and what fills the rest.
pub(super) fn hall_kinds(kind: Kind) -> (Kinds, &'static [&'static str]) {
    match kind {
        Kind::OldPalace => (vec![("antechamber", 1.4), ("chamber", 1.2), ("guest chamber", 1.0), ("wardrobe", 0.6)], &["chamber", "storeroom", "guest chamber"]),
        _ => (vec![("chamber", 1.4), ("study", 1.0), ("storeroom", 0.8), ("wardrobe", 0.6)], &["chamber", "storeroom"]),
    }
}

/// The rooms floor `n` above the hall holds besides what must be somewhere (`last`: the top storey).
pub(super) fn upper_kinds(kind: Kind, n: usize, last: bool) -> Kinds {
    match (kind, n) {
        (Kind::OldPalace, 1) => vec![("chamber", 1.4), ("guest chamber", 1.1), ("wardrobe", 0.7), ("study", 0.9)],
        (Kind::OldPalace, _) if last => vec![("servants' quarters", 1.5), ("guest chamber", 1.3), ("library", 1.2), ("chamber", 1.0), ("storeroom", 0.8)],
        (Kind::OldPalace, _) => vec![("guest chamber", 1.5), ("library", 1.2), ("chamber", 1.0), ("wardrobe", 0.6)],
        (_, 1) => vec![("bedchamber", 1.6), ("chamber", 1.2), ("study", 0.9), ("wardrobe", 0.6)],
        _ => vec![("chamber", 1.4), ("servants' quarters", 1.1), ("storeroom", 0.8)],
    }
}

/// The names of a hall house's floors: the hall's, the lord's, the others'.
pub(super) fn names(kind: Kind) -> [&'static str; 3] {
    match kind {
        Kind::OldPalace => ["Hall", "State floor", "Upper floor"],
        _ => ["Ground floor", "Family floor", "Upper floor"],
    }
}

impl Plan {
    /// An older palace's rooms as named in it once a floor is laid out: its great chamber is its
    /// audience chamber.
    pub(super) fn estate_names(&self, rooms: &mut [crate::interior::Room], _ground: bool) {
        for r in rooms.iter_mut() {
            r.kind = match (self.kind, r.kind) {
                (Kind::OldPalace, "great chamber") => "audience chamber",
                (_, k) => k,
            };
        }
    }

    /// An older palace (not a keep or a barracks).
    pub(super) fn estate(&self) -> bool {
        self.kind == Kind::OldPalace
    }
}
