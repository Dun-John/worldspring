//! Pockets laid out room by room, each kind by a plan of its own (one of a few variants): its first room is put
//! down, then each other room in the plan's order, off the rooms it belongs with, by way of a door or a
//! short passage, wherever it fits best in the block (`Pull`): the entry toward the tunnel, the inner rooms away from
//! it, the last behind a hidden door. Rock is left between rooms that don't open on each other, so the outline is the
//! rooms'. Natural ones are caves joined by crawlways, a ruin's houses are broken. A block too tight for the plan is
//! filled by its outline instead (`built`, `chambers`).

use super::*;
use crate::under::grow::{Side, mask};

/// Which walls of the room it opens off a room may take.
#[derive(Clone, Copy, PartialEq)]
enum Walls {
    Any,
    /// The short ones, at the ends of its length (any of a square one's), in their middle.
    Ends,
    /// The long ones.
    Flanks,
}

/// How a room is cut and opens.
#[derive(Clone, Copy, PartialEq)]
enum Cut {
    /// Its template's outline, by a door.
    Clean,
    /// Its template's outline, its whole front open on the room it opens off.
    Open,
    /// Corners fallen in, half its front broken open.
    Broken,
    /// A cave: a ragged blob in its box, by open gaps.
    Cave,
}

/// Where in the block a room leans.
#[derive(Clone, Copy, PartialEq)]
enum Pull {
    /// Toward the tunnel the way in comes from.
    Tunnel,
    /// Away from it.
    Away,
    /// Anywhere.
    Free,
}

/// A room of a plan: its kind, template, sizes (along the wall it opens off, deep; the first that fits), the kinds it
/// may open off (any already placed), walls, passage lengths to it (0: straight through the wall), pull, and whether
/// its door is hidden.
#[derive(Clone, Copy)]
struct Step {
    kind: &'static str,
    t: Template,
    sizes: &'static [(usize, usize)],
    off: &'static [&'static str],
    walls: Walls,
    neck: (usize, usize),
    pull: Pull,
    secret: bool,
    cut: Cut,
}

/// A plan: its first room (kind, template, sizes: long side first, rock kept free along its long walls for niches,
/// its cut), its entry, and the rest in order; `keys`: the rooms it is not itself without (`compose` counts those that
/// found no place); `back`: rooms its second way out leaves from, and that way's kind; `rings`: rooms given a second
/// way to another, where one is near (one of them, the first that can be).
struct Layout {
    first: (&'static str, Template, &'static [(usize, usize)], usize, Cut),
    entry: Step,
    rooms: &'static [Step],
    keys: &'static [&'static str],
    back: (&'static [&'static str], &'static str),
    rings: &'static [&'static str],
}

const fn step(kind: &'static str, t: Template, sizes: &'static [(usize, usize)], off: &'static [&'static str], neck: (usize, usize), pull: Pull) -> Step {
    Step { kind, t, sizes, off, walls: Walls::Any, neck, pull, secret: false, cut: Cut::Clean }
}
const fn ends(s: Step) -> Step {
    Step { walls: Walls::Ends, ..s }
}
const fn flanks(s: Step) -> Step {
    Step { walls: Walls::Flanks, ..s }
}
const fn secret(s: Step) -> Step {
    Step { secret: true, ..s }
}

const fn cut(cut: Cut, s: Step) -> Step {
    Step { cut, ..s }
}
/// A cave of about these sizes.
const fn cave(kind: &'static str, sizes: &'static [(usize, usize)], off: &'static [&'static str], neck: (usize, usize), pull: Pull) -> Step {
    cut(Cut::Cave, step(kind, Rect, sizes, off, neck, pull))
}

const NICHES: &str = "burial niches";
/// How long a niche gallery's bays reach into the rock.
const BAY: usize = 2;

/// Forgotten crypt: a long gallery of burial bays from an embalming room to a bone chapel, a sealed tomb hidden behind
/// the chapel; or an octagonal ossuary with galleries running off it.
static CRYPT: [Layout; 2] = [
    Layout {
        first: (NICHES, Rect, &[(23, 3), (19, 3), (15, 3), (11, 3), (9, 3)], BAY, Cut::Clean),
        entry: step("embalming room", Rect, &[(5, 4), (4, 4), (3, 3)], &[NICHES], (1, 5), Pull::Tunnel),
        rooms: &[
            ends(step("bone chapel", Apse, &[(9, 8), (7, 7), (7, 6), (5, 5)], &[NICHES], (0, 4), Pull::Away)),
            secret(step("sealed tomb", Rect, &[(5, 5), (4, 4), (3, 4), (3, 3)], &["bone chapel"], (1, 5), Pull::Away)),
            flanks(step("ossuary", Octagon, &[(7, 7), (5, 5)], &[NICHES], (3, 4), Pull::Free)),
            flanks(step("charnel pit", Round, &[(7, 7), (5, 5)], &[NICHES], (3, 4), Pull::Free)),
            step("reliquary", Rect, &[(4, 4), (3, 3)], &["ossuary", "bone chapel"], (1, 3), Pull::Away),
            step("tomb", Rect, &[(5, 4), (3, 4)], &["charnel pit", "ossuary", "embalming room"], (1, 3), Pull::Free),
        ],
        keys: &["bone chapel", "sealed tomb"],
        back: (&["charnel pit", "ossuary", "tomb", "reliquary", NICHES], PASSAGES[1]),
        rings: &["charnel pit", "tomb", "reliquary"],
    },
    Layout {
        first: ("ossuary", Octagon, &[(11, 11), (9, 9), (7, 7)], 0, Cut::Clean),
        entry: step("embalming room", Rect, &[(5, 4), (4, 4), (3, 3)], &["ossuary"], (1, 5), Pull::Tunnel),
        rooms: &[
            step(NICHES, Rect, &[(3, 15), (3, 11), (3, 9), (3, 7)], &["ossuary"], (0, 1), Pull::Away),
            // (Off a gallery's end, or the ossuary where the gallery took the block's length.)
            ends(step("bone chapel", Apse, &[(7, 7), (7, 6), (5, 5)], &[NICHES, "ossuary"], (0, 5), Pull::Away)),
            secret(step("sealed tomb", Rect, &[(5, 5), (4, 4), (3, 4), (3, 3)], &["bone chapel"], (1, 5), Pull::Away)),
            step(NICHES, Rect, &[(3, 13), (3, 9), (3, 7)], &["ossuary"], (0, 1), Pull::Free),
            step("charnel pit", Round, &[(7, 7), (5, 5)], &["ossuary", "embalming room"], (1, 4), Pull::Free),
            step("tomb", Rect, &[(5, 4), (3, 4)], &["ossuary", "charnel pit"], (1, 3), Pull::Free),
        ],
        keys: &["bone chapel", "sealed tomb"],
        back: (&["charnel pit", "ossuary", "tomb", "reliquary", NICHES], PASSAGES[1]),
        rings: &["charnel pit", "tomb", "reliquary"],
    },
];

/// Thieves' den: a lookout behind the hidden door, a big common room everything opens off, the captain at the back
/// with the loot behind another hidden door and a crawl out to another tunnel. The common room square-built or
/// eight-sided.
static DEN: [Layout; 2] = [
    Layout {
        first: ("common room", Rect, &[(13, 10), (12, 9), (10, 8), (9, 7), (7, 6)], 0, Cut::Clean),
        entry: DEN_ENTRY,
        rooms: DEN_ROOMS,
        keys: &["captain's quarters", "loot store"],
        back: DEN_BACK,
        rings: &["counting room", "storeroom", "fence's counter"],
    },
    Layout {
        first: ("common room", Octagon, &[(13, 13), (11, 11), (9, 9), (7, 7)], 0, Cut::Clean),
        entry: DEN_ENTRY,
        rooms: DEN_ROOMS,
        keys: &["captain's quarters", "loot store"],
        back: DEN_BACK,
        rings: &["counting room", "storeroom", "fence's counter"],
    },
];
const DEN_ENTRY: Step = step("lookout", Rect, &[(4, 3), (3, 3)], &["common room"], (2, 6), Pull::Tunnel);
static DEN_ROOMS: &[Step] = &[
    step("captain's quarters", Rect, &[(7, 5), (6, 5), (5, 4), (4, 4)], &["common room"], (1, 4), Pull::Away),
    secret(step("loot store", Rect, &[(5, 4), (4, 4), (3, 3)], &["captain's quarters"], (0, 2), Pull::Away)),
    step("fence's counter", Rect, &[(5, 4), (4, 3)], &["lookout", "common room"], (0, 2), Pull::Tunnel),
    step("bunk room", Rect, &[(8, 4), (6, 4), (5, 4)], &["common room"], (0, 3), Pull::Free),
    step("kitchen", Rect, &[(5, 4), (4, 4)], &["common room"], (0, 1), Pull::Free),
    step("storeroom", Rect, &[(4, 5), (4, 4), (3, 3)], &["kitchen", "bunk room"], (0, 2), Pull::Free),
    step("counting room", Rect, &[(4, 4), (3, 3)], &["captain's quarters", "common room"], (0, 3), Pull::Free),
];
const DEN_BACK: (&[&str], &str) = (&["captain's quarters", "loot store"], "escape crawl");

/// Smugglers' cache: a cistern dock by the tunnel, a wide run hauled along to the stores at its far end, the
/// contraband behind them hidden; or the stores right on the dock.
static CACHE: [Layout; 2] = [
    Layout {
        first: ("cistern dock", Rect, &[(11, 9), (10, 8), (8, 7), (7, 6)], 0, Cut::Clean),
        entry: step("culvert landing", Rect, &[(5, 4), (4, 3)], &["cistern dock"], (0, 3), Pull::Tunnel),
        rooms: &[
            step(RUN, Rect, &[(2, 15), (2, 12), (2, 9), (2, 6)], &["cistern dock"], (0, 0), Pull::Away),
            ends(step("smugglers' cache", Rect, &[(10, 7), (8, 6), (6, 6), (5, 5)], &[RUN, "cistern dock"], (0, 2), Pull::Away)),
            secret(step("contraband store", Rect, &[(6, 4), (4, 4), (3, 3)], &["smugglers' cache"], (0, 3), Pull::Away)),
            flanks(step("storeroom", Rect, &[(5, 4), (4, 4), (3, 3)], &[RUN], (0, 2), Pull::Free)),
            flanks(step("bunk room", Rect, &[(6, 4), (5, 4), (4, 4)], &[RUN], (0, 2), Pull::Free)),
            step("counting room", Rect, &[(4, 4), (3, 3)], &["smugglers' cache"], (1, 3), Pull::Free),
            step("kitchen", Rect, &[(4, 4), (3, 4)], &["bunk room", "cistern dock"], (0, 2), Pull::Free),
            step("lookout", Rect, &[(3, 3)], &["culvert landing"], (1, 4), Pull::Tunnel),
        ],
        keys: &["contraband store"],
        back: (&["contraband store", "smugglers' cache"], RUN),
        rings: &["counting room", "kitchen", "storeroom"],
    },
    Layout {
        first: ("smugglers' cache", Rect, &[(14, 9), (12, 8), (10, 7), (8, 6)], 0, Cut::Clean),
        entry: step("culvert landing", Rect, &[(5, 4), (4, 3)], &["smugglers' cache"], (1, 5), Pull::Tunnel),
        rooms: &[
            step("cistern dock", Octagon, &[(9, 9), (7, 7)], &["smugglers' cache", "culvert landing"], (0, 2), Pull::Free),
            secret(step("contraband store", Rect, &[(6, 4), (4, 4), (3, 3)], &["smugglers' cache"], (1, 4), Pull::Away)),
            step("bunk room", Rect, &[(6, 4), (5, 4), (4, 4)], &["smugglers' cache"], (0, 3), Pull::Free),
            step("counting room", Rect, &[(4, 4), (3, 3)], &["smugglers' cache", "bunk room"], (1, 3), Pull::Away),
            step("kitchen", Rect, &[(4, 4), (3, 4)], &["bunk room"], (0, 2), Pull::Free),
            step("lookout", Rect, &[(3, 3)], &["culvert landing", "cistern dock"], (1, 4), Pull::Tunnel),
        ],
        keys: &["cistern dock", "contraband store"],
        back: (&["contraband store", "counting room", "smugglers' cache"], RUN),
        rings: &["counting room", "kitchen", "cistern dock"],
    },
];
const RUN: &str = "smugglers' run";

/// Cult shrine: a straight processional way from the vestibule to the shrine, cells and robing room to its sides, the
/// summoning circle hidden behind the shrine. The way narrow to an eight-sided shrine, or a pillared nave to an apse.
static SHRINE: [Layout; 3] = [
    Layout {
        first: (WAY, Rect, &[(15, 3), (12, 3), (9, 3), (7, 3)], 0, Cut::Clean),
        entry: ends(step("vestibule", Rect, &[(5, 4), (5, 3), (3, 3)], &[WAY], (0, 1), Pull::Tunnel)),
        rooms: &[
            ends(step("shrine", Octagon, &[(11, 11), (9, 9), (7, 7)], &[WAY], (0, 1), Pull::Away)),
            secret(step("summoning circle", Round, &[(7, 7), (5, 5)], &["shrine"], (1, 5), Pull::Away)),
            step("sacrifice pit", Rect, &[(6, 5), (5, 4)], &["shrine"], (1, 3), Pull::Free),
            flanks(step("cultists' cells", Rect, &[(3, 3)], &[WAY], (0, 1), Pull::Tunnel)),
            flanks(step("cultists' cells", Rect, &[(3, 3)], &[WAY], (0, 1), Pull::Tunnel)),
            flanks(step("robing room", Rect, &[(5, 4), (4, 4)], &[WAY], (0, 2), Pull::Free)),
            flanks(step("cultists' cells", Rect, &[(3, 3)], &[WAY], (0, 1), Pull::Free)),
            step("ossuary", Apse, &[(5, 6), (5, 5)], &["shrine", "sacrifice pit"], (1, 3), Pull::Free),
            step("vestry", Rect, &[(4, 3), (3, 3)], &["robing room", "shrine"], (0, 2), Pull::Free),
        ],
        keys: &["shrine", "summoning circle"],
        back: (&["ossuary", "sacrifice pit", "vestry", "robing room", "ritual chamber"], PASSAGES[0]),
        rings: &["vestry", "sacrifice pit", "ossuary", "robing room"],
    },
    Layout {
        first: (WAY, Rect, &[(15, 7), (13, 7), (11, 5), (9, 5)], 0, Cut::Clean),
        entry: ends(step("vestibule", Rect, &[(5, 4), (5, 3), (3, 3)], &[WAY], (0, 2), Pull::Tunnel)),
        rooms: &[
            ends(step("shrine", Apse, &[(9, 8), (7, 7), (7, 6), (5, 5)], &[WAY], (0, 1), Pull::Away)),
            secret(step("summoning circle", Round, &[(7, 7), (5, 5)], &["shrine"], (1, 5), Pull::Away)),
            flanks(step("ritual chamber", Round, &[(7, 7), (5, 5)], &[WAY], (1, 3), Pull::Free)),
            flanks(step("robing room", Rect, &[(5, 4), (4, 4)], &[WAY], (0, 2), Pull::Free)),
            flanks(step("cultists' cells", Rect, &[(3, 3)], &[WAY], (0, 1), Pull::Tunnel)),
            flanks(step("cultists' cells", Rect, &[(3, 3)], &[WAY], (0, 1), Pull::Free)),
            step("sacrifice pit", Rect, &[(6, 5), (5, 4)], &["ritual chamber", "shrine"], (1, 3), Pull::Away),
            step("vestry", Rect, &[(4, 3), (3, 3)], &["robing room"], (0, 2), Pull::Free),
        ],
        keys: &["shrine", "summoning circle"],
        back: (&["ossuary", "sacrifice pit", "vestry", "robing room", "ritual chamber"], PASSAGES[0]),
        rings: &["vestry", "sacrifice pit", "ossuary", "robing room"],
    },
    // (A tight block: no way of its own, the shrine by the vestibule.)
    Layout {
        first: ("shrine", Octagon, &[(9, 9), (7, 7), (5, 5)], 0, Cut::Clean),
        entry: step("vestibule", Rect, &[(5, 4), (4, 3), (3, 3)], &["shrine"], (0, 4), Pull::Tunnel),
        rooms: &[
            secret(step("summoning circle", Round, &[(7, 7), (5, 5)], &["shrine"], (1, 5), Pull::Away)),
            step("sacrifice pit", Rect, &[(6, 5), (5, 4)], &["shrine"], (1, 3), Pull::Free),
            step("robing room", Rect, &[(5, 4), (4, 4), (3, 3)], &["shrine", "vestibule"], (0, 3), Pull::Free),
            step("cultists' cells", Rect, &[(3, 3)], &["vestibule", "robing room", "shrine"], (0, 3), Pull::Tunnel),
            step("cultists' cells", Rect, &[(3, 3)], &["vestibule", "robing room", "shrine"], (0, 3), Pull::Free),
            step("ossuary", Apse, &[(5, 6), (5, 5)], &["shrine", "sacrifice pit"], (1, 3), Pull::Free),
        ],
        keys: &["summoning circle"],
        back: (&["ossuary", "sacrifice pit", "robing room"], PASSAGES[0]),
        rings: &["robing room", "sacrifice pit", "ossuary"],
    },
];
const WAY: &str = "processional way";

/// Hidden laboratory: a round (or cross-shaped) workroom, small rooms off it on every side, the study's own circle
/// hidden.
static LAB: [Layout; 2] = [
    Layout { first: ("laboratory", Round, &[(13, 13), (11, 11), (9, 9), (7, 7)], 0, Cut::Clean), entry: LAB_ENTRY, rooms: LAB_ROOMS, keys: LAB_KEYS, back: LAB_BACK, rings: LAB_RINGS },
    Layout { first: ("laboratory", Template::Cross, &[(15, 15), (13, 13), (11, 11), (9, 9)], 0, Cut::Clean), entry: LAB_ENTRY, rooms: LAB_ROOMS, keys: LAB_KEYS, back: LAB_BACK, rings: LAB_RINGS },
];
const LAB_KEYS: &[&str] = &["study", "summoning circle"];
const LAB_BACK: (&[&str], &str) = (&["specimen store", "menagerie", "library", "scrying room"], "back passage");
const LAB_RINGS: &[&str] = &["library", "scrying room", "specimen store", "menagerie"];
const LAB_ENTRY: Step = step("still room", Rect, &[(5, 4), (4, 4), (3, 3)], &["laboratory"], (1, 5), Pull::Tunnel);
static LAB_ROOMS: &[Step] = &[
    step("study", Rect, &[(5, 5), (4, 4), (3, 3)], &["laboratory"], (1, 4), Pull::Away),
    secret(step("summoning circle", Round, &[(7, 7), (5, 5)], &["study"], (1, 5), Pull::Away)),
    step("library", Rect, &[(8, 4), (6, 4), (5, 4)], &["laboratory"], (1, 3), Pull::Free),
    step("menagerie", Rect, &[(8, 5), (6, 5), (5, 5)], &["laboratory"], (1, 4), Pull::Free),
    step("specimen store", Rect, &[(5, 5), (4, 4)], &["menagerie", "still room"], (0, 2), Pull::Free),
    step("scrying room", Octagon, &[(5, 5)], &["library", "laboratory"], (1, 3), Pull::Free),
];

/// Squatters' refuge: a stretch of old tunnel people live in, nooks open along both sides; or a square hall and an
/// alley of nooks off it.
static REFUGE: [Layout; 2] = [
    Layout {
        first: ("camp hall", Rect, &[(23, 4), (19, 4), (15, 4), (11, 4), (9, 4)], 0, Cut::Broken),
        entry: step("lookout", Rect, &[(3, 3)], &["camp hall"], (1, 5), Pull::Tunnel),
        rooms: &[
            ends(step("dormitory", Rect, &[(8, 6), (6, 5), (5, 4), (4, 4)], &["camp hall"], (0, 5), Pull::Away)),
            step("well room", Octagon, &[(5, 5)], &["dormitory", "camp hall"], (1, 4), Pull::Free),
            flanks(nook("cook corner", &[(4, 3), (3, 3)], &["camp hall"])),
            flanks(nook("sleeping nook", &[(3, 3)], &["camp hall"])),
            flanks(nook("sleeping nook", &[(3, 2)], &["camp hall"])),
            flanks(step("sick bay", Rect, &[(6, 4), (5, 4)], &["camp hall"], (0, 2), Pull::Free)),
            flanks(nook("store nook", &[(3, 3), (3, 2)], &["camp hall"])),
            flanks(nook("sleeping nook", &[(4, 3), (3, 3)], &["camp hall"])),
            flanks(nook("sleeping nook", &[(3, 3), (3, 2)], &["camp hall"])),
        ],
        keys: &["dormitory", "well room"],
        back: (&["dormitory", "sick bay", "well room"], ALLEY),
        rings: &["well room", "sick bay", "dormitory"],
    },
    Layout {
        first: ("camp hall", Rect, &[(11, 9), (9, 8), (8, 7), (7, 6)], 0, Cut::Broken),
        entry: step("lookout", Rect, &[(3, 3)], &["camp hall"], (1, 5), Pull::Tunnel),
        rooms: &[
            step(ALLEY, Rect, &[(2, 15), (2, 11), (2, 8)], &["camp hall"], (0, 0), Pull::Away),
            ends(step("dormitory", Rect, &[(8, 5), (6, 5), (5, 4), (4, 4)], &[ALLEY, "camp hall"], (0, 4), Pull::Away)),
            step("well room", Octagon, &[(5, 5)], &["camp hall", "dormitory"], (1, 4), Pull::Free),
            flanks(nook("sleeping nook", &[(3, 3)], &[ALLEY])),
            flanks(nook("sleeping nook", &[(3, 3), (3, 2)], &[ALLEY])),
            flanks(nook("store nook", &[(3, 3), (3, 2)], &[ALLEY])),
            flanks(nook("sleeping nook", &[(4, 3), (3, 2)], &[ALLEY])),
            nook("cook corner", &[(4, 3), (3, 3)], &["camp hall"]),
            step("sick bay", Rect, &[(6, 4), (5, 4)], &["camp hall"], (0, 2), Pull::Free),
        ],
        keys: &["dormitory", "well room"],
        back: (&["dormitory", "sick bay", "well room"], ALLEY),
        rings: &["well room", "sick bay", "dormitory"],
    },
];
const ALLEY: &str = "squatters' alley";
const fn nook(kind: &'static str, sizes: &'static [(usize, usize)], off: &'static [&'static str]) -> Step {
    cut(Cut::Open, step(kind, Rect, sizes, off, (0, 0), Pull::Free))
}

/// Old-city ruin: a street of the city below this one, its houses standing broken along both sides, a hall at its end
/// and the cave that swallowed the rest; or that hall with the street's stumps about it.
static RUIN: [Layout; 2] = [
    Layout {
        first: (STREET, Rect, &[(25, 5), (21, 5), (17, 4), (13, 4), (10, 4)], 0, Cut::Broken),
        entry: cave("cave-in", &[(8, 6), (6, 5), (5, 4)], &[STREET], (0, 3), Pull::Tunnel),
        rooms: &[
            ends(house("ruined hall", Rect, &[(11, 9), (9, 8), (8, 6), (6, 5)], &[STREET], (0, 1), Pull::Away)),
            flanks(house("buried house", Rect, &[(7, 6), (6, 5), (5, 4)], &[STREET], (0, 0), Pull::Free)),
            cave("old well", &[(6, 6), (5, 5)], &["buried house", "ruined hall", STREET], (0, 4), Pull::Away),
            flanks(house("fallen shrine", Apse, &[(7, 7), (5, 6), (5, 5)], &[STREET], (0, 0), Pull::Free)),
            flanks(house("buried house", Rect, &[(6, 5), (5, 5), (4, 4)], &[STREET], (0, 0), Pull::Free)),
            flanks(step("tower cellar", Round, &[(7, 7), (5, 5)], &[STREET], (0, 1), Pull::Free)),
            flanks(house("buried house", Rect, &[(5, 5), (4, 4)], &[STREET], (0, 0), Pull::Free)),
            step("cellar", Rect, &[(4, 4), (3, 3)], &["buried house", "fallen shrine"], (1, 2), Pull::Free),
        ],
        keys: &["ruined hall", "old well"],
        back: (&["ruined hall", "old well", "cellar", "tower cellar", STREET], PASSAGES[1]),
        rings: &["old well", "cellar", "tower cellar"],
    },
    Layout {
        first: ("ruined hall", Rect, &[(15, 9), (13, 9), (11, 8), (9, 7), (7, 6)], 0, Cut::Broken),
        entry: house("broken gatehouse", Rect, &[(7, 4), (5, 4)], &["ruined hall"], (0, 3), Pull::Tunnel),
        rooms: &[
            house(STREET, Rect, &[(4, 14), (4, 11), (4, 8)], &["ruined hall", "broken gatehouse"], (0, 1), Pull::Away),
            cave("cave-in", &[(9, 7), (7, 6), (5, 5)], &["ruined hall", STREET], (0, 2), Pull::Away),
            cave("old well", &[(6, 6), (5, 5)], &["cave-in", "ruined hall", STREET], (1, 4), Pull::Free),
            flanks(house("buried house", Rect, &[(7, 6), (6, 5), (5, 4)], &[STREET], (0, 0), Pull::Free)),
            flanks(house("buried house", Rect, &[(6, 5), (5, 4), (4, 4)], &[STREET], (0, 0), Pull::Free)),
            step("pillared hall", Rect, &[(9, 6), (7, 5)], &["ruined hall"], (0, 2), Pull::Free),
            step("tower cellar", Round, &[(7, 7), (5, 5)], &["ruined hall", "broken gatehouse"], (0, 2), Pull::Free),
        ],
        keys: &["old well"],
        back: (&["cave-in", "old well", "pillared hall", STREET], PASSAGES[1]),
        rings: &["cave-in", "old well", "tower cellar"],
    },
];
const STREET: &str = "collapsed street";
const fn house(kind: &'static str, t: Template, sizes: &'static [(usize, usize)], off: &'static [&'static str], neck: (usize, usize), pull: Pull) -> Step {
    cut(Cut::Broken, step(kind, t, sizes, off, neck, pull))
}

/// Rat nest: a warren of burrows strung on crawlways, the rat king's nest the farthest in.
static NEST: [Layout; 1] = [Layout {
    first: ("rat warren", Rect, &[(15, 12), (13, 10), (11, 9), (9, 8), (8, 6)], 0, Cut::Cave),
    entry: cave("gnawed burrow", &[(7, 6), (6, 5), (5, 4)], &["rat warren"], (1, 5), Pull::Tunnel),
    rooms: &[
        cave("gnawing chamber", &[(9, 7), (7, 6), (6, 5)], &["rat warren"], (2, 6), Pull::Away),
        cave("rat-king's nest", &[(11, 9), (9, 8), (7, 6)], &["gnawing chamber", "rat warren", "gnawed burrow"], (1, 7), Pull::Away),
        cave("nest chamber", &[(6, 5), (5, 5)], &["rat warren", "gnawed burrow"], (1, 5), Pull::Free),
        cave("bone midden", &[(7, 6), (5, 5)], &["rat warren", "gnawing chamber"], (1, 5), Pull::Free),
        cave("refuse pit", &[(7, 7), (6, 5)], &["rat warren", "gnawed burrow"], (1, 5), Pull::Free),
        cave("nest chamber", &[(5, 5), (4, 4)], &["nest chamber", "bone midden", "rat-king's nest"], (1, 4), Pull::Free),
        cave("carrion hollow", &[(6, 5), (5, 4)], &["refuse pit", "gnawed burrow"], (1, 4), Pull::Free),
    ],
    keys: &["rat-king's nest"],
    back: (&["nest chamber", "bone midden", "refuse pit", "carrion hollow", "gnawing chamber"], PASSAGES[3]),
    rings: &["rat-king's nest", "bone midden", "nest chamber", "refuse pit"],
}];

/// Dung-pit lair: one great cavern round its pit, and few rooms: the way in past the bones, the beast's lair behind.
static DUNG: [Layout; 1] = [Layout {
    first: ("dung pit", Rect, &[(19, 16), (16, 14), (14, 12), (12, 10), (9, 8)], 0, Cut::Cave),
    entry: cave("carrion hollow", &[(8, 6), (6, 5), (5, 4)], &["dung pit"], (1, 5), Pull::Tunnel),
    rooms: &[
        cave("lair", &[(12, 9), (10, 8), (8, 6), (6, 5)], &["dung pit"], (1, 5), Pull::Away),
        cave("bone midden", &[(8, 6), (6, 5)], &["lair", "dung pit"], (0, 3), Pull::Free),
        cave("bat roost", &[(8, 7), (6, 6)], &["dung pit"], (0, 4), Pull::Free),
        cave("gnawed burrow", &[(6, 5), (5, 4)], &["carrion hollow", "dung pit"], (1, 5), Pull::Free),
    ],
    keys: &["lair"],
    back: (&["bat roost", "bone midden", "gnawed burrow", "lair"], PASSAGES[3]),
    rings: &["lair", "bat roost", "bone midden"],
}];

/// The stairs down of a deep pocket: behind its last hidden room, else off its innermost one (`stairs` cuts them to
/// suit it).
static STAIRS: [Step; 2] = [
    step(THRESHOLD, Rect, &[(5, 5), (4, 4), (3, 4), (3, 3)], &["sealed tomb", "loot store", "contraband store", "summoning circle", "rat-king's nest", "lair", "old well", "well room"], (1, 5), Pull::Away),
    step(THRESHOLD, Rect, &[(5, 5), (4, 4), (3, 3)], &["bone chapel", "captain's quarters", "ossuary", "bunk room", "smugglers' cache", "shrine", "study", "library", "dormitory", "sick bay", "ruined hall", "buried house", "cave-in", "gnawing chamber", "bone midden", "bat roost"], (1, 5), Pull::Away),
];
/// Step `s` of `STAIRS` as kind `k` with first room cut `first` has it: a hole in the rock under a nest or a lair, broken in
/// a ruin, else eight-sided under a crypt, a shrine or a laboratory.
fn stairs(s: &Step, k: &PocketKind, first: Cut) -> Step {
    let t = if matches!(k.key, "forgotten_crypt" | "cult_shrine" | "hidden_lab") { Octagon } else { Rect };
    Step { kind: k.stair, t, cut: if first == Cut::Cave || first == Cut::Broken && k.key == "old_ruin" { first } else { Cut::Clean }, ..*s }
}

/// A pocket laid out by its plan: the rooms `lay_out` digs its ways in from and out to.
pub(super) struct Composed {
    pub(super) main: i16,
    pub(super) entry: i16,
    /// Its back way: rooms it may leave from, and the passage's kind.
    pub(super) back: (Vec<i16>, &'static str),
    /// The rooms behind its hidden doors.
    pub(super) hidden: Vec<i16>,
    /// Its key rooms.
    pub(super) keys: &'static [&'static str],
    /// How many of its key rooms (and the stairs of a deep one) found no place.
    pub(super) missing: usize,
    /// The room its short passages are.
    pub(super) neck: Option<i16>,
}

/// A room put down: its box.
#[derive(Clone, Copy)]
struct Put {
    room: i16,
    x: usize,
    y: usize,
    w: usize,
    h: usize,
    cut: Cut,
    /// The room it opens off (its own: none).
    off: i16,
    /// Behind a hidden door.
    hidden: bool,
}

/// `near`: no room by this square, or several.
const NONE: i16 = -1;
const MANY: i16 = -2;
/// The longest crawl a pocket's ring is closed by.
const RING: i32 = 9;

/// The lobes a cave's wall is drawn by, and which corners of a broken room are down (`shaped`).
type Ragged = ([f64; 3], [usize; 4]);

fn ragged(rng: &mut Pcg32) -> Ragged {
    let turn = std::f64::consts::TAU;
    ([rng.next_f64() * turn, rng.next_f64() * turn, rng.next_f64() * turn], [rng.below(4) as usize, rng.below(4) as usize, rng.below(4) as usize, rng.below(4) as usize])
}

/// The squares of a `w` by `h` box a room fills, and its shape: its template's, less its fallen corners (`Broken`), or
/// a cave's blob, all one piece and reaching the middle of the wall it is come into by (`out` the side it grows to).
fn shaped(t: Template, cut: Cut, w: usize, h: usize, out: Side, (lobes, down): &Ragged) -> (Vec<bool>, u8) {
    if cut != Cut::Cave {
        let (mut cells, shape) = mask(t, 0, 0, w, h, out);
        if cut == Cut::Broken {
            // (Never as far as a wall's middle.)
            let most = (w.min(h) - 1) / 2;
            for (c, &d) in down.iter().enumerate() {
                let d = d.min(most);
                for k in 0..w * h {
                    let (x, y) = (if c % 2 == 0 { k % w } else { w - 1 - k % w }, if c < 2 { k / w } else { h - 1 - k / w });
                    cells[k] &= x + y >= d;
                }
            }
        }
        return (cells, shape);
    }
    let (rx, ry) = (w as f64 / 2.0, h as f64 / 2.0);
    let mut cells: Vec<bool> = (0..w * h)
        .map(|k| {
            let (x, y) = (((k % w) as f64 + 0.5 - rx) / rx, ((k / w) as f64 + 0.5 - ry) / ry);
            let a = libm::atan2(y, x);
            let r = 0.86 + 0.14 * libm::sin(2.0 * a + lobes[0]) + 0.13 * libm::sin(3.0 * a + lobes[1]) + 0.09 * libm::sin(5.0 * a + lobes[2]);
            x * x + y * y <= r * r
        })
        .collect();
    // (In from the way in to its middle.)
    let (cx, cy) = (w / 2, h / 2);
    let line: Vec<(usize, usize)> = match out {
        Side::N => (cy..h).map(|y| (cx, y)).collect(),
        Side::S => (0..=cy).map(|y| (cx, y)).collect(),
        Side::W => (cx..w).map(|x| (x, cy)).collect(),
        Side::E => (0..=cx).map(|x| (x, cy)).collect(),
    };
    for (x, y) in line {
        cells[y * w + x] = true;
    }
    let part = components(&cells, w, h).into_iter().find(|c| c.contains(&(cy * w + cx))).unwrap_or_default();
    let mut cells = vec![false; w * h];
    for k in part {
        cells[k] = true;
    }
    (cells, crate::interior::shape::CAVERN)
}

struct Composer<'a> {
    nx: usize,
    ny: usize,
    /// The block.
    m: &'a [bool],
    /// Per square, the one room (or passage) it lies on or beside.
    near: Vec<i16>,
    put: Vec<Put>,
    /// The room of the short passages between rooms, once there is one, and its kind.
    neck: Option<i16>,
    hall: &'static str,
    anchor: (usize, usize),
}

/// Kind `k`'s plan (its variant `pick`, the next one each of `tries`, and from the third a smaller first room) laid out
/// in block `m`; None where it has none, or fits too little of it (the caller takes back what was put down).
#[allow(clippy::too_many_arguments)]
pub(super) fn compose(p: &mut Plan, nx: usize, ny: usize, k: &PocketKind, m: &[bool], anchor: usize, deep: bool, (pick, tries): (usize, usize), rng: &mut Pcg32) -> Option<Composed> {
    let plans: &[Layout] = match k.key {
        "forgotten_crypt" => &CRYPT,
        "thieves_den" => &DEN,
        "smugglers_cache" => &CACHE,
        "cult_shrine" => &SHRINE,
        "hidden_lab" => &LAB,
        "squatters_refuge" => &REFUGE,
        "old_ruin" => &RUIN,
        "rat_nest" => &NEST,
        "dung_pit" => &DUNG,
        _ => return None,
    };
    // (A shrine's third plan is for the blocks its others don't fit.)
    let plan = if tries >= TIGHT { &plans[plans.len() - 1] } else { &plans[(pick + tries) % plans.len().min(2)] };
    let tries = tries % TIGHT;
    let mut c = Composer { nx, ny, m, near: vec![NONE; nx * ny], put: Vec::new(), neck: None, hall: k.hall.unwrap_or(if plan.first.4 == Cut::Cave { PASSAGES[3] } else { PASSAGES[2] }), anchor: (anchor % nx, anchor / nx) };
    c.first(p, plan, tries / 2, rng)?;
    let entry = c.add(p, &plan.entry, rng)?;
    // (Its key rooms and those they lead off come first, then the stairs, then the rest where they fit.)
    let inner = plan.rooms.iter().rposition(|s| plan.keys.contains(&s.kind)).map_or(0, |i| i + 1);
    let mut made = 0;
    for s in &plan.rooms[..inner] {
        made += c.add(p, s, rng).is_some() as usize;
    }
    let mut missing = plan.keys.iter().filter(|&&k| !c.put.iter().any(|q| p.rooms[q.room as usize].kind == k)).count();
    if deep {
        // (Where neither fits, `lay_out` makes its farthest room the threshold.)
        missing += STAIRS.iter().find_map(|s| c.add(p, &stairs(s, k, plan.first.4), rng)).is_none() as usize;
    }
    for s in &plan.rooms[inner..] {
        made += c.add(p, s, rng).is_some() as usize;
    }
    if made < 2 {
        return None;
    }
    for from in plan.rings {
        if c.ring(p, from, k.stair) {
            break;
        }
    }
    if let (Some(neck), Cut::Cave) = (c.neck, plan.first.4) {
        p.rooms[neck as usize].shape = crate::interior::shape::CAVERN;
    }
    let of = |kind: &str| c.put.iter().find(|q| p.rooms[q.room as usize].kind == kind).map(|q| q.room);
    let main = of(k.rooms[0].0)?;
    let back = (c.put.iter().filter(|q| q.room != entry && plan.back.0.contains(&p.rooms[q.room as usize].kind)).map(|q| q.room).collect(), plan.back.1);
    // (And whatever lies behind those.)
    let mut hidden: Vec<i16> = Vec::new();
    for q in &c.put {
        if q.hidden || hidden.contains(&q.off) {
            hidden.push(q.room);
        }
    }
    Some(Composed { main, entry, hidden, back, keys: plan.keys, missing, neck: c.neck })
}

impl Composer<'_> {
    /// The plan's first room: the biggest of its sizes that fits and leaves the block room for the rest, a few squares
    /// in from the tunnel's side of it.
    fn first(&mut self, p: &mut Plan, plan: &Layout, skip: usize, rng: &mut Pcg32) -> Option<()> {
        let (kind, t, sizes, bay, cut) = plan.first;
        let (nx, ny) = (self.nx, self.ny);
        // (Squares of the block above and left of each corner: whether a box lies in it in one look.)
        let mut sum = vec![0u32; (nx + 1) * (ny + 1)];
        for j in 0..ny {
            for i in 0..nx {
                sum[(j + 1) * (nx + 1) + i + 1] = sum[j * (nx + 1) + i + 1] + sum[(j + 1) * (nx + 1) + i] - sum[j * (nx + 1) + i] + self.m[j * nx + i] as u32;
            }
        }
        let area = sum[ny * (nx + 1) + nx] as usize;
        let block: Vec<usize> = (0..nx * ny).filter(|&s| self.m[s]).collect();
        let (cx, cy) = block.iter().fold((0, 0), |a, &s| (a.0 + s % nx, a.1 + s / nx));
        let mid = ((cx / area.max(1)) as f64, (cy / area.max(1)) as f64);
        for &(long, short) in sizes.iter().skip(skip) {
            if long * (short + 2 * bay) * 3 > area {
                continue;
            }
            let mut best: Option<(f64, Put)> = None;
            for turned in [false, true] {
                if turned && long == short {
                    break;
                }
                // (The box to find, niches' rock included, and the room in it.)
                let (bw, bh) = if turned { (short + 2 * bay, long) } else { (long, short + 2 * bay) };
                for &s in &block {
                    let (x, y) = (s % nx, s / nx);
                    if x + bw > nx || y + bh > ny {
                        continue;
                    }
                    let at = |i: usize, j: usize| sum[j * (nx + 1) + i];
                    if (at(x + bw, y + bh) + at(x, y) - at(x + bw, y) - at(x, y + bh)) as usize != bw * bh {
                        continue;
                    }
                    let (mx, my) = (x as f64 + bw as f64 / 2.0, y as f64 + bh as f64 / 2.0);
                    let off = |a: f64, b: f64| crate::core::sqrt((mx - a) * (mx - a) + (my - b) * (my - b));
                    let want = short as f64 / 2.0 + 9.0;
                    let score = -(off(self.anchor.0 as f64, self.anchor.1 as f64) - want).abs() - 0.6 * off(mid.0, mid.1) + 2.0 * rng.next_f64();
                    if best.as_ref().is_none_or(|b| score > b.0) {
                        let put = if turned { Put { room: 0, x: x + bay, y, w: short, h: long, cut, off: NONE, hidden: false } } else { Put { room: 0, x, y: y + bay, w: long, h: short, cut, off: NONE, hidden: false } };
                        best = Some((score, put));
                    }
                }
            }
            if let Some((_, b)) = best {
                let cells = shaped(t, cut, b.w, b.h, Side::E, &ragged(rng));
                self.lay(p, kind, &cells.0, cells.1, b);
                return Some(());
            }
        }
        None
    }

    /// Put a room's squares (`cells` of its box) down.
    fn lay(&mut self, p: &mut Plan, kind: &'static str, cells: &[bool], shape: u8, b: Put) -> i16 {
        let room = p.room(kind, 0.0);
        p.rooms[room as usize].shape = shape;
        for k in (0..b.w * b.h).filter(|&k| cells[k]) {
            self.dig(p, (b.y + k / b.w) * self.nx + b.x + k % b.w, room);
        }
        self.put.push(Put { room, ..b });
        room
    }

    /// A second way to room `from`: a short crawl from it to another it doesn't open on, inside the block and clear of
    /// the rest (never round a hidden door). Whether one was dug.
    fn ring(&mut self, p: &mut Plan, from: &str, stair: &str) -> bool {
        let Some(&f) = self.put.iter().find(|q| !q.hidden && p.rooms[q.room as usize].kind == from) else { return false };
        let others: Vec<i16> = self.put.iter().filter(|q| !q.hidden && q.room != f.room && q.room != f.off && q.off != f.room && p.rooms[q.room as usize].kind != stair).map(|q| q.room).collect();
        for to in others {
            let (doors, rooms, neck) = (p.doors.clone(), p.rooms.len(), self.neck);
            let hall = *self.neck.get_or_insert_with(|| p.room(self.hall, 0.0));
            let held: Vec<usize> = (0..p.cells.len()).filter(|&s| p.cells[s] == hall).collect();
            let Some(ways) = join(p, self.nx, self.ny, &|r| r == f.room, &|_| true, to, hall, RING, false, Some(&|s| self.m[s])) else {
                p.rooms.truncate(rooms);
                self.neck = neck;
                continue;
            };
            let dug: Vec<usize> = (0..p.cells.len()).filter(|&s| p.cells[s] == hall && held.binary_search(&s).is_err()).collect();
            if !specks(p, self.nx, self.ny, &dug) {
                p.gaps.extend(ways);
                return true;
            }
            for s in dug {
                p.cells[s] = -1;
            }
            p.doors = doors;
            p.rooms.truncate(rooms);
            self.neck = neck;
        }
        false
    }

    fn dig(&mut self, p: &mut Plan, s: usize, room: i16) {
        p.cells[s] = room;
        for t in around8(s, self.nx, self.ny).chain([s]) {
            self.near[t] = if self.near[t] == NONE || self.near[t] == room { room } else { MANY };
        }
    }

    /// Put step `s` down where it fits best: its room, or None.
    fn add(&mut self, p: &mut Plan, s: &Step, rng: &mut Pcg32) -> Option<i16> {
        let (nx, ny) = (self.nx as isize, self.ny as isize);
        let free = |c: &Self, p: &Plan, q: usize, by: i16| c.m[q] && p.cells[q] < 0 && (c.near[q] == NONE || c.near[q] == by);
        let rough = ragged(rng);
        for &(across, deep) in s.sizes {
            // (Score, the parent, the side it grows out of, its box, the parent's doorway square, the passage's length.)
            let mut best: Option<(f64, i16, Side, Put, usize, usize)> = None;
            for f in self.put.iter().filter(|f| s.off.contains(&p.rooms[f.room as usize].kind)) {
                for side in Side::ALL {
                    let flat = matches!(side, Side::N | Side::S);
                    let wall = if flat { f.w } else { f.h };
                    let long = f.w.max(f.h);
                    if s.walls == Walls::Ends && wall == long && f.w != f.h || s.walls == Walls::Flanks && wall != long {
                        continue;
                    }
                    let (w, h) = if flat { (across, deep) } else { (deep, across) };
                    let cells = shaped(s.t, s.cut, w, h, side, &rough).0;
                    let (dx, dy): (isize, isize) = match side {
                        Side::N => (0, -1),
                        Side::E => (1, 0),
                        Side::S => (0, 1),
                        Side::W => (-1, 0),
                    };
                    for along in 0..wall {
                        // The square of the parent's wall it opens through (at the ends of a run: its middle).
                        if s.walls == Walls::Ends && along != wall / 2 {
                            continue;
                        }
                        let (ax, ay) = match side {
                            Side::N => (f.x + along, f.y),
                            Side::S => (f.x + along, f.y + f.h - 1),
                            Side::W => (f.x, f.y + along),
                            Side::E => (f.x + f.w - 1, f.y + along),
                        };
                        let (mut ax, mut ay) = (ax as isize, ay as isize);
                        // (A cave's or a broken room's wall lies in from its box.)
                        if matches!(f.cut, Cut::Cave | Cut::Broken) {
                            let deepest = if flat { f.h } else { f.w } / 2;
                            for _ in 0..deepest {
                                if p.cells[(ay * nx + ax) as usize] == f.room {
                                    break;
                                }
                                (ax, ay) = (ax - dx, ay - dy);
                            }
                        }
                        let from = (ay * nx + ax) as usize;
                        if p.cells[from] != f.room {
                            continue;
                        }
                        for neck in s.neck.0..=s.neck.1 {
                            let step = |i: usize| (ax + dx * (i as isize + 1), ay + dy * (i as isize + 1));
                            // (Its nearest square on the line of the door; the box centred on that line.)
                            let (ex, ey) = step(neck);
                            let (x, y) = match side {
                                Side::N => (ex - across as isize / 2, ey - deep as isize + 1),
                                Side::S => (ex - across as isize / 2, ey),
                                Side::W => (ex - deep as isize + 1, ey - across as isize / 2),
                                Side::E => (ex, ey - across as isize / 2),
                            };
                            if x < 1 || y < 1 || x + w as isize >= nx || y + h as isize >= ny {
                                continue;
                            }
                            // (A passage touches nothing but the room it leaves.)
                            if (0..neck).any(|i| !free(self, p, (step(i).1 * nx + step(i).0) as usize, f.room)) {
                                break;
                            }
                            let (x, y) = (x as usize, y as usize);
                            let by = if neck == 0 { f.room } else { NONE };
                            let ok = (0..w * h).all(|k| !cells[k] || free(self, p, (y + k / w) * self.nx + x + k % w, by));
                            if !ok {
                                continue;
                            }
                            let (mx, my) = (x as f64 + w as f64 / 2.0 - self.anchor.0 as f64, y as f64 + h as f64 / 2.0 - self.anchor.1 as f64);
                            let far = crate::core::sqrt(mx * mx + my * my);
                            let score = match s.pull {
                                Pull::Tunnel => -far,
                                Pull::Away => far,
                                Pull::Free => 0.0,
                            } + 3.0 * rng.next_f64();
                            if best.as_ref().is_none_or(|b| score > b.0) {
                                best = Some((score, f.room, side, Put { room: 0, x, y, w, h, cut: s.cut, off: f.room, hidden: s.secret }, from, neck));
                            }
                        }
                    }
                }
            }
            let Some((_, _, side, b, from, neck)) = best else { continue };
            let by = match side {
                Side::N => -nx,
                Side::E => 1,
                Side::S => nx,
                Side::W => -1,
            };
            let at = |i: usize| (from as isize + by * i as isize) as usize;
            if neck > 0 {
                let hall = *self.neck.get_or_insert_with(|| p.room(self.hall, 0.0));
                for i in 1..=neck {
                    self.dig(p, at(i), hall);
                }
                // (One door to a passage: at the room it leads to, or the hidden one where it starts.)
                p.door(at(neck), at(neck + 1));
                let open = if s.secret { (at(neck), at(neck + 1)) } else { (from, at(1)) };
                p.gaps.insert((open.0.min(open.1), open.0.max(open.1)));
            }
            p.door(from, at(1));
            if s.secret {
                p.secret.insert((from.min(at(1)), from.max(at(1))));
            }
            let (cells, shape) = shaped(s.t, s.cut, b.w, b.h, side, &rough);
            let room = self.lay(p, s.kind, &cells, shape, b);
            if s.cut == Cut::Clean || s.secret {
                // (A cave has no door of its own to hang.)
                if self.put.iter().any(|q| q.room == b.off && q.cut == Cut::Cave) && !s.secret {
                    p.gaps.insert((from.min(at(1)), from.max(at(1))));
                }
                return Some(room);
            }
            // Open: every way through it a gap, and along its front the whole of it, or (broken) here and there.
            for i in 0..=neck {
                p.gaps.insert((at(i).min(at(i + 1)), at(i).max(at(i + 1))));
            }
            if neck == 0 {
                let floor: Vec<usize> = (0..p.cells.len()).filter(|&q| p.cells[q] == room).collect();
                for q in floor {
                    let t = (q as isize - by) as usize;
                    if p.cells[t] == b.off && (s.cut != Cut::Broken || rng.next_f64() < 0.45) {
                        p.door(q, t);
                        p.gaps.insert((q.min(t), q.max(t)));
                    }
                }
            }
            return Some(room);
        }
        None
    }
}

/// What makes a planned pocket's rooms what they are, put in once its ways are dug (`lay_out`) and before the rooms'
/// kits: burial bays down a crypt's galleries, a sarcophagus in state, a den's fire between its long tables; and the
/// notes on its inner hidden doors.
pub(super) fn dress(p: &mut Plan, nx: usize, ny: usize, m: &[bool], first: i16, dc: u8) {
    let n = nx * ny;
    let made = p.rooms.len() as i16;
    // (Off every doorway's squares.)
    let mut sill = vec![false; n];
    for &(a, b) in &p.doors {
        sill[a] = true;
        sill[b] = true;
    }
    let mut hidden: Vec<(usize, usize)> = p.secret.iter().copied().filter(|&(a, b)| p.cells[a] >= first && p.cells[b] >= first).collect();
    hidden.sort_unstable();
    for (a, b) in hidden {
        // (On the side one comes from: the lower room was put down first.)
        let s = if p.cells[a] != p.cells[b] && matches!(p.rooms[p.cells[a] as usize].kind, "bone chapel" | "captain's quarters" | "smugglers' cache" | "shrine" | "study") { a } else { b };
        p.place(Item::new("cobweb", "draught through a crack in the wall", s % nx, s / nx, 1, 1, 0, false, 0.5, Some(secret_note(dc))), None, ny);
    }
    for r in first..made {
        let sq: Vec<usize> = (0..n).filter(|&s| p.cells[s] == r).collect();
        let (Some(x0), Some(x1), Some(y0), Some(y1)) = (sq.iter().map(|s| s % nx).min(), sq.iter().map(|s| s % nx).max(), sq.iter().map(|s| s / nx).min(), sq.iter().map(|s| s / nx).max()) else { continue };
        let (w, h) = (x1 - x0 + 1, y1 - y0 + 1);
        let (cx, cy) = (x0 + w / 2, y0 + h / 2);
        let set = |p: &mut Plan, kind: &'static str, x: usize, y: usize, w: usize, h: usize| {
            let clear = (y..y + h).all(|j| (x..x + w).all(|i| j < ny && i < nx && !sill[j * nx + i]));
            clear && p.place(item(kind, x, y, w, h), Some(r), ny)
        };
        // (A room's centrepiece: as near its middle as its doorways leave free; its corner.)
        let mid = |p: &mut Plan, kind: &'static str, w: usize, h: usize| {
            let (mx, my) = (x0 + x1 + 1, y0 + y1 + 1);
            let mut at: Vec<(usize, usize, usize)> = (y0..=y1).flat_map(|y| (x0..=x1).map(move |x| (x, y))).map(|(x, y)| ((2 * x + w).abs_diff(mx).pow(2) + (2 * y + h).abs_diff(my).pow(2), x, y)).filter(|a| a.0 <= 18).collect();
            at.sort_unstable();
            at.into_iter().find(|&(_, x, y)| set(p, kind, x, y, w, h)).map(|(_, x, y)| (x, y))
        };
        // (The side of a square centrepiece that leaves `rim` squares round it, at most `most`.)
        let side = |rim: usize, most: usize| w.min(h).saturating_sub(2 * rim).clamp(1, most);
        // (Its squares along the walls, every `n`th.)
        let wall = |p: &Plan, n: usize| -> Vec<usize> { sq.iter().copied().filter(|&s| neighbours(s, nx, ny).any(|t| p.cells[t] < 0)).step_by(n).collect() };
        // (Candles round a circle of side `d` at (x, y), in the middle of its sides.)
        let ringed = |p: &mut Plan, kind: &'static str, (x, y): (usize, usize), d: usize| {
            for (x, y) in [(x + d / 2, y.saturating_sub(1)), (x + d / 2, y + d), (x.saturating_sub(1), y + d / 2), (x + d, y + d / 2)] {
                set(p, kind, x, y, 1, 1);
            }
        };
        match p.rooms[r as usize].kind {
            "summoning circle" => {
                let d = side(1, 5);
                if let Some(at) = mid(p, "glyph", d, d) {
                    ringed(p, "candles", at, d);
                }
            }
            "ritual chamber" => {
                // The circle, fires round it.
                let d = side(1, 5);
                if let Some(at) = mid(p, "glyph", d, d) {
                    ringed(p, "brazier", at, d);
                }
            }
            "sacrifice pit" | "refuse pit" | "charnel pit" => {
                let d = side(1, 3).max(2);
                mid(p, "pit", d, d);
            }
            "tomb" => {
                let _ = if w >= h { mid(p, "sarcophagus", 2, 1) } else { mid(p, "sarcophagus", 1, 2) };
            }
            "reliquary" => {
                let _ = if w >= h { mid(p, "altar", 2, 1) } else { mid(p, "altar", 1, 2) };
            }
            "old well" | "well room" => {
                mid(p, "well", 1, 1);
            }
            "cook corner" => {
                mid(p, "campfire", 1, 1);
            }
            "scrying room" => {
                mid(p, "fountain", 2, 2);
            }
            "pillared hall" => {
                // Two rows of pillars down it, a long table between.
                let along = w >= h;
                let (long, across) = if along { (w, h) } else { (h, w) };
                for (i, t) in (1..long - 1).step_by(2).enumerate() {
                    for (j, v) in [1, across - 2].into_iter().enumerate() {
                        let (x, y) = if along { (x0 + t, y0 + v) } else { (x0 + v, y0 + t) };
                        set(p, if (i + 3 * j) % 5 == 3 { "fallen_column" } else { "pillar" }, x, y, 1, 1);
                    }
                }
                let _ = if along { mid(p, "long_table", 3, 1) } else { mid(p, "long_table", 1, 3) };
            }
            "tower cellar" => {
                // The foot of its newel in the middle, casks racked round the wall.
                mid(p, "pillar", 1, 1);
                for (i, s) in wall(p, 2).into_iter().enumerate() {
                    set(p, if i % 3 == 2 { "crate" } else { "barrel" }, s % nx, s / nx, 1, 1);
                }
            }
            "fallen shrine" => {
                // Its altar still standing, columns down round it.
                let _ = if w >= h { mid(p, "altar", 2, 1) } else { mid(p, "altar", 1, 2) };
                for (i, (x, y)) in [(x0 + 1, y0 + 1), (x1 - 1, y0 + 1), (x0 + 1, y1 - 1), (x1 - 1, y1 - 1)].into_iter().enumerate() {
                    set(p, if i % 2 == 0 { "fallen_column" } else { "pillar" }, x, y, 1, 1);
                }
            }
            "rat warren" => {
                // Nests in heaps over its floor, each with its bones.
                for y in (y0 + 2..y1).step_by(4) {
                    for x in (x0 + 2..x1).step_by(4) {
                        let x = x + (y - y0) / 4 % 2 * 2;
                        for (i, (x, y)) in [(x, y), (x + 1, y), (x, y + 1)].into_iter().enumerate() {
                            set(p, ["rat_nest", "bones", "debris"][i], x, y, 1, 1);
                        }
                    }
                }
            }
            NICHES => bays(p, nx, ny, m, r, (x0, y0, w, h)),
            "sealed tomb" => {
                // The dead in state: the sarcophagus in the middle, its guards in the corners.
                let _ = if w >= h { mid(p, "sarcophagus", 2, 1) } else { mid(p, "sarcophagus", 1, 2) };
                for (x, y) in [(x0, y0), (x1, y0), (x0, y1), (x1, y1)] {
                    set(p, "statue", x, y, 1, 1);
                }
            }
            "bone chapel" => {
                mid(p, "altar", 2, 1);
                for (x, y) in [(cx.saturating_sub(2), cy), (cx + 1, cy), (cx - 1, cy + 1), (cx, cy + 1)] {
                    set(p, "candles", x, y, 1, 1);
                }
                let walls: Vec<usize> = sq.iter().copied().filter(|&s| neighbours(s, nx, ny).any(|t| p.cells[t] < 0)).step_by(3).collect();
                for s in walls {
                    p.place(item("skulls", s % nx, s / nx, 1, 1), Some(r), ny);
                }
            }
            "ossuary" if w >= 7 && h >= 7 => {
                // Pillars in a ring, bones heaped between them.
                for (x, y) in [(cx - 2, cy - 2), (cx + 2, cy - 2), (cx - 2, cy + 2), (cx + 2, cy + 2)] {
                    set(p, "pillar", x, y, 1, 1);
                }
                for (x, y) in [(cx, cy), (cx - 1, cy), (cx, cy - 1), (cx + 1, cy), (cx, cy + 1)] {
                    set(p, if x == cx && y == cy { "statue" } else { "skulls" }, x, y, 1, 1);
                }
            }
            // A cache's goods in stacks three by two, here and there one taken, lanes between.
            "smugglers' cache" if w >= 5 && h >= 5 => {
                for y in (y0 + 1..y1).filter(|y| (y - y0) % 3 != 0) {
                    for x in (x0 + 1..x1).filter(|x| (x - x0) % 4 != 0) {
                        let (row, col) = ((y - y0) / 3, (x - x0) / 4);
                        if (x * 7 + y * 5) % 6 != 0 {
                            set(p, ["crate", "barrel", "crate", "sacks"][(row + 2 * col + row * col) % 4], x, y, 1, 1);
                        }
                    }
                }
            }
            WAY => {
                // Statues (a wide nave: pillars) facing across it, a pair every third square.
                let (long, across) = if w >= h { (w, h) } else { (h, w) };
                let (what, inset) = if across >= 5 { ("pillar", 1) } else { ("statue", 0) };
                for t in (1..long).step_by(3) {
                    for v in [inset, across - 1 - inset] {
                        let (x, y) = if w >= h { (x0 + t, y0 + v) } else { (x0 + v, y0 + t) };
                        set(p, what, x, y, 1, 1);
                    }
                }
            }
            "shrine" => {
                // The altar in the middle, fires at its four corners.
                mid(p, "altar", 2, 1);
                for (x, y) in [(cx.saturating_sub(3), cy - 2), (cx + 2, cy - 2), (cx.saturating_sub(3), cy + 2), (cx + 2, cy + 2)] {
                    set(p, "brazier", x, y, 1, 1);
                }
                for x in [cx - 1, cx] {
                    set(p, "candles", x, cy - 1, 1, 1);
                }
            }
            "laboratory" => {
                // The great circle in the middle, benches and vats about it.
                let d = if w.min(h) >= 13 { 5 } else { 3 };
                if let Some(at) = mid(p, "glyph", d, d) {
                    ringed(p, "candles", at, d);
                }
                let o = d / 2 + 2;
                for (kind, x, y, w, h) in [("table", cx.saturating_sub(o + 1), cy.saturating_sub(o), 2, 1), ("arcane_workbench", cx + o - 1, cy.saturating_sub(o), 2, 1), ("table", cx.saturating_sub(o + 1), cy + o, 2, 1), ("table", cx + o - 1, cy + o, 2, 1)] {
                    set(p, kind, x, y, w, h);
                }
                for (i, s) in wall(p, 3).into_iter().enumerate() {
                    set(p, ["vat", "crystal", "bookshelf", "vat", "crate"][i % 5], s % nx, s / nx, 1, 1);
                }
            }
            "camp hall" => {
                // Fires down its length, bedrolls drawn up to them.
                let long = w.max(h);
                for t in (3..long.saturating_sub(2)).step_by(6) {
                    let (x, y) = if w >= h { (x0 + t, cy) } else { (cx, y0 + t) };
                    if set(p, "campfire", x, y, 1, 1) {
                        for d in [-2isize, 1] {
                            let _ = if w >= h { set(p, "bedroll", (x as isize + d) as usize, y, 2, 1) } else { set(p, "bedroll", x, (y as isize + d) as usize, 1, 2) };
                        }
                    }
                }
            }
            STREET => {
                // Its gutter choked: rubble down the middle, wall stubs and spilled blocks along its fronts.
                let (long, across) = (w.max(h), w.min(h));
                for t in 1..long - 1 {
                    let (what, v) = match t % 6 {
                        1 => ("wall_stub", 0),
                        2 => ("rubble", across / 2),
                        3 => ("debris", across - 1),
                        4 => ("wall_stub", across - 1),
                        5 => ("fallen_column", across / 2),
                        _ => ("rubble", 0),
                    };
                    let (x, y) = if w >= h { (x0 + t, y0 + v) } else { (x0 + v, y0 + t) };
                    set(p, what, x, y, 1, 1);
                }
            }
            "ruined hall" if w >= 7 && h >= 6 => {
                // Two rows of pillars, one here and there fallen.
                for (i, x) in (x0 + 1..x1).step_by(3).enumerate() {
                    for (j, y) in [y0 + 1, y1 - 1].into_iter().enumerate() {
                        set(p, if (i + 2 * j) % 4 == 1 { "fallen_column" } else { "pillar" }, x, y, 1, 1);
                    }
                }
                mid(p, "statue", 1, 1);
                for (i, s) in wall(p, 4).into_iter().enumerate() {
                    set(p, ["rubble", "wall_stub", "debris"][i % 3], s % nx, s / nx, 1, 1);
                }
            }
            "dung pit" => {
                // The pit itself, bones and filth round its lip.
                let r = (w.min(h) / 5).max(1);
                set(p, "pit", cx - r, cy - r, 2 * r, 2 * r);
                for (i, &s) in sq.iter().filter(|&&s| (s % nx).abs_diff(cx).max((s / nx).abs_diff(cy)) == r + 1).enumerate() {
                    if i % 3 == 0 {
                        p.place(item(if i % 2 == 0 { "bones" } else { "debris" }, s % nx, s / nx, 1, 1), Some(p.cells[s]), ny);
                    }
                }
            }
            "rat-king's nest" => {
                // The king's heap of bones and plunder, nests crowding it.
                mid(p, "hoard", 1, 1);
                for (i, (x, y)) in [(cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1), (cx - 1, cy - 1), (cx + 1, cy + 1)].into_iter().enumerate() {
                    set(p, if i % 2 == 0 { "nest" } else { "bones" }, x, y, 1, 1);
                }
            }
            "common room" => {
                // The fire, a long table either side of it, and posts holding the roof.
                mid(p, "campfire", 1, 1);
                let along = w >= h;
                let mid = if along { cx } else { cy };
                for at in [mid.saturating_sub(4), mid + 2] {
                    let _ = if along { set(p, "long_table", at, cy, 3, 1) } else { set(p, "long_table", cx, at, 1, 3) };
                }
                if w >= 9 && h >= 7 {
                    for (x, y) in [(x0 + 2, y0 + 2), (x1 - 2, y0 + 2), (x0 + 2, y1 - 2), (x1 - 2, y1 - 2)] {
                        set(p, "pillar", x, y, 1, 1);
                    }
                }
                // (Casks, sacks and arms round its walls.)
                for (i, s) in wall(p, 3).into_iter().enumerate() {
                    set(p, ["barrel", "crate", "sacks", "barrel", "weapon_rack"][i % 5], s % nx, s / nx, 1, 1);
                }
            }
            _ => {}
        }
    }
}

/// Burial bays cut into the long walls of gallery `r` (its box), one every other square where the rock is free: by
/// turns two squares deep with a sarcophagus and one deep with a niche; its floor kept clear but for bones and candles.
fn bays(p: &mut Plan, nx: usize, ny: usize, m: &[bool], r: i16, (x0, y0, w, h): (usize, usize, usize, usize)) {
    let wide = w >= h;
    let len = w.max(h);
    for (si, far) in [false, true].into_iter().enumerate() {
        for t in (1..len.saturating_sub(1)).step_by(2) {
            // The bay's squares out from the wall, and the side its back is on (0 north, 1 east, 2 south, 3 west).
            let (x, y, dx, dy, back) = match (wide, far) {
                (true, false) => (x0 + t, y0, 0isize, -1isize, 0u8),
                (true, true) => (x0 + t, y0 + h - 1, 0, 1, 2),
                (false, false) => (x0, y0 + t, -1, 0, 3),
                (false, true) => (x0 + w - 1, y0 + t, 1, 0, 1),
            };
            let at = |i: isize| ((y as isize + dy * i) as usize) * nx + (x as isize + dx * i) as usize;
            let want = if (t / 2 + si) % 2 == 0 { BAY } else { 1 };
            let free = |p: &Plan, i: isize| {
                let s = at(i);
                m[s] && p.cells[s] < 0 && around8(s, nx, ny).all(|q| p.cells[q] < 0 || p.cells[q] == r)
            };
            let deep = (1..=want as isize).take_while(|&i| free(p, i)).count();
            if deep == 0 {
                continue;
            }
            for i in 1..=deep as isize {
                p.cells[at(i)] = r;
            }
            let (a, b) = (at(1), at(deep as isize));
            let (bx, by) = ((a % nx).min(b % nx), (a / nx).min(b / nx));
            if deep == BAY {
                p.place(item("sarcophagus", bx, by, if wide { 1 } else { 2 }, if wide { 2 } else { 1 }), Some(r), ny);
            } else {
                let mut it = item("niche", bx, by, 1, 1);
                it.back = Some(back);
                p.place(it, Some(r), ny);
            }
        }
    }
    // (Candles down one side and a few bones; the rest of its floor stays clear of the kit, but by its ends.)
    for t in 0..len {
        let (x, y) = if wide { (x0 + t, y0 + (t / 4 % 2) * (h - 1)) } else { (x0 + (t / 4 % 2) * (w - 1), y0 + t) };
        if t % 4 == 2 {
            p.place(item(if t % 8 == 2 { "candles" } else { "bones" }, x, y, 1, 1), Some(r), ny);
        }
    }
    for j in y0..y0 + h {
        for i in x0..x0 + w {
            let t = if wide { i - x0 } else { j - y0 };
            if t >= 2 && t + 2 < len {
                p.taken[j * nx + i] = true;
            }
        }
    }
}
