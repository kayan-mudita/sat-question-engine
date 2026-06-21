export default function Login({ searchParams }: { searchParams: { e?: string } }) {
  return (
    <div className="mx-auto max-w-sm mt-20">
      <div className="card p-6">
        <h1 className="text-lg font-semibold mb-1">Sign in</h1>
        <p className="text-sm text-gray-400 mb-4">Enter your access code.</p>
        <form action="/api/auth/login" method="post" className="space-y-3">
          <input name="code" className="input" placeholder="access code" autoFocus />
          {searchParams.e && <p className="text-bad text-xs">Invalid code.</p>}
          <button className="btn-primary w-full" type="submit">Continue</button>
        </form>
      </div>
    </div>
  );
}
