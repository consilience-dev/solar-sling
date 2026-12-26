/**
 * Faces to choose from. Each is a mix of Human Lab's 72 face movements, 0 to 1, laid over its neutral mood.
 * A movement without _L or _R drives both sides. chin is how far his head is lowered, in radians.
 */
export const FACES = [
  {
    id: 'determined',
    name: 'Determined',
    note: 'Brows down, lips pressed, jaw set',
    face: {
      browLowerer: 1,
      noseWrinkler: 0.22,
      lidTightener: 0.45,
      lipPressor: 0.45,
      lipTightener: 0.35,
      nostrilDilator: 0.45,
      jawThrust: 0.15,
    },
    chin: 0.16,
  },
  {
    id: 'focused',
    name: 'Focused',
    note: 'Calm but locked on',
    face: {
      browLowerer: 0.75,
      noseWrinkler: 0.08,
      lidTightener: 0.3,
      lipPressor: 0.15,
      nostrilDilator: 0.2,
    },
    chin: 0.1,
  },
  {
    id: 'scared-focused',
    name: 'Scared but focused',
    note: 'Eyes wide, brows low, mouth tight',
    face: {
      browLowerer: 0.85,
      noseWrinkler: 0.2,
      upperLidRaiser: 0.95,
      lidTightener: 0.05,
      lipStretcher: 0.4,
      lipPressor: 0.35,
      lipTightener: 0.3,
      nostrilDilator: 0.6,
    },
    chin: 0.2,
  },
  {
    id: 'straining',
    name: 'Straining',
    note: 'Gritted teeth, giving it everything',
    face: {
      browLowerer: 1,
      lidTightener: 0.7,
      cheekRaiser: 0.4,
      noseWrinkler: 0.55,
      upperLipRaiser: 0.6,
      lipStretcher: 0.9,
      lowerLipDepressor: 0.9,
      nostrilDilator: 0.5,
      nasolabialFurrow: 0.4,
    },
    chin: 0.14,
  },
  {
    id: 'breathless',
    name: 'Out of breath',
    note: 'Serious eyes, breathing hard',
    face: {
      browLowerer: 1,
      noseWrinkler: 0.15,
      lidTightener: 0.35,
      jawDrop: 0.13,
      lipStretcher: 0.35,
      lowerLipDepressor: 0.3,
      nostrilDilator: 0.7,
    },
    chin: 0.12,
  },
  {
    id: 'grim',
    name: 'Grim',
    note: 'Knows it is bad, keeps going',
    face: {
      browLowerer: 0.85,
      noseWrinkler: 0.1,
      lidTightener: 0.3,
      lipCornerDepressor: 0.6,
      chinRaiser: 0.35,
      lipPressor: 0.35,
      nasolabialFurrow: 0.3,
    },
    chin: 0.12,
  },
  {
    id: 'shouting',
    name: 'Shouting an order',
    note: 'Mouth open, brows hard down',
    face: {
      browLowerer: 1,
      noseWrinkler: 0.5,
      lidTightener: 0.4,
      jawDrop: 0.42,
      upperLipRaiser: 0.4,
      lipStretcher: 0.5,
      lowerLipDepressor: 0.7,
      nostrilDilator: 0.5,
      nasolabialFurrow: 0.5,
    },
    chin: 0.08,
  },
  {
    id: 'flinching',
    name: 'Flinching',
    note: 'Shielding his eyes from the heat',
    face: {
      browLowerer: 1,
      lidTightener: 0.9,
      cheekRaiser: 0.8,
      eyesClosed: 0.15,
      noseWrinkler: 0.6,
      upperLipRaiser: 0.5,
      lipStretcher: 0.7,
      lowerLipDepressor: 0.4,
    },
    chin: 0.18,
  },
];

/** The six moods that come with Human Lab, as they are. */
export const READY = [
  { id: 'afraid', name: 'Afraid', note: 'The one in the picture you saw', mood: 'afraid' },
  { id: 'angry', name: 'Angry', note: 'Ready-made', mood: 'angry' },
  { id: 'tired', name: 'Tired', note: 'Ready-made', mood: 'tired' },
  { id: 'sad', name: 'Sad', note: 'Ready-made', mood: 'sad' },
  { id: 'neutral', name: 'Neutral', note: 'Ready-made', mood: 'neutral' },
  { id: 'happy', name: 'Happy', note: 'Ready-made', mood: 'happy' },
];

/** Every movement Human Lab's face has, in plain words. Where the eyes look has controls of its own. */
export const MOVES = [
  [
    'Brows',
    {
      'Brows down and together': 'browLowerer',
      'Inner brows up': 'innerBrowRaiser',
      'Outer brows up': 'outerBrowRaiser',
    },
  ],
  [
    'Eyes',
    {
      'Eyes wide': 'upperLidRaiser',
      'Eyes narrowed': 'lidTightener',
      'Eyes closing': 'eyesClosed',
      'Cheeks up': 'cheekRaiser',
    },
  ],
  [
    'Nose',
    {
      'Nose wrinkled': 'noseWrinkler',
      'Nostrils flared': 'nostrilDilator',
      'Nostrils pinched': 'nostrilCompressor',
    },
  ],
  [
    'Mouth',
    {
      'Corners up': 'lipCornerPuller',
      'Corners down': 'lipCornerDepressor',
      'Corners tucked in': 'dimpler',
      'Lips pressed': 'lipPressor',
      'Lips tight': 'lipTightener',
      'Lips pulled wide': 'lipStretcher',
      'Lips rolled in': 'lipSuck',
      'Lips together': 'lipsToward',
      'Lips pushed out': 'lipPucker',
      'Lips in an O': 'lipFunneler',
      'Upper teeth showing': 'upperLipRaiser',
      'Lower teeth showing': 'lowerLipDepressor',
      'Mouth lines': 'nasolabialFurrow',
      'Mouth to the left': 'mouthRight',
      'Mouth to the right': 'mouthLeft',
    },
  ],
  [
    'Jaw and cheeks',
    {
      'Jaw open': 'jawDrop',
      'Jaw forward': 'jawThrust',
      'Jaw to the left': 'jawSidewaysRight',
      'Jaw to the right': 'jawSidewaysLeft',
      'Chin pushed up': 'chinRaiser',
      'Cheeks puffed': 'cheekPuff',
      'Cheeks sucked in': 'cheekSuck',
    },
  ],
];
