/**
 * ═══════════════════════════════════════════════════
 *  Desktop Manager Service (Backend)
 * ═══════════════════════════════════════════════════
 * 
 * Re-exports desktop control IPC handlers from electron/main/ipc/desktop-handlers.js.
 * Preserves backwards compatibility for any service importing desktop-manager.
 */

const { registerDesktopHandlers } = require('../main/ipc/desktop-handlers');

module.exports = { registerDesktopHandlers };
