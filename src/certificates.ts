import type { CertificateConfig } from "./types.ts";
import { dateKey, parseDate, periodRange } from "./statistics.ts";
import { stickerLabel } from "./stickers.ts";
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
@page { size: A4 landscape; margin: 0; }
* { box-sizing:border-box; }
body { margin:0; background:#eee; color:#6e432f; font-family:"Songti SC","SimSun",serif; }
.certificate-paper { width:297mm; height:210mm; padding:12mm; background:#fffcf1; overflow:hidden; }
.certificate-border { height:100%; border:2mm double #cba352; padding:10mm 14mm; text-align:center; display:flex; flex-direction:column; justify-content:center; align-items:stretch; position:relative; }
.certificate-kicker { letter-spacing:5mm; color:#a27a34; font:14pt sans-serif; margin:0 0 4mm; }
.certificate-paper h1 { font-size:32pt; letter-spacing:2mm; margin:0 0 6mm; overflow-wrap:anywhere; }
.certificate-paper .recipient { font-size:22pt; font-weight:bold; margin:2mm 0; overflow-wrap:anywhere; }
.certificate-paper .achievement { font-size:15pt; line-height:1.7; margin:3mm 0; }
.certificate-paper .praise { font-size:16pt; line-height:1.7; white-space:normal; overflow-wrap:anywhere; margin:4mm 0; }
.certificate-paper footer { display:flex; justify-content:space-between; gap:8mm; margin-top:5mm; font-size:12pt; overflow-wrap:anywhere; }
.certificate-mark { color:#bc8c35; font-size:24pt; letter-spacing:4mm; }
@media print { body { background:white; } .print-hint { display:none; } }
`;
export function certificateBody(
  c: CertificateConfig,
  childName: string,
  count: number,
): string {
  const esc = escapeHtml;
  return `<article class="certificate-paper"><div class="certificate-border"><div class="certificate-kicker">成长的每一步 · 都值得被看见</div><h1>${esc(c.title)}</h1><div class="certificate-mark">★ ★ ★</div><p class="recipient">${esc(childName)} 同学</p><p class="achievement">在 ${esc(c.start)} 至 ${esc(c.end)} 期间<br>累计获得 <strong>${count}</strong> 颗${c.type === "all" ? "各类星星" : stickerLabel(c.type)}，达到 ${c.threshold} 颗奖励标准。</p><p class="praise">${esc(c.praise)}</p><footer><span>颁发人：${esc(c.issuer)}</span><span>颁发日期：${esc(c.awardDate)}</span></footer></div></article>`;
}
export function certificateHtml(
  c: CertificateConfig,
  childName: string,
  count: number,
): string {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(c.title)}</title><style>${certificateCss}</style></head><body><p class="print-hint">使用浏览器打印（Ctrl/⌘ + P），选择 A4 横向、无边距、关闭页眉页脚，可保存为 PDF。</p>${certificateBody(c, childName, count)}</body></html>`;
}
