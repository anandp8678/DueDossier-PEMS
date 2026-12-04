import { useQuery } from "@tanstack/react-query";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";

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

  const dotClass = q.isPending
    ? "bg-slate-400"
    : status === "ready"
      ? "bg-emerald-500"
      : status === "migrations_pending"
        ? "bg-amber-500"
        : "bg-red-500";

  return (
    <Card className="mx-auto max-w-xl">
      <CardBody className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold tracking-tight text-ink">System status</h2>
          <span className="inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-white/80 px-3 py-1 text-xs font-medium text-ink">
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dotClass}`} />
            <span data-testid="status">
              {q.isPending
                ? "Checking…"
                : q.isError
                  ? "Backend unreachable"
                  : `Backend: ${status}`}
            </span>
          </span>
        </div>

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
      </CardBody>
    </Card>
  );
}
