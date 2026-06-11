import { useEffect, useRef } from "react";

/**
 * Logs the user out after N ms of inactivity.
 * Listens to mousemove/keydown/click/touchstart/scroll.
 * Also re-checks on visibilitychange so a long backgrounded tab fires immediately on return.
 */
export default function useIdleLogout({ timeoutMs = 20 * 60 * 1000, onIdle }) {
  const lastActive = useRef(Date.now());
  const timerRef = useRef(null);

  useEffect(() => {
    if (typeof onIdle !== "function") return undefined;

    const fire = () => {
      // Guard: only fire once
      if (timerRef.current === "fired") return;
      timerRef.current = "fired";
      onIdle();
    };

    const schedule = () => {
      const remaining = timeoutMs - (Date.now() - lastActive.current);
      if (timerRef.current && timerRef.current !== "fired") clearTimeout(timerRef.current);
      if (remaining <= 0) { fire(); return; }
      timerRef.current = setTimeout(fire, remaining);
    };

    const onActivity = () => {
      if (timerRef.current === "fired") return;
      lastActive.current = Date.now();
      schedule();
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        // If we were idle past the limit while hidden, fire now.
        if (Date.now() - lastActive.current >= timeoutMs) { fire(); return; }
        schedule();
      }
    };

    const events = ["mousemove", "keydown", "click", "touchstart", "scroll"];
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    document.addEventListener("visibilitychange", onVisibility);
    schedule();

    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity));
      document.removeEventListener("visibilitychange", onVisibility);
      if (timerRef.current && timerRef.current !== "fired") clearTimeout(timerRef.current);
    };
  }, [timeoutMs, onIdle]);
}
