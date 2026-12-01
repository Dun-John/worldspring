//! What the server keeps for its users: pictures are seen only by their uploader and by the people
//! of a room whose world or (shown) tokens refer to them, live or from stored play; an upload must be
//! the picture its id names and fit the quota; a world written over a stale revision is refused with
//! the current file, and a room's live edits become new revisions of the world it plays.

mod common;

use std::time::{Duration, Instant};

use common::{Client, Srv, start, start_in};
use reqwest::Method;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

fn id_of(b: &[u8]) -> String {
    Sha256::digest(b)[..16].iter().map(|b| format!("{b:02x}")).collect()
}

/// A PNG's signature and `n` bytes after it, different for each `salt`.
fn png(salt: u8, n: usize) -> Vec<u8> {
    let mut b = b"\x89PNG\r\n\x1a\n".to_vec();
    b.extend((0..n).map(|i| (i as u8).wrapping_mul(31) ^ salt));
    b
}

async fn upload(srv: &Srv, session: &str, id: &str, body: Vec<u8>) -> reqwest::Response {
    let url = format!("{}/api/assets/{id}", srv.base);
    srv.http.put(url).header("cookie", format!("roomd_session={session}")).header("x-requested-with", "x").body(body).send().await.unwrap()
}

/// A picture's status for a request with these headers.
async fn fetch(srv: &Srv, id: &str, headers: &[(&str, String)]) -> u16 {
    let mut rq = srv.http.get(format!("{}/api/assets/{id}", srv.base));
    for (k, v) in headers {
        rq = rq.header(*k, v);
    }
    rq.send().await.unwrap().status().as_u16()
}

fn world(sprite: &str, note: &str) -> Value {
    json!({ "gen_version": 66, "seed": 7, "params": {}, "edits": { "sprites": { sprite: { "name": "statue" } }, "notes": { "s:1": { "text": note } } } })
}

/// The admin signs in and makes a world and a room that plays it, and its GM window: their ids.
async fn table(srv: &Srv, admin: &str, w: Value) -> (String, String, String, Client) {
    let r: Value = srv.api(Method::POST, "/api/worlds", admin, Some(json!({ "name": "Vale", "file": w }))).await.json().await.unwrap();
    let wid = r["id"].as_str().unwrap().to_string();
    let r: Value = srv.api(Method::POST, "/api/rooms", admin, Some(json!({ "name": "Table", "world_id": wid }))).await.json().await.unwrap();
    assert_eq!((r["world_id"].as_str(), r["gen"].as_i64()), (Some(wid.as_str()), Some(66)));
    let (room, invite) = (r["room"].as_str().unwrap().to_string(), r["invite"].as_str().unwrap().to_string());
    let mut gm = Client::connect(srv.addr, &room, Some(admin), Some(&srv.base)).await;
    assert!(gm.gm_by_cookie().await);
    (wid, room, invite, gm)
}

/// A new seat in the room: its `X-Seat` header, after its `hello` was answered (the GM's snapshot is in).
async fn seat(srv: &Srv, room: &str, invite: &str) -> (String, Client) {
    let mut p = Client::connect(srv.addr, room, None, None).await;
    let j = p.join(json!({ "t": "join", "invite": invite, "name": "Pat" })).await;
    let x = format!("{room}.{}.{}", j["player"].as_str().unwrap(), j["token"].as_str().unwrap());
    p.send("p", json!({ "t": "hello" })).await;
    while p.next().await.unwrap()["m"]["t"] != "snapshot" {}
    (x, p)
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn pictures_reach_only_their_uploader_and_the_rooms_that_use_them() {
    let dir = tempfile::tempdir().unwrap();
    let srv = start_in(dir.path(), |_| {}).await;
    let admin = srv.login().await;
    let bob = srv.oauth("bob").await;
    let (sprite, shown, hidden, unused) = (png(1, 100), png(2, 100), png(3, 100), png(4, 100));
    let ids: Vec<String> = [&sprite, &shown, &hidden, &unused].iter().map(|b| id_of(b)).collect();
    for (id, b) in ids.iter().zip([sprite, shown, hidden, unused]) {
        assert_eq!(upload(&srv, &admin, id, b).await.status(), 200);
    }
    let (_, room, invite, mut gm) = table(&srv, &admin, world(&ids[0], "n")).await;
    let tok = |id: &str, img: &str, hidden: bool| json!({ "id": id, "name": id, "x": 0, "y": 0, "hidden": hidden, "image": format!("img-a-{img}") });
    let snap = json!({ "t": "snapshot", "world": world(&ids[0], "n"), "state": { "tokens": { "a": tok("a", &ids[1], false), "b": tok("b", &ids[2], true) } } });
    gm.send("gm", snap).await;
    let (x, _p) = seat(&srv, &room, &invite).await;
    // Another room's player.
    let (other, other_invite) = srv.room(&admin).await;
    let (ox, _op) = seat_plain(&srv, &other, &other_invite).await;

    let seat_h = |x: &str| vec![("x-seat", x.to_string())];
    let r = srv.http.get(format!("{}/api/assets/{}", srv.base, ids[0])).header("x-seat", &x).send().await.unwrap();
    assert_eq!(r.status(), 200);
    assert_eq!(r.headers()["content-type"], "image/png");
    assert_eq!(r.headers()["x-content-type-options"], "nosniff");
    assert_eq!(r.headers()["content-security-policy"], "sandbox");
    assert!(r.headers()["cache-control"].to_str().unwrap().contains("private"));
    assert_eq!(r.bytes().await.unwrap().len(), 108);
    assert_eq!(fetch(&srv, &ids[1], &seat_h(&x)).await, 200, "a shown token's picture");
    assert_eq!(fetch(&srv, &ids[2], &seat_h(&x)).await, 404, "a hidden token's picture");
    assert_eq!(fetch(&srv, &ids[3], &seat_h(&x)).await, 404, "a picture the room doesn't use");
    assert_eq!(fetch(&srv, &ids[2], &[("cookie", format!("roomd_session={admin}"))]).await, 200, "the uploader");
    assert_eq!(fetch(&srv, &ids[0], &[("cookie", format!("roomd_session={bob}"))]).await, 404, "another user");
    assert_eq!(fetch(&srv, &ids[0], &[("cookie", format!("roomd_session={bob}")), ("x-room", room.clone())]).await, 404, "another user naming the room");
    assert_eq!(fetch(&srv, &ids[0], &seat_h(&ox)).await, 404, "another room's player");
    let forged = format!("{room}.{}", ox.split_once('.').unwrap().1);
    assert_eq!(fetch(&srv, &ids[0], &seat_h(&forged)).await, 404, "another room's seat naming this room");
    assert_eq!(fetch(&srv, &ids[0], &[]).await, 404, "anonymous");

    // After a restart the rooms are not live: the same answers, from the stored play.
    drop((gm, _p, _op));
    srv.stop().await;
    let srv = start_in(dir.path(), |_| {}).await;
    assert_eq!(fetch(&srv, &ids[0], &seat_h(&x)).await, 200);
    assert_eq!(fetch(&srv, &ids[1], &seat_h(&x)).await, 200);
    assert_eq!(fetch(&srv, &ids[2], &seat_h(&x)).await, 404);
    assert_eq!(fetch(&srv, &ids[0], &seat_h(&ox)).await, 404);
    let head = srv.http.head(format!("{}/api/assets/{}", srv.base, ids[0])).header("x-seat", &x).send().await.unwrap();
    assert_eq!((head.status().as_u16(), head.headers()["content-length"].to_str().unwrap()), (200, "108"));
}

/// A seat in a room with no play stored.
async fn seat_plain(srv: &Srv, room: &str, invite: &str) -> (String, Client) {
    let mut p = Client::connect(srv.addr, room, None, None).await;
    let j = p.join(json!({ "t": "join", "invite": invite, "name": "Oz" })).await;
    (format!("{room}.{}.{}", j["player"].as_str().unwrap(), j["token"].as_str().unwrap()), p)
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn uploads_must_be_the_picture_they_name_and_fit_the_quota() {
    let dir = tempfile::tempdir().unwrap();
    let srv = start_in(dir.path(), |c| {
        c.quota = 3000;
        c.max_picture = 4096;
    })
    .await;
    let admin = srv.login().await;
    let (a, b) = (png(1, 1992), png(2, 1992));
    let status = |r: reqwest::Response| r.status().as_u16();
    assert_eq!(status(upload(&srv, &admin, &id_of(&b), a.clone()).await), 400, "another picture's id");
    assert_eq!(status(upload(&srv, &admin, &id_of(&a)[..16], a.clone()).await), 400, "a 64-bit (FNV) id");
    let text = b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>".to_vec();
    assert_eq!(status(upload(&srv, &admin, &id_of(&text), text).await), 415, "not a picture");
    let big = png(5, 5000);
    assert_eq!(status(upload(&srv, &admin, &id_of(&big), big).await), 413, "over the size limit");
    assert_eq!(status(upload(&srv, &admin, &id_of(&a), a.clone()).await), 200);
    assert_eq!(status(upload(&srv, &admin, &id_of(&a), a.clone()).await), 200, "the same picture again counts once");
    let r = upload(&srv, &admin, &id_of(&b), b.clone()).await;
    assert_eq!(r.status(), 413);
    assert_eq!(r.json::<Value>().await.unwrap(), json!({ "error": "quota", "used": 2000, "quota": 3000 }));
    // (Nothing refused was stored.)
    assert_eq!(fetch(&srv, &id_of(&b), &[("cookie", format!("roomd_session={admin}"))]).await, 404);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn stale_world_writes_are_refused_and_live_edits_bump_the_revision() {
    let (srv, _dir) = start().await;
    let admin = srv.login().await;
    let r: Value = srv.api(Method::POST, "/api/worlds", &admin, Some(json!({ "name": "Vale", "file": world("x", "first") }))).await.json().await.unwrap();
    let wid = r["id"].as_str().unwrap().to_string();
    let path = format!("/api/worlds/{wid}");
    let r = srv.api(Method::PUT, &path, &admin, Some(json!({ "file": world("x", "second"), "base_revision": 1 }))).await;
    assert_eq!(r.json::<Value>().await.unwrap(), json!({ "revision": 2 }));
    let r = srv.api(Method::PUT, &path, &admin, Some(json!({ "file": world("x", "stale"), "base_revision": 1 }))).await;
    assert_eq!(r.status(), 409);
    assert_eq!(r.json::<Value>().await.unwrap(), json!({ "revision": 2, "file": world("x", "second") }));

    // The world's table (its play state) is stored the same way, and goes with the world.
    let tp = format!("{path}/table");
    let r: Value = srv.api(Method::GET, &tp, &admin, None).await.json().await.unwrap();
    assert_eq!(r, json!({ "table": null, "revision": 0, "updated": 0 }));
    let r = srv.api(Method::PUT, &tp, &admin, Some(json!({ "table": { "tokens": 1 }, "base_revision": 0 }))).await;
    assert_eq!(r.json::<Value>().await.unwrap(), json!({ "revision": 1 }));
    let r = srv.api(Method::PUT, &tp, &admin, Some(json!({ "table": { "tokens": 2 }, "base_revision": 0 }))).await;
    assert_eq!(r.status(), 409);
    assert_eq!(r.json::<Value>().await.unwrap(), json!({ "revision": 1, "table": { "tokens": 1 } }));
    let r: Value = srv.api(Method::GET, &tp, &admin, None).await.json().await.unwrap();
    assert_eq!((&r["table"], &r["revision"]), (&json!({ "tokens": 1 }), &json!(1)));
    let r: Value = srv.api(Method::POST, "/api/worlds", &admin, Some(json!({ "name": "Gone", "file": world("y", "a") }))).await.json().await.unwrap();
    let gp = format!("/api/worlds/{}", r["id"].as_str().unwrap());
    srv.api(Method::PUT, &format!("{gp}/table"), &admin, Some(json!({ "table": {}, "base_revision": 0 }))).await;
    assert_eq!(srv.api(Method::DELETE, &gp, &admin, None).await.status(), 204);
    assert_eq!(srv.api(Method::GET, &format!("{gp}/table"), &admin, None).await.status(), 404);

    // While a game plays it, the room keeps the world: a library write is refused, not overwritten later.
    let r: Value = srv.api(Method::POST, "/api/rooms", &admin, Some(json!({ "name": "Table", "world_id": wid }))).await.json().await.unwrap();
    let room = r["room"].as_str().unwrap().to_string();
    let mut gm = Client::connect(srv.addr, &room, Some(&admin), Some(&srv.base)).await;
    assert!(gm.gm_by_cookie().await);
    let r = srv.api(Method::PUT, &path, &admin, Some(json!({ "file": world("x", "tab"), "base_revision": 2 }))).await;
    assert_eq!(r.status(), 409);
    assert_eq!(r.json::<Value>().await.unwrap(), json!({ "error": "hosted" }));

    // The GM plays it: its snapshot, then its edits, each a new revision once the room writes.
    let get = || async { srv.api(Method::GET, &path, &admin, None).await.json::<Value>().await.unwrap() };
    let until = |rev: i64| async move {
        let t = Instant::now();
        loop {
            let w = get().await;
            if w["revision"] == rev || t.elapsed() > Duration::from_secs(5) {
                return w;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
    };
    gm.send("gm", json!({ "t": "snapshot", "world": world("x", "live"), "state": { "tokens": {} } })).await;
    let w = until(3).await;
    assert_eq!((w["revision"].as_i64(), &w["file"]), (Some(3), &world("x", "live")));
    gm.send("gm", json!({ "t": "edits", "world": world("x", "edited") })).await;
    let w = until(4).await;
    assert_eq!((w["revision"].as_i64(), &w["file"]), (Some(4), &world("x", "edited")));
    let list: Value = srv.api(Method::GET, "/api/worlds", &admin, None).await.json().await.unwrap();
    assert_eq!(list["worlds"][0]["revision"], 4);
}
