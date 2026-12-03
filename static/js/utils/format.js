/* =========================================================
   FORMATAÇÃO — funções puras de exibição
   ========================================================= */
export const fmtKg = n => (Math.round(n * 1000) / 1000).toFixed(3).replace('.', ',');

export const fmtRS = n => new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
}).format(n);

export const num2 = n => Math.round((n || 0) * 100) / 100;

export const fmtDataHora = ts => new Date(ts).toLocaleString('pt-BR', {
  day: '2-digit', month: '2-digit', year: '2-digit',
  hour: '2-digit', minute: '2-digit'
});