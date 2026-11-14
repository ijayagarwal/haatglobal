#!/usr/bin/env node
/**
 * Deploy the web app to the AWS host (infra/aws/app-host.yaml).
 *
 *   node infra/aws/deploy-app.mjs [git-ref]        (default: HEAD)
 *
 * 1. `git archive` the commit (tracked files only: no .env files).
 * 2. Upload it to the deploy bucket.
 * 3. Through AWS Systems Manager (no SSH), the host unpacks it into
 *    /opt/haat/releases/<sha>, loads the app environment from Secrets Manager,
 *    runs `npm ci` + `next build`, points /opt/haat/current at it, restarts
 *    the service as the unprivileged `haat` user and waits for
 *    /api/v1/health. A failed build leaves the running release untouched.
 *
 * Needs the AWS CLI profile `haat`. Prints no secrets.
 */

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PROFILE = "haat";
const REGION = "eu-west-2";
const STACK = "haat-app-host";
const AWS = process.platform === "win32" ? "C:/Program Files/Amazon/AWSCLIV2/aws.exe" : "aws";

const ref = process.argv[2] ?? "HEAD";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const aws = (...args) =>
  execFileSync(AWS, [...args, "--profile", PROFILE, "--region", REGION, "--output", "json"], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    // The build log contains "▲" (Next.js); the AWS CLI on Windows crashes
    // printing it under the default code page.
    env: { ...process.env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" },
  });

const sha = git("rev-parse", "--short=12", ref);
const outputs = Object.fromEntries(
  JSON.parse(
    aws("cloudformation", "describe-stacks", "--stack-name", STACK, "--query", "Stacks[0].Outputs"),
  ).map((o) => [o.OutputKey, o.OutputValue]),
);
const bucket = outputs.DeployBucketName;
const instance = outputs.InstanceId;

console.log(`release ${sha} (${git("log", "-1", "--format=%s", sha)})`);
const dir = mkdtempSync(join(tmpdir(), "haat-deploy-"));
const archive = join(dir, `${sha}.tar.gz`);
try {
  git("archive", "--format=tar.gz", "-o", archive, sha);
  aws("s3", "cp", archive, `s3://${bucket}/releases/${sha}.tar.gz`, "--only-show-errors");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`uploaded to s3://${bucket}/releases/${sha}.tar.gz`);

// Runs as root on the host. Idempotent; keeps the last 3 releases.
const script = `
set -euo pipefail
exec > >(tee -a /var/log/haat-deploy.log) 2>&1
echo "=== deploy ${sha} $(date -u +%FT%TZ)"
REL=/opt/haat/releases/${sha}
rm -rf "$REL" && mkdir -p "$REL"
aws s3 cp "s3://${bucket}/releases/${sha}.tar.gz" /tmp/release.tar.gz --only-show-errors --region ${REGION}
tar -xzf /tmp/release.tar.gz -C "$REL" && rm -f /tmp/release.tar.gz
cd "$REL"
eval "$(/opt/haat/load-env.sh)"
export PATH=/usr/local/bin:$PATH HUSKY=0 NEXT_TELEMETRY_DISABLED=1
npm ci --no-audit --no-fund --loglevel=error
npm run build
chown -R haat:haat "$REL"
# Run the app as the unprivileged haat user (one-time unit/permission setup).
chown root:haat /opt/haat/load-env.sh /opt/haat/run.sh && chmod 750 /opt/haat/load-env.sh /opt/haat/run.sh
if ! grep -q '^User=haat' /etc/systemd/system/haat.service; then
  sed -i 's/^\\[Service\\]/[Service]\\nUser=haat\\nGroup=haat/' /etc/systemd/system/haat.service
  systemctl daemon-reload
fi
# GeoIP country database (DB-IP "IP to Country Lite", CC BY 4.0, credited on
# the privacy page) with a monthly refresh; lib/geo/ip-country.ts reads it.
# Idempotent: installs the refresh script + timer, downloads on first run.
install -d -o haat -g haat /opt/haat/geo
cat > /opt/haat/update-geoip.sh <<'GEO'
#!/bin/bash
set -euo pipefail
DEST=/opt/haat/geo/country.mmdb
for m in "$(date -u +%Y-%m)" "$(date -u -d '-1 month' +%Y-%m)"; do
  if curl -fsSL "https://download.db-ip.com/free/dbip-country-lite-$m.mmdb.gz" -o /tmp/geo.mmdb.gz; then
    gunzip -c /tmp/geo.mmdb.gz > /tmp/geo.mmdb
    if [ -s /tmp/geo.mmdb ]; then
      install -o haat -g haat -m 644 /tmp/geo.mmdb "$DEST.new" && mv -f "$DEST.new" "$DEST"
      rm -f /tmp/geo.mmdb.gz /tmp/geo.mmdb
      echo "geoip: installed $m"
      exit 0
    fi
  fi
done
echo "geoip: download failed; keeping the existing file"
exit 1
GEO
chmod 755 /opt/haat/update-geoip.sh
cat > /etc/systemd/system/haat-geoip.service <<'UNIT'
[Unit]
Description=Refresh the haat GeoIP country database
[Service]
Type=oneshot
ExecStart=/opt/haat/update-geoip.sh
UNIT
cat > /etc/systemd/system/haat-geoip.timer <<'UNIT'
[Unit]
Description=Monthly GeoIP refresh (DB-IP publishes on the 1st)
[Timer]
OnCalendar=*-*-03 04:00:00
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now haat-geoip.timer
[ -s /opt/haat/geo/country.mmdb ] || /opt/haat/update-geoip.sh || echo "geoip: continuing without it"
ln -sfn "$REL" /opt/haat/current
systemctl restart haat
for i in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:3000/api/v1/health > /tmp/health.json 2>/dev/null; then
    echo "health: $(cat /tmp/health.json)"; break
  fi
  sleep 2
  if [ "$i" = 60 ]; then echo "HEALTH CHECK FAILED"; journalctl -u haat -n 40 --no-pager; exit 1; fi
done
ls -1dt /opt/haat/releases/* | tail -n +4 | xargs -r rm -rf
echo "=== deployed ${sha}"
`;

const commandId = JSON.parse(
  aws(
    "ssm",
    "send-command",
    "--instance-ids",
    instance,
    "--document-name",
    "AWS-RunShellScript",
    "--timeout-seconds",
    "1800",
    "--parameters",
    JSON.stringify({ commands: [script], executionTimeout: ["1800"] }),
    "--query",
    "Command.CommandId",
  ),
);
console.log(`building on ${instance} (command ${commandId}); this takes a few minutes...`);

let status = "Pending";
let out = "";
const giveUpAt = Date.now() + 35 * 60_000; // the SSM command itself stops at 30 min
while (["Pending", "InProgress", "Delayed"].includes(status)) {
  if (Date.now() > giveUpAt) {
    status = "TimedOut";
    break;
  }
  await new Promise((r) => setTimeout(r, 15_000));
  try {
    const inv = JSON.parse(
      aws("ssm", "get-command-invocation", "--command-id", commandId, "--instance-id", instance),
    );
    status = inv.Status;
    out = `${inv.StandardOutputContent ?? ""}${inv.StandardErrorContent ? `\n[stderr]\n${inv.StandardErrorContent}` : ""}`;
  } catch {
    // The invocation can take a moment to register.
  }
}
console.log(out.split("\n").slice(-25).join("\n"));
console.log(
  status === "Success"
    ? `DEPLOYED ${sha}`
    : `DEPLOY ${status.toUpperCase()}: the previous release is still serving`,
);
process.exit(status === "Success" ? 0 : 1);
