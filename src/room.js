// Y-up orthographic view. The mannequin poses illustrate the chosen input only.
function makeRoom(canvas) {
  const ctx = canvas.getContext('2d'),
    tau = Math.PI * 2,
    { sin, cos } = Math;
  let lastFrame = '';
  let yaw = -0.17,
    pitch = 0.36,
    zoom = 1,
    drag = null;
  const rand = randomStream(2805);
  const dust = Array.from({ length: 340 }, () => [rand() * 5.5 - 2.75, rand() * 2, rand() * 3 - 1.5, rand()]);
  const seeds = Array.from({ length: 1150 }, () => [rand(), rand() * tau, rand(), rand()]);
  const camera = (dx, dy) => {
    yaw += dx;
    pitch = clamp(pitch + dy, 0.08, 1.28);
  };
  const scale = (z) => (zoom = clamp(zoom * z, 0.65, 2.4));
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = e;
  };
  canvas.onpointermove = (e) => {
    if (drag) {
      camera((e.clientX - drag.clientX) * 0.008, (e.clientY - drag.clientY) * 0.006);
      drag = e;
    }
  };
  canvas.onlostpointercapture = canvas.onpointercancel = () => (drag = null);
  canvas.onkeydown = (e) => {
    let key = e.key;
    if (key.startsWith('Arrow'))
      camera(
        (key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0) * 0.12,
        (key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0) * 0.1,
      );
    else if (key === '+' || key === '=') scale(1.12);
    else if (key === '-') scale(0.89);
    else return;
    e.preventDefault();
  };
  function draw(time, scene, walkTime, route) {
    const [w, h] = sizeCanvas(canvas, ctx);
    if (!w) return;
    const key = [time, scene, walkTime, route, w, h, canvas.width, yaw, pitch, zoom].join(',');
    if (key === lastFrame) return;
    lastFrame = key;
    const k = Math.min(w / 6.45, (h - 50) / 3.24) * zoom;
    const cy = cos(yaw),
      sy = sin(yaw),
      cp = cos(pitch),
      sp = sin(pitch);
    function project(x, y, z) {
      const d = z * cy - x * sy;
      return [w / 2 + k * (x * cy + z * sy), h * 0.49 + k * ((0.84 - y) * cp + d * sp)];
    }
    function stroke(points, color, lw = 1, close = false, fill = null) {
      ctx.beginPath();
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (close) ctx.closePath();
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
    function circle(x, y, r, color) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, tau);
      ctx.fillStyle = color;
      ctx.fill();
    }
    function halo(x, y, r, col) {
      let g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, col + '4c');
      g.addColorStop(1, col + '00');
      circle(x, y, r, g);
    }
    function ring(x, y, z, r, c, lw = 1) {
      const p = [];
      for (let n = 0; n < 64; n++)
        p.push(project(x + r * cos((n * tau) / 64), y, z + r * sin((n * tau) / 64)));
      stroke(p, c, lw, true);
    }
    ctx.clearRect(0, 0, w, h);
    const X = 2.7,
      Z = 1.52;
    const corners = [
      [-X, -Z],
      [X, -Z],
      [X, Z],
      [-X, Z],
    ];
    const plane = (y) => corners.map(([x, z]) => project(x, y, z));
    stroke(plane(0), '#447d9966', 1, true, '#15334548');
    for (let i = -10; i <= 10; i++)
      stroke(
        [project((i * X) / 10, 0, -Z), project((i * X) / 10, 0, Z)],
        i % 2 ? '#44728b35' : '#4a8ba950',
        0.8,
      );
    for (let i = -6; i <= 6; i++)
      stroke(
        [project(-X, 0, (i * Z) / 6), project(X, 0, (i * Z) / 6)],
        i % 2 ? '#44728b35' : '#4a8ba950',
        0.8,
      );
    for (let i = -10; i <= 10; i += 2)
      for (let j = -6; j <= 6; j += 2) circle(...project((i * X) / 10, 0, (j * Z) / 6), 1, '#7daac678');
    for (const [x, z] of corners) {
      const a = project(x, 0, z),
        b = project(x, 1.8, z),
        g = ctx.createLinearGradient(...a, ...b);
      g.addColorStop(0, '#6497be66');
      g.addColorStop(1, '#6497be05');
      stroke([a, b], g);
      stroke([project(x * 0.93, 0, z), a, project(x, 0, z * 0.87)], '#8dc6df99', 1.6);
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const [x, y, z, p] of dust) {
      ctx.globalAlpha = 0.12 + 0.27 * (0.5 + sin(p * 43 + time) * 0.5);
      circle(...project(x, y + 0.05 * sin(time + p * 28), z), p * 0.95 + 0.18, '#55d6fe');
    }
    ctx.globalAlpha = 1;
    // A stylised field between the two simulated endpoints.
    const left = project(-2.16, 0.63, 0),
      right = project(2.16, 0.63, 0);
    const ribbon = ctx.createLinearGradient(...left, ...right);
    ribbon.addColorStop(0, '#12cfff');
    ribbon.addColorStop(0.5, '#15b9c6');
    ribbon.addColorStop(1, '#9466ff');
    const amplitude = scene === 'walking' ? 0.35 : scene === 'standing' ? 0.21 : 0.12;
    for (let j = -16; j <= 16; j++) {
      let pts = [];
      for (let i = 0; i <= 106; i++) {
        const t = i / 106,
          m = j / 16,
          s = sin(Math.PI * t),
          phi = t * tau * 2.4 - time * 2.3;
        const y =
          0.63 +
          s *
            (0.2 +
              amplitude *
                (0.88 * sin(phi + m * 1.7) + 0.56 * cos(t * tau * 3.7 + time * 1.3 + m * 2.3) + m * 0.48));
        pts.push(project((t - 0.5) * 4.32, y, s * (0.64 * m + 0.27 * cos(phi + m))));
      }
      ctx.globalAlpha = j % 5 === 0 ? 0.39 : 0.135;
      stroke(pts, ribbon, j % 5 === 0 ? 1.1 : 0.7);
    }
    ctx.globalAlpha = 1;
    for (const sign of [-1, 1]) {
      const x = sign * 2.16,
        color = sign < 0 ? '#43cfff' : '#ad8aff';
      for (let i = 0; i < 4; i++) {
        const a = (time * 0.52 + i * 0.25) % 1;
        const p = [];
        for (let b = -1.17; b < 1.18; b += 0.055)
          p.push(project(x - sign * (a + 0.15) * 0.72 * cos(b), 0.63 + (a + 0.15) * 0.62 * sin(b), 0));
        ctx.globalAlpha = (1 - a) * 0.64;
        stroke(p, color, 1.35);
      }
      ctx.globalAlpha = 1;
      const [u, v] = project(x, 0.63, 0);
      halo(u, v, k * 0.42, color);
      stroke([project(x, 0, 0), [u, v]], color + 'bb', 1.3);
      for (let i = 0; i < 3; i++) ring(x, 0.01, 0, 0.115 + i * 0.088, color + ['dc', '75', '40'][i], 1.25);
      circle(...project(x, 0, 0), 3, color);
      ctx.globalCompositeOperation = 'source-over';
      const a = clamp(k * 0.167, 11, 21);
      circle(u, v, a + 1, color);
      circle(u, v, a, '#0c2032');
      if (sign < 0) {
        for (let i of [0.47, 0.77]) {
          ctx.beginPath();
          ctx.arc(u, v + a * 0.33, a * i, -2.35, -0.8);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
        circle(u, v + a * 0.3, 1.9, color);
      } else {
        for (let i = -1; i < 3; i++) {
          ctx.fillStyle = color;
          ctx.fillRect(u + (i * 0.29 - 0.27) * a, v - a * (0.05 + i * 0.22), a * 0.16, a * (0.47 + i * 0.22));
        }
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = color;
      ctx.font = '500 12px Plex, monospace';
      ctx.fillText(sign < 0 ? 'TX' : 'RX', u, v - a - 11);
      ctx.globalCompositeOperation = 'lighter';
    }
    if (route) {
      ctx.setLineDash([4, 6]);
      stroke(
        Array.from({ length: 141 }, (_, i) => {
          const pos = routeAt((i * (2.72 + 1.44 * Math.PI)) / 140);
          return project(pos.x, 0.01, pos.z);
        }),
        '#59e8caa1',
        1.2,
        true,
      );
      ctx.setLineDash([]);
    }
    if (scene !== 'empty') {
      const walk = scene === 'walking',
        phase = walkTime * 5.4;
      const loc = route ? routeAt(walkTime * 1.2) : { x: 0, z: 0, angle: 0.48 };
      const bob = walk ? -0.032 * cos(phase * 2) : 0.005 * sin(time * 2.1);
      const hips = 0.94 + bob;
      const theta = loc.angle,
        ct = cos(theta),
        st = sin(theta);
      const P = (f, y, r) => [loc.x + ct * f - st * r, y, loc.z + st * f + ct * r];
      const origin = project(loc.x, 0.9, loc.z);
      halo(...origin, 0.92 * k, '#048a80');
      halo(...project(loc.x, 0, loc.z), 0.71 * k, '#0c9584');
      for (let i = 0; i < 3; i++)
        ring(
          loc.x,
          0.01,
          loc.z,
          (route ? 0.38 : 0.5) + i * 0.105,
          '#39ffda' + ['cb', '70', '34'][i],
          i ? 1 : 1.6,
        );
      // Tapered elliptical point surfaces between joints, with sparse outliers.
      function limb(a, b, ra, rb, count, depth = 1, bulge = 0) {
        const [ax, ay, az] = a,
          dx = b[0] - ax,
          dy = b[1] - ay,
          dz = b[2] - az;
        let ux = dy * ct,
          uy = -dz * st - dx * ct,
          uz = dy * st;
        const len = Math.hypot(ux, uy, uz) || 1;
        ux /= len;
        uy /= len;
        uz /= len;
        const norm = Math.hypot(dx, dy, dz) || 1,
          vx = (dy * uz - dz * uy) / norm,
          vy = (dz * ux - dx * uz) / norm,
          vz = (dx * uy - dy * ux) / norm;
        for (let i = 0; i < count; i++) {
          const [t, phi, d, q] = seeds[i];
          const r =
            (ra + (rb - ra) * t + bulge * sin(t * Math.PI)) *
            (d > 0.96 ? 1 + 8 * (d - 0.96) : 0.85 + 0.18 * d);
          const u = r * cos(phi) * depth,
            v = r * sin(phi);
          const [x, y] = project(
            ax + t * dx + u * ux + v * vx,
            ay + t * dy + u * uy + v * vy,
            az + t * dz + u * uz + v * vz,
          );
          ctx.fillStyle = q > 0.83 ? '#90ffedcc' : q > 0.42 ? '#1fffcf90' : '#11d7bf77';
          const size = clamp(k * 0.012, 0.85, 2.3) * (0.52 + q * 0.69);
          ctx.fillRect(x, y, size, size);
        }
      }
      const waist = P(0.012, hips + 0.17, 0),
        chest = P(0.044, hips + 0.44, 0);
      limb(P(0, hips - 0.09, 0), waist, 0.126, 0.134, 440, 0.79, 0.03);
      limb(waist, chest, 0.134, 0.194, 620, 0.7, 0.008);
      limb(chest, P(0.05, hips + 0.55, 0), 0.194, 0.069, 250, 0.65, 0.025);
      limb(P(0.05, hips + 0.51, 0), P(0.06, hips + 0.63, 0), 0.063, 0.06, 110);
      limb(P(0.085, hips + 0.59, 0), P(0.068, hips + 0.865, 0), 0.038, 0.018, 535, 1.09, 0.076);
      for (const side of [-1, 1]) {
        const cycle = phase + (side < 0 ? Math.PI : 0),
          swing = walk ? cos(cycle) : 0;
        const lift = walk ? Math.max(0, -sin(cycle)) : 0;
        const footPhase = cycle % tau;
        const stride = footPhase < Math.PI ? 1 - (2 * footPhase) / Math.PI : -cos(footPhase - Math.PI);
        const footX = walk ? (route ? 0.349 * stride : 0.405 * swing) : side * 0.045,
          footY = 0.075 + 0.165 * lift;
        const hip = P(0, hips, side * 0.099),
          ankle = P(footX, footY, side * 0.112);
        const dist = Math.hypot(footX, hips - footY);
        const bend = Math.sqrt(Math.max(0.0009, 0.47 ** 2 - (dist * 0.5) ** 2));
        const knee = P(
          footX / 2 + (bend * (hips - footY)) / dist,
          (hips + footY) / 2 + (bend * footX) / dist,
          side * 0.113,
        );
        limb(hip, knee, 0.098, 0.062, 415, 1.03, 0.01);
        limb(knee, ankle, 0.063, 0.038, 320, 1.02, 0.015);
        limb(
          P(footX - 0.04, footY, side * 0.112),
          P(footX + 0.168, footY - 0.038, side * 0.112),
          0.049,
          0.027,
          142,
          0.76,
          0.017,
        );
        const arm = -swing * 0.255,
          shoulder = P(0.038, hips + 0.455, 0.198 * side),
          elbow = P(0.015 + arm, hips + 0.16 + 0.075 * swing * swing, 0.239 * side);
        const hand = P(
          0.105 + arm * 1.71,
          hips - 0.108 + 0.12 * swing * swing + Math.max(0, arm) * 0.47,
          0.248 * side,
        );
        limb(shoulder, elbow, 0.073, 0.045, 280, 1, 0.006);
        limb(elbow, hand, 0.05, 0.032, 213, 1, 0.005);
        limb(hand, [hand[0] + 0.017, hand[1] - 0.125, hand[2]], 0.033, 0.022, 93, 1, 0.013);
        for (const joint of [shoulder, elbow, knee, ankle, hand])
          circle(...project(...joint), 1.8, '#aaffefaa');
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  return {
    draw,
    scale,
    reset() {
      yaw = -0.17;
      pitch = 0.36;
      zoom = 1;
    },
  };
}
