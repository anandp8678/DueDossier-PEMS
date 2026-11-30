from django.urls import path, re_path

from apps.core.api import not_found_json
from apps.core.spa import spa_index
from config.api import api

urlpatterns = [
    path("api/", api.urls),
    re_path(r"^api/.*$", not_found_json),
    re_path(r"^(?!static/|assets/).*$", spa_index),  # SPA fallback (client-side routing)
]
