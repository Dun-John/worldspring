//! WASM bindings used by the browser workers. Thin by design: all logic lives in `worldgen`
//! so the native build (tests, `mapd`) runs exactly the same code.

use wasm_bindgen::prelude::*;
use worldgen::World;
use worldgen::core::{hash::fnv64, tile::TileKey};
use worldgen::lod::terrain_refine::terrain_tile;
use worldgen::payload::pack_terrain;
use worldgen::world::FollowCrossing;
use worldgen::pipeline::{JobKey, deps};
use worldgen::t0::T0;

#[wasm_bindgen]
pub struct Ctx {
    world: World,
    t0: Option<T0>,
    /// The world as given (an executor for a check needing terrain squares reads its own copy).
    json: String,
}

impl Ctx {
    /// Runs `f` on the T0 made in this context, or gives `none` (the JSON each caller answers with before T0).
    fn with_t0(&self, none: &str, f: impl FnOnce(&T0) -> String) -> String {
        match &self.t0 {
            Some(t0) => f(t0),
            None => none.into(),
        }
    }

    fn loaded(&self) -> Result<&T0, JsError> {
        self.t0.as_ref().ok_or_else(|| JsError::new("T0 not loaded"))
    }
}

impl Ctx {
    /// The edits changed: created sites (from `old`) and the towns' signatures applied again, and the layouts they
    /// change forgotten.
    fn edits_applied(&mut self, old: &[worldgen::world::Created]) {
        let Some(t0) = &mut self.t0 else { return };
        if t0.apply_edits(&self.world) {
            worldgen::town::forget_from(0);
        }
        worldgen::town::forget_created(old, &self.world.file.edits.created, t0.settlements.len() + t0.base_pois);
    }
}

#[wasm_bindgen]
impl Ctx {
    #[wasm_bindgen(constructor)]
    pub fn new(world_json: &str) -> Result<Ctx, JsError> {
        let world = World::from_json(world_json).map_err(|e| JsError::new(&e))?;
        // (A new world: the names of the last one's places are not its own.)
        worldgen::agent::set_place_names("[]");
        Ok(Ctx { world, t0: None, json: world_json.to_string() })
    }

    /// World geometry (map size, levels, tile layout) as JSON.
    pub fn geom_json(&self) -> String {
        let mut v = serde_json_value(&self.world.geom);
        v.push_str(&format!(
            ",\"sea_level_ft\":{},\"world_hash\":\"{:016x}\"}}",
            self.world.params().sea_level_ft,
            self.world.hash
        ));
        v
    }

    /// Generate T0 and keep it; returns the serialized blob for other workers.
    /// `progress(stage, fraction)` is called as generation advances.
    pub fn gen_t0(&mut self, progress: &js_sys::Function) -> Vec<u8> {
        let mut report = |stage: &str, f: f64| {
            let _ = progress.call2(&JsValue::NULL, &JsValue::from_str(stage), &JsValue::from_f64(f));
        };
        let mut t0 = T0::generate_with_progress(&self.world, &mut report);
        let bytes = t0.to_bytes();
        t0.apply_edits(&self.world);
        self.t0 = Some(t0);
        bytes
    }

    /// Named features and river polylines (JSON) from the T0 generated in this context, with the
    /// layout index of the first created site (`first_created`) and what each layout is drawn
    /// from (`layout_ids`: `town::layout_identity` folded to 32 bits, by layout index), so the app
    /// can tell which places a remade world lays out the same; and the settlements added from
    /// Edit › Places (`added`: `[layout, stroke]`, the stroke of the pin each stands for).
    pub fn overlay_json(&self) -> String {
        self.with_t0("{}", |t0| {
            let mut o = t0.overlay_json();
            // (Towns laid out by hand labelled by the people their homes house: `agent::hand_sizes`.)
            let sized = worldgen::agent::hand_sizes(&self.world, t0);
            if !sized.is_empty()
                && let Ok(mut v) = serde_json::from_str::<serde_json::Value>(&o)
                && let Some(fs) = v.get_mut("features").and_then(|f| f.as_array_mut())
            {
                for (id, kind, extent, people) in sized {
                    if let Some(f) = fs.iter_mut().find(|f| f["id"] == id.as_str()) {
                        let was = f["kind"].as_str().unwrap_or("").to_string();
                        f["detail"] = serde_json::json!(worldgen::agent::resized_detail(f["detail"].as_str().unwrap_or(""), &was, kind, people));
                        f["kind"] = serde_json::json!(kind);
                        f["extent_ft"] = serde_json::json!(extent);
                    }
                }
                o = v.to_string();
            }
            let ids: Vec<String> = (0..worldgen::town::layout_count(t0)).map(|li| worldgen::town::layout_identity(t0, li)).map(|h| ((h ^ h >> 32) as u32).to_string()).collect();
            let strokes = &self.world.file.sketch.strokes;
            let added: Vec<String> = t0.settlements.iter().enumerate().filter_map(|(li, s)| s.pin.filter(|&k| strokes.get(k as usize).is_some_and(|st| st.added)).map(|k| format!("[{li},{k}]"))).collect();
            match o.strip_suffix('}') {
                Some(head) => format!("{head},\"first_created\":{},\"layout_ids\":[{}],\"added\":[{}]}}", self.first_created(), ids.join(","), added.join(",")),
                None => o,
            }
        })
    }

    /// The overlay's settlements and sites (`[{id, kind, name}]`, overlay order) for a worker that
    /// loaded T0 without the overlay, so its answers name places as the native ones do
    /// (`agent::set_place_names`). Renames come with the edits.
    pub fn set_place_names(&mut self, json: &str) {
        worldgen::agent::set_place_names(json);
    }

    /// The layout index of the first created site (`Edits.created[0]`): the settlements, then the
    /// world's own sites (the sketch's among them), then the created ones.
    pub fn first_created(&self) -> u32 {
        self.t0.as_ref().map_or(0, |t0| (t0.settlements.len() + t0.base_pois) as u32)
    }

    pub fn load_t0(&mut self, bytes: &[u8]) -> Result<(), JsError> {
        let mut t0 = T0::from_bytes(bytes).map_err(|e| JsError::new(&e))?;
        t0.apply_edits(&self.world);
        self.t0 = Some(t0);
        Ok(())
    }

    /// Replace the world file's edits (live, from the app or an agent through `mapd`): created
    /// sites are re-applied and the cached layouts of those that changed forgotten; the rest
    /// needs nothing here.
    pub fn set_edits(&mut self, edits_json: &str) -> Result<(), JsError> {
        let edits: worldgen::world::Edits = serde_json::from_str(edits_json).map_err(|e| JsError::new(&e.to_string()))?;
        let old = std::mem::replace(&mut self.world.file.edits, edits).created;
        self.edits_applied(&old);
        Ok(())
    }

    /// Replace only the edits fields given (a JSON object of whole fields): a big world's live
    /// edits arrive field by field. Created sites are re-applied only when they are among them.
    pub fn set_edit_fields(&mut self, fields_json: &str) -> Result<(), JsError> {
        let known = self.world.file.edits.signatures.clone();
        let old = self.world.file.edits.set_fields(fields_json).map_err(|e| JsError::new(&e))?;
        if old.is_some() || known != self.world.file.edits.signatures {
            let old = old.unwrap_or_else(|| self.world.file.edits.created.clone());
            self.edits_applied(&old);
        }
        Ok(())
    }

    /// Change some entries of keyed edits fields (`Edits::patch_fields`): never created sites, so
    /// nothing else needs doing here but for the towns' signatures (their rock and terraces are the land's).
    pub fn patch_edits(&mut self, patch_json: &str) -> Result<(), JsError> {
        let known = self.world.file.edits.signatures.clone();
        self.world.file.edits.patch_fields(patch_json).map_err(|e| JsError::new(&e))?;
        if known != self.world.file.edits.signatures {
            let created = self.world.file.edits.created.clone();
            self.edits_applied(&created);
        }
        Ok(())
    }

    /// Dependencies of an encoded job, flattened as 4 u32 per dependency.
    pub fn deps(&self, kind: u32, layer_level: u32, x: u32, y: u32) -> Vec<u32> {
        match JobKey::decode([kind, layer_level, x, y]) {
            Some(job) => deps(&self.world, &job).iter().flat_map(|d| d.encode()).collect(),
            None => vec![],
        }
    }

    /// Generate the battlemap chunk for a finest-level tile; `parent` is the parent terrain
    /// tile's padded heights.
    pub fn gen_battlemap(&self, level: u8, x: u32, y: u32, parent: Vec<f32>) -> Result<Vec<u8>, JsError> {
        let t0 = self.loaded()?;
        let key = TileKey::surface(level, x, y);
        let tile = terrain_tile(&self.world, t0, &key, Some(&parent));
        let chunk = worldgen::battlemap::generate(&self.world, t0, &key, &tile);
        Ok(worldgen::battlemap::pack(&self.world, &chunk))
    }

    /// What is at a world position: a building or a settlement (JSON, or `null`).
    pub fn query_json(&self, x: f64, y: f64) -> String {
        self.with_t0("null", |t0| worldgen::gazetteer::query_json(&self.world, t0, x, y))
    }

    /// The climate at a world position, for the map's weather (`gazetteer::climate_json`; `null` before T0).
    pub fn climate_json(&self, x: f64, y: f64) -> String {
        self.with_t0("null", |t0| worldgen::gazetteer::climate_json(&self.world, t0, x, y))
    }

    /// Everything within `radius_ft` of a world position, topmost first (`pick::Thing`s as a JSON
    /// array; empty before T0).
    pub fn pick_json(&self, x: f64, y: f64, radius_ft: f64) -> String {
        self.with_t0("[]", |t0| worldgen::pick::pick_json(&self.world, t0, x, y, radius_ft))
    }

    /// Districts and named buildings matching a search string (JSON array); `rect`
    /// (x0, y0, x1, y1 in ft) limits the search to that area.
    pub fn search_json(&self, q: &str, rect: Option<Vec<f64>>) -> String {
        let rect = rect.filter(|r| r.len() == 4).map(|r| [r[0], r[1], r[2], r[3]]);
        self.with_t0("[]", |t0| worldgen::gazetteer::search_json(&self.world, t0, q, rect))
    }

    /// Underground sites matching a query (`undersearch::search_json`): `filters` is JSON
    /// `{kinds, levels_min, levels_max, sizes, rect, near, radius_ft, hidden, limit}` (any left
    /// out); `{items, found, truncated}`, `{error}` for a bad filter, `null` before T0.
    pub fn under_search_json(&self, q: &str, filters: &str) -> String {
        self.with_t0("null", |t0| worldgen::undersearch::search_json(&self.world, t0, q, filters))
    }

    /// An interior by id (`b:<settlement>:<building>` or `t:<settlement>:<tower>`), JSON or
    /// `null` for what can't be entered.
    pub fn interior_json(&self, id: &str) -> String {
        self.with_t0("null", |t0| worldgen::interior::interior_json(&self.world, t0, id))
    }

    /// An underground site as a design, for the designer: `design` (JSON) or the site's own,
    /// changed by `action` (doors where needed, a room furnished, back to the generated site),
    /// with what it builds and its problems (`under::design::design_json`).
    pub fn design_json(&self, id: &str, design: Option<String>, action: Option<String>) -> String {
        self.with_t0(r#"{"error":"the world is still being made"}"#, |t0| worldgen::under::design::design_json(&self.world, t0, id, design.as_deref(), action.as_deref()))
    }

    /// The sewer pocket of a section `w:<layout>:<sx>:<sy>` for the edit card: kind, deep, floors, theme, hidden,
    /// source, problems, its box in feet, and the options (`under::pockets::pocket_info_json`). `{error}` otherwise.
    pub fn pocket_json(&self, id: &str) -> String {
        self.with_t0(r#"{"error":"the world is still being made"}"#, |t0| worldgen::under::pockets::pocket_info_json(&self.world, t0, id))
    }

    /// A place by id (any feature, building, district or site): `{id, name, x, y}` or `null`.
    pub fn place_json(&self, id: &str) -> String {
        let p = self.t0.as_ref().and_then(|t0| worldgen::agent::place(&self.world, t0, id));
        p.map(|v| v.to_string()).unwrap_or_else(|| "null".into())
    }

    /// What can be renamed in a layout (`scope` its index: districts, businesses, towers, sites
    /// underground) or in a building or site (`scope` its id: levels and rooms), JSON array.
    pub fn names_json(&self, scope: &str) -> String {
        self.with_t0("[]", |t0| worldgen::agent::names_json(&self.world, t0, scope))
    }

    /// The roads someone named and the crossings put down by hand, for the map's labels, search
    /// and the gazetteer (`roadids::named_json`), JSON; `null` before T0.
    pub fn named_json(&self) -> String {
        self.with_t0("null", |t0| worldgen::roadids::named_json(&self.world, t0).to_string())
    }

    /// The sites standing in settlements and the drawn things part of towns (`agent::parents_json`):
    /// `{n, base, pairs, owners, pushed, sizes}`, or `null` before T0.
    pub fn parents_json(&self) -> String {
        self.with_t0("null", |t0| worldgen::agent::parents_json(&self.world, t0))
    }

    /// (Roadmap 6 R5) Roads, streets and paths taken off the map or brought back
    /// (`roadcut::cut`), without changing the edits. `input`: `{ids: [..], restore?: bool, dry?:
    /// bool}`. Gives `roadcut::CutOut`: `{removed_roads: [..] | null (unchanged), paths: [rw ids to
    /// delete], towns: {key: TownEdit | null}, rects, all_rects, done, also, refused: [{id, why}]}`
    /// (`dry`: only `rects`/`all_rects`/`done`, for ids whatever their state); or `{error}`.
    pub fn road_cut_json(&self, input: &str) -> String {
        #[derive(serde::Deserialize)]
        struct Input {
            ids: Vec<String>,
            #[serde(default)]
            restore: bool,
            #[serde(default)]
            dry: bool,
        }
        self.with_t0("null", |t0| {
            let Ok(i) = serde_json::from_str::<Input>(input) else { return r#"{"error":"bad input: {ids, restore?, dry?}"}"#.into() };
            worldgen::roadcut::cut_json(&self.world, t0, &i.ids, i.restore, i.dry).to_string()
        })
    }

    /// (Roadmap 6 R6) Fences and hedges changed (`fencecut::change`), without changing the edits.
    /// `input`: `{ids?: [..], op: remove|restore|kind|gate|draw|gap, kind?, at?: [x, y] | [[x, y],
    /// ..], fence?: Fence, gap?: FenceGap | [FenceGap, ..], dry?: bool}` (`draw` without ids: a new
    /// `f:`; with one `f:` id: that one replaced; `gap`: new `fg:` ids, in `done`). Gives `fencecut::ChangeOut`: `{fences: {id: Fence | null},
    /// fence_gaps: {id: FenceGap | null}, towns: {key: TownEdit | null}, rects, site_rects, done,
    /// refused: [{id, why}]}` (`dry`: only `rects`/`site_rects`/`done`); or `{error}`.
    pub fn fence_change_json(&self, input: &str) -> String {
        self.with_t0("null", |t0| {
            let Ok(v) = serde_json::from_str::<serde_json::Value>(input) else { return r#"{"error":"bad input: {ids?, op, kind?, at?, fence?, gap?, dry?}"}"#.into() };
            let ids: Vec<String> = match &v["ids"] {
                serde_json::Value::Null => Vec::new(),
                x => match serde_json::from_value(x.clone()) {
                    Ok(ids) => ids,
                    Err(_) => return r#"{"error":"ids: a list of strings"}"#.into(),
                },
            };
            match worldgen::fencecut::Op::parse(&v) {
                Ok(op) => worldgen::fencecut::change_json(&self.world, t0, &ids, &op, v["dry"].as_bool().unwrap_or(false)).to_string(),
                Err(e) => serde_json::json!({ "error": e }).to_string(),
            }
        })
    }

    /// (Roadmap 6 R6) Every fence and hedge within `r` ft (at most 2,000) of (`x`, `y`)
    /// (`fencecut::near`): `[{id, kind, length_ft, ends | pts, town?, gone?, gates?, ..}]`.
    pub fn fences_near_json(&self, x: f64, y: f64, r: f64, limit: u32) -> String {
        self.with_t0("[]", |t0| serde_json::Value::Array(worldgen::fencecut::near(&self.world, t0, [x, y], r, limit.max(1) as usize)).to_string())
    }

    /// (Roadmap 6 R6) The towns whose fences are changed by hand, for the Gazetteer
    /// (`fencecut::changed`): `[{town, name, ids, found}]`.
    pub fn changed_fences_json(&self) -> String {
        self.with_t0("[]", |t0| worldgen::fencecut::changed_json(&self.world, t0).to_string())
    }

    /// (Roadmap 6 R5) The overlay's `bridges` without the stretches removed by hand (`[[x, y, dx, dy,
    /// class, kind, width], ..]`), for the app once `Edits.removed_roads` changes.
    pub fn bridge_marks_json(&self) -> String {
        self.with_t0("[]", |t0| {
            let marks = t0.bridge_marks_but(t0.gone_roads(&self.world).as_ref());
            serde_json::to_string(&marks.iter().map(|b| [b[0].round(), b[1].round(), (b[2] * 100.0).round() / 100.0, (b[3] * 100.0).round() / 100.0, b[4], b[5], b[6].round()]).collect::<Vec<_>>()).unwrap_or_else(|_| "[]".into())
        })
    }

    /// (Roadmap 6 R5) Everything removed by hand, for the Gazetteer (`roadcut::removed`): `[{id,
    /// name, what, at, found}]`.
    pub fn removed_roads_json(&self) -> String {
        self.with_t0("[]", |t0| worldgen::roadcut::removed_json(&self.world, t0).to_string())
    }

    /// Town layout `town`'s members changed by hand (`town::members::change`), without changing
    /// the edits: `add` and `remove` JSON arrays of ids (`c:<n>`, `b:<layout>:<id>`). Gives
    /// `{members, created, refused, report}`: the `Edits.members` entries to set (an empty one,
    /// `{}`, taken away), the created entries to append (a place), the ids not changed
    /// (`[{id, why}]`) and what it did; or `{error}`.
    pub fn members_json(&self, town: u32, add: &str, remove: &str) -> String {
        self.with_t0("null", |t0| {
            let ids = |s: &str| serde_json::from_str::<Vec<String>>(s).unwrap_or_default();
            match worldgen::town::members::change(&self.world, t0, town as usize, &ids(add), &ids(remove)) {
                Ok(c) => serde_json::json!({
                    "members": c.members,
                    "created": c.created,
                    "refused": c.refused.iter().map(|(id, why)| serde_json::json!({ "id": id, "why": why })).collect::<Vec<_>>(),
                    "report": c.report,
                })
                .to_string(),
                Err(e) => serde_json::json!({ "error": e }).to_string(),
            }
        })
    }

    /// Where each of the things `ids` (JSON array of `c:<n>` / `b:<layout>:<id>`) could join: `{id:
    /// {towns: [[layout, gap_ft]], push: null | why not}}`, the towns within `within` ft nearest
    /// first (`town::members::join_reach`).
    pub fn reach_json(&self, ids: &str, within: f64) -> String {
        self.with_t0("null", |t0| {
            let ids = serde_json::from_str::<Vec<String>>(ids).unwrap_or_default();
            let m: serde_json::Map<String, serde_json::Value> = ids
                .into_iter()
                .map(|id| {
                    let (towns, push) = worldgen::town::members::join_reach(&self.world, t0, &id, within);
                    (id, serde_json::json!({ "towns": towns, "push": push }))
                })
                .collect();
            serde_json::Value::Object(m).to_string()
        })
    }

    /// Where a site of `kind` (over `under`, if given) can be created near (x, y), with a name
    /// for it: `{x, y, name}` or `{error}` (`agent::creation_spot`). `inside`: in a building there.
    pub fn creation_spot_json(&self, kind: &str, under: Option<String>, id: &str, x: f64, y: f64, inside: bool) -> String {
        self.with_t0("null", |t0| worldgen::agent::creation_spot_json(&self.world, t0, kind, under.as_deref(), id, [x, y], inside))
    }

    /// Why building `id`'s hand design has no room for one more way down, a JSON string, or `null`
    /// (`interior::design::room_for_way_down`).
    pub fn way_room_json(&self, id: &str) -> String {
        self.with_t0("null", |t0| serde_json::json!(worldgen::interior::design::room_for_way_down(&self.world, t0, id).err()).to_string())
    }

    /// Whether a building drawn by hand (footprint `[[x, y], …]` JSON, ft) can stand there, its
    /// point and a name for it: `{x, y, name}` or `{error}` (`agent::building_spot`; `id`: its
    /// created id, so reshaping one skips itself).
    pub fn building_spot_json(&self, poly: &str, func: Option<String>, id: &str) -> String {
        let Ok(poly) = serde_json::from_str::<Vec<[f64; 2]>>(poly) else { return r#"{"error":"bad footprint"}"#.into() };
        self.with_t0("null", |t0| worldgen::agent::building_spot_json(&self.world, t0, &poly, func.as_deref(), id))
    }

    /// Shop lots for a crossing (`{crossing, rows?: {depth, frontage, lane?}}` JSON) as `wharf::shop_lots` lays them:
    /// `{lots: [{poly, func}]}` or `{error}`; with `follow: {id, old, created}` the shops on crossing `id` laid out again
    /// as `Edits::follow_crossing` does: `{created}` (the whole list).
    pub fn bridge_lots_json(&self, input: &str) -> String {
        use worldgen::wharf;
        #[derive(serde::Deserialize)]
        struct Rows {
            depth: f64,
            frontage: f64,
            lane: Option<f64>,
            /// `lane` is exactly as asked (else the least; the bridge's width may leave more).
            #[serde(default)]
            exact: bool,
            #[serde(default)]
            vary: bool,
            /// The bridge's id (its hash for varied shops).
            #[serde(default)]
            id: String,
        }
        #[derive(serde::Deserialize)]
        struct Follow {
            id: String,
            old: Option<worldgen::world::Crossing>,
            created: Vec<worldgen::world::Created>,
        }
        #[derive(serde::Deserialize)]
        struct Input {
            crossing: worldgen::world::Crossing,
            rows: Option<Rows>,
            follow: Option<Follow>,
        }
        let Ok(i) = serde_json::from_str::<Input>(input) else { return r#"{"error":"bad crossing"}"#.into() };
        let (mw, mh) = (self.world.geom.map_w_ft, self.world.geom.map_h_ft);
        if let Some(p) = i.crossing.problem(mw, mh) {
            return serde_json::json!({ "error": p }).to_string();
        }
        // (Shops only on a bridge over water.)
        if let Some(p) = self.t0.as_ref().and_then(|t0| wharf::shops_problem(t0, &i.crossing)) {
            return serde_json::json!({ "error": p }).to_string();
        }
        if let Some(f) = i.follow {
            let mut e = worldgen::world::Edits::default();
            e.created = f.created;
            e.crossings.insert(f.id.clone(), i.crossing);
            e.follow_crossing(&f.id, f.old.as_ref());
            return serde_json::json!({ "created": e.created }).to_string();
        }
        let r = i.rows.map_or_else(wharf::Rows::standard, |r| wharf::Rows { depth: r.depth, frontage: r.frontage, lane: r.lane.unwrap_or(wharf::SHOP_LANE_FT), lane_given: r.lane.is_some() && r.exact, vary: r.vary, key: wharf::key_of(&r.id) });
        match wharf::shop_lots(&i.crossing, r) {
            Ok(l) => serde_json::json!({ "lots": l.into_iter().map(|s| serde_json::json!({ "poly": s.poly, "func": s.func, "floors": s.floors })).collect::<Vec<_>>() }).to_string(),
            Err(e) => serde_json::json!({ "error": e }).to_string(),
        }
    }

    /// The world's waterfalls (`worldgen::falls::falls_json`): `[{id, x, y, dir, top, bottom, drop,
    /// width, face, river, cave: {x, y, layout, site, secret} | null}]`, in `rect` (x0, y0, x1, y1 ft)
    /// when given.
    pub fn falls_json(&self, rect: Option<Vec<f64>>) -> String {
        self.with_t0("[]", |t0| {
            let r = rect.filter(|r| r.len() == 4).map(|r| [r[0], r[1], r[2], r[3]]);
            worldgen::falls::falls_json(t0, r).to_string()
        })
    }

    /// The great trees cities are known for (`lod::great_tree::json`).
    pub fn great_trees_json(&self) -> String {
        self.with_t0("[]", |t0| worldgen::lod::great_tree::json(&self.world, t0).to_string())
    }

    /// The world's generated islets (`t0::islets`): `[{id, x, y, r, river, level, tower: {id, x, y} | null}]`.
    pub fn islets_json(&self) -> String {
        self.with_t0("[]", |t0| {
            let v: Vec<_> = worldgen::t0::islets::islets(t0)
                .iter()
                .map(|i| {
                    let tower = worldgen::t0::islets::tower_building(&self.world, t0, i).map(|(id, at)| serde_json::json!({ "id": id, "x": at[0], "y": at[1] }));
                    serde_json::json!({ "id": i.id, "x": i.at[0], "y": i.at[1], "r": i.r, "river": i.river, "level": i.level, "tower": tower })
                })
                .collect();
            serde_json::to_string(&v).unwrap_or_else(|_| "[]".into())
        })
    }

    /// A hand islet round (x, y) (`wharf::islet_at`): `{plateau, water: {kind, name, depth_ft}}` or `{error}`.
    pub fn islet_json(&self, key: &str, x: f64, y: f64, radius: f64, rise: f64) -> String {
        self.with_t0("null", |t0| {
            match worldgen::wharf::islet_at(&self.world, t0, key, [x, y], radius, rise) {
                Ok((p, w)) => serde_json::json!({ "plateau": p, "water": { "kind": w.kind, "id": w.id, "name": w.name, "depth_ft": w.depth_ft } }).to_string(),
                Err(e) => serde_json::json!({ "error": e }).to_string(),
            }
        })
    }

    /// R7 173: a stroke brushed along the shore (`[[x, y], ...]` JSON) snapped to the water's edge
    /// (`wharf::shore_line`): `{pieces}` (each a shore quay's points) or `{error}`.
    pub fn shore_line_json(&self, stroke: &str) -> String {
        let Ok(s) = serde_json::from_str::<Vec<[f64; 2]>>(stroke) else { return r#"{"error":"bad stroke"}"#.into() };
        self.with_t0("null", |t0| match worldgen::wharf::shore_line(&self.world, t0, &s) {
            Ok(pieces) => serde_json::json!({ "pieces": pieces }).to_string(),
            Err(e) => serde_json::json!({ "error": e }).to_string(),
        })
    }

    /// R7 173: the water's edge the shore brush snaps to over hint tile (i, j)
    /// (`wharf::shore_hint`): `[[x0, y0, x1, y1], ...]`.
    pub fn shore_hint_json(&self, i: i32, j: i32) -> String {
        self.with_t0("null", |t0| serde_json::json!(worldgen::wharf::shore_hint(&self.world, t0, i as i64, j as i64)).to_string())
    }

    /// Whether a wharf (`Wharf` JSON) can be put down: `{}` with, for a breakwater asked to have one (`lighthouse`), its
    /// lighthouse as `{poly, x, y, name}`; or `{error}` (`Wharf::problem`, `wharf::root_problem`, `building_spot`).
    pub fn wharf_check_json(&mut self, wharf: &str, lighthouse: bool) -> String {
        use worldgen::wharf;
        let Ok(w) = serde_json::from_str::<worldgen::world::Wharf>(wharf) else { return r#"{"error":"bad wharf"}"#.into() };
        if let Some(p) = w.problem(self.world.geom.map_w_ft, self.world.geom.map_h_ft) {
            return serde_json::json!({ "error": p }).to_string();
        }
        let Some(t0) = self.t0.take() else { return "null".into() };
        let Ok(mut world) = World::from_json(&self.json) else {
            self.t0 = Some(t0);
            return r#"{"error":"no world"}"#.into();
        };
        // (The wharf stands in the world it is checked in, as mapd checks a lighthouse once the wharf is down.)
        world.file.edits.wharves.insert("q:new".into(), w.clone());
        let mut ex = worldgen::pipeline::Executor::from_parts(world, t0);
        let root = wharf::root_problem(&mut ex, &w);
        let spot = if root.is_none() && lighthouse && w.kind == worldgen::world::WharfKind::Breakwater {
            wharf::lighthouse_lot(&w).map(|poly| {
                let skip = worldgen::agent::spot_skip(&ex.world, &ex.t0, "c:new");
                worldgen::agent::building_spot(&ex.world, &ex.t0, &poly, Some("lighthouse"), "c:new", skip).map(|(p, name)| serde_json::json!({ "poly": poly, "x": p[0], "y": p[1], "name": name }))
            })
        } else {
            None
        };
        self.t0 = Some(ex.t0);
        match (root, spot) {
            (Some(p), _) => serde_json::json!({ "error": p }).to_string(),
            (None, Some(Err(e))) => serde_json::json!({ "error": format!("lighthouse: {e}") }).to_string(),
            (None, Some(Ok(l))) => serde_json::json!({ "lighthouse": l }).to_string(),
            (None, None) => "{}".into(),
        }
    }

    /// Whether a castle or a wall drawn by hand (a created site as JSON: `kind`, `id`, `poly` or
    /// `pts`, `closed`) can stand there: `{x, y, name, in_way: [{id, at}]}` (the world's own
    /// buildings in its way) or `{error}` (`agent::works_spot_json`).
    pub fn works_spot_json(&self, created: &str) -> String {
        self.with_t0("null", |t0| worldgen::agent::works_spot_json(&self.world, t0, created))
    }

    /// A generated building's edit with a change made (`{func, floors, poly, roof, tint,
    /// structure}`, or `{remove: true}`): `{edit}` (null: as generated) or `{error}`
    /// (`agent::building_edit_json`).
    pub fn building_edit_json(&self, id: &str, change: &str) -> String {
        self.with_t0("null", |t0| worldgen::agent::building_edit_json(&self.world, t0, id, change))
    }

    /// A town's plan for the ward editor (`town::wards::plan_json`): patches, corners, walls,
    /// or `{error}`.
    pub fn town_plan_json(&self, layout: u32) -> String {
        self.with_t0("null", |t0| worldgen::town::wards::plan_json(&self.world, t0, layout as usize).unwrap_or_else(|e| serde_json::json!({ "error": e })).to_string())
    }

    /// A town changed as asked (`town::wards::TownRequest` JSON), without changing the edits:
    /// `{edit, report}` (the town's edit then, null: as generated; what it does, with the
    /// rectangles to draw again) or `{error}`.
    pub fn town_change_json(&self, layout: u32, request: &str) -> String {
        self.with_t0("null", |t0| worldgen::town::wards::change_json(&self.world, t0, layout as usize, request))
    }

    /// A building of a kind set down at a point as `placing::stamp` does (input and output JSON: `placing::stamp_json`).
    pub fn stamp_json(&self, input: &str) -> String {
        self.with_t0("null", |t0| worldgen::placing::stamp_json(&self.world, t0, input))
    }

    /// A hand town's street plan for the street editor (`town::handedit::plan_json`): header,
    /// junctions, streets, blocks, rows, areas, walls, problems; or `{error}`.
    pub fn street_plan_json(&self, layout: u32) -> String {
        self.with_t0("null", |t0| worldgen::town::handedit::plan_json(&self.world, t0, layout as usize).unwrap_or_else(|e| serde_json::json!({ "error": e })).to_string())
    }

    /// A row of buildings along a path as `placing::row` lays it (`placing::row_json`).
    pub fn row_json(&self, input: &str) -> String {
        self.with_t0("null", |t0| worldgen::placing::row_json(&self.world, t0, input))
    }

    /// A hand town's streets changed as asked (`town::handedit::HandRequest` JSON), without
    /// changing the edits: `{change, report}` or `{error}`.
    pub fn street_change_json(&self, layout: u32, request: &str) -> String {
        self.with_t0("null", |t0| worldgen::town::handedit::change_json(&self.world, t0, layout as usize, request))
    }

    /// Whether an outline can be a plot (`placing::parcel_check_json`).
    pub fn parcel_check_json(&self, input: &str) -> String {
        self.with_t0("null", |t0| worldgen::placing::parcel_check_json(&self.world, t0, input))
    }

    /// The generated buildings with their middle inside a polygon (`[[x, y], …]` JSON, ft):
    /// `[{id, at}]` (`agent::generated_buildings_in`).
    pub fn buildings_in_json(&self, poly: &str) -> String {
        let Ok(poly) = serde_json::from_str::<Vec<[f64; 2]>>(poly) else { return "[]".into() };
        self.with_t0("null", |t0| worldgen::agent::generated_buildings_in_json(&self.world, t0, &poly))
    }

    /// Districts and businesses inside a rectangle (x0, y0, x1, y1 in ft), JSON array.
    pub fn in_view_json(&self, x0: f64, y0: f64, x1: f64, y1: f64) -> String {
        self.with_t0("[]", |t0| worldgen::gazetteer::in_view_json(&self.world, t0, [x0, y0, x1, y1]))
    }

    /// A settlement's named districts for labels (JSON array).
    pub fn districts_json(&self, settlement: u32) -> String {
        self.with_t0("[]", |t0| worldgen::gazetteer::districts_json(&self.world, t0, settlement as usize))
    }

    /// The villages and towns added by hand (`T0.made`), as JSON: `[{id, layout, tier,
    /// population, x, y, reach, built, rect, track, class, width}]`, where `reach` is the layout's
    /// (`town::reach`), `built` the built-up radius, `rect` (x0, y0, x1, y1 ft) all its battlemaps
    /// change over (the pad, `town::pad_extent`, and the link's bounds + 30 ft: its bed, banks and
    /// crossings), `track` its link's points `[x, y]` to the road (empty with none or removed by hand), `class` and
    /// `width` the link's road class and bed width (ft).
    pub fn made_json(&self) -> String {
        self.with_t0("[]", |t0| {
            let edits = &self.world.file.edits.created;
            // (Roadmap 6 R5) A link removed by hand (`mt:` in `Edits.removed_roads`) is drawn nowhere: no track.
            let gone = &self.world.file.edits.removed_roads;
            let ids = if gone.iter().any(|id| id.starts_with("mt:")) { worldgen::t0::made::track_ids(t0) } else { Vec::new() };
            let list: Vec<serde_json::Value> = t0
                .made
                .iter()
                .enumerate()
                .filter_map(|(k, m)| {
                    let c = edits.get(m.poi - t0.base_pois)?;
                    let (s, reach) = (&m.s, worldgen::town::reach(&m.s));
                    let pad = worldgen::town::pad_extent(reach);
                    let mut r = [s.x - pad, s.y - pad, s.x + pad, s.y + pad];
                    for p in &m.track {
                        r = [r[0].min(p[0] - 30.0), r[1].min(p[1] - 30.0), r[2].max(p[0] + 30.0), r[3].max(p[1] + 30.0)];
                    }
                    let removed = ids.get(k).is_some_and(|id| gone.contains(id));
                    let track: Vec<[f64; 2]> = if removed { Vec::new() } else { m.track.iter().map(|p| [p[0].round(), p[1].round()]).collect() };
                    Some(serde_json::json!({
                        "id": c.id, "layout": t0.settlements.len() + m.poi, "tier": s.tier.name(), "population": s.population,
                        "x": s.x, "y": s.y, "culture": s.culture, "lives": s.kind.name(), "reach": reach.ceil(), "built": worldgen::town::urban_radius(s.tier, s.population).round(),
                        "rect": r.map(|v| v.round()), "track": track, "class": m.class as u8, "width": m.class.width_ft(),
                        "hand": worldgen::town::hand::size(&self.world, t0.settlements.len() + m.poi).map(|(n, t)| serde_json::json!({ "population": n, "tier": t.name() })),
                    }))
                })
                .collect();
            serde_json::Value::Array(list).to_string()
        })
    }

    /// The lanes laid by hand outside any town (`T0.lanes`, `t0::made::lanes`), as JSON:
    /// `[{key, track, class, width, rect}]`: its points `[x, y]` (a free end near a road run on to
    /// it), road class and bed width (ft), and the rect (x0, y0, x1, y1 ft) its battlemaps change over.
    pub fn lanes_json(&self) -> String {
        self.with_t0("[]", |t0| {
            let list: Vec<serde_json::Value> = t0
                .lanes
                .iter()
                .map(|l| {
                    let mut r = [f64::MAX, f64::MAX, f64::MIN, f64::MIN];
                    for p in &l.pts {
                        r = [r[0].min(p[0] - 30.0), r[1].min(p[1] - 30.0), r[2].max(p[0] + 30.0), r[3].max(p[1] + 30.0)];
                    }
                    let track: Vec<[f64; 2]> = l.pts.iter().map(|p| [p[0].round(), p[1].round()]).collect();
                    serde_json::json!({ "key": l.key, "track": track, "class": l.class as u8, "width": l.class.width_ft(), "rect": r.map(|v| v.round()) })
                })
                .collect();
            serde_json::Value::Array(list).to_string()
        })
    }

    /// One of the world's own settlements as its sketch pin would take it
    /// (`agent::settlement_facts`), or `{error}`.
    pub fn settlement_facts_json(&self, id: &str) -> String {
        self.with_t0("null", |t0| {
            match worldgen::agent::settlement_facts(&self.world, t0, id) {
                Ok(v) => v.to_string(),
                Err(e) => serde_json::json!({ "error": e }).to_string(),
            }
        })
    }

    /// Whether a village or town (`kind`; `id` its `c:<n>`) can be added at (x, y) without
    /// remaking the world (`t0::made::spot`): `{x, y, name, culture, lives_by}` as
    /// `create_settlement` makes it (from the ground), or `{error}`.
    pub fn settlement_spot_json(&self, kind: &str, id: &str, x: f64, y: f64) -> String {
        use worldgen::t0::made;
        self.with_t0("null", |t0| {
            match made::spot(&self.world, t0, kind, id, [x, y]) {
                Ok(()) => {
                    let culture = made::culture_at(t0, x, y);
                    let lives_by = worldgen::world::PIN_KINDS[made::kind_at(&self.world, t0, x, y, made::tier_of(kind)) as usize];
                    serde_json::json!({ "x": x, "y": y, "name": made::name(&self.world, t0, id, culture), "culture": culture, "lives_by": lives_by }).to_string()
                }
                Err(e) => serde_json::json!({ "error": e }).to_string(),
            }
        })
    }

    /// `edits` (JSON) with the edits of every village or town added by hand that `old_created`
    /// (JSON, the created sites before) had and `edits` removes, moves or lays out anew set aside
    /// (`t0::made::set_aside_changed`): `{edits, moved}`, or `{error}`.
    pub fn set_aside_changed_json(&self, old_created: &str, edits: &str) -> String {
        self.with_t0("null", |t0| {
            let old: Vec<worldgen::world::Created> = match serde_json::from_str(old_created) {
                Ok(v) => v,
                Err(e) => return serde_json::json!({ "error": e.to_string() }).to_string(),
            };
            let mut edits: worldgen::world::Edits = match serde_json::from_str(edits) {
                Ok(v) => v,
                Err(e) => return serde_json::json!({ "error": e.to_string() }).to_string(),
            };
            let by = worldgen::t0::made::set_aside_changed_by_field(&old, &mut edits, t0.settlements.len() + t0.base_pois);
            let moved: usize = by.iter().map(|a| a.1).sum();
            let by: serde_json::Map<String, serde_json::Value> = by.iter().filter(|a| a.1 > 0).map(|a| (a.0.to_string(), a.1.into())).collect();
            serde_json::json!({ "edits": edits, "moved": moved, "by": by }).to_string()
        })
    }

    /// `edits` (JSON) with the deleted village or town `id` (a `c:<n>`) restored where it was, if
    /// its spot is still free (`t0::made::spot`), and what was set aside when it was deleted
    /// brought back where it fits (`t0::made::restore`): `{edits, back}`, or `{error}`.
    pub fn restore_made_json(&self, id: &str, edits: &str) -> String {
        use worldgen::t0::made;
        self.with_t0("null", |t0| {
            let mut edits: worldgen::world::Edits = match serde_json::from_str(edits) {
                Ok(v) => v,
                Err(e) => return serde_json::json!({ "error": e.to_string() }).to_string(),
            };
            let Some(k) = edits.created.iter().position(|c| c.id == id && c.removed && c.is_settlement()) else {
                return serde_json::json!({ "error": format!("{id} is not a deleted village or town") }).to_string();
            };
            let c = edits.created[k].clone();
            if let Err(e) = made::spot(&self.world, t0, &c.kind, &c.id, [c.x, c.y]) {
                return serde_json::json!({ "error": format!("its place is taken: {e}") }).to_string();
            }
            if let Some(o) = edits.existing_site(&c, [c.x, c.y]) {
                return serde_json::json!({ "error": format!("its place is taken: {} is the same site", o.name) }).to_string();
            }
            edits.created[k].removed = false;
            let back = made::restore(&mut edits, k, t0.settlements.len() + t0.base_pois);
            serde_json::json!({ "edits": edits, "back": back }).to_string()
        })
    }

    /// (161) `edits` (JSON) with town layout `layout` (one of the world's own, not a village) planned
    /// with `planning` (0-1; `auto`: as rolled, its `Edits.planning` entry taken out) and the edits
    /// keyed to its layout set aside (`town::planning::change_own`): `{edits, from, to, class,
    /// unchanged, set_aside, set_aside_by: {field: n}}`, or `{error}`. Changes nothing here: the
    /// app applies `edits` as one change. Neither given: `{value, class, rolled, set}`, as it is now.
    pub fn set_planning_json(&self, layout: u32, planning: Option<f64>, auto: bool, edits: &str) -> String {
        self.with_t0("null", |t0| {
            let mut edits: worldgen::world::Edits = match serde_json::from_str(edits) {
                Ok(v) => v,
                Err(e) => return serde_json::json!({ "error": e.to_string() }).to_string(),
            };
            let li = layout as usize;
            let Some(s) = t0.settlements.get(li).filter(|s| s.tier >= worldgen::t0::settle::Tier::Town) else {
                return serde_json::json!({ "error": format!("layout {li}: not one of the world's own towns or cities") }).to_string();
            };
            // A town laid out by hand (`hand::is_hand`, as mapd checks) ignores planning: no control.
            if edits.streets.contains_key(&li.to_string()) {
                return serde_json::json!({ "error": format!("layout {li}: laid out by hand, its streets are drawn") }).to_string();
            }
            let culture = worldgen::town::culture::override_in(&edits, t0, li).unwrap_or(s.culture);
            let rolled = worldgen::town::planning::rolled(&worldgen::t0::settle::Settlement { culture, ..s.clone() });
            if planning.is_none() && !auto {
                let set = worldgen::town::planning::override_in(&edits, t0, li);
                let p = set.unwrap_or(rolled);
                let r2 = |x: f64| (x * 100.0).round() / 100.0;
                return serde_json::json!({ "value": r2(p), "class": worldgen::town::planning::class(p), "rolled": r2(rolled), "set": set.is_some() }).to_string();
            }
            let to = if auto { None } else { planning.map(|p| (p.clamp(0.0, 1.0) * 100.0).round() as u8) };
            let mut v = worldgen::town::planning::change_own(&mut edits, li, rolled, to).to_json();
            v["edits"] = serde_json::to_value(&edits).unwrap_or_default();
            v.to_string()
        })
    }

    /// (189) `edits` (JSON) with town layout `layout` (one of the world's own, not a village)
    /// given street pattern `pattern` (`grid`, `rings`, `radial`, `linear`; `auto`: picked from
    /// its land and culture, its `Edits.patterns` entry taken out) and the edits keyed to its
    /// layout set aside (`town::pattern::change_own`): `{edits, from, to, unchanged, set_aside,
    /// set_aside_by}`, or `{error}`. Changes nothing here. Neither given: `{pattern, set, auto}`,
    /// as it is laid out now.
    pub fn set_patterns_json(&self, layout: u32, pattern: Option<String>, auto: bool, edits: &str) -> String {
        self.with_t0("null", |t0| {
            use worldgen::town::pattern;
            let mut edits: worldgen::world::Edits = match serde_json::from_str(edits) {
                Ok(v) => v,
                Err(e) => return serde_json::json!({ "error": e.to_string() }).to_string(),
            };
            let li = layout as usize;
            if t0.settlements.get(li).is_none_or(|s| s.tier < worldgen::t0::settle::Tier::Town) {
                return serde_json::json!({ "error": format!("layout {li}: not one of the world's own towns or cities") }).to_string();
            }
            if edits.streets.contains_key(&li.to_string()) {
                return serde_json::json!({ "error": format!("layout {li}: laid out by hand, its streets are drawn") }).to_string();
            }
            let to = match (&pattern, auto) {
                (_, true) => None,
                (Some(p), false) => match pattern::Pattern::parse(p) {
                    Some(p) => Some(p),
                    None => return serde_json::json!({ "error": format!("pattern: one of {} or auto, got {p}", pattern::NAMES.join(", ")) }).to_string(),
                },
                (None, false) => {
                    let l = worldgen::town::layout(&self.world, t0, li);
                    return pattern::to_json(&edits, t0, li, l.pattern).to_string();
                }
            };
            let mut v = pattern::change_own(&mut edits, li, to).to_json();
            v["edits"] = serde_json::to_value(&edits).unwrap_or_default();
            v.to_string()
        })
    }

    /// `edits` (JSON) with town layout `layout` (one of the world's own, not a village) known for `to` (a name of
    /// `lod::signature::NAMES`, `none`, or `auto`: its own) and the edits keyed to its layout set aside
    /// (`town::signature::change_own`): `{edits, from, to, unchanged, set_aside, set_aside_by}`, or `{error}`. Changes
    /// nothing here. Without `to`: what it is known for now and what its land allows (`town::signature::to_json`).
    pub fn set_signature_json(&self, layout: u32, to: Option<String>, edits: &str) -> String {
        self.with_t0("null", |t0| {
            use worldgen::town::signature;
            let mut edits: worldgen::world::Edits = match serde_json::from_str(edits) {
                Ok(v) => v,
                Err(e) => return serde_json::json!({ "error": e.to_string() }).to_string(),
            };
            let li = layout as usize;
            if t0.settlements.get(li).is_none_or(|s| s.tier < worldgen::t0::settle::Tier::Town) {
                return serde_json::json!({ "error": format!("layout {li}: not one of the world's own towns or cities") }).to_string();
            }
            if edits.streets.contains_key(&li.to_string()) {
                return serde_json::json!({ "error": format!("layout {li}: laid out by hand, its streets are drawn") }).to_string();
            }
            let Some(to) = to else { return signature::to_json(&self.world, &edits, t0, li).to_string() };
            match signature::change_own(&self.world, t0, &mut edits, li, &to) {
                Ok(mut v) => {
                    v["edits"] = serde_json::to_value(&edits).unwrap_or_default();
                    v.to_string()
                }
                Err(e) => serde_json::json!({ "error": e }).to_string(),
            }
        })
    }

    /// `edits` (JSON) with settlement layout `layout` laid out in culture `culture` (0-4;
    /// `town::culture::change`: the world's own through `Edits.cultures`, one added by hand its
    /// `Created.culture`) and the edits keyed to its layout set aside: `{edits, from, to,
    /// unchanged, set_aside, set_aside_by: {field: n}}` (cultures by name), or `{error}`.
    /// Changes nothing here: the app applies `edits` as one change. Without `culture`: `{from}`,
    /// the culture it is laid out in now.
    pub fn set_culture_json(&self, layout: u32, culture: Option<u8>, edits: &str) -> String {
        self.with_t0("null", |t0| {
            let mut edits: worldgen::world::Edits = match serde_json::from_str(edits) {
                Ok(v) => v,
                Err(e) => return serde_json::json!({ "error": e.to_string() }).to_string(),
            };
            let li = layout as usize;
            let Some(to) = culture else {
                let now = worldgen::town::culture::override_in(&edits, t0, li).or_else(|| worldgen::town::settlement(t0, li).map(|s| s.culture));
                return match now {
                    Some(c) => serde_json::json!({ "from": worldgen::town::culture::NAMES[c as usize % 5] }).to_string(),
                    None => serde_json::json!({ "error": format!("layout {li}: not a settlement") }).to_string(),
                };
            };
            match worldgen::town::culture::change(&mut edits, t0, li, to) {
                Ok(c) => {
                    let mut v = c.to_json();
                    v["edits"] = serde_json::to_value(&edits).unwrap_or_default();
                    v.to_string()
                }
                Err(e) => serde_json::json!({ "error": e }).to_string(),
            }
        })
    }

    /// The fingerprints a remake of this world needs (`t0::remap::prints_before`): of the layouts
    /// `edits` (JSON) name and `played` (a play session's), below the first created one, as
    /// `[[layout, print]…]`; `null` before T0 or for edits that don't read.
    pub fn remake_prints_json(&self, edits: &str, played: Vec<u32>) -> String {
        self.with_t0("null", |t0| {
            let Ok(edits) = serde_json::from_str::<worldgen::world::Edits>(edits) else { return "null".into() };
            let also: Vec<usize> = played.iter().map(|&li| li as usize).collect();
            serde_json::to_string(&worldgen::t0::remap::prints_before(&self.world, t0, &edits, &also)).expect("serializable")
        })
    }

    /// Edits made on the world before following their places into this one, remade
    /// (`t0::remap::follow_into`). `input`: `{edits, before: {features, first_created,
    /// layout_ids}, was: [[layout, print]…] (remake_prints_json), gone: [{id, name, li}…], played:
    /// [layout…]}`. Returns `{followed: null | {ops, kept, parked, removed, moved, vanished},
    /// targets}` (`ops`: what turns `edits` into those followed; `moved`: features' `[old, new]`
    /// ids; `parked` counts those of `vanished` features, set aside under `gone:` ids, too;
    /// `targets`: where each of `played` goes, or null), or `{error}`.
    pub fn follow_json(&self, input: &str) -> String {
        use worldgen::t0::remap;
        #[derive(serde::Deserialize)]
        struct Input {
            edits: worldgen::world::Edits,
            before: remap::Places,
            #[serde(default)]
            was: Vec<(usize, u32)>,
            #[serde(default)]
            gone: Vec<remap::Gone>,
            #[serde(default)]
            played: Vec<usize>,
        }
        self.with_t0("null", |t0| {
            let a: Input = match serde_json::from_str(input) {
                Ok(v) => v,
                Err(e) => return serde_json::json!({ "error": e.to_string() }).to_string(),
            };
            let (followed, targets) = remap::follow_into(&self.world, t0, &a.edits, &a.before, &a.was, &a.gone, &a.played);
            let followed = followed.map(|f| serde_json::json!({ "ops": a.edits.diff(&f.edits), "kept": f.kept, "parked": f.parked + f.aside, "removed": f.removed, "moved": f.moved, "vanished": f.vanished }));
            serde_json::json!({ "followed": followed, "targets": targets }).to_string()
        })
    }

    /// Generate one terrain tile. `parent` is the parent's padded heights for refined levels.
    /// Each settlement's bounds (`town::town_bounds`), flat (x0, y0, x1, y1 per settlement index),
    /// for the scheduler's choice of worker. Empty before T0.
    pub fn town_bounds(&self) -> Vec<f64> {
        self.t0.as_ref().map_or(Vec::new(), |t0| worldgen::town::town_bounds(&self.world, t0).into_iter().flatten().collect())
    }

    /// Build settlement `index`'s layout into this worker's memo (`town::layout`), so the tiles
    /// over it that follow find it made. Nothing returned.
    pub fn warm_town(&self, index: u32) -> Result<(), JsError> {
        let t0 = self.loaded()?;
        if (index as usize) < t0.settlements.len() {
            let _ = worldgen::town::layout(&self.world, t0, index as usize);
        }
        Ok(())
    }

    /// Town `index`'s plan as a stand-in outline (`town::standin`), compact JSON in whole ft:
    /// `{"w":[[closed, x, y, ...]], "g":[x, y, ...], "s":[[x, y, ...]], "b":[[...]], "p":[[ward, x, y, ...]], "c": cell, "q": [x0, x1, y, ...]}` (the water runs);
    /// `null` for a village, a site or a town laid out by hand.
    pub fn town_standin_json(&self, index: u32) -> Result<String, JsError> {
        use std::fmt::Write;
        let t0 = self.loaded()?;
        let Some(o) = worldgen::town::standin(&self.world, t0, index as usize) else { return Ok("null".into()) };
        let mut s = String::with_capacity(4096);
        let pts = |s: &mut String, head: Option<i64>, ps: &[[f64; 2]]| {
            s.push('[');
            let mut first = true;
            if let Some(h) = head {
                let _ = write!(s, "{h}");
                first = false;
            }
            for p in ps {
                let _ = write!(s, "{}{},{}", if first { "" } else { "," }, p[0].round() as i64, p[1].round() as i64);
                first = false;
            }
            s.push(']');
        };
        let list = |s: &mut String, name: &str, items: &mut dyn Iterator<Item = (Option<i64>, &[[f64; 2]])>| {
            let _ = write!(s, "\"{name}\":[");
            for (k, (h, ps)) in items.enumerate() {
                if k > 0 {
                    s.push(',');
                }
                pts(s, h, ps);
            }
            s.push(']');
        };
        s.push('{');
        list(&mut s, "w", &mut o.walls.iter().map(|(c, closed)| (Some(*closed as i64), c.as_slice())));
        s.push(',');
        s.push_str("\"g\":");
        pts(&mut s, None, &o.gates);
        s.push(',');
        list(&mut s, "s", &mut o.streets.iter().map(|c| (None, c.as_slice())));
        s.push(',');
        list(&mut s, "b", &mut o.bridges.iter().map(|c| (None, c.as_slice())));
        s.push(',');
        list(&mut s, "p", &mut o.patches.iter().map(|(c, w)| (Some(*w as i64), c.as_slice())));
        let _ = write!(s, ",\"c\":{},\"q\":[", o.water_cell);
        for (k, r) in o.water.iter().enumerate() {
            let _ = write!(s, "{}{},{},{}", if k > 0 { "," } else { "" }, r[0].round() as i64, r[1].round() as i64, r[2].round() as i64);
        }
        s.push_str("]}");
        Ok(s)
    }

    /// The layouts this worker built as generated since the last call (`town::take_built`, a debug
    /// count).
    pub fn take_built(&self) -> Vec<u32> {
        worldgen::town::take_built()
    }

    pub fn gen_terrain(&self, level: u8, x: u32, y: u32, parent: Option<Vec<f32>>) -> Result<Vec<u8>, JsError> {
        let t0 = self.loaded()?;
        let key = TileKey::surface(level, x, y);
        let tile = terrain_tile(&self.world, t0, &key, parent.as_deref());
        Ok(pack_terrain(&self.world, t0, &key, &tile))
    }
}

/// Object kinds with 5e tactical data (JSON), for the renderer and agents.
#[wasm_bindgen]
pub fn battlemap_catalog_json() -> String {
    worldgen::battlemap::catalog_json()
}

/// What an underground site can be given in the designer: props, room kinds, themes
/// (`under::design::catalog_json`).
#[wasm_bindgen]
pub fn under_catalog_json() -> String {
    worldgen::under::design::catalog_json()
}

/// What a building drawn by hand can be (`agent::building_funcs_json`).
#[wasm_bindgen]
pub fn building_funcs_json() -> String {
    worldgen::agent::building_funcs_json()
}

/// The default world file (current generator version, default parameters) as JSON.
/// A quick look at a world while sketching (`T0::preview`), packed as `[w u32][h u32]
/// [n u32][the sketch's conflicts as JSON, n bytes][RGBA, w * h * 4 bytes]` (little-endian).
#[wasm_bindgen]
pub fn sketch_preview(world_json: &str, width: u32) -> Result<Vec<u8>, JsError> {
    let world = World::from_json(world_json).map_err(|e| JsError::new(&e))?;
    let p = T0::preview(&world, width as usize);
    let conflicts = serde_json::to_string(&p.conflicts).map_err(|e| JsError::new(&e.to_string()))?;
    let mut out = Vec::with_capacity(12 + conflicts.len() + p.rgba.len());
    for v in [p.w as u32, p.h as u32, conflicts.len() as u32] {
        out.extend_from_slice(&v.to_le_bytes());
    }
    out.extend_from_slice(conflicts.as_bytes());
    out.extend_from_slice(&p.rgba);
    Ok(out)
}

#[wasm_bindgen]
pub fn default_world_json(seed: u32) -> String {
    serde_json::to_string(&worldgen::WorldFile { seed, ..Default::default() }).expect("serializable")
}

/// Determinism report (see `worldgen::pipeline::det_report`).
#[wasm_bindgen]
pub fn det_report(world_json: &str) -> Result<String, JsError> {
    worldgen::pipeline::det_report(world_json).map_err(|e| JsError::new(&e))
}

/// The hash a world file's own generator keyed it by (`world::file_hash`; any version), as
/// `world_hash` gives it.
#[wasm_bindgen]
pub fn file_hash(world_json: &str) -> Result<String, JsError> {
    let file: worldgen::WorldFile = serde_json::from_str(world_json).map_err(|e| JsError::new(&e.to_string()))?;
    Ok(format!("{:016x}", worldgen::world::file_hash(&file).map_err(|e| JsError::new(&e))?))
}

#[wasm_bindgen]
pub fn content_hash(bytes: &[u8]) -> String {
    format!("{:016x}", fnv64(bytes))
}

/// Serialize to a JSON object string without the closing brace, so fields can be appended.
fn serde_json_value<T: serde::Serialize>(v: &T) -> String {
    let mut s = serde_json::to_string(v).expect("serializable");
    s.pop();
    s
}
