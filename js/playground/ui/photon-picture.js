// The photon camera's picture: a dot for every photon caught, kept for good.
//
// An ES module with no three. page.js says where each photon landed (drawn by
// the engine's chances: detect.js photonCamera and landing).
//   const picture = newPicture();            // no dots yet
//   addDot(picture, u, v);                   // one photon at u across, v up, 0 to 1
//   paintPicture(canvas, picture, blinded);  // black with white dots; blinded
//                                            // by ordinary light: all white
// picture.caught is how many dots it has.

import { FINISHES } from "./finishes.js";

export const PIXELS = 400;       // the picture's points, across and up
// One photon: a small soft spot, as the camera's amplifier spreads it over a
// few pixels. [how far aside, how far up, how bright]
const SPOT = [];
for (let up = -2; up <= 2; up += 1) {
  for (let aside = -2; aside <= 2; aside += 1) {
    const light = Math.exp(-(aside * aside + up * up) / 1.8);
    if (light > 0.05) SPOT.push([aside, up, light]);
  }
}
// Where many photons have landed on one point the whole picture is shown
// darker, as a camera's program does, so that the brightest place is never
// more than this many dots of full white.
const FULL_WHITE = 3;

export function newPicture() {
  return { caught: 0, light: new Float32Array(PIXELS * PIXELS), most: 0 };
}

export function addDot(picture, u, v) {
  const column = Math.min(PIXELS - 1, Math.floor(u * PIXELS));
  const row = Math.min(PIXELS - 1, Math.floor((1 - v) * PIXELS));     // the canvas counts from the top
  SPOT.forEach(function ([aside, up, light]) {
    const i = column + aside;
    const j = row + up;
    if (i < 0 || j < 0 || i >= PIXELS || j >= PIXELS) return;
    const n = j * PIXELS + i;
    picture.light[n] += light;
    picture.most = Math.max(picture.most, picture.light[n]);
  });
  picture.caught += 1;
}

export function paintPicture(canvas, picture, blinded) {
  if (canvas.width !== PIXELS) canvas.width = PIXELS;
  if (canvas.height !== PIXELS) canvas.height = PIXELS;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.fillStyle = blinded ? FINISHES.cameraFull : FINISHES.cameraDark;
  context.fillRect(0, 0, PIXELS, PIXELS);
  if (blinded || !picture.caught) return;
  const image = context.getImageData(0, 0, PIXELS, PIXELS);
  const white = Math.max(1, picture.most / FULL_WHITE);
  for (let n = 0; n < picture.light.length; n += 1) {
    if (!picture.light[n]) continue;
    const grey = 255 * Math.min(1, picture.light[n] / white);
    image.data[4 * n] = grey;
    image.data[4 * n + 1] = grey;
    image.data[4 * n + 2] = grey;
  }
  context.putImageData(image, 0, 0);
}
