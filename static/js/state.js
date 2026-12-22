/* =========================================================
   ESTADO — compartilhado entre módulos (fonte em memória)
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
  // Dados sincronizados diretamente do servidor (SQLite)
  vendas: [],
  estoque: {},
  // Divisão de pagamento combinado (valores em R$ ou percentuais por id de método)
  composicao: { avista: 0, pix: 0, debito: 0, credito: 0 }
};