/**
 * Data de início como "dd/MM/yyyy HH:mm" (pt-BR, 24 h). Só FORMATA o instante UTC do servidor (no fuso de quem vê, ou no `fuso` dado
 * nos testes): nunca decide prazo. Instante que não é data válida vira "".
 */
export function formatarInstante(instante: string, fuso?: string): string {
  const momento = new Date(instante);
  if (!Number.isFinite(momento.getTime())) return '';
  const partes = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: fuso,
  }).formatToParts(momento);
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? '';
  return `${valor('day')}/${valor('month')}/${valor('year')} ${valor('hour')}:${valor('minute')}`;
}
