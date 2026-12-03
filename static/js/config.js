/* =========================================================
   CONFIGURAÇÃO — constantes globais
   ========================================================= */
export const PRODUTOS = [
  { id: 1, nome: 'ASIÁTICOS ONDULADO',      emoji: '💇',  comprimentos: [45, 55, 65, 75] },
  { id: 2, nome: 'ASIÁTICOS CACHEADO',      emoji: '💇‍♀️', comprimentos: [45, 55, 65, 75] },
  { id: 3, nome: 'VIETINAMITA',             emoji: '💇‍♂️', comprimentos: [40, 50, 60, 70] },
  { id: 4, nome: 'INDONÉSIA',               emoji: '💇',  comprimentos: [45, 55, 65, 75] },
  { id: 5, nome: 'PERUANO',                 emoji: '💇',  comprimentos: [45, 55, 65, 75] },
  { id: 6, nome: 'BRASILEIRO',              emoji: '💇',  comprimentos: [45, 55, 65, 75] },
  { id: 7, nome: 'VIETINAMITA SEMI LIMPO',  emoji: '💇',  comprimentos: [45, 55, 65, 75] }
];

export const TAMANHOS = ['TAMANHO 1', 'TAMANHO 2', 'TAMANHO 3', 'TAMANHO 4'];

export const METODOS_PAGAMENTO = [
  { id: 'avista',  nome: 'À Vista',  taxa: 0,   emoji: '💵', classe: 'zero'  },
  { id: 'pix',     nome: 'Pix',      taxa: 0.5, emoji: '📱', classe: 'baixa' },
  { id: 'debito',  nome: 'Débito',   taxa: 3,   emoji: '💳', classe: 'media' },
  { id: 'credito', nome: 'Crédito',  taxa: 10,  emoji: '💳', classe: 'alta'  },
  { id: 'combinado', nome: 'Combinado', taxa: null, emoji: '🔀', classe: 'media', ehCombinado: true }
];

export const SENHA_ADMIN = '291105';
export const DB_NAME = 'cabelos_db';
export const DB_VERSION = 1;

export const LS_MIN_KEY = 'painelVendasMinimizado';
export const LS_ULTIMA_TAXA_IMPOSTO = 'ultimaTaxaImpostoVenda';
export const LS_BACKUP_KEY = 'ultimoBackupData';

export const BACKUP_APP = 'toda-bonita-cabelos';
export const BACKUP_VERSION = 1;