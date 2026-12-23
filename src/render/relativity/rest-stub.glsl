// Stands in for <relativity> to show that the real chunk changes nothing at rest. Test only.
uniform highp sampler2D uBlackbodyLUT;
uniform highp sampler2D uSpectrumLUT;
highp vec3 relUnaberrate(highp vec3 d) { return d; }
highp float relDoppler(highp vec3 d) { return 1.0; }
highp float relDopplerApparent(highp vec3 d) { return 1.0; }
highp vec3 relWorldPosition(highp vec3 p) { return p; }
highp vec3 relBlackbody(highp float tempK, highp float D) {
  highp float t = log(tempK / 500.0) / log(1000.0);
  return textureLod(uBlackbodyLUT, vec2((clamp(t, 0.0, 1.0) * 255.0 + 0.5) / 256.0, 0.5), 0.0).rgb;
}
highp vec3 relBlackbodyPoint(highp float tempK, highp float D) { return relBlackbody(tempK, D); }
highp vec3 relLine(highp float nm, highp float D) {
  highp float t = (nm - 300.0) / 500.0;
  return textureLod(uSpectrumLUT, vec2((clamp(t, 0.0, 1.0) * 255.0 + 0.5) / 256.0, 0.5), 0.0).rgb;
}
highp vec3 relSurface(highp vec3 rgb, highp float lightK, highp float D) { return rgb; }
