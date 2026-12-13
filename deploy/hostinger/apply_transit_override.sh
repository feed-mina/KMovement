#!/usr/bin/env bash
# 도착 카드 열쇠 덧붙임 설정(g1-transit.override.yml)을 지금 돌고 있는 Spring 설정 묶음 끝에 붙여 Spring 만 다시 올린다.
# "Install Hostinger transit keys" 워크플로가 apply_now=true 일 때 서버에서 실행한다(ssh … 'bash -s' < 이 파일).
# 열쇠 값은 읽거나 찍지 않는다.
set -euo pipefail
cd /docker/kmovement-g1
test "$(hostname)" = srv1869569
T="$PWD/g1-transit.override.yml"
test -s "$T"
C=$(docker ps --filter label=com.docker.compose.project=kmovement-g1 --filter label=com.docker.compose.service=spring --format '{{.Names}}' | head -1)
test -n "$C"
L() { docker inspect "$C" --format "{{index .Config.Labels \"$1\"}}"; }
FILES=$(L com.docker.compose.project.config_files)
E=$(L com.docker.compose.project.environment_file)
P=$(L com.docker.compose.project)
echo "current files: $FILES"
if ! echo "$FILES" | tr ',' '\n' | grep -qx "$T"; then FILES="$FILES,$T"; fi
ARGS=$(echo "$FILES" | tr ',' '\n' | grep . | sed 's#^#-f #' | tr '\n' ' ')
EARGS=$(echo "$E" | tr ',' '\n' | grep . | sed 's#^#--env-file #' | tr '\n' ' ')
# shellcheck disable=SC2086
docker compose -p "$P" $EARGS $ARGS config --quiet
echo CONFIG_OK
# shellcheck disable=SC2086
docker compose -p "$P" $EARGS $ARGS up -d --no-deps spring
for _ in $(seq 1 30); do
  sleep 10
  C=$(docker ps --filter label=com.docker.compose.project=kmovement-g1 --filter label=com.docker.compose.service=spring --format '{{.Names}}' | head -1)
  S=$(docker inspect "$C" --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' 2>/dev/null || true)
  echo "spring: $S"
  if [ "$S" = healthy ]; then break; fi
done
test "$S" = healthy
docker inspect "$C" --format '{{index .Config.Labels "com.docker.compose.project.config_files"}}' | tr ',' '\n' | grep -qx "$T"
echo TRANSIT_OVERRIDE_APPLIED
