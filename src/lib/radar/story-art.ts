import sharp from "sharp";
import type { Story } from "./story-model";

const scenes = {
  room: '<path fill="#efa963" d="M0 0H720V880H0z"/><g fill="#9fd7ca" stroke="#33303c" stroke-width="12"><path d="M50 230h224v310H50zM162 230v310M50 385h224"/></g><path fill="#944f48" d="M0 860l720-110v530H0z"/><path fill="#e8ba84" stroke="#33303c" stroke-width="10" d="M0 820l720-80v100L0 940z"/>',
  city: '<path fill="#f4bb95" d="M0 0H720V1280H0z"/><circle cx="560" cy="270" r="105" fill="#ffd983"/><g stroke="#343047" stroke-width="9" fill="#9994b6"><path d="M-10 820V440h180v380M160 820V305h230v515M380 820V475h170v345M540 820V380h200v440"/></g><path stroke="#f3dbad" stroke-width="30" stroke-dasharray="32 20" d="M20 512h130m40-80h175m45 146h120m40-116h140"/><path fill="#626174" d="M0 825h720v455H0z"/>',
  hills:
    '<path fill="#abdaca" d="M0 0H720V1280H0z"/><circle cx="540" cy="295" r="115" fill="#ffe19c"/><path fill="#6e9e98" d="M0 680l235-300 156 190 155-220 174 230v700H0z"/><path fill="#386e68" d="M0 715q150-170 360-25t360-30v620H0z"/><path fill="#e7b776" d="M340 680q330 75-10 148T450 1280H80q-70-245 170-387t90-213z"/>',
};
const character =
  '<g stroke="#332a39" stroke-width="10" stroke-linejoin="round"><path fill="#db7665" d="M217 876q1-165 117-165t137 165z"/><path fill="#efb588" d="M274 626q-5-94 75-90 86 0 82 96l-11 54q-23 68-85 42-54-17-61-102z"/><path fill="#383345" d="M267 627q-18-117 82-116 75 0 91 79-66-12-92-35-16 46-81 72z"/><path fill="none" d="M343 690q26 17 47-6"/><g fill="#332a39" stroke="none"><circle cx="336" cy="633" r="8"/><circle cx="399" cy="631" r="8"/></g></g>';

export async function storyBackdrop(
  style: Story["style"],
  setting: Story["scenes"][number]["setting"],
) {
  const kinetic =
    '<rect width="720" height="1280" fill="#26213c"/><circle cx="610" cy="270" r="180" fill="#886ff8"/><path d="M-80 1020l900-380" stroke="#f9c780" stroke-width="75"/>';
  return svgImage(style === "kinetic" ? kinetic : scenes[setting]);
}

export function storyCharacter(index: number) {
  const pose =
    index % 2
      ? '<path d="M417 780q65 22 86-49l19 3q-3 108-100 96" fill="#efb588" stroke="#332a39" stroke-width="9"/>'
      : '<path d="M283 780q-28 12-35 53l-17-6q3-52 31-70" fill="#efb588" stroke="#332a39" stroke-width="9"/>';
  const legs =
    '<path d="M258 855h160l7 113h-58l-16-72-19 72h-59z" fill="#44415b" stroke="#332a39" stroke-width="10"/>';
  return svgImage(legs + character + pose);
}

function svgImage(art: string) {
  return sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280">' + art + "</svg>",
    ),
  )
    .png()
    .toBuffer();
}

export async function storyCaption(text: string, style: Story["style"]) {
  const escaped = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const font = style === "cinema" ? "Georgia Bold 38" : "Arial Bold 46";
  const { data, info } = await sharp({
    text: {
      text: '<span foreground="white">' + escaped + "</span>",
      font,
      width: 560,
      align: "centre",
      wrap: "word-char",
      rgba: true,
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
  return sharp({
    create: {
      width: info.width + 48,
      height: info.height + 36,
      channels: 4,
      background: style === "kinetic" ? "#5535b3" : "#262130ec",
    },
  })
    .composite([{ input: data, gravity: "centre" }])
    .png()
    .toBuffer();
}
