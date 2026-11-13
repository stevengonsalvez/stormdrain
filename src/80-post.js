/* ================= post: bloom, speed blur, tone map, grain ================= */
const hdr = renderer.capabilities.isWebGL2 && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
const rtOpt = { minFilter: T3.LinearFilter, magFilter: T3.LinearFilter, format: T3.RGBAFormat, type: hdr ? T3.HalfFloatType : T3.UnsignedByteType };
const rtScene = hdr && !coarse ? new T3.WebGLMultisampleRenderTarget(4, 4, rtOpt) : new T3.WebGLRenderTarget(4, 4, rtOpt);
const rtA = new T3.WebGLRenderTarget(4, 4, { ...rtOpt, depthBuffer: false }), rtB = new T3.WebGLRenderTarget(4, 4, { ...rtOpt, depthBuffer: false });
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const sm = (fs, u) => new T3.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
const mBright = sm('uniform sampler2D t; varying vec2 vUv; void main(){ vec3 c = texture2D(t, vUv).rgb; float b = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(.75, 1.5, b), 1.); }', { t: { value: null } });
const mBlur = sm('uniform sampler2D t; uniform vec2 d; varying vec2 vUv; void main(){ vec3 c = texture2D(t, vUv).rgb * .227; c += (texture2D(t, vUv + d).rgb + texture2D(t, vUv - d).rgb) * .194; c += (texture2D(t, vUv + d * 2.).rgb + texture2D(t, vUv - d * 2.).rgb) * .121; c += (texture2D(t, vUv + d * 3.).rgb + texture2D(t, vUv - d * 3.).rgb) * .054; c += (texture2D(t, vUv + d * 4.).rgb + texture2D(t, vUv - d * 4.).rgb) * .016; gl_FragColor = vec4(c, 1.); }', { t: { value: null }, d: { value: new T3.Vector2() } });
const mFinal = sm(`uniform sampler2D tS, tB; uniform float uBlur, uTime, uBloom, uExp; varying vec2 vUv;
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 d = vUv - .5; float r = length(d), k = uBlur * smoothstep(.06, .7, r); vec3 c = vec3(0.);
  for (int i = 0; i < 8; i++) c += texture2D(tS, vUv - d * k * float(i) / 7.).rgb;
  c /= 8.; float ca = .003 * r + k * .03;
  c.r = mix(c.r, texture2D(tS, vUv - d * ca).r, .5); c.b = mix(c.b, texture2D(tS, vUv + d * ca).b, .5);
  c += texture2D(tB, vUv).rgb * uBloom;
  c = aces(c * uExp); c *= 1. - smoothstep(.35, .95, r) * .6;
  c = pow(c, vec3(1. / 2.2)) + (hash(vUv * 900. + uTime) - .5) * .03;
  gl_FragColor = vec4(c, 1.);
}`, { tS: { value: null }, tB: { value: null }, uBlur: { value: 0 }, uTime: { value: 0 }, uBloom: { value: .9 }, uExp: { value: 1.1 } });
const qScene = new T3.Scene(), qCam = new T3.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new T3.Mesh(new T3.PlaneGeometry(2, 2), mBright); quad.frustumCulled = false; qScene.add(quad);
const pass = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(qScene, qCam); };

