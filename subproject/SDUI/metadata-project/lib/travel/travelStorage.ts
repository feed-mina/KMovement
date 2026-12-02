/** Travel data belongs to one account (or the guest), never to the browser as a whole.
 * The old shared keys are migrated once into their recorded owner's namespace.
 */
export const ACCOUNT_KEY = 'kride:travel-account';
const KEYS = ['kride:saved-pois', 'kride:saved-poi-details', 'kride:trips.v1', 'kride:active-trip'];
let account: string | null = null;
function previous(): string | null {
    try { return window.localStorage.getItem(ACCOUNT_KEY); } catch { return null; }
}
function scoped(key: string, owner: string): string { return `${key}:account:${encodeURIComponent(owner)}`; }
export function travelStorageKey(key: string): string {
    return account ? scoped(key, account) : previous() ? `${key}:guest` : key;
}
export function travelOwner(): string | null { return account; }
export function selectTravelOwner(next: string | null): void {
    if (typeof window === 'undefined') return;
    try {
        const local = window.localStorage;
        const old = previous();
        const legacyOwner = old ?? next;
        if (legacyOwner) {
            for (const key of KEYS) {
                const raw = local.getItem(key);
                if (raw === null) continue;
                const target = scoped(key, legacyOwner);
                if (local.getItem(target) === null) local.setItem(target, raw);
                else if (local.getItem(target) !== raw) local.setItem(target + ':legacy-backup', raw);
                local.removeItem(key);
            }
        }
        if (next && !old) local.setItem(scoped('kride:travel-import-pending', next), '1');
        if (account !== next && (old !== null || account !== null)) window.sessionStorage.removeItem('kride:saved-course-draft');
        if (next) local.setItem(ACCOUNT_KEY, next);
    } catch { /* blocked storage: never select a different owner's key */ }
    account = next;
}
export function needsLegacyImport(): boolean {
    try { return window.localStorage.getItem(travelStorageKey('kride:travel-import-pending')) === '1'; } catch { return false; }
}
export function finishLegacyImport(): void {
    try { window.localStorage.removeItem(travelStorageKey('kride:travel-import-pending')); } catch { /* noop */ }
}
export function resetTravelOwnerForTest(): void { account = null; }

export function notifyTravelState(): void {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('kride:travel-sync-state'));
}
