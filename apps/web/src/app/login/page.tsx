import AuthForm from '../auth-form';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <section>
      <h1>Sign in</h1>
      <AuthForm mode="login" {...(next ? { next } : {})} />
    </section>
  );
}
