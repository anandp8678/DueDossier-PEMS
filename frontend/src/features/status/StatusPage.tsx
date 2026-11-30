import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";

export function StatusPage() {
  const q = useQuery({ queryKey: ["ready"], queryFn: () => api<{ status: string }>("/ready") });
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">System status</h2>
      <p data-testid="status" className="text-muted">
        {q.isPending ? "Checking…" : q.isError ? "Backend unreachable" : `Backend: ${q.data.status}`}
      </p>
      <Button variant="secondary" onClick={() => q.refetch()}>Recheck</Button>
    </section>
  );
}
