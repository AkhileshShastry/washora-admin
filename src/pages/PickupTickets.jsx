import { useCallback, useEffect, useState } from "react";
import { EmptyState } from "../components/common/EmptyState";
import { StatusPill } from "../components/common/StatusPill";
import { formatDate } from "../utils/helpers";

const ticketApi = import.meta.env.VITE_WASHORA_TICKET_API_URL || "https://washora-user.vercel.app";

async function requestTicket(user, path, query, signal) {
  if (!user?.getIdToken) throw new Error("Sign in with a staff account to view pickup tickets.");
  const url = new URL(path, ticketApi);
  Object.entries(query).forEach(([name, value]) => {
    if (value) url.searchParams.set(name, value);
  });
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${await user.getIdToken()}` },
    credentials: "omit",
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || "The pickup-ticket service is unavailable.");
  }
  return response;
}

function TicketPhoto({ user, reference }) {
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    let objectUrl;
    requestTicket(user, "/api/admin/ticket-photo", { reference }, controller.signal)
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

export function PickupTickets({ user }) {
  const [tickets, setTickets] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [request, setRequest] = useState({ before: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    requestTicket(user, "/api/admin/tickets", { before: request.before }, controller.signal)
      .then((response) => response.json())
      .then((data) => {
        if (controller.signal.aborted) return;
        setTickets((previous) => request.before ? [...previous, ...data.tickets] : data.tickets);
        setNextCursor(data.nextCursor);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(cause.message || "Could not load pickup tickets.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [request, user]);

  const load = useCallback((before) => {
    setError("");
    setLoading(true);
    setRequest({ before });
  }, []);

  useEffect(() => {
    function refreshWhenVisible() {
      if (document.visibilityState === "visible") load(null);
    }
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => document.removeEventListener("visibilitychange", refreshWhenVisible);
  }, [load]);

  return (
    <section className="page-stack" aria-label="Pickup tickets">
      <div className="toolbar pickup-ticket__toolbar">
        <h2>Pickup tickets</h2>
        <button className="secondary-button" type="button" disabled={loading} onClick={() => load(null)}>Refresh</button>
      </div>
      {error ? <p className="error-banner" role="alert">{error}</p> : null}
      {loading ? <p role="status">Loading pickup tickets…</p> : null}
      {!loading && !error && !tickets.length ? (
        <EmptyState title="No pickup tickets" detail="New requests from the customer app will appear here." />
      ) : null}
      {tickets.length ? (
        <div className="order-grid">
          {tickets.map((ticket) => (
            <article className="order-card pickup-ticket" key={ticket.reference}>
              <header className="order-card__top">
                <div>
                  <span className="eyebrow">{ticket.reference}</span>
                  <h3>{ticket.name}</h3>
                </div>
                <StatusPill value={ticket.status} />
              </header>
              <p className="order-card__services">{ticket.service}</p>
              <dl className="pickup-ticket__details">
                <div><dt>Requested pickup</dt><dd>{formatDate(ticket.pickupDate)} · {ticket.pickupWindow}</dd></div>
                <div><dt>Pickup address</dt><dd>{ticket.address}, {ticket.pincode}</dd></div>
                <div><dt>Mobile</dt><dd><a href={`tel:+91${ticket.phone}`}>{ticket.phone}</a></dd></div>
                {ticket.comment ? <div><dt>Customer comment</dt><dd className="pickup-ticket__comment">{ticket.comment}</dd></div> : null}
              </dl>
              {ticket.hasPhoto ? <TicketPhoto user={user} reference={ticket.reference} /> : null}
            </article>
          ))}
        </div>
      ) : null}
      {nextCursor ? (
        <button className="secondary-button" type="button" disabled={loading} onClick={() => load(nextCursor)}>
          Load older tickets
        </button>
      ) : null}
    </section>
  );
}
