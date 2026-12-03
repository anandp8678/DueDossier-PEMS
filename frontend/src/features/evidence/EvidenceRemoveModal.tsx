import { type FormEvent, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, TextInput } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { mutationErrors } from "@/features/receivables/shared";
import type { EvidenceItem } from "./api";
import { useRemoveEvidence } from "./useEvidence";

export function EvidenceRemoveModal({
  item,
  onClose,
}: {
  item: EvidenceItem;
  onClose: () => void;
}) {
  const remove = useRemoveEvidence(item.id);
  const [reason, setReason] = useState("");
  const [confirmWord, setConfirmWord] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const errors = mutationErrors(remove.error, localError, "Could not mark evidence removed.");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);
    if (!reason.trim()) {
      setLocalError("Enter why this item is being marked removed.");
      return;
    }
    if (confirmWord.trim().toUpperCase() !== "REMOVE") {
      setLocalError('Type "REMOVE" in the confirmation box to proceed.');
      return;
    }
    try {
      await remove.mutateAsync({ reason: reason.trim(), confirmRemoved: true });
      onClose();
    } catch {
      // Rendered through errors.general
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Mark evidence removed"
      subtitle={`${item.title} (${item.original_filename})`}
    >
      <Alert variant="warning" className="mb-4">
        <p className="font-semibold">Deleting evidence is intentionally hard</p>
        <p className="mt-1">
          To prevent accidental loss or disputes about missing documents, DueDossier marks this file
          as removed rather than erasing the stored bytes straight away, and permanently records your
          name, time, and reason in the Action Diary.
        </p>
      </Alert>

      {errors.general && (
        <Alert variant="error" className="mb-4">
          {errors.general}
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Field id="rem-reason" label="Reason for removal" error={errors.fields.reason} required>
          <TextInput
            id="rem-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={200}
            placeholder="Uploaded wrong page; replaced with correct scan"
          />
        </Field>
        <Field
          id="rem-confirm"
          label='Type "REMOVE" to confirm'
          hint={`SHA-256: ${item.short_sha256}`}
          required
        >
          <TextInput
            id="rem-confirm"
            value={confirmWord}
            onChange={(e) => setConfirmWord(e.target.value)}
            placeholder="REMOVE"
            autoComplete="off"
          />
        </Field>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>
            Keep file
          </Button>
          <Button
            type="submit"
            disabled={remove.isPending}
            className="bg-red-700 text-white hover:bg-red-800"
          >
            {remove.isPending ? "Recording removal…" : "Mark removed"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
