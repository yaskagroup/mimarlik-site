import * as T from "three";

// One batched draw per floor. Penumbrae stay attached to the furniture at
// every camera angle without a full-screen depth/normal pass.
export function contactShadows(model) {
  const positions = [],
    coords = [],
    densities = [];
  function shade(x, z, width, depth, angle, spread, opacity, y = 0.034) {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const a = width / 2,
      b = depth / 2;
    for (const [sx, sz] of [
      [-1, -1],
      [-1, 1],
      [1, 1],
      [-1, -1],
      [1, 1],
      [1, -1],
    ]) {
      const u = (a + spread) * sx,
        v = (b + spread) * sz;
      positions.push(x + c * u - s * v, y, z + s * u + c * v);
      coords.push(u, v, a, b);
      densities.push(spread, opacity);
    }
  }
  return {
    shade,
    build() {
      const g = new T.BufferGeometry();
      for (const [name, data, n] of [
        ["position", positions, 3],
        ["extent", coords, 4],
        ["shade", densities, 2],
      ])
        g.setAttribute(name, new T.Float32BufferAttribute(data, n));
      const mesh = new T.Mesh(
        g,
        new T.ShaderMaterial({
          depthWrite: false,
          transparent: true,
          vertexShader: `attribute vec4 extent; attribute vec2 shade;
     varying vec4 box; varying vec2 falloff;
     void main(){ box=extent; falloff=shade; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
          fragmentShader: `varying vec4 box; varying vec2 falloff;
     void main(){
       vec2 q=abs(box.xy)-box.zw;
       float d=length(max(q,0.))+min(max(q.x,q.y),0.);
       float alpha=1.-smoothstep(-.65,1.,d/falloff.x);
       gl_FragColor=vec4(.054,.033,.022,alpha*falloff.y);
     }`,
        }),
      );
      model.add(mesh);
    },
  };
}
