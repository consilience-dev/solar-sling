/** Public surface of the render layer for the app. */
export { pickTier } from './gpuInfo';
export { defaultQuality, TIERS } from './quality';
export {
  createRenderer,
  type DrawnPicture,
  type PreparingRenderer,
  type RendererOptions,
} from './renderer';
export { registerCruiseView, registerTransitView } from './views';
