import assert from "node:assert/strict";
import test from "node:test";
import { makeReceiptId } from "./helpers.js";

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
