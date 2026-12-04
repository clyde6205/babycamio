export const SITE: string;
export interface RouteMeta { path: string; title: string; description: string }
export const ROUTES: RouteMeta[];
export function routeShell(shell: string, route: RouteMeta): string;
