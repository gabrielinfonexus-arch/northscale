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
      <section class="card" id="hp-regras"><div class="ch"><h2>Regras de leitura e de cálculo</h2></div><div class="cb stack small">
        <ul style="margin:0;padding-left:18px;display:grid;gap:4px">
          <li><b>Dia encerrado só na versão final:</b> lido depois que o dia fecha no fuso da conta, mais ${ST.settings.finalLagHours} horas de consolidação. Antes disso, "Ontem" aparece como "aguardando versão final" e as janelas de 7, 14, 28... dias terminam no último dia final. Um retrato parcial nunca aparece como dia fechado. A série inteira é relida todo dia para pegar a atribuição atrasada.</li>
          <li><b>Hoje</b> é o único dia parcial: aparece como "Hoje (parcial, atualizado às HH:MM)" no fuso da conta e compara com ontem completo.</li>
          <li><b>Taxa de conversão:</b> compras / LPV x 100 no e-commerce e leads / LPV x 100 no lead gen. Sem LPV e com cliques no link, usa os cliques e mostra "(cliques)". Sem os dois, "-". Sempre a soma do numerador dividida pela soma do denominador no recorte, nunca média de taxas diárias. No lead gen, quando o campo lead vem vazio num agregado, usa o results do Meta e marca isso na definição.</li>
          <li><b>Amostra pequena:</b> taxa de conversão com menos de ${ST.settings.smallLpv} LPV ou de ${ST.settings.smallConv} conversões fica cinza com o selo; linha de URL ou de dia da semana com menos de ${ST.settings.smallSharePct}% do gasto ganha o selo. A linha nunca é escondida.</li>
          <li><b>Funil:</b> cliques no link, LPV, ATC, IC e compras (lead gen: cliques, LPV e leads). Sem impressões e sem ViewContent. Passo acima de 100% aparece sem trava, com o aviso: os eventos da Meta não formam um grupo fechado.</li>
          <li><b>CPC de link</b> = gasto / cliques no link, sempre calculado pelo painel (o cpc do Meta é por clique em geral). CTR de link = cliques no link / impressões x 100. CPM: o do Meta, ou gasto / impressões x 1000. ROAS: valor das compras omni / gasto (configurável em Targets).</li>
          <li><b>Vídeo:</b> hook, hold e retenção só no anúncio. O Meta não entrega views de 3 s por anúncio: o painel calcula gasto / custo por view de 3 s, que o Meta arredonda em centavos, e marca "(aprox.)".</li>
          <li><b>URLs de destino:</b> a URL de cada anúncio vem do criativo (link direto, asset feed, link_data, botão, carrossel, nessa ordem). A chave é domínio + caminho: sem www, sem nenhum parâmetro (UTMs, fbclid, macros) e sem a barra final; http e https somam juntos. Anúncio sem URL vai para "Sem URL de destino resolvida", sempre por último. Melhor página: pelo menos ${ST.settings.bestPageSharePct}% do gasto e ${ST.settings.bestPageMinConv} conversões, vence pelo KPI da conta.</li>
          <li><b>Dias da semana:</b> melhor e pior dia pelo CPA ou CPL, só entre dias com resultado e fora da amostra pequena, e só quando há pelo menos 2 dias assim com custos diferentes.</li>
          <li><b>Vencedor provado:</b> anúncio com pelo menos ${fmt.int(ST.settings.provenMinImpr)} impressões e ${ST.settings.provenMinConv} conversões no período, em ordem de gasto. Não há selo de perdedor até você definir o critério.</li>
          <li><b>Atribuição:</b> toda leitura envia a janela "default", que é a do próprio ad set; o Meta aplica essa janela a todas as métricas. A tela mostra a janela real dos ad sets e avisa quando ela é outra que a esperada.</li>
          <li><b>Conta grande:</b> a leitura pagina até o fim. Se o Meta der erro ordenando por gasto, o painel lê só objetos ativos (avisa "Leitura parcial") e, se ainda falhar, sem ordenação. O modo que funcionou fica guardado por conta.</li>
          <li><b>Conta somente leitura</b> (ex.: Kiaura): métricas iguais às outras, sem botão de adicionar anúncios; o painel recusa qualquer lote, construção ou publicação para ela.</li>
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
