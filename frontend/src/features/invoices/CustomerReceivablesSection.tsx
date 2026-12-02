import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PaymentFormModal } from "@/features/payments/PaymentFormModal";
import { useInvoices } from "@/features/receivables/useReceivables";
import { InvoiceFormModal } from "./InvoiceFormModal";
import { InvoiceRow } from "./InvoicesPage";
import { ReceivablesSummaryCards } from "./ReceivablesSummaryCards";

/** What one customer owes: totals, their invoices, and quick record buttons. */
export function CustomerReceivablesSection({ customerId }: { customerId: string }) {
  const invoices = useInvoices({ customerId });
  const [dialog, setDialog] = useState<"invoice" | "payment" | null>(null);

  return (
    <div className="space-y-4">
      <ReceivablesSummaryCards customerId={customerId} />
      <Card>
        <CardHeader
          title="Invoices"
          subtitle="What was billed and what is still owed."
          meta={
            <div className="flex gap-2">
              <Button type="button" variant="secondary" onClick={() => setDialog("payment")}>
                Record payment
              </Button>
              <Button type="button" onClick={() => setDialog("invoice")}>
                Record invoice
              </Button>
            </div>
          }
        />
        <CardBody>
          {invoices.data && invoices.data.items.length > 0 ? (
            <ul className="divide-y divide-slate-100">
              {invoices.data.items.map((inv) => (
                <InvoiceRow key={inv.id} invoice={inv} showCustomer={false} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">
              {invoices.isPending ? "Loading invoices…" : "No invoices recorded for this customer yet."}
            </p>
          )}
        </CardBody>
      </Card>
      <InvoiceFormModal
        open={dialog === "invoice"}
        onClose={() => setDialog(null)}
        fixedCustomerId={customerId}
      />
      <PaymentFormModal
        open={dialog === "payment"}
        onClose={() => setDialog(null)}
        fixedCustomerId={customerId}
      />
    </div>
  );
}
