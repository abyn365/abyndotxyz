const escapeXml = (value: string) =>
  value.replace(/[<>&'"]/g, (character) => {
    const entities: Record<string, string> = {
      "<": "&lt;",
      ">": "&gt;",
      "&": "&amp;",
      "'": "&apos;",
      '"': "&quot;",
    };
    return entities[character];
  });

const wrapText = (value: string, maxLength: number, maxLines: number) => {
  const words = value.split(/\s+/);
  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > maxLength && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);

  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}…`;
  }

  return lines;
};

export function createOgImage({
  title,
  subtitle,
  label,
  coverImage,
}: {
  title: string;
  subtitle: string;
  label: string;
  coverImage?: string;
}) {
  const titleLines = wrapText(title, coverImage ? 14 : 20, 2);
  const subtitleLines = wrapText(subtitle, 48, 2);
  const titleMarkup = titleLines
    .map(
      (line, index) =>
        `<tspan x="72" dy="${index === 0 ? 0 : 82}">${escapeXml(line)}</tspan>`
    )
    .join("");
  const subtitleMarkup = subtitleLines
    .map(
      (line, index) =>
        `<tspan x="72" dy="${index === 0 ? 0 : 34}">${escapeXml(line)}</tspan>`
    )
    .join("");
  const coverMarkup = coverImage
    ? `<image href="${escapeXml(coverImage)}" x="812" y="185" width="316" height="260" preserveAspectRatio="xMidYMid slice" clip-path="url(#cover)" />`
    : "";
  const titleSize = title.length > 30 ? 64 : 76;
  const titleY = titleLines.length > 1 ? 270 : 310;
  const subtitleY = titleY + titleLines.length * 82 + 10;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${escapeXml(title)}">
  <defs>
    <pattern id="grid" width="44" height="44" patternUnits="userSpaceOnUse">
      <path d="M44 0H0V44" fill="none" stroke="#fff" stroke-opacity=".03"/>
    </pattern>
    <clipPath id="cover"><rect x="812" y="185" width="316" height="260" rx="16"/></clipPath>
  </defs>
  <rect width="1200" height="630" fill="#000"/>
  <rect width="1200" height="630" fill="url(#grid)"/>
  <text x="72" y="94" fill="#a855f7" font-family="monospace" font-size="16" font-weight="700">&gt;</text>
  <text x="96" y="94" fill="#a1a1aa" font-family="monospace" font-size="16" letter-spacing="2">diri.pp.ua${label ? ` / ${escapeXml(label)}` : ""}</text>
  <rect x="930" y="57" width="198" height="38" rx="19" fill="#0a0a0c" stroke="#ffffff" stroke-opacity=".08"/>
  <circle cx="950" cy="76" r="4" fill="#22c55e"/>
  <text x="965" y="81" fill="#71717a" font-family="monospace" font-size="13">${label ? "[0x1] · ARTICLE" : "[0x1] · ONLINE"}</text>
  <text x="72" y="${titleY}" fill="#f5f5f5" font-family="sans-serif" font-size="${titleSize}" font-weight="900" letter-spacing="-3">${titleMarkup}</text>
  <text x="72" y="${subtitleY}" fill="#71717a" font-family="monospace" font-size="22">${subtitleMarkup}</text>
  ${coverMarkup}
  <path d="M72 540H1128" stroke="#ffffff" stroke-opacity=".08" stroke-dasharray="4 4"/>
  <text x="72" y="580" fill="#a1a1aa" font-family="monospace" font-size="14">${label ? "&gt; diri.pp.ua" : "&gt; student dev / indonesia"}</text>
  <text x="1128" y="580" fill="#71717a" font-family="monospace" font-size="13" text-anchor="end">0x1 · ABYN</text>
</svg>`;
}
