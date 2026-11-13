import { useEffect, useState } from "react";

const readModeFromHash = () =>
  window.location.hash === "#signup" ? "signup" : "login";

/**
 * Keeps the active tab ("login" | "signup") in sync with the URL hash,
 * so the browser back button and shared links both work.
 */
export default function useAuthMode() {
  const [mode, setMode] = useState(readModeFromHash);

  useEffect(() => {
    const handleHashChange = () => setMode(readModeFromHash());
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  const changeMode = (nextMode) => {
    window.location.hash = nextMode;
    setMode(nextMode);
  };

  return [mode, changeMode];
}
