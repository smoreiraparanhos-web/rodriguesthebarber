// Ligação com o banco da agenda (Supabase). Veja docs/AGENDA.md.
//
// Duas coisas diferentes dependem deste arquivo:
//  - o PAINEL do Tiago (/painel/): funciona sempre que url e chave estiverem preenchidas;
//  - a RESERVA PELO SITE (/agendar): só liga com reservaPeloSite: true. Com false, o cliente
//    escolhe serviço, dia e horário e a mensagem sai pronta no WhatsApp, sem reservar nada; o
//    Tiago confirma na conversa e, se quiser, marca o horário no painel.
//
// url:   Project Settings > Data API > Project URL (ex.: https://abcdefgh.supabase.co)
// chave: Project Settings > API Keys > a chave pública ("publishable" ou "anon").
//        Ela é feita para ficar no navegador: quem protege os dados são as regras do banco
//        (supabase/agenda.sql). Nunca coloque aqui a chave "secret" ou "service_role".
//
// Reserva pelo site desligada em 17/12/2026, a pedido do Tiago: quem chega na barbearia ou liga
// não aparece no banco, então o site podia guardar um horário em que a cadeira já estava
// ocupada. Agora o site manda o pedido pronto no WhatsApp e o Tiago confirma ou sugere outro
// horário. O painel continua ligado ao banco. Para o site voltar a reservar sozinho, troque
// reservaPeloSite para true.
export const SUPABASE = {
  url: 'https://bxajdvsbfnysuqbhroso.supabase.co',
  chave: 'sb_publishable_FEC9-VIl4NX_EV3gahnaDA_kVQ2B5Pi',
  reservaPeloSite: false,
};

// Aviso de reserva nova no celular do Tiago (Web Push), ligado no painel.
// vapidPublica: a chave PÚBLICA do par VAPID (base64url, 87 letras), a mesma que a função
// avisar-tiago mostra ao abrir o endereço dela. A privada fica só no banco, nunca aqui.
// Vazio = o botão não aparece.
export const AVISOS = {
  vapidPublica: 'BNGtrbpospJGfsnahPOZ0dIBoJKTgnlYlkUAs1C0J8lgWSZur9fXAIedOFQ481FyVg-60lQzyXOaZfC4Y_D-Yzc',
};
