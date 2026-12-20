/**
 * Headers for asking Spring "/api/auth/me" who is calling.
 * The web sends its login as a cookie; the Android app has no cookie and sends
 * `Authorization: Bearer …` instead. Spring accepts either (JwtAuthenticationFilter),
 * so both are passed on. Before this, the app's course and chat requests reached
 * these routes logged-out and were refused with 401.
 */
export function identityHeaders(request: { headers: { get(name: string): string | null } }): Record<string, string> {
    const headers: Record<string, string> = { cookie: request.headers.get('cookie') ?? '' };
    const authorization = request.headers.get('authorization');
    if (authorization && /^Bearer [A-Za-z0-9._~+/=-]{1,4096}$/.test(authorization)) headers.authorization = authorization;
    return headers;
}
