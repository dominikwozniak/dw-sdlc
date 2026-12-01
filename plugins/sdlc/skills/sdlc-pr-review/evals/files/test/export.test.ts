import assert from "node:assert/strict"
import { it } from "node:test"

import { exportRows } from "../src/export.ts"

it("prints rows as JSON", () => {
  const rows = [{ name: "Ada", email: "ada@example.com", plan: "pro" }]
  assert.equal(exportRows(rows, { json: true, separator: "," }), JSON.stringify(rows))
})
