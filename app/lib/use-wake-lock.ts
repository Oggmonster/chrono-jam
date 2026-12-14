import { useEffect } from "react";

/**
 * Keeps the screen on while the host runs a game. The host's browser drives the round clock and the
 * music, and phones suspend both as soon as the screen locks.
 */
export function useWakeLock() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) {
      return;
    }

    let disposed = false;
    let lock: WakeLockSentinel | null = null;

    const acquire = async () => {
      if (disposed || document.visibilityState !== "visible" || (lock && !lock.released)) {
        return;
      }

      try {
        const next = await navigator.wakeLock.request("screen");
        if (disposed) {
          void next.release();
          return;
        }
        lock = next;
      } catch {
        // Denied in low power mode, or before the first interaction. Retried on the next tap.
      }
    };

    const onWake = () => void acquire();
    void acquire();
    document.addEventListener("visibilitychange", onWake);
    document.addEventListener("click", onWake);

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onWake);
      document.removeEventListener("click", onWake);
      void lock?.release();
    };
  }, []);
}
