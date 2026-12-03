/* =========================================================
   CÁLCULOS — funções puras, sem DOM, sem DB
   ========================================================= */
import { num2 } from '../utils/format.js';

export function calcularTotais({ valorBruto, taxaMetodoPct, taxaImpostoPct, kg, custoKg }) {
  const taxaValor     = num2(valorBruto * (taxaMetodoPct / 100));
  const valorLiquido  = num2(valorBruto - taxaValor);
  const impostoValor  = num2(valorBruto * (taxaImpostoPct / 100));
  const custoTotal    = num2(kg * custoKg);
  const lucro         = num2(valorLiquido - impostoValor - custoTotal);
  return { taxaValor, valorLiquido, impostoValor, custoTotal, lucro };
}

/* ---- Composição (pagamento combinado) ---- */

// Taxa efetiva ponderada. Ex.: { pix: 50, credito: 50 } + taxas 0.5/10 → 5.25
export function calcularTaxaComposta(composicao, metodos) {
  let taxa = 0;
  for (const [id, pct] of Object.entries(composicao)) {
    const m = metodos.find(x => x.id === id);
    if (m && m.taxa != null) taxa += (Number(pct) / 100) * m.taxa;
  }
  return Math.round(taxa * 100) / 100;
}

// Soma dos percentuais (para validar = 100%).
export function somaComposicao(composicao) {
  return Math.round(
    Object.values(composicao).reduce((a, b) => a + (Number(b) || 0), 0) * 100
  ) / 100;
}

// Descrição legível. Ex.: "Pix 50% + Crédito 50%"
export function descricaoComposicao(composicao, metodos) {
  const partes = Object.entries(composicao)
    .filter(([_, pct]) => Number(pct) > 0)
    .map(([id, pct]) => {
      const m = metodos.find(x => x.id === id);
      return `${m?.nome ?? id} ${pct}%`;
    });
  return partes.length ? partes.join(' + ') : '—';
}