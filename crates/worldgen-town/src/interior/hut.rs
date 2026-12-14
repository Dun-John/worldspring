//! The swamp hag's hut (0.67): a site of its own (`t0::settle::PoiKind::HagHut`, laid out by
//! `town::sites`), one hovel whose inside is a hovel's with a cauldron on its floor.

use super::*;

/// Whether layout `index` is a hag's hut's site.
pub fn is_hut(t0: &T0, index: usize) -> bool {
    index.checked_sub(t0.settlements.len()).and_then(|k| t0.pois.get(k)).is_some_and(|p| p.kind == crate::t0::settle::PoiKind::HagHut)
}

/// Puts a cauldron on the hut's floor: on a free square (no furniture, off the stairs and the doors'
/// squares), the one with the most open squares beside it (the stairs' among them) that cuts no open square
/// off from the stairs.
pub(super) fn cauldron(it: &mut Interior) {
    let (nx, ny, st) = (it.nx, it.ny, it.stairs);
    let lvl = &mut it.levels[it.entry_level];
    let marks: Vec<(bool, bool)> = (0..nx * ny)
        .map(|k| {
            let (x, y) = (k % nx, k / nx);
            let on = |ix: usize, iy: usize, w: usize, h: usize| x >= ix && x < ix + w && y >= iy && y < iy + h;
            (lvl.cells[k] >= 0 && !lvl.furniture.iter().any(|f| on(f.x as usize, f.y as usize, f.w as usize, f.h as usize)), !on(st[0], st[1], st[2], st[3]))
        })
        .collect();
    let (walk, free): (Vec<bool>, Vec<bool>) = marks.into_iter().map(|(w, off)| (w, w && off)).unzip();
    let by_door = |k: usize| {
        let (x, y) = ((k % nx) as f32, (k / nx) as f32);
        lvl.doors.iter().any(|d| {
            let m = [0.5 * (d.a[0] + d.b[0]), 0.5 * (d.a[1] + d.b[1])];
            m[0] >= x && m[0] <= x + 1.0 && m[1] >= y && m[1] <= y + 1.0
        })
    };
    let near = |k: usize| -> Vec<usize> {
        let (x, y) = (k % nx, k / nx);
        let mut v = Vec::new();
        if x > 0 { v.push(k - 1) }
        if x + 1 < nx { v.push(k + 1) }
        if y > 0 { v.push(k - nx) }
        if y + 1 < ny { v.push(k + nx) }
        v
    };
    // (The open squares reached from the stairs, or the first open square, leaving `skip` out.)
    let start = (0..nx * ny).find(|&k| walk[k] && !free[k]).or_else(|| (0..nx * ny).find(|&k| walk[k]));
    let reach = |skip: usize| {
        let mut seen = vec![false; nx * ny];
        let Some(s) = start.filter(|&s| s != skip) else { return seen };
        let mut todo = vec![s];
        seen[s] = true;
        while let Some(k) = todo.pop() {
            for q in near(k) {
                if walk[q] && q != skip && !seen[q] {
                    seen[q] = true;
                    todo.push(q);
                }
            }
        }
        seen
    };
    // (Whether a cauldron on `c` cuts no square off that was reached before: a hovel whose
    // furniture already shuts a corner off keeps it so, and still gets its cauldron.)
    let before = reach(usize::MAX);
    let whole = |c: usize| {
        let now = reach(c);
        (0..nx * ny).all(|k| k == c || !before[k] || now[k])
    };
    let mut spots: Vec<(usize, usize)> = (0..nx * ny).filter(|&k| free[k] && !by_door(k)).map(|k| (near(k).iter().filter(|&&q| walk[q]).count(), k)).collect();
    spots.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
    if let Some(&(_, k)) = spots.iter().find(|&&(_, k)| whole(k)) {
        super::furnish::push_item(&mut lvl.furniture, "cauldron", k % nx, k / nx);
    }
}
