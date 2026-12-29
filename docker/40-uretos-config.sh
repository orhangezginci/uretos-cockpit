#!/bin/sh
# Schreibt beim Start des Containers die Einstellungen des Cockpits:
#   docker run -p 3000:80 -e URETOS_API_URL=http://<uretOS-Server>:8888/api/v1 -e URETOS_TENANT_ID=<Kunde> uretos-cockpit
# Die Adresse ruft der Browser auf: Sie muss von dort erreichbar sein, nicht nur aus dem Container.
set -eu
for name in URETOS_API_URL URETOS_TENANT_ID; do
  eval "value=\${$name:-}"
  if [ -z "$value" ]; then echo "$name fehlt" >&2; exit 1; fi
  case "$value" in *[!A-Za-z0-9._:/-]*) echo "$name enthält unerlaubte Zeichen" >&2; exit 1 ;; esac
done
echo "window.URETOS_CONFIG = { apiUrl: '$URETOS_API_URL', tenantId: '$URETOS_TENANT_ID' }" > /usr/share/nginx/html/config.js
