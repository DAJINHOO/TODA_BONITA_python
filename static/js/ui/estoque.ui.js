/* =========================================================
   UI — aba Estoque
   ========================================================= */
import { socket } from '../socket.js';
import { state } from '../state.js';
import { PRODUTOS, SENHA_ADMIN } from '../config.js';
import { estoqueChave, getAllEstoqueMap, setEstoque } from '../db/estoque.repo.js';
import { fmtKg, fmtRS, num2 } from '../utils/format.js';

export function toggleEdicaoEstoque() {
  if (state.modoEdicaoEstoque) {
    state.modoEdicaoEstoque = false;
    document.getElementById('btnEditar').textContent = '🔒 Editar estoque';
    document.getElementById('btnSalvarEstoque').style.display = 'none';
    renderEstoque();
    return;
  }
  const senha = prompt('🔒 Digite a senha de administrador:');
  if (senha === null) return;
  if (senha !== SENHA_ADMIN) { alert('❌ Senha incorreta.'); return; }
  state.modoEdicaoEstoque = true;
  document.getElementById('btnEditar').textContent = '✖ Cancelar edição';
  document.getElementById('btnSalvarEstoque').style.display = 'inline-block';
  renderEstoque();
}

export async function renderEstoque() {
  const map = await getAllEstoqueMap();
  let totalGeralKg = 0;
  let totalGeralValor = 0;
  let linhas = '';

  for (const p of PRODUTOS) {
    let totalProdutoKg = 0;
    let totalProdutoValor = 0;
    let cels = '';

    for (let i = 0; i < 4; i++) {
      const item = map[estoqueChave(p.id, i)] || { kg: 0, custo: 0 };
      const kg = item.kg;
      const custo = item.custo;
      const valor = num2(kg * custo);
      totalProdutoKg += kg;
      totalProdutoValor += valor;
      const cm = p.comprimentos[i];

      if (state.modoEdicaoEstoque) {
        cels += `<td>
          <div class="cel-cm">${cm} cm</div>
          <input type="number" step="0.001" class="input-estoque"
                 data-mat="${p.id}" data-tam="${i}" data-tipo="kg"
                 value="${(Math.round(kg * 1000) / 1000).toFixed(3)}" placeholder="kg">
          <input type="number" step="0.01" class="input-custo"
                 data-mat="${p.id}" data-tam="${i}" data-tipo="custo"
                 value="${(Math.round(custo * 100) / 100).toFixed(2)}" placeholder="R$/kg">
        </td>`;
      } else {
        const cls = kg < 0 ? 'neg' : (kg > 0 ? 'pos' : 'zero');
        const clsVal = valor > 0 ? '' : 'zero';
        cels += `<td>
          <div class="cel-cm">${cm} cm</div>
          <div class="cel-kg ${cls}">${fmtKg(kg)} kg</div>
          <div class="cel-custo">R$ ${fmtRS(custo)}/kg</div>
          <div class="cel-valor ${clsVal}">R$ ${fmtRS(valor)}</div>
        </td>`;
      }
    }

    totalGeralKg += totalProdutoKg;
    totalGeralValor += totalProdutoValor;

    linhas += `<tr>
      <td class="cel-prod">${p.emoji} ${p.nome}</td>
      ${cels}
      <td class="cel-total-kg">${fmtKg(totalProdutoKg)} kg</td>
      <td class="cel-total-valor">R$ ${fmtRS(totalProdutoValor)}</td>
    </tr>`;
  }

  document.getElementById('totalEstoqueKg').textContent = fmtKg(totalGeralKg) + ' kg';
  document.getElementById('totalEstoqueValor').textContent = 'R$ ' + fmtRS(totalGeralValor);

  document.getElementById('estoqueConteudo').innerHTML = `
    <div class="tabela-wrapper">
      <table class="tabela-estoque">
        <thead>
          <tr>
            <th>Produto</th>
            <th>Tam 1</th>
            <th>Tam 2</th>
            <th>Tam 3</th>
            <th>Tam 4</th>
            <th>Total kg</th>
            <th>Valor de custo</th>
          </tr>
        </thead>
        <tbody>${linhas}</tbody>
      </table>
    </div>
  `;
}

export async function salvarEstoque() {
  const inputsKg = document.querySelectorAll('.input-estoque');
  const inputsCusto = document.querySelectorAll('.input-custo');

  const celulas = {};
  inputsKg.forEach(inp => {
    const k = `${inp.dataset.mat}_${inp.dataset.tam}`;
    if (!celulas[k]) celulas[k] = { mat: parseInt(inp.dataset.mat), tam: parseInt(inp.dataset.tam) };
    celulas[k].kg = parseFloat(inp.value) || 0;
  });
  inputsCusto.forEach(inp => {
    const k = `${inp.dataset.mat}_${inp.dataset.tam}`;
    if (!celulas[k]) celulas[k] = { mat: parseInt(inp.dataset.mat), tam: parseInt(inp.dataset.tam) };
    celulas[k].custo = parseFloat(inp.value) || 0;
  });

  for (const k in celulas) {
    const c = celulas[k];
    await setEstoque(c.mat, c.tam, c.kg || 0, c.custo || 0);
  }

  state.modoEdicaoEstoque = false;
  document.getElementById('btnEditar').textContent = '🔒 Editar estoque';
  document.getElementById('btnSalvarEstoque').style.display = 'none';
  await renderEstoque();
  const itens = Object.keys(celulas).map(k => ({
    chave: k,
    materialId: celulas[k].mat,
    tamanhoIdx: celulas[k].tam,
    kg: celulas[k].kg || 0,
    custo: celulas[k].custo || 0
  }));
  socket.emit('salvar_estoque', { itens });




  alert('✅ Estoque atualizado com sucesso!');
}