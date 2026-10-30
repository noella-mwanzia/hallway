import AuthForm from '../auth-form';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <section className="auth">
      <h1>Welcome back</h1>
      <p className="muted">Sign in to see your runs.</p>
      <AuthForm mode="login" {...(next ? { next } : {})} />
    </section>
  );
}
