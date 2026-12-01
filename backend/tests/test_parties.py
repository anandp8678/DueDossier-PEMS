from contextlib import nullcontext
from types import SimpleNamespace
from uuid import uuid4

import pytest

from apps.core.context import ActorContext
from apps.core.domain.errors import Conflict, ValidationFailed
from apps.parties import ledger, services
from apps.parties.models import Customer


@pytest.fixture(autouse=True)
def _reset_party_providers():
    saved_guards = list(ledger._delete_guards)
    saved_summaries = list(ledger._summary_providers)
    ledger.clear_party_providers()
    yield
    ledger.clear_party_providers()
    for g in saved_guards:
        ledger.register_customer_delete_guard(g)
    for s in saved_summaries:
        ledger.register_customer_summary_provider(s)


def test_delete_customer_blocked_when_transactions_exist(monkeypatch):
    biz_id = uuid4()
    customer = Customer(id=uuid4(), business_id=biz_id, name="Narmada Distributors")
    actor = ActorContext(
        user_id=uuid4(),
        business_id=biz_id,
        actor_email="owner@test.in",
        role="owner",
    )

    class GuardWithTransactions:
        def customer_has_transactions(self, b_id, c_id) -> bool:
            return b_id == biz_id and c_id == customer.id

    ledger.register_customer_delete_guard(GuardWithTransactions())

    monkeypatch.setattr(services.transaction, "atomic", nullcontext)
    monkeypatch.setattr(
        services.Customer.objects,
        "select_for_update",
        lambda: SimpleNamespace(get=lambda **kw: customer),
    )

    with pytest.raises(Conflict, match="cannot be deleted"):
        services.delete_customer(actor, customer.id)


def test_contact_validation_rejects_bad_phone_and_email():
    with pytest.raises(ValidationFailed) as exc:
        services._validate_contact_fields(services.ContactInput(name="Ramesh", phone="12"))
    assert "phone" in exc.value.details["fields"]

    with pytest.raises(ValidationFailed) as exc2:
        services._validate_contact_fields(services.ContactInput(name="Ramesh", email="bad-email"))
    assert "email" in exc2.value.details["fields"]
