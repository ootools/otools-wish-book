import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

test("one shared control rule sizes native single-line fields without sizing checkboxes", () => {
  const rule = css.match(
    /:where\(select, input:not\(\[type="checkbox"\], \[type="radio"\]\)\)\s*\{([^}]+)\}/,
  );
  assert.ok(rule, "select and inputs share a sizing rule");
  assert.match(rule[1], /height:\s*var\(--form-control-height\)/);
  assert.match(css, /--form-control-height:\s*36px/);
  assert.doesNotMatch(
    css,
    /\.field input, \.field select, \.field textarea\s*\{/,
  );
});
