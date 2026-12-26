# Daily logical backup of the Railway Postgres. pg_dump must be at least the server's major version (18).
FROM postgres:18-alpine
RUN apk add --no-cache aws-cli curl jq
COPY backup.sh alert.sh check.sh run.sh d1.sh /
CMD ["sh", "/backup.sh"]
