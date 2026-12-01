from django.apps import AppConfig


class CommerceConfig(AppConfig):
    name = "apps.commerce"
    label = "commerce"

    def ready(self) -> None:
        from apps.commerce.workspace import install_commerce_providers

        install_commerce_providers()
