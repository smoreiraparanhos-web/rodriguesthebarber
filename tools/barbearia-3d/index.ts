import * as T from "three";

import { montarCenario } from "./cenario";
import { cilindro, peca } from "./pecas";

export type EstadoDaCena = {
  feitos: number;
  necessarios: number;
  /** Tem alguém na cadeira? */
  sentado: boolean;
  /** O que o letreiro diz. */
  letreiro: string;
};

export type Barbearia = {
  /** `filme` diz quanto esperar antes da mudança e quanto dura a aproximação, em segundos. */
  mudar(estado: EstadoDaCena, filme?: { espera: number; duracao: number }): void;
  girar(): void;
  destruir(): void;
};

type Opcoes = {
  tela: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  /** Área livre para a cena, em pixels da tela: entre o nome da barbearia e o placar. */
  areaLivre: () => { x: number; y: number; l: number; a: number };
  fonteDoLetreiro: string;
  parado: boolean;
  aoPintar: () => void;
  /** O celular não deu conta nem na qualidade mínima. */
  aoDesistir: () => void;
};

/** O que precisa caber na área livre, em metros da cena. */
const ENQUADRE = { l: 4.15, a: 4.5, centro: new T.Vector3(0.78, 2.12, -1) };
const DIRECAO = new T.Vector3(0.42, 0.13, 1).normalize();
const QUADRO_MINIMO = 1 / 32;

/** O navegador às vezes oferece 3D feito pelo processador, sem avisar. Num celular isso trava tudo. */
export function temPlacaDeVideo(gl: WebGL2RenderingContext) {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const nome = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  return !/swiftshader|llvmpipe|software|basic render/i.test(nome);
}

export async function abrirBarbearia(o: Opcoes, inicio: EstadoDaCena): Promise<Barbearia> {
  const render = new T.WebGLRenderer({ canvas: o.tela, context: o.gl, alpha: true });
  render.toneMapping = T.ACESFilmicToneMapping;
  render.shadowMap.enabled = true;
  render.shadowMap.type = T.PCFSoftShadowMap;

  const cena = new T.Scene();
  const camera = new T.PerspectiveCamera(32, 1, 0.5, 60);
  const reflexo = ambiente(render);
  cena.environment = reflexo.texture;
  const c = await montarCenario(cena, o.fonteDoLetreiro, inicio.letreiro);

  cena.add(new T.HemisphereLight("#b4ccff", "#3a2416", 0.75));
  const geral = new T.DirectionalLight("#ffe7c4", 1.1);
  geral.position.set(3, 5, 5);
  cena.add(geral);
  const espelho = new T.PointLight("#ffb055", 8, 7, 1.6);
  espelho.position.set(-0.35, 2.5, -1.9);
  cena.add(espelho);
  const foco = new T.SpotLight("#ffd9a0", 110, 16, 0.55, 0.7, 1.6);
  foco.position.set(1.6, 6.2, 3.6);
  foco.target = c.cadeira;
  foco.castShadow = true;
  foco.shadow.mapSize.set(1024, 1024);
  foco.shadow.bias = -0.0004;
  foco.shadow.normalBias = 0.03;
  cena.add(foco);

  let estado = inicio;
  let riscosDe = 0;
  const v = {
    cheio: inicio.feitos / inicio.necessarios,
    cliente: inicio.sentado ? 1 : 0,
    embalo: 0,
    angulo: 0.5,
    giro: 0,
  };
  let filme = { inicio: -Infinity, duracao: 1 };
  let espera: ReturnType<typeof setTimeout> | undefined;
  const cor = new T.Color();

  function marcarRiscos() {
    if (riscosDe === estado.necessarios) return;
    riscosDe = estado.necessarios;
    for (const r of [...c.riscos.children]) {
      (r as T.Mesh).geometry.dispose();
      c.riscos.remove(r);
    }
    for (let i = 1; i < riscosDe; i++) {
      const y = c.poste.y - c.alturaDoPoste / 2 + (i * c.alturaDoPoste) / riscosDe;
      peca(c.riscos, cilindro(0.262, 0.262, 0.018, 32), c.latao, [c.poste.x, y, c.poste.z], false);
    }
  }
  marcarRiscos();

  let qualidade = Math.min(window.devicePixelRatio || 1, 2);
  function medir() {
    const l = o.tela.clientWidth;
    const a = o.tela.clientHeight;
    if (!l || !a) return;
    const area = o.areaLivre();
    render.setPixelRatio(qualidade);
    render.setSize(l, a, false);
    const escala = Math.min(area.l / ENQUADRE.l, area.a / ENQUADRE.a);
    const distancia = a / escala / (2 * Math.tan(((camera.fov / 2) * Math.PI) / 180));
    camera.userData.distancia = distancia;
    camera.aspect = l / a;
    const desvioX = l / 2 - (area.x + area.l / 2);
    const desvioY = a / 2 - (area.y + area.a / 2);
    camera.setViewOffset(l, a, desvioX, desvioY, l, a);
  }
  const medida = new ResizeObserver(medir);
  medida.observe(o.tela);
  medir();

  let naTela = true;
  const vigia = new IntersectionObserver(([e]) => {
    naTela = e?.isIntersecting ?? true;
  });
  vigia.observe(o.tela);

  const ir = (de: number, para: number, k: number) => de + (para - de) * k;
  const suave = (x: number) => x * x * (3 - 2 * x);

  // Prepara a placa de vídeo sem prender a tela, antes do primeiro quadro.
  await render.compileAsync(cena, camera);

  let antes = performance.now();
  let soma = 0;
  // Os primeiros quadros dividem o celular com a página abrindo: não servem de medida.
  let quadros = -20;
  let avisos = 0;
  let pintou = false;
  let pedido = requestAnimationFrame(quadro);

  function quadro(agora: number) {
    pedido = requestAnimationFrame(quadro);
    const passou = (agora - antes) / 1000;
    // Trinta quadros por segundo bastam e poupam bateria.
    if (passou < QUADRO_MINIMO * 0.9) return;
    antes = agora;
    if (!naTela || document.hidden) return;
    // Mais de dois segundos parado é aba em segundo plano, não lentidão.
    if (passou > 2) {
      soma = 0;
      quadros = -20;
    } else if (!vigiarRitmo(passou)) return;

    const dt = Math.min(passou, 0.05);
    const t = agora / 1000;
    const k = (q: number) => (o.parado ? 1 : 1 - Math.exp(-dt * q));

    v.cheio = ir(v.cheio, Math.min(estado.feitos / estado.necessarios, 1), k(4));
    c.miolo.scale.y = Math.max(v.cheio, 0.001);
    c.listra.repeat.y = 2 * c.miolo.scale.y;
    if (!o.parado) c.listra.offset.set(-t * 0.1, -t * 0.16);
    const total = c.luzes.count;
    const completo = v.cheio > 0.985;
    for (let i = 0; i < total; i++) {
      const acesa = i < Math.round(v.cheio * total);
      const pisca = completo && !o.parado ? 0.7 + 0.5 * Math.max(0, Math.sin(i * 0.7 - t * 4)) : 1;
      cor.set(acesa ? "#ffe3a3" : "#3d2a12").multiplyScalar(acesa ? pisca : 1);
      c.luzes.setColorAt(i, cor);
    }
    c.luzes.instanceColor!.needsUpdate = true;
    c.luzDoLetreiro.emissiveIntensity = completo ? 0.55 : v.cheio * 0.12;
    c.globo.color.set("#8d7342").lerp(cor.set("#fff3d0"), v.cheio ** 2);

    const alvo = estado.sentado ? 1 : 0;
    if (o.parado) v.cliente = alvo;
    else {
      v.embalo += ((alvo - v.cliente) * 130 - v.embalo * 14) * dt;
      v.cliente += v.embalo * dt;
    }
    c.cliente.visible = v.cliente > 0.02;
    c.cliente.scale.setScalar(Math.max(v.cliente, 0.001));
    c.cabeca.rotation.y = o.parado ? 0 : Math.sin(t * 0.8) * 0.22;

    v.giro *= Math.exp(-dt * 1.5);
    v.angulo += v.giro * dt;
    if (Math.abs(v.giro) < 0.6) {
      const volta = Math.PI * 2;
      v.angulo = ir(v.angulo, Math.round((v.angulo - 0.5) / volta) * volta + 0.5, k(1.8));
    }
    c.gira.rotation.y = v.angulo + (o.parado ? 0 : Math.sin(t * 0.5) * 0.05);

    const f = (agora - filme.inicio) / 1000 / filme.duracao;
    const perto =
      f < 0 || f > 1 ? 0 : suave(Math.min(1, f / 0.3)) * suave(Math.min(1, (1 - f) / 0.3));
    const vai = o.parado ? 0 : Math.sin(t * 0.3) * 0.04;
    camera.position
      .copy(DIRECAO)
      .applyAxisAngle(camera.up, vai - perto * 0.3)
      .multiplyScalar((camera.userData.distancia as number) * (1 - perto * 0.3))
      .add(ENQUADRE.centro);
    camera.lookAt(ENQUADRE.centro);
    render.render(cena, camera);
    if (!pintou) {
      pintou = true;
      o.aoPintar();
    }
  }

  /**
   * Abaixo de uns 20 quadros por segundo: menos resolução, depois sem sombra, e por fim desiste.
   * Muito lento, desiste logo, para não atrapalhar os toques.
   */
  function vigiarRitmo(passou: number) {
    // Tão lento que atrapalha os toques: sai sem esperar a medida.
    if (++quadros <= 0 && passou < 0.4) return true;
    soma += passou;
    if (quadros < 20 && soma < 0.9) return true;
    const media = soma / quadros;
    soma = quadros = 0;
    if (media > 0.15) {
      o.aoDesistir();
      return false;
    }
    avisos = media > 0.05 ? avisos + 1 : 0;
    // Uma engasgada passageira não pode deixar a cena borrada para sempre.
    if (avisos < 2) return true;
    avisos = 0;
    if (qualidade > 1) {
      qualidade = Math.max(1, qualidade * 0.75);
      medir();
    } else if (foco.castShadow) {
      foco.castShadow = false;
    } else {
      o.aoDesistir();
      return false;
    }
    return true;
  }

  return {
    mudar(novo, cinema) {
      clearTimeout(espera);
      const aplicar = () => {
        // Uma volta inteira: com o freio de 1,5 por segundo, para de frente de novo.
        const chegou = !estado.sentado || novo.letreiro !== estado.letreiro;
        if (novo.sentado && chegou) v.giro = Math.PI * 3;
        c.escrever(novo.letreiro);
        estado = novo;
        marcarRiscos();
      };
      if (!cinema || o.parado) return aplicar();
      filme = { inicio: performance.now(), duracao: cinema.duracao };
      espera = setTimeout(aplicar, cinema.espera * 1000);
    },
    girar() {
      v.giro += 6;
    },
    destruir() {
      cancelAnimationFrame(pedido);
      clearTimeout(espera);
      medida.disconnect();
      vigia.disconnect();
      cena.traverse((x) => {
        if (!(x instanceof T.Mesh)) return;
        const malha = x as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
        malha.geometry.dispose();
        malha.material.map?.dispose();
        malha.material.dispose();
      });
      reflexo.dispose();
      render.dispose();
    },
  };
}

/** Reflexo dos metais: uma salinha com placas de luz, fotografada uma vez. */
function ambiente(render: T.WebGLRenderer) {
  const sala = new T.Scene();
  sala.background = new T.Color("#1a1512");
  const placa = (
    luz: string,
    forca: number,
    x: number,
    y: number,
    z: number,
    l: number,
    a: number,
  ) => {
    const m = new T.Mesh(
      new T.PlaneGeometry(l, a),
      new T.MeshBasicMaterial({
        color: new T.Color(luz).multiplyScalar(forca),
        side: T.DoubleSide,
      }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    sala.add(m);
  };
  placa("#ffd9a0", 9, 0, 5, 1, 4, 3);
  placa("#7fb4ff", 3.5, -5, 1, 2, 2, 5);
  placa("#fff2dc", 6, 4, 2, 4, 1.4, 5);
  const gerador = new T.PMREMGenerator(render);
  const alvo = gerador.fromScene(sala, 0.03);
  gerador.dispose();
  return alvo;
}
