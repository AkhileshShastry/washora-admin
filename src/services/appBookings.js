import { calculateOrderTotals } from "../utils/calculations";
import { assignAppOrderNumbers } from "./dataService";
import { isFirebaseConfigured } from "./firebase";

const baseUrl = import.meta.env.DEV
  ? window.location.origin
  : import.meta.env.VITE_WASHORA_TICKET_API_URL || "https://washora-user.vercel.app";

export async function requestAppBooking(user, path, { query = {}, method = "GET", body, signal } = {}) {
  const url = new URL(`/api/admin/${path}`, baseUrl);
  Object.entries(query).forEach(([key, value]) => {
    if (value) url.searchParams.set(key, value);
  });
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${await user.getIdToken()}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "omit",
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || "App bookings are temporarily unavailable.");
  }
  return response;
}

async function readPages(user, path, collection, cursorKey, signal) {
  const records = [];
  let cursor;
  do {
    const response = await requestAppBooking(user, path, { query: { [cursorKey]: cursor }, signal });
    const page = await response.json();
    records.push(...page[collection]);
    cursor = page.nextCursor;
  } while (cursor);
  return records;
}

export async function readAppDirectory(user, signal) {
  const [tickets, profiles] = await Promise.all([
    readPages(user, "tickets", "tickets", "before", signal),
    readPages(user, "customers", "customers", "after", signal),
  ]);
  let orderNumbers = new Map();
  let error = "";
  if (isFirebaseConfigured) {
    try {
      const references = tickets.map((ticket) => ticket.reference).reverse();
      orderNumbers = await assignAppOrderNumbers(references, signal);
    } catch (cause) {
      signal?.throwIfAborted();
      console.error("Could not load app order numbers", cause);
      error = "Could not load some order IDs. Try again.";
    }
  }
  const customers = profiles.map((profile) => ({
    ...profile, id: `online-${profile.id}`, appCustomerId: profile.id, source: "app",
  }));
  const orders = tickets.map((ticket) => {
    const details = ticket.details || {};
    return {
      orderDate: ticket.createdAt,
      customerName: ticket.name,
      phone: ticket.phone,
      address: ticket.address,
      area: "",
      pickupDate: ticket.pickupDate,
      paymentStatus: "Pending",
      ...details,
      ...calculateOrderTotals(details.items || [], details.deliveryCharge),
      receiptId: orderNumbers.get(ticket.reference) || "",
      id: `app-${ticket.reference}`,
      appReference: ticket.reference,
      customerId: `online-${ticket.customerId}`,
      source: "app",
      orderStatus: ticket.orderStatus,
      serviceType: ticket.service,
      requestedServices: ticket.requestedServices ?? (ticket.service ? [{ label: ticket.service, quantity: 1 }] : []),
      pincode: ticket.pincode,
      pickupWindow: ticket.pickupWindow,
      comment: ticket.comment,
      photoCount: ticket.photoCount ?? (ticket.hasPhoto ? 1 : 0),
    };
  });
  return { orders, customers, error };
}
