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

test("presets produce three distinct, self-contained vector layouts on A4", () => {
  for (const [template, theme, art] of [
    ["month", "honor", "laurels"],
    ["week", "starlight", "constellation"],
    ["custom", "growth", "botanical"],
  ]) {
    const config = presetCertificate(template, new Date(2026, 10, 29));
    const html = certificateHtml(config, "小满", 30);
    assert.match(
      html,
      new RegExp(`<article class="certificate-paper certificate--${theme}"`),
    );
    assert.match(html, new RegExp(`<svg[^>]+data-art="${art}"`));
    assert.ok(html.includes("小满"));
    assert.ok(html.includes(config.title));
    assert.doesNotMatch(html, /(?:src|href)=["']https?:/);
    assert.doesNotMatch(html, /预览 · 尚未达标/);
  }
});

test("an unqualified award is clearly marked and never claims the threshold was met", () => {
  const config = presetCertificate("month", new Date(2026, 10, 29));
  const html = certificateHtml(config, "小满", 3);
  assert.match(html, /预览 · 尚未达标/);
  assert.doesNotMatch(html, /达到 30 颗奖励标准/);
  const fallback = certificateHtml(
    { ...config, template: "__proto__", threshold: "<b>x</b>" },
    "小满",
    30,
  );
  assert.match(fallback, /certificate--growth/);
  assert.doesNotMatch(fallback, /<b>x<\/b>/);
});

test("preview has no print instructions and uses the same certificate markup as export", () => {
  const config = presetCertificate("week", new Date(2026, 10, 29));
  const exported = certificateHtml(config, "小满", 5);
  const preview = certificateHtml(config, "小满", 5, { preview: true });
  assert.ok(exported.includes('<p class="print-hint">'));
  assert.ok(!preview.includes('<p class="print-hint">'));
  assert.equal(
    preview.match(/<article[\s\S]*<\/article>/)?.[0],
    exported.match(/<article[\s\S]*<\/article>/)?.[0],
  );
});
