# Daily logical backup of the Railway Postgres. pg_dump must be at least the server's major version (18).
FROM postgres:18-alpine
RUN apk add --no-cache aws-cli curl
COPY run.sh /run.sh
COPY backup.sh /backup.sh
CMD ["sh", "/backup.sh"]
