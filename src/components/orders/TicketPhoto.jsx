import { Image, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { requestAppBooking } from "../../services/appBookings";

export function TicketPhoto({ user, reference, receiptId }) {
  const dialog = useRef(null);
  const title = useId();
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

  function showPhoto() {
    setPhoto("");
    setError("");
    dialog.current.showModal();
    setOpen(true);
  }

  return (
    <>
      <button type="button" className="secondary-button order-photo-button" aria-haspopup="dialog" onClick={showPhoto}>
        <Image size={16} aria-hidden="true" />
        View photo
      </button>
      <dialog className="order-photo-dialog" ref={dialog} aria-labelledby={title} onClose={() => setOpen(false)}>
        <header className="order-photo-dialog__header">
          <h2 id={title}>{receiptId ? `Pickup photo · ${receiptId}` : "Pickup photo"}</h2>
          <button type="button" className="icon-button" autoFocus aria-label="Close photo" onClick={() => dialog.current.close()}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        {open && error ? <p className="error-banner" role="alert">{error}</p> : null}
        {open && !error && !photo ? <p role="status">Loading photo…</p> : null}
        {open && photo ? <img src={photo} alt="Photo attached by the customer" /> : null}
      </dialog>
    </>
  );
}
