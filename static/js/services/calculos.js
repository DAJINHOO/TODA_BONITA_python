/* =========================================================
   CÁLCULOS — funções puras, sem DOM, sem DB
   ========================================================= */
import { num2, fmtRS } from '../utils/format.js';

export function calcularTotais({ valorBruto, taxaMetodoPct, taxaImpostoPct, kg, custoKg }) {
  const taxaValor     = num2(valorBruto * (taxaMetodoPct / 100));
  const valorLiquido  = num2(valorBruto - taxaValor);
  const impostoValor  = num2(valorBruto * (taxaImpostoPct / 100));
  const custoTotal    = num2(kg * custoKg);
  const lucro         = num2(valorLiquido - impostoValor - custoTotal);
  return { taxaValor, valorLiquido, impostoValor, custoTotal, lucro };
}

/* ---- Composição por VALOR EM R$ (pagamento combinado) ---- */

// Soma dos valores em R$ de cada método.
export function somaComposicao(composicao) {
  return num2(
    Object.values(composicao || {}).reduce((a, b) => a + (Number(b) || 0), 0)
  );
}

// Taxa efetiva ponderada pelo valor em R$ de cada método.
// Ex.: R$ 47,50 (0%) + R$ 76,25 (0,5%) + R$ 76,25 (10%) sobre R$ 200,00 -> 4,00%
export function calcularTaxaComposta(composicao, metodos) {
  const total = somaComposicao(composicao);
  if (total <= 0) return 0;

  let taxaTotalEmReais = 0;
  for (const [id, valor] of Object.entries(composicao || {})) {
    const v = Number(valor) || 0;
    if (v <= 0) continue;
    const m = metodos.find(x => x.id === id);
    if (m && m.taxa != null) {
      taxaTotalEmReais += v * (m.taxa / 100);
    }
  }
  const taxaEfetiva = (taxaTotalEmReais / total) * 100;
  return Math.round(taxaEfetiva * 10000) / 10000; // 4 casas para precisão exata nos centavos
}

// Descrição legível. Ex.: "À Vista R$ 47,50 + Pix R$ 76,25 + Crédito R$ 76,25"
export function descricaoComposicao(composicao, metodos) {
  const partes = Object.entries(composicao || {})
    .filter(([_, valor]) => Number(valor) > 0)
    .map(([id, valor]) => {
      const m = metodos.find(x => x.id === id);
      return `${m?.nome ?? id} R$ ${fmtRS(Number(valor))}`;
    });
  return partes.length ? partes.join(' + ') : '—';
}
