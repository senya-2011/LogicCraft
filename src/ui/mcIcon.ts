/** Small pixel-art grass block (our own drawing) shown next to "Export to Minecraft" in the menu. */
const px = (x: number, y: number, c: string) => `<rect x="${x}" y="${y}" width="1" height="1" fill="${c}"/>`;
function build(): string {
  const rows = [
    'GGGGGGGGGGGGGGGG', 'GgGGGgGGGGgGGGgG', 'GGGGGGGGGGGGGGGG', 'GGgGGGGGgGGGGGGG',
    'DGDDGDGGDDGDDGGD', 'DDDDDDDDDDDDDDDD', 'DDdDDDDdDDDDDdDD', 'DDDDDDDDDDDDDDDD',
    'DDDDdDDDDDDdDDDD', 'DDDDDDDDDDDDDDDD', 'DdDDDDDDDdDDDDDD', 'DDDDDDDDDDDDDDDD',
    'DDDDDdDDDDDDDdDD', 'DDDDDDDDDDDDDDDD', 'DDdDDDDDdDDDDDDD', 'DDDDDDDDDDDDDDDD',
  ];
  const col: Record<string, string> = { G: '#5fb23a', g: '#4c9a2e', D: '#8a5a33', d: '#74492a' };
  let s = '';
  rows.forEach((r, y) => [...r].forEach((ch, x) => (s += px(x, y, col[ch]))));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">${s}<rect x="0.5" y="0.5" width="15" height="15" fill="none" stroke="#222" stroke-width="1"/></svg>`;
}
export const MC_ICON = `data:image/svg+xml;utf8,${encodeURIComponent(build())}`;
