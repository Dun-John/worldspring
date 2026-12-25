//! Names. Regions of the map belong to a handful of invented "cultures" (cold north, temperate
//! west, warm south, dry lands, open steppe), so nearby places sound related. A culture word is
//! two of its hand-picked roots run together ("Hald" + "rin"); every one passes a
//! filter of sayable letter runs (`fault`) and is never a real word or name. Places mix
//! culture words with English in each culture's measure (the west mostly English compounds, the
//! others mostly their own words), with "X of Y" forms, saints and kings, and grim names mostly on
//! dangerous ground. Names are unique across the world.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::OnceLock;

use crate::core::rng::Pcg32;

mod fault;
mod words;

pub use fault::*;
pub use words::*;

/// The kinds of place where grim names belong.
fn dangerous(kind: NameKind) -> bool {
    use NameKind::*;
    matches!(kind, Swamp | Blight | Ashlands | Ruin | Cave | Mine | LavaTube | Pass)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum NameKind {
    Continent,
    Ocean,
    Sea,
    Bay,
    Island,
    Range,
    Peak,
    Pass,
    Volcano,
    Lake,
    SaltLake,
    SaltFlat,
    River,
    Waterfall,
    Forest,
    Jungle,
    Taiga,
    Desert,
    Swamp,
    Plains,
    Tundra,
    Glacier,
    Blight,
    Ashlands,
    /// A region drawn and named in the sketch (always named, so rarely asked for).
    Region,
    Settlement,
    Ruin,
    Tower,
    Camp,
    Cave,
    Mine,
    LavaTube,
    /// A swamp hag's hut (0.67).
    HagHut,
    /// 0.67's lone sites: a druid's grove, a bandits' hideout, a mausoleum, a monastery, a hermit's house.
    Grove,
    Hideout,
    Tomb,
    Monastery,
    Hermitage,
    /// A lone castle (0.68).
    Castle,
}

/// How many features of `kind` a world names with head noun `h`: the rare ones twice, a few
/// overused ones a little more, any other a site's six times (land's as often as it comes).
fn noun_cap(kind: NameKind, h: &str) -> Option<u32> {
    use NameKind::*;
    const CAPPED: [(&str, u32); 9] = [("Cauldron", 2), ("Wilds", 2), ("Deep", 2), ("Ocean", 3), ("Sands", 3), ("Halls", 4), ("Camp", 5), ("Tower", 5), ("Mine", 5)];
    if RARE_NOUNS.contains(&h) {
        return Some(2);
    }
    if let Some(&(_, k)) = CAPPED.iter().find(|x| x.0 == h) {
        return Some(k);
    }
    matches!(kind, Ruin | Tower | Camp | Cave | Mine | LavaTube | HagHut | Grove | Hideout | Tomb | Monastery | Hermitage | Castle).then_some(6)
}

pub struct Namer {
    rng: Pcg32,
    /// Settlements' and sites' own seed (when they have one): each draws from a stream of its
    /// own, keyed by where it stands, so neither the land's names (more or fewer regions, say)
    /// nor a settlement or site added or taken away elsewhere change theirs (unless the one
    /// drawn first comes out too like a name given before: see `fresh`).
    sites: Option<u64>,
    used: BTreeSet<String>,
    /// How often each word (lower case) has gone into a name given out, and each culture word's
    /// first four letters; the culture words given out; and settlements named per culture, and
    /// per culture and last two letters: so no adjective, stem or ending runs through a world.
    seen: BTreeMap<String, u32>,
    stems: BTreeMap<String, u32>,
    stems3: BTreeMap<String, u32>,
    own: BTreeSet<String>,
    settled: [u32; 5],
    ends: BTreeMap<(usize, [u8; 2]), u32>,
    /// Per culture, how often each of its endings ("-heim") has gone on a settlement; and how
    /// often each head noun (`site_noun`: "Camp", "Halls") has named a feature.
    endings: BTreeMap<(usize, &'static str), u32>,
    heads: BTreeMap<String, u32>,
    /// The culture words drawn for the name being made, and the ending put on one.
    drawn: Vec<String>,
    ending: Option<&'static str>,
    /// Culture words made.
    pub made: u32,
    /// When set, the words of each name given out made from culture words (namecheck's).
    pub log: Option<Vec<String>>,
    /// The underground theme (`under::THEMES` key) of the next site named, when known: its
    /// words ("Rime", "Glimmer") go into the name.
    pub theme: Option<&'static str>,
}

impl Namer {
    pub fn new(seed: u64) -> Self {
        Self::make(seed, None)
    }

    /// A namer whose settlements and sites draw from streams of their own (`site_seed` and where
    /// they stand: `name_at`).
    pub fn with_sites(seed: u64, site_seed: u64) -> Self {
        Self::make(seed, Some(site_seed))
    }

    fn make(seed: u64, sites: Option<u64>) -> Self {
        Self {
            rng: Pcg32::new(seed, 11),
            sites,
            used: BTreeSet::new(),
            seen: BTreeMap::new(),
            stems: BTreeMap::new(),
            stems3: BTreeMap::new(),
            own: BTreeSet::new(),
            settled: [0; 5],
            ends: BTreeMap::new(),
            endings: BTreeMap::new(),
            heads: BTreeMap::new(),
            drawn: Vec::new(),
            ending: None,
            made: 0,
            log: None,
            theme: None,
        }
    }

    pub fn pick<'a>(&mut self, xs: &[&'a str]) -> &'a str {
        xs[self.rng.below(xs.len() as u32) as usize]
    }

    pub fn below(&mut self, n: u32) -> u32 {
        self.rng.below(n)
    }

    pub fn chance(&mut self, p: f64) -> bool {
        self.rng.next_f64() < p
    }

    /// Two of the culture's roots run together ("Hald" + "rin"), lower case.
    fn rooted(&mut self, c: &Culture) -> Option<String> {
        let (a, b) = (self.pick(c.roots.0), self.pick(c.roots.1));
        let b = if a.ends_with(['a', 'e', 'i', 'o', 'u']) && b.starts_with(['a', 'e', 'i', 'o', 'u']) { &b[1..] } else { b };
        join(a, b, 3).map(|w| w.to_lowercase())
    }

    /// A culture word of 1-3 syllables, capitalized: one root when `max_syl` is 1 ("Hald"), else
    /// two run together ("Haldrin"), sayable (`fault`) and no real word (`is_real`).
    pub fn word(&mut self, culture: usize, min_syl: u32, max_syl: u32) -> String {
        let ci = culture % CULTURES.len();
        let c = &CULTURES[ci];
        let single = max_syl <= 1;
        let good = |w: &str| w.len() <= 9 && syllables(w) <= max_syl.max(1) as usize && fault(w, Some(ci)).is_none() && !is_real(w);
        let mut found = None;
        for _ in 0..80 {
            let w = if single { Some(self.pick(c.roots.0).to_lowercase()) } else { self.rooted(c) };
            if let Some(w) = w.filter(|w| w.len() >= if single { 3 } else { 4 } && good(w) && syllables(w) >= min_syl as usize) {
                found = Some(w);
                break;
            }
        }
        // (All but never: the first good pair, from a random one on.)
        let w = found.unwrap_or_else(|| {
            let (n, m) = (c.roots.0.len(), c.roots.1.len());
            let from = self.rng.below((n * m) as u32) as usize;
            let mut two = (0..n * m).map(|k| (from + k) % (n * m)).filter_map(|k| join(c.roots.0[k / m], c.roots.1[k % m], 3)).map(|w| w.to_lowercase());
            two.find(|w| fault(w, Some(ci)).is_none() && !is_real(w)).expect("a culture has sayable words")
        });
        if self.drawn.len() >= 64 {
            self.drawn.clear();
        }
        self.drawn.push(w.clone());
        self.made += 1;
        capitalize(&w)
    }

    /// A person's name in a culture ("Hrolf", "Maddo"): a short culture word.
    pub fn person(&mut self, culture: usize) -> String {
        let mut p = self.word(culture, 1, 2);
        for _ in 0..8 {
            if p.len() >= 4 {
                break;
            }
            p = self.word(culture, 1, 2);
        }
        p
    }

    /// Unique name for a feature of `kind` in the given culture region.
    pub fn name(&mut self, kind: NameKind, culture: usize) -> String {
        self.unique(kind, culture)
    }

    /// `name` for a feature standing at `at` (ft): a settlement or site draws from its own
    /// stream there, when this namer gives them one (`with_sites`).
    pub fn name_at(&mut self, kind: NameKind, culture: usize, at: [i64; 2]) -> String {
        use NameKind::*;
        let site = matches!(kind, Settlement | Ruin | Tower | Camp | Cave | Mine | LavaTube | HagHut | Grove | Hideout | Tomb | Monastery | Hermitage | Castle);
        if site && let Some(seed) = self.sites {
            let mut own = Pcg32::new(crate::core::rng::hash2(seed, at[0], at[1]), 13);
            std::mem::swap(&mut self.rng, &mut own);
            let n = self.unique(kind, culture);
            std::mem::swap(&mut self.rng, &mut own);
            return n;
        }
        self.unique(kind, culture)
    }

    fn unique(&mut self, kind: NameKind, culture: usize) -> String {
        let culture = culture % CULTURES.len();
        let ok = |n: &str| name_fault(n).is_none() && !words(n).any(|w| is_real(&w) && !is_english(&w));
        for i in 0..60 {
            self.drawn.clear();
            self.ending = None;
            let n = self.candidate(kind, culture);
            if ok(&n) && (i >= 40 || self.fresh(&n, kind, culture)) && !self.used.contains(&n) {
                self.note(&n, kind, culture);
                return n;
            }
        }
        // Practically unreachable; lengthen the name until unique.
        for k in 0.. {
            self.drawn.clear();
            self.ending = None;
            let n = format!("{} {}", self.candidate(kind, culture), self.word(culture, 1, 1));
            if (k > 200 || ok(&n)) && !self.used.contains(&n) {
                self.note(&n, kind, culture);
                return n;
            }
        }
        unreachable!()
    }

    /// The culture words drawn for name `n` that are in it, with their first four letters.
    fn own_words(&self, n: &str) -> Vec<(String, String)> {
        let low = n.to_lowercase();
        let stem = |w: &str| w[..w.len().min(4)].to_string();
        self.drawn.iter().filter(|w| low.contains(&stem(w))).map(|w| (w.clone(), stem(w))).collect()
    }

    /// Name `n` is not too like the names given before: none of its culture words given out
    /// before, nor its stem (first four letters) twice or its first three letters three times;
    /// a head noun (`site_noun`) no more often than `noun_cap` says; a settlement's ending
    /// ("-heim") on at most ~10% of its culture's, its last two letters on ~15%.
    fn fresh(&self, n: &str, kind: NameKind, c: usize) -> bool {
        let stem3 = |w: &str| w[..w.len().min(3)].to_string();
        if self.own_words(n).iter().any(|(w, s)| self.own.contains(w) || self.stems.get(s).is_some_and(|&k| k >= 2) || (w.len() >= 5 && self.stems3.get(&stem3(w)).is_some_and(|&k| k >= 3))) {
            return false;
        }
        // ("The Wild Wilds".)
        let ws: Vec<String> = words(n).map(|w| w.to_lowercase()).filter(|w| w.len() >= 4).collect();
        if ws.iter().enumerate().any(|(i, a)| ws[i + 1..].iter().any(|b| a[..4] == b[..4])) {
            return false;
        }
        // (What a name tells of, once a world: "of the Moonless Night".)
        if kind != NameKind::Settlement && tail(n).is_some_and(|t| self.seen.contains_key(&t)) {
            return false;
        }
        if kind != NameKind::Settlement {
            let h = site_noun(n);
            if noun_cap(kind, h).is_some_and(|cap| self.heads.get(h).is_some_and(|&k| k >= cap)) {
                return false;
            }
        }
        if kind == NameKind::Settlement {
            let share = |k: u32, p: f64| k >= 2 && (k + 1) as f64 > p * (self.settled[c] + 1) as f64;
            if share(self.ends.get(&(c, ending(n))).copied().unwrap_or(0), 0.15) || self.ending.is_some_and(|e| share(self.endings.get(&(c, e)).copied().unwrap_or(0), 0.1)) {
                return false;
            }
        }
        true
    }

    fn note(&mut self, n: &str, kind: NameKind, c: usize) {
        if let Some(log) = &mut self.log {
            let stems: Vec<String> = self.drawn.iter().map(|w| w[..w.len().min(4)].to_string()).collect();
            log.extend(words(n).filter(|w| stems.iter().any(|s| w.to_lowercase().contains(s.as_str()))));
        }
        for (w, s) in self.own_words(n) {
            *self.stems.entry(s).or_default() += 1;
            *self.stems3.entry(w[..w.len().min(3)].to_string()).or_default() += 1;
            self.own.insert(w);
        }
        if kind != NameKind::Settlement {
            *self.heads.entry(site_noun(n).to_string()).or_default() += 1;
        }
        if let Some(t) = tail(n) {
            *self.seen.entry(t).or_default() += 1;
        }
        for w in words(n) {
            *self.seen.entry(w.to_lowercase()).or_default() += 1;
        }
        if kind == NameKind::Settlement {
            self.settled[c] += 1;
            *self.ends.entry((c, ending(n))).or_default() += 1;
            if let Some(e) = self.ending {
                *self.endings.entry((c, e)).or_default() += 1;
            }
        }
        self.used.insert(n.to_string());
    }

    /// A describing word, the culture's own or a shared one, used at most twice in a world when
    /// it can be.
    fn adj(&mut self, c: usize) -> &'static str {
        let mut a = "";
        for _ in 0..6 {
            a = if self.rng.below(2) == 0 { self.pick(CULTURES[c].adj) } else { self.pick(&ADJ) };
            if self.seen.get(&a.to_lowercase()).is_none_or(|&k| k < 2) {
                break;
            }
        }
        a
    }

    /// One of `xs`, used at most twice in a world when it can be.
    fn rare_pick(&mut self, xs: &[&'static str]) -> &'static str {
        let mut a = "";
        for _ in 0..6 {
            a = self.pick(xs);
            if self.seen.get(&a.to_lowercase()).is_none_or(|&k| k < 2) {
                break;
            }
        }
        a
    }

    fn grim(&mut self, nouns: &[&str]) -> String {
        let n = self.pick(nouns);
        match self.rng.below(3) {
            0 => format!("The {} {n}", self.pick(&GRIM_ADJ)),
            1 => format!("{} {n}", self.pick(&GRIM_POSS)),
            _ => format!("The {n} of {}", self.pick(&GRIM_OF)),
        }
    }

    fn themed(&mut self, theme: &str, plain: &str) -> Option<String> {
        let (_, adjs, nouns) = THEME_WORDS.iter().find(|t| t.0 == theme)?;
        let a = self.pick(adjs);
        let n = if self.rng.below(3) == 0 { plain } else { self.pick(nouns) };
        Some(format!("The {a} {n}"))
    }

    /// A culture word with one of the culture's endings on, sayable as one (`place_fault`);
    /// else a bare culture word.
    fn with_ending(&mut self, c: usize) -> String {
        for _ in 0..8 {
            let end = self.pick(CULTURES[c].endings);
            // (One root and an ending: "Skavholm", never "Skarvadvang".)
            let stem = self.word(c, 1, 1);
            // A vowel meeting a vowel: the stem's gives way ("Corva" + "ona": "Corvona").
            let stem = if end.starts_with(['a', 'e', 'i', 'o', 'u']) { stem.trim_end_matches(['a', 'e', 'i', 'o', 'u', 'y']).to_string() } else { stem };
            if let Some(w) = join(&stem, end, 3)
                && place_fault(&w).is_none()
                && !is_real(&w)
            {
                self.ending = Some(end);
                return w;
            }
        }
        self.word(c, 2, 3)
    }

    fn settlement(&mut self, c: usize) -> String {
        let cu = &CULTURES[c];
        let r = self.rng.next_f64();
        // (Grim compounds are English: the west's and now and then the north's.)
        if r < [0.01, 0.03, 0.0, 0.0, 0.0][c] {
            let pre = self.pick(&GRIM_PRE);
            let suf = self.pick(cu.suf);
            return compound(pre, suf, 4);
        }
        if r < 0.08 {
            let p = self.person(c);
            return match (c, self.rng.below(3)) {
                (0, 0 | 1) | (1, 0) => format!("St. {p}'s"),
                (0 | 1, _) => {
                    let (a, b) = (self.pick(&ROYAL), self.pick(&ROYAL_SUF));
                    format!("{a}{b}")
                }
                (2, _) => {
                    let of = self.pick(&["Porto", "Villa", "Porta", "Rocca", "Torre", "Fonte"]);
                    format!("{of} {p}")
                }
                (3, _) => {
                    let what = self.pick(&["Wells", "Springs", "Gate", "Palms", "Oasis", "Bazaar"]);
                    format!("{p} {what}")
                }
                (_, _) => {
                    let what = self.pick(&["Rest", "Crossing", "Cairn", "Well", "Ford", "Gate", "Market"]);
                    format!("{p}'s {what}")
                }
            };
        }
        if self.chance(cu.english) {
            // (Pieces that run together, no letter doubled where they meet: "Juniperrest", "Griffin Nook".)
            let (mut a, mut b) = (self.pick(cu.pre), self.pick(cu.suf));
            for _ in 0..12 {
                if a.len() + b.len() <= 12 && !a.ends_with(&b[..1]) && join(a, b, 4).is_some() {
                    break;
                }
                (a, b) = (self.pick(cu.pre), self.pick(cu.suf));
            }
            let n = compound(a, b, 4);
            if c == 1 && self.rng.below(20) == 0 {
                return format!("{} {n}", self.pick(&["Great", "Little", "Old", "Long", "Fair"]));
            }
            return n;
        }
        if c == 2 {
            match self.rng.below(20) {
                0 | 1 => {
                    // A one-syllable stem of plain vowels: "Corvamare", not "Ciasamare".
                    for _ in 0..6 {
                        let stem = self.word(c, 1, 1);
                        let stem = stem.trim_end_matches(['a', 'e', 'i', 'o', 'u']);
                        if syllables(stem) == 1 && !stem.contains("ia") && !stem.contains("io") && ban(&format!("{stem}amare")).is_none() {
                            return compound(stem, "amare", 3);
                        }
                    }
                }
                2..=4 => {
                    let of = self.pick(&["Monte", "Castel", "Porto", "Valle", "Ponte", "Borgo", "Rocca", "Campo"]);
                    return format!("{of} {}", self.word(c, 2, 3));
                }
                _ => {}
            }
        }
        let bare = if c >= 2 { 60 } else { 40 };
        if self.rng.below(100) < bare {
            // (Five letters or more: the short ones come round in every world: "Pero", "Cano".)
            let mut w = self.word(c, 2, 3);
            for _ in 0..4 {
                if w.len() >= 5 {
                    break;
                }
                w = self.word(c, 2, 3);
            }
            return w;
        }
        self.with_ending(c)
    }

    fn candidate(&mut self, kind: NameKind, c: usize) -> String {
        use NameKind::*;
        if kind == Settlement {
            return self.settlement(c);
        }
        let eng = self.chance(CULTURES[c].nature);
        let grim = dangerous(kind) && self.chance(match kind {
            Blight | Swamp => 0.4,
            Ruin | Pass | Ashlands => 0.25,
            _ => 0.15,
        });
        let of_y = self.chance(0.14);
        let r = self.rng.below(6);
        // A site with a known theme takes its words, but for a grim name (or half the time in a
        // plain cave): a crystal cave is never "the Sun Hollow".
        if let (Some(t), Cave | Mine | LavaTube | Ruin) = (self.theme, kind)
            && !grim
            && (t != "cave" || self.rng.below(2) == 0)
        {
            let plain = match kind {
                Cave => self.pick(&CAVE_NOUNS),
                Mine => self.pick(&["Mine", "Shaft", "Pits", "Diggings", "Delve"]),
                LavaTube => self.pick(&TUBE_NOUNS),
                _ => self.pick(RUIN_NOUNS[c]),
            };
            if self.chance(0.45) {
                let nouns = THEME_WORDS.iter().find(|x| x.0 == t).map_or(&[][..], |x| x.2);
                return if nouns.is_empty() { self.story(kind, c, plain) } else { let n = self.pick(nouns); self.story(kind, c, n) };
            }
            if let Some(n) = self.themed(t, plain) {
                return n;
            }
        }
        if grim {
            let nouns: &[&str] = match kind {
                Swamp => &["Mire", "Fen", "Marsh", "Bog"],
                Blight => &["Wood", "Weald", "Waste", "Thicket"],
                Ashlands => &["Cinders", "Ashes", "Barrens"],
                Ruin => &["Ruins", "Halls", "Keep", "Stones"],
                Cave => &["Caves", "Hollow", "Pit", "Grotto"],
                Mine => &["Mine", "Delve", "Pit"],
                LavaTube => &["Lava Tubes", "Burrows", "Vents"],
                _ => &["Pass", "Gap", "Notch"],
            };
            return self.grim(nouns);
        }
        if of_y {
            let x = match kind {
                Ocean => Some("The Ocean"),
                Sea => Some("The Sea"),
                Bay => Some("The Bay"),
                Island => Some("The Isle"),
                Range => Some("The Mountains"),
                Lake => Some("The Lake"),
                Forest => Some("The Wood"),
                Plains => Some("The Vale"),
                Desert => Some("The Sands"),
                Tundra => Some("The Barrens"),
                Region => Some("The Land"),
                _ => None,
            };
            if let Some(x) = x {
                return format!("{x} of {}", self.pick(&OF_Y));
            }
        }
        let w = self.word(c, 2, 3);
        let short = self.word(c, 1, 2);
        let adj = self.adj(c);
        // Words for land the culture may not know by its name: a taiga, a jungle or a glacier
        // far from where the word belongs.
        let pines = if c == 0 { "Taiga" } else { ["Pinewood", "Pines", "Firwood"][self.rng.below(3) as usize] };
        let jungle = if matches!(c, 2 | 3) { ["Jungle", "Wilds", "Tangle"][self.rng.below(3) as usize] } else { ["Wilds", "Greenwood", "Thickets"][self.rng.below(3) as usize] };
        let ice = if matches!(c, 0 | 4) { "Glacier" } else { ["Icefield", "Snowfield"][self.rng.below(2) as usize] };
        let plains = match c {
            0 => ["Heath", "Moors", "Plains"][self.rng.below(3) as usize],
            1 => ["Downs", "Vale", "Lea", "Plains"][self.rng.below(4) as usize],
            2 => ["Fields", "Meadows", "Plains"][self.rng.below(3) as usize],
            3 => ["Plain", "Flats", "Reaches"][self.rng.below(3) as usize],
            _ => ["Steppe", "Grasslands", "Plains"][self.rng.below(3) as usize],
        };
        let vast = self.rare_pick(&VAST);
        let desc = self.rare_pick(&CAVE_DESC);
        let ruin = self.pick(RUIN_NOUNS[c]);
        let tower = self.pick(TOWER_NOUNS[c]);
        let camp = self.pick(CAMP_NOUNS[c]);
        let fume = self.rare_pick(&FUME);
        let cone = ["Mountain", "Cone", "Crown", "Throne"][self.rng.below(4) as usize];
        let wood = match c {
            3 => ["Grove", "Palms", "Thickets"][self.rng.below(3) as usize],
            2 => ["Wood", "Grove", "Groves"][self.rng.below(3) as usize],
            _ => "Wood",
        };
        // A site half the time hints at a story ("The Tower of Nine Bells").
        let site_noun = match kind {
            Ruin => Some(ruin),
            Tower => Some(tower),
            Camp => Some(camp),
            Cave => Some(self.pick(&CAVE_NOUNS)),
            Mine => Some(self.pick(&["Mine", "Shaft", "Pits", "Delve"])),
            LavaTube => Some(self.pick(&TUBE_NOUNS)),
            HagHut => Some(self.pick(&HUT_NOUNS)),
            Grove => Some(self.pick(&GROVE_NOUNS)),
            Hideout => Some(self.pick(&HIDEOUT_NOUNS)),
            Tomb => Some(self.pick(&TOMB_NOUNS)),
            Monastery => Some(self.pick(&ABBEY_NOUNS)),
            Hermitage => Some(self.pick(&HERMIT_NOUNS)),
            Castle => Some(self.pick(&CASTLE_NOUNS)),
            _ => None,
        };
        if let Some(n) = site_noun
            && self.chance(0.5)
        {
            return self.story(kind, c, n);
        }
        // An English piece in the culture's flavour, to run together or stand first
        // ("Lanternwood", "Olive Bay"), and whose the land is ("The Giant's Stair").
        let mut pre = self.rare_pick(CULTURES[c].pre);
        while HOMELY.contains(&pre) {
            pre = self.rare_pick(CULTURES[c].pre);
        }
        // (Each owner once a world, while any is left; seafarers' only by the water.)
        let mut whose = self.pick(&LAND_POSS);
        for _ in 0..24 {
            let ashore = !matches!(kind, Sea | Bay | Island);
            let used = self.seen.contains_key(&whose.to_lowercase());
            if !(used || ashore && matches!(whose, "Mariner's" | "Sailor's")) {
                break;
            }
            whose = self.pick(&LAND_POSS);
        }
        if matches!(whose, "Mariner's" | "Sailor's") && !matches!(kind, Sea | Bay | Island) {
            whose = "Giant's";
        }
        match (kind, eng, r) {
            (Continent, _, _) => w,
            (Ocean, false, 0..=3) => format!("The {w} Ocean"),
            (Ocean, false, _) => format!("The {w} Deep"),
            (Ocean, true, 0 | 1) => format!("The {adj} Ocean"),
            (Ocean, true, 2 | 3) => format!("The {vast} Ocean"),
            (Ocean, true, 4) => format!("The {vast} Sea"),
            (Ocean, true, _) => format!("The {vast} Deep"),
            (Sea, false, 0..=3) => format!("The {w} Sea"),
            (Sea, false, _) => format!("The Sea of {w}"),
            (Sea, true, 0 | 1) => format!("The {adj} Sea"),
            (Sea, true, 2) => format!("The {whose} Sea"),
            (Sea, true, 3) => format!("The {}", compound(pre, "tide", 4)),
            (Sea, true, _) => format!("The {vast} Sea"),
            (Bay, false, 0) => format!("The Gulf of {w}"),
            (Bay, false, 1) => format!("The Bay of {w}"),
            (Bay, false, 2) => format!("{w} Sound"),
            (Bay, false, _) => format!("{w} Bay"),
            (Bay, true, 0) => format!("{pre} Cove"),
            (Bay, true, 1) => format!("{whose} Bay"),
            (Bay, true, 2) => format!("The {adj} Sound"),
            (Bay, true, 3) => format!("{pre} Bay"),
            (Bay, true, _) => format!("The {adj} Bay"),
            (Island, false, 0 | 1) => format!("The Isle of {w}"),
            (Island, false, _) => w,
            (Island, true, 0 | 1) if c == 0 => compound(pre, "holm", 4),
            (Island, true, 0) => format!("{whose} Isle"),
            (Island, true, 1) => format!("{whose} Rest"),
            (Island, true, 2 | 3) => format!("{pre} Isle"),
            (Island, true, _) => format!("The {adj} Isle"),
            (Range, false, 0..=2) => format!("The {w} Mountains"),
            (Range, false, 3) => format!("The {w} Heights"),
            (Range, false, _) => format!("The {w} Range"),
            (Range, true, 0 | 1) => {
                let n = self.pick(&RANGE_NOUN);
                format!("The {} Mountains", compound(pre, n, 4))
            }
            (Range, true, 2) => {
                let n = self.pick(&["Stair", "Spine", "Crown", "Wall", "Shoulders", "Teeth"]);
                format!("The {whose} {n}")
            }
            (Range, true, 3) => format!("The {adj} Peaks"),
            (Range, true, 4) => format!("The {adj} Heights"),
            (Range, true, _) => format!("The {adj} Mountains"),
            (Peak, false, 0..=3) => format!("Mount {w}"),
            (Peak, false, _) => format!("{w} Peak"),
            (Peak, true, 0 | 1) => {
                let n = self.pick(&["Seat", "Crown", "Tooth", "Horn", "Needle", "Finger"]);
                format!("The {whose} {n}")
            }
            (Peak, true, 2) => format!("{pre} Peak"),
            (Peak, true, 3) => compound(pre, "horn", 4),
            (Peak, true, _) => {
                let n = self.pick(&["Tooth", "Horn", "Spire", "Needle", "Pinnacle", "Crown"]);
                format!("The {adj} {n}")
            }
            (Pass, false, 0..=3) => format!("{short} Pass"),
            (Pass, false, _) => format!("The Pass of {short}"),
            (Pass, true, 0 | 1) => format!("{pre} Pass"),
            (Pass, true, 2 | 3) => {
                let n = self.pick(&["Gate", "Door", "Stair", "Gap"]);
                format!("The {whose} {n}")
            }
            (Pass, true, _) => format!("The {adj} Gap"),
            (Volcano, false, _) => format!("Mount {w}"),
            (Volcano, true, 0) => format!("The {adj} Cauldron"),
            (Volcano, true, 1) => format!("The {whose} Forge"),
            (Volcano, true, 2) => format!("Mount {w}"),
            (Volcano, true, _) => format!("The {fume} {cone}"),
            (Lake, false, 0..=3) => format!("Lake {w}"),
            (Lake, false, _) => format!("{w} Mere"),
            (Lake, true, 0 | 1) => format!("The {}", compound(pre, "water", 4)),
            (Lake, true, 2) => compound(pre, "mere", 4),
            (Lake, true, 3) => format!("The {whose} Mirror"),
            (Lake, true, 4) => format!("{pre} Lake"),
            (Lake, true, _) => format!("The {adj} Lake"),
            (SaltLake, false, _) => format!("The {w} Salt Lake"),
            (SaltLake, true, _) => format!("The {adj} Salt Lake"),
            (SaltFlat, false, _) => format!("The {w} Salt Flats"),
            (SaltFlat, true, _) => format!("The {adj} Flats"),
            (River, false, 0 | 1) => format!("The River {w}"),
            (River, false, _) => format!("The {w} River"),
            (River, true, 0..=3) => {
                let n = self.pick(if c == 0 { &["run", "beck", "rush", "flow"] } else { &["run", "water", "brook", "flow"] });
                format!("The {}", compound(pre, n, 4))
            }
            (River, true, _) => format!("The {adj} River"),
            (Waterfall, false, _) => format!("{short} Falls"),
            (Waterfall, true, 0 | 1) => {
                let n = self.pick(&["Veil", "Tears", "Leap", "Curtain"]);
                format!("The {whose} {n}")
            }
            (Waterfall, true, 2) => format!("{pre} Falls"),
            (Waterfall, true, _) => format!("The {adj} Falls"),
            (Forest, false, 0 | 1) => format!("{w} Forest"),
            (Forest, false, 2) => format!("The Forest of {w}"),
            (Forest, false, _) => format!("The {w} {wood}"),
            (Forest, true, 0..=2) => format!("The {}", compound(pre, "wood", 4)),
            (Forest, true, 3) if c == 1 => format!("The {adj} Weald"),
            (Forest, true, _) => format!("The {adj} {wood}"),
            (Jungle, false, _) => format!("The {w} {jungle}"),
            (Jungle, true, 0) => format!("The {adj} Wilds"),
            (Jungle, true, 1 | 2) => format!("The {}", compound(pre, "vine", 4)),
            (Jungle, true, _) => format!("The {adj} {jungle}"),
            (Taiga, false, 0..=2) => format!("The {w} Pinewood"),
            (Taiga, false, _) => format!("The {w} {pines}"),
            (Taiga, true, 0 | 1) => format!("The {}", compound(pre, "pine", 4)),
            (Taiga, true, 2 | 3) => format!("The {adj} {pines}"),
            (Taiga, true, _) => format!("The {adj} Pines"),
            (Desert, false, 0..=2) => format!("The {w} Desert"),
            (Desert, false, _) => format!("The Sands of {w}"),
            (Desert, true, 0 | 1) => format!("The {adj} Sands"),
            (Desert, true, 2) => format!("The {pre} Dunes"),
            (Desert, true, 3) => format!("The {} Furnace", self.pick(&["Giant's", "Dragon's", "Titan's", "Wyrm's", "Widow's", "Phoenix's"])),
            (Desert, true, _) => format!("The {adj} Waste"),
            (Swamp, false, 0..=2) => format!("The {w} Marsh"),
            (Swamp, false, _) => format!("{w} Bog"),
            (Swamp, true, 0..=2) => format!("The {}", compound(pre, "fen", 4)),
            (Swamp, true, 3) => format!("The {}", compound(pre, "mire", 4)),
            (Swamp, true, _) => format!("The {adj} Marsh"),
            (Plains, false, _) => format!("The {w} {plains}"),
            (Plains, true, 0) => format!("The {whose} Downs"),
            (Plains, true, 1) => format!("The {}", compound(pre, "mead", 4)),
            (Plains, true, 2) => format!("The {adj} Reach"),
            (Plains, true, _) => format!("The {adj} {plains}"),
            (Tundra, false, _) => format!("The {w} Barrens"),
            (Tundra, true, 0 | 1) => format!("The {adj} Expanse"),
            (Tundra, true, _) => format!("The {adj} Barrens"),
            (Glacier, false, _) => format!("The {w} {ice}"),
            (Glacier, true, 0 | 1) => format!("The {whose} Shroud"),
            (Glacier, true, _) => format!("The {adj} {ice}"),
            (Blight, _, 0 | 1) => format!("The Blighted Wood of {w}"),
            (Blight, _, 2 | 3) => format!("The {adj} Blight"),
            (Blight, _, _) => format!("The Withered {}", ["Wood", "Weald", "Grove", "Orchard"][self.rng.below(4) as usize]),
            (Ashlands, false, _) => format!("The {w} Ashlands"),
            (Ashlands, true, _) => format!("The {adj} Ashfields"),
            (Region, _, 0..=2) => format!("The {w} Lands"),
            (Region, _, _) => w,
            (Settlement, _, _) => unreachable!(),
            // Sites, plainly: what they are, whose, or a describing word.
            (Ruin, _, 0) => format!("The Ruins of {w}"),
            (Ruin, _, 1) => format!("{w} Ruins"),
            (Ruin, _, 2 | 3) => format!("{w} {ruin}"),
            (Ruin, _, _) => {
                let a = self.pick(&["Fallen", "Broken", "Forgotten", "Roofless", "Overgrown", "Silent", "Sunken", "Burned"]);
                format!("The {a} {ruin}")
            }
            (Tower, _, 0 | 1) => format!("{w} {tower}"),
            (Tower, _, 2) => format!("The {tower} of {w}"),
            (Tower, _, _) => format!("The {adj} {tower}"),
            (Camp, _, 0..=2) => format!("{short} {camp}"),
            (Camp, _, 3 | 4) => format!("{pre} {camp}"),
            (Camp, _, _) => format!("The {adj} {camp}"),
            (Cave, _, 0 | 1) => format!("{w} Caves"),
            (Cave, _, 2) => format!("The Caves of {w}"),
            (Cave, _, _) => format!("The {desc} {}", self.pick(&CAVE_NOUNS)),
            (Mine, _, 0..=2) => format!("{w} Mine"),
            (Mine, _, _) => format!("The {adj} {}", self.pick(&["Mine", "Delve", "Pits"])),
            (LavaTube, _, 0..=2) => format!("The {short} {}", self.pick(&TUBE_NOUNS)),
            (LavaTube, _, _) => format!("The {adj} Lava Tubes"),
            (HagHut, _, 0 | 1) => format!("Mother {short}'s {}", self.pick(&HUT_NOUNS)),
            (HagHut, _, 2) => format!("Granny {short}'s {}", self.pick(&HUT_NOUNS)),
            (HagHut, _, 3) => format!("The {}'s {}", self.pick(&HAG_NAMES), self.pick(&HUT_NOUNS)),
            (HagHut, _, _) => format!("The {} {}", self.pick(&HUT_ADJ), self.pick(&HUT_NOUNS)),
            (Grove, _, 0) => format!("The Grove of {short}"),
            (Grove, _, 1 | 2) => format!("{short} {}", self.pick(&GROVE_NOUNS)),
            (Grove, _, _) => format!("The {} {}", self.pick(&GROVE_ADJ), self.pick(&GROVE_NOUNS)),
            (Hideout, _, 0 | 1) => format!("{short}'s {}", self.pick(&HIDEOUT_NOUNS)),
            (Hideout, _, _) => format!("The {} {}", self.pick(&HIDEOUT_ADJ), self.pick(&HIDEOUT_NOUNS)),
            (Tomb, _, 0) => format!("The Tomb of {short}"),
            (Tomb, _, 1 | 2) => format!("{short} {}", self.pick(&TOMB_NOUNS)),
            (Tomb, _, _) => format!("The {} {}", self.pick(&TOMB_ADJ), self.pick(&TOMB_NOUNS)),
            (Monastery, _, 0 | 1) => format!("{w} {}", self.pick(&ABBEY_NOUNS)),
            (Monastery, _, 2) => format!("The {} of {w}", self.pick(&ABBEY_NOUNS)),
            (Monastery, _, _) => format!("The {} {}", self.pick(&ABBEY_ADJ), self.pick(&ABBEY_NOUNS)),
            (Hermitage, _, 0 | 1) => format!("{short}'s {}", self.pick(&HERMIT_NOUNS)),
            (Hermitage, _, _) => format!("The {} {}", self.pick(&HERMIT_ADJ), self.pick(&HERMIT_NOUNS)),
            (Castle, _, 0) => format!("Castle {w}"),
            (Castle, _, 1..=3) => format!("{w} {}", self.pick(&CASTLE_NOUNS)),
            (Castle, _, _) => format!("The {} {}", self.pick(&CASTLE_ADJ), self.pick(&CASTLE_NOUNS)),
        }
    }

    /// A site's name that hints at a story: what it is known for ("The Tower of Nine Bells"),
    /// whose it was ("The Blind King's Keep", "Widow Maelin's Tower") or what it does ("The Mine
    /// That Sang").
    fn story(&mut self, kind: NameKind, c: usize, noun: &str) -> String {
        use NameKind::*;
        let does: &[&'static str] = match kind {
            Cave => &["Breathes", "Whispers", "Swallowed the Moon", "Never Sleeps", "Sings"],
            Mine => &["Sang", "Never Sleeps", "Went Too Deep", "Bled", "Swallowed Its Miners"],
            Tower => &["Leans", "Burned Twice", "Has No Door", "Watches", "Casts No Shadow"],
            Ruin => &["Burned Twice", "Remembers", "No Map Shows", "Fell in a Night"],
            _ => &[],
        };
        let plural = noun.ends_with('s');
        match self.rng.below(10) {
            0 if !does.is_empty() && !plural => format!("The {noun} That {}", self.pick(does)),
            // (A camp is somebody's, not "of the Seven Sisters".)
            0..=3 if kind != Camp => format!("The {noun} of {}", self.pick(&STORY_OF)),
            0..=6 => {
                // (Each owner twice a world at most, when it can be: counted by its last word.)
                let mut who = self.pick(&STORY_POSS);
                for _ in 0..8 {
                    if words(who).last().is_none_or(|w| self.seen.get(&w.to_lowercase()).is_none_or(|&k| k < 2)) {
                        break;
                    }
                    who = self.pick(&STORY_POSS);
                }
                format!("{who} {noun}")
            }
            _ => {
                let p = self.person(c);
                format!("{} {p}'s {noun}", self.pick(&EPITHET))
            }
        }
    }
}

/// What follows a name's " of ", as `Namer::seen` keeps it.
fn tail(n: &str) -> Option<String> {
    n.split_once(" of ").map(|(_, t)| format!("of {}", t.to_lowercase()))
}

/// A name's last two letters (its ending's family: "-an", "-ai").
fn ending(n: &str) -> [u8; 2] {
    let b = letters(n);
    match b.len() {
        0 => [0, 0],
        1 => [0, b[0]],
        k => [b[k - 2], b[k - 1]],
    }
}

fn capitalize(s: &str) -> String {
    let mut c = s.chars();
    match c.next() {
        Some(f) => f.to_uppercase().collect::<String>() + c.as_str(),
        None => String::new(),
    }
}
