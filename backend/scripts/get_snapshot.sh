#!/usr/bin/env bash
# 편성 복사본(team_snapshot.db)을 비공개 보관본(초안 릴리스 data-snapshot)에서 받아 로컬에서 Supabase 없이 돌리기.
# 저장소 쓰기 권한 있는 팀원만 됨 (gh auth login 필요). U+ 편성이라 공개·재배포 금지 (명세 7절).
#   cd backend && bash scripts/get_snapshot.sh
#   그다음 backend/.env: MYMODE_DB_PATH=data/team_snapshot.db (ENGINE_DB_SCHEMA·TEAM_DB_URL 줄은 지우기)
set -euo pipefail
REPO=${REPO:-lgax-team2/LG-Telev-ZONE}
REL=$(gh api "repos/$REPO/releases?per_page=100" --jq '[.[] | select(.draft and .name=="data-snapshot")][0].id // empty')
[ -n "$REL" ] || { echo "보관본 없음 (권한 없거나 아직 배포 전)"; exit 1; }
ASSET=$(gh api "repos/$REPO/releases/$REL/assets" --jq '[.[] | select(.name=="team_snapshot.db.gz")][0].id // empty')
[ -n "$ASSET" ] || { echo "보관본 파일 없음"; exit 1; }
mkdir -p data
gh api -H "Accept: application/octet-stream" "repos/$REPO/releases/assets/$ASSET" > data/team_snapshot.db.gz
gunzip -f data/team_snapshot.db.gz
echo "받음: data/team_snapshot.db ($(du -h data/team_snapshot.db | cut -f1))"
