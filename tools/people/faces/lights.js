/** The lights he can stand in. Each is Human Lab's key and rim lamp with a room of glowing panels that his skin mirrors. */
const TUNING = {
  /** key and rim: [from, strength, colour]. env is a room, of Human Lab's or from ROOMS. */
  alarm: {
    key: [[-170, 150, 230], 2.7, '#fff0e6'],
    rim: [[190, 130, -170], 9, '#ff3a1c'],
    ...{ env: 'alarm', envI: 0.55, bg: ['#3a1015', '#14060a'], floor: '#23262d', exp: 1.05 },
  },
  soft: {
    key: [[-110, 300, 260], 1.5, '#f3f6ff'],
    rim: [[190, 260, -190], 0.8, '#dfe9ff'],
    ...{ env: 'day', envI: 1.25, bg: ['#c7d3de', '#9fa9b0'], floor: '#a7a49d', exp: 0.95 },
  },
  sun: {
    key: [[250, 330, 150], 8, '#ffefd2'],
    rim: [[-220, 200, -200], 0.8, '#bcd6ff'],
    ...{ env: 'day', envI: 0.4, bg: ['#a9c3dc', '#6f8294'], floor: '#a7a49d', exp: 0.85 },
  },
  screen: {
    key: [[70, 90, 260], 1.9, '#79b2ff'],
    rim: [[-190, 190, -170], 1.1, '#4d6cff'],
    ...{ env: 'screen', envI: 0.7, bg: ['#10192a', '#04060b'], floor: '#0c0f16', exp: 1.25 },
  },
  corridor: {
    key: [[-40, 400, 170], 3.2, '#fff4e4'],
    rim: [[60, 230, -260], 2.6, '#a9ccff'],
    ...{ env: 'corridor', envI: 0.7, bg: ['#454c55', '#15181d'], floor: '#23262d', exp: 1.05 },
  },
};
/** The dark of the room, and its panels: width, height, place, light. */
const ROOMS = {
  alarm: [
    [0.3, 0.07, 0.06],
    [
      [16, 12, [0, 2, -40], [22, 7, 2]],
      [9, 7, [-22, 14, 24], [11, 10.5, 10]],
      [3, 16, [26, 8, 6], [14, 1.6, 0.8]],
      [12, 9, [-34, 6, -12], [1.5, 3, 7]],
    ],
  ],
  screen: [
    [0.01, 0.015, 0.03],
    [
      [18, 11, [6, -8, 28], [1.6, 3.6, 8]],
      [4, 14, [-30, 6, -10], [0.8, 1.2, 5]],
    ],
  ],
  corridor: [
    [0.11, 0.12, 0.14],
    [
      [4, 30, [-9, 26, 10], [9, 8.6, 7.6]],
      [4, 30, [9, 26, 10], [9, 8.6, 7.6]],
      [2, 18, [30, 0, 4], [1, 2.4, 5]],
    ],
  ],
};
/** Name on the page. */
export const LOOKS = {
  alarm: 'Alarm light',
  studio: 'Plain light',
  soft: 'Soft daylight',
  sun: 'Hard sun',
  screen: 'Screen glow',
  corridor: 'Ship hallway',
};

/** Returns set(name), to be called on every step. `picture` stands behind him in the alarm. */
export function lights(stage, { THREE, T, LIGHTS }, picture) {
  Object.assign(LIGHTS, TUNING);
  const flat = (color) =>
    new THREE.MeshBasicMaterial({ color: new THREE.Color(...color), side: THREE.DoubleSide });
  const room = ([dark, panels]) => {
    const s = new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), flat(dark)));
    for (const [w, h, at, c] of panels) {
      const lamp = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat(c));
      lamp.position.set(...at);
      lamp.lookAt(0, 0, 0);
      s.add(lamp);
    }
    return stage.pmrem.fromScene(s, 0.02).texture;
  };
  const plain = stage.scene.backgroundNode;
  const aspect = T.uniform(1);
  // Keeps the picture's shape whatever shape the window has.
  const at = T.screenUV
    .sub(0.5)
    .mul(T.vec2(T.min(1, aspect.div(16 / 9)), T.min(1, T.float(16 / 9).div(aspect))))
    .add(0.5);
  const hall = T.vec4(T.texture(picture, at).rgb.mul(0.5), 1);
  let shown = null;
  return (name) => {
    aspect.value = stage.camera.aspect;
    // Building a person turns the light on again by its name.
    if (shown === name && stage.lightName === name) return;
    shown = name;
    const { env } = LIGHTS[name];
    if (ROOMS[env]) stage.envs[env] ??= room(ROOMS[env]);
    stage.light(name);
    stage.scene.backgroundNode = name === 'alarm' ? hall : plain;
    stage.scene.background = null;
    stage.pipe.needsUpdate = true;
  };
}
