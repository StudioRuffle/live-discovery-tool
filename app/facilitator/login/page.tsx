import { ArrowIcon } from "@/components/discovery/arrow-icon";
import { login } from "./actions";
import { SubmitButton } from "@/components/submit-button";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next = "/facilitator", error } = await searchParams;

  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8 text-white">
      <form
        action={login}
        className="panel-glass flex w-full max-w-sm flex-col gap-5 rounded-[28px] p-8"
      >
        <h1 className="headline text-2xl">Facilitator sign-in</h1>
        <input type="hidden" name="next" value={next} />
        <input
          type="password"
          name="pin"
          placeholder="PIN"
          autoFocus
          required
          inputMode="numeric"
          className="glass-field rounded-xl px-4 py-3 text-lg text-white placeholder:text-white/40 outline-none"
        />
        {error && <p className="text-sm text-brand">Incorrect PIN.</p>}
        <SubmitButton
          className="group rounded-xl glass-btn px-4 py-3 text-lg font-medium"
        ><span className="inline-flex items-center gap-3">Enter<ArrowIcon direction="right" /></span></SubmitButton>
      </form>
    </main>
  );
}
