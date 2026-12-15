/* =========================================================
   ESTADO — compartilhado entre módulos
   ========================================================= */
export const state = {
  materialSel: null,
  tamanhoSel: null,
  metodoPagamentoSel: null,
  abaAtual: 'vender',
  periodoAtual: 'hoje',
  vendedorAtual: 'todos',
  modoEdicaoEstoque: false,
  painelMinimizado: false,
  // Divisão de pagamento combinado (percentuais por id de método)
  composicao: { avista: 0, pix: 0, debito: 0, credito: 0 }
};