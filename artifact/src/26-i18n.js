/* PT / EN. The interface is written in Portuguese. In English, a dictionary swaps whole interface strings (text,
   placeholders, titles and labels) and a few patterns, and numbers and dates switch to en-US. Account, campaign and
   ad names, URLs, ad copy and the AI answers sit in elements marked translate="no" and are never touched.
   Coverage: menus, headers, statuses, the Overview, the account page, tables, Targets, Sync Status, Watchdog, Data
   tabs and the AI screens' controls. Long help texts stay in Portuguese for now. */

const EN = {
  // shell
  "Tema": "Theme", "Automático": "Automatic", "Claro": "Light", "Escuro": "Dark", "Idioma": "Language",
  "Só leitura no Meta. Nenhum anúncio é criado ou alterado por este painel.": "Read only on Meta. This dashboard never creates or changes an ad.",
  "Visão Geral": "Overview", "Escolher conta": "Choose account", "Todas as contas": "All accounts", "Conta": "Account",
  "Últimos 7 dias": "Last 7 days", "Últimos 14 dias": "Last 14 days", "Últimos 28 dias": "Last 28 days", "Últimos 45 dias": "Last 45 days", "Últimos 60 dias": "Last 60 days", "Últimos 90 dias": "Last 90 days",
  "Hoje": "Today", "Ontem": "Yesterday", "7 dias": "7 days", "14 dias": "14 days", "28 dias": "28 days", "45 dias": "45 days", "60 dias": "60 days", "90 dias": "90 days", "Personalizado": "Custom",
  "vs período anterior": "vs previous period", "Período anterior": "Previous period", "Período anterior (mesma duração)": "Previous period (same length)", "Mesmo período do ano passado": "Same period last year", "Sem comparação": "No comparison", "Ontem completo": "Yesterday complete",
  "Comparar com um período personalizado": "Compare with a custom period", "Aplicar": "Apply", "Início": "Start", "Fim": "End",
  // statuses
  "Fora da meta": "Off target", "Atenção": "Attention", "Dentro da meta": "On target", "Sem leitura": "No reading", "Sem meta": "No goal", "Sem KPI": "No KPI", "Sem gasto": "No spend", "Aguardando leitura": "Waiting for reading", "Dentro do LTV": "Within LTV", "Volume abaixo": "Volume below", "CPA perto da meta": "CPA near goal", "CSV desatualizado": "Outdated CSV",
  "Atenção / volume abaixo": "Attention / volume below", "Sem KPI ou sem leitura": "No KPI or no reading", "Vermelho pela regra de cada conta": "Red by each account's rule", "Inclui Dentro do LTV": "Includes Within LTV", "Na meta pela janela de 7 dias": "On target over the 7-day window", "Sem KPI, sem meta, sem gasto, aguardando ou sem leitura": "No KPI, no goal, no spend, waiting or no reading",
  "Amostra pequena": "Small sample", "amostra pequena": "small sample", "Somente leitura": "Read only", "Custo por compra acima do alvo": "Cost per purchase above target",
  // overview
  "Buscar por conta, nome no Meta ou domínio": "Search by account, Meta name or domain", "Todas": "All", "Ordem original": "Original order", "Pior status primeiro": "Worst status first", "Gasto 7d (maior)": "Spend 7d (highest)", "Custo 7d (maior)": "Cost 7d (highest)", "ROAS 7d (menor)": "ROAS 7d (lowest)",
  "Atualizar hoje agora": "Refresh today now", "Hoje (gasto)": "Today (spend)", "Meta KPI": "KPI goal", "Gasto 7d": "Spend 7d", "Resultados 7d": "Results 7d", "Custo 7d": "Cost 7d", "ROAS 7d": "ROAS 7d", "Gasto 28d": "Spend 28d", "Custo 28d": "Cost 28d", "ROAS 28d": "ROAS 28d", "Conv. 7d": "Conv. 7d", "Conv. 28d": "Conv. 28d", "Status": "Status",
  "Adicionar novos anúncios": "Add new ads", "Ads": "Ads", "Como a atualização funciona": "How updates work", "erro na última leitura": "error on last read", "lendo": "reading", "fonte: CSV manual": "source: manual CSV",
  "Ordenar por": "Sort by", "Crescente": "Ascending", "Decrescente": "Descending", "Filtrar por faixa": "Filter by range", "Limpar filtros": "Clear filters", "Limpar": "Clear", "(ordenação rápida acima)": "(quick sort above)",
  "Taxa de conversão:": "Conversion rate:", "28 dias:": "28 days:", "Hoje:": "Today:", "Meta:": "Goal:", "Nenhuma conta com esse filtro.": "No account with this filter.",
  // account page
  "Atualizar este período": "Refresh this period", "Forçar sincronização desta conta": "Force sync of this account", "Perguntar ao Hive-Mind": "Ask Hive-Mind", "Editar metas": "Edit goals", "Abrir no Ads Manager": "Open in Ads Manager",
  "KPIs": "KPIs", "Funil": "Funnel", "URLs": "URLs", "Dias da semana": "Days of the week", "Campanhas": "Campaigns", "E-commerce": "E-commerce", "Lead gen": "Lead gen",
  "Fonte:": "Source:", "Atribuição:": "Attribution:", "Meta via MCP (leitura direta, só leitura)": "Meta via MCP (direct read, read only)", "lendo dos ad sets...": "reading from the ad sets...",
  "Gasto e resultado por dia": "Spend and result per day", "Ver tabela": "View table", "Gasto": "Spend", "Compras": "Purchases", "Metas": "Goals", "Períodos": "Periods", "Período": "Period", "Mais colunas": "More columns", "Menos colunas": "Fewer columns", "parcial": "partial", "aguardando versão final": "waiting for the final version",
  "Funil do período": "Period funnel", "Taxa de conversão": "Conversion rate", "Cliques no link": "Link clicks", "do passo anterior": "of the previous step", "sem %": "no %", "CPC de link": "Link CPC", "Custo por ATC": "Cost per ATC", "Custo por IC": "Cost per IC", "Custo por LPV": "Cost per LPV",
  "URLs de destino - período": "Destination URLs - period", "Destino": "Destination", "Nº de anúncios": "No. of ads", "% do gasto": "% of spend", "Sem URL de destino resolvida": "No resolved destination URL", "Melhor página": "Best page", "Compacta": "Compact", "Expandida": "Expanded", "Lista cortada": "List cut", "Leitura parcial: só objetos ativos": "Partial read: active objects only", "várias URLs": "several URLs",
  "Dia": "Day", "Dias no período": "Days in the period", "Melhor dia": "Best day", "Pior dia": "Worst day", "Segunda": "Monday", "Terça": "Tuesday", "Quarta": "Wednesday", "Quinta": "Thursday", "Sexta": "Friday", "Sábado": "Saturday", "Domingo": "Sunday",
  "Campanhas, ad sets e anúncios": "Campaigns, ad sets and ads", "Buscar por nome": "Search by name", "Expandir tudo": "Expand all", "Recolher tudo": "Collapse all", "Mostrar sem gasto": "Show without spend", "Campanha": "Campaign", "Ad set": "Ad set", "Anúncio": "Ad", "Nome": "Name", "Impressões": "Impressions", "CTR de link": "Link CTR", "Custo por resultado": "Cost per result", "Conversão": "Conversion",
  "Copy do anúncio": "Ad copy", "Abrir destino": "Open destination", "Vídeo (só no nível do anúncio)": "Video (ad level only)", "Tempo médio assistido": "Average watch time", "Views contínuas de 2 s": "2-second continuous views", "Custo por ThruPlay": "Cost per ThruPlay", "Video plays (inícios)": "Video plays (starts)", "sem leitura": "no reading", "Orçamento": "Budget", "Mínimo diário": "Daily minimum", "Tocar com som": "Play with sound",
  "Gasto": "Spend", "Alcance": "Reach", "Frequência": "Frequency", "Ticket médio (AOV)": "Average order value (AOV)", "Custo por compra (CPA)": "Cost per purchase (CPA)", "Valor das compras": "Purchase value", "Breakeven": "Breakeven", "Meta": "Goal", "AOV modelo": "Model AOV", "CPA breakeven / alvo": "CPA breakeven / target", "CAC LTV": "CAC LTV", "Alvo": "Target", "Meta de volume": "Volume goal", "Definição": "Definition", "Cliques (todos)": "Clicks (all)", "CTR (todos)": "CTR (all)", "CPC (todos)": "CPC (all)", "CTR único (link)": "Unique link CTR", "Cliques únicos no link": "Unique link clicks", "Cliques de saída": "Outbound clicks", "CTR de saída": "Outbound CTR", "Engajamento": "Engagement", "Reações": "Reactions", "Comentários": "Comments", "Salvamentos": "Saves", "Compartilhamentos": "Shares", "Visualizações": "Views", "ROAS do site": "Website ROAS", "Custo por mil alcançados": "Cost per 1,000 reached",
  "Sem leitura pelo Meta": "No reading from Meta", "Aguardando a primeira leitura": "Waiting for the first reading", "Lendo a estrutura do período...": "Reading the period structure...", "Lendo os anúncios do período...": "Reading the period's ads...", "Tentar de novo": "Try again",
  // other screens
  "Configurações (decisões que você ainda vai confirmar)": "Settings (decisions you still have to confirm)", "Voltar aos padrões": "Back to defaults", "Calculadora de breakeven": "Breakeven calculator", "Pacing do mês": "Monthly pacing", "Histórico das metas": "Goal history",
  "Rodada de sincronização": "Sync round", "Rodar agora": "Run now", "parada": "idle", "nenhuma ainda": "none yet", "Conferir o acesso de novo": "Check access again", "Importar CSV": "Import CSV", "Ler agora": "Read now", "Baixar mídia desta conta": "Download this account's media",
  "Nova conversa": "New chat", "Enviar": "Send", "Parar": "Stop", "Análise mais profunda": "Deeper analysis", "Gerar insights": "Generate insights", "Útil": "Useful", "Não útil": "Not useful", "Virar Chart Note": "Turn into a Chart Note", "Ver dados": "See data", "O que mudou": "What changed", "Causa provável": "Likely cause", "Risco": "Risk", "Próxima ação": "Next action",
  "Resolver": "Resolve", "Silenciar...": "Mute...", "Crítico": "Critical", "Info": "Info", "Novo lote": "New lot", "Salvar": "Save", "Cancelar": "Cancel", "Fechar": "Close", "Editar": "Edit", "Apagar": "Delete",
};
const EN_RX = [
  [/^(\d[\d.,]*) de (\d[\d.,]*) anúncios com URL, cobrindo (.+) do gasto do período\.$/, "$1 of $2 ads with a URL, covering $3 of the period spend."],
  [/^Últimos (\d+) dias: (.+) a (.+)$/, "Last $1 days: $2 to $3"],
  [/^dias completos e finais no fuso da conta(.*)$/, "complete, final days in the account's time zone$1"],
  [/^Hoje \(parcial, atualizado às (.+) no fuso da conta\)$/, "Today (partial, updated at $1 in the account's time zone)"],
  [/^Hoje lido às (.+)$/, "Today read at $1"],
  [/^Série diária até (.+)$/, "Daily series through $1"],
  [/^Comparação: (.+)$/, "Comparison: $1"],
  [/^lido (.+) · fonte Meta via MCP$/, "read $1 · source Meta via MCP"],
  [/^(\d+) anúncio\(s\)$/, "$1 ad(s)"], [/^(\d+) ad set\(s\)$/, "$1 ad set(s)"],
  [/^Vencedor provado · (\d+)º$/, "Proven winner · #$1"],
  [/^antes (.+)$/, "before $1"],
  [/^(\d+) lidas$/, "$1 read"], [/^(\d+) sem leitura$/, "$1 without reading"], [/^(\d+) aguardando$/, "$1 waiting"],
  [/^Última leitura de hoje: (.+)$/, "Last read of today: $1"],
  [/^Dias completos até ontem \((.+), no fuso de cada conta\)\. O status usa a janela de 7 dias contra a meta de cada conta\.$/, "Complete days through yesterday ($1, in each account's time zone). The status uses the 7-day window against each account's goal."],
  [/^Filtrar por faixa \((\d+)\)$/, "Filter by range ($1)"],
  [/^Moeda (.+)$/, "Currency $1"], [/^Fuso (.+)$/, "Time zone $1"], [/^Nome no Meta: (.+)$/, "Meta name: $1"],
];
// phrases swapped inside longer interface strings (goal summaries, today cells)
const EN_PHRASES = [[" compras · CPA", " purchases · CPA"], ["meta ROAS", "goal ROAS"], ["custo/compra", "cost/purchase"], ["leads/semana", "leads/week"], ["/semana", "/week"], ["/mês", "/month"], ["(período a confirmar)", "(period to be confirmed)"], [" leads · CPL", " leads · CPL"], ["CPA alvo", "target CPA"], ["CPL alvo", "target CPL"], [" a ", " to "]];
const I18N = (NS.I18N = { lang: "pt" });
const SKIP_SEL = 'script,style,textarea,code,pre,[translate="no"],.md,.msg,.copy-box';
const trStr = (s) => {
  const k = s.trim();
  if (!k) return null;
  const e = EN[k];
  if (e !== undefined) return s.replace(k, e);
  for (const [rx, rep] of EN_RX) if (rx.test(k)) return s.replace(k, k.replace(rx, rep));
  if (/compras · CPA|meta ROAS|custo\/compra|\/semana|\/mês|período a confirmar|CPA alvo|CPL alvo/.test(k)) { let o = s; for (const [a, b] of EN_PHRASES) o = o.split(a).join(b); return o; }
  return null;
};
const trAttrs = (el) => {
  for (const a of ["placeholder", "title", "aria-label"]) {
    const v = el.getAttribute && el.getAttribute(a);
    if (v) { const t = trStr(v); if (t !== null && t !== v) el.setAttribute(a, t); }
  }
};
function trTree(root) {
  if (I18N.lang !== "en" || !root) return;
  if (root.nodeType === 3) { const p = root.parentElement; if (p && !p.closest(SKIP_SEL)) { const t = trStr(root.nodeValue); if (t !== null && t !== root.nodeValue) root.nodeValue = t; } return; }
  if (root.nodeType !== 1 || root.closest(SKIP_SEL)) return;
  trAttrs(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeType === 1 && n.matches(SKIP_SEL) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  let n;
  while ((n = w.nextNode())) {
    if (n.nodeType === 1) { trAttrs(n); continue; }
    const t = trStr(n.nodeValue);
    if (t !== null && t !== n.nodeValue) n.nodeValue = t;
  }
}
const i18nObs = new MutationObserver((muts) => {
  if (I18N.lang !== "en") return;
  for (const m of muts) {
    if (m.type === "characterData") trTree(m.target);
    else for (const n of m.addedNodes) trTree(n);
  }
});
NS.setLang = (lang, o = {}) => {
  I18N.lang = lang === "en" ? "en" : "pt";
  document.documentElement.lang = I18N.lang === "en" ? "en" : "pt-BR";
  NS.setLocale(I18N.lang === "en" ? "en-US" : "pt-BR");
  ST.ui.lang = I18N.lang;
  if (!o.boot) saveUi();
  const sel = $("#langSel");
  if (sel) sel.value = I18N.lang;
  if (!o.boot) { if (I18N.lang === "pt") location.reload(); else { trTree(document.body); route(); } }
};
i18nObs.observe(document.body, { childList: true, subtree: true, characterData: true });
$("#langSel").onchange = (e) => NS.setLang(e.target.value);
NS.setLang(ST.ui.lang || "pt", { boot: true });
if (I18N.lang === "en") trTree(document.body);
