import { requestAppBooking } from "./appBookings";

export const supportsOrderPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export async function getOrderPushSubscription() {
  if (!supportsOrderPush) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function prepareOrderPush(user) {
  const [registration, keys] = await Promise.all([
    navigator.serviceWorker.ready,
    requestAppBooking(user, "push").then((response) => response.json()),
  ]);
  return { registration, publicKey: keys.publicKey };
}

export async function enableOrderPush(user, { registration, publicKey }) {
  if (Notification.permission === "denied") {
    throw new Error("Allow notifications in your device or browser settings, then try again.");
  }
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: publicKey,
  });
  try {
    await requestAppBooking(user, "push", { method: "PATCH", body: subscription.toJSON() });
  } catch (error) {
    await subscription.unsubscribe();
    throw error;
  }
}

export async function disableOrderPush(user) {
  const subscription = await getOrderPushSubscription();
  if (!subscription) return;
  // Unsubscribing at the browser also stops delivery if the cleanup request fails.
  await subscription.unsubscribe();
  await requestAppBooking(user, "push", { method: "DELETE", body: { endpoint: subscription.endpoint } });
}
