import assert from "node:assert/strict";
import test from "node:test";
import { createReceiptAllocator, validateReceiptChange } from "./helpers.js";

test("correct a duplicate receipt without taking another order or app reservation", () => {
  const records = [
    { id: "ws-021", receiptId: "WS-021" },
    { id: "older", receiptId: "ws-021" },
    { id: "ws-023", receiptId: "WS-025" },
    { reference: "booking", receiptId: "WS-024" },
  ];
  assert.doesNotThrow(() => validateReceiptChange(records, "ws-021", "WS-022"));
  for (const value of ["ws-21", "WS-023", "ws-0024", "WS-025", "WS-000", "invalid"]) {
    assert.throws(() => validateReceiptChange(records, "ws-021", value));
  }
});

function makeReceiptId(orders) {
  return createReceiptAllocator(orders)();
}

test("new orders reuse deleted receipt numbers without renumbering other orders", () => {
  const orders = Array.from({ length: 22 }, (_, index) => ({
    receiptId: "ws-" + String(index + 1).padStart(3, "0"),
  }));

  assert.equal(makeReceiptId(orders), "WS-023");
  assert.equal(makeReceiptId(orders.slice(0, -1)), "WS-022");
  const remaining = orders.filter((order) => order.receiptId !== "ws-021");
  assert.equal(makeReceiptId(remaining), "WS-021");
  assert.equal(remaining.at(-1).receiptId, "ws-022");
  assert.equal(makeReceiptId([...remaining, { id: "ws-021" }]), "WS-023");
});

test("a batch fills gaps and skips existing app assignments", () => {
  const allocate = createReceiptAllocator([{ receiptId: "ws - 002" }, { id: "WS-004" }]);
  assert.deepEqual([allocate(), allocate(), allocate()], ["WS-001", "WS-003", "WS-005"]);
});
