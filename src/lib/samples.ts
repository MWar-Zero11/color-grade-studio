// Procedurally drawn sample images so the app can be tried without uploads.
function scene(w: number, h: number, sky: string[], ground: string, sun: string, seed: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, h);
  sky.forEach((s, i) => g.addColorStop(i / (sky.length - 1), s));
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  const sg = x.createRadialGradient(w * 0.68, h * 0.42, 0, w * 0.68, h * 0.42, h * 0.3);
  sg.addColorStop(0, sun); sg.addColorStop(0.25, sun); sg.addColorStop(1, 'transparent');
  x.fillStyle = sg; x.fillRect(0, 0, w, h);
  let r = seed;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  for (let layer = 0; layer < 3; layer++) {
    x.fillStyle = ground; x.globalAlpha = 0.45 + layer * 0.27;
    x.beginPath(); x.moveTo(0, h);
    for (let i = 0; i <= 12; i++) x.lineTo((i / 12) * w, h * (0.55 + layer * 0.12) - rnd() * h * 0.12);
    x.lineTo(w, h); x.fill();
  }
  x.globalAlpha = 1;
  // A "subject": a figure silhouette with a warm rim.
  x.fillStyle = '#1b1410';
  x.beginPath(); x.ellipse(w * 0.3, h * 0.62, w * 0.04, h * 0.17, 0, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.arc(w * 0.3, h * 0.4, w * 0.03, 0, Math.PI * 2); x.fill();
  return c;
}

export async function sampleFiles(): Promise<File[]> {
  const defs: [string, string[], string, string, number][] = [
    ['Golden hour', ['#2a3f6e', '#e8875a', '#ffd08a'], '#3b2a22', '#fff3c4', 7],
    ['Blue night', ['#05070f', '#14294a', '#2d5f7c'], '#0b1620', '#cfe8ff', 11],
    ['Overcast field', ['#9aa4a8', '#c9cfcc', '#dfe3de'], '#4d5c3a', '#ffffff', 23],
    ['Neon dusk', ['#1c0630', '#7a1e6e', '#ff5f6d'], '#120a1d', '#ffd1f0', 31],
  ];
  const out: File[] = [];
  for (const [name, sky, ground, sun, seed] of defs) {
    const c = scene(1200, 800, sky, ground, sun, seed);
    const b = await new Promise<Blob>((res) => c.toBlob((x) => res(x!), 'image/jpeg', 0.92));
    out.push(new File([b], `${name}.jpg`, { type: 'image/jpeg' }));
  }
  return out;
}
