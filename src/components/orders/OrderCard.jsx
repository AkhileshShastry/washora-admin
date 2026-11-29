import {
  CalendarDays,
  CheckCircle2,
  Download,
  Edit3,
  IndianRupee,
  Phone,
  Trash2,
  UserRound,
} from "lucide-react";
import { useState } from "react";
import { formatCurrency, formatDate } from "../../utils/helpers";
import { downloadInvoice } from "../../services/invoiceService";
import { hasPendingPricing } from "../../utils/calculations";
import { ORDER_STATUSES, PAYMENT_STATUSES } from "../../utils/statuses";
import { StatusPill } from "../common/StatusPill";
import { TicketPhoto } from "./TicketPhoto";

export function OrderCard({ order, ticketUser, onEdit, onDelete, onStatusChange }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fromApp = order.source === "app";
  const priced = !fromApp || !hasPendingPricing(order.items);
  const canDownload = priced && Boolean(order.receiptId);
  const phone = String(order.phone || "").replace(/\D/g, "");
  const contactNumber = fromApp && phone.length === 10 ? `91${phone}` : phone;
  const serviceSummary = (order.items || [])
    .map((item) => `${item.quantity} x ${item.serviceType}`)
    .join(", ");
  const requestedServices = (order.requestedServices || []).map(({ label, quantity }) => `${quantity} × ${label}`).join(", ");

  async function run(action) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(cause.message || "Could not update this order.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="order-card">
      <div className={`order-channel order-channel--${fromApp ? "app" : "whatsapp"}`}>
        {fromApp ? "App" : "WhatsApp"}
      </div>
      <div className="order-card__top">
        <div>
          <span className="eyebrow">{order.receiptId || "Order ID pending"}</span>
          <h3>{order.customerName}</h3>
        </div>
        <strong className={priced ? undefined : "order-card__pending"}>
          {priced ? formatCurrency(order.totalAmount) : "Pricing pending"}
        </strong>
      </div>

      <div className="order-card__meta">
        <span>
          <CalendarDays size={15} />
          {formatDate(order.orderDate)}
        </span>
        <span>
          <UserRound size={15} />
          {[order.area || order.address, order.pincode].filter(Boolean).join(", ") || "No area"}
        </span>
        <span>
          <IndianRupee size={15} />
          {order.paymentMode || "Mode pending"}
        </span>
        {order.deliveryCharge ? (
          <span>
            <IndianRupee size={15} />
            {formatCurrency(order.deliveryCharge)} delivery
            {order.routeDistanceKm ? ` (${Number(order.routeDistanceKm).toFixed(1)} km)` : ""}
          </span>
        ) : null}
      </div>

      <p className="order-card__services">{serviceSummary || requestedServices || order.serviceType || "No items"}</p>
      {fromApp ? (
        <div className="app-order-details">
          <p>Requested pickup {formatDate(order.pickupDate)} · {order.pickupWindow}</p>
          {serviceSummary && requestedServices ? <p><strong>Requested services </strong>{requestedServices}</p> : null}
          {order.comment ? <p className="pickup-ticket__comment"><strong>Customer comment </strong>{order.comment}</p> : null}
          {order.photoCount > 0 ? (
            <TicketPhoto user={ticketUser} reference={order.appReference} receiptId={order.receiptId} count={order.photoCount} />
          ) : null}
        </div>
      ) : null}
      {error ? <p className="error-banner" role="alert">{error}</p> : null}

      <footer className="order-card__footer">
        <div className="order-card__status">
          <StatusPill value={order.orderStatus} />
          <StatusPill value={order.paymentStatus} />
        </div>

        <div className="order-card__controls">
          <label>
            <span>Order</span>
            <select
              value={order.orderStatus}
              disabled={busy}
              onChange={(event) => {
                const orderStatus = event.target.value;
                void run(() => onStatusChange(order.id, { orderStatus }));
              }}
            >
              {ORDER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span>Payment</span>
            <select
              value={order.paymentStatus}
              disabled={busy}
              onChange={(event) => {
                const paymentStatus = event.target.value;
                void run(() => onStatusChange(order.id, { paymentStatus }));
              }}
            >
              {PAYMENT_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="order-card__actions">
          {contactNumber ? (
            <>
              <a className="icon-button" href={`tel:${fromApp ? "+" : ""}${contactNumber}`} title="Call customer">
                <Phone size={18} />
              </a>
              <a className="icon-button icon-button--success" href={`https://wa.me/${contactNumber}`} title="WhatsApp customer">
                <CheckCircle2 size={18} />
              </a>
            </>
          ) : null}
          <button className="icon-button" type="button" disabled={busy} onClick={() => onEdit(order)} title="Edit order">
            <Edit3 size={18} />
          </button>
          <button className="icon-button" type="button" disabled={!canDownload} onClick={() => downloadInvoice(order)}
            title={canDownload ? "Download invoice" : "An order ID and priced items are required for an invoice"}>
            <Download size={18} />
          </button>
          <button className="icon-button icon-button--danger" type="button" disabled={busy}
            onClick={() => {
              if (!fromApp || window.confirm("Cancel this app order? The customer will see it as cancelled.")) {
                void run(() => onDelete(order.id));
              }
            }} title={fromApp ? "Cancel order" : "Delete order"}>
            <Trash2 size={18} />
          </button>
        </div>
      </footer>
    </article>
  );
}
