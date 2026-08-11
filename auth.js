/**
 * Authentication & Access Control Manager
 * @module Auth
 */

import { supabase } from './config.js';

export const AuthManager = {
    async login(email, password) {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw new Error("Acesso negado: Credenciais inválidas.");
        return data;
    },

    async logout() {
        try {
            await supabase.auth.signOut();
        } catch (e) {
            console.warn("Erro no logout:", e);
        }
        location.reload();
    },

    async checkSession() {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return null;

        const user = session.user;
        
        // 1. Tenta pegar o cargo direto do metadata  no Supabase Auth
        let cargo = user.user_metadata?.role;

        // 2. Se por acaso estiver vazio no metadata, define 'expedicaosp' como fallback seguro
        if (!cargo) {
            cargo = 'expedicaosp';
        }

        return {
            email: user.email,
            role: cargo.toLowerCase().trim()
        };
    }
};