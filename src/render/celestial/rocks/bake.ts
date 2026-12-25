import {
  ClampToEdgeWrapping,
  DataTexture,
  GLSL3,
  HalfFloatType,
  type IUniform,
  LinearFilter,
  LinearMipmapLinearFilter,
  type MagnificationTextureFilter,
  type MinificationTextureFilter,
  NearestFilter,
  RepeatWrapping,
  type Texture,
  Vector3,
  Vector4,
  WebGLArrayRenderTarget,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import * as THREE from 'three';
import { FullscreenPass } from '../../post/fullscreen';
import colourFrag from './glsl/colour.frag.glsl?raw';
import grainFrag from './glsl/grain.frag.glsl?raw';
import heightFrag from './glsl/height.frag.glsl?raw';
import horizonFrag from './glsl/horizon.frag.glsl?raw';
import normalFrag from './glsl/normal.frag.glsl?raw';
import { CUTS, faceWay, holesNear, type RockShape } from './shape';
