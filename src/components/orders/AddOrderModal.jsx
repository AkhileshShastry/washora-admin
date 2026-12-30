import { Plus, Save, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { calculateOrderTotals, hasPendingPricing } from "../../utils/calculations";
import {
  calculateDeliveryCharge,
  calculateFuelCostPerKm,
  calculateRouteDistanceKm,
} from "../../utils/distance";
import { formatCurrency, formatReceiptId, receiptNumber, toInputDate } from "../../utils/helpers";
import {
  ORDER_STATUSES,
  PAYMENT_MODES,
  PAYMENT_STATUSES,
  REFERRAL_SOURCES,
  STAFF_MEMBERS,
} from "../../utils/statuses";

function createLine(price) {
  return {
    id: crypto?.randomUUID?.() || `${Date.now()}`,
    serviceType: price?.serviceType || "",
    quantity: 1,
    customerPrice: price?.customerPrice ?? "",
    dhobiCost: price?.dhobiCost ?? 0,
  };
}

function createDraft(order, priceItems) {
  if (order) {
    return {
      ...order,
      orderDate: toInputDate(order.orderDate),
      pickupDate: toInputDate(order.pickupDate),
      deliveryDate: toInputDate(order.deliveryDate),
      items: order.items || [],
      paymentStatus: order.paymentStatus || "Pending",
      paymentMode: order.paymentMode || "",
    };
  }

  return {
    id: "",
    orderDate: toInputDate(new Date()),
    customerId: "",
    customerName: "",
    phone: "",
    address: "",
    area: "",
    latitude: "",
    longitude: "",
    routeDistanceKm: 0,
    deliveryCharge: 0,
    items: priceItems.length ? [createLine(priceItems[0])] : [],
    orderStatus: "Order Placed",
    paymentStatus: "Pending",
    paymentMode: "UPI",
    pickupDate: "",
    deliveryDate: "",
    pickupStatus: "",
    deliveryStatus: "",
    collectedBy: STAFF_MEMBERS[0],
    deliveredBy: "",
    customerNotes: "",
    referralSource: "",
  };
}

export function AddOrderModal({ order, customers, priceItems, settings, onClose, onSave }) {
  const activePrices = priceItems.filter((item) => item.active !== false);
  const [draft, setDraft] = useState(() => createDraft(order, activePrices));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const routeDistanceKm = calculateRouteDistanceKm({
    business: settings?.businessLocation,
    customer: draft,
    dhobi: settings?.dhobiLocation,
  });
  const fuelCostPerKm =
    settings?.fuelCostPerKm ||
    calculateFuelCostPerKm(settings?.petrolPricePerLitre, settings?.vehicleMileageKmPerLitre) ||
    settings?.deliveryRatePerKm;
  const deliveryCharge = calculateDeliveryCharge(routeDistanceKm, fuelCostPerKm);
  const totals = useMemo(
    () => calculateOrderTotals(draft.items || [], deliveryCharge),
    [deliveryCharge, draft.items],
  );
  const pricingPending = hasPendingPricing(draft.items);
  const paymentPending = !draft.paymentStatus || draft.paymentStatus === "Pending";
  const modePending = !draft.paymentMode;

  const updateField = (field, value) => {
    setDraft((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const updateLine = (lineId, patch) => {
    setDraft((current) => ({
      ...current,
      items: current.items.map((item) => (item.id === lineId ? { ...item, ...patch } : item)),
    }));
  };

  const selectPrice = (lineId, serviceType) => {
    const price = priceItems.find((item) => item.serviceType === serviceType);
    updateLine(lineId, {
      serviceType,
      customerPrice: price?.customerPrice ?? "",
      dhobiCost: price?.dhobiCost ?? 0,
    });
  };

  function addLine() {
    setDraft((current) => {
      const price = current.appReference
        ? activePrices.find((item) => item.serviceType === current.serviceType)
        : activePrices[0];
      return { ...current, items: [...current.items, createLine(price)] };
    });
  }

  const selectCustomer = (customerId) => {
    const customer = customers.find((item) => item.id === customerId);
    if (!customer) {
      updateField("customerId", "");
      return;
    }

    setDraft((current) => ({
      ...current,
      customerId,
      customerName: customer.name,
      phone: customer.phone,
      address: customer.address,
      area: customer.area,
      latitude: customer.latitude || "",
      longitude: customer.longitude || "",
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");

    try {
      const editingReceipt = order && !draft.appReference && draft.receiptId !== order.receiptId;
      const number = receiptNumber(draft.receiptId);
      if (editingReceipt && !number) throw new Error("Enter a positive order ID such as WS-022.");
      await onSave({
        ...draft,
        ...(editingReceipt ? { receiptId: formatReceiptId(number) } : {}),
        ...totals,
        routeDistanceKm,
        deliveryCharge,
      }, order?.receiptId);
      onClose();
    } catch (cause) {
      setError(cause.message || "Could not save the order.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <section className="modal-panel" aria-modal="true" role="dialog" aria-labelledby="order-dialog-title">
        <div className="modal-panel__header">
          <div>
            {draft.appReference && draft.receiptId ? <span className="eyebrow">{draft.receiptId}</span> : null}
            <h2 id="order-dialog-title">{order ? "Edit order" : "New order"}</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} title="Close">
            <X size={18} />
          </button>
        </div>

        <form className="form-grid" onSubmit={handleSubmit}>
          {error ? <p className="error-banner form-grid__wide" role="alert">{error}</p> : null}
          {order && !draft.appReference && (
            <label>
              <span>Order ID</span>
              <input
                required
                value={draft.receiptId || ""}
                placeholder="WS-022"
                onChange={(event) => updateField("receiptId", event.target.value)}
              />
            </label>
          )}
          {pricingPending || paymentPending || modePending ? (
            <section className="order-pending form-grid__wide" aria-labelledby="order-pending-title">
              <h3 id="order-pending-title">Pending details</h3>
              <ul>
                {pricingPending ? <li><a href="#order-pricing">Pricing pending</a></li> : null}
                {paymentPending ? <li><a href="#order-payment-status">Payment pending</a></li> : null}
                {modePending ? <li><a href="#order-payment-mode">Payment mode pending</a></li> : null}
              </ul>
            </section>
          ) : null}
          <label>
            <span>Order date</span>
            <input
              type="date"
              value={draft.orderDate}
              onChange={(event) => updateField("orderDate", event.target.value)}
              required
            />
          </label>

          <label className="form-grid__wide">
            <span>Customer</span>
            <select value={draft.customerId} disabled={Boolean(draft.appReference)}
              onChange={(event) => selectCustomer(event.target.value)}>
              <option value="">New customer</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name} - {customer.phone || customer.area}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span>Name</span>
            <input
              value={draft.customerName}
              onChange={(event) => updateField("customerName", event.target.value)}
              required
            />
          </label>

          <label>
            <span>Phone</span>
            <input value={draft.phone} onChange={(event) => updateField("phone", event.target.value)} />
          </label>

          <label>
            <span>Area</span>
            <input value={draft.area || ""} onChange={(event) => updateField("area", event.target.value)} />
          </label>

          <label className="form-grid__wide">
            <span>Address</span>
            <textarea value={draft.address || ""} onChange={(event) => updateField("address", event.target.value)} />
          </label>

          <label>
            <span>Latitude</span>
            <input
              type="number"
              step="any"
              value={draft.latitude || ""}
              onChange={(event) => updateField("latitude", event.target.value)}
            />
          </label>

          <label>
            <span>Longitude</span>
            <input
              type="number"
              step="any"
              value={draft.longitude || ""}
              onChange={(event) => updateField("longitude", event.target.value)}
            />
          </label>

          <div className="line-items form-grid__wide">
            <div className="line-items__header">
              <strong>Items</strong>
              <button
                id="order-pricing"
                className="secondary-button"
                type="button"
                onClick={addLine}
              >
                <Plus size={17} />
                Add item
              </button>
            </div>

            {draft.appReference && draft.requestedServices?.length ? (
              <p className="order-requested-service">Requested services · {draft.requestedServices
                .map(({ label, quantity }) => `${quantity} × ${label}`).join(", ")}</p>
            ) : null}

            {draft.items.map((item) => (
              <div className="line-item" key={item.id}>
                <label>
                  <span>Service</span>
                  {activePrices.length ? (
                    <select required value={item.serviceType} onChange={(event) => selectPrice(item.id, event.target.value)}>
                      <option value="" disabled>Select service</option>
                      {item.serviceType && !activePrices.some((price) => price.serviceType === item.serviceType) ? (
                        <option value={item.serviceType}>{item.serviceType}</option>
                      ) : null}
                      {activePrices.map((price) => (
                        <option key={price.id} value={price.serviceType}>
                          {price.serviceType}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input required value={item.serviceType} onChange={(event) => updateLine(item.id, { serviceType: event.target.value })} />
                  )}
                </label>
                <label>
                  <span>Qty</span>
                  <input
                    type="number"
                    min="0"
                    required
                    value={item.quantity}
                    onChange={(event) => updateLine(item.id, { quantity: event.target.value })}
                  />
                </label>
                <label>
                  <span>Price</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={item.customerPrice}
                    onChange={(event) => updateLine(item.id, { customerPrice: event.target.value })}
                  />
                </label>
                <label>
                  <span>Dhobi</span>
                  <input
                    type="number"
                    min="0"
                    value={item.dhobiCost}
                    onChange={(event) => updateLine(item.id, { dhobiCost: event.target.value })}
                  />
                </label>
                <button
                  className="icon-button icon-button--danger"
                  type="button"
                  onClick={() =>
                    setDraft((current) => ({
                      ...current,
                      items: current.items.filter((line) => line.id !== item.id),
                    }))
                  }
                  title="Remove item"
                >
                  <Trash2 size={17} />
                </button>
              </div>
            ))}
          </div>

          <label>
            <span>Order status</span>
            <select value={draft.orderStatus} onChange={(event) => updateField("orderStatus", event.target.value)}>
              {ORDER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span>Payment status</span>
            <select
              id="order-payment-status"
              value={draft.paymentStatus || "Pending"}
              onChange={(event) => updateField("paymentStatus", event.target.value)}
            >
              {PAYMENT_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span>Payment mode</span>
            <select id="order-payment-mode" value={draft.paymentMode || ""} onChange={(event) => updateField("paymentMode", event.target.value)}>
              <option value="">Pending</option>
              {PAYMENT_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {mode}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span>Pickup date</span>
            <input type="date" value={draft.pickupDate || ""} onChange={(event) => updateField("pickupDate", event.target.value)} />
          </label>

          <label>
            <span>Delivery date</span>
            <input type="date" value={draft.deliveryDate || ""} onChange={(event) => updateField("deliveryDate", event.target.value)} />
          </label>

          <label>
            <span>Collected by</span>
            <input value={draft.collectedBy || ""} onChange={(event) => updateField("collectedBy", event.target.value)} />
          </label>

          <label>
            <span>Delivered by</span>
            <input value={draft.deliveredBy || ""} onChange={(event) => updateField("deliveredBy", event.target.value)} />
          </label>

          <label>
            <span>Referral</span>
            <input
              list="referrals"
              value={draft.referralSource || ""}
              onChange={(event) => updateField("referralSource", event.target.value)}
            />
          </label>
          <datalist id="referrals">
            {REFERRAL_SOURCES.map((source) => (
              <option key={source} value={source} />
            ))}
          </datalist>

          <label className="form-grid__wide">
            <span>Notes</span>
            <textarea
              value={draft.customerNotes || ""}
              onChange={(event) => updateField("customerNotes", event.target.value)}
            />
          </label>

          <div className="modal-summary form-grid__wide">
            <span>{totals.clothesCount} pcs</span>
            <span>{formatCurrency(totals.dhobiCost)} dhobi</span>
            <span>{routeDistanceKm ? `${routeDistanceKm.toFixed(1)} km route` : "Route unavailable"}</span>
            <span>{formatCurrency(deliveryCharge)} fuel</span>
            <strong>{formatCurrency(totals.totalAmount)}</strong>
          </div>

          <div className="modal-panel__footer form-grid__wide">
            <button className="secondary-button" type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary-button" type="submit" disabled={saving}>
              <Save size={18} />
              {saving ? "Saving" : "Save"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
