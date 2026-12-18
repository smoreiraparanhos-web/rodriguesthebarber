// Ligação com o banco da agenda (Supabase). Veja docs/AGENDA.md.
//
// Vazio = o site não fala com banco nenhum: o cliente escolhe serviço, dia e horário e a
// mensagem sai pronta no WhatsApp. Preenchido = o painel do Tiago funciona e cada pedido do
// site fica anotado no histórico do painel (aba Pedidos), sem ocupar horário.
// reservar: true = o site guarda a vaga sozinho (mostra só horários livres e pede nome).
//
// url:   Project Settings > Data API > Project URL (ex.: https://abcdefgh.supabase.co)
// chave: Project Settings > API Keys > a chave pública ("publishable" ou "anon").
//        Ela é feita para ficar no navegador: quem protege os dados são as regras do banco
//        (supabase/agenda.sql). Nunca coloque aqui a chave "secret" ou "service_role".
//
// reservar está desligado desde 17/12/2026, a pedido do Tiago: quem chega na barbearia ou liga
// não aparece no banco, então o site podia guardar um horário em que a cadeira já estava
// ocupada. O site manda o pedido pronto no WhatsApp e o Tiago confirma na conversa.
export const SUPABASE = {
  url: 'https://bxajdvsbfnysuqbhroso.supabase.co',
  chave: 'sb_publishable_FEC9-VIl4NX_EV3gahnaDA_kVQ2B5Pi',
  reservar: false,
};

// Aviso de reserva nova no celular do Tiago (Web Push), ligado no painel.
// vapidPublica: a chave PÚBLICA do par VAPID (base64url, 87 letras), a mesma que a função
// avisar-tiago mostra ao abrir o endereço dela. A privada fica só no banco, nunca aqui.
// Vazio = o botão não aparece.
export const AVISOS = {
  vapidPublica: 'BNGtrbpospJGfsnahPOZ0dIBoJKTgnlYlkUAs1C0J8lgWSZur9fXAIedOFQ481FyVg-60lQzyXOaZfC4Y_D-Yzc',
};
