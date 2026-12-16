/* Help: glossary generated from the metric registry, status rules, colours and how updating works. */
view("help", {
  title: "Help",
  ctrls: [],
  render(el) {
    const thr = ST.settings.thresholdPct;
    const dirTxt = { up: "maior é melhor", down: "menor é melhor", neutral: "neutra (sem cor)" };
    const keys = Object.keys(M);
    setHTML(el, h`
      <nav class="row scroll" aria-label="Seções da ajuda"><a class="btn sm ghost" href="#help" data-jump="hp-status">Status</a><a class="btn sm ghost" href="#help" data-jump="hp-cores">Cores</a><a class="btn sm ghost" href="#help" data-jump="hp-upd">Atualização</a><a class="btn sm ghost" href="#help" data-jump="hp-glos">Glossário</a></nav>
      <section class="card" id="hp-status"><div class="ch"><h2>Como cada status é calculado</h2></div><div class="cb stack small">
        <p>A janela do status é sempre a dos <b>últimos 7 dias completos até ontem, no fuso da conta</b>. Ela não muda quando você escolhe outro período, para o alerta ser comparável entre contas. Conta que não dá para ler fica cinza "Sem leitura" com o motivo. Sem série diária ainda, fica cinza "Aguardando leitura".</p>
        <details class="how" open><summary>E-commerce com CPA breakeven e CAC LTV (ex.: MitchellBrands US)</summary><div><ul>
          <li>Sem compras e gasto maior ou igual ao CPA breakeven: vermelho "Sem compras nos últimos 7 dias".</li>
          <li>Sem compras e gasto abaixo do CPA breakeven (inclusive zero): amarelo "Sem compras ainda em 7 dias".</li>
          <li>CPA até o breakeven: verde. CPA acima do breakeven e até o CAC LTV: amarelo "Dentro do LTV". Acima do CAC LTV: vermelho.</li>
          <li>O ROAS breakeven aparece na meta e no gráfico, mas não decide o status dessa conta.</li></ul></div></details>
        <details class="how"><summary>E-commerce com breakeven de ROAS (ex.: Lone Pouches)</summary><div><ul>
          <li>Sem gasto: cinza "Sem gasto". Gasto sem ROAS calculável: vermelho.</li>
          <li>ROAS na meta ou acima: verde. Entre o breakeven e a meta: amarelo "Atenção". Abaixo do breakeven: vermelho.</li>
          <li>Sem meta de ROAS, o verde começa no próprio breakeven (sem faixa amarela).</li>
          <li>O custo por compra alvo não decide o status: ele vira o selo "Custo por compra acima do alvo".</li></ul></div></details>
        <details class="how"><summary>E-commerce só com CPA alvo, e sem meta</summary><div><ul>
          <li>Sem compras com gasto: vermelho. Sem gasto: "Sem gasto". CPA até o alvo: verde. Até 1,25x: amarelo "CPA perto da meta". Acima: vermelho.</li>
          <li>Sem meta (ex.: Fair &amp; White, MitchellBrandsCanada): cinza "Sem meta". Nunca usamos os números de outra conta.</li></ul></div></details>
        <details class="how"><summary>Lead gen com CPL alvo</summary><div><ul>
          <li>Zero resultados e gasto maior ou igual ao CPL alvo: vermelho. Zero resultados com gasto abaixo do alvo: amarelo. Zero resultados sem gasto: "Sem gasto".</li>
          <li>CPL acima de 1,25x o alvo: vermelho. Acima do alvo até 1,25x: amarelo "Atenção".</li>
          <li>CPL na meta, mas volume abaixo da meta de volume: amarelo "Volume abaixo". Senão, verde.</li>
          <li>Meta de volume: por semana vale como está; por mês vira meta da janela de 7 dias x 7/30 (a conta aparece no motivo). Com faixa (ex.: 2 a 3), o mínimo decide. Sem período confirmado, a meta de volume não decide nada e a conta mostra o aviso.</li></ul></div></details>
        <details class="how"><summary>Lead gen só com volume, e sem KPI</summary><div><ul>
          <li>Resultados na meta ou acima: verde. A partir de 70% da meta: amarelo "Volume abaixo". Abaixo de 70%: vermelho "Volume abaixo".</li>
          <li>Sem CPL e sem volume: cinza "Sem KPI".</li></ul></div></details>
        <details class="how"><summary>Selos extras (não mudam a cor)</summary><div><ul>
          <li><b>Amostra pequena:</b> menos de ${ST.settings.smallSampleResults} resultados em 7 dias ou gasto menor que ${ST.settings.smallSampleSpendX}x o alvo. Proposta inicial, ajustável.</li>
          <li><b>Winner / Watch / Cut</b> por anúncio: Winner = 5% ou mais do gasto do período e custo abaixo do teto (na Mitchell, o CAC LTV). Cut = custo 2x ou mais a meta depois de gastar 2x a meta. Watch = o resto com gasto relevante. Hook alto com CPA ruim não é vencedor.</li></ul></div></details>
      </div></section>
      <section class="card" id="hp-cores"><div class="ch"><h2>O que cada cor significa</h2></div><div class="cb grid g2 small">
        <div class="stack"><b>Status da conta</b>${["green", "yellow", "red", "gray"].map((k) => h`<span class="row">${pill({ cls: k, label: STATUS_META[k].name }, { noTitle: true })}<span>${{ green: "Dentro da meta.", yellow: "Atenção, volume abaixo ou dentro do LTV.", red: "Fora da meta.", gray: "Sem leitura, aguardando, sem KPI, sem meta ou sem gasto." }[k]}</span></span>`)}</div>
        <div class="stack"><b>Comparação de período</b><span class="row"><span class="dl good">${icon("up")}+5,0%</span> melhorou (cada métrica tem a sua direção)</span><span class="row"><span class="dl bad">${icon("up")}+5,0%</span> piorou (ex.: CPA subiu)</span><span class="row"><span class="dl flat">${icon("flat")}+1,0%</span> variação menor que ±${thr}% ou métrica neutra (gasto, impressões)</span></div>
      </div></section>
      <section class="card" id="hp-upd"><div class="ch"><h2>Como a atualização funciona</h2></div><div class="cb stack small">
        <p>O painel lê o Meta direto do seu navegador pelo conector "Facebook MCP - Meta Ads", com a sua conta e só com ferramentas de leitura. Ler não gasta o seu uso do Claude e não precisa de tarefa agendada.</p>
        <ul style="margin:0;padding-left:18px;display:grid;gap:4px">
          <li>Ao abrir, a tela mostra na hora a última leitura salva no seu espaço privado do painel, com o horário. Em segundo plano, só o que venceu é lido de novo, no máximo 3 leituras ao mesmo tempo.</li>
          <li>Hoje vence em ${ST.settings.todayStaleMin} minutos. A série diária de ${SERIES_DAYS} dias é relida uma vez por dia, quando o dia vira no fuso da conta. A árvore de campanhas de hoje vale 1 hora e a de períodos fechados, 24 horas.</li>
          <li>A data de negócio é sempre a do fuso da conta. Horários de leitura aparecem no horário de São Paulo.</li>
          <li>Se o Meta limitar as chamadas, o painel espera 60 segundos e tenta uma vez. Se falhar de novo, mantém a leitura anterior e marca o erro na conta. Erro numa conta nunca zera número nem derruba a tela.</li>
          <li>Atribuição: os números usam a configuração de atribuição de cada conta e de cada ad set, mostrada no drill-down.</li>
          <li>Comparação de período: o período anterior de mesma duração (padrão), o mesmo período do ano passado ou um período seu. Hoje é parcial e não é comparado com um dia fechado.</li>
        </ul></div></section>
      <section class="card" id="hp-ia"><div class="ch"><h2>A IA do painel</h2></div><div class="cb stack small">
        <p>Hive-Mind, AI Insights e a organização do Ad Builder usam o Claude. Cada pergunta, geração ou análise conta no limite de uso do Claude da sua conta (a tela Billing mostra quantas vezes foi usada). Ler o Meta não usa IA.</p>
        <ul style="margin:0;padding-left:18px;display:grid;gap:4px">
          <li>A IA só lê. As ferramentas que ela usa leem os números salvos do painel, o Meta (só leitura), o Watchdog e as Chart Notes. Nenhuma delas muda nada no Meta.</li>
          <li>No Hive-Mind, cada resposta mostra as consultas que a IA fez (clique em "Consultas feitas") e deve trazer o período exato, o fuso, a fonte e o horário da leitura.</li>
          <li>Nos cards de AI Insights, os números são desenhados pelo painel a partir das leituras, não copiados do texto da IA. A causa provável é sempre uma hipótese, separada do fato.</li>
          <li>As conversas e os insights ficam no seu espaço privado do painel.</li>
        </ul></div></section>
      <section class="card" id="hp-glos"><div class="ch"><h2>Glossário das métricas</h2><input class="inp" type="search" id="hp-q" placeholder="Buscar métrica" aria-label="Buscar métrica" style="max-width:260px"></div><div class="cb scroll"><table class="tbl"><thead><tr><th>Métrica</th><th class="lft">Fórmula</th><th class="lft">Fonte</th><th class="lft">Direção</th></tr></thead><tbody id="hp-body">
        ${keys.map((k) => h`<tr data-k="${(M[k].label + " " + M[k].pt).toLowerCase()}"><td class="lft"><b>${M[k].label}</b><div class="muted small">${M[k].pt}${M[k].adOnly ? " · só no nível de anúncio" : ""}</div></td><td class="lft small">${M[k].formula}</td><td class="lft small">${M[k].src ? M[k].src : "calculada"}</td><td class="lft small">${dirTxt[M[k].dir]}</td></tr>`)}
      </tbody></table></div></section>`);
    el.onclick = (e) => { const j = e.target.closest("[data-jump]"); if (j) { e.preventDefault(); document.getElementById(j.dataset.jump)?.scrollIntoView(); } };
    const q = $("#hp-q");
    q.oninput = () => { const v = q.value.trim().toLowerCase(); for (const tr of $$("#hp-body tr")) tr.hidden = !!v && !tr.dataset.k.includes(v); };
  },
});
