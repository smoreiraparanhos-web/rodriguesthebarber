// Notificação no celular do Tiago (Web Push), sem biblioteca: só a criptografia que já vem
// no Deno e no Node (WebCrypto). Separado para poder ser testado no Node (testes/aviso.test.js).
//
// Como funciona, em três frases:
//  1. Quando o Tiago liga os avisos no painel, o celular dele cria uma "inscrição": um
//     endereço no serviço de notificação do aparelho (Google, Apple ou Mozilla) e duas chaves.
//  2. Para avisar, a função cifra a mensagem com essas chaves (RFC 8291, só o celular dele
//     consegue ler) e manda para esse endereço.
//  3. A função se identifica com a chave VAPID (RFC 8292): um par de chaves da barbearia.
//     A pública fica no site (js/config.js); a privada, só na tabela chave_aviso, que só o servidor lê.

export type Inscricao = { endpoint: string; p256dh: string; auth: string };
export type Vapid = { publica: string; privada: string; contato: string };
type Fetch = typeof fetch;

const subtle = globalThis.crypto.subtle;
const texto = new TextEncoder();

// ---------- base64url (o formato das chaves na web) ----------
export function paraB64u(bytes: Uint8Array) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function deB64u(s: string) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
const juntar = (...partes: Uint8Array[]) => {
  const tudo = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) { tudo.set(p, i); i += p.length; }
  return tudo;
};

async function hmac(chave: Uint8Array, dados: Uint8Array) {
  const k = await subtle.importKey('raw', chave, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await subtle.sign('HMAC', k, dados));
}

// Par novo, no formato guardado: pública "crua" (65 bytes) e privada (o "d" do JWK), em base64url.
export async function gerarVapid() {
  const par = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const publica = paraB64u(new Uint8Array(await subtle.exportKey('raw', par.publicKey)));
  const { d } = await subtle.exportKey('jwk', par.privateKey);
  return { publica, privada: d as string };
}

// ---------- VAPID: o "crachá" da barbearia, um JWT assinado com ES256 ----------
// Vale 12 horas e só para o serviço de notificação daquele endereço (aud).
export async function assinaturaVapid(endpoint: string, vapid: Vapid, agoraSeg = Math.floor(Date.now() / 1000)) {
  const pub = deB64u(vapid.publica);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('VAPID_PUBLICA inválida');
  const chave = await subtle.importKey('jwk', {
    kty: 'EC', crv: 'P-256', d: vapid.privada, x: paraB64u(pub.slice(1, 33)), y: paraB64u(pub.slice(33, 65)), ext: true,
  }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const cabeca = paraB64u(texto.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const corpo = paraB64u(texto.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: agoraSeg + 12 * 3600, sub: vapid.contato })));
  // o WebCrypto já devolve a assinatura no formato do JWT (r e s colados, 64 bytes)
  const assinatura = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, chave, texto.encode(`${cabeca}.${corpo}`)));
  return `vapid t=${cabeca}.${corpo}.${paraB64u(assinatura)}, k=${vapid.publica}`;
}

// ---------- cifragem aes128gcm (RFC 8188 + RFC 8291) ----------
// "sal" e "local" só são passados pelos testes; no uso normal são novos a cada aviso.
export async function cifrar(mensagem: Uint8Array, inscricao: Inscricao, teste: { sal?: Uint8Array; local?: CryptoKeyPair } = {}) {
  const chaveCelular = deB64u(inscricao.p256dh);
  const segredoCelular = deB64u(inscricao.auth);
  const local = teste.local || await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const localPub = new Uint8Array(await subtle.exportKey('raw', local.publicKey));
  const celular = await subtle.importKey('raw', chaveCelular, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const comum = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: celular }, local.privateKey, 256));

  // HKDF em dois passos, como manda a RFC 8291
  const prkChave = await hmac(segredoCelular, comum);
  const ikm = await hmac(prkChave, juntar(texto.encode('WebPush: info\0'), chaveCelular, localPub, Uint8Array.of(1)));
  const sal = teste.sal || globalThis.crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(sal, ikm);
  const cek = (await hmac(prk, juntar(texto.encode('Content-Encoding: aes128gcm\0'), Uint8Array.of(1)))).slice(0, 16);
  const nonce = (await hmac(prk, juntar(texto.encode('Content-Encoding: nonce\0'), Uint8Array.of(1)))).slice(0, 12);

  const chaveAes = await subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // um registro só: a mensagem e o byte 2, que marca "último registro"
  const cifrado = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: nonce }, chaveAes, juntar(mensagem, Uint8Array.of(2))));
  const tamanhoRegistro = Uint8Array.of(0, 0, 0x10, 0); // 4096
  return juntar(sal, tamanhoRegistro, Uint8Array.of(localPub.length), localPub, cifrado);
}

// Manda um aviso para um celular. Devolve o código da resposta do serviço de notificação:
// 201 = entregue para o serviço; 404 ou 410 = a inscrição morreu (celular trocado, avisos
// desligados) e deve ser apagada.
export async function enviarPush(inscricao: Inscricao, dados: unknown, vapid: Vapid, f: Fetch = fetch) {
  if (!/^https:\/\//.test(inscricao.endpoint)) throw new Error('endereço de notificação inválido');
  const corpo = await cifrar(texto.encode(JSON.stringify(dados)), inscricao);
  const resposta = await f(inscricao.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await assinaturaVapid(inscricao.endpoint, vapid),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(24 * 3600), // se o celular estiver desligado, o serviço guarda por 1 dia
      Urgency: 'high', // chega na hora, mesmo com o celular em economia de bateria
    },
    body: corpo,
  });
  return resposta.status;
}
