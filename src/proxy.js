import { NextResponse } from 'next/server'

export function proxy(request) {
  const hasSessionCookie = request.cookies.has('ab_session')
  const isLoginPage = request.nextUrl.pathname === '/login'
  const isProtectedPage = /^\/(dashboard|monitoring|discrepancy|master|users)(\/|$)/.test(request.nextUrl.pathname)

  if (isProtectedPage && !hasSessionCookie) {
    return NextResponse.redirect(new URL('/login', request.url))
  }
  if (isLoginPage && hasSessionCookie) {
    return NextResponse.redirect(new URL('/dashboard', request.url))
  }
  return NextResponse.next()
}

export const config = {
  matcher: [
    '/login',
    '/dashboard/:path*',
    '/monitoring/:path*',
    '/discrepancy/:path*',
    '/master/:path*',
    '/users/:path*',
  ],
}
