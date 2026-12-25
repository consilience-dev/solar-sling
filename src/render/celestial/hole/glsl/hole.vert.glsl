uniform vec4 uFrame;   // middle and half size of the part of the picture it is drawn on, in clip space
out vec2 vAt;
void main() {
  vAt = uFrame.xy + position.xy * uFrame.zw;
  gl_Position = vec4(vAt, 0.99999, 1.0);
}
