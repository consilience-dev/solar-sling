// Rest-frame stand-in used only while no shared <relativity> chunk is registered.
uniform float uRelBeta;
vec3 relWorldPosition(vec3 worldPos) { return worldPos; }
float relDoppler(vec3 dRest) { return 1.0; }
vec3 relBlackbody(float tempK, float D) { return vec3(1.0); }
