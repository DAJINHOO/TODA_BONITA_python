"""
Popula produtos + 28 estoques vazios (7 produtos × 4 tamanhos).
Equivalente ao inicializarEstoque() do frontend.
"""
from models import db, Produto, Estoque

PRODUTOS_SEED = [
    {'id': 1, 'nome': 'ASIÁTICOS ONDULADO',     'emoji': '💇',  'comprimentos': [45, 55, 65, 75]},
    {'id': 2, 'nome': 'ASIÁTICOS CACHEADO',     'emoji': '💇‍♀️', 'comprimentos': [45, 55, 65, 75]},
    {'id': 3, 'nome': 'VIETINAMITA',            'emoji': '💇‍♂️', 'comprimentos': [40, 50, 60, 70]},
    {'id': 4, 'nome': 'INDONÉSIA',              'emoji': '💇',  'comprimentos': [45, 55, 65, 75]},
    {'id': 5, 'nome': 'PERUANO',                'emoji': '💇',  'comprimentos': [45, 55, 65, 75]},
    {'id': 6, 'nome': 'BRASILEIRO',             'emoji': '💇',  'comprimentos': [45, 55, 65, 75]},
    {'id': 7, 'nome': 'VIETINAMITA SEMI LIMPO', 'emoji': '💇',  'comprimentos': [45, 55, 65, 75]},
]


def seed_inicial():
    """Só corre se a tabela produtos estiver vazia."""
    if Produto.query.count() > 0:
        return

    for p in PRODUTOS_SEED:
        db.session.add(Produto(
            id=p['id'], nome=p['nome'],
            emoji=p['emoji'], comprimentos=p['comprimentos']
        ))

    for p in PRODUTOS_SEED:
        for i in range(4):
            chave = f"{p['id']}_{i}"
            if not db.session.get(Estoque, chave):
                db.session.add(Estoque(
                    chave=chave, material_id=p['id'],
                    tamanho_idx=i, kg=0, custo=0
                ))

    db.session.commit()
    print(f'[seed] {len(PRODUTOS_SEED)} produtos e {len(PRODUTOS_SEED) * 4} estoques criados.')