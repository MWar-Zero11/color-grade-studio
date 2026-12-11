export interface Lut3D { id: string; name: string; size: number; data: Float32Array; domainMin: number[]; domainMax: number[] }

/** Parse an Adobe/Resolve .cube 3D LUT. Data order: red varies fastest. */
export function parseCube(text: string, name: string): Lut3D {
  let size = 0;
  let domainMin = [0, 0, 0], domainMax = [1, 1, 1];
  const vals: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    const key = parts[0].toUpperCase();
    if (key === 'LUT_3D_SIZE') size = parseInt(parts[1], 10);
    else if (key === 'LUT_1D_SIZE') throw new Error('1D LUTs are not supported; use a 3D .cube file.');
    else if (key === 'DOMAIN_MIN') domainMin = parts.slice(1, 4).map(Number);
    else if (key === 'DOMAIN_MAX') domainMax = parts.slice(1, 4).map(Number);
    else if (key === 'TITLE') continue;
    else if (parts.length >= 3) {
      const r = parseFloat(parts[0]), g = parseFloat(parts[1]), b = parseFloat(parts[2]);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) vals.push(r, g, b);
    }
  }
  if (!size || size < 2 || size > 129) throw new Error('Missing or invalid LUT_3D_SIZE.');
  if (vals.length !== size * size * size * 3) throw new Error(`Expected ${size ** 3} entries, found ${vals.length / 3}.`);
  // RGB -> RGBA for safe texture upload alignment.
  const data = new Float32Array(size ** 3 * 4);
  for (let i = 0; i < size ** 3; i++) { data[i * 4] = vals[i * 3]; data[i * 4 + 1] = vals[i * 3 + 1]; data[i * 4 + 2] = vals[i * 3 + 2]; data[i * 4 + 3] = 1; }
  return { id: crypto.randomUUID(), name, size, data, domainMin, domainMax };
}
