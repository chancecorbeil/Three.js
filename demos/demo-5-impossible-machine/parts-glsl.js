// How every part of the machine is placed and moved, shared by all shaders.
//
// The impossible part: the picture is drawn without perspective, so a part can
// slide straight towards or away from the viewer without looking any different.
// Each part has a slide of its own (aShift) that brings the two loose ends of
// the machine to the same depth, which closes the loop. uJoin turns it off as
// the view turns away, and the machine is then what it really is: open.

export const partGLSL = /* glsl */ `
  in vec3 position;
  in vec3 normal;
  in float wear;
  in vec4 aX;     // rows of the part's placement
  in vec4 aY;
  in vec4 aZ;
  in vec4 aMove;  // kind of movement, rate, phase, reach
  in vec4 aLook;  // material, seed, tint, 1 for a cover that glass mode takes off
  in vec4 aShift; // slide towards the viewer: slope and offset
  in vec4 aBurst; // where it goes when taken apart, and how far along the machine it is

  uniform float uTurn;
  uniform float uTime;
  uniform float uJoin;
  uniform float uBurst;
  uniform float uGrow;
  uniform vec4 uKnock; // where the machine was last hit, and how long ago
  uniform vec3 uToEye;
  uniform vec3 uView;
  uniform mat4 uCamera;

  vec3 localPoint, localNormal, realPoint, shownPoint;
  mat3 turned;

  mat3 about(float a) {
    float c = cos(a), s = sin(a);
    return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0);
  }

  void place() {
    localPoint = position;
    localNormal = normal;
    vec3 p = position;
    mat3 turn = mat3(1.0);
    float a = uTurn * aMove.y + aMove.z;
    int kind = int(aMove.x + 0.5);
    if (kind == 1) turn = about(a);                                     // wheels
    if (kind == 2) p.x += aMove.w * sin(a);                             // sliders
    if (kind == 3) turn = about(asin(-sin(a) / 3.0));                   // connecting rods, three cranks long
    if (kind == 5) turn = about(aMove.z + aMove.w * (sin(uTime * aMove.y + aLook.y * 40.0) + 0.3 * sin(uTime * aMove.y * 3.7 + aLook.y * 9.0))); // needles
    p = turn * p;
    if (kind == 3) p.xy += aMove.w * vec2(cos(a), sin(a));
    if (kind == 4) p.x += aMove.w * (cos(a) + sqrt(9.0 - sin(a) * sin(a))); // pistons
    if (kind == 6) p.z += aMove.w * sin(uTime * aMove.y + aMove.z);     // floating

    vec3 middle = vec3(aX.w, aY.w, aZ.w);
    float grown = smoothstep(0.0, 1.0, uGrow * 2.6 - aBurst.w * 1.6);
    mat3 place = transpose(mat3(aX.xyz, aY.xyz, aZ.xyz));
    turned = place * turn;
    vec3 rest = place * p + middle;
    float slide = dot(aShift.xyz, rest) + aShift.w;

    // Taken apart in waves that travel along the machine.
    float wave = 0.5 + 0.5 * sin(uTime * 0.8 - aBurst.w * 12.566);
    float out_ = uBurst * (0.12 + 1.05 * wave * wave);
    vec3 from = middle + uView * (dot(aShift.xyz, middle) + aShift.w) - uKnock.xyz;
    float far = length(from - uToEye * dot(from, uToEye));
    float hit = far - uKnock.w * 7.0;
    out_ += 0.5 * exp(-hit * hit * 1.1 - uKnock.w * 1.1);
    realPoint = place * p * grown + middle + aBurst.xyz * (out_ + (1.0 - grown) * 2.5);
    shownPoint = realPoint + uView * slide * uJoin;
  }
`;

export const roomGLSL = /* glsl */ `
  uniform samplerCube uRoom;
  vec3 room(vec3 dir, float lod) { return textureLod(uRoom, dir, lod).rgb; }
`;

export const corrosionGLSL = /* glsl */ `
  uniform sampler2D uCorrosion; // patches, blisters, grain, scratches
  uniform sampler2D uBumps;     // slope of the rust, slope of the casting
  uniform float uBare;

  /** A cover flakes away in glass mode. */
  bool flaked(vec3 p, float cover) {
    if (cover < 0.5 || uBare <= 0.0) return false;
    float n = textureLod(uCorrosion, (p.xy + p.zx * 0.7) * 0.45, 1.0).g * 0.6 + 0.4 * textureLod(uCorrosion, (p.yz - p.xy) * 0.3, 1.0).r;
    return n < uBare * 1.1;
  }
`;
