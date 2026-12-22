"""
Modelos SQLAlchemy — suporte a multi-lojas.
"""
from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()


class Loja(db.Model):
    __tablename__ = 'lojas'
    id    = db.Column(db.Integer, primary_key=True)
    nome  = db.Column(db.String(100), nullable=False)
    ativo = db.Column(db.Boolean, nullable=False, default=True)

    def to_dict(self):
        return {'id': self.id, 'nome': self.nome, 'ativo': self.ativo}


class Produto(db.Model):
    __tablename__ = 'produtos'
    id           = db.Column(db.Integer, primary_key=True)
    nome         = db.Column(db.String(100), nullable=False)
    emoji        = db.Column(db.String(16))
    comprimentos = db.Column(db.JSON, nullable=False)

    def to_dict(self):
        return {'id': self.id, 'nome': self.nome,
                'emoji': self.emoji, 'comprimentos': self.comprimentos}


class Estoque(db.Model):
    """Chave composta 'lojaId_matId_tamIdx' — ex: '1_3_1'."""
    __tablename__ = 'estoque'
    chave       = db.Column(db.String(30), primary_key=True)
    loja_id     = db.Column(db.Integer, db.ForeignKey('lojas.id'), nullable=False, default=1, index=True)
    material_id = db.Column(db.Integer, nullable=False)
    tamanho_idx = db.Column(db.Integer, nullable=False)
    kg          = db.Column(db.Float, nullable=False, default=0)
    custo       = db.Column(db.Float, nullable=False, default=0)

    def to_dict(self):
        return {
            'chave': self.chave,
            'lojaId': self.loja_id,
            'materialId': self.material_id,
            'tamanhoIdx': self.tamanho_idx,
            'kg': self.kg,
            'custo': self.custo,
        }


class Venda(db.Model):
    """id é UUID (string) gerado no cliente — nunca auto-increment."""
    __tablename__ = 'vendas'
    id                         = db.Column(db.String(36), primary_key=True)
    data                       = db.Column(db.BigInteger, nullable=False, index=True)
    loja_id                    = db.Column(db.Integer, db.ForeignKey('lojas.id'), nullable=False, default=1, index=True)
    vendedor                   = db.Column(db.String(80))
    material_id                = db.Column(db.Integer)
    material                   = db.Column(db.String(100))
    tamanho_idx                = db.Column(db.Integer)
    tamanho                    = db.Column(db.String(30))
    comprimento                = db.Column(db.Integer)
    gramas                     = db.Column(db.Float)
    kg                         = db.Column(db.Float)
    custo_kg                   = db.Column(db.Float)
    custo_total                = db.Column(db.Float)
    metodo_pagamento           = db.Column(db.String(20))
    metodo_pagamento_nome      = db.Column(db.String(50))
    metodo_pagamento_descricao = db.Column(db.String(200))
    taxa_percentual            = db.Column(db.Float)
    composicao                 = db.Column(db.JSON)
    taxa_imposto_percentual    = db.Column(db.Float)
    imposto_valor              = db.Column(db.Float)
    valor_bruto                = db.Column(db.Float)
    taxa_valor                 = db.Column(db.Float)
    valor_liquido              = db.Column(db.Float)
    lucro                      = db.Column(db.Float)

    def to_dict(self):
        return {
            'id': self.id, 'data': self.data,
            'lojaId': self.loja_id, 'vendedor': self.vendedor,
            'materialId': self.material_id, 'material': self.material,
            'tamanhoIdx': self.tamanho_idx, 'tamanho': self.tamanho,
            'comprimento': self.comprimento, 'gramas': self.gramas, 'kg': self.kg,
            'custoKg': self.custo_kg, 'custoTotal': self.custo_total,
            'metodoPagamento': self.metodo_pagamento,
            'metodoPagamentoNome': self.metodo_pagamento_nome,
            'metodoPagamentoDescricao': self.metodo_pagamento_descricao,
            'taxaPercentual': self.taxa_percentual, 'composicao': self.composicao,
            'taxaImpostoPercentual': self.taxa_imposto_percentual,
            'impostoValor': self.imposto_valor,
            'valorBruto': self.valor_bruto, 'taxaValor': self.taxa_valor,
            'valorLiquido': self.valor_liquido, 'lucro': self.lucro
        }


class Usuario(db.Model):
    __tablename__ = 'usuarios'
    id         = db.Column(db.Integer, primary_key=True)
    login      = db.Column(db.String(80), unique=True, nullable=False)
    senha_hash = db.Column(db.String(255), nullable=False)
    perfil     = db.Column(db.String(20), nullable=False)
    ativo      = db.Column(db.Boolean, nullable=False, default=True)
    loja_id    = db.Column(db.Integer, db.ForeignKey('lojas.id'), nullable=False, default=1)


class SessaoLogin(db.Model):
    __tablename__ = 'sessoes_login'
    token      = db.Column(db.String(64), primary_key=True)
    usuario_id = db.Column(db.Integer, db.ForeignKey('usuarios.id'), nullable=False)
    expira     = db.Column(db.BigInteger, nullable=False)