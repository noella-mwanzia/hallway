import AuthForm from '../auth-form';

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <section className="auth">
      <h1>Create your account</h1>
      <p className="muted">
        You get your own workspace. Only test sites you own or are allowed to test.
      </p>
      <AuthForm mode="signup" {...(next ? { next } : {})} />
    </section>
  );
}
