/* =========================================================
   REPOSITÓRIO — estoque
   ========================================================= */
import { dbGet, dbPut, dbGetAll } from './indexeddb.js';
import { PRODUTOS } from '../config.js';

export const estoqueChave = (matId, tamIdx) => `${matId}_${tamIdx}`;

export async function getEstoque(matId, tamIdx) {
  const item = await dbGet('estoque', estoqueChave(matId, tamIdx));
  return item ? { kg: item.kg || 0, custo: item.custo || 0 } : { kg: 0, custo: 0 };
}

export async function setEstoque(matId, tamIdx, kg, custo) {
  const anterior = await dbGet('estoque', estoqueChave(matId, tamIdx));
  await dbPut('estoque', {
    chave: estoqueChave(matId, tamIdx),
    materialId: matId,
    tamanhoIdx: tamIdx,
    kg: Math.round(kg * 1000) / 1000,
    custo: Math.round((custo ?? (anterior ? anterior.custo : 0) ?? 0) * 100) / 100
  });
}

export async function ajustarEstoque(matId, tamIdx, deltaKg) {
  const atual = await getEstoque(matId, tamIdx);
  await setEstoque(matId, tamIdx, atual.kg + deltaKg, atual.custo);
}

export async function getAllEstoqueMap() {
  const all = await dbGetAll('estoque');
  const map = {};
  all.forEach(e => { map[e.chave] = { kg: e.kg || 0, custo: e.custo || 0 }; });
  return map;
}

export async function inicializarEstoque() {
  const map = await getAllEstoqueMap();
  for (const p of PRODUTOS) {
    for (let i = 0; i < 4; i++) {
      if (!(estoqueChave(p.id, i) in map)) {
        await setEstoque(p.id, i, 0, 0);
      }
    }
  }
}