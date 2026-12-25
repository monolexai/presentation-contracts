use std::io::{self, Read};
use std::process::ExitCode;

use lib_terminal_path::{path_exists, resolve_from_grid, rows_from_lines, rows_from_pty_bytes};

fn main() -> ExitCode {
    let mut row: usize = 0;
    let mut cols: u16 = 80;
    let mut feed = false;
    let mut check = false;
    let mut help = false;

    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "-h" | "--help" => help = true,
            "--feed" => feed = true,
            "--check" => check = true,
            "--row" => match args.next().and_then(|v| v.parse().ok()) {
                Some(v) => row = v,
                None => {
                    eprintln!("monotty-path: --row needs a number");
                    return ExitCode::from(2);
                }
            },
            "--cols" => match args.next().and_then(|v| v.parse().ok()) {
                Some(v) => cols = v,
                None => {
                    eprintln!("monotty-path: --cols needs a number");
                    return ExitCode::from(2);
                }
            },
            other => {
                eprintln!("monotty-path: unknown flag {other}");
                return ExitCode::from(2);
            }
        }
    }

    if help {
        print!("{HELP}");
        return ExitCode::SUCCESS;
    }

    let mut stdin = String::new();
    if let Err(err) = io::stdin().read_to_string(&mut stdin) {
        eprintln!("monotty-path: stdin: {err}");
        return ExitCode::from(2);
    }

    let rows = if feed {
        rows_from_pty_bytes(stdin.as_bytes(), cols, 24)
    } else {
        let lines: Vec<String> = stdin.split('\n').map(|s| s.to_string()).collect();
        rows_from_lines(&lines)
    };

    let path = resolve_from_grid(&rows, row);
    if path.is_empty() {
        eprintln!("monotty-path: no path");
        return ExitCode::from(1);
    }
    println!("{path}");
    if check && !path_exists(&path) {
        eprintln!("monotty-path: not on disk");
        return ExitCode::from(1);
    }
    ExitCode::SUCCESS
}

const HELP: &str = "\
monotty-path — resolve a filesystem path from terminal rows

  monotty-path [--row N] [--check]                 lines on stdin
  monotty-path --feed [--cols N] [--row N] [--check]

  --row N     selected row (default 0)
  --feed      parse stdin as PTY bytes through monotty's VTE
  --cols N    VTE width for --feed (default 80)
  --check     exit 1 if the resolved path is not on disk
";
