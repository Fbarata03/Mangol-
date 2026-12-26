/**
 * Authored line icons (24×24, 2px stroke, round joins, currentColor) — one consistent family
 * for the dock, HUD needs and panels. Built as SVG elements (no innerHTML).
 */
const PATHS: Record<string, string[]> = {
  phone: ['M8 2.5h8a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5Z', 'M11 18.5h2'],
  map: ['M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20Z', 'M9 4v13.5', 'M15 6.5V20'],
  target: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', 'M12 12.5a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1Z'],
  bag: ['M5 8.5h14l-1 12H6Z', 'M9 8.5V6a3 3 0 0 1 6 0v2.5', 'M9 12.5h6'],
  hand: ['M8 13V5.5a1.5 1.5 0 0 1 3 0V11', 'M11 11V4a1.5 1.5 0 0 1 3 0v7', 'M14 11V5.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a5.5 5.5 0 0 1-4.4-2.2L3.6 15a1.6 1.6 0 0 1 2.4-2.1L8 15'],
  chat: ['M4 5.5h16v10H10l-4 3.5v-3.5H4Z', 'M8 9.5h8', 'M8 12.5h5'],
  mic: ['M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3Z', 'M6 11a6 6 0 0 0 12 0', 'M12 17v4', 'M9 21h6'],
  food: ['M3.5 11h17a8.5 8.5 0 0 1-17 0Z', 'M8 7.5c0-1.5 1-1.5 1-3', 'M12 7.5c0-1.5 1-1.5 1-3', 'M16 7.5c0-1.5 1-1.5 1-3'],
  bolt: ['M13 2.5 5 13.5h6l-1 8 8-11h-6Z'],
  drop: ['M12 3s6.5 7 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10 12 3 12 3Z'],
  // On-screen game controls
  jump: ['M12 19V6', 'M6.5 11.5 12 6l5.5 5.5', 'M6 21h12'],
  action: ['M9 11V5.5a1.5 1.5 0 0 1 3 0V11', 'M12 10.5V9a1.5 1.5 0 0 1 3 0v2', 'M15 11a1.5 1.5 0 0 1 3 0v3.5a6.5 6.5 0 0 1-6.5 6.5h-.8a5 5 0 0 1-4-2l-2.6-3.4a1.5 1.5 0 0 1 2.3-1.9L9 15'],
  car: ['M4 16.5V13l1.8-4.6A2 2 0 0 1 7.7 7h8.6a2 2 0 0 1 1.9 1.4L20 13v3.5', 'M3 13h18v3.5H3Z', 'M7 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z', 'M17 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z'],
  run: ['M5 6l6 6-6 6', 'M13 6l6 6-6 6'],
  horn: ['M4 10v4h3l6 4V6l-6 4Z', 'M16.5 9a4 4 0 0 1 0 6', 'M19 6.5a7.5 7.5 0 0 1 0 11'],
  radio: ['M4 9h16v11H4Z', 'M7 9 17 4', 'M15.5 15.5a1.5 1.5 0 1 0 0-.01', 'M7 13h4', 'M7 16h4'],
  siren: ['M7 18v-5a5 5 0 0 1 10 0v5', 'M5 18h14v3H5Z', 'M12 3v2', 'M4.5 6.5 6 8', 'M19.5 6.5 18 8'],
  pause: ['M9 6v12', 'M15 6v12'],
  close: ['M6 6l12 12', 'M18 6 6 18'],
  more: ['M4.5 12h1', 'M11.5 12h1', 'M18.5 12h1'],
  gas: ['M6 13l6-6 6 6', 'M6 19l6-6 6 6'],
  brake: ['M6 5l6 6 6-6', 'M6 11l6 6 6-6'],
  left: ['M15 5l-7 7 7 7'],
  right: ['M9 5l7 7-7 7'],
  handbrake: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M10 16.5v-9h2.75a2.75 2.75 0 0 1 0 5.5H10'],
  exit: ['M14 4h5v16h-5', 'M10 8l-4 4 4 4', 'M6 12h9'],
};

const NS = 'http://www.w3.org/2000/svg';

export function icon(name: string, size = 22): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: String(size), height: String(size), fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  svg.classList.add('ico');
  for (const d of PATHS[name] ?? []) {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}
