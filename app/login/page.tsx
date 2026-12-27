export default async function Login({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const params = await searchParams;
  return (
    <div className="mx-auto max-w-sm mt-24">
      {/* Exam-cover box: double rule, serif title. */}
      <div className="border-2 border-line p-1">
        <div className="border border-line bg-panel p-8">
          <div className="font-display text-2xl"><span className="text-brass">§</span> Sign in</div>
          <p className="text-sm text-gray-400 mt-1 mb-5">Enter your access code to open the engine.</p>
          <form action="/api/auth/login" method="post" className="space-y-3">
            <input name="code" className="input" placeholder="access code" autoFocus />
            {params.e && <p className="text-bad text-xs">That code didn't work. Check it and try again.</p>}
            <button className="btn-primary w-full" type="submit">Continue</button>
          </form>
          <p className="mt-5 border-t border-line pt-4 text-xs text-gray-500">
            No code yet? <a href="/signup" className="text-brass hover:underline">Start a subscription</a>.
          </p>
        </div>
      </div>
    </div>
  );
}
