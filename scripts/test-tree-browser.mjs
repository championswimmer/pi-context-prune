import { test } from "node:test";
import assert from "node:assert/strict";

const { TreeBrowser } = await import("../dist/src/tree-browser.js");

const theme = {
  fg: (_token, text) => text,
  bg: (_token, text) => `[selected]${text}`,
};

function makeTree(size) {
  const rows = [];
  for (let i = 0; i < size; i++) {
    rows.push({
      id: `summary-${i}`,
      label: `summary-${i}`,
      children: [
        {
          id: `tool-${i}`,
          label: `tool-${i}`,
          children: [],
          expanded: false,
          depth: 1,
          isLeaf: true,
        },
      ],
      expanded: false,
      depth: 0,
      isLeaf: false,
      detail: `summary body ${i}`,
    });
  }
  return rows;
}

test("tree view scrolls to keep selected rows visible within overlay cap", () => {
  const browser = new TreeBrowser(makeTree(120), theme, () => {});
  browser.selectedIndex = 90;

  const lines = browser.render(80);
  assert.ok(lines.length <= 35, `expected <= 35 rows, got ${lines.length}`);
  assert.ok(lines.some((line) => line.includes("[selected]") && line.includes("summary-90")));
  assert.ok(!lines.some((line) => line.includes("[selected]") && line.includes("summary-0")));
});

test("Ctrl-O summary render is visible even with very tall trees", () => {
  const browser = new TreeBrowser(makeTree(150), theme, () => {});
  browser.handleInput("\u000f");

  const lines = browser.render(80);
  assert.ok(lines.length <= 35, `expected <= 35 rows, got ${lines.length}`);
  assert.ok(lines.some((line) => line.includes("Pruned Summary")));
  assert.ok(lines.some((line) => line.includes("summary body 0")));
  assert.ok(!lines.some((line) => line.includes("Pruned Tool Calls")));
});
