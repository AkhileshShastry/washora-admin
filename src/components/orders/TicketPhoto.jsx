import { useEffect, useState } from "react";
import { requestAppBooking } from "../../services/appBookings";

export function TicketPhoto({ user, reference }) {
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    let objectUrl;
    requestAppBooking(user, "ticket-photo", { query: { reference }, signal: controller.signal })
      .then((response) => response.blob())
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setPhoto(objectUrl);
      })
      .catch((cause) => { if (!controller.signal.aborted) setError(cause.message); });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, reference, user]);

  function toggle() {
    setPhoto("");
    setError("");
    setOpen(!open);
  }

  return (
    <div className="pickup-ticket__photo">
      <button type="button" className="secondary-button" aria-expanded={open} onClick={toggle}>
        {open ? "Hide photo" : "View photo"}
      </button>
      {open && error ? <p className="error-banner" role="alert">{error}</p> : null}
      {open && !error && !photo ? <p role="status">Loading photo…</p> : null}
      {open && photo ? <img src={photo} alt="Photo attached by the customer" /> : null}
    </div>
  );
}
