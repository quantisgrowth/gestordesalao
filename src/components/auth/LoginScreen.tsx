import { Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Navigate } from "@tanstack/react-router";
import { SignOutButton, useAuth } from "@/components/auth/AuthProvider";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { ForgotPassword } from "@/components/auth/ForgotPassword";
import { getSupabase, supabaseConfigured } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/brand/Logo";

export function LoginScreen({ admin = false }: { admin?: boolean }) {
  const auth = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setPending(true);
    try {
      const { error } = await getSupabase().auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error)
        setError(
          error.code === "invalid_credentials"
            ? "E-mail ou senha incorretos."
            : error.code === "email_not_confirmed"
              ? "Confirme seu e-mail antes de entrar."
              : "Não foi possível entrar. Verifique sua conexão e tente novamente.",
        );
    } catch {
      setError("Não foi possível conectar ao serviço de login.");
    } finally {
      setPending(false);
    }
  }
  if (auth.ready && auth.session && !auth.accessLoading && !auth.accessError)
    if (!admin || auth.isAdmin) return <Navigate to={admin ? "/admin" : "/app"} replace />;
  const denied =
    admin &&
    auth.ready &&
    auth.session &&
    !auth.accessLoading &&
    !auth.accessError &&
    !auth.isAdmin;
  return (
    <div className="grid min-h-screen md:grid-cols-2">
      <div className="hidden bg-hero p-12 text-hero-foreground md:flex md:flex-col md:justify-between">
        <Logo tone="light" />
        <h2 className="max-w-sm text-4xl font-bold leading-tight">
          {admin ? (
            <>
              Administração da{" "}
              <span className="text-hero-foreground underline decoration-sidebar-ring underline-offset-8">
                plataforma.
              </span>
            </>
          ) : (
            <>
              Seu negócio no{" "}
              <span className="text-hero-foreground underline decoration-sidebar-ring underline-offset-8">
                ritmo certo.
              </span>
            </>
          )}
        </h2>
        <p className="text-sm opacity-60">© Gestor de Salão</p>
      </div>
      <div className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <Link to="/" className="md:hidden">
            <Logo />
          </Link>
          <h1 className="mt-8 text-2xl font-semibold md:mt-0">
            {admin ? "Admin da plataforma" : "Entrar no salão"}
          </h1>
          <p className="mt-1 text-muted-foreground">
            {admin
              ? "Acesso exclusivo à administração do Gestor de Salão."
              : "Acesse o painel do seu estabelecimento."}
          </p>
          {!supabaseConfigured && (
            <p role="alert" className="mt-6 text-sm text-destructive">
              A conexão com o Supabase ainda não foi configurada.
            </p>
          )}
          {(error || auth.error) && (
            <p role="alert" className="mt-6 text-sm text-destructive">
              {error || auth.error}
            </p>
          )}
          {auth.accessError && (
            <div role="alert" className="mt-6 text-sm text-destructive">
              Não foi possível verificar suas permissões.{" "}
              <button onClick={auth.retryAccess} className="underline">
                Tentar novamente
              </button>
            </div>
          )}
          {denied ? (
            <div className="mt-6 space-y-4">
              <p role="alert">Esta conta não tem permissão de administrador da plataforma.</p>
              <Link to="/app" className="block underline">
                Ir para meu estabelecimento
              </Link>
              <SignOutButton />
            </div>
          ) : (
            <>
              <form className="mt-6 space-y-4" onSubmit={submit}>
                <div className="space-y-2">
                  <Label htmlFor="email">E-mail</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="voce@exemplo.com"
                    className="h-12"
                    autoComplete="username"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    disabled={pending || !supabaseConfigured}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="senha">Senha</Label>
                  <PasswordInput
                    id="senha"
                    placeholder="••••••••"
                    className="h-12"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    disabled={pending || !supabaseConfigured}
                  />
                </div>
                <Button
                  type="submit"
                  size="xl"
                  className="w-full"
                  disabled={pending || !supabaseConfigured || auth.accessLoading}
                >
                  {pending || auth.accessLoading ? "Entrando…" : "Entrar"}
                </Button>
              </form>
              <div className="mt-2 text-right">
                <ForgotPassword email={email} />
              </div>
            </>
          )}
          {!admin && (
            <Button asChild variant="link" className="mt-4 w-full">
              <Link to="/aplicativos">Ver as prévias dos aplicativos</Link>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
