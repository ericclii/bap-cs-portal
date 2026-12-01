import { useEffect, useRef } from "react";

export const rowId = (signupId: string) => `person-${signupId}`;
export const FOCUS_CLASS = "ring-2 ring-inset ring-crimson";

/** Scrolls to the person a link pointed at, once their row is on screen. */
export function useFocusRow(focusId: string | null, ready: boolean) {
  const done = useRef(false);
  useEffect(() => {
    if (!focusId || !ready || done.current) return;
    done.current = true;
    // After the page transition has settled.
    const timer = setTimeout(() => document.getElementById(rowId(focusId))?.scrollIntoView({ block: "center", behavior: "smooth" }), 250);
    return () => {
      clearTimeout(timer);
      done.current = false;
    };
  }, [focusId, ready]);
}
