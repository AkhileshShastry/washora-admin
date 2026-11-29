import { Image, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { requestAppBooking } from "../../services/appBookings";

export function TicketPhoto({ user, reference, receiptId, count }) {
  const dialog = useRef(null);
  const title = useId();
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [photo, setPhoto] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    let objectUrl;
    requestAppBooking(user, "ticket-photo", { query: { reference, index }, signal: controller.signal })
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
  }, [open, reference, index, user]);

  function selectPhoto(position) {
    setPhoto("");
    setError("");
    setIndex(position);
  }

  function showPhoto() {
    selectPhoto(0);
    dialog.current.showModal();
    setOpen(true);
  }

  return (
    <>
      <button type="button" className="secondary-button order-photo-button" aria-haspopup="dialog" onClick={showPhoto}>
        <Image size={16} aria-hidden="true" />
        {count === 1 ? "View photo" : `View ${count} photos`}
      </button>
      <dialog className="order-photo-dialog" ref={dialog} aria-labelledby={title} onClose={() => setOpen(false)}>
        <header className="order-photo-dialog__header">
          <h2 id={title}>Pickup {count === 1 ? "photo" : "photos"}{receiptId ? ` · ${receiptId}` : ""}</h2>
          <button type="button" className="icon-button" autoFocus aria-label="Close photo dialog" onClick={() => dialog.current.close()}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        {open && error ? <p className="error-banner" role="alert">{error}</p> : null}
        {open && !error && !photo ? <p role="status">Loading photo…</p> : null}
        {open && photo ? <img src={photo} alt={`Customer photo ${index + 1}`} /> : null}
        {count > 1 ? (
          <div className="order-photo-dialog__navigation">
            <button className="secondary-button" type="button" disabled={index === 0} onClick={() => selectPhoto(index - 1)}>Previous</button>
            <span role="status">{index + 1} of {count}</span>
            <button className="secondary-button" type="button" disabled={index === count - 1} onClick={() => selectPhoto(index + 1)}>Next</button>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
