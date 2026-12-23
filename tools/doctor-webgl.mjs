import { launch } from './browser.mjs';

let line = 'not available';
try {
  const browser = await launch();
  const page = await browser.newPage();
  line = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return 'not available';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown renderer';
    return `ok, float targets ${gl.getExtension('EXT_color_buffer_float') ? 'yes' : 'no'}, ${name}`;
  });
  await browser.close();
} catch (e) {
  line = `failed: ${e.message.split('\n')[0]}`;
}
console.log(`webgl2   ${line}`);
process.exit(line.startsWith('ok') ? 0 : 1);
