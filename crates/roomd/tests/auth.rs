//! Accounts and invites, through real sockets and a mock sign-in provider: only a room's owner is its
//! GM by cookie (and only from a trusted page); players need the room's invite, a rotated invite
//! admits no one new while seats rejoin with their token; a kicked seat stays out; a sign-in that
//! comes back with the wrong `state` is refused.

mod common;

use std::time::Duration;

use common::{Client, set_cookie, start};
use serde_json::{Value, json};

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn only_the_owner_is_gm_by_cookie_and_a_wrong_state_is_refused() {
    let (srv, _dir) = start().await;
    let admin = srv.login().await;
    let other = srv.oauth("bob").await;
    let (room, _) = srv.room(&admin).await;
    let base = srv.base.as_str();

    assert!(Client::connect(srv.addr, &room, Some(&admin), Some(base)).await.gm_by_cookie().await);
    assert!(!Client::connect(srv.addr, &room, Some(&other), Some(base)).await.gm_by_cookie().await, "another user");
    assert!(!Client::connect(srv.addr, &room, Some(&admin), Some("http://evil.example")).await.gm_by_cookie().await, "a foreign page");
    assert!(!Client::connect(srv.addr, &room, Some(&admin), None).await.gm_by_cookie().await, "no Origin");
    assert!(!Client::connect(srv.addr, &room, None, Some(base)).await.gm_by_cookie().await, "no session");
    // The room's endpoints are the owner's alone, and need a same-site request.
    assert_eq!(srv.api(reqwest::Method::GET, &format!("/api/rooms/{room}/players"), &other, None).await.status(), 404);
    let forged = srv.http.post(format!("{base}/api/rooms/{room}/invite")).header("cookie", format!("roomd_session={admin}")).header("origin", "http://evil.example").send().await.unwrap();
    assert_eq!(forged.status(), 403);

    // A sign-in that comes back with another state, or without this browser's cookie, is refused.
    let (state, cookie) = srv.oauth_start().await;
    let r = srv.oauth_callback("mallory", &format!("{state}x"), &cookie).await;
    assert_eq!(r.status(), 400);
    assert!(set_cookie(&r, "roomd_session").is_none());
    let r = srv.oauth_callback("mallory", &state, "someone-else").await;
    assert_eq!(r.status(), 400);
    assert!(set_cookie(&r, "roomd_session").is_none());
    // (The real one still goes through, once.)
    assert_eq!(srv.oauth_callback("carol", &state, &cookie).await.status(), 302);
    assert_eq!(srv.oauth_callback("carol", &state, &cookie).await.status(), 400);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn invites_admit_players_rotation_keeps_seats_and_kicked_seats_stay_out() {
    let (srv, _dir) = start().await;
    let admin = srv.login().await;
    let (room, invite) = srv.room(&admin).await;
    let mut gm = Client::connect(srv.addr, &room, Some(&admin), Some(&srv.base)).await;
    assert!(gm.gm_by_cookie().await);

    // Nothing but a join counts first, and a wrong invite is turned away.
    let mut x = Client::connect(srv.addr, &room, None, None).await;
    assert_eq!(x.join(json!({ "t": "join", "invite": "guess", "name": "X" })).await, json!({ "t": "join", "ok": false, "reason": "invite" }));
    assert!(x.next().await.is_none());

    let mut a = Client::connect(srv.addr, &room, None, None).await;
    let joined = a.join(json!({ "t": "join", "invite": invite, "name": "  Ann\u{7}ie  " })).await;
    assert_eq!(joined["t"], "joined");
    assert_eq!(joined["name"], "Annie");
    let (pa, token) = (joined["player"].as_str().unwrap().to_string(), joined["token"].as_str().unwrap().to_string());
    a.send("pa", json!({ "t": "hello" })).await;
    let hello = gm.next().await.unwrap();
    assert_eq!((hello["m"]["t"].as_str(), hello["player"].as_str(), hello["name"].as_str()), (Some("hello"), Some(pa.as_str()), Some("Annie")));

    // A new invite: the old one admits no one, the new one does, and the seat comes back by token.
    let r: Value = srv.api(reqwest::Method::POST, &format!("/api/rooms/{room}/invite"), &admin, None).await.json().await.unwrap();
    let fresh = r["invite"].as_str().unwrap();
    let mut b = Client::connect(srv.addr, &room, None, None).await;
    assert_eq!(b.join(json!({ "t": "join", "invite": invite, "name": "B" })).await["reason"], "invite");
    let mut c = Client::connect(srv.addr, &room, None, None).await;
    assert_eq!(c.join(json!({ "t": "join", "invite": fresh, "name": "C" })).await["t"], "joined");
    let mut a2 = Client::connect(srv.addr, &room, None, None).await;
    let back = a2.join(json!({ "t": "join", "player": pa, "token": token })).await;
    assert_eq!(back, json!({ "t": "joined", "player": pa, "name": "Annie" }));
    let mut bad = Client::connect(srv.addr, &room, None, None).await;
    assert_eq!(bad.join(json!({ "t": "join", "player": pa, "token": "wrong" })).await["reason"], "seat");

    // Kicked: its sockets close, the GM hears it go, its PC is given back, and its token no longer works.
    gm.send("gm", json!({ "t": "snapshot", "world": {}, "state": { "tokens": { "pc": { "id": "pc", "x": 0, "y": 0, "pc": true, "owner": pa } } } })).await;
    let r = srv.api(reqwest::Method::POST, &format!("/api/rooms/{room}/kick"), &admin, Some(json!({ "player": pa }))).await;
    assert_eq!(r.status(), 204);
    while a.next().await.is_some() {}
    while a2.next().await.is_some() {}
    let (mut byes, mut freed) = (0, 0);
    while let Ok(Some(e)) = tokio::time::timeout(Duration::from_millis(400), gm.next()).await {
        if e["m"]["t"] == "bye" && e["player"] == pa {
            byes += 1;
        }
        let t = &e["m"]["op"]["token"];
        if e["m"]["t"] == "op" && e["player"] == pa && t["id"] == "pc" && t.get("owner").is_none() {
            freed += 1;
        }
    }
    assert!(byes >= 1);
    assert_eq!(freed, 1);
    let mut again = Client::connect(srv.addr, &room, None, None).await;
    assert_eq!(again.join(json!({ "t": "join", "player": pa, "token": token })).await["reason"], "kicked");
    let list: Value = srv.api(reqwest::Method::GET, &format!("/api/rooms/{room}/players"), &admin, None).await.json().await.unwrap();
    let ann = list["players"].as_array().unwrap().iter().find(|p| p["id"] == pa).unwrap();
    assert_eq!(ann["kicked"], true);
    assert_eq!(ann["online"], false);
}
