// `removeKey` on the text of a JSON object: the member goes, whatever its place, and every other
// byte of the file stays.

import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { appendItem, removeKey } from "../src/json-text.ts"

describe("removeKey", () => {
  const cases: [name: string, text: string, want: string][] = [
    ["the first member", '{\n  "references": [],\n  "version": 1\n}\n', '{\n  "version": 1\n}\n'],
    [
      "a middle member, the layout around it kept",
      '{\n  "version": 1,\n  "references": [{ "dir": "a" }],\n  "worktree": { "setup": [] }\n}\n',
      '{\n  "version": 1,\n  "worktree": { "setup": [] }\n}\n'
    ],
    ["the last member", '{\n  "version": 1,\n  "references": []\n}\n', '{\n  "version": 1\n}\n'],
    ["the only member", '{\n  "references": []\n}\n', "{\n}\n"],
    ["a member on one line", '{"a":1,"references":[],"b":2}', '{"a":1,"b":2}'],
    [
      "a value whose strings hold quotes, backslashes, braces and commas",
      '{"references":[{"what":"a \\"},{\\" b\\\\","when":"x, ]"}],"b":2}',
      '{"b":2}'
    ],
    ["every copy of a key that repeats", '{"references":[1],"a":1,"references":[2]}', '{"a":1}'],
    ["no member: the same key nested deeper stays", '{"a":{"references":1}}', '{"a":{"references":1}}'],
    ["no member: the key's name as a value stays", '{"a":"references"}', '{"a":"references"}']
  ]
  for (const [name, text, want] of cases) {
    it(name, () => {
      const got = removeKey(text, "references")
      assert.equal(got, want)
      assert.deepEqual(JSON.parse(got), JSON.parse(want))
    })
  }

  it("returns on a string that never closes", () => {
    assert.equal(removeKey('{"a":"never closes', "references"), '{"a":"never closes')
  })
})

describe("appendItem", () => {
  const item = { dir: "b", only: ["x/"] }
  const cases: [name: string, text: string, want: string][] = [
    [
      "two spaces in, after the last item",
      '{\n  "version": 1,\n  "references": [\n    { "dir": "a" }\n  ]\n}\n',
      '{\n  "version": 1,\n  "references": [\n    { "dir": "a" },\n    {\n      "dir": "b",\n      "only": [\n        "x/"\n      ]\n    }\n  ]\n}\n'
    ],
    [
      "tabs",
      '{\n\t"references": [\n\t\t{ "dir": "a" }\n\t],\n\t"version": 1\n}\n',
      '{\n\t"references": [\n\t\t{ "dir": "a" },\n\t\t{\n\t\t\t"dir": "b",\n\t\t\t"only": [\n\t\t\t\t"x/"\n\t\t\t]\n\t\t}\n\t],\n\t"version": 1\n}\n'
    ],
    [
      "an empty list",
      '{\n  "references": []\n}\n',
      '{\n  "references": [\n    {\n      "dir": "b",\n      "only": [\n        "x/"\n      ]\n    }\n  ]\n}\n'
    ],
    [
      "a value whose strings hold brackets",
      '{\n  "references": [\n    { "what": "a ] [" }\n  ],\n  "version": 1\n}\n',
      '{\n  "references": [\n    { "what": "a ] [" },\n    {\n      "dir": "b",\n      "only": [\n        "x/"\n      ]\n    }\n  ],\n  "version": 1\n}\n'
    ]
  ]
  for (const [name, text, want] of cases) {
    it(name, () => {
      const got = appendItem(text, "references", item)
      assert.equal(got, want)
      assert.deepEqual(JSON.parse(got ?? "").references.at(-1), item)
    })
  }

  it("is undefined for a key that holds no list, or is not there", () => {
    assert.equal(appendItem('{"references":1}', "references", item), undefined)
    assert.equal(appendItem('{"a":[]}', "references", item), undefined)
  })
})
