import * as T from "three";

import { cilindro, fundir, macio, peca, pintura, respirar, tinta, torno } from "./pecas";

type Ponto = [number, number, number];

const ALTURA_DO_POSTE = 2;

/** Lâmpadas de uma placa, na ordem em que acendem. Uma malha só para todas. */
function lampadas(pai: T.Object3D, pontos: Ponto[]) {
  const malha = new T.InstancedMesh(
    new T.SphereGeometry(0.056, 18, 14),
    new T.MeshBasicMaterial(),
    pontos.length,
  );
  const m = new T.Matrix4();
  pontos.forEach((p, i) => {
    malha.setMatrixAt(i, m.makeTranslation(...p));
    malha.setColorAt(i, new T.Color("#3d2a12"));
  });
  pai.add(malha);
  return malha;
}

/** Monta a barbearia e devolve só o que se mexe. */
export async function montarCenario(cena: T.Scene, fonteDoLetreiro: string, frase: string) {
  const couro = tinta("#a3211a", 0.42);
  const creme = tinta("#f3e2bd", 0.55);
  const cromo = tinta("#e8e6e2", 0.16, 1, { envMapIntensity: 1.25 });
  const latao = tinta("#d99a35", 0.26, 1, { envMapIntensity: 1.2 });
  const madeira = tinta("#6b3a1e", 0.55);
  const preto = tinta("#17130f", 0.4);
  const caixa = (x: number, y: number, z: number) => new T.BoxGeometry(x, y, z);

  const sala = new T.Group();
  cena.add(sala);

  // Piso e paredes
  const piso = pintura(
    256,
    256,
    (g) => {
      for (let i = 0; i < 4; i++) {
        g.fillStyle = i % 3 === 0 ? "#f2e4c4" : "#1d1a1a";
        g.fillRect((i % 2) * 128, (i >> 1) * 128, 128, 128);
      }
    },
    [5, 5],
  );
  peca(sala, macio(6.5, 0.36, 6.5, 0.1), madeira, [0, -0.2, 0], false);
  peca(
    sala,
    new T.PlaneGeometry(6, 6).rotateX(-Math.PI / 2),
    tinta("#fff", 0.28, 0, { map: piso, envMapIntensity: 0.8 }),
    [0, 0.001, 0],
    false,
  );
  const azulejo = pintura(
    256,
    128,
    (g) => {
      g.fillStyle = "#d7e9dc";
      g.fillRect(0, 0, 256, 128);
      g.fillStyle = "#7fc2ad";
      for (const [x, y] of [
        [0, 0],
        [128, 0],
        [-64, 64],
        [64, 64],
        [192, 64],
      ] as const) {
        g.fillRect(x + 2, y + 2, 124, 60);
      }
    },
    [7, 5],
  );
  const parede = tinta("#c98f4a", 0.85);
  const ceramica = tinta("#fff", 0.2, 0, { map: azulejo, envMapIntensity: 0.9 });
  for (const lateral of [false, true]) {
    const p = new T.Group();
    p.position.set(lateral ? -3.1 : 0, 0, lateral ? 0 : -3.1);
    if (lateral) p.rotation.y = Math.PI / 2;
    sala.add(p);
    peca(p, caixa(6.4, 3.9, 0.2), parede, [0, 1.95, 0], false);
    peca(p, new T.PlaneGeometry(6, 1.5), ceramica, [lateral ? -0.1 : 0.1, 0.75, 0.105], false);
    peca(p, caixa(6.2, 0.09, 0.1), madeira, [0, 1.54, 0.13]);
    peca(p, caixa(6.4, 0.12, 0.32), madeira, [0, 3.93, 0.02]);
  }

  await respirar();
  // Bancada, espelho e frascos
  const bancada = new T.Group();
  bancada.position.set(-0.35, 0, -2.99);
  sala.add(bancada);
  peca(bancada, macio(2.9, 0.12, 0.68, 0.04), creme, [0, 1.02, 0.36]);
  peca(bancada, macio(2.7, 0.5, 0.55, 0.04), madeira, [0, 0.7, 0.32]);
  const gaveta = tinta("#7d4727", 0.5);
  for (const x of [-0.9, 0, 0.9]) {
    peca(bancada, caixa(0.8, 0.34, 0.02), gaveta, [x, 0.7, 0.605], false);
    peca(bancada, new T.SphereGeometry(0.035, 10, 8), latao, [x, 0.7, 0.64], false);
  }
  peca(bancada, macio(2.5, 1.6, 0.12, 0.06), latao, [0, 2.2, 0.06]);
  const vidro = pintura(64, 128, (g) => {
    const l = g.createLinearGradient(0, 0, 64, 128);
    l.addColorStop(0, "#9fc3cc");
    l.addColorStop(0.45, "#5d8793");
    l.addColorStop(0.5, "#a9ccd3");
    l.addColorStop(1, "#31525e");
    g.fillStyle = l;
    g.fillRect(0, 0, 64, 128);
  });
  peca(
    bancada,
    new T.PlaneGeometry(2.2, 1.3),
    tinta("#fff", 0.1, 0.55, { map: vidro, envMapIntensity: 1.3 }),
    [0, 2.2, 0.125],
    false,
  );
  for (const [i, [cor, r, h]] of (
    [
      ["#2f7d8c", 0.13, 0.36],
      ["#d99a35", 0.1, 0.46],
      ["#b5271d", 0.12, 0.3],
      ["#e9e2d0", 0.09, 0.4],
      ["#3f7f55", 0.11, 0.34],
    ] as const
  ).entries()) {
    const x = -1.15 + i * 0.4;
    const z = 0.36 + (i % 2) * 0.14;
    const perfil: [number, number][] = [
      [0, 0],
      [r, 0],
      [r, h * 0.7],
      [r * 0.45, h * 0.88],
      [r * 0.4, h],
      [0, h],
    ];
    peca(bancada, torno(perfil, 18), tinta(cor, 0.15, 0.05), [x, 1.08, z]);
    peca(bancada, cilindro(r * 0.5, r * 0.5, 0.07, 12), i % 2 ? preto : latao, [x, 1.115 + h, z]);
  }

  await respirar();
  // Quadros na parede da esquerda
  for (const [i, cor] of ["#1f5f98", "#b5271d", "#3c8f7b"].entries()) {
    const quadro = new T.Group();
    quadro.position.set(-2.98, 2.55 + (i === 1 ? 0.1 : -0.06), 1.53 - i * 1.28);
    quadro.rotation.set(0, Math.PI / 2, [0.035, -0.02, 0.03][i]!, "YXZ");
    sala.add(quadro);
    peca(quadro, macio(1.08, 1.4, 0.07, 0.03), i === 1 ? latao : madeira);
    const foto = new T.PlaneGeometry(0.96, 1.28);
    peca(quadro, foto, tinta("#fff", 0.5, 0, { map: retrato(cor, i) }), [0, 0, 0.04], false);
  }

  await respirar();
  // Planta e relógio
  const vaso: [number, number][] = [
    [0, 0],
    [0.2, 0],
    [0.29, 0.42],
    [0.32, 0.46],
    [0.28, 0.46],
    [0.25, 0.4],
    [0, 0.4],
  ];
  peca(sala, torno(vaso), couro, [-2.45, 0, -2.35]);
  const folha = tinta("#3f7f55", 0.8);
  for (let i = 0; i < 15; i++) {
    const g = new T.SphereGeometry(0.5, 8, 6).scale(0.15, 1, 0.03).translate(0, 0.5, 0);
    const f = peca(sala, g, folha, [-2.45, 0.38, -2.35]);
    f.rotation.y = i * 2.4;
    f.rotateX(0.2 + (i % 5) * 0.17);
    f.scale.setScalar(0.72 + (i % 3) * 0.17);
  }
  const relogio = new T.Group();
  relogio.position.set(-2.3, 2.75, -2.95);
  sala.add(relogio);
  peca(relogio, cilindro(0.33, 0.33, 0.1, 32).rotateX(Math.PI / 2), latao);
  peca(relogio, new T.CircleGeometry(0.28, 32), creme, [0, 0, 0.055], false);
  for (const [w, h, giro] of [
    [0.022, 0.23, -1],
    [0.032, 0.15, 1.05],
  ] as const) {
    const p = peca(relogio, caixa(w, h, 0.012).translate(0, h / 2, 0), preto, [0, 0, 0.07], false);
    p.rotation.z = giro;
  }

  // Poste: só a listra de dentro se mexe
  const poste = new T.Vector3(1.85, 2.02, -2.55);
  const H = ALTURA_DO_POSTE;
  const noPoste = (y: number): Ponto => [poste.x, poste.y + y, poste.z];
  peca(sala, cilindro(0.185, 0.185, H), tinta("#1b2730", 0.6), noPoste(0), false).scale.setX(0.97);
  const ponta: [number, number][] = [
    [0, 0],
    [0.3, 0],
    [0.33, 0.06],
    [0.3, 0.15],
    [0.2, 0.2],
    [0.16, 0.3],
    [0, 0.34],
  ];
  peca(sala, torno(ponta), latao, noPoste(H / 2));
  peca(sala, torno(ponta).rotateX(Math.PI), latao, noPoste(-H / 2));
  for (const y of [0.7, -0.7]) {
    peca(sala, caixa(0.12, 0.1, 0.4), latao, [poste.x, poste.y + y, poste.z - 0.28]);
  }
  await fundir(sala);

  const riscos = new T.Group();
  cena.add(riscos);
  peca(
    cena,
    cilindro(0.25, 0.25, H, 32),
    new T.MeshStandardMaterial({
      color: "#e7f0f0",
      roughness: 0.05,
      transparent: true,
      opacity: 0.14,
      envMapIntensity: 1.6,
    }),
    noPoste(0),
    false,
  ).renderOrder = 1;
  const listra = pintura(
    256,
    256,
    (g) => {
      const cores = ["#b5271d", "#fbf3df", "#1f5f98", "#fbf3df"];
      for (let i = -4; i < 8; i++) {
        g.fillStyle = cores[((i % 4) + 4) % 4]!;
        g.beginPath();
        g.moveTo(0, i * 64);
        g.lineTo(256, i * 64 + 256);
        g.lineTo(256, i * 64 + 320);
        g.lineTo(0, i * 64 + 64);
        g.fill();
      }
    },
    [1, 2],
  );
  const miolo = peca(
    cena,
    cilindro(0.19, 0.19, H, 32).translate(0, H / 2, 0),
    tinta("#fff", 0.45, 0, {
      map: listra,
      emissive: "#fff",
      emissiveMap: listra,
      emissiveIntensity: 0.45,
    }),
    noPoste(-H / 2),
    false,
  );
  const globo = new T.MeshBasicMaterial({ color: "#8d7342" });
  peca(cena, new T.SphereGeometry(0.24, 24, 18), globo, noPoste(H / 2 + 0.5), false);

  await respirar();
  // Letreiro
  const letreiro = new T.Group();
  letreiro.position.set(-0.2, 3.72, -2.86);
  cena.add(letreiro);
  peca(letreiro, macio(3.5, 1, 0.24, 0.1), couro);
  let escrito = frase;
  const pintarLetreiro = (g: CanvasRenderingContext2D) => {
    g.fillStyle = "#f8ebcd";
    g.fillRect(0, 0, 768, 176);
    g.fillStyle = "#1a130c";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `104px ${fonteDoLetreiro}`;
    g.fillText(escrito, 384, 94, 700);
  };
  const texto = pintura(768, 176, pintarLetreiro);
  const escrever = (nova: string) => {
    if (nova === escrito) return;
    escrito = nova;
    pintarLetreiro((texto.image as HTMLCanvasElement).getContext("2d")!);
    texto.needsUpdate = true;
  };
  const luzDoLetreiro = tinta("#fff", 0.6, 0, {
    map: texto,
    emissive: "#ffdca0",
    emissiveMap: texto,
    emissiveIntensity: 0,
  });
  peca(letreiro, new T.PlaneGeometry(3, 0.69), luzDoLetreiro, [0, 0, 0.125], false);
  const volta: Ponto[] = [];
  for (let i = 0; i <= 12; i++) volta.push([-1.62 + i * 0.27, 0.42, 0.14]);
  for (let i = 1; i < 4; i++) volta.push([1.62, 0.42 - i * 0.21, 0.14]);
  for (let i = 12; i >= 0; i--) volta.push([-1.62 + i * 0.27, -0.42, 0.14]);
  for (let i = 3; i > 0; i--) volta.push([-1.62, 0.42 - i * 0.21, 0.14]);
  const luzes = lampadas(letreiro, volta);
  const doEspelho: Ponto[] = [];
  for (let i = 0; i < 6; i++) {
    for (const x of [-1.17, 1.17]) doEspelho.push([x - 0.35, 1.55 + i * 0.25, -2.83]);
  }
  const fixas = lampadas(cena, doEspelho);
  doEspelho.forEach((_, i) => fixas.setColorAt(i, new T.Color("#ffdf9c")));

  await respirar();
  // Cadeira
  const cadeira = new T.Group();
  cadeira.position.set(-0.1, 0, 0.35);
  cena.add(cadeira);
  const base = new T.Group();
  cadeira.add(base);
  const pe: [number, number][] = [
    [0, 0],
    [0.56, 0],
    [0.58, 0.04],
    [0.5, 0.09],
    [0.2, 0.13],
    [0.15, 0.2],
    [0, 0.2],
  ];
  peca(base, torno(pe, 40), cromo);
  peca(base, cilindro(0.12, 0.14, 0.42), cromo, [0, 0.36, 0]);
  peca(base, cilindro(0.02, 0.02, 0.5, 8), cromo, [0.42, 0.28, -0.06]).rotation.z = -1.15;
  peca(base, new T.SphereGeometry(0.05, 12, 10), preto, [0.65, 0.38, -0.06]);
  await fundir(base);

  const gira = new T.Group();
  gira.position.y = 0.56;
  cadeira.add(gira);
  const assento = new T.Group();
  gira.add(assento);
  const por = (g: T.BufferGeometry, m: T.Material, p: Ponto, giro = 0) => {
    peca(assento, g, m, p).rotation.x = giro;
  };
  por(macio(0.84, 0.1, 0.8, 0.04), cromo, [0, 0.04, 0]);
  por(macio(0.88, 0.24, 0.86, 0.11), couro, [0, 0.2, 0.04]);
  por(macio(0.92, 0.05, 0.9, 0.02), creme, [0, 0.095, 0.04]);
  for (const s of [-1, 1]) {
    por(macio(0.14, 0.12, 0.68, 0.055), couro, [s * 0.54, 0.55, 0.05]);
    por(macio(0.1, 0.05, 0.7, 0.02), cromo, [s * 0.54, 0.475, 0.05]);
    por(cilindro(0.03, 0.03, 0.42, 10), cromo, [s * 0.54, 0.27, 0.28]);
    por(cilindro(0.03, 0.03, 0.42, 10), cromo, [s * 0.54, 0.27, -0.2]);
    por(cilindro(0.022, 0.022, 0.86, 8), cromo, [s * 0.3, -0.1, 0.6], 0.95);
  }
  por(macio(0.78, 0.06, 0.36, 0.025), cromo, [0, -0.36, 0.96], 0.22);
  const encosto = new T.Group();
  encosto.position.set(0, 0.3, -0.38);
  encosto.rotation.x = -0.2;
  assento.add(encosto);
  peca(encosto, macio(0.86, 1, 0.2, 0.1), couro, [0, 0.5, 0]);
  peca(encosto, macio(0.9, 1.04, 0.1, 0.05), creme, [0, 0.5, -0.06]);
  for (let y = 0; y < 3; y++) {
    const quantos = y % 2 ? 2 : 3;
    for (let x = 0; x < quantos; x++) {
      const p: Ponto = [(x - (quantos - 1) / 2) * 0.25, 0.27 + y * 0.23, 0.1];
      peca(encosto, new T.SphereGeometry(0.03, 10, 8), latao, p, false);
    }
  }
  for (const x of [-0.13, 0.13]) {
    peca(encosto, cilindro(0.018, 0.018, 0.34, 8), cromo, [x, 1.12, -0.02]);
  }
  peca(encosto, macio(0.5, 0.24, 0.16, 0.08), couro, [0, 1.3, 0.02]);
  await fundir(assento);

  const { cliente, cabeca } = await montarCliente();
  cliente.position.set(0, 0.3, 0.02);
  gira.add(cliente);

  return {
    poste,
    alturaDoPoste: H,
    riscos,
    latao,
    miolo,
    listra,
    globo,
    luzes,
    luzDoLetreiro,
    escrever,
    cadeira,
    gira,
    cliente,
    cabeca,
  };
}

/** Retrato de costas, como foto de corte na parede: máquina, degradê e tesoura. */
function retrato(fundo: string, tipo: number) {
  const [cabelo, pele] = (
    [
      ["#2a1710", "#c98a62"],
      ["#0f0c0b", "#8d5638"],
      ["#7a4a22", "#e3ad86"],
    ] as const
  )[tipo]!;
  return pintura(256, 340, (g) => {
    const oval = (x: number, y: number, l: number, a: number) => {
      g.beginPath();
      g.ellipse(x, y, l, a, 0, 0, Math.PI * 2);
      g.fill();
    };
    g.fillStyle = "#fbf3df";
    g.fillRect(0, 0, 256, 340);
    g.beginPath();
    g.rect(14, 14, 228, 312);
    g.clip();
    g.fillStyle = fundo;
    g.fillRect(0, 0, 256, 340);
    g.fillStyle = "#efe2c4";
    oval(128, 340, 112, 92);
    g.fillStyle = pele;
    g.fillRect(97, 190, 62, 74);
    oval(69, 158, 11, 19);
    oval(187, 158, 11, 19);
    oval(128, 146, 59, 75);
    const risco = g.createLinearGradient(0, tipo === 1 ? 100 : 120, 0, tipo === 2 ? 210 : 196);
    risco.addColorStop(0, cabelo);
    risco.addColorStop(0.4, cabelo);
    risco.addColorStop(1, `${cabelo}00`);
    g.fillStyle = risco;
    oval(128, 138, 62, 70);
    g.fillStyle = cabelo;
    if (tipo === 1) g.fillRect(72, 66, 112, 58);
    else oval(tipo === 2 ? 136 : 128, 98, 60, tipo === 2 ? 52 : 40);
  });
}

/** O cliente de capa listrada que aparece na cadeira. */
async function montarCliente() {
  const cliente = new T.Group();
  const perfil: [number, number][] = [
    [0, 1.02],
    [0.13, 1.02],
    [0.17, 0.98],
    [0.34, 0.87],
    [0.44, 0.7],
    [0.52, 0.42],
    [0.64, 0.16],
    [0.72, -0.06],
    [0.7, -0.07],
    [0, 0],
  ];
  const capa = torno(perfil, 66);
  const p = capa.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    // Dobras do tecido, e a frente mais comprida por causa dos joelhos.
    const dobra = 1 + Math.max(0, 0.8 - y) * 0.055 * Math.sin(Math.atan2(z, x) * 11);
    const joelho = y < 0.6 && z > 0 ? 1 + (0.6 - y) * 0.42 : 1;
    p.setXYZ(i, x * dobra, y, z * dobra * joelho);
  }
  capa.computeVertexNormals();
  const tecido = pintura(512, 8, (g) => {
    g.fillStyle = "#f5e8ca";
    g.fillRect(0, 0, 512, 8);
    g.fillStyle = "#1f5f98";
    for (let i = 0; i < 16; i++) g.fillRect(i * 32, 0, 7, 8);
  });
  peca(cliente, capa, tinta("#fff", 0.75, 0, { map: tecido, side: T.DoubleSide }), [0, 0, 0.04]);

  const pele = tinta("#c78a62", 0.6);
  const cabelo = tinta("#24140d", 0.75);
  const olho = tinta("#17130f", 0.4);
  const bola = (r: number, x = 1, y = 1, z = 1) => new T.SphereGeometry(r, 24, 18).scale(x, y, z);
  const cabeca = new T.Group();
  cabeca.position.set(0, 1.27, 0.02);
  cliente.add(cabeca);
  peca(cabeca, cilindro(0.1, 0.12, 0.2, 18), pele, [0, -0.22, 0]);
  peca(cabeca, bola(0.235, 0.93, 1.13, 1), pele);
  peca(cabeca, bola(0.037, 0.85, 1.1, 1), pele, [0, -0.02, 0.24], false);
  for (const s of [-1, 1]) {
    peca(cabeca, bola(0.055, 0.5, 1, 0.8), pele, [s * 0.222, -0.01, -0.01]);
    peca(cabeca, bola(0.024), olho, [s * 0.083, 0.03, 0.222], false);
    peca(cabeca, macio(0.09, 0.022, 0.03, 0.01), cabelo, [s * 0.085, 0.09, 0.225], false);
    const bigode = peca(
      cabeca,
      bola(0.06, 1.15, 0.42, 0.5),
      cabelo,
      [s * 0.055, -0.085, 0.224],
      false,
    );
    bigode.rotation.z = s * -0.28;
  }
  const nuca = new T.SphereGeometry(0.246, 28, 16, 0, 7, 0, 1.45).scale(0.95, 1.12, 1);
  peca(cabeca, nuca, cabelo, [0, 0.012, -0.03]).rotation.x = -0.3;
  peca(cabeca, bola(0.2, 1, 0.5, 1.05), cabelo, [0, 0.225, 0.03]);
  peca(cabeca, bola(0.12, 1.35, 0.6, 0.8), cabelo, [0.04, 0.25, 0.16]).rotation.z = -0.22;
  await fundir(cabeca);
  return { cliente, cabeca };
}
