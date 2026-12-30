import { createSeedData } from "../data/seedData";
import { createReceiptAllocator, highestOrderNumber, receiptNumber, validateReceiptChange } from "../utils/helpers";
import { getFirebaseDb } from "./firebase";

const COLLECTIONS = {
  orders: "orders",
  customers: "customers",
  expenses: "expenses",
  settlements: "settlements",
  priceItems: "priceItems",
  settings: "settings",
};

function stripUndefined(value) {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined));
}

function withTimestamps(value, serverTimestamp) {
  return stripUndefined({
    ...value,
    updatedAt: serverTimestamp(),
  });
}

async function getFirestoreApi() {
  const database = await getFirebaseDb();

  if (!database) {
    throw new Error("Firestore is not configured.");
  }

  const api = await import("firebase/firestore");
  return {
    db: database,
    ...api,
  };
}

export function subscribeToCollection(collectionName, onData, onError) {
  let disposed = false;
  let unsubscribe = () => {};

  getFirestoreApi()
    .then(({ db, collection, onSnapshot }) => {
      if (disposed) {
        return;
      }

      unsubscribe = onSnapshot(
        collection(db, COLLECTIONS[collectionName]),
        (snapshot) => {
          onData(
            snapshot.docs.map((item) => ({
              id: item.id,
              ...item.data(),
            })),
          );
        },
        onError,
      );
    })
    .catch(onError);

  return () => {
    disposed = true;
    unsubscribe();
  };
}

export async function upsertDocument(collectionName, id, data) {
  const { db, doc, serverTimestamp, setDoc } = await getFirestoreApi();
  const ref = doc(db, COLLECTIONS[collectionName], id);
  await setDoc(ref, withTimestamps({ ...data, id }, serverTimestamp), { merge: true });
  return id;
}

export async function updateDocument(collectionName, id, patch) {
  const { db, doc, serverTimestamp, updateDoc } = await getFirestoreApi();
  await updateDoc(doc(db, COLLECTIONS[collectionName], id), withTimestamps(patch, serverTimestamp));
}

// Read the shared sequence first so concurrent allocations invalidate this
// transaction and retry with a fresh view of both collections.
async function loadReceiptAllocator(api, transaction, sequence) {
  const { db, collection, getDocsFromServer, query, where } = api;
  const counter = await transaction.get(sequence);
  const [orders, assignments] = await Promise.all([
    getDocsFromServer(collection(db, COLLECTIONS.orders)),
    getDocsFromServer(query(collection(db, COLLECTIONS.settings), where("kind", "==", "app-order-number"))),
  ]);
  const records = [
    ...orders.docs.map((entry) => ({ ...entry.data(), id: entry.id })),
    ...assignments.docs.map((entry) => entry.data()),
  ];
  const allocate = createReceiptAllocator(records);
  let lastNumber = Math.max(highestOrderNumber(records), counter.data()?.lastNumber || 0);
  return {
    allocate,
    records,
    saveSequence(receiptId) {
      lastNumber = Math.max(lastNumber, receiptNumber(receiptId));
      transaction.set(sequence, { lastNumber, revision: (counter.data()?.revision || 0) + 1 });
    },
  };
}

export async function saveExistingOrder(order, originalReceiptId) {
  const api = await getFirestoreApi();
  const { db, doc, runTransaction, serverTimestamp } = api;
  const ref = doc(db, COLLECTIONS.orders, order.id);
  const sequence = doc(db, COLLECTIONS.settings, "order-sequence");
  await runTransaction(db, async (transaction) => {
    const current = await transaction.get(ref);
    if (!current.exists()) throw new Error("This order has been deleted.");
    const previous = current.data().receiptId;
    if (previous !== originalReceiptId && previous !== order.receiptId) {
      throw new Error("The order ID changed. Reopen this order and try again.");
    }
    if (previous !== order.receiptId) {
      const { records, saveSequence } = await loadReceiptAllocator(api, transaction, sequence);
      validateReceiptChange(records, order.id, order.receiptId);
      saveSequence(order.receiptId);
    }
    transaction.update(ref, withTimestamps(order, serverTimestamp));
  });
}

export async function releaseAppOrderNumber(reference) {
  const { db, doc, writeBatch } = await getFirestoreApi();
  const batch = writeBatch(db);
  batch.delete(doc(db, COLLECTIONS.settings, `app-order-number-${reference}`));
  // An older ticket list can finish loading after the cancellation succeeds.
  // Keep only a cancellation marker so it cannot reserve a number again.
  batch.set(doc(db, COLLECTIONS.settings, `cancelled-booking-${reference}`), { cancelled: true });
  await batch.commit();
}

export async function assignAppOrderNumbers(references, signal) {
  const numbers = new Map();
  if (!references.length) return numbers;
  const api = await getFirestoreApi();
  const { db, collection, doc, getDocsFromServer, query, runTransaction, where } = api;
  const settings = collection(db, COLLECTIONS.settings);
  const saved = await getDocsFromServer(query(settings, where("kind", "==", "app-order-number")));
  for (const entry of saved.docs) {
    const { reference, receiptId } = entry.data();
    numbers.set(reference, receiptId);
  }
  const pending = [...new Set(references)].filter((reference) => !numbers.has(reference));
  if (!pending.length) return numbers;

  const sequence = doc(settings, "order-sequence");
  for (let offset = 0; offset < pending.length; offset += 100) {
    signal?.throwIfAborted();
    const entries = pending.slice(offset, offset + 100);
    const assigned = await runTransaction(db, async (transaction) => {
      signal?.throwIfAborted();
      const refs = entries.map((reference) => doc(settings, `app-order-number-${reference}`));
      const { allocate, saveSequence } = await loadReceiptAllocator(api, transaction, sequence);
      const mappings = await Promise.all(refs.map((ref) => transaction.get(ref)));
      const cancellations = await Promise.all(entries.map((reference) =>
        transaction.get(doc(settings, `cancelled-booking-${reference}`)),
      ));
      let lastAssigned;
      const result = entries.map((reference, index) => {
        if (cancellations[index].exists()) return [reference, ""];
        const existing = mappings[index].data()?.receiptId;
        if (existing) return [reference, existing];
        const receiptId = allocate();
        lastAssigned = receiptId;
        transaction.set(refs[index], { kind: "app-order-number", reference, receiptId });
        return [reference, receiptId];
      });
      if (lastAssigned) saveSequence(lastAssigned);
      return result;
    });
    for (const [reference, receiptId] of assigned) numbers.set(reference, receiptId);
  }
  return numbers;
}

export async function createNumberedOrder(order, customer) {
  const api = await getFirestoreApi();
  const { db, doc, runTransaction, serverTimestamp } = api;
  const sequence = doc(db, COLLECTIONS.settings, "order-sequence");
  return runTransaction(db, async (transaction) => {
    const { allocate, saveSequence } = await loadReceiptAllocator(api, transaction, sequence);
    const receiptId = allocate();
    const id = receiptId.toLowerCase();
    const orderRef = doc(db, COLLECTIONS.orders, id);
    if ((await transaction.get(orderRef)).exists()) {
      throw new Error("An order already uses this receipt number. Try saving again.");
    }
    const payload = { ...order, id, receiptId };
    saveSequence(receiptId);
    transaction.set(orderRef, withTimestamps(payload, serverTimestamp));
    if (customer) {
      transaction.set(doc(db, COLLECTIONS.customers, customer.id), withTimestamps(customer, serverTimestamp), { merge: true });
    }
    return payload;
  });
}

export async function deleteDocument(collectionName, id) {
  const { db, deleteDoc, doc } = await getFirestoreApi();
  await deleteDoc(doc(db, COLLECTIONS[collectionName], id));
}

export async function createExpenseSettlement(settlement, expenseIds) {
  const uniqueExpenseIds = [...new Set(expenseIds)].filter(Boolean);

  if (!uniqueExpenseIds.length) {
    throw new Error("Select at least one expense to settle.");
  }

  if (uniqueExpenseIds.length > 450) {
    throw new Error("A settlement can include up to 450 expenses.");
  }

  const { db, doc, runTransaction, serverTimestamp } = await getFirestoreApi();

  return runTransaction(db, async (transaction) => {
    const expenseRefs = uniqueExpenseIds.map((id) => doc(db, COLLECTIONS.expenses, id));
    const snapshots = await Promise.all(expenseRefs.map((ref) => transaction.get(ref)));
    const expenses = snapshots.map((snapshot) => {
      if (!snapshot.exists()) {
        throw new Error("One of the selected expenses no longer exists.");
      }

      return { id: snapshot.id, ...snapshot.data() };
    });

    if (expenses.some((expense) => expense.settlementStatus === "Settled" || expense.settlementId)) {
      throw new Error("One of the selected expenses has already been settled.");
    }

    const paidTo = expenses[0]?.paidBy;
    if (!paidTo || expenses.some((expense) => expense.paidBy !== paidTo)) {
      throw new Error("A settlement can contain expenses paid by one founder only.");
    }

    const amount = expenses.reduce((total, expense) => total + Number(expense.amount || 0), 0);
    const storedSettlement = stripUndefined({
      ...settlement,
      expenseIds: uniqueExpenseIds,
      expenseCount: uniqueExpenseIds.length,
      paidTo,
      amount,
    });
    const settlementRef = doc(db, COLLECTIONS.settlements, settlement.id);

    transaction.set(
      settlementRef,
      withTimestamps({ ...storedSettlement, id: settlement.id }, serverTimestamp),
      { merge: true },
    );

    expenseRefs.forEach((ref) => {
      transaction.update(
        ref,
        withTimestamps(
          {
            settlementStatus: "Settled",
            settlementId: settlement.id,
            settledAt: settlement.settlementDate,
            settlementMode: settlement.paymentMode,
          },
          serverTimestamp,
        ),
      );
    });

    return storedSettlement;
  });
}

export async function importDataToFirestore(data, { source = "import" } = {}) {
  const { db, collection, doc, getDocsFromServer, query, runTransaction, serverTimestamp, where, writeBatch } = await getFirestoreApi();
  const highestImported = highestOrderNumber(data.orders || []);
  if (highestImported) {
    const settings = collection(db, COLLECTIONS.settings);
    const sequence = doc(settings, "order-sequence");
    await runTransaction(db, async (transaction) => {
      const counter = await transaction.get(sequence);
      if (highestImported > (counter.data()?.lastNumber || 0)) {
        transaction.set(sequence, { lastNumber: highestImported });
      }
    });
    const importedNumbers = new Set(data.orders.map((order) => receiptNumber(order.receiptId)));
    const assignments = await getDocsFromServer(query(settings, where("kind", "==", "app-order-number")));
    const conflict = assignments.docs.find((entry) => importedNumbers.has(receiptNumber(entry.data().receiptId)));
    if (conflict) throw new Error(`Receipt ${conflict.data().receiptId} already belongs to an app order.`);
  }
  const writes = [];

  const addWrite = (collectionName, id, payload) => {
    if (!id || !payload) {
      return;
    }

    writes.push({
      ref: doc(db, COLLECTIONS[collectionName], id),
      payload: withTimestamps(
        {
          ...payload,
          id,
          importSource: source,
          importedAt: serverTimestamp(),
        },
        serverTimestamp,
      ),
    });
  };

  (data.orders || []).forEach((order) => addWrite("orders", order.id, order));
  (data.customers || []).forEach((customer) => addWrite("customers", customer.id, customer));
  (data.expenses || []).forEach((expense) => addWrite("expenses", expense.id, expense));
  (data.settlements || []).forEach((settlement) =>
    addWrite("settlements", settlement.id, settlement),
  );
  (data.priceItems || []).forEach((price) => addWrite("priceItems", price.id, price));

  if (data.settings) {
    addWrite("settings", "app", data.settings);
  }

  for (let index = 0; index < writes.length; index += 450) {
    const batch = writeBatch(db);
    writes.slice(index, index + 450).forEach((write) => {
      batch.set(write.ref, write.payload, { merge: true });
    });
    await batch.commit();
  }

  return {
    orders: data.orders?.length || 0,
    customers: data.customers?.length || 0,
    expenses: data.expenses?.length || 0,
    settlements: data.settlements?.length || 0,
    priceItems: data.priceItems?.length || 0,
    settings: data.settings ? 1 : 0,
    totalWrites: writes.length,
  };
}

export async function seedFirestore() {
  const seed = createSeedData();
  return importDataToFirestore(seed, { source: "seed" });
}
