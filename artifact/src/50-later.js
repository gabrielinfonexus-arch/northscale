/* Screens that are not built yet show what they will do, never a fake number. */
const SOON = {
  "watchdog": ["Watchdog", "Feed de alertas por conta: saiu da meta, gasto zerado, conta sem leitura, anúncios com problema, anúncios para cortar, vencedores, fadiga e funil.", 2],
  "hive-mind": ["Hive-Mind", "Chat em tela cheia que responde sobre qualquer conta com os números exatos, período, fuso e fonte. Só leitura no Meta.", 4],
  "data": ["Data", "Tabela densa por dia, semana, mês ou ano, e os breakdowns: idade, gênero, posicionamento, país, tipo de público, hora e dia da semana.", 2],
  "ad-builder": ["Ad Builder", "Adicionar novos anúncios por lote: criativos, briefing, packs, copy, destino em cascata e revisão. Sem escrita no Meta nesta versão.", 3],
  "chart-notes": ["Chart Notes", "Notas por conta e data, que aparecem como marcadores nos gráficos e a IA lê.", 2],
  "pnl": ["P&L", "Precisa do Shopify para ter receita, COGS e custos. Entra quando o Shopify for conectado.", 0],
  "ai-insights": ["AI Insights", "Cards por conta: o que mudou, causa provável separada do fato, risco e próxima ação.", 4],
  "clients": ["Clients", "Clientes da NorthScale e as contas de cada um, com tipo, domínio, evento de resultado, moeda e fuso.", 2],
  "sync-overview": ["Sync Overview", "Log das leituras: início, fim, duração, chamadas e erros.", 2],
  "billing": ["Billing", "Em breve. Vai mostrar quantas vezes a IA foi usada.", 0],
  "team-members": ["Team Members", "Em breve: convidar a equipe com papéis e contas.", 0],
  "client-viewers": ["Client Viewers", "Em breve: acesso só de leitura para clientes, com páginas escolhidas.", 0],
};
for (const [key, [title, desc, phase]] of Object.entries(SOON)) {
  if (VIEWS[key]) continue;
  view(key, {
    title,
    ctrls: [],
    soon: true,
    render(el) {
      setHTML(el, h`<div class="card"><div class="empty"><h3>${title}</h3><p>${desc}</p><p class="note">${phase ? `Em construção nesta sessão (fase ${phase}).` : "Fase futura."}</p></div></div>`);
    },
  });
}
