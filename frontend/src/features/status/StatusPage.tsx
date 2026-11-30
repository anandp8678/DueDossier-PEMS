import { useQuery } from "@tanstack/react-query";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

interface ReadyPayload {
  status: string;
}

async function fetchReadyStatus(): Promise<ReadyPayload> {
  const res = await fetch("/api/ready", { credentials: "same-origin" });
  const body = (await res.json()) as Partial<ReadyPayload>;
  return { status: typeof body.status === "string" ? body.status : `http_${res.status}` };
}

export function StatusPage() {
  const q = useQuery({ queryKey: ["ready"], queryFn: fetchReadyStatus, retry: false });
  const status = q.data?.status;

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">System status</h2>
      <p data-testid="status" className="text-muted">
        {q.isPending ? "Checking…" : q.isError ? "Backend unreachable" : `Backend: ${status}`}
      </p>
      {status === "migrations_pending" && (
        <Alert variant="warning">
          Database migrations are pending. Run <code>uv run python manage.py migrate</code> in{" "}
          <code>backend/</code> and restart the backend server.
        </Alert>
      )}
      {status === "database_unavailable" && (
        <Alert variant="error">
          PostgreSQL could not be reached. Check <code>POSTGRES_PASSWORD</code> and database
          settings.
        </Alert>
      )}
      <Button variant="secondary" onClick={() => q.refetch()}>
        Recheck
      </Button>
    </section>
  );
}
