import * as THREE from "three";
import type { Scene, GradeState, CamState } from "./scenes/base";
import { makeS01 } from "./scenes/s01";
import { makeS02 } from "./scenes/s02";
import { makeS03 } from "./scenes/s03";
import { makeS04 } from "./scenes/s04";
import { makeS05 } from "./scenes/s05";
import { makeS06 } from "./scenes/s06";
import type { SceneId } from "./core/timeline";
import { currentWindow, SCENE_WINDOWS } from "./core/timeline";
import type { Frame } from "./core/features";
import { clamp, smoothstep } from "./gl/kit";

/**
 * 场景调度器。
 *
 * 六个场景常驻内存（215 秒的片子，反复创建销毁反而会卡），
 * 每帧只让当前窗口的场景可见。
 * 窗口边界处做 0.45s 的淡入淡出，避免硬切。
 */
export class Director {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;

  private scenes = new Map<SceneId, Scene>();
  private active: Scene | null = null;
  private activeId: SceneId | null = null;

  constructor(width: number, height: number) {
    this.camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 900);

    this.scenes.set("s01", makeS01());
    this.scenes.set("s02", makeS02());
    this.scenes.set("s03", makeS03());
    this.scenes.set("s04", makeS04());
    this.scenes.set("s05", makeS05());
    this.scenes.set("s06", makeS06());

    for (const [, sc] of this.scenes) {
      sc.root.visible = false;
      this.scene.add(sc.root);
    }
  }

  prewarm(renderer: THREE.WebGLRenderer) {
    for (const [, sc] of this.scenes) {
      sc.prewarm(renderer, this.camera);
    }
  }

  /** 返回本帧应该应用的 grade（已叠加转场淡入淡出） */
  update(t: number, a: Frame): GradeState {
    const w = currentWindow(t);
    const sc = this.scenes.get(w.scene)!;

    if (this.active !== sc) {
      if (this.active) this.active.root.visible = false;
      sc.root.visible = true;
      this.active = sc;
      this.activeId = w.scene;
    }

    // 只更新当前场景，其它跳过（省 CPU）
    sc.update(t, w, a);

    // 相机
    const cs = sc.camera(t, w, a);
    this.applyCamera(cs);

    // grade + 边界淡入淡出
    const g = { ...sc.grade(t, w, a) };
    const fade = this.windowFade(t);
    if (fade > 0) {
      g.fade = Math.max(g.fade, fade);
      // 深色段落淡到暗，浅色段落淡到纸白
      if (g.fade > 0.5 && g.fadeColor === 0x0b1020) {
        g.fadeColor = fadeColorFor(w.scene);
      }
    }
    return g;
  }

  private applyCamera(cs: CamState) {
    const cam = this.camera;
    cam.position.copy(cs.pos);
    cam.up.set(0, 1, 0);

    const dir = new THREE.Vector3().subVectors(cs.target, cs.pos);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
    dir.normalize();

    if (Math.abs(cs.roll) > 1e-4) {
      cam.up.applyAxisAngle(dir, cs.roll);
    }
    cam.lookAt(cs.target);

    if (Math.abs(cam.fov - cs.fov) > 0.01) {
      cam.fov = cs.fov;
      cam.updateProjectionMatrix();
    }
  }

  /** 窗口边界 0.45s 的淡出/淡入 */
  private windowFade(t: number): number {
    for (const w of SCENE_WINDOWS) {
      if (t >= w.start - 0.3 && t <= w.start + 0.15) {
        return 1 - smoothstep(w.start - 0.3, w.start + 0.15, t);
      }
      if (t >= w.end - 0.15 && t <= w.end + 0.3) {
        return smoothstep(w.end - 0.15, w.end + 0.3, t);
      }
    }
    return 0;
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    for (const [, sc] of this.scenes) sc.dispose();
    this.scenes.clear();
  }
}

function fadeColorFor(id: SceneId): number {
  switch (id) {
    case "s01": return 0x141a24;
    case "s02": return 0x06080e;
    case "s03": return 0x07101c;
    case "s04": return 0x080418;
    case "s05": return 0x2a1a3a;
    case "s06": return 0x0b1020;
  }
}
