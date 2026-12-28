// Draws public/fortune/<no>.jpg from the words in src/lib/monitor/fortune.ts (เซียมซีปีใหม่).
//   npx -y tsx@4.19.2 scripts/fortune-cards.ts      (needs playwright with chromium, and an emoji font)
import { mkdirSync, readFileSync } from "node:fs";
import { FORTUNES } from "../src/lib/monitor/fortune";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { chromium } = require(process.env.PLAYWRIGHT_FROM ?? "playwright");
const font = (sub: string, w: number) =>
  `@font-face{font-family:P;font-weight:${w};src:url(data:font/woff2;base64,${readFileSync(`node_modules/@fontsource/ibm-plex-sans-thai/files/ibm-plex-sans-thai-${sub}-${w}-normal.woff2`).toString("base64")});unicode-range:${sub === "thai" ? "U+0E00-0E7F" : "U+0000-00FF,U+2013-201D"}}`;
const fonts = ["thai", "latin"].flatMap((s) => [600, 700].map((w) => font(s, w))).join("");

// background, rays, deep (text and frame), accent
const LOOKS = [
  ["#ff6b6b", "#ff8a7a", "#9c1c3c", "#ffd166"],
  ["#1fb5a8", "#43c8b8", "#0b5560", "#ffd166"],
  ["#ff9f1c", "#ffb547", "#97400a", "#ff5d73"],
  ["#6c63e0", "#8780ee", "#33298f", "#ffcf56"],
  ["#ef5da8", "#f67fbd", "#8a1759", "#ffe066"],
  ["#2f8fe0", "#55a8ee", "#114a85", "#ffc94d"],
];

// Lines turn only at the spaces between phrases, so no Thai word is cut (ๆ stays with its word).
const words = (t: string) => t.replace(/ ๆ/g, "\u00a0ๆ").replace(/ (\d+) /g, "\u00a0$1\u00a0").split(" ").map((x) => `<span>${x}</span>`).join(" ");

function card(i: number): string {
  const f = FORTUNES[i];
  const [bg, ray, deep, pop] = LOOKS[i % LOOKS.length];
  const rays = Array.from({ length: 18 }, (_, k) => `<path d="M540 500 L${540 + 1500 * Math.cos((k * 20 * Math.PI) / 180)} ${500 + 1500 * Math.sin((k * 20 * Math.PI) / 180)} L${540 + 1500 * Math.cos(((k * 20 + 10) * Math.PI) / 180)} ${500 + 1500 * Math.sin(((k * 20 + 10) * Math.PI) / 180)}Z" fill="${ray}"/>`).join("");
  const colours = [pop, "#fff", "#7ee0c3", "#ff9ecb", "#8ecbff"];
  const confetti = Array.from({ length: 46 }, (_, k) => {
    const x = (k * 397 + i * 83) % 1080, y = (k * 251 + i * 131) % 1350;
    return `<rect x="${x}" y="${y}" width="${14 + (k % 3) * 6}" height="12" rx="4" fill="${colours[k % 5]}" transform="rotate(${(k * 47) % 180} ${x} ${y})"/>`;
  }).join("");
  const sticks = [-24, -13, -3, 8, 20].map((a, k) => `<g transform="rotate(${a} 110 190)"><rect x="103" y="${k === 2 ? 0 : 34}" width="15" height="180" rx="7" fill="#f7d9a0" stroke="${deep}" stroke-width="4"/><rect x="103" y="${k === 2 ? 0 : 34}" width="15" height="30" rx="7" fill="${k === 2 ? "#e63950" : pop}" stroke="${deep}" stroke-width="4"/></g>`).join("");
  const cup = `<svg class="cup" viewBox="0 0 220 300">${sticks}<path d="M42 130 H178 L166 276 Q110 296 54 276Z" fill="#e63950" stroke="${deep}" stroke-width="6"/><path d="M45 160 H175 L173 184 H47Z" fill="#ffd166"/><circle cx="110" cy="228" r="24" fill="#ffd166"/><path d="M110 212l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1z" fill="#e63950"/></svg>`;
  return `<style>${fonts}*{box-sizing:border-box;margin:0}body{width:1080px;height:1350px;font-family:P,"Noto Color Emoji";font-weight:600;color:${deep};background:${bg};position:relative;overflow:hidden}
  body>svg.bg{position:absolute;inset:0}
  .slip{position:absolute;left:90px;right:90px;top:80px;bottom:80px;background:#fffaf0;border-radius:56px;box-shadow:0 18px 0 ${deep}55;padding:34px}
  .in{height:100%;border:6px solid ${bg};border-radius:36px;display:flex;flex-direction:column;align-items:center;text-align:center;padding:44px 44px 40px}
  .k{font-size:46px;font-weight:700;background:${bg};color:#fff;padding:10px 44px 14px;border-radius:99px}
  .pic{position:relative;width:340px;height:340px;margin:34px 0 14px;border-radius:50%;background:${pop};display:grid;place-items:center;font-size:190px;line-height:1}
  .no{position:absolute;right:-74px;top:-4px;width:130px;height:130px;border-radius:50%;background:${deep};color:#fff;font-size:30px;line-height:1.05;display:flex;flex-direction:column;align-items:center;justify-content:center}.no b{font-size:60px;line-height:1}
  .cup{position:absolute;left:-150px;bottom:-10px;width:170px}
  span{display:inline-block;white-space:nowrap}
  h1{font-size:92px;line-height:1.35;font-weight:700}
  p{font-size:47px;line-height:1.5;margin-top:6px;text-wrap:balance}
  .tip{margin-top:auto;width:100%;background:${pop}55;border-radius:30px;padding:20px 28px 24px;font-size:39px;line-height:1.45;text-wrap:balance}.tip b{display:block;font-size:34px}
  </style><svg class="bg" viewBox="0 0 1080 1350">${rays}${confetti}</svg><div class="slip"><div class="in"><div class="k">เซียมซีปีใหม่</div><div class="pic">${f.icon}${cup}<div class="no">ใบที่<b>${f.no}</b></div></div><h1>${f.title}</h1><p>${words(f.text)}</p><div class="tip"><b>✨ เคล็ดเสริมดวง</b>${words(f.tip)}</div></div></div>`;
}

async function main() {
  mkdirSync("public/fortune", { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
  for (let i = 0; i < FORTUNES.length; i++) {
    await page.setContent(`<!doctype html><html lang="th"><body>${card(i)}</body></html>`);
    await page.evaluate(() => document.fonts.ready);
    const over = await page.evaluate(() => { const e = document.querySelector(".in")!; return e.scrollHeight > e.clientHeight || e.scrollWidth > e.clientWidth || [...e.querySelectorAll("span")].some((x) => x.getBoundingClientRect().width > 760) || document.querySelector("h1")!.getClientRects().length > 1; });
    if (over) throw new Error(`slip ${i + 1}: words do not fit`);
    await page.screenshot({ path: `public/fortune/${i + 1}.jpg`, type: "jpeg", quality: 82 });
  }
  await browser.close();
}

void main();
