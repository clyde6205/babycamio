export const SITE: string;
export interface RouteMeta { path: string; title: string; description: string }
export const ROUTES: RouteMeta[];
export function routeShell(shell: string, route: RouteMeta): string;
export const SHARE_META: { title: string; description: string };
export function shareShell(shell: string): string;
