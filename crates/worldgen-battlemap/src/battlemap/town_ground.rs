//! (0.68 cities) The ground of a town between its streets and its houses: paved up to the walls along the
//! streets, trodden yards behind them by ward; a temple's green behind its front and a noble's gardens stay as
//! they are.

use super::*;
use crate::town::catalog::Ward;

/// How far past its own edge a street is paved (ft), where the ground belongs to a ward that builds on it: a
/// house stands back up to 16 ft from its street (`fill::lay_block`).
const FRONT_FT: f64 = 16.0;

/// How far from its band a street still counts for a chunk's squares (ft): its front and its edge's ramp.
pub(super) const REACH_FT: f64 = FRONT_FT + ROAD_RAMP_FT;

/// Whether a ward (`Chunk`'s `ward_h`: from 1) paves its fronts, and how much of its yards is trodden bare: the
/// noise a square's must be under (none: its lawns and gardens stay).
fn rule(ward: u8) -> (bool, f64) {
    const NONE: f64 = -9.0;
    let is = |w: Ward| ward == w as u8 + 1;
    if is(Ward::Slum) || is(Ward::Docks) || is(Ward::Military) {
        (true, 9.0)
    } else if is(Ward::Craft) || is(Ward::Merchant) || is(Ward::Castle) || is(Ward::Plaza) {
        (true, 0.25)
    } else if is(Ward::Common) {
        (true, 0.0)
    } else if is(Ward::Temple) {
        (true, NONE)
    } else {
        (false, NONE)
    }
}

/// How each square's paving is drawn against the street's line (`road_cover`).
#[derive(Clone, Copy, PartialEq)]
pub(super) enum Side {
    /// Paved: at least half covered.
    On,
    /// Not paved: under half.
    Off,
    /// Under a building, a wall or water, which hide it: by the line alone, so no step shows beside them.
    Free,
}

/// Paves a town's fronts and treads its yards (`urb_h`), on the squares nothing else has claimed (`open`), and
/// widens the streets' distances (`street`: ft inside the nearest street's band) by the fronts. A pure function
/// of where the square is, so chunks agree along their edges.
pub(super) fn lay(seed: u64, ward_h: &[u8], urb_h: &mut [u8], street: &mut [f64], open: impl Fn(usize) -> bool, center: impl Fn(usize) -> [f64; 2]) {
    for h in 0..HS * HS {
        if ward_h[h] == 0 {
            continue;
        }
        let (front, bare) = rule(ward_h[h]);
        if front {
            street[h] += FRONT_FT;
        }
        if urb_h[h] != 0 || !open(h) {
            continue;
        }
        if front && street[h] > 0.0 {
            urb_h[h] = URBAN_STREET;
        } else if bare > -1.0 {
            let c = center(h);
            if bare > 1.0 || crate::core::noise::gradient2(seed ^ 0x7a2d, c[0] / 55.0, c[1] / 55.0) < bare {
                urb_h[h] = URBAN_YARD;
            }
        }
    }
}
