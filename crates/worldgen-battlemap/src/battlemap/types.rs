//! The records `generate` keeps while it lays a chunk out.

use super::*;

/// Micro-relief feature from its grid cell (pure function of the cell): center (global
/// squares), radius (squares), height (ft, may be negative), steepness 0 smooth..1 cliff-edged,
/// elongation along `dir`, and an irregular outline (three harmonics of the angle).
pub(super) struct Relief {
    pub(super) cx: f64,
    pub(super) cy: f64,
    pub(super) r: f64,
    pub(super) h: f64,
    pub(super) steep: f64,
    pub(super) dir: (f64, f64),
    pub(super) elong: f64,
    pub(super) wobble: [(f64, f64); 3],
}

/// A city street's line nearest a square where the ground was shaped by hand (`key`: layout,
/// street and segment in the chunk's `layouts_near`), for steps on slopes made by hand.
#[derive(Clone)]
pub(super) struct HandStreet {
    pub(super) key: (u32, u32, u32),
    pub(super) a: [f64; 2],
    pub(super) b: [f64; 2],
    pub(super) width: f64,
    pub(super) d: f64,
}

/// A road crossing as drawn: along the road from bank to bank (the run over the channel at
/// the crossing angle, extended until both corners are 4 ft clear of every river piece): a
/// bridge deck with an 8-ft landing each side, a ford's stepping stones, or a ferry's line
/// between its jetties' ends 14 ft out in the water (`JETTY_FT` back to the banks), its raft
/// (centre, length, width ft) on the line's sagging rope 30% of the way over. Pure functions
/// of the world, so every chunk finds the same.
pub(super) struct CrossingShape {
    pub(super) kind: ShapeKind,
    pub(super) a: [f64; 2],
    pub(super) b: [f64; 2],
    /// Width (ft): the deck's, the road's, the raft's.
    pub(super) size: f64,
    pub(super) raft: Option<([f64; 2], f64, f64)>,
    /// Merged into another, or given way to it (`merge_bridges`).
    pub(super) dropped: bool,
    /// A bridge of old stone (else timber): put down so by hand.
    pub(super) stone: bool,
}

/// The bailey squares scatter may use (empty `ok`: none here), with the ways and gates it keeps clear.
pub(super) struct Yard<'a> {
    pub(super) ok: &'a [bool],
    pub(super) ways: &'a [([f64; 2], [f64; 2])],
    pub(super) gates: &'a [([f64; 2], [f64; 2])],
    pub(super) ox: f64,
    pub(super) oy: f64,
}

/// v63 countryside: what the land's scatter keeps off besides (`place_objects`): a croft's or a
/// field's squares (`HS`² halo grid; their own trees are theirs), and for trees and boulders a verge
/// two squares wide by the roads and streets (`RN`² grid as `road_near`).
pub(super) struct Keep<'a> {
    pub(super) farm: &'a [bool],
    pub(super) verge: &'a [bool],
}

/// A park as the guarantee's finishing touches need it: its outline, its benches' look, its paths
/// (segments) and gravel rounds, and a formal garden's axis.
pub(super) struct ParkMeta {
    pub(super) poly: Vec<[f64; 2]>,
    pub(super) bench: u8,
    pub(super) segs: Vec<([f64; 2], [f64; 2])>,
    pub(super) rounds: Vec<([f64; 2], f64)>,
    pub(super) axis: Option<f32>,
}
