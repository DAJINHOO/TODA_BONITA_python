/* =========================================================
   REPOSITÓRIO — vendas
   ========================================================= */
import { dbGetAll } from './indexeddb.js';

export async function getVendas() {
  const todas = await dbGetAll('vendas');
  return todas.sort((a, b) => b.data - a.data);
}

export function filtrarPorPeriodo(vendas, periodo) {
  if (periodo === 'tudo') return vendas;
  const agora = Date.now();
  const dia = 86400000;
  if (periodo === 'hoje') {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    return vendas.filter(v => v.data >= d.getTime());
  }
  if (periodo === 'semana') return vendas.filter(v => v.data >= agora - 7 * dia);
  if (periodo === 'mes')    return vendas.filter(v => v.data >= agora - 30 * dia);
  return vendas;
}