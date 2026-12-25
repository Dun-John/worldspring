//! The culture tables and word lists the namer draws from.

pub struct Culture {
    /// Hand-picked roots its words are made of: first parts and last parts run together ("Hald" + "rin").
    pub(super) roots: (&'static [&'static str], &'static [&'static str]),
    /// Endings put on a culture word for a place.
    pub(super) endings: &'static [&'static str],
    /// English place-name pieces in its flavour: first parts and last parts ("Raven" + "holm").
    pub(super) pre: &'static [&'static str],
    pub(super) suf: &'static [&'static str],
    /// Its own words for describing land, beside the shared `ADJ`.
    pub(super) adj: &'static [&'static str],
    /// The share of its settlements named in English, and of its land features.
    pub(super) english: f64,
    pub(super) nature: f64,
}

/// Cold north, temperate west, warm south, dry lands, open steppe.
pub const CULTURES: [Culture; 5] = [
    Culture {
        roots: (
            &[
                "Hald", "Skav", "Tor", "Eld", "Bryn", "Grim", "Kald", "Var", "Sig", "Fen", "Ulv", "Stor", "Vald", "Ask", "Run", "Tyr", "Jor", "Frey", "Hild", "Orm",
                "Skal", "Thrain", "Vind", "Ster", "Kor", "Ravn", "Isen", "Nor", "Drav", "Solv", "Hav", "Eir", "Gunn", "Varg", "Torv", "Bran", "Eik", "Mar", "Rag", "Arn",
                "Svan", "Hol", "Thal", "Falk", "Stig", "Aud", "Vest", "Grav", "Lod", "Tind", "Skor", "Brim", "Dorn", "Alv", "Styr", "Harl", "Krag", "Rold", "Tarn",
                "Vorn", "Hel", "Kett", "Sval", "Brand", "Hest", "Lund", "Myr", "Osk", "Rim", "Sten", "Thor", "Ulf",
            ],
            &[
                "rin", "ern", "ane", "mar", "vald", "gar", "dis", "run", "rik", "en", "or", "ald", "eth", "ra", "na", "und", "in", "ir", "olf", "ka", "la", "den",
                "mund", "vor", "ard", "ild", "va", "est", "wyn", "eld", "ora", "une",
            ],
        ),
        endings: &[
            "heim", "vik", "gard", "fell", "by", "stad", "holm", "dal", "sund", "ness", "berg", "lund", "mark", "haven", "strand", "hall", "fjord", "mere",
        ],
        pre: &[
            "Raven", "Wolf", "Bear", "Frost", "Elk", "Storm", "Rime", "Grey", "Salt", "Iron", "Black", "White", "Ash", "Thorn", "Whale", "Seal", "Crow", "Hawk", "Stone",
            "Birch", "Pine", "Skerry", "Troll", "Gull", "Horn", "Snow", "Cold", "Fir", "Wind", "Hammer", "Eagle", "Otter", "Shield", "Ember", "Mist", "Winter",
            "Glacier", "Oath", "Skald", "Spear", "Drift", "Kraken", "Star", "Moon", "Anvil", "Lantern", "Silver", "Sleet", "Rune", "Beacon", "Drake", "Giant", "Marten",
            "Sable", "Flint", "Copper", "Dusk", "Dawn", "Hollow", "Bramble", "Hearth",
        ],
        suf: &[
            "holm", "fell", "vik", "wick", "ness", "by", "thorpe", "gard", "stead", "dale", "scar", "garth", "sund", "haven", "howe", "beck", "mere", "hold", "watch",
            "gate", "reach", "strand", "crag", "hall", "ridge", "barrow", "cairn", "run", "deep", "fall", "crest", "march", "hearth",
        ],
        adj: &[
            "Rime", "Frost", "Grey", "Raven", "Wolf", "Bleak", "Iron", "Storm", "Ice", "Cold", "White", "Troll", "Skerry", "Winter", "Glacier", "Starlit",
            "Snowbound", "Northlight", "Pale", "Howling", "Sable", "Whalebone", "Flint", "Oathbound", "Hearthless", "Aurora", "Silent",
        ],
        english: 0.04,
        nature: 0.5,
    },
    Culture {
        roots: (
            &[
                "Cor", "Mael", "Tarr", "Bren", "Al", "Cad", "Ell", "Gar", "Mer", "Pen", "Tal", "Tre", "Gwen", "Ros", "Car", "Mor", "Bel", "Lan", "Ber", "Wil", "Gil",
                "Har", "Ced", "Ald", "Wyn", "Fael", "Ist", "Lor", "Rhos", "Fen", "Ever", "Thal", "Syl", "Ard", "Bryn", "Caer", "Dov", "Eil", "Glyn", "Hest", "Kell",
                "Lyr", "Nev", "Perr", "Rav", "Sel", "Tam", "Ver", "Wen", "Yar", "Rill", "Av", "Carr", "Din", "Loth", "Mar", "Tav", "Wes", "Ash", "Briar", "Cal", "Del",
                "Ed", "Fin", "Hal", "Ives", "Lyn", "Mir", "Oss", "Pell", "Quill", "Rend", "Sorr", "Tess", "Vael", "Will",
            ],
            &[
                "wyth", "lin", "ow", "na", "wen", "ric", "mar", "wyn", "dor", "ell", "an", "ith", "ard", "in", "el", "ra", "eth", "or", "en", "is", "as", "mor", "lan",
                "von", "ren", "ira", "ora", "ane", "ys", "oc", "wald", "ry", "esk", "une", "ette", "ast",
            ],
        ),
        endings: &[
            "ton", "wick", "ford", "ham", "bury", "dale", "mere", "field", "bridge", "stead", "worth", "ley", "combe", "more", "by", "well",
        ],
        pre: &[
            "Oak", "Ash", "Elm", "Bram", "Thorn", "Mill", "Black", "Red", "White", "Green", "Hart", "Wolf", "Raven", "Stone", "Salt", "Iron", "Gold", "High", "Long",
            "Broad", "Fern", "Hazel", "Willow", "Bracken", "Heather", "Cold", "Wind", "Barrow", "Hay", "Swan", "Crane", "Otter", "Fox", "Badger", "Wren", "Lark",
            "Honey", "Apple", "Cherry", "Rose", "Bell", "Chapel", "Holly", "Alder", "Rowan", "Beech", "Marsh", "Moor", "Sheep", "Wool", "Mead", "Elder", "Linden",
            "Bright", "Tinker", "Copper", "Frost", "Silver", "Candle", "Ember", "Amber", "Thistle", "Bramble", "Star", "Moon", "Even", "Winter", "Summer",
            "Autumn", "Mist", "Dusk", "Dawn", "Glimmer", "Whisper", "Hollow", "Briar", "Sparrow", "Feather", "Falcon", "Heron", "Shadow", "Storm", "Crown", "Clover",
            "Violet", "Juniper", "Primrose", "Aspen", "Maple", "Ivy", "Moss", "Stag", "Drake", "Wyvern", "Griffin", "Dragon", "Rune", "Quill", "Harp", "Kestrel",
            "Nettle", "Pearl", "Merry", "Fair", "Lost", "Grey", "Blue", "Deep", "Cinder", "Marble", "Wander", "Tangle", "Gallant", "Linnet", "Orchard", "Plover", "Teasel",
        ],
        suf: &[
            "ford", "ton", "bury", "ham", "wick", "field", "bridge", "stead", "dale", "mere", "brook", "combe", "ley", "worth", "minster", "cott", "hurst", "well",
            "wood", "gate", "moor", "barrow", "cross", "haven", "stow", "hollow", "watch", "keep", "hythe", "thorpe", "borough", "wold", "cliffe", "den", "holt", "run",
            "down", "reach", "fall", "vale", "glen", "shade", "rest", "crest", "water", "spire", "hearth", "grove", "march", "lea", 
            "helm", "heath", "burrow", "garth", "port", "weir", "green", "end", "bank",
        ],
        adj: &[
            "Green", "Elder", "Hollow", "Whisper", "Mist", "Silver", "Hart", "Thorn", "Oak", "Willow", "Bramble", "Amber", "Grey", "Bright", "Thistle",
            "Briar", "Evening", "Autumn", "Summer", "Mossy", "Tangled", "Gentle", "Quiet", "Merry", "Candlelit", "Wandering", "Bluebell", "Honeyed", "Old",
        ],
        english: 0.8,
        nature: 0.65,
    },
    Culture {
        roots: (
            &[
                "Av", "Corv", "Sol", "Tir", "Val", "Cas", "Mar", "Luc", "Ser", "Tav", "Ben", "Cal", "Dor", "Mon", "Ner", "Pal", "Ver", "Fab", "Lor", "Ren", "Ost", "Sal",
                "Vit", "Lev", "Vesp", "Aur", "Cel", "Fior", "Mir", "Orv", "Per", "Riv", "Sav", "Tess", "Viv", "Zan", "Alt", "Bell", "Carm", "Del", "Est", "Flor", "Gal",
                "Isol", "Lav", "Mel", "Nov", "Ol", "Pont", "Ros", "Silv", "Tor", "Umbr", "Vall", "Brisc", "Cres", "Ven", "Cam", "Ond", "Arc", "Bras", "Cor", "Dam",
                "Fal", "Gren", "Lir", "Mant", "Nav", "Or", "Pall", "Quint", "Ruv", "Sest", "Tarq", "Vard",
            ],
            &[
                "a", "o", "ia", "io", "is", "or", "elra", "essa", "enne", "ana", "era", "ino", "etta", "ona", "ello", "ara", "esso", "oro", "enzo", "ina", "ato", "ola", "ezzo", "ita", "ine", "enza",
                "ane", "anto", "elle", "ora", "una", "ante", "iva", "esca", "eno", "ava", "andra", "alle", "ande", "isse", "ero", "esta", "illa",
            ],
        ),
        endings: &[
            "ia", "ona", "ara", "essa", "ano", "ella", "ino", "era", "enza", "ora", "eto", "esca", "ata", "ola", "ezza", "ina", "ello", "ava", "elle", "ande", "ante",
            "amar", "avento",
        ],
        pre: &[
            "Sun", "Gold", "Olive", "Vine", "Lemon", "Salt", "Rose", "Bright", "White", "Amber", "Coral", "Cypress", "Myrtle", "Laurel", "Fig", "Dove", "Star", "Moon",
            "Pearl", "Lantern", "Marble", "Silver", "Wine", "Swan", "Dolphin", "Orange", "Honey", "Poppy", "Lily", "Dawn", "Velvet", "Crown", "Siren", "Song", "Mirror",
        ],
        suf: &[
            "haven", "bay", "cliff", "vale", "grove", "hill", "watch", "mere", "shore", "crest", "bridge", "water", "wood", "run", "rest", "light", "spire", "garden",
            "harbor",
        ],
        adj: &[
            "Sun", "Amber", "Gold", "Azure", "Coral", "Laurel", "Olive", "Crimson", "Bright", "Dawn", "Vine", "Myrtle", "Marble", "Sapphire", "Pearl", "Velvet", "Ivory",
            "Moonlit", "Sunlit", "Siren", "Mirrored", "Rosewood", "Honeyed", "Lantern", "Opal", "Violet", "Gilded", "Singing",
        ],
        english: 0.0,
        nature: 0.5,
    },
    Culture {
        roots: (
            &[
                "Zahr", "Qal", "Ish", "Sar", "Shar", "Qas", "Khar", "Dar", "Ham", "Mir", "Rash", "Tab", "Bah", "Nas", "Jaf", "Kes", "Sah", "Dum", "Hir", "Yaz", "Tam",
                "Nad", "Mal", "Sab", "Az", "Am", "An", "Bel", "Eb", "Er", "Hash", "Jal", "Kal", "Lam", "Nah", "Os", "Rah", "Sam", "Tar", "Um", "Ur", "Var", "Zar",
                "Fal", "Shal", "Hal", "Esh", "Nim", "Nur", "Raz", "Sef", "Tez", "Qar", "Has", "Izr", "Neb", "Sir", "Merz", "Sham", "Dahr", "Khem", "Akh", "Tahr", "Sol",
                "Vash",
            ],
            &[
                "een", "ira", "mar", "une", "ar", "an", "esh", "ura", "una", "ir", "al", "ane", "ime", "ara", "ava", "ris", "et", "ora", "ima", "ila", "adir", "ela",
                "ine", "ath", "ade", "ene", "arim", "uneh", "ave", "eth",
            ],
        ),
        endings: &[
            "ar", "esh", "iya", "una", "sar", "mar", "ara", "imar", "eth", "ane", "ira", "adesh", "amun", "essar",
        ],
        pre: &[
            "Sand", "Sun", "Salt", "Dust", "Red", "Gold", "Palm", "Brass", "Copper", "Dune", "Amber", "Jackal", "Falcon", "Ochre", "Saffron", "Moon", "Star", "Pearl",
            "Lantern", "Mirage", "Lion", "Viper", "Ivory", "Myrrh", "Silk", "Crescent", "Obsidian", "Silver", "Glass", "Lamp", "Sphinx",
            "Lotus",
        ],
        suf: &[
            "well", "gate", "wall", "spring", "rock", "tower", "haven", "cross", "hold", "reach", "stone", "pool", "sands", "water", "garden", "spire", "palms", "court",
            "run", "fire",
        ],
        adj: &[
            "Red", "Amber", "Dust", "Brass", "Sun", "Scorched", "Golden", "Burning", "Copper", "Ochre", "Saffron", "Bone", "Glass", "Shimmering", "Mirage", "Silken",
            "Moonlit", "Starlit", "Ivory", "Whispering", "Veiled", "Obsidian", "Sunken", "Jewelled", "Smouldering", "Lion", "Lotus",
        ],
        english: 0.0,
        nature: 0.5,
    },
    Culture {
        roots: (
            &[
                "Tov", "Kel", "Ors", "Alt", "Tem", "Bay", "Khul", "Bat", "Yes", "Dor", "Ker", "Min", "Nar", "Bor", "Erk", "Khar", "Ten", "Bur", "Sel",
                "Mun", "Sar", "Tar", "Kor", "Dal", "Tol", "Bel", "Gal", "Jar", "Kas", "Kir", "Lar", "Mor", "Nur", "Sor", "Tul", "Tus", "Yar",
                "Shar", "Chal", "Chor", "Hul", "Vesh", "Dash", "Kesh", "Dov", "Eng", "Jor", "Lom", "Mel", "Ost", "Rud", "Tash", "Ulm",
                "Volg", "Yel", "Zor", "Tel", "Alm", "Vel", "Ner", "Shal", "Ilm", "Ald", "Sen", "Orl", "Tav",
            ],
            &[
                "arin", "gar", "un", "mar", "ur", "an", "tai", "ul", "ar", "en", "gen", "lan", "sun", "dur", "ven", "vai", "kar", "ash", "esh", "ora", "eth", "una",
                "din", "orin", "ara", "osh", "ane", "emar", "olan", "ira",
            ],
        ),
        endings: &[
            "dar", "nur", "tai", "dal", "mar", "kar", "gar", "ven", "heth", "tor", "mur", "var", "len", "ra", "sen", "mir",
        ],
        pre: &[
            "Horse", "Wind", "Grass", "Sky", "Eagle", "Wolf", "Red", "White", "Blue", "Hawk", "Mare", "Arrow", "Yak", "Felt", "Banner", "Kite", "Storm", "Thunder",
            "Star", "Moon", "Silver", "Lark", "Crane", "Saddle", "Drum", "Spear", "Falcon", "Feather", "Long", "Amber", "Lone", "Fire", "Sun", "Hoof", "Bell", "Heron",
        ],
        suf: &[
            "ford", "well", "camp", "stone", "hill", "field", "cairn", "fold", "mound", "grass", "water", "run", "reach", "march", "rest", "hearth", "down",
        ],
        adj: &[
            "Blue", "Sky", "Wind", "Grass", "Horse", "Eagle", "Endless", "Wide", "Thunder", "Golden", "White", "Wild", "Whistling", "Silver", "Starlit", "Galloping",
            "Saddle", "Drumming", "Lone", "Windswept", "Amber", "Skyward", "Restless", "Feathered", "Moonlit", "Crane", "Lark", "Boundless",
        ],
        english: 0.0,
        nature: 0.5,
    },
];

pub const ADJ: &[&str] = &[
    "Grey", "Iron", "Frost", "Ash", "Storm", "Silver", "Black", "Red", "White", "Golden", "Shadow", "Thunder", "Wind", "Stone", "Bleak", "Sun", "Dragon",
    "Raven", "Wolf", "Ember", "Mist", "Thorn", "Elder", "Green", "Deep", "High", "Broken", "Sorrow", "Whisper", "Amber", "Hollow", "Bright", "Cold", "Long", "Far",
    "Dawn", "Dusk", "Star", "Copper", "Wild", "Pale", "Twin", "Silent", "Quiet", "Veiled", "Sunken", "Gilded", "Crimson", "Ivory", "Violet", "Starlit", "Moonlit",
    "Winter", "Autumn", "Wandering", "Sleeping", "Singing", "Hidden", "Forgotten", "Lonely", "Ancient", "Shining", "Falling", "Hallowed", "Verdant", "Opal", "Cobalt",
    "Jade", "Onyx", "Cinder", "Falcon", "Stag", "Heron", "Serpent", "Griffin", "Wyrm", "Glass", "Crown", "Shattered", "Gleaming", "Mournful", "Enchanted",
    "Tangled", "Weathered", "Windless", "Slumbering", "Everlasting", "Kindly", "Stubborn", "Watchful",
];

pub(super) const RANGE_NOUN: &[&str] = &[
    "spine", "teeth", "crown", "wall", "fang", "horn", "reach", "spire", "back", "mantle", "crest", "ridge", "stair", "helm",
];

/// "The Vale of ___".
pub(super) const OF_Y: &[&str] = &[
    "Storms", "Whispers", "Echoes", "Mists", "Thorns", "Kings", "Giants", "Ravens", "Winds", "Stars", "Glass", "Lanterns", "Crowns", "Wolves", "Tides", "Dawn",
    "Silence", "Bells", "Spires", "Eagles", "Serpents", "Sorrows", "Thunder", "Mirrors", "Dreams", "Embers", "Quiet Stars", "Lost Lanterns", "Broken Oaths",
    "Falling Leaves", "Long Shadows", "First Light", "Last Light", "Open Skies", "Old Songs", "White Horses", "Sleeping Giants", "Forgotten Names", "Silver Rain",
    "Drifting Lights", "Wandering Souls", "Hidden Paths", "a Thousand Fires", "Salt and Sorrow", "Endless Summer", "Wild Swans", "Moonrise", "Distant Drums",
];

/// Grim words: "The Drowned Mire", "Widow's Pass", "The Marsh of Tears", "Gallowsford".
pub(super) const GRIM_ADJ: [&str; 25] = [
    "Dead", "Drowned", "Bleak", "Murk", "Grim", "Dread", "Gloom", "Wraith", "Carrion", "Rotting", "Blood", "Bone", "Shrieking", "Weeping", "Cursed", "Forsaken", "Lost",
    "Hanging", "Mourning", "Corpse", "Ghoul", "Gallows", "Raven", "Witching", "Sunless",
];
pub(super) const GRIM_POSS: [&str; 10] = ["Deadman's", "Widow's", "Hangman's", "Devil's", "Beggar's", "Crow's", "Wight's", "Witch's", "Traitor's", "Ghoul's"];
pub(super) const GRIM_OF: &[&str] = &[
    "Sorrows", "Bones", "Tears", "Woe", "the Dead", "Ashes", "Despair", "the Lost", "Shadows", "Graves", "Whispers", "Ruin", "Lament", "the Hanged", "Broken Vows",
    "Cold Hearths", "Hollow Eyes", "the Forsworn", "Last Breath",
];
pub(super) const GRIM_PRE: [&str; 12] = ["Gallows", "Dead", "Murk", "Gloom", "Crow", "Grave", "Bone", "Mourn", "Wither", "Black", "Rot", "Grim"];

/// Kings and saints (the north and the west): "Kingsbridge", "Queensmere".
pub(super) const ROYAL: [&str; 10] = ["Kings", "Queens", "Princes", "Earls", "Bishops", "Abbots", "Monks", "Friars", "Knights", "Lords"];
pub(super) const ROYAL_SUF: [&str; 15] = ["bridge", "mere", "ford", "wood", "well", "gate", "bury", "ton", "haven", "holm", "field", "cross", "barrow", "stow", "hold"];

/// Words for an underground site by its theme (`under::THEMES` keys): its describing words and
/// its nouns ("The Rime Caves", "Glimmer Grotto").
pub(super) const THEME_WORDS: [(&str, &[&str], &[&str]); 28] = [
    ("cave", &["Echo", "Deep", "Dark", "Drip", "Whispering", "Bat", "Long", "Hollow"], &["Caves", "Caverns", "Hollow", "Grotto"]),
    ("fungal", &["Spore", "Velvet", "Dreamcap", "Toadstool", "Pale", "Puffball", "Mushroom", "Glowcap"], &["Caves", "Grotto", "Hollow", "Caverns"]),
    ("crystal", &["Glimmer", "Shard", "Crystal", "Gleam", "Prism", "Glitter"], &["Caves", "Grotto", "Caverns", "Hollow"]),
    ("ice", &["Rime", "Frost", "White", "Ice", "Frozen"], &["Caves", "Caverns", "Hollow", "Grotto"]),
    ("flooded", &["Drowned", "Sunken", "Weeping", "Flooded", "Dripping", "Still Water"], &["Caves", "Caverns", "Grotto", "Pools"]),
    ("beast_den", &["Wolf", "Bear", "Fang", "Claw", "Howling", "Gnawbone"], &["Den", "Caves", "Lair", "Hollow"]),
    ("mine", &["Copper", "Iron", "Silver", "Tin", "Lode", "Deep", "Lantern", "Coal"], &["Mine", "Delve", "Diggings", "Pits"]),
    ("lava_tube", &["Ember", "Cinder", "Smoke", "Burnt", "Fire", "Scorch", "Black", "Glass"], &["Lava Tubes", "Burrows", "Vents", "Chimneys", "Passages"]),
    ("lava_cave", &["Ember", "Cinder", "Molten", "Burning", "Fire", "Basalt", "Smoke", "Red"], &["Caves", "Caverns", "Hollow", "Deeps"]),
    ("forge", &["Anvil", "Hammer", "Ember", "Iron", "Bellows", "Slag", "Smith's", "Fire"], &["Forge", "Forges", "Smithy", "Foundry", "Halls"]),
    ("fire_temple", &["Flame", "Ember", "Burning", "Ash", "Cinder", "Sun", "Molten"], &["Temple", "Sanctum", "Shrine", "Halls"]),
    ("dungeon", &["Iron", "Black", "Grim", "Forgotten", "Deep", "Lost"], &["Dungeon", "Vaults", "Halls", "Depths"]),
    ("prison", &["Chain", "Shackle", "Iron", "Dread", "Lock", "Weeping"], &["Pits", "Cells", "Prison", "Dungeon"]),
    ("temple", &["Hallowed", "Holy", "Sun", "Moon", "Silent", "Gilded"], &["Temple", "Sanctum", "Halls"]),
    ("sunken_temple", &["Sunken", "Drowned", "Silted", "Weeping"], &["Temple", "Sanctum", "Shrine"]),
    ("wizard_lair", &["Star", "Runed", "Moon", "Sorcerer's", "Mage's", "Arcane"], &["Vaults", "Sanctum", "Halls", "Lair"]),
    ("bandit_hideout", &["Robbers'", "Thieves'", "Cutthroat", "Smugglers'", "Outlaws'", "Brigands'"], &["Hideaway", "Den", "Hideout", "Cellars"]),
    ("dwarven_hall", &["Anvil", "Deep", "Stone", "Hammer", "Forge", "Rune"], &["Halls", "Hold", "Delve", "Deeps"]),
    ("goblin_warren", &["Goblin", "Gnasher", "Muck", "Rat", "Snaggle", "Grub"], &["Warren", "Holes", "Burrows", "Tunnels"]),
    ("flooded_vault", &["Sunken", "Drowned", "Brine", "Flooded"], &["Vaults", "Cisterns", "Halls"]),
    ("cult_sanctum", &["Whispering", "Veiled", "Hooded", "Blood", "Shadow", "Black"], &["Sanctum", "Chapel", "Halls", "Altar"]),
    ("labyrinth", &["Winding", "Twisting", "Maze", "Lost", "Endless", "Coiled"], &["Labyrinth", "Maze", "Ways", "Halls"]),
    ("crypt", &["Bone", "Silent", "Grave", "Pale", "Still", "Hushed"], &["Crypt", "Tombs", "Vaults"]),
    ("tomb", &["King's", "Sealed", "Gilded", "Dust", "Barrow", "Queen's"], &["Tomb", "Barrow", "Vault"]),
    ("ossuary", &["Bone", "Skull", "Grinning", "Rattling"], &["Bone Vault", "Vaults", "Pits"]),
    ("catacombs", &["Bone", "Deep", "Candle", "Silent", "Winding"], &["Catacombs", "Galleries", "Vaults"]),
    ("undercroft", &["Mouldering", "Vaulted", "Abbey", "Cellar"], &["Cellars", "Vaults", "Crypt"]),
    ("collapsed_fortress", &["Broken", "Fallen", "War", "Iron", "Shattered"], &["Fortress", "Bastion", "Keep", "Halls"]),
];

/// Three consonants that may stand together in a culture word ("Skjald", "Halstra"); any other run
/// of three, and every longer run, is refused.
pub(super) const CLUSTERS: [&str; 33] = [
    "skj", "str", "ngr", "ndr", "rst", "nst", "ldr", "rth", "lth", "nth", "thr", "shr", "chr", "spr", "scr", "skr", "ght", "nch", "rch", "nkh", "rsh", "lsh", "nsh", "ngh",
    "nds", "rds", "lds", "lst", "nsk", "rsk", "mbr", "mbl", "ngl",
];
/// Letter pairs no name has.
pub(super) const BANNED: [&str; 19] = ["jk", "qk", "vj", "gk", "kg", "tl", "dt", "hh", "yy", "wq", "xz", "ii", "uu", "jj", "vv", "ww", "qq", "xx", "zh"];
/// Letter runs that read badly anywhere ("Gochiuk", "Brytraill", "Grirddal", "Buduor", "Moel").
pub(super) const BAD_RUNS: [&str; 13] = ["iuk", "ytr", "eack", "eamy", "yll", "rdd", "rkh", "lkh", "oolk", "uo", "urr", "oe", "ieh"];
/// Bits of real words that read as a joke, rude or foreign to these tongues in a made-up word
/// ("Orge", "Bungi", "Nemum", "Yeting").
pub(super) const COMIC: [&str; 34] = [
    "ogre", "orge", "bung", "dung", "mum", "bum", "poo", "fart", "piss", "shit", "fuk", "cum", "tit", "dick", "cock", "turd", "butt", "puke", "snot", "anus", "boob", "wank",
    "porn", "nazi", "ing", "yin", "khan", "dork", "nerd", "slut", "whor", "organ", "sahara", "chan",
];
/// Real given names a made-up word may land on (owners come from their culture's words).
pub(super) const REAL_NAMES: [&str; 40] = [
    "brian", "alan", "kevin", "gary", "barry", "dave", "steve", "nigel", "derek", "karen", "doris", "norman", "gordon", "dennis", "harry", "terry", "larry", "colin",
    "keith", "brenda", "linda", "sandra", "susan", "donna", "tracy", "carol", "bob", "tom", "tim", "ben", "dan", "sam", "ted", "ian", "jim", "joe", "ken", "ron", "sue",
    "mike",
];

/// Runs read badly or as English in a culture word ("Zaztiqai", "Jauthest", "Glaock", "Whock",
/// "Hushuzair", "Hauskall", "Porrol", "Chukhot").
pub(super) const NEW_RUNS: [&str; 20] = ["zt", "zz", "hz", "rgr", "auth", "auj", "aust", "aock", "aime", "orr", "who", "whu", "hush", "haus", "bantam", "otic", "crud", "krud", "hot", "qang"];
/// Starts that read as English ("Hitisad", "Hidun", "Sirano").
pub(super) const JOKE_START: [&str; 6] = ["hit", "hid", "sir", "his", "her", "hum"];
/// Short English words and names a culture word may be ("The Both Archive").
pub(super) const SHORT_WORDS: &str = "both bath moth hath then than them this that with were here rain main more sore bore bone done gone none hide side tide ride road toad load \
    sand band land hand wand bend lend mend send tend rent tent dent bent sent mist list fist hint mint tint sink link dark bark park mark tusk dusk husk tomb bomb limb lamb \
    dumb numb bint third fiona tina nina lena anna emma ella sara maria rosa eric ivan omar lisa mona dana nora vera hana tara kara mara rita gina dina lola tony toby mary";

/// Site nouns no world has more than two of ("The Glimmer Grotto", "The Weeping Hollow").
pub(super) const RARE_NOUNS: [&str; 12] = ["Delve", "Grotto", "Hollow", "Lair", "Diggings", "Workings", "Spire", "Burrows", "Vents", "Deeps", "Dungeon", "Stockade"];

/// Words that say what a cave does ("The Weeping Hollow").
pub(super) const CAVE_DESC: &[&str] = &[
    "Weeping", "Whispering", "Howling", "Echoing", "Dripping", "Sighing", "Hungry", "Sleeping", "Moaning", "Singing", "Yawning", "Gaping", "Mourning", "Murmuring",
    "Wailing", "Grinning", "Dreaming", "Humming", "Glowing", "Laughing", "Shivering", "Breathing", "Forgotten", "Listening",
];

/// Words for a wide sea ("The Sundering Ocean", "The Restless Deep").
pub(super) const VAST: &[&str] = &[
    "Endless", "Sundering", "Restless", "Boundless", "Wailing", "Shattered", "Sullen", "Wine-Dark", "Stormy", "Sleepless", "Silent", "Glittering", "Everblue",
    "Starless", "Whispering", "Unquiet", "Dreaming", "Gilded", "Fathomless", "Wandering", "Sapphire", "Lonely", "Thundering", "Moonlit",
];

/// Each culture's words for a ruin, a tower and a camp ("Ulfrun Howe", "The Grey Minaret",
/// "Temur's Yurts"), in `CULTURES` order.
pub(super) const RUIN_NOUNS: [&[&str]; 5] = [
    &["Hall", "Keep", "Stones", "Barrow", "Longhouse", "Fort", "Gate", "Watch"],
    &["Keep", "Abbey", "Hall", "Stones", "Priory", "Manor", "Court", "Gate", "Bridge"],
    &["Villa", "Forum", "Baths", "Keep", "Palace", "Arches", "Theatre", "Temple"],
    &["Palace", "Walls", "Ziggurat", "Gate", "Temple", "Fort", "Gardens", "Obelisk"],
    &["Stones", "Barrow", "Mound", "Cairn", "Fort", "Idols", "Walls", "Shrine"],
];
pub(super) const TOWER_NOUNS: [&[&str]; 5] = [
    &["Tower", "Watch", "Beacon", "Spire", "Lookout"],
    &["Tower", "Spire", "Folly", "Turret", "Beacon"],
    &["Tower", "Lighthouse", "Belltower", "Spire", "Watchtower"],
    &["Tower", "Minaret", "Watchtower", "Spire", "Needle"],
    &["Tower", "Lookout", "Watchtower", "Pillar", "Beacon"],
];
pub(super) const CAMP_NOUNS: [&[&str]; 5] = [
    &["Camp", "Stockade", "Lodge", "Outpost", "Fires"],
    &["Camp", "Stockade", "Palisade", "Outpost", "Clearing"],
    &["Camp", "Fort", "Outpost", "Lodge", "Bivouac"],
    &["Camp", "Tents", "Fort", "Outpost", "Caravan", "Bivouac", "Awnings"],
    &["Camp", "Yurts", "Outpost", "Corral", "Campfires", "Bivouac"],
];
/// Words for a cave and a lava tube.
pub(super) const CAVE_NOUNS: &[&str] = &[
    "Caves", "Hollow", "Caverns", "Grotto", "Mouth", "Maw", "Galleries", "Chambers", "Den",
 ];
pub(super) const TUBE_NOUNS: &[&str] = &[
    "Tunnels", "Passages", "Chimneys", "Vents", "Galleries",
 ];
/// A hag's hut's head nouns, the names the marsh folk give her, and its looks.
pub(super) const HUT_NOUNS: &[&str] = &[
    "Hut", "Hovel", "Shack", "Cottage", "Cabin",
];
pub(super) const HAG_NAMES: [&str; 6] = ["Bog Witch", "Fen Hag", "Marsh Crone", "Mire Wife", "Reed Mother", "Bog Wife"];
/// 0.67's lone sites' head nouns and looks.
pub(super) const GROVE_NOUNS: &[&str] = &[
    "Grove", "Circle", "Oak", "Glade", "Ring",
];
pub(super) const GROVE_ADJ: &[&str] = &[
    "Whispering", "Hallowed", "Moonlit", "Elder", "Mistletoe", "Greenward", "Fernlit", "Antlered", "Dreaming", "Silverleaf", "Firefly", "Rootbound", "Evergreen",
];
pub(super) const HIDEOUT_NOUNS: &[&str] = &[
    "Hideout", "Den", "Roost", "Hollow", "Lair",
];
pub(super) const HIDEOUT_ADJ: &[&str] = &[
    "Cutthroat", "Ravens'", "Wolves'", "Hangman's", "Crooked", "Blackthorn", "Foxglove", "Magpies'", "Red-Handed", "Shadow", "Rookery", "Loaded",
];
pub(super) const TOMB_NOUNS: &[&str] = &[
    "Mausoleum", "Crypt", "Tomb", "Sepulchre", "Barrow",
];
pub(super) const TOMB_ADJ: &[&str] = &[
    "Silent", "Weeping", "Forgotten", "Sealed", "Hollow", "Ashen", "Starless", "Marble", "Nameless", "Moonlit", "Faithful", "Unquiet",
];
pub(super) const ABBEY_NOUNS: &[&str] = &[
    "Abbey", "Priory", "Monastery", "Cloister", "Friary",
];
pub(super) const ABBEY_ADJ: &[&str] = &[
    "Silent", "High", "Stone", "Misty", "Cold", "Lantern", "Candlelit", "Ivory", "Dawnlit", "Gilded", "Snowbound", "Humble",
];
pub(super) const CASTLE_NOUNS: &[&str] = &[
    "Castle", "Keep", "Hold", "Fastness", "Citadel", "Crag", "Watch",
];
pub(super) const CASTLE_ADJ: &[&str] = &[
    "Raven", "Storm", "Wolf", "Iron", "Winter", "Ashen", "Griffon", "Thorn", "Hollow", "Sable", "Dragon", "Gallows", "Falcon", "Moonlit", "Crimson", "Lion", "Wyvern",
    "Ember", "Silver", "Twilight",
];
pub(super) const HERMIT_NOUNS: &[&str] = &[
    "Hermitage", "Cell", "Rest", "Retreat", "Refuge",
];
pub(super) const HERMIT_ADJ: &[&str] = &[
    "Lonely", "Quiet", "Mossy", "Hidden", "Last", "Patient", "Candlelit", "Weathered", "Wandering", "Contented", "Forgotten", "Bramble",
];
pub(super) const HUT_ADJ: &[&str] = &[
    "Crooked", "Sunken", "Mossy", "Leaning", "Smoking", "Withered", "Whispering", "Bone", "Bubbling", "Stilted", "Toadstool", "Cackling",
];
/// What a volcano does ("The Smoking Crown").
pub(super) const FUME: &[&str] = &[
    "Smoking", "Fuming", "Grumbling", "Sleeping", "Burning", "Ashen", "Molten", "Brooding", "Restless", "Wrathful", "Smouldering", "Glowering",
];

/// Whose a stretch of land is ("The Giant's Stair").
pub(super) const LAND_POSS: &[&str] = &[
    "Giant's", "Dragon's", "Queen's", "Pilgrim's", "Widow's", "Mariner's", "Wanderer's", "Maiden's", "Titan's", "Shepherd's", "Serpent's", "King's", "Hunter's",
    "Minstrel's", "Exile's", "Wyrm's", "Oracle's", "Dreamer's", "Herder's", "Hermit's", "Sailor's",
    "Crone's", "Falconer's", "Prophet's", "Witch's", "Ogre's", "Griffin's", "Bard's", "Healer's", "Smith's", "Raven's", "Harper's",
];

/// What a site's story tells of ("The Tower of Nine Bells").
pub(super) const STORY_OF: &[&str] = &[
    "Nine Bells", "Lost Lanterns", "the Faithless Queen", "the Sleeping King", "Broken Oaths", "a Thousand Steps", "the Last Watch", "Unlit Candles",
    "the Seven Sisters", "the Silent Choir", "Forgotten Names", "the First Flame", "the Blind Seer", "Black Feathers", "the Drowned Prince", "Three Crowns",
    "the Laughing Skull", "the Moonless Night", "Shattered Swords", "the Hollow Crown", "the Patient Dead", "Stolen Voices", "the Last Dragon", "Burning Letters",
    "the Paper Moon", "Endless Rain", "the Wandering Star", "Seven Locks", "the Bronze Giant", "Empty Thrones",
];

/// Whose a site was ("The Blind King's Keep").
pub(super) const STORY_POSS: &[&str] = &[
    "The Blind King's", "The Giant's", "The Last Queen's", "The Weeping Knight's", "The Moth King's", "The Exile's", "The Liar's", "The Stargazer's",
    "The Beastmaster's", "The Pale Lady's", "The Sorcerer's", "The Wyrm's", "The Old Captain's", "The Oathbreaker's", "The Fool's", "The Puppeteer's", "The Bride's",
    "The Raven Queen's", "The Smuggler's", "The Mad Duke's", "The Pilgrim's", "The Dreamer's",
];

/// What the person a site is named for is called ("Widow Maelin's Tower").
pub(super) const EPITHET: &[&str] = &[
    "Widow", "Captain", "Old", "Blind", "Mad", "Lady", "Lord", "Brother", "Sister", "Black", "Red", "Lucky", "Doctor", "Uncle", "Gentle", "One-Eyed",
];

/// Real words, names and well-known fictions two roots must not make.
pub(super) const REAL_WORDS: &[&str] = &[
    "tormund", "ural", "reno", "flora", "saban", "soluna", "savola", "yesan", "minora", "malala", "falafel", "malaria", "malava", "keshmir", "kasmir", "kashmir", "lardal", "haras", "batheth", "bateth", "moonlight", "marco", "vespa", "gala", "mantis", "nova", "sola", "delta", "silva", "valor", "cello", "tenor", "floris", "gloria", "maria", "mario", "salvo", "melis", "sarin", "sarine", "pallor", "cameo", "polo", "solis", "denis", "tennis", "lire", "fabio", "altar", "starlight", "candlelight", "sunlight", "daylight", "firelight", "corona", "marina", "verona", "salina", "serena", "lorenzo", "melina", "marino",
    "casino", "bellini", "carmina", "solara", "toranto", "salino", "corina", "calina", "savona", "ancona", "mirella", "novara", "novella", "ravello", "umbra", "umbria",
    "florina", "camera", "cantata", "sonata", "hamas", "isis", "islam", "imam", "basra", "samara", "qatar", "qatari", "damara", "hamad", "nasir", "samir", "amir",
    "karim", "amira", "zahra", "sahar", "sarah", "sahara", "mahdi", "rahim", "salami", "karate", "alaska", "altar", "tartar", "bulgar", "magyar", "nurse", "batman",
    "tamale", "marine", "arcane", "valley", "raven", "even", "alan", "allan", "ellen", "helen", "garden", "warden", "harden", "marlin", "merlin", "berlin", "dublin",
    "welcome", "wilson", "marvel", "marry", "merry", "carry", "harry", "perry", "kelly", "wendy", "gilbert", "albert", "alfred", "mordor", "eldar", "eldora", "eldorado",
    "gondor", "rohan", "arwen", "thorin", "torin", "gimli", "rivendell", "isengard", "moria", "morrowind", "skyrim", "solitude", "riften", "winterfell", "bran",
    "brandy", "sigmar", "altdorf", "tarzan", "yarn", "barn", "tortilla", "ostend", "ostia", "venice", "venezia", "vienna", "parana", "porto", "toledo", "galante",
    "gallant", "volante", "valentina", "valente", "andante", "levante", "montana", "santana", "celeste", "rosetta", "rosita", "carmen", "lolita", "vanilla", "gorilla",
    "flotilla", "armada", "nevada", "canada", "panama", "arora", "aurora", "dorito", "burrito", "mosquito", "taran", "belong", "gallon", "baron", "talon",
    "cannon", "alto", "solo", "altoona", "korean", "harem", "salem", "jalisco", "rasheed", "hashish", "shaman", "pagan", "began", "ottoman", "turan", "iran", "umar",
    "omar", "uranus", "uranium", "saturn", "mercury", "tarot", "sardine", "valise", "melisse", "perine", "sorry", "alas", "elias", "carlisle", "caravane",
];

/// Pieces for settlements, not for land ("Wool Isle", "The Yakbrook").
pub(super) const HOMELY: &[&str] = &[
    "Wool", "Sheep", "Tinker", "Mill", "Chapel", "Hay", "Yak", "Felt", "Mare", "Jackal", "Fig", "Lemon", "Badger", "Apple", "Mead", "Brass", "Horse", "Barrow", "Bram", "Kettle", "Orange",
    "Saddle", "Hoof", "Even", "Bell", "Camp", "Anvil", "Lamp",
];
