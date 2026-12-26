import { bloom } from 'three/addons/tsl/display/BloomNode.js';

const TUNING = { strength: 0.5, radius: 0.65, from: 0.9, shoulder: 1.6 };

/** Lets what shines glow into the picture around it, over Human Lab's own picture. */
export function finish(stage, { THREE, T }) {
  const seen = stage.pass.getTextureNode('output');
  const glow = bloom(seen, TUNING.strength, TUNING.radius, TUNING.from);
  const drawn = stage.pipe.outputNode;
  stage.pipe.outputNode = T.Fn(() => {
    const c = drawn.toVar();
    const g = glow.rgb.mul(stage.exposure);
    const soft = g.div(g.mul(TUNING.shoulder).add(1));
    // Laid over like a second exposure, so that it never clips.
    return T.vec4(
      T.vec3(1).sub(
        T.vec3(1)
          .sub(c.rgb.clamp(0, 1))
          .mul(T.vec3(1).sub(soft.clamp(0, 1))),
      ),
      1,
    );
  })();
  stage.pipe.needsUpdate = true;
}
