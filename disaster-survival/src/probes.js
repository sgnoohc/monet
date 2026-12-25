// Points where the baker also records light arriving from six directions. The player and
// the plants are lit from these, and the camera's exposure follows them.
const x0 = -9, y0 = -33, nx = 20, ny = 45, hs = [1.2, 5], step = 3;
export const PROBES = { x0, y0, nx, ny, nh: hs.length, step, hs, n: nx * ny * hs.length, at: i => [x0 + (i % nx) * step, y0 + (Math.floor(i / nx) % ny) * step, hs[Math.floor(i / nx / ny)]] };
