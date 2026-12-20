/* Status rules (copied from the Muse dashboard rules the user approved). The status window is
   ALWAYS the last 7 complete days up to yesterday, in the account's own time zone. */

const STATUS_META = {
  red: { icon: "x", name: "Fora da meta" },
  yellow: { icon: "alert", name: "Atenção" },
  green: { icon: "check", name: "Dentro da meta" },
  gray: { icon: "minus", name: "Sem KPI ou sem leitura" },
};
const S = (cls, label, reason, rule) => ({ cls, label, reason, rule });

// Weekly goal for the 7-day window: per week as is, per month x 7/30. With a range the minimum decides.
const volumeGoal7 = (vol) => {
  if (!vol || !isNum(vol.min) || vol.min <= 0) return null;
  if (vol.period === "week") return { goal: vol.min, how: `${fmt.dec(vol.min, vol.min % 1 ? 2 : 0)} por semana` };
  if (vol.period === "month") {
    const g = (vol.min * 7) / 30;
    return { goal: g, how: `${fmt.dec(vol.min, 0)} por mês x 7/30 = ${fmt.dec(g, 2)} em 7 dias` };
  }
  return null; // period not confirmed: the volume goal does not decide anything
};

const ruleOf = (acc) => {
  const t = acc.targets || {};
  if (acc.type === "ecommerce") {
    if (isNum(t.cpaBreakeven) && isNum(t.cacLtv)) return "ecom_cpa_ltv";
    if (isNum(t.roasBreakeven)) return "ecom_roas";
    if (isNum(t.cpaTarget)) return "ecom_cpa";
    return "ecom_none";
  }
  if (isNum(t.cplTarget)) return "lead_cpl";
  if (volumeGoal7(t.volume)) return "lead_volume";
  return "lead_none";
};

// w = totals of the 7-day window (sumRows). Returns {cls,label,reason,rule}.
function statusFor(acc, w, ctx = {}) {
  if (ctx.unreadable) return S("gray", "Sem leitura", ctx.unreadable, "unreadable");
  if (!w) return S("gray", "Aguardando leitura", "Aguardando a primeira leitura da série diária", "waiting");
  const t = acc.targets || {};
  const rule = ruleOf(acc);
  const spend = w.spend || 0;
  const res = resultsOf(w, acc) || 0;
  const value = w.purchaseValue || 0;
  const cur = acc.currency || "USD";
  const m = (v) => fmt.money(v, cur);
  switch (rule) {
    case "ecom_cpa_ltv": {
      const cpa = res > 0 ? spend / res : null;
      if (res === 0) return spend >= t.cpaBreakeven ? S("red", "Fora da meta", "Sem compras nos últimos 7 dias", rule) : S("yellow", "Atenção", "Sem compras ainda em 7 dias", rule);
      if (cpa <= t.cpaBreakeven) return S("green", "Dentro da meta", `CPA ${m(cpa)} até o breakeven ${m(t.cpaBreakeven)}`, rule);
      if (cpa <= t.cacLtv) return S("yellow", "Dentro do LTV", `CPA ${m(cpa)} acima do breakeven ${m(t.cpaBreakeven)} e até o CAC LTV ${m(t.cacLtv)}`, rule);
      return S("red", "Fora da meta", `CPA ${m(cpa)} acima do CAC LTV ${m(t.cacLtv)}`, rule);
    }
    case "ecom_roas": {
      if (spend === 0) return S("gray", "Sem gasto", "Sem gasto nos últimos 7 dias", rule);
      const roas = spend > 0 ? value / spend : null;
      if (!isNum(roas)) return S("red", "Fora da meta", "Gasto sem ROAS calculável", rule);
      const be = t.roasBreakeven, tg = isNum(t.roasTarget) ? t.roasTarget : null;
      if (tg !== null) {
        if (roas >= tg) return S("green", "Dentro da meta", `ROAS ${fmt.ratio(roas)} na meta ${fmt.ratio(tg)} ou acima`, rule);
        if (roas >= be) return S("yellow", "Atenção", `ROAS ${fmt.ratio(roas)} entre o breakeven ${fmt.ratio(be)} e a meta ${fmt.ratio(tg)}`, rule);
        return S("red", "Fora da meta", `ROAS ${fmt.ratio(roas)} abaixo do breakeven ${fmt.ratio(be)}`, rule);
      }
      return roas >= be ? S("green", "Dentro da meta", `ROAS ${fmt.ratio(roas)} no breakeven ${fmt.ratio(be)} ou acima`, rule) : S("red", "Fora da meta", `ROAS ${fmt.ratio(roas)} abaixo do breakeven ${fmt.ratio(be)}`, rule);
    }
    case "ecom_cpa": {
      if (spend === 0) return S("gray", "Sem gasto", "Sem gasto nos últimos 7 dias", rule);
      if (res === 0) return S("red", "Fora da meta", "Sem compras nos últimos 7 dias", rule);
      const cpa = spend / res;
      if (cpa <= t.cpaTarget) return S("green", "Dentro da meta", `CPA ${m(cpa)} até o alvo ${m(t.cpaTarget)}`, rule);
      if (cpa <= t.cpaTarget * 1.25) return S("yellow", "CPA perto da meta", `CPA ${m(cpa)} até 1,25x o alvo ${m(t.cpaTarget)}`, rule);
      return S("red", "Fora da meta", `CPA ${m(cpa)} acima de 1,25x o alvo ${m(t.cpaTarget)}`, rule);
    }
    case "ecom_none":
      return { ...S("gray", "Sem meta", "Breakeven não definido - edite as metas da conta", rule), neutral: true };
    case "lead_cpl": {
      const tg = t.cplTarget;
      if (res === 0) {
        if (spend === 0) return S("gray", "Sem gasto", "Sem gasto nos últimos 7 dias", rule);
        return spend >= tg ? S("red", "Fora da meta", `Sem ${resLabel(acc, true)} nos últimos 7 dias`, rule) : S("yellow", "Atenção", `Sem ${resLabel(acc, true)} ainda em 7 dias`, rule);
      }
      const cpl = spend / res;
      if (cpl > tg * 1.25) return S("red", "Fora da meta", `CPL ${m(cpl)} acima de 1,25x o alvo ${m(tg)}`, rule);
      if (cpl > tg) return S("yellow", "Atenção", `CPL ${m(cpl)} acima do alvo ${m(tg)}, até 1,25x`, rule);
      const vg = volumeGoal7(t.volume);
      if (vg && res < vg.goal) return S("yellow", "Volume abaixo", `CPL ${m(cpl)} na meta, mas ${fmt.int(res)} ${resLabel(acc, true)} em 7 dias, abaixo de ${fmt.dec(vg.goal, vg.goal % 1 ? 2 : 0)} (${vg.how})`, rule);
      return S("green", "Dentro da meta", `CPL ${m(cpl)} até o alvo ${m(tg)}${vg ? ` e volume ok (${fmt.int(res)} em 7 dias)` : ""}`, rule);
    }
    case "lead_volume": {
      const vg = volumeGoal7(t.volume);
      if (res >= vg.goal) return S("green", "Dentro da meta", `${fmt.int(res)} ${resLabel(acc, true)} em 7 dias (meta ${vg.how})`, rule);
      if (res >= vg.goal * 0.7) return S("yellow", "Volume abaixo", `${fmt.int(res)} ${resLabel(acc, true)} em 7 dias, a partir de 70% da meta (${vg.how})`, rule);
      return S("red", "Volume abaixo", `${fmt.int(res)} ${resLabel(acc, true)} em 7 dias, abaixo de 70% da meta (${vg.how})`, rule);
    }
    default:
      return { ...S("gray", "Sem KPI", "Sem meta de CPL ou volume definida", rule), neutral: true };
  }
}

const resLabel = (acc, lower) => {
  const l = acc.type === "ecommerce" ? "Compras" : acc.resultEvent?.label || "Leads";
  return lower ? l.toLowerCase() : l;
};
const costLabel = (acc) => (acc.type === "ecommerce" ? "CPA" : acc.resultEvent?.costLabel || "CPL");

// Extra seals: they never change the main colour.
function badgesFor(acc, w, settings = {}) {
  const out = [];
  if (!w) return out;
  const t = acc.targets || {};
  const res = resultsOf(w, acc) || 0;
  const minRes = settings.smallSampleResults ?? 3;
  const tgt = acc.type === "ecommerce" ? t.cpaTarget ?? t.cpaBreakeven ?? t.cppTarget : t.cplTarget;
  if ((w.spend || 0) > 0 && (res < minRes || (isNum(tgt) && w.spend < tgt * (settings.smallSampleSpendX ?? 1))))
    out.push({ k: "small", label: "Amostra pequena", tip: `Menos de ${minRes} resultados em 7 dias ou gasto menor que ${settings.smallSampleSpendX ?? 1}x o alvo. Não muda a cor.` });
  if (acc.type === "ecommerce" && isNum(t.cppTarget) && res > 0 && w.spend / res > t.cppTarget)
    out.push({ k: "cpp", label: "Custo por compra acima do alvo", tip: `Custo por compra ${fmt.money(w.spend / res, acc.currency)} acima do alvo ${fmt.money(t.cppTarget, acc.currency)}. O status segue a regra do ROAS.` });
  return out;
}

// Winner / Watch / Cut for one ad (window 7 to 14 days). prospectingSpend = spend of the
// account's prospecting (or all) in the same window.
function adVerdict(acc, ad, prospectingSpend) {
  const t = acc.targets || {};
  const res = resultsOf(ad, acc) || 0;
  const spend = ad.spend || 0;
  if (spend <= 0) return null;
  const cost = res > 0 ? spend / res : null;
  const ceiling = acc.type === "ecommerce" ? t.cacLtv ?? t.cpaBreakeven ?? t.cpaTarget ?? t.cppTarget ?? null : t.cplTarget ?? null;
  const goal = acc.type === "ecommerce" ? t.cpaTarget ?? t.cpaBreakeven ?? t.cppTarget ?? null : t.cplTarget ?? null;
  const share = prospectingSpend > 0 ? spend / prospectingSpend : 0;
  if (isNum(goal) && spend >= goal * 2 && (cost === null || cost >= goal * 2)) return { k: "cut", label: "Cut", tip: `Custo ${cost ? fmt.money(cost, acc.currency) : "sem resultado"} 2x ou mais a meta (${fmt.money(goal, acc.currency)}) depois de gastar ${fmt.money(spend, acc.currency)}` };
  if (isNum(ceiling) && share >= 0.05 && cost !== null && cost <= ceiling) return { k: "win", label: "Winner", tip: `${fmt.pct(share * 100, 1)} do gasto e custo ${fmt.money(cost, acc.currency)} abaixo do teto ${fmt.money(ceiling, acc.currency)}` };
  if (share >= 0.02 || (isNum(goal) && spend >= goal)) return { k: "watch", label: "Watch", tip: "Gasto relevante, ainda sem veredito" };
  return null;
}

Object.assign(NS, { STATUS_META, statusFor, badgesFor, adVerdict, ruleOf, volumeGoal7, resLabel, costLabel });
