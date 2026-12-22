import { Mesh, MeshPhysicalMaterial, SphereGeometry, TorusKnotGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createStage, launch } from '../../shared/stage.js';

launch(() => {
  const stage = createStage(document.querySelector('#view'));

  // Three placeholders that show how the lighting treats matte, glossy and
  // metal surfaces. Replace them with your own.
  const add = (geometry, material, x, y) => {
    const mesh = new Mesh(geometry, new MeshPhysicalMaterial(material));
    mesh.position.set(x, y, 0);
    mesh.castShadow = mesh.receiveShadow = true;
    stage.scene.add(mesh);
    return mesh;
  };
  const box = add(new RoundedBoxGeometry(1.2, 1.2, 1.2, 8, 0.18), { color: '#e8a33d', roughness: 0.75 }, -1.9, 0.6);
  const ball = add(new SphereGeometry(0.75, 96, 64), { color: '#c3122f', roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.04 }, 0, 0.75);
  const knot = add(new TorusKnotGeometry(0.42, 0.16, 220, 32), { color: '#d9dde2', metalness: 1, roughness: 0.16 }, 1.9, 0.85);

  box.rotation.y = 0.5;
  stage.run((dt, time) => {
    knot.rotation.y += dt * 0.4;
    ball.position.y = 0.75 + 0.35 * Math.abs(Math.sin(time * 2));
  });
});
