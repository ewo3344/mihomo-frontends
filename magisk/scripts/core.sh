#!/system/bin/sh
# 内核下载 / 信息 / 更新 / 回滚，实现在 mihomo-webd（webd/core.go）。
#   core.sh check | download [force] | update [force] | info | rollback | settings REPO TAG MIRROR（空值用 - 占位）| get_settings
. "${0%/*}/common.sh"
if [ "${1:-}" = update ]; then
  shift
  out=$("$MODDIR/bin/mihomo-webd" core -data "$DATA" download "$@") || { printf '%s\n' "$out"; exit 1; }
  printf '%s\n' "$out"
  case "$out" in
    *'"ok":true'*'"unchanged":true'*) exit 0 ;;
    *'"ok":true'*)
      if sh "$SCRIPTS/mihomo.sh" status 2>/dev/null | grep -q '"running":true'; then
        sh "$SCRIPTS/mihomo.sh" restart >/dev/null 2>&1 || exit 1
      fi
      exit 0 ;;
    *) exit 1 ;;
  esac
fi
exec "$MODDIR/bin/mihomo-webd" core -data "$DATA" "$@"
