import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** Devolve o celular para os toques entre uma parte pesada e outra. */
export const respirar = () => new Promise<void>((pronto) => setTimeout(pronto, 0));

/** Material dividido por todas as peças da mesma cor: é o que permite juntar tudo depois. */
export function tinta(
  color: string,
  roughness = 0.7,
  metalness = 0,
  mais: T.MeshStandardMaterialParameters = {},
) {
  return new T.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    envMapIntensity: 0.55,
    ...mais,
  });
}

export function peca(
  pai: T.Object3D,
  geometria: T.BufferGeometry,
  material: T.Material,
  [x, y, z]: readonly [number, number, number] = [0, 0, 0],
  sombra = true,
) {
  const malha = new T.Mesh(geometria, material);
  malha.position.set(x, y, z);
  malha.castShadow = sombra;
  malha.receiveShadow = true;
  pai.add(malha);
  return malha;
}

export const cilindro = (cima: number, baixo: number, altura: number, lados = 24) =>
  new T.CylinderGeometry(cima, baixo, altura, lados);

export const torno = (pontos: [number, number][], lados = 32) =>
  new T.LatheGeometry(
    pontos.map(([x, y]) => new T.Vector2(x, y)),
    lados,
  );

/** Caixa de cantos e bordas arredondados. */
export function macio(l: number, a: number, p: number, raio = 0.06) {
  const k = Math.min(raio, p / 2 - 0.001);
  const x = l / 2 - k;
  const y = a / 2 - k;
  const r = Math.min(raio, x, y);
  const f = new T.Shape();
  f.moveTo(-x + r, -y);
  f.lineTo(x - r, -y);
  f.quadraticCurveTo(x, -y, x, -y + r);
  f.lineTo(x, y - r);
  f.quadraticCurveTo(x, y, x - r, y);
  f.lineTo(-x + r, y);
  f.quadraticCurveTo(-x, y, -x, y - r);
  f.lineTo(-x, -y + r);
  f.quadraticCurveTo(-x, -y, -x + r, -y);
  const g = new T.ExtrudeGeometry(f, {
    depth: p - 2 * k,
    bevelSize: k,
    bevelThickness: k,
    bevelSegments: 3,
    curveSegments: 4,
  });
  g.translate(0, 0, k - p / 2);
  return alisar(g);
}

/** Suaviza a luz entre faces vizinhas de ângulo pequeno, para o couro não parecer facetado. */
function alisar(g: T.BufferGeometry) {
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const a = new T.Vector3();
  const b = new T.Vector3();
  const c = new T.Vector3();
  const porPonto = new Map<string, T.Vector3[]>();
  const chaves: string[] = [];
  const faces: T.Vector3[] = [];
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1).sub(a);
    c.fromBufferAttribute(p, i + 2).sub(a);
    const face = b.clone().cross(c);
    for (let j = i; j < i + 3; j++) {
      const chave = [p.getX(j), p.getY(j), p.getZ(j)].map((v) => Math.round(v * 2e3)).join();
      chaves.push(chave);
      faces.push(face);
      const lista = porPonto.get(chave);
      if (lista) lista.push(face);
      else porPonto.set(chave, [face]);
    }
  }
  chaves.forEach((chave, i) => {
    b.copy(faces[i]!).normalize();
    c.set(0, 0, 0);
    for (const face of porPonto.get(chave)!) {
      if (a.copy(face).normalize().dot(b) > 0.55) c.add(face);
    }
    c.normalize();
    n.setXYZ(i, c.x, c.y, c.z);
  });
  return g;
}

/** Textura pintada na hora: não baixa nenhuma imagem. */
export function pintura(
  l: number,
  a: number,
  desenhar: (g: CanvasRenderingContext2D) => void,
  repetir?: [number, number],
) {
  const tela = document.createElement("canvas");
  tela.width = l;
  tela.height = a;
  desenhar(tela.getContext("2d")!);
  const t = new T.CanvasTexture(tela);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  if (repetir) {
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(...repetir);
  }
  return t;
}

/**
 * Junta as peças paradas de um grupo em uma malha por material. A barbearia tem mais de cem
 * peças; desenhadas uma a uma, travariam um celular simples.
 */
export async function fundir(grupo: T.Object3D) {
  await respirar();
  grupo.updateWorldMatrix(true, true);
  const volta = grupo.matrixWorld.clone().invert();
  const lotes = new Map<string, { material: T.Material; sombra: boolean; g: T.BufferGeometry[] }>();
  grupo.traverse((o) => {
    if (!(o instanceof T.Mesh) || o instanceof T.InstancedMesh) return;
    const malha = o as T.Mesh<T.BufferGeometry, T.Material>;
    const g = malha.geometry.index ? malha.geometry.toNonIndexed() : malha.geometry.clone();
    for (const nome of Object.keys(g.attributes)) {
      if (!["position", "normal", "uv"].includes(nome)) g.deleteAttribute(nome);
    }
    g.applyMatrix4(volta.clone().multiply(malha.matrixWorld));
    malha.geometry.dispose();
    const chave = `${malha.material.uuid}${malha.castShadow}`;
    const lote = lotes.get(chave);
    if (lote) lote.g.push(g);
    else lotes.set(chave, { material: malha.material, sombra: malha.castShadow, g: [g] });
  });
  grupo.clear();
  await respirar();
  for (const { material, sombra, g } of lotes.values()) {
    const malha = peca(grupo, mergeGeometries(g), material, [0, 0, 0], sombra);
    malha.matrixAutoUpdate = false;
    g.forEach((x) => x.dispose());
  }
}
