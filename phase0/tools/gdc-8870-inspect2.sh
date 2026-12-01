root=/home/yotin/migration-221
echo "== core-releases/7c825006 =="
ls -la "$root/core-releases/7c825006" 2>/dev/null
echo "== garden/ =="
ls -la "$root/garden" 2>/dev/null | head -20
echo "== garden/src? =="
ls -d "$root/garden/src" 2>/dev/null || echo "garden/src MISSING"
echo "== any .deploy-sha =="
find "$root" -maxdepth 3 -name '.deploy-sha' 2>/dev/null | head -5
echo "== compose-from-runtime.py head =="
head -30 "$root/compose-from-runtime.py" 2>/dev/null
echo "== core-releases.log =="
cat "$root/garden/logs/core-releases.log" 2>/dev/null || cat "$root/logs/core-releases.log" 2>/dev/null || find "$root" -name 'core-releases.log' -maxdepth 4 2>/dev/null
