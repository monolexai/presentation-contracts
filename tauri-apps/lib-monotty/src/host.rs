use std::io::{self, ErrorKind};

use lib_terminal_io::event::{self, Event};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HostWait {
    Lost,
    InputClosed,
    Idle,
    Ready,
}

pub fn wait_host(timeout_ms: i32) -> HostWait {
    #[cfg(unix)]
    {
        use std::os::unix::io::AsRawFd;
        wait_host_fds(libc::STDIN_FILENO, io::stdout().as_raw_fd(), timeout_ms)
    }
    #[cfg(not(unix))]
    {
        if timeout_ms > 0 {
            std::thread::sleep(std::time::Duration::from_millis(timeout_ms.max(0) as u64));
        }
        HostWait::Idle
    }
}

pub fn wait_host_fds(input_fd: i32, paint_fd: i32, timeout_ms: i32) -> HostWait {
    #[cfg(not(unix))]
    {
        let _ = (input_fd, paint_fd);
        wait_host(timeout_ms)
    }
    #[cfg(unix)]
    {
        let hangup = libc::POLLHUP | libc::POLLERR;
        let mut pfds = [
            libc::pollfd {
                fd: input_fd,
                events: libc::POLLIN | libc::POLLHUP | libc::POLLERR,
                revents: 0,
            },
            libc::pollfd {
                fd: paint_fd,
                events: libc::POLLHUP | libc::POLLERR,
                revents: 0,
            },
        ];
        let nfd: libc::nfds_t = if input_fd == paint_fd { 1 } else { 2 };
        let n = unsafe { libc::poll(pfds.as_mut_ptr(), nfd, timeout_ms) };
        if n < 0 {
            return if io::Error::last_os_error().kind() == ErrorKind::Interrupted {
                HostWait::Idle
            } else {
                HostWait::Lost
            };
        }
        let input = pfds[0];
        let paint = if nfd == 2 { pfds[1] } else { pfds[0] };
        if (paint.revents & hangup) != 0 {
            return HostWait::Lost;
        }
        if (input.revents & (hangup | libc::POLLNVAL)) != 0 {
            return HostWait::InputClosed;
        }
        if (input.revents & libc::POLLIN) != 0 {
            HostWait::Ready
        } else {
            HostWait::Idle
        }
    }
}

pub fn reset_inherited_signals() {
    #[cfg(unix)]
    unsafe {
        for signo in &[
            libc::SIGCHLD,
            libc::SIGHUP,
            libc::SIGINT,
            libc::SIGQUIT,
            libc::SIGTERM,
            libc::SIGALRM,
        ] {
            libc::signal(*signo, libc::SIG_DFL);
        }
        let empty_set: libc::sigset_t = std::mem::zeroed();
        libc::sigprocmask(libc::SIG_SETMASK, &empty_set, std::ptr::null_mut());
    }
}

pub fn read_event() -> io::Result<Event> {
    #[cfg(windows)]
    return event::read();
    #[cfg(unix)]
    loop {
        if event::poll(std::time::Duration::ZERO).unwrap_or(false) {
            return event::read();
        }
        match wait_host(-1) {
            HostWait::Lost | HostWait::InputClosed => {
                return Err(io::Error::new(ErrorKind::BrokenPipe, "host tty hung up"));
            }
            HostWait::Ready => return event::read(),
            HostWait::Idle => continue,
        }
    }
}

