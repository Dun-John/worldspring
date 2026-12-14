use crate::prelude::*;

/// `squares`: every town's main square (the market or civic square on its own patch; not part of
/// `all`). Per tier: its open area (sq ft), its short side (ft), how many are built on along some
/// sides (`squares::market_open`) and the buildings there; those under 6,000 sq ft or 70 ft across
/// as built on; squares left whole; and the kinds.
pub(crate) fn squares(ctx: &mut Ctx, r: &mut Report) {
    r.counts(&["main squares", "built on along some sides", "left whole", "built on but under 6,000 sq ft or 70 ft across", "towns with more than one town hall"]);
    let (world, t0) = (&ctx.ex.world, &ctx.ex.t0);
    let key = |f: u16| town::catalog::CATALOG[f as usize].key;
    for li in 0..town::layout_count(t0) {
        let l = town::layout(world, t0, li);
        if l.tier < worldgen::t0::settle::Tier::Town || l.site {
            continue;
        }
        let Some(pp) = l.plaza_patch else { continue };
        let Some(pl) = l.plazas.iter().find(|p| p.spot == town::places::Spot::Patch(pp)) else { continue };
        let tag = format!("L{li} {:?} ({:.0}, {:.0})", l.tier, centroid(&pl.pts)[0], centroid(&pl.pts)[1]);
        let a = area(&pl.pts).abs();
        let short = worldgen::town::geom::obb(&pl.pts).short;
        // (Its patch: the district outline round its middle; the buildings standing on it.)
        let mid = centroid(&pl.pts);
        let patch = l.districts.iter().filter(|d| contains(d, mid)).min_by(|a, b| area(a).abs().total_cmp(&area(b).abs()));
        let whole = patch.map_or(f64::MAX, |d| area(d).abs());
        let shops = patch.map_or(0, |d| l.buildings.iter().filter(|b| contains(d, centroid(&b.poly))).count());
        r.tally("main squares", 1);
        r.tally(&format!("kind {}", pl.kind.name()), 1);
        let t = format!("{:?}", l.tier);
        r.value(&format!("{t}: open area (sq ft)"), a, tag.clone());
        r.value(&format!("{t}: short side (ft)"), short, tag.clone());
        if whole < f64::MAX {
            r.value(&format!("{t}: open share of its patch"), a / whole, tag.clone());
        }
        if shops > 0 {
            r.tally("built on along some sides", 1);
            r.value(&format!("{t}: buildings on the square's patch"), shops as f64, tag.clone());
            let civic = patch.is_some_and(|d| {
                l.buildings.iter().any(|b| contains(d, centroid(&b.poly)) && b.func.is_some_and(|f| matches!(town::catalog::CATALOG[f as usize].key, "town_hall" | "merchant_guild" | "courthouse")))
            });
            r.tally(if civic { "with a landmark on the square" } else { "built on, no landmark" }, 1);
            if a < 6_000.0 || short < 70.0 {
                r.add("built on but under 6,000 sq ft or 70 ft across", a, tag.clone());
            }
        } else {
            r.tally("left whole", 1);
        }
        // (No town with two town halls.)
        let halls = l.buildings.iter().filter(|b| b.func.is_some_and(|f| key(f) == "town_hall")).count();
        if halls > 1 {
            r.add("towns with more than one town hall", halls as f64, tag.clone());
        }
    }
}
