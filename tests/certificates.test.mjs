import test from "node:test";
import assert from "node:assert/strict";
import {
  certificateHtml,
  certificateEligible,
  presetCertificate,
} from "../src/certificates.ts";
test("certificate threshold is based on earned stars and printable output escapes user content", () => {
  const config = presetCertificate("month", new Date(2026, 10, 29));
  assert.equal(config.threshold, 30);
  assert.equal(config.start, "2026-11-01");
  assert.equal(config.end, "2026-11-30");
  assert.equal(certificateEligible(config, 29), false);
  assert.equal(certificateEligible(config, 30), true);
  assert.equal(certificateEligible({ ...config, threshold: 0 }, 30), false);
  const html = certificateHtml(
    { ...config, praise: "<script>alert(1)</script>" },
    "小<明>&",
    30,
  );
  assert.ok(html.includes("小&lt;明&gt;&amp;"));
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("297mm"));
  assert.ok(html.includes("210mm"));
  assert.ok(html.includes("A4 landscape"));
});
