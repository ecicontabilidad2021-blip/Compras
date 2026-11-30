// Sesión firmada (JWT en cookie httpOnly). Se usa también desde el middleware (edge).
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "compras_session";
const key = () => new TextEncoder().encode(process.env.AUTH_SECRET || "dev-secret-change-me-0123456789");

export async function signSession(userId: string): Promise<string> {
  return new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(key());
}

export async function verifySession(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}
