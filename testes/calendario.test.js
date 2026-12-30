// Arquivo de calendário do comprovante: horário certo (Brasília → UTC), lembrete e texto com escape.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arquivoCalendario, horaDeBrasilia } from '../js/calendario.js';

test('14h de Brasília vira 17h em UTC, inclusive perto da meia-noite', () => {
  assert.equal(horaDeBrasilia('2026-12-15', 14 * 60).toISOString(), '2026-12-15T17:00:00.000Z');
  assert.equal(horaDeBrasilia('2026-12-31', 22 * 60 + 30).toISOString(), '2027-01-01T01:30:00.000Z');
});

test('o arquivo tem início, fim, lembrete de 1 hora e linhas no formato do padrão', () => {
  const ics = arquivoCalendario({
    codigo: 4321, servico: 'Corte, barba; e sobrancelha', data: '2026-12-15', min: 14 * 60, duracao: 60,
    agora: new Date('2026-12-14T12:00:00Z'),
  });
  const linhas = ics.split('\r\n');
  assert.ok(!/[^\r]\n/.test(ics), 'toda quebra de linha é CRLF');
  assert.ok(linhas.includes('DTSTART:20261215T170000Z'));
  assert.ok(linhas.includes('DTEND:20261215T180000Z'));
  assert.ok(linhas.includes('DTSTAMP:20261214T120000Z'));
  assert.ok(linhas.includes('UID:pedido-4321-2026-12-15@rodriguesthebarber.com.br'));
  assert.ok(linhas.includes('TRIGGER:-PT1H'));
  assert.ok(linhas.includes(String.raw`SUMMARY:Barbearia: Corte\, barba\; e sobrancelha`));
  assert.match(ics, /LOCATION:Rodrigues TheBarber\\, Av\. Nestor Jardim Filho\\, 402/);
  assert.match(ics, /Pedido nº 4321\. Para remarcar ou cancelar/);
  assert.equal(linhas[0], 'BEGIN:VCALENDAR');
  assert.equal(linhas.at(-2), 'END:VCALENDAR');
});

test('um código estranho não entra no arquivo como texto', () => {
  const ics = arquivoCalendario({ codigo: '12\nX-EVIL:1', servico: 'Corte', data: '2026-12-15', min: 600, duracao: 30 });
  assert.ok(!ics.includes('X-EVIL'));
});

test('pedido pelo WhatsApp, sem número: o lembrete avisa que falta a barbearia confirmar', () => {
  const ics = arquivoCalendario({ servico: 'Corte', data: '2026-12-15', min: 14 * 60, duracao: 30 });
  assert.match(ics, /SUMMARY:Barbearia: Corte \(a confirmar\)/);
  assert.match(ics, /Vale depois que a barbearia confirmar no WhatsApp/);
  assert.match(ics, /UID:pedido-whatsapp-840-2026-12-15@/);
  assert.doesNotMatch(ics, /NaN|undefined/);
});
