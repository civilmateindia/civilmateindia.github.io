/**
 * CivilMate - Single Source of Truth for Cloud Client & Shared Utilities
 */
(function (global) {
    const CLOUD_CONFIG = {
        url: "https://qizuppfogzugazpvvaxg.supabase.co",
        anonKey: "sb_publishable_rWs1g0hoacGIjeorJCfNqw__B_ztAUG"
    };

    let cachedClient = null;

    function getCivilMateClient(authOptions) {
        if (cachedClient) return cachedClient;
        if (global.supabase && typeof global.supabase.createClient === 'function') {
            try {
                cachedClient = global.supabase.createClient(
                    CLOUD_CONFIG.url,
                    CLOUD_CONFIG.anonKey,
                    authOptions ? { auth: authOptions } : undefined
                );
            } catch (e) {
                console.error("Cloud client init notice:", e);
            }
        }
        return cachedClient;
    }

    function escapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    global.CIVILMATE_CLOUD_CONFIG = CLOUD_CONFIG;
    global.SUPABASE_CONFIG = CLOUD_CONFIG;
    global.getCivilMateClient = getCivilMateClient;
    global.civilmateEscapeHtml = escapeHtml;
})(window);
