import Link from "next/link";
export function Brand({ home = "/" }: { home?: string }) {
  return <Link className="brand" href={home}><img width="34" height="34" alt="" src="/icon.svg"/>Setwise</Link>;
}
export function SignOut() {
  return <form action="/api/auth/logout" method="post"><button className="plain">Sign out</button></form>;
}
export function Gate({ children, signed = false }: { children: React.ReactNode; signed?: boolean }) {
  return <div className="gate"><header className="wrap bar"><Brand/>{signed ? <SignOut/> : <Link href="/">Back to home</Link>}</header>
    <main className="wrap gate-body">{children}</main></div>;
}
