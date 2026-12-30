#!/bin/sh
# Schreibt beim Start des Containers die Einstellungen des Cockpits:
#   docker run -p 3000:80 -e URETOS_API_URL=http://<uretOS-Server>:8888/api/v1 uretos-cockpit
# Die Adresse ruft der Browser auf: Sie muss von dort erreichbar sein, nicht nur aus dem Container.
# Damit die Anmeldung gilt, müssen Shell, Cockpit und uretOS denselben Rechnernamen haben,
# und die Adresse des Cockpits muss bei uretOS in AUTH_ALLOWED_ORIGINS stehen.
set -eu
if [ -z "${URETOS_API_URL:-}" ]; then echo "URETOS_API_URL fehlt" >&2; exit 1; fi
case "$URETOS_API_URL" in *[!A-Za-z0-9._:/-]*) echo "URETOS_API_URL enthält unerlaubte Zeichen" >&2; exit 1 ;; esac
echo "window.URETOS_CONFIG = { apiUrl: '$URETOS_API_URL' }" > /usr/share/nginx/html/config.js
