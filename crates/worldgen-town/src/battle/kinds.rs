//! The object catalog: kinds, hazards and their 5e data, and the JSON the app reads.

use super::*;

/// Object kinds. Ids are stable (payload + renderer).
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[repr(u16)]
pub enum Kind {
    TreeDeciduous = 1,
    TreeConifer,
    TreePalm,
    TreeJungle,
    TreeAcacia,
    TreeDead,
    TreeWillow,
    Bush,
    Thicket,
    FallenLog,
    Stump,
    Boulder,
    RockSmall,
    RockPile,
    Reeds,
    Cactus,
    TallGrass,
    Flowers,
    Mushrooms,
    Bones,
    Snowdrift,
    IceSpire,
    BasaltPillar,
    Obsidian,
    Brambles,
    Bog,
    Quicksand,
    ThinIce,
    LavaPool,
    SteamVent,
    Scree,
    Sinkhole,
    Barrel,
    Crate,
    Cart,
    MarketStall,
    Well,
    Haystack,
    Headstone,
    RuinWall,
    Statue,
    /// Camps (`town::Layout::props`).
    Tent,
    Campfire,
    Firewood,
    Bedroll,
    /// Squares and streets.
    WaterTrough,
    NoticeBoard,
    Signpost,
    Stocks,
    LampPost,
    MarketCross,
    /// Parks and gardens.
    Fountain,
    Pond,
    Bench,
    Flowerbed,
    Hedge,
    Topiary,
    Gazebo,
    Bandstand,
    GardenStatue,
    Footbridge,
    // v63 countryside
    FruitTree = 62,
    WaterWheel = 63,
    // v63 castles: a castle's kitchen garden and smithy (`kitchen.rs`).
    VegRow = 75,
    WattleFence = 76,
    Beehive = 77,
    Anvil = 78,
    // R5 towns: a cemetery's (`town::cemetery`).
    Cairn = 100,
    StandingStone = 101,
    Yew = 102,
    Lychgate = 103,
    Kurgan = 104,
    TombSlab = 105,
    // R5 towns: a steppe town's horse pens and market (`town::horses`).
    Horse = 106,
    HitchingRail = 107,
    // R5 towns: a star wall's bastion (`town::wallside::bastion_props`).
    Ballista = 108,
    ShotStones = 109,
    // 0.67 main squares: their landmarks and the new square kinds' props (`SQUARE`).
    Gallows = 110,
    WellHouse = 111,
    Cow = 112,
    Sheep = 113,
    GuttingTable = 114,
    FishNets = 115,
    Flagpole = 116,
    ClothTable = 117,
    /// Dressing by houses' walls and in their gardens (`battlemap::cover::place_town_props`).
    WaterButt = 118,
    FlowerTub = 119,
    Handcart = 120,
    ChickenCoop = 121,
    Kennel = 122,
    GardenUrn = 123,
    Sundial = 124,
    Birdbath = 125,
    RefuseHeap = 126,
    WashTub = 127,
    // 0.68: a farm's stock besides the cattle market's (`battlemap::farm`).
    Pig = 128,
    Goat = 129,
    Hens = 130,
    /// Among the crops (`battlemap::farm`).
    Scarecrow = 131,
    /// Squared blocks in a quarry (`battlemap::quarry`).
    CutStone = 132,
    // R5 M20: a harbour's (`town::harbour`).
    Rowboat = 140,
    FishingBoat = 141,
    Bollard = 142,
    DockCrane = 143,
    NetRack = 144,
    Buoy = 145,
    // Roadmap 6 R6: fences laid in 5-ft sections, a gate's open leaf (`town::fence`; a low stone
    // wall is drawn as a dry-stone wall, a high wall raised as a garden wall: 153 and 154 unused).
    Picket = 150,
    IronRailing = 151,
    Stockade = 152,
    Gate = 155,
    // Biome dressing (0.67): the wild's trees (160-189 held for its finds).
    Birch = 160,
    TreeFern = 161,
    Fir = 162,
    Baobab = 163,
    // Its rare finds.
    FairyRing = 164,
    HunterHide = 165,
    NurseLog = 166,
    MossBoulder = 167,
    IdolHead = 168,
    CorpseFlower = 169,
    Warren = 170,
    AncientOak = 171,
    TermiteMound = 172,
    WateringHole = 173,
    BeastSkeleton = 174,
    HollowOak = 175,
    GiantRibcage = 176,
    Hoodoo = 177,
    DesertShrub = 178,
    AntlerPile = 179,
    PrayerCairn = 180,
    AvalancheDebris = 181,
    LilyRaft = 182,
    DrownedStatue = 183,
    WarpedStones = 184,
    PetrifiedTree = 185,
    FrozenChest = 186,
    Oasis = 187,
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Hazard {
    pub name: &'static str,
    pub effect: &'static str,
}

/// 5e tactical data for an object kind.
#[derive(Clone, Copy, Debug, Serialize)]
pub struct KindInfo {
    pub id: u16,
    pub name: &'static str,
    /// Footprint radius in squares (at scale 1).
    pub radius: f32,
    pub blocks_move: bool,
    pub blocks_sight: bool,
    /// 0 none, 1 half, 2 three-quarters, 3 full.
    pub cover: u8,
    pub difficult: bool,
    pub height_ft: f32,
    pub hazard: Option<Hazard>,
    /// Counts toward the "hazard or prop" guarantee.
    pub feature: bool,
}

pub const fn k(id: Kind, name: &'static str, radius: f32, blocks_move: bool, blocks_sight: bool, cover: u8, difficult: bool, height_ft: f32, feature: bool) -> KindInfo {
    KindInfo { id: id as u16, name, radius, blocks_move, blocks_sight, cover, difficult, height_ft, hazard: None, feature }
}

const fn hz(id: Kind, name: &'static str, radius: f32, difficult: bool, effect: &'static str) -> KindInfo {
    KindInfo {
        id: id as u16,
        name,
        radius,
        blocks_move: false,
        blocks_sight: false,
        cover: 0,
        difficult,
        height_ft: 0.0,
        hazard: Some(Hazard { name, effect }),
        feature: true,
    }
}

pub const CATALOG: [KindInfo; 63] = [
    k(Kind::TreeDeciduous, "deciduous tree", 1.4, true, true, 2, false, 35.0, false),
    k(Kind::TreeConifer, "conifer", 1.1, true, true, 2, false, 45.0, false),
    k(Kind::TreePalm, "palm", 1.2, true, false, 1, false, 30.0, false),
    k(Kind::TreeJungle, "jungle tree", 1.8, true, true, 2, false, 70.0, false),
    k(Kind::TreeAcacia, "acacia", 1.6, true, false, 1, false, 20.0, false),
    k(Kind::TreeDead, "dead tree", 0.9, true, false, 1, false, 20.0, false),
    k(Kind::TreeWillow, "willow", 1.6, true, true, 2, false, 30.0, false),
    k(Kind::Bush, "bush", 0.6, false, false, 1, true, 4.0, false),
    k(Kind::Thicket, "thicket", 1.2, false, true, 2, true, 8.0, false),
    k(Kind::FallenLog, "fallen log", 1.5, false, false, 1, true, 3.0, false),
    k(Kind::Stump, "stump", 0.4, false, false, 1, true, 2.5, false),
    k(Kind::Boulder, "boulder", 0.9, true, true, 2, false, 6.0, false),
    k(Kind::RockSmall, "rocks", 0.3, false, false, 0, false, 1.0, true),
    k(Kind::RockPile, "rock pile", 0.8, false, false, 1, true, 3.0, false),
    k(Kind::Reeds, "reeds", 0.6, false, false, 0, true, 5.0, true),
    k(Kind::Cactus, "cactus", 0.5, true, false, 1, false, 8.0, false),
    k(Kind::TallGrass, "tall grass", 0.6, false, false, 0, false, 3.0, true),
    k(Kind::Flowers, "wildflowers", 0.5, false, false, 0, false, 1.0, true),
    k(Kind::Mushrooms, "mushroom ring", 0.5, false, false, 0, false, 0.5, true),
    k(Kind::Bones, "old bones", 0.5, false, false, 0, false, 1.0, true),
    k(Kind::Snowdrift, "snowdrift", 1.0, false, false, 1, true, 3.0, false),
    k(Kind::IceSpire, "ice spire", 0.7, true, true, 2, false, 10.0, false),
    k(Kind::BasaltPillar, "basalt pillar", 0.9, true, true, 3, false, 15.0, false),
    k(Kind::Obsidian, "obsidian outcrop", 0.8, true, false, 2, false, 6.0, false),
    hz(Kind::Brambles, "brambles", 1.3, true, "difficult terrain; 1d4 piercing per 5 ft moved (DC 11 Dex negates)"),
    hz(Kind::Bog, "bog", 1.6, true, "difficult terrain; DC 12 Str save or restrained until the end of the next turn"),
    hz(Kind::Quicksand, "quicksand", 1.2, true, "sink 1d4+1 ft; restrained; DC 10 + depth Str check to escape"),
    hz(Kind::ThinIce, "thin ice", 1.6, false, "breaks under >150 lb (DC 10 Dex); icy water: DC 10 Con save or 1 level of exhaustion"),
    hz(Kind::LavaPool, "lava", 1.2, true, "10d10 fire on entering or starting a turn in it"),
    hz(Kind::SteamVent, "steam vent", 0.5, false, "erupts on a d6 roll of 6: 2d6 fire in 10 ft (DC 13 Dex half)"),
    hz(Kind::Scree, "loose scree", 1.5, true, "difficult terrain; DC 10 Dex save when dashing or fall prone"),
    hz(Kind::Sinkhole, "sinkhole", 0.8, false, "hidden (DC 13 Wis (Perception)); 10 ft fall, 1d6 bludgeoning"),
    k(Kind::Barrel, "barrels", 0.49, false, false, 1, true, 4.0, true),
    k(Kind::Crate, "crates", 0.52, false, false, 1, true, 4.0, true),
    k(Kind::Cart, "cart", 1.3, true, false, 2, false, 5.0, true),
    k(Kind::MarketStall, "market stall", 1.2, true, false, 1, false, 8.0, true),
    k(Kind::Well, "well", 0.6, true, false, 1, false, 3.0, true),
    k(Kind::Haystack, "haystack", 0.8, false, true, 2, true, 7.0, true),
    k(Kind::Headstone, "headstone", 0.45, false, false, 1, false, 3.0, true),
    k(Kind::RuinWall, "ruined wall", 0.62, true, true, 2, false, 6.0, true),
    k(Kind::Statue, "statue on a plinth", 0.45, true, false, 2, false, 12.0, true),
    k(Kind::Tent, "tent", 1.2, true, true, 1, false, 7.0, true),
    KindInfo { hazard: Some(Hazard { name: "campfire", effect: "1d6 fire on entering or starting a turn in it" }), ..k(Kind::Campfire, "campfire", 0.55, false, false, 0, true, 1.5, true) },
    k(Kind::Firewood, "firewood stack", 0.7, false, false, 1, true, 3.0, true),
    k(Kind::Bedroll, "bedroll", 0.55, false, false, 0, false, 0.5, true),
    k(Kind::WaterTrough, "water trough", 0.75, false, false, 1, true, 2.5, true),
    k(Kind::NoticeBoard, "notice board", 0.6, true, false, 1, false, 7.0, true),
    k(Kind::Signpost, "signpost", 0.5, false, false, 0, false, 9.0, true),
    k(Kind::Stocks, "stocks", 0.55, true, false, 1, false, 3.5, true),
    k(Kind::LampPost, "lamp post", 0.25, false, false, 0, false, 10.0, true),
    k(Kind::MarketCross, "market cross", 1.0, false, false, 1, true, 15.0, true),
    k(Kind::Fountain, "fountain", 1.0, true, false, 1, false, 5.0, true),
    k(Kind::Pond, "pond", 2.0, false, false, 0, true, 0.0, true),
    k(Kind::Bench, "bench", 0.55, false, false, 1, true, 3.0, true),
    k(Kind::Flowerbed, "flowerbed", 1.0, false, false, 0, true, 1.0, true),
    k(Kind::Hedge, "hedge", 0.6, true, false, 2, false, 6.0, true),
    k(Kind::Topiary, "topiary", 0.38, true, false, 1, false, 6.0, true),
    k(Kind::Gazebo, "gazebo", 1.6, false, false, 1, false, 12.0, true),
    k(Kind::Bandstand, "bandstand", 2.0, false, false, 1, false, 14.0, true),
    k(Kind::GardenStatue, "garden statue", 0.3, true, false, 2, false, 10.0, true),
    k(Kind::Footbridge, "footbridge", 1.6, false, false, 0, false, 3.0, true),
    // v63 countryside
    k(Kind::FruitTree, "fruit tree", 1.0, false, false, 1, true, 15.0, false),
    k(Kind::WaterWheel, "water wheel", 1.4, true, false, 2, false, 14.0, true),
];

/// What a rock floor keeps off: every tree and the ground's plants.
pub const TREES_AND_COVER: [Kind; 23] = [
    Kind::TreeDeciduous, Kind::TreeConifer, Kind::TreePalm, Kind::TreeJungle, Kind::TreeAcacia, Kind::TreeDead, Kind::TreeWillow, Kind::Bush,
    Kind::Thicket, Kind::FallenLog, Kind::Stump, Kind::Reeds, Kind::Cactus, Kind::TallGrass, Kind::Flowers, Kind::Brambles,
    Kind::Birch, Kind::TreeFern, Kind::Fir, Kind::Baobab, Kind::AncientOak, Kind::HollowOak, Kind::DesertShrub,
];

/// Every kind, by id - 1.
const KINDS: [Kind; 63] = [
    Kind::TreeDeciduous, Kind::TreeConifer, Kind::TreePalm, Kind::TreeJungle, Kind::TreeAcacia, Kind::TreeDead, Kind::TreeWillow, Kind::Bush,
    Kind::Thicket, Kind::FallenLog, Kind::Stump, Kind::Boulder, Kind::RockSmall, Kind::RockPile, Kind::Reeds, Kind::Cactus, Kind::TallGrass,
    Kind::Flowers, Kind::Mushrooms, Kind::Bones, Kind::Snowdrift, Kind::IceSpire, Kind::BasaltPillar, Kind::Obsidian, Kind::Brambles, Kind::Bog,
    Kind::Quicksand, Kind::ThinIce, Kind::LavaPool, Kind::SteamVent, Kind::Scree, Kind::Sinkhole, Kind::Barrel, Kind::Crate, Kind::Cart,
    Kind::MarketStall, Kind::Well, Kind::Haystack, Kind::Headstone, Kind::RuinWall, Kind::Statue, Kind::Tent, Kind::Campfire, Kind::Firewood,
    Kind::Bedroll, Kind::WaterTrough, Kind::NoticeBoard, Kind::Signpost, Kind::Stocks, Kind::LampPost, Kind::MarketCross, Kind::Fountain, Kind::Pond,
    Kind::Bench, Kind::Flowerbed, Kind::Hedge, Kind::Topiary, Kind::Gazebo, Kind::Bandstand, Kind::GardenStatue, Kind::Footbridge,
    // v63 countryside
    Kind::FruitTree, Kind::WaterWheel,
];

/// Kinds past `CATALOG`, with explicit ids (each lane's range, `docs/lane-common.md`).
static MORE: [&[(Kind, KindInfo)]; 11] = [
    // v63 castles
    &kitchen::KINDS,
    // R5 towns
    &crate::town::cemetery::KINDS,
    &crate::town::horses::KINDS,
    &crate::town::wallside::KINDS,
    &SQUARE,
    // R5 M20
    &crate::town::harbour::KINDS,
    // Roadmap 6 R6
    &crate::town::fence::KINDS,
    // Biome dressing
    &DRESSING,
    // Houses' dressing
    &HOUSE,
    // Farms' stock
    &FARM,
    // A quarry's
    &QUARRY,
];

/// Farm stock (0.68): a pig and a goat about 4 ft long; a few hens and their cock pecking about, in no one's way;
/// a scarecrow on its post, 5 ft across the arms.
const FARM: [(Kind, KindInfo); 4] = [
    (Kind::Pig, k(Kind::Pig, "pig", 0.45, false, false, 0, true, 2.5, true)),
    (Kind::Goat, k(Kind::Goat, "goat", 0.42, false, false, 0, true, 3.0, true)),
    (Kind::Hens, k(Kind::Hens, "hens", 0.6, false, false, 0, false, 0.0, false)),
    (Kind::Scarecrow, k(Kind::Scarecrow, "scarecrow", 0.25, true, false, 1, false, 6.0, true)),
];

/// A quarry's squared blocks (0.68 cities), some 6 ft long and waist high.
const QUARRY: [(Kind, KindInfo); 1] = [(Kind::CutStone, k(Kind::CutStone, "cut stone", 0.66, true, false, 2, false, 4.0, true))];

/// What stands by houses' walls and in their gardens (`battlemap::cover::place_town_props`): ids
/// 118-127, at their true size (a square 5 ft): a 3 ft water butt, a 2 1/2 ft half-barrel of flowers,
/// a handcart 6 ft over its shafts, a hen house 5 ft by 4, a 3 ft by 4 kennel, an urn, sundial and
/// birdbath on 2 ft pedestals, a heap of refuse, a washtub with its board.
const HOUSE: [(Kind, KindInfo); 10] = [
    (Kind::WaterButt, k(Kind::WaterButt, "water butt", 0.3, true, false, 1, false, 3.5, true)),
    (Kind::FlowerTub, k(Kind::FlowerTub, "flower tub", 0.25, false, false, 0, true, 2.0, true)),
    (Kind::Handcart, k(Kind::Handcart, "handcart", 0.62, true, false, 1, false, 3.0, true)),
    (Kind::ChickenCoop, k(Kind::ChickenCoop, "hen house", 0.55, true, false, 1, false, 4.0, true)),
    (Kind::Kennel, k(Kind::Kennel, "dog kennel", 0.4, true, false, 1, false, 3.0, true)),
    (Kind::GardenUrn, k(Kind::GardenUrn, "garden urn", 0.22, true, false, 1, false, 4.0, true)),
    (Kind::Sundial, k(Kind::Sundial, "sundial", 0.2, true, false, 0, false, 3.5, true)),
    (Kind::Birdbath, k(Kind::Birdbath, "birdbath", 0.22, true, false, 0, false, 3.0, true)),
    (Kind::RefuseHeap, k(Kind::RefuseHeap, "refuse heap", 0.4, false, false, 0, true, 1.5, true)),
    (Kind::WashTub, k(Kind::WashTub, "washtub", 0.3, false, false, 0, true, 2.0, true)),
];

/// The main squares' landmarks and the props of their kinds (cattle, fish and cloth markets, parade grounds):
/// ids 110-117, the towns lane's range. Not placed yet.
const SQUARE: [(Kind, KindInfo); 8] = [
    // (A raised timber platform about 10 ft square, its beam 14 ft up.)
    (Kind::Gallows, k(Kind::Gallows, "gallows", 1.1, true, false, 1, false, 14.0, true)),
    // (A well under a roof on four posts, about 8 ft across.)
    (Kind::WellHouse, k(Kind::WellHouse, "well-house", 0.85, true, false, 2, false, 11.0, true)),
    // (About 8 ft nose to tail, as the horse.)
    (Kind::Cow, k(Kind::Cow, "cow", 0.75, true, false, 1, false, 5.0, true)),
    (Kind::Sheep, k(Kind::Sheep, "sheep", 0.4, false, false, 0, true, 3.0, true)),
    (Kind::GuttingTable, k(Kind::GuttingTable, "gutting table", 0.6, true, false, 1, false, 3.0, true)),
    // (Nets hung over a low frame and heaped by it: picked through, not a wall.)
    (Kind::FishNets, k(Kind::FishNets, "fish nets", 0.8, false, false, 1, true, 5.0, true)),
    (Kind::Flagpole, k(Kind::Flagpole, "flagpole", 0.25, false, false, 0, false, 30.0, true)),
    (Kind::ClothTable, k(Kind::ClothTable, "cloth bolt table", 0.6, true, false, 1, false, 3.0, true)),
];

/// The biome dressing's trees and rare finds (`battlemap::objects`, `battlemap::finds`): ids 160-189.
const DRESSING: [(Kind, KindInfo); 28] = [
    (Kind::Birch, k(Kind::Birch, "birch", 1.6, true, true, 2, false, 40.0, false)),
    (Kind::TreeFern, k(Kind::TreeFern, "tree fern", 1.2, true, false, 1, false, 15.0, false)),
    (Kind::Fir, k(Kind::Fir, "fir", 1.1, true, true, 2, false, 50.0, false)),
    (Kind::Baobab, k(Kind::Baobab, "baobab", 3.0, true, true, 2, false, 45.0, false)),
    // (Flat things with no height cast no drop shadow.)
    (Kind::FairyRing, k(Kind::FairyRing, "fairy ring", 1.4, false, false, 0, false, 0.0, true)),
    (Kind::HunterHide, k(Kind::HunterHide, "hunter's hide", 0.72, true, true, 3, false, 5.0, true)),
    (Kind::NurseLog, k(Kind::NurseLog, "mossy nurse log", 3.0, false, false, 2, true, 0.0, true)),
    (Kind::MossBoulder, k(Kind::MossBoulder, "mossy boulder", 1.1, true, true, 2, false, 7.0, false)),
    (Kind::IdolHead, k(Kind::IdolHead, "stone idol head", 1.3, false, false, 1, true, 0.0, true)),
    (Kind::CorpseFlower, k(Kind::CorpseFlower, "corpse flower", 0.48, false, false, 0, false, 0.0, true)),
    (Kind::Warren, k(Kind::Warren, "rabbit warren", 1.5, false, false, 0, true, 0.0, true)),
    (Kind::AncientOak, k(Kind::AncientOak, "ancient oak", 4.4, true, true, 2, false, 70.0, false)),
    (Kind::TermiteMound, k(Kind::TermiteMound, "termite mound", 0.85, true, true, 2, false, 9.0, true)),
    // (As a pond: wading, hard going.)
    (Kind::WateringHole, k(Kind::WateringHole, "watering hole", 2.5, false, false, 0, true, 0.0, true)),
    (Kind::BeastSkeleton, k(Kind::BeastSkeleton, "beast skeleton", 1.8, false, false, 1, false, 0.0, true)),
    (Kind::HollowOak, k(Kind::HollowOak, "hollow oak", 3.7, true, true, 2, false, 60.0, false)),
    (Kind::GiantRibcage, k(Kind::GiantRibcage, "giant ribcage", 2.6, false, false, 1, false, 0.0, true)),
    (Kind::Hoodoo, k(Kind::Hoodoo, "sandstone hoodoo", 0.95, true, true, 3, false, 12.0, true)),
    (Kind::DesertShrub, k(Kind::DesertShrub, "desert shrub", 0.8, false, false, 1, true, 0.0, false)),
    (Kind::AntlerPile, k(Kind::AntlerPile, "antler pile", 0.7, false, false, 0, true, 0.0, true)),
    // (Its flags' strings over the ground round it: picked through, not a wall.)
    (Kind::PrayerCairn, k(Kind::PrayerCairn, "prayer-flag cairn", 1.35, false, false, 1, true, 0.0, true)),
    (Kind::AvalancheDebris, k(Kind::AvalancheDebris, "avalanche debris", 2.6, false, false, 1, true, 0.0, true)),
    // (On a swamp's water: in no one's way.)
    (Kind::LilyRaft, k(Kind::LilyRaft, "lily-pad raft", 0.8, false, false, 0, false, 0.0, true)),
    (Kind::DrownedStatue, k(Kind::DrownedStatue, "drowned statue", 1.05, false, false, 1, false, 0.0, true)),
    (Kind::WarpedStones, k(Kind::WarpedStones, "warped stones", 1.7, true, true, 2, false, 0.0, true)),
    (Kind::PetrifiedTree, k(Kind::PetrifiedTree, "petrified tree", 2.5, false, false, 2, true, 0.0, true)),
    (Kind::FrozenChest, k(Kind::FrozenChest, "chest in the ice", 0.8, false, false, 0, false, 0.0, true)),
    // (Its grass ring round the pond carved under it: `battlemap::finds`.)
    (Kind::Oasis, k(Kind::Oasis, "oasis", 2.5, false, false, 0, false, 0.0, true)),
];

#[inline]
fn more() -> impl Iterator<Item = &'static (Kind, KindInfo)> {
    MORE.iter().flat_map(|t| t.iter())
}

/// Every kind's rules (`CATALOG`, then the kinds past it).
pub fn catalog() -> impl Iterator<Item = &'static KindInfo> {
    CATALOG.iter().chain(more().map(|m| &m.1))
}

/// The kind with a catalog id.
#[inline]
pub fn kind_of(id: u16) -> Option<Kind> {
    KINDS.get((id as usize).checked_sub(1)?).copied().or_else(|| more().find(|m| m.1.id == id).map(|m| m.0))
}

/// The scale of the tree a planter holds (`TreeDeciduous`).
pub const PLANTER_TREE_SCALE: f32 = 0.9;

/// The crown's width across (ft) of a planter's tree: its footprint radius (squares) at the planter's
/// scale, doubled. A planter's drawn bed must stand clear of it all round.
#[inline]
pub fn planter_crown_ft() -> f64 {
    2.0 * f64::from(info(Kind::TreeDeciduous as u16).radius * PLANTER_TREE_SCALE) * crate::model::consts::SQUARE_FT
}

#[inline]
pub fn info(kind: u16) -> &'static KindInfo {
    let i = (kind as usize).saturating_sub(1);
    if i < CATALOG.len() {
        return &CATALOG[i];
    }
    more().find(|m| m.1.id == kind).map_or(&CATALOG[CATALOG.len() - 1], |m| &m.1)
}

/// Object catalog (tactical data) as JSON for the renderer and agents.
pub fn catalog_json() -> String {
    serde_json::to_string(&catalog().collect::<Vec<_>>()).expect("serializable")
}
