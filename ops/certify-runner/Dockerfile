# Temporary hosted-certification runner for the Railway TEST environment. Not part of the application runtime:
# the `web` service never uses this file, and the runner service is deleted after certification.
# It carries Node.js, Playwright and Chromium (the official Playwright image, pinned to the version the suite is written against),
# plus only the scripts the certification needs. No ports are exposed and nothing is scheduled.
FROM mcr.microsoft.com/playwright:v1.63.0-noble
WORKDIR /app
RUN npm init -y >/dev/null 2>&1 && npm pkg set type=module && npm install --no-audit --no-fund --ignore-scripts pg@8.13.1 playwright@1.63.0
COPY lib ./lib
COPY scripts/certify-hosted.mjs scripts/verify-railway-release.mjs scripts/failure-injection.mjs ./scripts/
COPY tests/e2e/club-browser.mjs tests/e2e/member-session-browser.mjs tests/e2e/backoffice-browser.mjs tests/e2e/backoffice-stale-responses.mjs ./tests/e2e/
COPY ops/certify-runner/entrypoint.mjs ./ops/certify-runner/entrypoint.mjs
USER pwuser
CMD ["node", "ops/certify-runner/entrypoint.mjs"]
