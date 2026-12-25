// How much of the light from endlessly far away gets through to this pixel, 0 to 1. For things of `toStars`.
uniform sampler2D uCover; // the world's picture: its alpha is what is in front. Empty while the world itself is drawn
uniform vec2 uResolution;
float starCover() { return 1.0 - clamp(textureLod(uCover, gl_FragCoord.xy / uResolution, 0.0).a, 0.0, 1.0); }
