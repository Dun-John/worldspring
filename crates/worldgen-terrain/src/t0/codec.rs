//! The grids a tile needs, as bytes (`to_bytes`, `from_bytes`).

use super::*;

const MAGIC: u32 = 0x5430_4737; // "T0G7"

impl T0 {
    /// Grids needed by tile generation (not the generation-time extras).
    pub fn to_bytes(&self) -> Vec<u8> {
        let (w, h) = (self.height.w, self.height.h);
        let mut out = Vec::with_capacity(36 + w * h * 16);
        out.extend_from_slice(&MAGIC.to_le_bytes());
        out.extend_from_slice(&(w as u32).to_le_bytes());
        out.extend_from_slice(&(h as u32).to_le_bytes());
        out.extend_from_slice(&self.cell_ft.to_le_bytes());
        out.extend_from_slice(&self.biome_seed.to_le_bytes());
        out.extend_from_slice(&self.relief.strength.to_le_bytes());
        for g in [&self.height, &self.water, &self.coast] {
            for v in &g.data {
                out.extend_from_slice(&v.to_le_bytes());
            }
        }
        for v in &self.biome.data {
            out.extend_from_slice(&v.to_le_bytes());
        }
        // Rivers: count, then per river: point count, seed, then (x, y) f64 + (z, q, taper) f32.
        out.extend_from_slice(&(self.rivers.rivers.len() as u32).to_le_bytes());
        for r in &self.rivers.rivers {
            out.extend_from_slice(&(r.pts.len() as u32).to_le_bytes());
            out.extend_from_slice(&r.seed.to_le_bytes());
            for k in 0..r.pts.len() {
                out.extend_from_slice(&r.pts[k][0].to_le_bytes());
                out.extend_from_slice(&r.pts[k][1].to_le_bytes());
                out.extend_from_slice(&r.z[k].to_le_bytes());
                out.extend_from_slice(&r.q[k].to_le_bytes());
                out.extend_from_slice(&r.taper[k].to_le_bytes());
            }
        }
        // Roads: count, then per road: class u8, point count u32, seed u64, the drawn road's
        // stroke u32 (`u32::MAX`: none), then (x, y) f64 + (z, wander) f32.
        out.extend_from_slice(&(self.roads.roads.len() as u32).to_le_bytes());
        for r in &self.roads.roads {
            out.push(r.class as u8);
            out.extend_from_slice(&(r.pts.len() as u32).to_le_bytes());
            out.extend_from_slice(&r.seed.to_le_bytes());
            out.extend_from_slice(&r.stroke.unwrap_or(u32::MAX).to_le_bytes());
            for k in 0..r.pts.len() {
                out.extend_from_slice(&r.pts[k][0].to_le_bytes());
                out.extend_from_slice(&r.pts[k][1].to_le_bytes());
                out.extend_from_slice(&r.z[k].to_le_bytes());
                out.extend_from_slice(&r.wander[k].to_le_bytes());
            }
        }
        // Settlements: count, then per settlement: tier, kind, flags (coastal | river << 1 |
        // capital << 2 | reason << 3 | isolated << 7), culture as u8; cell u32; x, y f64; population u32; seed u64; the pin's
        // stroke u32 (`u32::MAX`: none).
        out.extend_from_slice(&(self.settlements.len() as u32).to_le_bytes());
        for s in &self.settlements {
            out.extend_from_slice(&[s.tier as u8, s.kind as u8, s.coastal as u8 | (s.river as u8) << 1 | (s.capital as u8) << 2 | (s.reason as u8) << 3 | (s.isolated as u8) << 7, s.culture]);
            out.extend_from_slice(&(s.cell as u32).to_le_bytes());
            out.extend_from_slice(&s.x.to_le_bytes());
            out.extend_from_slice(&s.y.to_le_bytes());
            out.extend_from_slice(&s.population.to_le_bytes());
            out.extend_from_slice(&s.seed.to_le_bytes());
            out.extend_from_slice(&s.pin.unwrap_or(u32::MAX).to_le_bytes());
        }
        // POIs: count, then per POI: kind u8, x, y f64, seed u64, the site stroke u32 (`u32::MAX`:
        // none).
        out.extend_from_slice(&(self.pois.len() as u32).to_le_bytes());
        for p in &self.pois {
            out.push(p.kind as u8);
            out.extend_from_slice(&p.x.to_le_bytes());
            out.extend_from_slice(&p.y.to_le_bytes());
            out.extend_from_slice(&p.seed.to_le_bytes());
            out.extend_from_slice(&p.stroke.unwrap_or(u32::MAX).to_le_bytes());
        }
        // Sea lanes (optional: a blob without them reads as none): count, then per lane: class u8,
        // flow f32, ends u32 x2, point count u32, then (x, y) f64.
        out.extend_from_slice(&(self.sea_lanes.len() as u32).to_le_bytes());
        for l in &self.sea_lanes {
            out.push(l.class);
            out.extend_from_slice(&l.flow.to_le_bytes());
            out.extend_from_slice(&l.ends[0].to_le_bytes());
            out.extend_from_slice(&l.ends[1].to_le_bytes());
            out.extend_from_slice(&(l.pts.len() as u32).to_le_bytes());
            for p in &l.pts {
                out.extend_from_slice(&p[0].to_le_bytes());
                out.extend_from_slice(&p[1].to_le_bytes());
            }
        }
        // Sea ferries (optional, after the lanes): count, then per ferry its landings (x, y f64 x2).
        out.extend_from_slice(&(self.ferries.len() as u32).to_le_bytes());
        for f in &self.ferries {
            for v in [f.a[0], f.a[1], f.b[0], f.b[1]] {
                out.extend_from_slice(&v.to_le_bytes());
            }
        }
        // Settlements as planned (optional, after the ferries): count, then per settlement the
        // tier (u8) and population (u32) it was planned with (a pin in place of one names that tier).
        out.extend_from_slice(&(self.settlements.len() as u32).to_le_bytes());
        for s in &self.settlements {
            out.push(s.planned as u8);
            out.extend_from_slice(&s.planned_pop.to_le_bytes());
        }
        // Terrace weights (optional, after the plans): cell count (0: none), then f32 per cell.
        out.extend_from_slice(&(self.landform.data.len() as u32).to_le_bytes());
        for v in &self.landform.data {
            out.extend_from_slice(&v.to_le_bytes());
        }
        // Waterfalls kept from standing (optional, after the terraces): count, then (river, segment).
        // and those without their caves.
        for list in [&self.rivers.dropped_falls, &self.rivers.caveless_falls] {
            out.extend_from_slice(&(list.len() as u32).to_le_bytes());
            for &(r, k) in list {
                out.extend_from_slice(&r.to_le_bytes());
                out.extend_from_slice(&k.to_le_bytes());
            }
        }
        // Caves behind waterfalls (required: `from_bytes`), after those: count, then per cave its POI's index
        // and its fall's (river, segment), u32 each.
        let caves: Vec<(usize, (u32, u32))> = self.pois.iter().enumerate().filter_map(|(i, p)| p.fall.map(|k| (i, k))).collect();
        out.extend_from_slice(&(caves.len() as u32).to_le_bytes());
        for (i, (r, k)) in caves {
            for v in [i as u32, r, k] {
                out.extend_from_slice(&v.to_le_bytes());
            }
        }
        // Active craters (optional, after the caves): count, then (x, y, r) f64 each.
        out.extend_from_slice(&(self.craters.len() as u32).to_le_bytes());
        for c in &self.craters {
            for v in [c.x, c.y, c.r] {
                out.extend_from_slice(&v.to_le_bytes());
            }
        }
        out
    }

    pub fn from_bytes(bytes: &[u8]) -> Result<T0, String> {
        let rd = |o: usize| u32::from_le_bytes(bytes[o..o + 4].try_into().unwrap());
        if bytes.len() < 36 || rd(0) != MAGIC {
            return Err("not a T0 blob (or from another generator version)".into());
        }
        let (w, h) = (rd(4) as usize, rd(8) as usize);
        let n = w * h;
        if bytes.len() < 36 + n * 16 + 4 {
            return Err("truncated T0 blob".into());
        }
        let cell_ft = f64::from_le_bytes(bytes[12..20].try_into().unwrap());
        let biome_seed = u64::from_le_bytes(bytes[20..28].try_into().unwrap());
        let f32s = |o: usize| -> Vec<f32> { bytes[o..o + n * 4].chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap())).collect() };
        let ruggedness = f64::from_le_bytes(bytes[28..36].try_into().unwrap());
        let base = 36;
        let biome_end = base + 4 * n * 4;
        let biome = bytes[base + 3 * n * 4..biome_end].chunks_exact(4).map(|c| u32::from_le_bytes(c.try_into().unwrap())).collect();
        let mut o = biome_end;
        let mut take = |len: usize| -> Result<&[u8], String> {
            let slice = bytes.get(o..o + len).ok_or("truncated T0 rivers")?;
            o += len;
            Ok(slice)
        };
        let count = u32::from_le_bytes(take(4)?.try_into().unwrap()) as usize;
        let mut curves = Vec::with_capacity(count);
        for _ in 0..count {
            let npts = u32::from_le_bytes(take(4)?.try_into().unwrap()) as usize;
            let seed = u64::from_le_bytes(take(8)?.try_into().unwrap());
            let (mut pts, mut z, mut q, mut taper) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
            for _ in 0..npts {
                let x = f64::from_le_bytes(take(8)?.try_into().unwrap());
                let y = f64::from_le_bytes(take(8)?.try_into().unwrap());
                pts.push([x, y]);
                z.push(f32::from_le_bytes(take(4)?.try_into().unwrap()));
                q.push(f32::from_le_bytes(take(4)?.try_into().unwrap()));
                taper.push(f32::from_le_bytes(take(4)?.try_into().unwrap()));
            }
            curves.push(RiverCurve::new(pts, z, q, taper, seed));
        }
        let count = u32::from_le_bytes(take(4)?.try_into().unwrap()) as usize;
        let mut road_curves = Vec::with_capacity(count);
        for _ in 0..count {
            let class = roads::RoadClass::from_u8(take(1)?[0]);
            let npts = u32::from_le_bytes(take(4)?.try_into().unwrap()) as usize;
            let seed = u64::from_le_bytes(take(8)?.try_into().unwrap());
            let stroke = Some(u32::from_le_bytes(take(4)?.try_into().unwrap())).filter(|&s| s != u32::MAX);
            let (mut pts, mut z, mut wander) = (Vec::with_capacity(npts), Vec::with_capacity(npts), Vec::with_capacity(npts));
            for _ in 0..npts {
                let x = f64::from_le_bytes(take(8)?.try_into().unwrap());
                let y = f64::from_le_bytes(take(8)?.try_into().unwrap());
                pts.push([x, y]);
                z.push(f32::from_le_bytes(take(4)?.try_into().unwrap()));
                wander.push(f32::from_le_bytes(take(4)?.try_into().unwrap()));
            }
            road_curves.push(RoadCurve::new(class, pts, z, wander, seed).drawn(stroke));
        }
        let count = u32::from_le_bytes(take(4)?.try_into().unwrap()) as usize;
        let mut settlements = Vec::with_capacity(count);
        for _ in 0..count {
            let b = take(4)?;
            let (tier, kind, flags, culture) = (b[0], b[1], b[2], b[3]);
            let cell = u32::from_le_bytes(take(4)?.try_into().unwrap()) as usize;
            let x = f64::from_le_bytes(take(8)?.try_into().unwrap());
            let y = f64::from_le_bytes(take(8)?.try_into().unwrap());
            let population = u32::from_le_bytes(take(4)?.try_into().unwrap());
            let seed = u64::from_le_bytes(take(8)?.try_into().unwrap());
            let pin = u32::from_le_bytes(take(4)?.try_into().unwrap());
            settlements.push(settle::Settlement {
                tier: settle::Tier::from_u8(tier),
                kind: settle::SettleKind::from_u8(kind),
                reason: settle::Reason::from_u8((flags >> 3) & 0x0f),
                cell,
                x,
                y,
                population,
                coastal: flags & 1 != 0,
                river: flags & 2 != 0,
                capital: flags & 4 != 0,
                seed,
                culture,
                pin: (pin != u32::MAX).then_some(pin),
                // (As placed, when the blob has them: read at its end.)
                planned: settle::Tier::from_u8(tier),
                planned_pop: population,
                isolated: flags & 0x80 != 0,
            });
        }
        let count = u32::from_le_bytes(take(4)?.try_into().unwrap()) as usize;
        let mut pois = Vec::with_capacity(count);
        for _ in 0..count {
            let kind = settle::PoiKind::from_u8(take(1)?[0]);
            let x = f64::from_le_bytes(take(8)?.try_into().unwrap());
            let y = f64::from_le_bytes(take(8)?.try_into().unwrap());
            let seed = u64::from_le_bytes(take(8)?.try_into().unwrap());
            let stroke = u32::from_le_bytes(take(4)?.try_into().unwrap());
            pois.push(settle::Poi { kind, x, y, seed, stroke: (stroke != u32::MAX).then_some(stroke), fall: None });
        }
        let mut sea_lanes = Vec::new();
        if let Ok(b) = take(4) {
            let count = u32::from_le_bytes(b.try_into().unwrap()) as usize;
            for _ in 0..count {
                let class = take(1)?[0];
                let flow = f32::from_le_bytes(take(4)?.try_into().unwrap());
                let ends = [u32::from_le_bytes(take(4)?.try_into().unwrap()), u32::from_le_bytes(take(4)?.try_into().unwrap())];
                let npts = u32::from_le_bytes(take(4)?.try_into().unwrap()) as usize;
                let mut pts = Vec::with_capacity(npts);
                for _ in 0..npts {
                    pts.push([f64::from_le_bytes(take(8)?.try_into().unwrap()), f64::from_le_bytes(take(8)?.try_into().unwrap())]);
                }
                sea_lanes.push(sealanes::SeaLane { pts, class, flow, ends });
            }
        }
        let mut sea_ferries = Vec::new();
        if let Ok(b) = take(4) {
            for _ in 0..u32::from_le_bytes(b.try_into().unwrap()) {
                let mut v = [0.0f64; 4];
                for x in &mut v {
                    *x = f64::from_le_bytes(take(8)?.try_into().unwrap());
                }
                sea_ferries.push(ferries::SeaFerry::new([v[0], v[1]], [v[2], v[3]]));
            }
        }
        if let Ok(b) = take(4)
            && u32::from_le_bytes(b.try_into().unwrap()) as usize == settlements.len()
        {
            for s in &mut settlements {
                s.planned = settle::Tier::from_u8(take(1)?[0]);
                s.planned_pop = u32::from_le_bytes(take(4)?.try_into().unwrap());
            }
        }
        let mut landform = Grid::from_vec(0, 0, Vec::new());
        if let Ok(b) = take(4)
            && u32::from_le_bytes(b.try_into().unwrap()) as usize == n
        {
            landform = Grid::from_vec(w, h, take(n * 4)?.chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap())).collect());
        }
        let mut fall_lists: [Vec<(u32, u32)>; 2] = Default::default();
        for list in &mut fall_lists {
            if let Ok(b) = take(4) {
                for _ in 0..u32::from_le_bytes(b.try_into().unwrap()) {
                    let r = u32::from_le_bytes(take(4)?.try_into().unwrap());
                    list.push((r, u32::from_le_bytes(take(4)?.try_into().unwrap())));
                }
            }
        }
        let [dropped_falls, caveless_falls] = fall_lists;
        // (Required, unlike the sections before it: without it a cave behind a fall would read
        // as an ordinary site and show to players, so a blob from before it is refused. Blobs
        // only pass between one build's workers, so none should lack it.)
        {
            let b = take(4).map_err(|_| "T0 blob without its waterfall caves (from an older build)".to_string())?;
            for _ in 0..u32::from_le_bytes(b.try_into().unwrap()) {
                let i = u32::from_le_bytes(take(4)?.try_into().unwrap()) as usize;
                let r = u32::from_le_bytes(take(4)?.try_into().unwrap());
                let k = u32::from_le_bytes(take(4)?.try_into().unwrap());
                if let Some(p) = pois.get_mut(i) {
                    p.fall = Some((r, k));
                }
            }
        }
        let mut craters = Vec::new();
        if let Ok(b) = take(4) {
            for _ in 0..u32::from_le_bytes(b.try_into().unwrap()) {
                let mut v = [0.0f64; 3];
                for x in &mut v {
                    *x = f64::from_le_bytes(take(8)?.try_into().unwrap());
                }
                craters.push(volcano::Crater { x: v[0], y: v[1], r: v[2] });
            }
        }
        let map_w = (w - 1) as f64 * cell_ft;
        let map_h = (h - 1) as f64 * cell_ft;
        let mut rivers = RiverNet::new(curves, map_w, map_h, cell_ft);
        (rivers.dropped_falls, rivers.caveless_falls) = (dropped_falls, caveless_falls);
        let mut t0 = Self::from_grids(
            Grid::from_vec(w, h, f32s(base)),
            Grid::from_vec(w, h, f32s(base + n * 4)),
            Grid::from_vec(w, h, f32s(base + 2 * n * 4)),
            Grid::from_vec(w, h, biome),
            cell_ft,
            biome_seed,
            rivers,
            RoadNet::new(road_curves, map_w, map_h, cell_ft),
        );
        t0.relief = crate::lod::relief::Relief::new(&t0, &t0.rivers, ruggedness);
        Ok(t0
        .with_settlements(settlements, pois)
        .with_sea_lanes(sea_lanes, sea_ferries)
        .with_landform(landform)
        .with_craters(craters))
    }
}
