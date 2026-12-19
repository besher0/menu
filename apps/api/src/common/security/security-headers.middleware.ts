import { NextFunction, Request, Response } from "express";

export function securityHeadersMiddleware(request: Request, response: Response, next: NextFunction) {
  if (request.headers.authorization || /^\/(?:auth|admin|dashboard)(?:\/|$)/i.test(request.path)) {
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  }
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.setHeader("Cross-Origin-Resource-Policy", "cross-origin");

  next();
}
