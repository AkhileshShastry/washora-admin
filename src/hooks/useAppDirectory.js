import { useCallback, useEffect, useState } from "react";
import { readAppDirectory } from "../services/appBookings";

const empty = { orders: [], customers: [], error: "" };

export function useAppDirectory(user) {
  const [directory, setDirectory] = useState({ ...empty, uid: null });
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (!user?.getIdToken) return undefined;
    const controller = new AbortController();
    readAppDirectory(user, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setDirectory({ ...data, uid: user.uid, error: "" });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setDirectory({ ...empty, uid: user.uid, error: error.message });
      });
    return () => controller.abort();
  }, [user, revision]);

  useEffect(() => {
    function refreshWhenVisible() {
      if (document.visibilityState === "visible") refresh();
    }
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => document.removeEventListener("visibilitychange", refreshWhenVisible);
  }, [refresh]);

  return { ...(user?.uid && directory.uid === user.uid ? directory : empty), refresh };
}
