import { Bell } from "lucide-react";
import { useEffect, useState } from "react";
import { disableOrderPush, enableOrderPush, getOrderPushSubscription, prepareOrderPush, supportsOrderPush } from "../../services/orderPush";

export function OrderNotifications({ user }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [setup, setSetup] = useState(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!user?.getIdToken || !supportsOrderPush || import.meta.env.DEV) return undefined;
    let active = true;
    getOrderPushSubscription().then((subscription) => {
      if (active) setEnabled(Boolean(subscription));
    }).catch(() => {});
    prepareOrderPush(user).then((result) => {
      if (active) setSetup(result);
    }).catch((error) => {
      if (active) setMessage(error.message || "Could not prepare order alerts.");
    });
    return () => { active = false; };
  }, [user, revision]);

  async function toggle() {
    setBusy(true);
    setMessage("");
    try {
      await (enabled ? disableOrderPush(user) : enableOrderPush(user, setup));
      setMessage(enabled ? "Order alerts are off on this device." : "Order alerts are on for this device.");
    } catch (error) {
      setMessage(error.message || "Could not update order alerts.");
    } finally {
      setEnabled(Boolean(await getOrderPushSubscription().catch(() => null)));
      setBusy(false);
    }
  }

  if (!user?.getIdToken || import.meta.env.DEV) return null;
  if (!supportsOrderPush) {
    return <p className="order-notifications">On iPhone or iPad, open Washora Admin from the Home Screen to enable order alerts.</p>;
  }

  return (
    <div className="order-notifications">
      <button type="button" className="secondary-button" onClick={toggle} disabled={busy || (!enabled && !setup)}>
        <Bell size={16} aria-hidden="true" />
        {enabled ? "Turn off order alerts" : "Enable order alerts"}
      </button>
      {message ? <span role="status">{message}</span> : null}
      {!setup && message ? (
        <button type="button" className="secondary-button" onClick={() => { setMessage(""); setRevision((value) => value + 1); }}>Retry</button>
      ) : null}
    </div>
  );
}
