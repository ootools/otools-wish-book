import type { CertificateConfig } from "./types.ts";
import { dateKey, parseDate, periodRange } from "./statistics.ts";
import { stickerLabel } from "./stickers.ts";
import { certificateDesign } from "./certificate-art.ts";
export function presetCertificate(
  template: string,
  now = new Date(),
): CertificateConfig {
  const month = {
    start: dateKey(new Date(now.getFullYear(), now.getMonth(), 1)),
    end: dateKey(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  };
  const week = periodRange("week", 1, now);
  const weekEnd = parseDate(week.start)!;
  weekEnd.setDate(weekEnd.getDate() + 6);
  week.end = dateKey(weekEnd);
  return {
    template,
    title:
      template === "month"
        ? "月度星德少年"
        : template === "week"
          ? "本周进步之星"
          : "成长小达人",
    ...(template === "week" ? week : month),
    type: "yellow",
    threshold: template === "month" ? 30 : template === "week" ? 5 : 10,
    praise: "每一颗星星，都记录着你的努力与成长。愿你保持热爱，勇敢向前！",
    issuer: "爸爸妈妈",
    awardDate: dateKey(now),
  };
}
export function certificateEligible(
  c: CertificateConfig,
  count: number,
): boolean {
  return (
    Number.isSafeInteger(c.threshold) &&
    c.threshold > 0 &&
    count >= c.threshold &&
    !!c.title.trim() &&
    !!parseDate(c.start) &&
    !!parseDate(c.end) &&
    c.start <= c.end &&
    !!parseDate(c.awardDate)
  );
}
export const escapeHtml = (s: string): string =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export const certificateCss = `
.certificate-paper, .certificate-paper * { box-sizing: border-box; }
.certificate-paper {
  position: relative; width: 297mm; height: 210mm; margin: 0; overflow: hidden;
  color: var(--cert-ink); background: var(--cert-paper);
  font-family: "Songti SC", "STSong", "SimSun", "Noto Serif CJK SC", serif;
  -webkit-print-color-adjust: exact; print-color-adjust: exact;
}
.certificate--honor { --cert-ink:#492a31; --cert-accent:#8c3e51; --cert-rule:#ba8c48; --cert-paper:#fffaf0; --cert-tint:#f6e7c7; --cert-soft:#6f5544; }
.certificate--starlight { --cert-ink:#20385c; --cert-accent:#315a99; --cert-rule:#688ac0; --cert-paper:#f6faff; --cert-tint:#dceaff; --cert-soft:#425c7d; }
.certificate--growth { --cert-ink:#254c39; --cert-accent:#35654a; --cert-rule:#7a9876; --cert-paper:#fbf9ee; --cert-tint:#e7eed6; --cert-soft:#496556; }
.certificate-frame { position:absolute; inset:12mm; border:.55mm solid var(--cert-rule); pointer-events:none; }
.certificate-frame::after { content:""; position:absolute; inset:2mm; border:.2mm solid var(--cert-rule); opacity:.65; }
.certificate--starlight .certificate-frame { border-style:double; border-width:.85mm; border-radius:3mm; }
.certificate--starlight .certificate-frame::after { border-style:dotted; border-radius:2mm; }
.certificate--growth .certificate-frame, .certificate--growth .certificate-frame::after { border-radius:7mm 1.5mm; }
.certificate-art { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; }
.certificate-contents { position:absolute; inset:46mm 31mm 36mm; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; }
.certificate-series { display:flex; align-items:center; gap:3mm; margin:0 0 4mm; color:var(--cert-accent); font:700 9pt/1.25 system-ui,sans-serif; letter-spacing:1mm; }
.certificate-series::before, .certificate-series::after { content:""; display:block; width:13mm; border-top:.3mm solid var(--cert-rule); }
.certificate-paper h1 { margin:0 0 5mm; max-width:100%; font-size:30pt; line-height:1.16; letter-spacing:.7mm; text-wrap:balance; overflow-wrap:anywhere; }
.certificate--starlight h1 { font-family:"PingFang SC","Microsoft YaHei",sans-serif; font-weight:800; }
.certificate--growth h1 { letter-spacing:1.25mm; }
.certificate-recipient { margin:0 0 5mm; max-width:100%; overflow-wrap:anywhere; line-height:1.2; }
.certificate-recipient strong { font-size:25pt; color:var(--cert-accent); }
.certificate-recipient span { font-size:12pt; margin-left:2mm; }
.certificate-achievement { margin:0; max-width:100%; border:.22mm solid var(--cert-rule); border-radius:3mm; padding:2.6mm 8mm; background:var(--cert-tint); font-size:12.5pt; line-height:1.45; }
.certificate-achievement strong { color:var(--cert-accent); font-size:15pt; font-variant-numeric:tabular-nums; }
.certificate-period { display:block; color:var(--cert-soft); font:500 9.5pt/1.4 system-ui,sans-serif; letter-spacing:.15mm; }
.certificate-praise { margin:5mm 0 0; max-width:209mm; font-size:13.5pt; line-height:1.5; white-space:normal; overflow-wrap:anywhere; }
.certificate-footer { position:absolute; inset:auto 49mm 19mm; display:flex; justify-content:space-between; align-items:flex-end; gap:10mm; }
.certificate-signature { display:grid; gap:1.4mm; min-width:38mm; max-width:56%; padding-top:2.2mm; border-top:.23mm solid var(--cert-rule); font-size:11pt; overflow-wrap:anywhere; }
.certificate-signature:last-child { text-align:right; }
.certificate-signature span { color:var(--cert-soft); font:600 8pt/1.25 system-ui,sans-serif; letter-spacing:.6mm; }
.certificate-draft { position:absolute; top:20mm; right:22mm; padding:1.3mm 3mm; border:.25mm solid var(--cert-rule); color:var(--cert-accent); background:var(--cert-paper); font:600 10pt/1.3 system-ui,sans-serif; }
`;

const certificateDocumentCss = `
@page { size: A4 landscape; margin: 0; }
html, body { margin: 0; padding: 0; }
body { background: #f2edf0; }
.certificate-standalone .certificate-paper { margin-inline: auto; }
.print-hint { margin: 12px auto; padding-inline: 12px; color: #563b46; text-align: center; font: 13px/1.5 system-ui,sans-serif; }
@media print { body { background: #fff; } .print-hint { display: none; } }
`;

export function certificateBody(
  c: CertificateConfig,
  childName: string,
  count: number,
): string {
  const esc = escapeHtml;
  const design = certificateDesign(c.template);
  const eligible = certificateEligible(c, count);
  const countLabel = Number.isSafeInteger(count) && count >= 0 ? count : "—";
  const thresholdLabel =
    Number.isSafeInteger(c.threshold) && c.threshold > 0 ? c.threshold : "—";
  const name = esc(childName.trim() || "孩子");
  const sticker = c.type === "all" ? "各类星星" : stickerLabel(c.type);
  return `<article class="certificate-paper certificate--${design.theme}" aria-label="${design.label}奖状">
  <div class="certificate-frame" aria-hidden="true"></div>
  <svg class="certificate-art" data-art="${design.art}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1188 840" aria-hidden="true">${design.illustration}</svg>
  ${eligible ? "" : '<div class="certificate-draft">预览 · 尚未达标</div>'}
  <header class="certificate-contents">
    <p class="certificate-series" lang="en">${design.series}</p>
    <h1>${esc(c.title.trim() || "成长奖状")}</h1>
    <p class="certificate-recipient"><strong>${name}</strong><span>同学</span></p>
    <p class="certificate-achievement"><span class="certificate-period">${esc(c.start || "—")} 至 ${esc(c.end || "—")}</span>累计获得 <strong>${countLabel}</strong> 颗${sticker} · ${eligible ? "达标门槛" : "颁奖门槛"} ${thresholdLabel} 颗</p>
    ${c.praise.trim() ? `<p class="certificate-praise">${esc(c.praise)}</p>` : ""}
  </header>
  <footer class="certificate-footer">
    <div class="certificate-signature"><span>颁发人</span><strong>${esc(c.issuer || "—")}</strong></div>
    <div class="certificate-signature"><span>颁发日期</span><strong>${esc(c.awardDate || "—")}</strong></div>
  </footer>
</article>`;
}
export function certificateHtml(
  c: CertificateConfig,
  childName: string,
  count: number,
  { preview = false } = {},
): string {
  const hint = preview
    ? ""
    : '<p class="print-hint">使用浏览器打印（Ctrl/⌘ + P），选择 A4 横向、无边距、关闭页眉页脚，可保存为 PDF。</p>';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(c.title)}</title><style>${certificateDocumentCss}${certificateCss}</style></head><body${preview ? "" : ' class="certificate-standalone"'}>${hint}${certificateBody(c, childName, count)}</body></html>`;
}
