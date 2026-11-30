//! `roomd create [--data DIR] [--name NAME]`: makes a room, prints its id, GM key and invite.
//! `roomd invite ROOM [--data DIR]`: gives a room a new invite (the old one stops admitting players).
//! `roomd set-password [--data DIR]`: stores the admin password read from stdin.
//! `roomd serve [--listen 127.0.0.1:7782] [--data DIR] [--open-create] [--app DIR] [--origin URL]... [--max-per-ip N] [--max-picture-mb N] [--quota-mb N] [--max-data-mb N] [--trust-proxy]`
//! Protocol, options and the environment it reads: `docs/roomd.md`.

use std::path::PathBuf;

use roomd::{Config, Server};

const USAGE: &str = "usage:
  roomd create [--data DIR] [--name NAME]   make a room (prints its id, GM key and invite)
  roomd invite ROOM [--data DIR]            new invite for a room (prints it)
  roomd set-password [--data DIR]           store the admin password (read from stdin)
  roomd serve [--listen ADDR] [--data DIR] [--app DIR] [--origin URL]... [--max-per-ip N]
              [--max-picture-mb N] [--quota-mb N] [--max-data-mb N] [--trust-proxy] [--open-create]
defaults: --listen 127.0.0.1:7782, --data ./roomd-data, --max-per-ip 64, --max-picture-mb 5, --quota-mb 500 (pictures, worlds and play), --max-data-mb 0 (no cap)
  --open-create   anyone may make rooms without signing in: for development only
  --trust-proxy   take the client address from CF-Connecting-IP / X-Forwarded-For
environment: ROOMD_PUBLIC_URL, ROOMD_ADMIN_PASSWORD (first start), ROOMD_DISCORD_CLIENT_ID/SECRET,
  ROOMD_GOOGLE_CLIENT_ID/SECRET (see docs/roomd.md)";

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let arg = |name: &str| args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned();
    let flag = |name: &str| args.iter().any(|a| a == name);
    let data = PathBuf::from(arg("--data").unwrap_or_else(|| "roomd-data".into()));
    match args.first().map(String::as_str) {
        Some("create") => {
            let db = roomd::db::Db::open(&data).unwrap_or_else(|e| fail(&format!("can't open {}: {e}", data.display())));
            let name = arg("--name").unwrap_or_default();
            let r = roomd::create_room(&db, None, &roomd::clean_name(&name, 64)).unwrap_or_else(|e| fail(&format!("can't make a room: {e}")));
            println!("room   {}", r.id);
            println!("gm key {}", r.key);
            println!("invite {}", r.invite);
        }
        Some("invite") => {
            let room = args.get(1).filter(|a| !a.starts_with("--")).unwrap_or_else(|| fail("invite takes a room id"));
            let db = roomd::db::Db::open(&data).unwrap_or_else(|e| fail(&format!("can't open {}: {e}", data.display())));
            if db.room(room).ok().flatten().is_none() {
                fail(&format!("no room {room}"));
            }
            let invite = roomd::random_id(32);
            db.set_invite(room, &roomd::key_hash(&invite)).unwrap_or_else(|e| fail(&format!("can't store it: {e}")));
            println!("invite {invite}");
        }
        Some("set-password") => {
            let mut pw = String::new();
            std::io::stdin().read_line(&mut pw).unwrap_or_else(|e| fail(&format!("can't read stdin: {e}")));
            let pw = pw.trim_end_matches(['\r', '\n']);
            if pw.chars().count() < 8 {
                fail("the password needs at least 8 characters");
            }
            let db = roomd::db::Db::open(&data).unwrap_or_else(|e| fail(&format!("can't open {}: {e}", data.display())));
            roomd::auth::set_password(&db, pw).unwrap_or_else(|e| fail(&format!("can't store it: {e}")));
            println!("admin password stored in {}", data.display());
        }
        Some("serve") => {
            let listen = arg("--listen").unwrap_or_else(|| "127.0.0.1:7782".into());
            let mut cfg = Config::new(data.clone()).with_env();
            cfg.open_create = flag("--open-create");
            cfg.trust_proxy = flag("--trust-proxy");
            if !cfg.providers.is_empty() && cfg.public_url.is_none() {
                eprintln!("roomd: sign-in providers need ROOMD_PUBLIC_URL; they stay off");
            }
            cfg.app = arg("--app").map(PathBuf::from);
            cfg.origins = args.windows(2).filter(|w| w[0] == "--origin").map(|w| w[1].clone()).collect();
            if let Some(n) = arg("--max-per-ip") {
                cfg.max_per_ip = n.parse().unwrap_or_else(|_| fail("--max-per-ip takes a number"));
            }
            if let Some(n) = arg("--max-picture-mb") {
                cfg.max_picture = n.parse::<usize>().ok().filter(|n| (1..=1024).contains(n)).unwrap_or_else(|| fail("--max-picture-mb takes a number of MB (1-1024)")) << 20;
            }
            if let Some(n) = arg("--quota-mb") {
                cfg.quota = n.parse::<u64>().unwrap_or_else(|_| fail("--quota-mb takes a number of MB")) << 20;
            }
            if let Some(n) = arg("--max-data-mb") {
                cfg.max_data = n.parse::<u64>().unwrap_or_else(|_| fail("--max-data-mb takes a number of MB")) << 20;
            }
            let server = Server::open(cfg).unwrap_or_else(|e| fail(&format!("can't open {}: {e}", data.display())));
            let rt = tokio::runtime::Runtime::new().expect("runtime");
            rt.block_on(async move {
                let listener = tokio::net::TcpListener::bind(&listen)
                    .await
                    .unwrap_or_else(|e| fail(&format!("can't listen on {listen}: {e}")));
                println!("roomd on {listen} (rooms at ws://{listen}/r/<room>), data in {}", data.display());
                let stop = async {
                    let _ = tokio::signal::ctrl_c().await;
                };
                if let Err(e) = roomd::serve(server, listener, stop).await {
                    fail(&format!("server: {e}"));
                }
            });
        }
        _ => {
            eprintln!("{USAGE}");
            std::process::exit(2);
        }
    }
}

fn fail(why: &str) -> ! {
    eprintln!("roomd: {why}");
    std::process::exit(1);
}
