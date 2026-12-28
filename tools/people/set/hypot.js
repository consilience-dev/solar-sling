/**
 * Math.hypot guards against numbers far too large or small for our centimetres, and takes several times as long for it. His
 * joints alone ask for it some thousand times a picture. The bundler puts this in its place everywhere (bundle.mjs); the
 * result is the same to the last digit but one.
 */
export function hypot(a = 0, b = 0, c = 0, d = 0) {
  let sum = a * a + b * b + c * c + d * d;
  // Not `...more`: that makes a list in every call.
  // biome-ignore lint/complexity/noArguments: see above
  for (let i = 4; i < arguments.length; i++) sum += arguments[i] * arguments[i];
  return Math.sqrt(sum);
}
