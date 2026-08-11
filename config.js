/**
 * Configuration & Environment Setup
 * @module Config
 */

const SUPABASE_URL = "https://qukkfikdpshztnkhyvsz.supabase.co";
const SUPABASE_PUBLIC_KEY = "sb_publishable_zFY9mB_lHaHxYLqYwGwcDw_0TsMSizz";

// 1. Validação para garantir que o SDK via CDN carregou
if (!window.supabase) {
    console.error("[Fatal Error] O SDK do Supabase não foi carregado via CDN no index.html.");
}

// 2. Exporta a instância para que auth.js e services.js consigam importar { supabase }
export const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY);


window.supabaseClient = supabase;