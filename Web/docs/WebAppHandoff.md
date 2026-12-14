# toDō Web app handoff

The Web handoff lets a native toDō app authenticate a browser without sending
passwords, TOTP secrets, or native access tokens through the browser URL.

## Browser contract

The native app opens:

```text
https://do.yourtodo.today/handoff?request=<opaque-request-id>&return_to=/
```

The request ID must be a high-entropy, URL-safe value. The Web page polls the
`todo-auth-handoff` Supabase Edge Function until the request is approved,
cancelled, or expires. When approved, the function returns a one-time exchange
code. Web exchanges that code for a Supabase session and redirects only to a
same-origin relative `return_to` path.

Native apps may also open the direct callback form when the backend has already
approved the request:

```text
https://do.yourtodo.today/handoff?code=<one-time-exchange-code>&return_to=/
```

The Web client removes query parameters from browser history before polling or
exchanging. It never stores the request ID, exchange code, password, TOTP
secret, or native access token in persistent browser storage.

## Edge Function contract

Function name: `todo-auth-handoff`

Authenticated native-app requests use JSON bodies:

```json
{ "action": "create", "return_to": "/" }
```

```json
{ "action": "approve", "request_id": "..." }
```

The `create` request must use the native app's authenticated Supabase access
token. It returns an opaque request ID and an expiry timestamp. The `approve`
request must use the same authenticated native session after any local
biometric/passkey confirmation. It returns no session tokens to the app.

Browser requests use JSON bodies:

```json
{ "action": "status", "request_id": "..." }
```

```json
{ "action": "exchange", "code": "..." }
```

```json
{ "action": "cancel", "request_id": "..." }
```

Status responses are one of:

```json
{ "status": "pending" }
{ "status": "approved", "exchange_code": "..." }
{ "status": "expired" }
{ "status": "cancelled" }
```

The exchange response should contain a one-time Supabase verification token
generated server-side with the Auth admin API:

```json
{ "token_hash": "..." }
```

Web consumes it with `supabase.auth.verifyOtp({ token_hash, type: "email" })`.
Returning access/refresh tokens is supported as a compatibility fallback by
the Web boundary, but the Edge Function should prefer `token_hash` so native
apps and browsers never exchange a refresh token directly.

The function must enforce one-time use, expiry, account binding, cancellation,
replay protection, and server-side authorization. It must never accept a
username or email as proof of account ownership.

The native app creates a request, opens the Web URL, and then approves the
request. Web polls `status` and exchanges the resulting one-time code. Native
apps must never put their Supabase access token in the URL.

## Web route states

- `waiting`: waiting for the native app to approve the request;
- `exchanging`: exchanging the one-time code for a Web session;
- `expired`: request exceeded the two-minute browser window;
- `cancelled`: user or app cancelled the request;
- `error`: backend or session exchange failed;
- `invalid`: no valid opaque request or code was supplied.

## Platform responsibilities

Apple and Android must authenticate the user natively, create or approve the
opaque request through the Edge Function, and open the HTTPS handoff URL from a
user action. They must preserve the canonical Supabase account UUID and never
put credentials or bearer tokens in the URL.
