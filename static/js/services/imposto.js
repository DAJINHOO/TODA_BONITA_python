/* =========================================================
   IMPOSTO — por venda (não global)
   ========================================================= */
import { LS_ULTIMA_TAXA_IMPOSTO } from '../config.js';

// Só conveniência: última taxa usada, para pré-preencher a tela 5.
export function getUltimaTaxaImposto() {
  try {
    const v = parseFloat(localStorage.getItem(LS_ULTIMA_TAXA_IMPOSTO));
    return isNaN(v) ? 0 : Math.max(0, Math.min(100, v));
  } catch (e) { return 0; }
}

export function setUltimaTaxaImposto(v) {
  try { localStorage.setItem(LS_ULTIMA_TAXA_IMPOSTO, String(v)); } catch (e) {}
}

// Lê a taxa digitada AGORA pelo usuário na tela 5.
export function getTaxaImpostoDaVenda() {
  const el = document.getElementById('taxaImpostoVendaInput');
  if (!el) return 0;
  const v = parseFloat(el.value);
  if (isNaN(v) || v < 0) return 0;
  return Math.min(100, v);
}