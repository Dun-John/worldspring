//! `roomd create [--data DIR]`: makes a room, prints its id and GM key.
//! `roomd serve [--listen 127.0.0.1:7782] [--data DIR] [--open-create] [--app DIR] [--origin URL]... [--max-per-ip N]`
//! Protocol and options: `docs/roomd.md`.

use std::path::PathBuf;

use roomd::{Config, Server};

const USAGE: &str = "usage:
  roomd create [--data DIR]
  roomd serve [--listen ADDR] [--data DIR] [--open-create] [--app DIR] [--origin URL]... [--max-per-ip N]
defaults: --listen 127.0.0.1:7782, --data ./roomd-data, --max-per-ip 64";

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let arg = |name: &str| args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned();
    let flag = |name: &str| args.iter().any(|a| a == name);
    let data = PathBuf::from(arg("--data").unwrap_or_else(|| "roomd-data".into()));
    match args.first().map(String::as_str) {
        Some("create") => {
            let db = roomd::db::Db::open(&data).unwrap_or_else(|e| fail(&format!("can't open {}: {e}", data.display())));
            let (room, key) = roomd::create_room(&db).unwrap_or_else(|e| fail(&format!("can't make a room: {e}")));
            println!("room   {room}");
            println!("gm key {key}");
        }
        Some("serve") => {
            let listen = arg("--listen").unwrap_or_else(|| "127.0.0.1:7782".into());
            let mut cfg = Config::new(data.clone());
            cfg.open_create = flag("--open-create");
            cfg.app = arg("--app").map(PathBuf::from);
            cfg.origins = args.windows(2).filter(|w| w[0] == "--origin").map(|w| w[1].clone()).collect();
            if let Some(n) = arg("--max-per-ip") {
                cfg.max_per_ip = n.parse().unwrap_or_else(|_| fail("--max-per-ip takes a number"));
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
