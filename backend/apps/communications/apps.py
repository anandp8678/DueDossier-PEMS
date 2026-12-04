from django.apps import AppConfig


class CommunicationsConfig(AppConfig):
    name = "apps.communications"
    label = "communications"

    def ready(self) -> None:
        from apps.communications.workspace import install_communications_providers

        install_communications_providers()
