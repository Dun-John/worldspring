//! The sketch preview and the overlay: bridge marks and the features JSON.

use super::*;

impl T0 {
    /// A quick look at the world for sketching: the terrain stages on a coarse grid `width`
    /// points across, drawn as relief-shaded biomes, water and rivers (RGBA, row-major), with
    /// the sketch's conflicts. Close to the full world in layout, not in detail.
    pub fn preview(world: &World, width: usize) -> Preview {
        let g = &world.geom;
        let w = width.clamp(64, g.t0_w);
        let cell = g.map_w_ft / (w - 1) as f64;
        let h = ((g.map_h_ft / cell).floor() as usize + 1).max(2);
        let s = Self::shape(world, w, h, cell, &mut |_, _| {});
        let sea = world.params().sea_level_ft;
        const PALETTE: [[f64; 3]; biome::ALL.len()] = [
            [0.54, 0.63, 0.66],
            [0.62, 0.72, 0.74],
            [0.95, 0.95, 0.93],
            [0.80, 0.79, 0.70],
            [0.74, 0.71, 0.64],
            [0.64, 0.69, 0.57],
            [0.68, 0.74, 0.54],
            [0.58, 0.68, 0.52],
            [0.82, 0.82, 0.63],
            [0.85, 0.81, 0.64],
            [0.84, 0.79, 0.66],
            [0.91, 0.83, 0.63],
            [0.86, 0.81, 0.59],
            [0.52, 0.65, 0.45],
            [0.66, 0.71, 0.60],
            [0.53, 0.48, 0.45],
            [0.93, 0.91, 0.86],
            [0.60, 0.57, 0.58],
            [0.60, 0.56, 0.51],
        ];
        let threshold = hydro::river_q(world.params().river_density);
        let mut river = vec![false; w * h];
        for r in &s.hydro.rivers {
            for (&c, &q) in r.cells.iter().zip(&r.q) {
                if q as f64 >= threshold {
                    river[c as usize] = true;
                }
            }
        }
        let at = |i: usize, j: usize| s.height[j.min(h - 1) * w + i.min(w - 1)].max(sea);
        let mut rgba = Vec::with_capacity(w * h * 4);
        for j in 0..h {
            for i in 0..w {
                let k = j * w + i;
                let col = if !s.land[k] {
                    let depth = ((sea - s.height[k]) / 12_000.0).clamp(0.0, 1.0);
                    let t = crate::core::sqrt(depth);
                    [0.70 + (0.52 - 0.70) * t, 0.78 + (0.62 - 0.78) * t, 0.77 + (0.66 - 0.77) * t]
                } else if s.hydro.water[k] > hydro::DRY && s.hydro.water[k] as f64 > s.height[k] {
                    PALETTE[1]
                } else if river[k] {
                    [0.42, 0.58, 0.70]
                } else {
                    let b = s.biome[k];
                    let (b1, b2, f) = (PALETTE[(b & 0xff).min(16) as usize], PALETTE[((b >> 8) & 0xff).min(16) as usize], 0.5 * ((b >> 16) & 0xff) as f64 / 255.0);
                    let base = [b1[0] + (b2[0] - b1[0]) * f, b1[1] + (b2[1] - b1[1]) * f, b1[2] + (b2[2] - b1[2]) * f];
                    // North-west light on the relief, exaggerated for the coarse grid.
                    let gx = (at(i + 1, j) - at(i.saturating_sub(1), j)) / (2.0 * cell) * 12.0;
                    let gy = (at(i, j + 1) - at(i, j.saturating_sub(1))) / (2.0 * cell) * 12.0;
                    let nl = crate::core::sqrt(gx * gx + gy * gy + 1.0);
                    let lit = (gx + gy + 1.3) / (nl * crate::core::sqrt(3.69));
                    let shade = (0.45 + 0.75 * lit).clamp(0.4, 1.25);
                    [base[0] * shade, base[1] * shade, base[2] * shade]
                };
                rgba.extend_from_slice(&[(col[0].clamp(0.0, 1.0) * 255.0) as u8, (col[1].clamp(0.0, 1.0) * 255.0) as u8, (col[2].clamp(0.0, 1.0) * 255.0) as u8, 255]);
            }
        }
        Preview { w, h, rgba, conflicts: s.conflicts }
    }

    /// Where the roads as built cross a river, for region zoom's marks (overlay `bridges`): per
    /// crossing x, y, the road's unit direction there, its class, kind (`CrossingKind`) and the
    /// river's width (ft). Found as the battlemap finds them (`RiverNet::crossing_level`), narrowed
    /// down along the stretch of road that meets the water.
    pub fn bridge_marks(&self) -> Vec<[f64; 7]> {
        self.bridge_marks_but(None)
    }

    /// `bridge_marks` without the stretches in `gone` (`gone_roads`: removed by hand).
    pub fn bridge_marks_but(&self, gone: Option<&crate::core::hash::FastSet<u32>>) -> Vec<[f64; 7]> {
        let cache = crate::lod::rivers::CrossingCache::default();
        let mut out = Vec::new();
        for (ri, r) in self.roads.roads.iter().enumerate() {
            if gone.is_some_and(|g| g.contains(&(ri as u32))) {
                continue;
            }
            let first = out.len();
            // The places along the road that meet the water, with the road's direction there.
            let mut hits: Vec<([f64; 2], f64, [f64; 2])> = Vec::new();
            for pair in r.pts.windows(2) {
                let mut here = Vec::new();
                self.narrow_crossing(pair[0], pair[1], &cache, &mut here);
                let (dx, dy) = (pair[1][0] - pair[0][0], pair[1][1] - pair[0][1]);
                let l = crate::core::sqrt(dx * dx + dy * dy).max(1e-9);
                hits.extend(here.into_iter().map(|(p, w)| (p, w, [dx / l, dy / l])));
            }
            // One mark a crossing: a run of hits close together is one, marked at its middle.
            let mut k = 0;
            while k < hits.len() {
                let mut e = k + 1;
                while e < hits.len() && (hits[e].0[0] - hits[e - 1].0[0]).abs() + (hits[e].0[1] - hits[e - 1].0[1]).abs() < 250.0 {
                    e += 1;
                }
                let (p, _, d) = hits[(k + e - 1) / 2];
                let w = hits[k..e].iter().fold(0.0f64, |a, h| a.max(h.1));
                // The road runs along the river (a shallow angle: its wet stretch is long for the river's
                // width), or the last mark on this road is close: none, rather than a smudge.
                let run = (hits[e - 1].0[0] - hits[k].0[0]).abs() + (hits[e - 1].0[1] - hits[k].0[1]).abs() + 40.0;
                let near = out.len() > first && {
                    let l: &[f64; 7] = &out[out.len() - 1];
                    (l[0] - p[0]).abs() + (l[1] - p[1]).abs() < 400.0
                };
                if run > 2.8 * w + 200.0 || near {
                    k = e;
                    continue;
                }
                out.push([p[0], p[1], d[0], d[1], r.class as u8 as f64, roads::crossing_kind(r.class, w) as u8 as f64, w]);
                k = e;
            }
        }
        out
    }

    pub(super) fn narrow_crossing(&self, a: [f64; 2], b: [f64; 2], cache: &crate::lod::rivers::CrossingCache, hits: &mut Vec<([f64; 2], f64)>) {
        let Some((_, w)) = self.rivers.crossing_level(a, b, 0.0, self.cell_ft, cache) else { return };
        let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
        if dx * dx + dy * dy < 40.0 * 40.0 {
            hits.push(([0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])], w));
            return;
        }
        let m = [0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])];
        self.narrow_crossing(a, m, cache, hits);
        self.narrow_crossing(m, b, cache, hits);
    }

    /// Features + river polylines for labels and vector rendering, as JSON.
    pub fn overlay_json(&self) -> String {
        let o = match &self.extra {
            Some(e) => serde_json::to_string(&e.overlay).expect("serializable"),
            None => "{\"features\":[]}".into(),
        };
        match o.strip_suffix('}') {
            Some(head) => {
                // (The ferries' water legs are entries of their own, `c` 3.)
                let (lanes, fer) = (sealanes::overlay_json(&self.sea_lanes), ferries::overlay_entries(self));
                let lanes = if fer.is_empty() { lanes } else { format!("{}{}{fer}]", &lanes[..lanes.len() - 1], if lanes.len() > 2 { "," } else { "" }) };
                let bridges = self.bridge_marks().iter().map(|b| format!("[{:.0},{:.0},{:.2},{:.2},{},{},{:.0}]", b[0], b[1], b[2], b[3], b[4], b[5], b[6])).collect::<Vec<_>>().join(",");
                let craters = self.craters.iter().map(|c| format!("[{:.0},{:.0},{:.0},{:.1},{:.1},{:.6}]", c.x, c.y, c.r, c.r * volcano::LAVA_SHARE, c.r * volcano::SCORCH_SHARE, c.phase())).collect::<Vec<_>>().join(",");
                format!("{head},\"sea_lanes\":{lanes},\"bridges\":[{bridges}],\"craters\":[{craters}]}}")
            }
            None => o,
        }
    }
}
