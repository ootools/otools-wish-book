// Self-contained vector artwork, kept inside the A4 printable margins.
const star =
  "M0-20 5.8-6.4 20-6.2 8.9 2.7 12.3 17 0 9.4-12.3 17-8.9 2.7-20-6.2-5.8-6.4Z";
const sparkle = "M0-10 2.6-2.6 10 0 2.6 2.6 0 10-2.6 2.6-10 0-2.6-2.6Z";
const twig = `
  <path d="M0 92Q48 68 52 0" fill="none" stroke="currentColor" stroke-width="2"/>
  <path d="M17 81Q-1 57 9 43Q26 56 17 81ZM29 72Q48 41 69 51Q59 69 29 72ZM37 61Q19 45 26 27Q43 39 37 61ZM45 48Q55 20 74 24Q66 45 45 48ZM49 35Q34 20 41 7Q54 18 49 35ZM53 19Q52 2 64-7Q70 10 53 19Z" fill="currentColor"/>`;

const honor = `
  <path d="M58 115V58h107M1023 58h107v57M58 725v57h107m858 0h107v-57" fill="none" stroke="#c6964b" stroke-width="2.5"/>
  <path d="M70 76h150M968 76h150M70 764h150m748 0h150" stroke="#dec69a" stroke-width="1"/>
  <g color="#bd9250"><g transform="translate(515 90) scale(.64)">${twig}</g><g transform="translate(673 90) scale(-.64 .64)">${twig}</g></g>
  <path d="m577 139-11 27 13-5 8 11 7-22m17-11 11 27-13-5-8 11-7-22" fill="#9f455a"/>
  <circle cx="594" cy="118" r="38" fill="#fff1cb" stroke="#aa7237" stroke-width="2.5"/>
  <circle cx="594" cy="118" r="31" fill="none" stroke="#c6964b" stroke-dasharray="1.6 3.6" stroke-width="1.5"/>
  <path d="${star}" transform="translate(594 119)" fill="#be8636" stroke="#925628" stroke-width=".8"/>
  <path d="${sparkle}" transform="translate(84 83)" fill="#b98235"/><path d="${sparkle}" transform="translate(1104 83)" fill="#b98235"/>
  <path d="${sparkle}" transform="translate(84 757)" fill="#b98235"/><path d="${sparkle}" transform="translate(1104 757)" fill="#b98235"/>`;

const starlight = `
  <path d="M60 64H259L222 82H125L60 130ZM1128 64H929l37 18h97l65 48Z" fill="#d2e6ff"/>
  <path d="M67 769h175l-28-15H110l-43-46Zm1054 0H946l28-15h104l43-46Z" fill="#dcecff"/>
  <path d="M74 211 101 119l66 36 57-51 54 19M1114 211l-27-92-66 36-57-51-54 19M79 672l27 34 39 16 29 22m935-72-27 34-39 16-29 22" stroke="#9eb9e0" stroke-width="1.5" fill="none"/>
  <g fill="#537bbd">${[
    [74, 211],
    [101, 119],
    [167, 155],
    [224, 104],
    [278, 123],
    [1114, 211],
    [1087, 119],
    [1021, 155],
    [964, 104],
    [910, 123],
    [79, 672],
    [106, 706],
    [145, 722],
    [174, 744],
    [1109, 672],
    [1082, 706],
    [1043, 722],
    [1014, 744],
  ]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3"/>`)
    .join("")}</g>
  <g transform="translate(594 120)">
    <circle r="38" fill="#e4efff" stroke="#4d73b0" stroke-width="2"/>
    <ellipse rx="59" ry="23" transform="rotate(-18)" fill="none" stroke="#6b99d7" stroke-width="2"/>
    <path d="${star}" transform="scale(1.14)" fill="#345daa" stroke="#f4f8ff" stroke-width="1.4"/>
    <path d="${sparkle}" transform="translate(-43 -31) scale(.67)" fill="#537bbd"/>
    <path d="${sparkle}" transform="translate(43 27) scale(.67)" fill="#537bbd"/>
  </g>`;

const growth = `
  <path d="M61 61h172Q138 76 61 173ZM1127 61H955q95 15 172 112ZM61 779V653q77 105 186 126Zm1066 0V653q-77 105-186 126Z" fill="#dfebd6"/>
  <g color="#80a183">
    <g transform="translate(87 141) rotate(-68) scale(.92)">${twig}</g>
    <g transform="translate(1101 141) scale(-1 1) rotate(-68) scale(.92)">${twig}</g>
    <g transform="translate(96 682) rotate(24) scale(.88)">${twig}</g>
    <g transform="translate(1092 682) scale(-1 1) rotate(24) scale(.88)">${twig}</g>
  </g>
  <g transform="translate(594 120)">
    <path d="M0-42 41-19v42L0 46l-41-23v-42Z" fill="#e2eddb" stroke="#5c856b" stroke-width="2.5"/>
    <path d="M0 23v-31m0 12c-6-14-17-19-26-16 0 13 11 22 26 22m0-6c3-17 15-22 27-21-2 14-12 24-27 25" fill="#9ebc98" stroke="#426c54" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${sparkle}" transform="translate(0 -24) scale(.65)" fill="#a37336"/>
  </g>`;

const designs = {
  honor: {
    art: "laurels",
    illustration: honor,
    series: "HONOR OF THE MONTH",
    label: "金色荣誉",
  },
  starlight: {
    art: "constellation",
    illustration: starlight,
    series: "STAR OF THE WEEK",
    label: "蓝色星光",
  },
  growth: {
    art: "botanical",
    illustration: growth,
    series: "GROW WITH JOY",
    label: "绿色成长",
  },
} as const;

export function certificateDesign(template: string) {
  const theme =
    template === "month"
      ? "honor"
      : template === "week"
        ? "starlight"
        : "growth";
  return { theme, ...designs[theme] };
}
