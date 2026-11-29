import { Center, Loader } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import type { AppState } from "../../src/api.js";
import { invalidateSession, signedOutEvent } from "./api";
import { Dashboard } from "./Dashboard";
import { Login } from "./Login";
import { Shell } from "./Shell";
import { createStateReader } from "./state";

/** Poll the server's state; the browser keeps no copy of settings or credentials. */
export function App() {
  const [state, setState] = useState<AppState>();
  const [signedOut, setSignedOut] = useState(false);
  const [reader] = useState(createStateReader);

  const signOut = useCallback(() => {
    reader.stop();
    invalidateSession();
    setState(undefined);
    setSignedOut(true);
  }, [reader]);
  const refresh = useCallback(
    (replace = true) => reader.refresh(replace, setState, signOut),
    [reader, signOut],
  );

  useEffect(() => {
    window.addEventListener(signedOutEvent, signOut);
    return () => window.removeEventListener(signedOutEvent, signOut);
  }, [signOut]);
  useEffect(() => {
    if (signedOut) return;
    reader.start();
    void refresh(false);
    const timer = setInterval(() => void refresh(false), 2000);
    return () => {
      clearInterval(timer);
      reader.stop();
    };
  }, [signedOut, reader, refresh]);

  if (signedOut)
    return (
      <Shell>
        <Login onSignedIn={() => setSignedOut(false)} />
      </Shell>
    );
  if (!state)
    return (
      <Center h="100vh">
        <Loader />
      </Center>
    );
  return (
    <Shell signedIn>
      <Dashboard state={state} refresh={refresh} />
    </Shell>
  );
}
