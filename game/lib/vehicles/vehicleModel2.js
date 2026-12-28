import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3, Vector4 } from "@babylonjs/core/Maths/math.vector";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import {
  createSideBodyTexture,
  createTopBodyTexture,
  createHazardTexture,
  createTireSidewallTexture
} from "./model2Textures.js";
function mergeStatic(name, parts, mat, parent) {
  if (parts.length === 0) return null;
  for (const p of parts) {
    p.computeWorldMatrix(true);
  }
  const merged = Mesh.MergeMeshes(parts, true, true, void 0, false, false);
  if (!merged) return null;
  merged.name = name;
  merged.material = mat;
  merged.parent = parent;
  merged.receiveShadows = true;
  return merged;
}
function buildModel2Vehicle(scene) {
  const disposables = [];
  const track = (obj) => {
    disposables.push(obj);
    return obj;
  };
  const root = track(new TransformNode("model2Root", scene));
  const chassisNode = track(new TransformNode("model2Chassis", scene));
  chassisNode.parent = root;
  const sideTexR = track(createSideBodyTexture(scene, false));
  const sideTexL = track(createSideBodyTexture(scene, true));
  const topTex = track(createTopBodyTexture(scene));
  const hazardTex = track(createHazardTexture(scene));
  const tireSideTex = track(createTireSidewallTexture(scene));
  const matTopBody = track(new StandardMaterial("m2TopBody", scene));
  matTopBody.diffuseTexture = topTex;
  matTopBody.specularColor = new Color3(0.32, 0.31, 0.3);
  matTopBody.specularPower = 28;
  const matSideR = track(new StandardMaterial("m2SideR", scene));
  matSideR.diffuseTexture = sideTexR;
  matSideR.specularColor = new Color3(0.35, 0.32, 0.3);
  matSideR.specularPower = 24;
  matSideR.backFaceCulling = false;
  const matSideL = track(new StandardMaterial("m2SideL", scene));
  matSideL.diffuseTexture = sideTexL;
  matSideL.specularColor = new Color3(0.35, 0.32, 0.3);
  matSideL.specularPower = 24;
  matSideL.backFaceCulling = false;
  const matDarkSteel = track(new StandardMaterial("m2DarkSteel", scene));
  matDarkSteel.diffuseColor = new Color3(0.2, 0.21, 0.23);
  matDarkSteel.specularColor = new Color3(0.45, 0.44, 0.42);
  matDarkSteel.specularPower = 30;
  const matArmorBlack = track(new StandardMaterial("m2ArmorBlack", scene));
  matArmorBlack.diffuseColor = new Color3(0.11, 0.115, 0.125);
  matArmorBlack.specularColor = new Color3(0.28, 0.28, 0.3);
  matArmorBlack.specularPower = 18;
  const matChrome = track(new StandardMaterial("m2Chrome", scene));
  matChrome.diffuseColor = new Color3(0.54, 0.56, 0.58);
  matChrome.specularColor = new Color3(0.85, 0.85, 0.82);
  matChrome.specularPower = 54;
  const matGlass = track(new StandardMaterial("m2Glass", scene));
  matGlass.diffuseColor = new Color3(0.06, 0.08, 0.1);
  matGlass.specularColor = new Color3(0.75, 0.8, 0.85);
  matGlass.specularPower = 72;
  const matHazard = track(new StandardMaterial("m2Hazard", scene));
  matHazard.diffuseTexture = hazardTex;
  matHazard.specularColor = new Color3(0.26, 0.24, 0.2);
  matHazard.specularPower = 16;
  const matOrange = track(new StandardMaterial("m2Orange", scene));
  matOrange.diffuseColor = new Color3(0.8, 0.41, 0.1);
  matOrange.specularColor = new Color3(0.35, 0.28, 0.2);
  matOrange.specularPower = 20;
  const matRedCable = track(new StandardMaterial("m2RedCable", scene));
  matRedCable.diffuseColor = new Color3(0.56, 0.14, 0.13);
  matRedCable.specularColor = new Color3(0.32, 0.22, 0.22);
  matRedCable.specularPower = 18;
  const matTire = track(new StandardMaterial("m2Tire", scene));
  matTire.diffuseColor = new Color3(0.11, 0.112, 0.118);
  matTire.specularColor = new Color3(0.12, 0.12, 0.12);
  matTire.specularPower = 8;
  const matTireSide = track(new StandardMaterial("m2TireSide", scene));
  matTireSide.diffuseTexture = tireSideTex;
  matTireSide.specularColor = new Color3(0.14, 0.14, 0.14);
  matTireSide.specularPower = 8;
  const matHeadlight = track(new StandardMaterial("m2Headlight", scene));
  matHeadlight.diffuseColor = new Color3(0.95, 0.9, 0.76);
  matHeadlight.emissiveColor = new Color3(0.78, 0.68, 0.46);
  const matTaillight = track(new StandardMaterial("m2Taillight", scene));
  matTaillight.diffuseColor = new Color3(0.85, 0.14, 0.1);
  matTaillight.emissiveColor = new Color3(0.72, 0.11, 0.08);
  const topBodyParts = [];
  const darkSteelParts = [];
  const armorBlackParts = [];
  const chromeParts = [];
  const glassParts = [];
  const hazardParts = [];
  const orangeParts = [];
  const redCableParts = [];
  const headlightParts = [];
  const taillightParts = [];
  const shadowMeshes = [];
  const underPan = CreateBox("underPan", { width: 1.58, height: 0.24, depth: 4.82 }, scene);
  underPan.position.set(0, 0.42, -0.02);
  armorBlackParts.push(underPan);
  const coreBody = CreateBox("coreBody", { width: 1.72, height: 0.48, depth: 4.86 }, scene);
  coreBody.position.set(0, 0.78, -0.02);
  darkSteelParts.push(coreBody);
  const midBody = CreateBox("midBody", { width: 1.98, height: 0.56, depth: 2.12 }, scene);
  midBody.position.set(0, 0.72, -0.02);
  darkSteelParts.push(midBody);
  const hoodL = CreateBox("hoodL", { width: 0.66, height: 0.12, depth: 1.96 }, scene);
  hoodL.position.set(-0.68, 1.03, 1.44);
  hoodL.rotation.x = 0.045;
  topBodyParts.push(hoodL);
  const hoodR = CreateBox("hoodR", { width: 0.66, height: 0.12, depth: 1.96 }, scene);
  hoodR.position.set(0.68, 1.03, 1.44);
  hoodR.rotation.x = 0.045;
  topBodyParts.push(hoodR);
  const hoodNoseLip = CreateBox("hoodNoseLip", { width: 2.02, height: 0.12, depth: 0.38 }, scene);
  hoodNoseLip.position.set(0, 0.99, 2.3);
  hoodNoseLip.rotation.x = 0.07;
  topBodyParts.push(hoodNoseLip);
  const hoodCowl = CreateBox("hoodCowl", { width: 1.98, height: 0.16, depth: 0.32 }, scene);
  hoodCowl.position.set(0, 1.08, 0.56);
  topBodyParts.push(hoodCowl);
  const trunk = CreateBox("trunk", { width: 2.04, height: 0.22, depth: 1.15 }, scene);
  trunk.position.set(0, 1.05, -1.9);
  trunk.rotation.x = -0.04;
  topBodyParts.push(trunk);
  const spoiler = CreateBox("spoiler", { width: 2.06, height: 0.2, depth: 0.12 }, scene);
  spoiler.position.set(0, 1.24, -2.44);
  spoiler.rotation.x = -0.36;
  orangeParts.push(spoiler);
  const spoilerTopLip = CreateBox("spoilerTop", { width: 2.08, height: 0.06, depth: 0.18 }, scene);
  spoilerTopLip.position.set(0, 1.33, -2.47);
  spoilerTopLip.rotation.x = -0.2;
  darkSteelParts.push(spoilerTopLip);
  const flareSpecs = [
    // Front wheel arch eyebrows + front/rear corner caps
    { x: -1.03, y: 0.98, z: 1.56, w: 0.24, h: 0.15, d: 1.08 },
    { x: 1.03, y: 0.98, z: 1.56, w: 0.24, h: 0.15, d: 1.08 },
    { x: -0.96, y: 0.74, z: 2.22, w: 0.22, h: 0.44, d: 0.44 },
    { x: 0.96, y: 0.74, z: 2.22, w: 0.22, h: 0.44, d: 0.44 },
    // Rear widebody haunch eyebrows + rear corner bumper quarters
    { x: -1.09, y: 1.08, z: -1.62, w: 0.3, h: 0.18, d: 1.24 },
    { x: 1.09, y: 1.08, z: -1.62, w: 0.3, h: 0.18, d: 1.24 },
    { x: -1.02, y: 0.82, z: -2.28, w: 0.26, h: 0.5, d: 0.42 },
    { x: 1.02, y: 0.82, z: -2.28, w: 0.26, h: 0.5, d: 0.42 }
  ];
  for (const f of flareSpecs) {
    const flare = CreateBox("flare", { width: f.w, height: f.h, depth: f.d }, scene);
    flare.position.set(f.x, f.y, f.z);
    topBodyParts.push(flare);
  }
  const sidePlaneR = CreatePlane("sideGraphicR", { width: 4.88, height: 0.72 }, scene);
  sidePlaneR.position.set(1.015, 0.73, -0.02);
  sidePlaneR.rotation.y = Math.PI / 2;
  sidePlaneR.material = matSideR;
  sidePlaneR.parent = chassisNode;
  sidePlaneR.receiveShadows = true;
  shadowMeshes.push(sidePlaneR);
  const sidePlaneL = CreatePlane("sideGraphicL", { width: 4.88, height: 0.72 }, scene);
  sidePlaneL.position.set(-1.015, 0.73, -0.02);
  sidePlaneL.rotation.y = -Math.PI / 2;
  sidePlaneL.material = matSideL;
  sidePlaneL.parent = chassisNode;
  sidePlaneL.receiveShadows = true;
  shadowMeshes.push(sidePlaneL);
  const cabinCore = CreateBox("cabinCore", { width: 1.62, height: 0.46, depth: 1.64 }, scene);
  cabinCore.position.set(0, 1.3, -0.45);
  darkSteelParts.push(cabinCore);
  const roofCap = CreateBox("roofCap", { width: 1.58, height: 0.1, depth: 1.32 }, scene);
  roofCap.position.set(0, 1.56, -0.44);
  topBodyParts.push(roofCap);
  const fastback = CreateBox("fastback", { width: 1.6, height: 0.14, depth: 0.96 }, scene);
  fastback.position.set(0, 1.32, -1.4);
  fastback.rotation.x = 0.52;
  topBodyParts.push(fastback);
  const windshield = CreateBox("windshield", { width: 1.52, height: 0.48, depth: 0.06 }, scene);
  windshield.position.set(0, 1.32, 0.36);
  windshield.rotation.x = -0.68;
  glassParts.push(windshield);
  const sideWinR = CreateBox("sideWinR", { width: 0.05, height: 0.36, depth: 1.32 }, scene);
  sideWinR.position.set(0.81, 1.32, -0.44);
  glassParts.push(sideWinR);
  const sideWinL = CreateBox("sideWinL", { width: 0.05, height: 0.36, depth: 1.32 }, scene);
  sideWinL.position.set(-0.81, 1.32, -0.44);
  glassParts.push(sideWinL);
  const rearWin = CreateBox("rearWin", { width: 1.36, height: 0.42, depth: 0.05 }, scene);
  rearWin.position.set(0, 1.33, -1.33);
  rearWin.rotation.x = 0.58;
  glassParts.push(rearWin);
  const wsSpine = CreateBox("wsSpine", { width: 0.07, height: 0.54, depth: 0.09 }, scene);
  wsSpine.position.set(0, 1.33, 0.41);
  wsSpine.rotation.x = -0.68;
  armorBlackParts.push(wsSpine);
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const slat = CreateBox("wsSlat", { width: 1.56, height: 0.025, depth: 0.1 }, scene);
    slat.position.set(0, 1.16 + t * 0.34, 0.54 - t * 0.28);
    slat.rotation.x = -0.15;
    darkSteelParts.push(slat);
  }
  for (const side of [-1, 1]) {
    const pillar = CreateBox("sidePillar", { width: 0.08, height: 0.44, depth: 0.08 }, scene);
    pillar.position.set(side * 0.84, 1.32, -0.58);
    pillar.rotation.x = 0.18;
    armorBlackParts.push(pillar);
    for (let i = 0; i < 5; i++) {
      const slat = CreateBox("sideSlat", { width: 0.09, height: 0.024, depth: 1.28 }, scene);
      slat.position.set(side * 0.84, 1.18 + i * 0.074, -0.44);
      slat.rotation.z = side * 0.18;
      darkSteelParts.push(slat);
    }
  }
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const rSlat = CreateBox("rearSlat", { width: 1.36, height: 0.025, depth: 0.1 }, scene);
    rSlat.position.set(0, 1.19 + t * 0.28, -1.52 + t * 0.28);
    rSlat.rotation.x = 0.22;
    darkSteelParts.push(rSlat);
  }
  const engineWell = CreateBox("engineWell", { width: 0.86, height: 0.14, depth: 1.18 }, scene);
  engineWell.position.set(0, 1, 1.34);
  armorBlackParts.push(engineWell);
  const v8Block = CreateBox("v8Block", { width: 0.62, height: 0.36, depth: 0.92 }, scene);
  v8Block.position.set(0, 1.16, 1.36);
  darkSteelParts.push(v8Block);
  for (const side of [-1, 1]) {
    const head = CreateBox("v8Head", { width: 0.24, height: 0.16, depth: 0.86 }, scene);
    head.position.set(side * 0.29, 1.28, 1.36);
    head.rotation.z = -side * 0.58;
    chromeParts.push(head);
    for (let h = 0; h < 4; h++) {
      const pipe = CreateCylinder("headerPipe", { height: 0.34, diameter: 0.075, tessellation: 8 }, scene);
      pipe.position.set(side * 0.41, 1.22, 1.08 + h * 0.185);
      pipe.rotation.z = side * 0.68;
      darkSteelParts.push(pipe);
    }
  }
  const blowerBody = CreateBox("blowerBody", { width: 0.5, height: 0.32, depth: 0.78 }, scene);
  blowerBody.position.set(0, 1.46, 1.35);
  darkSteelParts.push(blowerBody);
  for (const side of [-1, 1]) {
    const scoop = CreateBox("scoopHalf", { width: 0.23, height: 0.22, depth: 0.68 }, scene);
    scoop.position.set(side * 0.15, 1.66, 1.32);
    scoop.rotation.z = side * 0.12;
    darkSteelParts.push(scoop);
    const intakeMouth = CreateBox("intakeMouth", { width: 0.17, height: 0.13, depth: 0.08 }, scene);
    intakeMouth.position.set(side * 0.15, 1.67, 1.66);
    armorBlackParts.push(intakeMouth);
  }
  const upperPulley = CreateCylinder("upperPulley", { height: 0.09, diameter: 0.22, tessellation: 14 }, scene);
  upperPulley.rotation.x = Math.PI / 2;
  upperPulley.position.set(0, 1.44, 1.81);
  chromeParts.push(upperPulley);
  const lowerPulley = CreateCylinder("lowerPulley", { height: 0.1, diameter: 0.28, tessellation: 14 }, scene);
  lowerPulley.rotation.x = Math.PI / 2;
  lowerPulley.position.set(0, 1.15, 1.83);
  darkSteelParts.push(lowerPulley);
  const upperPulleyCap = CreateCylinder("upperCap", { height: 0.11, diameter: 0.1, tessellation: 10 }, scene);
  upperPulleyCap.rotation.x = Math.PI / 2;
  upperPulleyCap.position.set(0, 1.44, 1.82);
  armorBlackParts.push(upperPulleyCap);
  for (const side of [-1, 1]) {
    const belt = CreateBox("beltStrap", { width: 0.04, height: 0.34, depth: 0.06 }, scene);
    belt.position.set(side * 0.11, 1.3, 1.81);
    belt.rotation.z = side * -0.1;
    armorBlackParts.push(belt);
  }
  const grille = CreateBox("grille", { width: 1.9, height: 0.34, depth: 0.12 }, scene);
  grille.position.set(0, 0.78, 2.41);
  armorBlackParts.push(grille);
  const grilleInner = CreateBox("grilleInner", { width: 0.88, height: 0.28, depth: 0.08 }, scene);
  grilleInner.position.set(0, 0.78, 2.44);
  chromeParts.push(grilleInner);
  for (const side of [-1, 1]) {
    for (const offset of [0.62, 0.82]) {
      const bezel = CreateBox("hlBezel", { width: 0.19, height: 0.22, depth: 0.1 }, scene);
      bezel.position.set(side * offset, 0.78, 2.44);
      armorBlackParts.push(bezel);
      const lamp = CreateCylinder("hlLamp", { height: 0.06, diameter: 0.145, tessellation: 12 }, scene);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(side * offset, 0.78, 2.47);
      headlightParts.push(lamp);
    }
  }
  const tailPanel = CreateBox("tailPanel", { width: 1.9, height: 0.22, depth: 0.1 }, scene);
  tailPanel.position.set(0, 0.86, -2.44);
  armorBlackParts.push(tailPanel);
  for (const side of [-1, 1]) {
    const tl = CreateBox("tailLight", { width: 0.52, height: 0.1, depth: 0.06 }, scene);
    tl.position.set(side * 0.58, 0.86, -2.48);
    taillightParts.push(tl);
  }
  const frontBumper = CreateBox("frontBumper", { width: 2.18, height: 0.2, depth: 0.24 }, scene);
  frontBumper.position.set(0, 0.56, 2.54);
  armorBlackParts.push(frontBumper);
  for (const side of [-1, 1]) {
    const upright = CreateBox("ramUpright", { width: 0.08, height: 0.56, depth: 0.08 }, scene);
    upright.position.set(side * 0.94, 0.74, 2.58);
    upright.rotation.x = 0.14;
    darkSteelParts.push(upright);
    const innerUp = CreateBox("ramInnerUp", { width: 0.09, height: 0.62, depth: 0.12 }, scene);
    innerUp.position.set(side * 0.36, 0.72, 2.68);
    innerUp.rotation.x = 0.12;
    darkSteelParts.push(innerUp);
  }
  const topRamRail = CreateBox("topRamRail", { width: 1.98, height: 0.065, depth: 0.07 }, scene);
  topRamRail.position.set(0, 0.98, 2.62);
  darkSteelParts.push(topRamRail);
  const plowPlate = CreateBox("plowPlate", { width: 1.96, height: 0.36, depth: 0.1 }, scene);
  plowPlate.position.set(0, 0.34, 2.65);
  plowPlate.rotation.x = -0.45;
  darkSteelParts.push(plowPlate);
  for (const side of [-1, 1]) {
    const hazPlate = CreateBox("hazardWedge", { width: 0.42, height: 0.58, depth: 0.08 }, scene);
    hazPlate.position.set(side * 0.17, 0.74, 2.75);
    hazPlate.rotation.y = side * 0.52;
    hazPlate.rotation.x = 0.1;
    hazardParts.push(hazPlate);
  }
  const spikeXOffsets = [-0.82, -0.52, 0.52, 0.82];
  const spikeYLevels = [0.29, 0.46];
  for (const sx of spikeXOffsets) {
    for (const sy of spikeYLevels) {
      const spike = CreateCylinder(
        "ramSpike",
        { height: 0.66, diameterTop: 0.014, diameterBottom: 0.052, tessellation: 6 },
        scene
      );
      spike.rotation.x = Math.PI / 2;
      spike.position.set(sx, sy, 2.94);
      chromeParts.push(spike);
    }
  }
  for (const sx of [-0.36, 0.36]) {
    const vFork = CreateCylinder(
      "vFork",
      { height: 0.52, diameterTop: 0.02, diameterBottom: 0.06, tessellation: 6 },
      scene
    );
    vFork.position.set(sx, 0.96, 2.72);
    vFork.rotation.x = 0.22;
    darkSteelParts.push(vFork);
  }
  for (const side of [-1, 1]) {
    const mgHousing = CreateBox("mgHousing", { width: 0.17, height: 0.2, depth: 0.44 }, scene);
    mgHousing.position.set(side * 1.005, 0.69, 2.4);
    armorBlackParts.push(mgHousing);
    const mgCover = CreateBox("mgCover", { width: 0.15, height: 0.045, depth: 0.38 }, scene);
    mgCover.position.set(side * 1.005, 0.805, 2.38);
    darkSteelParts.push(mgCover);
    const mgBracket = CreateBox("mgBracket", { width: 0.06, height: 0.16, depth: 0.28 }, scene);
    mgBracket.position.set(side * 0.92, 0.69, 2.34);
    darkSteelParts.push(mgBracket);
    const mgHousingTrim = CreateBox("mgHousingTrim", { width: 0.016, height: 0.075, depth: 0.24 }, scene);
    mgHousingTrim.position.set(side * 1.082, 0.69, 2.41);
    orangeParts.push(mgHousingTrim);
    const mgAmmoBox = CreateBox("mgAmmoBox", { width: 0.15, height: 0.19, depth: 0.2 }, scene);
    mgAmmoBox.position.set(side * 1.01, 0.72, 2.09);
    darkSteelParts.push(mgAmmoBox);
    const mgAmmoTrim = CreateBox("mgAmmoTrim", { width: 0.016, height: 0.12, depth: 0.11 }, scene);
    mgAmmoTrim.position.set(side * 1.082, 0.72, 2.09);
    orangeParts.push(mgAmmoTrim);
    const mgFeed = CreateBox("mgFeed", { width: 0.09, height: 0.09, depth: 0.1 }, scene);
    mgFeed.position.set(side * 0.995, 0.71, 2.21);
    armorBlackParts.push(mgFeed);
    const mgJacket = CreateCylinder(
      "mgJacket",
      { height: 0.4, diameter: 0.112, tessellation: 10 },
      scene
    );
    mgJacket.rotation.x = Math.PI / 2;
    mgJacket.position.set(side * 1.01, 0.69, 2.81);
    darkSteelParts.push(mgJacket);
    for (const bz of [2.66, 2.76, 2.86, 2.96]) {
      const collar = CreateCylinder(
        "mgCollar",
        { height: 0.028, diameter: 0.132, tessellation: 10 },
        scene
      );
      collar.rotation.x = Math.PI / 2;
      collar.position.set(side * 1.01, 0.69, bz);
      armorBlackParts.push(collar);
    }
    for (const bz of [2.71, 2.81, 2.91]) {
      const slot = CreateBox("mgVent", { width: 0.118, height: 0.024, depth: 0.042 }, scene);
      slot.position.set(side * 1.01, 0.69, bz);
      armorBlackParts.push(slot);
    }
    const mgTip = CreateCylinder(
      "mgTip",
      { height: 0.1, diameter: 0.068, tessellation: 8 },
      scene
    );
    mgTip.rotation.x = Math.PI / 2;
    mgTip.position.set(side * 1.01, 0.69, 3.02);
    chromeParts.push(mgTip);
  }
  for (const side of [-1, 1]) {
    const frontBar = CreateCylinder("cageFront", { height: 0.86, diameter: 0.065, tessellation: 8 }, scene);
    frontBar.position.set(side * 0.8, 1.38, 0.45);
    frontBar.rotation.x = -0.78;
    frontBar.rotation.z = side * 0.14;
    armorBlackParts.push(frontBar);
    const rearBar = CreateCylinder("cageRear", { height: 1.05, diameter: 0.065, tessellation: 8 }, scene);
    rearBar.position.set(side * 0.8, 1.36, -1.44);
    rearBar.rotation.x = 0.95;
    armorBlackParts.push(rearBar);
    const roofRail = CreateCylinder("roofRail", { height: 1.48, diameter: 0.065, tessellation: 8 }, scene);
    roofRail.rotation.x = Math.PI / 2;
    roofRail.position.set(side * 0.72, 1.66, -0.44);
    armorBlackParts.push(roofRail);
    const exPipe = CreateCylinder("sideExhaust", { height: 1.72, diameter: 0.11, tessellation: 10 }, scene);
    exPipe.rotation.x = Math.PI / 2;
    exPipe.position.set(side * 1.02, 0.34, -0.14);
    darkSteelParts.push(exPipe);
    const exTip = CreateCylinder("sideExTip", { height: 0.24, diameter: 0.135, tessellation: 10 }, scene);
    exTip.rotation.z = side * (Math.PI / 2);
    exTip.rotation.y = side * -0.42;
    exTip.position.set(side * 1.12, 0.34, -0.96);
    chromeParts.push(exTip);
    const cable = CreateCylinder("extCable", { height: 0.92, diameter: 0.045, tessellation: 6 }, scene);
    cable.position.set(side * 0.92, 1.26, -0.82);
    cable.rotation.x = 0.4;
    cable.rotation.z = side * -0.25;
    redCableParts.push(cable);
  }
  const lightBarFrame = CreateBox("lightBarFrame", { width: 1.46, height: 0.18, depth: 0.14 }, scene);
  lightBarFrame.position.set(0, 1.72, 0.22);
  armorBlackParts.push(lightBarFrame);
  for (const lx of [-0.52, -0.18, 0.18, 0.52]) {
    const spot = CreateBox("roofSpot", { width: 0.22, height: 0.11, depth: 0.06 }, scene);
    spot.position.set(lx, 1.72, 0.29);
    headlightParts.push(spot);
  }
  const rearRack = CreateBox("rearRack", { width: 1.44, height: 0.08, depth: 0.85 }, scene);
  rearRack.position.set(0, 1.65, -0.82);
  armorBlackParts.push(rearRack);
  const ammoPod = CreateCylinder("ammoPod", { height: 0.46, diameter: 0.42, tessellation: 12 }, scene);
  ammoPod.position.set(0.32, 1.88, -1.16);
  darkSteelParts.push(ammoPod);
  const ammoPodLens = CreateCylinder("ammoPodLens", { height: 0.16, diameter: 0.24, tessellation: 10 }, scene);
  ammoPodLens.rotation.x = Math.PI / 2;
  ammoPodLens.position.set(0.32, 1.9, -0.94);
  redCableParts.push(ammoPodLens);
  const staticPairs = [
    ["m2_topBody", topBodyParts, matTopBody],
    ["m2_darkSteel", darkSteelParts, matDarkSteel],
    ["m2_armorBlack", armorBlackParts, matArmorBlack],
    ["m2_chrome", chromeParts, matChrome],
    ["m2_glass", glassParts, matGlass],
    ["m2_hazard", hazardParts, matHazard],
    ["m2_orange", orangeParts, matOrange],
    ["m2_redCable", redCableParts, matRedCable],
    ["m2_headlight", headlightParts, matHeadlight],
    ["m2_taillight", taillightParts, matTaillight]
  ];
  for (const [name, list, mat] of staticPairs) {
    const merged = mergeStatic(name, list, mat, chassisNode);
    if (merged) {
      shadowMeshes.push(merged);
      track(merged);
    }
  }
  const cannonPivot = track(new TransformNode("cannonPivot", scene));
  cannonPivot.parent = chassisNode;
  cannonPivot.position.set(0, 1.96, -0.28);
  const pedestal = track(CreateCylinder("cannonPedestal", { height: 0.34, diameter: 0.46, tessellation: 10 }, scene));
  pedestal.parent = cannonPivot;
  pedestal.position.set(0, -0.14, 0);
  pedestal.material = matArmorBlack;
  shadowMeshes.push(pedestal);
  const cannonRecoilNode = track(new TransformNode("cannonRecoil", scene));
  cannonRecoilNode.parent = cannonPivot;
  const breech = CreateBox("cannonBreech", { width: 0.46, height: 0.34, depth: 0.96 }, scene);
  breech.position.set(0, 0.12, -0.05);
  const breechCap = CreateBox("breechCap", { width: 0.34, height: 0.16, depth: 0.62 }, scene);
  breechCap.position.set(0, 0.32, -0.12);
  const feedDrum = CreateCylinder("feedDrum", { height: 0.34, diameter: 0.38, tessellation: 10 }, scene);
  feedDrum.rotation.z = Math.PI / 2;
  feedDrum.position.set(0.32, 0.08, -0.28);
  const mergedBreech = mergeStatic("cannonBreechMerged", [breech, breechCap, feedDrum], matDarkSteel, cannonRecoilNode);
  if (mergedBreech) {
    shadowMeshes.push(mergedBreech);
    track(mergedBreech);
  }
  const ammoLink = track(CreateBox("ammoLink", { width: 0.12, height: 0.1, depth: 0.48 }, scene));
  ammoLink.parent = cannonRecoilNode;
  ammoLink.position.set(0.28, 0.14, -0.58);
  ammoLink.rotation.x = 0.25;
  ammoLink.material = matRedCable;
  const cannonBarrels = track(new TransformNode("cannonBarrels", scene));
  cannonBarrels.parent = cannonRecoilNode;
  cannonBarrels.position.set(0, 0.12, 0.44);
  const barrelParts = [];
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const brl = CreateCylinder("barrel", { height: 1.48, diameter: 0.068, tessellation: 8 }, scene);
    brl.rotation.x = Math.PI / 2;
    brl.position.set(Math.cos(a) * 0.095, Math.sin(a) * 0.095, 0.72);
    barrelParts.push(brl);
  }
  for (const rz of [0.35, 0.92, 1.38]) {
    const clamp = CreateCylinder("clamp", { height: 0.08, diameter: 0.29, tessellation: 12 }, scene);
    clamp.rotation.x = Math.PI / 2;
    clamp.position.set(0, 0, rz);
    barrelParts.push(clamp);
  }
  const mergedBarrels = mergeStatic("cannonBarrelsMerged", barrelParts, matArmorBlack, cannonBarrels);
  if (mergedBarrels) {
    shadowMeshes.push(mergedBarrels);
    track(mergedBarrels);
  }
  const cannonMuzzleNode = track(new TransformNode("cannonMuzzle", scene));
  cannonMuzzleNode.parent = cannonRecoilNode;
  cannonMuzzleNode.position.set(0, 0.12, 1.98);
  const mgMuzzleL = track(new TransformNode("mgMuzzleL", scene));
  mgMuzzleL.parent = chassisNode;
  mgMuzzleL.position.set(-1.01, 0.69, 3.07);
  const mgMuzzleR = track(new TransformNode("mgMuzzleR", scene));
  mgMuzzleR.parent = chassisNode;
  mgMuzzleR.position.set(1.01, 0.69, 3.07);
  const missileLaunchNode = track(new TransformNode("missileLaunch", scene));
  missileLaunchNode.parent = chassisNode;
  missileLaunchNode.position.set(-0.62, 1.92, -0.35);
  const napalmNozzleNode = track(new TransformNode("napalmNozzle", scene));
  napalmNozzleNode.parent = chassisNode;
  napalmNozzleNode.position.set(0, 0.85, 2.86);
  const antennaNode = track(new TransformNode("antennaNode", scene));
  antennaNode.parent = chassisNode;
  antennaNode.position.set(0.68, 1.66, -1.32);
  const antWire = track(CreateCylinder("antennaWire", { height: 1.45, diameterTop: 0.012, diameterBottom: 0.026, tessellation: 6 }, scene));
  antWire.parent = antennaNode;
  antWire.position.set(0, 0.72, 0);
  antWire.material = matArmorBlack;
  const frontLeftSteer = track(new TransformNode("FLSteer", scene));
  frontLeftSteer.parent = root;
  frontLeftSteer.position.set(-1.02, 0.43, 1.56);
  const frontRightSteer = track(new TransformNode("FRSteer", scene));
  frontRightSteer.parent = root;
  frontRightSteer.position.set(1.02, 0.43, 1.56);
  const wheels = [];
  const createWheel = (name, parent, pos, radius, width, sideSign, isFront) => {
    const spinNode = track(new TransformNode(`${name}_spin`, scene));
    spinNode.parent = parent;
    spinNode.position.copyFrom(pos);
    const tire = track(
      CreateCylinder(
        `${name}_tire`,
        {
          height: width,
          diameter: radius * 2,
          tessellation: 18,
          faceUV: [
            new Vector4(0, 0, 1, 1),
            new Vector4(0, 0, 1, 1),
            new Vector4(0, 0, 1, 1)
          ]
        },
        scene
      )
    );
    tire.rotation.z = Math.PI / 2;
    tire.parent = spinNode;
    tire.material = matTire;
    shadowMeshes.push(tire);
    const sideDisc = track(CreateDisc(`${name}_side`, { radius: radius * 0.99, tessellation: 18 }, scene));
    sideDisc.parent = spinNode;
    sideDisc.position.x = sideSign * (width * 0.5 + 4e-3);
    sideDisc.rotation.y = sideSign > 0 ? -Math.PI / 2 : Math.PI / 2;
    sideDisc.material = matTireSide;
    const rimLip = track(
      CreateTorus(`${name}_lip`, { diameter: radius * 1.12, thickness: 0.055, tessellation: 16 }, scene)
    );
    rimLip.rotation.z = Math.PI / 2;
    rimLip.parent = spinNode;
    rimLip.position.x = sideSign * (width * 0.44);
    rimLip.material = matChrome;
    const hub = track(
      CreateCylinder(`${name}_hub`, { height: width * 0.65, diameter: radius * 0.36, tessellation: 8 }, scene)
    );
    hub.rotation.z = Math.PI / 2;
    hub.parent = spinNode;
    hub.position.x = sideSign * (width * 0.14);
    hub.material = matDarkSteel;
    for (let s = 0; s < 5; s++) {
      const a = s / 5 * Math.PI * 2;
      const spoke = track(CreateBox(`${name}_sp${s}`, { width: 0.06, height: radius * 0.44, depth: 0.065 }, scene));
      spoke.parent = spinNode;
      spoke.position.set(
        sideSign * (width * 0.35),
        Math.cos(a) * radius * 0.31,
        Math.sin(a) * radius * 0.31
      );
      spoke.rotation.x = a;
      spoke.material = matArmorBlack;
    }
    wheels.push({ spinNode, radius, isFront });
  };
  createWheel("FL", frontLeftSteer, Vector3.Zero(), 0.43, 0.34, -1, true);
  createWheel("FR", frontRightSteer, Vector3.Zero(), 0.43, 0.34, 1, true);
  createWheel("RL", root, new Vector3(-1.08, 0.5, -1.62), 0.5, 0.48, -1, false);
  createWheel("RR", root, new Vector3(1.08, 0.5, -1.62), 0.5, 0.48, 1, false);
  return {
    root,
    chassisNode,
    frontLeftSteer,
    frontRightSteer,
    wheels,
    cannonPivot,
    cannonRecoilNode,
    cannonBarrels,
    cannonMuzzleNode,
    mgMuzzleL,
    mgMuzzleR,
    missileLaunchNode,
    napalmNozzleNode,
    antennaNode,
    shadowMeshes,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    }
  };
}
export {
  buildModel2Vehicle
};
