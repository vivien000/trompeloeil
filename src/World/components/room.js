import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  PlaneGeometry,
  ShadowMaterial,
} from 'three';
import { SCREEN_HALF_HEIGHT } from './camera.js';

function createReferenceRoom(aspect = 1, halfH = SCREEN_HALF_HEIGHT) {
  const group = new Group();
  const depth = 0.85;
  const zSteps = 8;
  const xyDivisions = 6;

  const positions = [];
  const colors = [];

  const frontColor = new Color('#7aa2f7');
  const midColor = new Color('#46536b');
  const backColor = new Color('#2f3644');
  const tempColor = new Color();

  const pushSegment = (x1, y1, z1, x2, y2, z2, c1, c2) => {
    positions.push(x1, y1, z1, x2, y2, z2);
    colors.push(c1.r, c1.g, c1.b, c2.r, c2.g, c2.b);
  };

  // Depth slices (rectangular rings from z = 0 portal back to z = -depth)
  for (let i = 0; i <= zSteps; i++) {
    const t = i / zSteps;
    const z = -t * depth;
    const c =
      i === 0
        ? frontColor
        : tempColor.copy(midColor).lerp(backColor, t).clone();

    pushSegment(-halfH, -halfH, z, halfH, -halfH, z, c, c);
    pushSegment(halfH, -halfH, z, halfH, halfH, z, c, c);
    pushSegment(halfH, halfH, z, -halfH, halfH, z, c, c);
    pushSegment(-halfH, halfH, z, -halfH, -halfH, z, c, c);
  }

  // Receding lines along the 4 walls + back-wall interior grid
  for (let i = 0; i <= xyDivisions; i++) {
    const u = -halfH + (2 * halfH * i) / xyDivisions;
    const isCorner = i === 0 || i === xyDivisions;
    const startCol = isCorner ? frontColor : midColor;

    // Floor & ceiling receding lines
    pushSegment(u, -halfH, 0, u, -halfH, -depth, startCol, backColor);
    pushSegment(u, halfH, 0, u, halfH, -depth, startCol, backColor);

    // Left & right wall receding lines
    if (!isCorner) {
      pushSegment(-halfH, u, 0, -halfH, u, -depth, midColor, backColor);
      pushSegment(halfH, u, 0, halfH, u, -depth, midColor, backColor);

      // Back wall cross-grid
      pushSegment(u, -halfH, -depth, u, halfH, -depth, backColor, backColor);
      pushSegment(-halfH, u, -depth, halfH, u, -depth, backColor, backColor);
    }
  }

  const lineGeometry = new BufferGeometry();
  lineGeometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  lineGeometry.setAttribute('color', new Float32BufferAttribute(colors, 3));

  const lineMaterial = new LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.55,
  });

  const gridLines = new LineSegments(lineGeometry, lineMaterial);
  group.add(gridLines);

  // Subtle shadow-catching backdrop and floor planes inside the box
  const shadowMat = new ShadowMaterial({ opacity: 0.28 });
  const backShadowPlane = new Mesh(new PlaneGeometry(2 * halfH, 2 * halfH), shadowMat);
  backShadowPlane.position.set(0, 0, -depth + 0.001);
  backShadowPlane.receiveShadow = true;
  group.add(backShadowPlane);

  const floorShadowPlane = new Mesh(new PlaneGeometry(2 * halfH, depth), shadowMat);
  floorShadowPlane.rotation.x = -Math.PI / 2;
  floorShadowPlane.position.set(0, -halfH + 0.001, -depth / 2);
  floorShadowPlane.receiveShadow = true;
  group.add(floorShadowPlane);

  group.updateAspect = (nextAspect) => {
    group.scale.x = nextAspect || 1;
  };
  group.updateAspect(aspect);

  return group;
}

export { createReferenceRoom };
