/* =========================================================
   BACKUP — exportar/restaurar via JSON
   ========================================================= */
import { socket } from '../socket.js';
import { dbGetAll, getDB } from '../db/indexeddb.js';
import { BACKUP_APP, BACKUP_VERSION, LS_BACKUP_KEY } from '../config.js';

export function atualizarStatusBackup() {
  const el = document.getElementById('backupStatus');
  if (!el) return;

  let ultimo = null;
  try { ultimo = localStorage.getItem(LS_BACKUP_KEY); } catch (e) {}

  if (!ultimo) {
    el.textContent = 'Nenhum backup realizado ainda. Recomendado fazer semanalmente.';
    el.className = 'bloco-backup-status alerta';
    return;
  }

  const ts = parseInt(ultimo);
  const dias = Math.floor((Date.now() - ts) / 86400000);
  const dataStr = new Date(ts).toLocaleDateString('pt-BR')
                + ' às '
                + new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  if (dias <= 7) {
    el.textContent = dias === 0
      ? `Último backup: hoje (${dataStr}).`
      : `Último backup: há ${dias} ${dias === 1 ? 'dia' : 'dias'} (${dataStr}).`;
    el.className = 'bloco-backup-status ok';
  } else {
    el.textContent = `⚠️ Último backup há ${dias} dias (${dataStr}). Recomendado fazer agora.`;
    el.className = 'bloco-backup-status alerta';
  }
}

export async function fazerBackup() {
  try {
    const [vendas, estoque] = await Promise.all([
      dbGetAll('vendas'),
      dbGetAll('estoque')
    ]);

    const backup = {
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      stats: { vendas: vendas.length, estoqueItens: estoque.length },
      data: { vendas, estoque }
    };

    const json = JSON.stringify(backup, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const agora = new Date();
    const dataStr = agora.toISOString().slice(0, 10);
    const horaStr = `${agora.getHours()}h${String(agora.getMinutes()).padStart(2, '0')}`;
    const nomeArquivo = `backup_toda_bonita_${dataStr}_${horaStr}.json`;

    const a = document.createElement('a');
    a.href = url;
    a.download = nomeArquivo;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    try { localStorage.setItem(LS_BACKUP_KEY, Date.now().toString()); } catch (e) {}
    atualizarStatusBackup();

        socket.emit('restaurar_backup', {
      vendas: backup.data.vendas,
      estoque: backup.data.estoque
    }, (res) => {
      if (res && res.ok) {
        alert(`✅ Backup restaurado e sincronizado com o servidor!\n\n` +
              `Vendas: ${qtdVendas}\nItens de estoque: ${qtdEstoque}\n\nRecarregando...`);
      } else {
        alert('⚠️ Backup restaurado LOCALMENTE, mas houve erro no servidor:\n'
            + (res?.mensagem || 'sem resposta'));
      }
      location.reload();
    });
  } catch (err) {
    console.error(err);
    alert('❌ Erro ao gerar backup:\n' + err.message);
  }
}

export function abrirRestauracao() {
  document.getElementById('inputRestaurar').click();
}

export async function restaurarBackup(input) {
  const arquivo = input.files && input.files[0];
  input.value = '';
  if (!arquivo) return;

  let backup;
  try {
    const texto = await arquivo.text();
    backup = JSON.parse(texto);
  } catch (err) {
    alert('❌ Arquivo inválido. Não foi possível ler como JSON.\n\n' + err.message);
    return;
  }

  if (!backup || typeof backup !== 'object') {
    alert('❌ Estrutura de backup inválida.');
    return;
  }
  if (backup.app !== BACKUP_APP) {
    alert('❌ Este arquivo não é um backup do sistema TODA BONITA.');
    return;
  }
  if (backup.version > BACKUP_VERSION) {
    alert('❌ Este backup foi gerado por uma versão mais nova do sistema.\nAtualize o sistema antes de restaurar.');
    return;
  }
  if (!backup.data || !Array.isArray(backup.data.vendas) || !Array.isArray(backup.data.estoque)) {
    alert('❌ Backup corrompido: dados de vendas ou estoque ausentes.');
    return;
  }

  const qtdVendas = backup.data.vendas.length;
  const qtdEstoque = backup.data.estoque.length;
  const dataBackup = backup.exportedAt
    ? new Date(backup.exportedAt).toLocaleString('pt-BR')
    : 'data desconhecida';

  const msg1 = `⚠️ RESTAURAR BACKUP\n\n` +
               `Data do backup: ${dataBackup}\n` +
               `Vendas: ${qtdVendas}\n` +
               `Itens de estoque: ${qtdEstoque}\n\n` +
               `Isso vai SUBSTITUIR todos os dados atuais.\n` +
               `Esta ação NÃO pode ser desfeita.\n\n` +
               `Deseja continuar?`;
  if (!confirm(msg1)) return;

  if (!confirm('Tem certeza absoluta? Os dados atuais serão APAGADOS.')) return;

  try {
    await substituirDados(backup.data.vendas, backup.data.estoque);
    alert(`✅ Backup restaurado com sucesso!\n\n` +
          `Vendas restauradas: ${qtdVendas}\n` +
          `Itens de estoque: ${qtdEstoque}\n\n` +
          `Recarregando o sistema...`);

    socket.emit('restaurar_backup', {
      vendas: backup.data.vendas,
      estoque: backup.data.estoque
    });


    location.reload();
  } catch (err) {
    console.error(err);
    alert('❌ Erro ao restaurar:\n' + err.message);
  }
}

async function substituirDados(vendas, estoque) {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['vendas', 'estoque'], 'readwrite');
    const storeVendas  = tx.objectStore('vendas');
    const storeEstoque = tx.objectStore('estoque');

    storeVendas.clear();
    storeEstoque.clear();

    vendas.forEach(v => storeVendas.put(v));
    estoque.forEach(e => storeEstoque.put(e));

    tx.oncomplete = () => resolve();
    tx.onerror    = () => reject(tx.error);
    tx.onabort    = () => reject(tx.error || new Error('Transação abortada'));
  });
}