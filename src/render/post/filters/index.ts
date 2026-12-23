import { registerPostFilter } from '../chain';
import { createPainterlyFilter } from './painterly';
import { createPixelFilter } from './pixel';

registerPostFilter(createPainterlyFilter);
registerPostFilter(createPixelFilter);

export { setPainterly } from './painterly';
export { setPixel } from './pixel';
