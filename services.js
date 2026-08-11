/**
 * Database Services API layer
 * @module Services
 */

import { supabase } from './config.js';

export const StockService = {

    async fetchOrdens() {
        const { data, error } = await supabase
            .from('ordens_abastecimento')
            .select('*')
            .order('id', { ascending: false });

        if (error) {
            console.error("[Database Error] Falha ao buscar ordens:", error);
            return [];
        }

        return data || [];
    },

    async fetchProdutosExistentes() {
        try {
            const { data } = await supabase
                .from('ordens_abastecimento')
                .select('produto');

            return (data || []).map(o => String(o.produto).toUpperCase());

        } catch (e) {
            console.warn("[Database Warning] Não foi possível consultar duplicidades:", e);
            return [];
        }
    },

    async insertOrdens(itens) {
        const { data, error } = await supabase
            .from('ordens_abastecimento')
            .insert(itens);

        if (error) throw error;

        return data;
    },

    async updateOrdemStatus(id, payload) {
        const { error } = await supabase
            .from('ordens_abastecimento')
            .update(payload)
            .eq('id', id);

        if (error) throw error;
    },

    async markOrdensSolicitadas(ids) {
        const { error } = await supabase
            .from('ordens_abastecimento')
            .update({
                solicitado: true
            })
            .in('id', ids);

        if (error) throw error;
    },

    async getUserProfile(userId) {
        const { data } = await supabase
            .from('perfis')
            .select('cargo')
            .eq('id', userId)
            .single();

        return data ? data.cargo : 'supervisor';
    },
async excluirOrdemComAuditoria(ordemId, dadosAuditoria) {
    // Mapeamento correto com os nomes exatos das colunas do Supabase
    const payloadAuditoria = {
        ordem_id: dadosAuditoria.ordemId,
        produto: dadosAuditoria.produto,
        motivo_exclusao: dadosAuditoria.motivo, // Nome correto da coluna!
        autorizado_por: dadosAuditoria.autorizado_por,
        observacoes: dadosAuditoria.observacoes,
        excluido_por: dadosAuditoria.excluido_por
    };

    // 1. Grava no histórico de auditoria
    const { error: errorAudit } = await supabase
        .from('auditoria_exclusoes')
        .insert([payloadAuditoria]);

    if (errorAudit) {
        console.error("[Database Error] Erro ao gravar auditoria:", errorAudit);
        throw new Error("Erro na auditoria: " + errorAudit.message);
    }

    // 2. Apaga da tabela principal de ordens de abastecimento
    const { error: errorDelete } = await supabase
        .from('ordens_abastecimento')
        .delete()
        .eq('id', ordemId);

    if (errorDelete) {
        console.error("[Database Error] Erro ao deletar ordem:", errorDelete);
        throw new Error("Erro ao deletar ordem: " + errorDelete.message);
    }

    return true;
}

};