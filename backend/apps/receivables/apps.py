from django.apps import AppConfig


class ReceivablesConfig(AppConfig):
    name = "apps.receivables"
    label = "receivables"

    def ready(self) -> None:
        from apps.receivables.workspace import install_receivables_providers

        install_receivables_providers()
